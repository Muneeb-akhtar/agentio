-- Applied to project ptzdiwpzeudfxynuyfsb on 2026-12-09 (migration "tenancy_hardening_usage_answers" + match_answers rewrite).
-- Bot settings
alter table public.bots add column if not exists miss_mode text not null default 'say' check (miss_mode in ('say','lead','whatsapp'));
alter table public.bots add column if not exists contact text check (contact is null or length(contact) <= 200);
alter table public.bots add column if not exists last_crawled_at timestamptz;
-- Input sanity per tenant
alter table public.bots add constraint bots_name_len check (length(btrim(name)) between 1 and 80);
alter table public.bots add constraint bots_site_url_http check (site_url ~* '^https?://[^/\s]+');
alter table public.bots add constraint bots_color_hex check (color ~* '^#[0-9a-f]{6}$');
alter table public.bots add constraint bots_welcome_len check (length(welcome_message) <= 500);
alter table public.bots add constraint bots_daily_limit check (daily_message_limit between 1 and 5000);
alter table public.bots add constraint bots_domains_shape check (cardinality(allowed_domains) <= 20 and array_to_string(allowed_domains, ',') !~ '[/\s:*]');
-- Owners may only write safe columns; server owns status, public_key, owner_id
revoke insert, update on public.bots from authenticated, anon;
grant insert (name, site_url, allowed_domains, welcome_message, color, page_limit, daily_message_limit, miss_mode, contact) on public.bots to authenticated;
grant update (name, site_url, allowed_domains, welcome_message, color, page_limit, daily_message_limit, miss_mode, contact) on public.bots to authenticated;
-- Chat logs: answered (server), resolved (owner), rating (visitor via function)
alter table public.chat_logs add column if not exists answered boolean;
alter table public.chat_logs add column if not exists resolved boolean not null default false;
alter table public.chat_logs add column if not exists rating smallint check (rating in (-1, 1));
create index if not exists chat_logs_bot_created on public.chat_logs (bot_id, created_at desc);
create index if not exists chat_logs_open_misses on public.chat_logs (bot_id) where answered = false and resolved = false;
revoke insert, update, delete on public.chat_logs from authenticated, anon;
grant update (resolved) on public.chat_logs to authenticated;
create policy "owners resolve chats" on public.chat_logs for update to authenticated
  using (exists (select 1 from public.bots b where b.id = chat_logs.bot_id and b.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.bots b where b.id = chat_logs.bot_id and b.owner_id = (select auth.uid())));
-- Owner-written answers
create table if not exists public.answers (
  id uuid primary key default gen_random_uuid(),
  bot_id uuid not null references public.bots(id) on delete cascade,
  question text not null check (length(btrim(question)) between 1 and 1000),
  answer text not null check (length(btrim(answer)) between 1 and 4000),
  tsv tsvector generated always as (to_tsvector('simple', question || ' ' || answer)) stored,
  created_at timestamptz not null default now()
);
create index if not exists answers_bot on public.answers (bot_id);
alter table public.answers enable row level security;
revoke all on public.answers from anon;
grant select, insert, update (question, answer), delete on public.answers to authenticated;
create policy "owners read answers" on public.answers for select to authenticated using (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select auth.uid())));
create policy "owners add answers" on public.answers for insert to authenticated with check (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select auth.uid())));
create policy "owners edit answers" on public.answers for update to authenticated using (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select auth.uid()))) with check (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select auth.uid())));
create policy "owners delete answers" on public.answers for delete to authenticated using (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select auth.uid())));
-- Usage per website (security invoker: RLS decides what counts)
create or replace function public.usage_by_bot(p_days int default 7)
returns table (bot_id uuid, questions bigint, answered bigint, unanswered_open bigint, visitors bigint, last_question_at timestamptz, prev_questions bigint)
language sql stable security invoker set search_path = public as $$
  select b.id,
    count(c.id) filter (where c.created_at >= now() - make_interval(days => p_days)),
    count(c.id) filter (where c.created_at >= now() - make_interval(days => p_days) and c.answered),
    count(c.id) filter (where c.answered = false and not c.resolved),
    count(distinct c.visitor_id) filter (where c.created_at >= now() - make_interval(days => p_days)),
    max(c.created_at),
    count(c.id) filter (where c.created_at >= now() - make_interval(days => 2 * p_days) and c.created_at < now() - make_interval(days => p_days))
  from public.bots b
  left join public.chat_logs c on c.bot_id = b.id and c.created_at >= now() - make_interval(days => greatest(2 * p_days, 90))
  where b.owner_id = (select auth.uid())
  group by b.id;
$$;
create or replace function public.usage_daily(p_days int default 14)
returns table (day date, bot_id uuid, questions bigint)
language sql stable security invoker set search_path = public as $$
  select (c.created_at at time zone 'Asia/Karachi')::date, c.bot_id, count(*)
  from public.chat_logs c join public.bots b on b.id = c.bot_id and b.owner_id = (select auth.uid())
  where c.created_at >= now() - make_interval(days => p_days)
  group by 1, 2 order by 1;
$$;
create or replace function public.page_stats()
returns table (bot_id uuid, done bigint, failed bigint, pending bigint)
language sql stable security invoker set search_path = public as $$
  select p.bot_id, count(*) filter (where p.status = 'done'), count(*) filter (where p.status in ('error','skipped')), count(*) filter (where p.status in ('pending','processing'))
  from public.pages p join public.bots b on b.id = p.bot_id and b.owner_id = (select auth.uid())
  group by p.bot_id;
$$;
revoke execute on function public.usage_by_bot(int), public.usage_daily(int), public.page_stats() from public, anon;
grant execute on function public.usage_by_bot(int), public.usage_daily(int), public.page_stats() to authenticated;
-- Owner answers search for the widget (service role only). OR-match on question words.
create or replace function public.match_answers(p_bot uuid, p_query text, p_count int default 2)
returns table (question text, answer text, rank real)
language sql stable security definer set search_path = public as $$
  with q as (
    select to_tsquery('english', nullif(array_to_string(tsvector_to_array(to_tsvector('english', p_query)), ' | '), '')) as tq
  )
  select a.question, a.answer, ts_rank(to_tsvector('english', a.question || ' ' || a.answer), q.tq) r
  from public.answers a, q
  where q.tq is not null and a.bot_id = p_bot and to_tsvector('english', a.question || ' ' || a.answer) @@ q.tq
  order by r desc limit p_count;
$$;
revoke execute on function public.match_answers(uuid, text, int) from public, anon, authenticated;
grant execute on function public.match_answers(uuid, text, int) to service_role;
