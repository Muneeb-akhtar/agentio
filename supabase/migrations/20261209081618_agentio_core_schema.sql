create extension if not exists vector with schema extensions;

-- Bots: one chatbot per website, owned by a signed-in user
create table public.bots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  name text not null,
  site_url text not null,
  public_key text not null unique default 'pk_' || encode(extensions.gen_random_bytes(12), 'hex'),
  allowed_domains text[] not null default '{}',
  welcome_message text not null default 'Hi! Ask me anything about this site.',
  color text not null default '#4f6bff',
  status text not null default 'new' check (status in ('new','indexing','ready','error')),
  page_limit int not null default 200 check (page_limit between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on public.bots(owner_id);

create table public.crawl_jobs (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null references public.bots(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','discovering','crawling','done','error')),
  mode text not null default 'sitemap' check (mode in ('sitemap','links')),
  pages_found int not null default 0,
  pages_done int not null default 0,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on public.crawl_jobs(bot_id, created_at desc);

create table public.pages (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null references public.bots(id) on delete cascade,
  job_id uuid references public.crawl_jobs(id) on delete set null,
  url text not null,
  title text,
  status text not null default 'pending' check (status in ('pending','processing','done','skipped','error')),
  content_hash text,
  attempts int not null default 0,
  error text,
  claimed_at timestamptz,
  last_crawled_at timestamptz,
  unique (bot_id, url)
);
create index on public.pages(job_id, status);

create table public.chunks (
  id bigint generated always as identity primary key,
  bot_id uuid not null references public.bots(id) on delete cascade,
  page_id uuid not null references public.pages(id) on delete cascade,
  url text not null,
  title text,
  heading text,
  content text not null,
  embedding extensions.vector(384) not null,
  tsv tsvector generated always as (to_tsvector('english', coalesce(title,'') || ' ' || coalesce(heading,'') || ' ' || content)) stored
);
create index on public.chunks(bot_id);
create index on public.chunks(page_id);
create index on public.chunks using hnsw (embedding extensions.vector_cosine_ops);
create index on public.chunks using gin (tsv);

create table public.chat_logs (
  id bigint generated always as identity primary key,
  bot_id uuid not null references public.bots(id) on delete cascade,
  visitor_id text not null,
  page_url text,
  question text not null,
  answer text,
  sources jsonb not null default '[]',
  provider text,
  created_at timestamptz not null default now()
);
create index on public.chat_logs(bot_id, created_at desc);
create index on public.chat_logs(visitor_id, created_at desc);

-- Row-level security: owners see only their own bots and data.
alter table public.bots enable row level security;
alter table public.crawl_jobs enable row level security;
alter table public.pages enable row level security;
alter table public.chunks enable row level security;
alter table public.chat_logs enable row level security;

create policy "owners read bots" on public.bots for select to authenticated using (owner_id = (select auth.uid()));
create policy "owners create bots" on public.bots for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "owners update bots" on public.bots for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owners delete bots" on public.bots for delete to authenticated using (owner_id = (select auth.uid()));

create policy "owners read jobs" on public.crawl_jobs for select to authenticated
  using (exists (select 1 from public.bots b where b.id = bot_id and b.owner_id = (select auth.uid())));
create policy "owners read pages" on public.pages for select to authenticated
  using (exists (select 1 from public.bots b where b.id = bot_id and b.owner_id = (select auth.uid())));
create policy "owners read chats" on public.chat_logs for select to authenticated
  using (exists (select 1 from public.bots b where b.id = bot_id and b.owner_id = (select auth.uid())));
-- chunks: no client access; only the server (service role) reads and writes them.

-- Claim the next page to process (reclaims pages stuck in processing for 3+ minutes).
create or replace function public.claim_next_page(p_job uuid)
returns setof public.pages
language sql
security definer
set search_path = ''
as $$
  update public.pages p
     set status = 'processing', claimed_at = now(), attempts = p.attempts + 1
   where p.id = (
     select id from public.pages
      where job_id = p_job
        and attempts < 3
        and (status = 'pending' or (status = 'processing' and claimed_at < now() - interval '3 minutes'))
      order by status desc, url
      limit 1
      for update skip locked
   )
  returning p.*;
$$;

-- Hybrid search: vector similarity + keyword match, merged with reciprocal rank fusion.
create or replace function public.match_chunks(
  p_bot uuid,
  p_embedding extensions.vector(384),
  p_query text,
  p_count int default 6
)
returns table (id bigint, url text, title text, heading text, content text, score float)
language sql
stable
security definer
set search_path = ''
as $$
  with semantic as (
    select c.id, row_number() over (order by c.embedding operator(extensions.<=>) p_embedding) as rank
      from public.chunks c
     where c.bot_id = p_bot
     order by c.embedding operator(extensions.<=>) p_embedding
     limit p_count * 4
  ),
  keyword as (
    select c.id, row_number() over (order by ts_rank_cd(c.tsv, q) desc) as rank
      from public.chunks c, websearch_to_tsquery('english', p_query) q
     where c.bot_id = p_bot and c.tsv @@ q
     order by ts_rank_cd(c.tsv, q) desc
     limit p_count * 4
  ),
  fused as (
    select coalesce(s.id, k.id) as id,
           coalesce(1.0 / (60 + s.rank), 0) + coalesce(1.0 / (60 + k.rank), 0) as score
      from semantic s full outer join keyword k on s.id = k.id
  )
  select c.id, c.url, c.title, c.heading, c.content, f.score
    from fused f join public.chunks c on c.id = f.id
   order by f.score desc
   limit p_count;
$$;

revoke execute on function public.claim_next_page(uuid) from public, anon, authenticated;
revoke execute on function public.match_chunks(uuid, extensions.vector, text, int) from public, anon, authenticated;
grant execute on function public.claim_next_page(uuid) to service_role;
grant execute on function public.match_chunks(uuid, extensions.vector, text, int) to service_role;
