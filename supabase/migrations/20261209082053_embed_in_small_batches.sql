alter table public.chunks alter column embedding drop not null;
alter table public.chunks add column embed_claimed_at timestamptz;
create index chunks_unembedded on public.chunks(bot_id) where embedding is null;
alter table public.crawl_jobs add column last_activity_at timestamptz not null default now();

create or replace function public.claim_chunks(p_bot uuid, p_n int)
returns table (id bigint, title text, heading text, content text)
language sql security definer set search_path = '' as $$
  update public.chunks c set embed_claimed_at = now()
   where c.id in (
     select id from public.chunks
      where bot_id = p_bot and embedding is null
        and (embed_claimed_at is null or embed_claimed_at < now() - interval '2 minutes')
      order by id limit p_n
      for update skip locked)
  returning c.id, c.title, c.heading, c.content;
$$;
revoke execute on function public.claim_chunks(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_chunks(uuid, int) to service_role;

create or replace function public.refresh_job(p_job uuid)
returns public.crawl_jobs
language plpgsql security definer set search_path = '' as $$
declare
  j public.crawl_jobs;
  v_bot uuid;
  total int; finished int; open_count int; ok_count int; unembedded int;
begin
  select bot_id into v_bot from public.crawl_jobs where id = p_job;
  select count(*),
         count(*) filter (where status in ('done','skipped','error') or (status = 'processing' and attempts >= 3)),
         count(*) filter (where status = 'pending' or (status = 'processing' and attempts < 3)),
         count(*) filter (where status = 'done')
    into total, finished, open_count, ok_count
    from public.pages where job_id = p_job;
  select count(*) into unembedded from public.chunks where bot_id = v_bot and embedding is null;

  update public.crawl_jobs
     set pages_found = total,
         pages_done = finished,
         last_activity_at = now(),
         status = case when status in ('done','error') then status
                       when open_count = 0 and unembedded = 0 and total > 0 then 'done'
                       else status end,
         finished_at = case when open_count = 0 and unembedded = 0 and total > 0 and finished_at is null then now() else finished_at end
   where id = p_job
  returning * into j;

  if j.status = 'done' then
    update public.bots set status = case when ok_count > 0 then 'ready' else 'error' end where id = j.bot_id;
  end if;
  return j;
end $$;

create or replace function public.match_chunks(
  p_bot uuid, p_embedding extensions.vector(384), p_query text, p_count int default 6)
returns table (id bigint, url text, title text, heading text, content text, score float)
language sql stable security definer set search_path = '' as $$
  with semantic as (
    select c.id, row_number() over (order by c.embedding operator(extensions.<=>) p_embedding) as rank
      from public.chunks c
     where c.bot_id = p_bot and c.embedding is not null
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

-- Safety net: every minute, resume any crawl that has gone quiet (a run was cut off by the CPU limit).
create extension if not exists pg_cron;
select cron.schedule('agentio-resume-crawls', '* * * * *', $$
  select public.kick_crawler(id, 'process')
    from public.crawl_jobs
   where status = 'crawling' and last_activity_at < now() - interval '90 seconds';
$$);
