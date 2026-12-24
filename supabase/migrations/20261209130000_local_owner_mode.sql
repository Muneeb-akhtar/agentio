-- Local owner mode: the dashboard run with `npm run dev` has no login. The local dev server adds an
-- x-owner-key header (key kept in .env.local on the owner's PC); its sha256 lives in private.settings.
-- request_owner() = signed-in user, else the owner mapped from a valid key, else null. RLS uses it everywhere.

create or replace function public.owner_for_key(p_key text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare h text;
begin
  if p_key is null or length(p_key) < 32 then return null; end if;
  select value into h from private.settings where key = 'owner_key_sha256';
  if h is null or encode(extensions.digest(p_key, 'sha256'), 'hex') <> h then return null; end if;
  return (select value::uuid from private.settings where key = 'owner_id');
end $$;
revoke all on function public.owner_for_key(text) from public, anon, authenticated;
grant execute on function public.owner_for_key(text) to service_role;

create or replace function public.request_owner() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is not null then return auth.uid(); end if;
  return public.owner_for_key(nullif(current_setting('request.headers', true), '')::json ->> 'x-owner-key');
end $$;
revoke all on function public.request_owner() from public;
grant execute on function public.request_owner() to anon, authenticated, service_role;

-- Policies: same rules, owner from request_owner(), for anon (key path) and authenticated.
alter policy "owners read bots" on public.bots to anon, authenticated using (owner_id = (select public.request_owner()));
alter policy "owners create bots" on public.bots to anon, authenticated with check (owner_id = (select public.request_owner()));
alter policy "owners update bots" on public.bots to anon, authenticated using (owner_id = (select public.request_owner())) with check (owner_id = (select public.request_owner()));
alter policy "owners delete bots" on public.bots to anon, authenticated using (owner_id = (select public.request_owner()));
alter table public.bots alter column owner_id set default public.request_owner();

alter policy "owners read answers" on public.answers to anon, authenticated using (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select public.request_owner())));
alter policy "owners add answers" on public.answers to anon, authenticated with check (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select public.request_owner())));
alter policy "owners edit answers" on public.answers to anon, authenticated using (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select public.request_owner()))) with check (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select public.request_owner())));
alter policy "owners delete answers" on public.answers to anon, authenticated using (exists (select 1 from public.bots b where b.id = answers.bot_id and b.owner_id = (select public.request_owner())));

alter policy "owners read chats" on public.chat_logs to anon, authenticated using (exists (select 1 from public.bots b where b.id = chat_logs.bot_id and b.owner_id = (select public.request_owner())));
alter policy "owners resolve chats" on public.chat_logs to anon, authenticated using (exists (select 1 from public.bots b where b.id = chat_logs.bot_id and b.owner_id = (select public.request_owner()))) with check (exists (select 1 from public.bots b where b.id = chat_logs.bot_id and b.owner_id = (select public.request_owner())));

alter policy "owners read jobs" on public.crawl_jobs to anon, authenticated using (exists (select 1 from public.bots b where b.id = crawl_jobs.bot_id and b.owner_id = (select public.request_owner())));
alter policy "owners read pages" on public.pages to anon, authenticated using (exists (select 1 from public.bots b where b.id = pages.bot_id and b.owner_id = (select public.request_owner())));

-- anon gets the same narrow write grants as authenticated (RLS still decides which rows).
grant insert (name, site_url, allowed_domains, welcome_message, color, page_limit, daily_message_limit, miss_mode, contact),
      update (name, site_url, allowed_domains, welcome_message, color, page_limit, daily_message_limit, miss_mode, contact) on public.bots to anon;
grant select, insert, update, delete on public.answers to anon;
grant update (resolved) on public.chat_logs to anon;

-- Dashboard RPCs: owner from request_owner().
create or replace function public.page_stats() returns table(bot_id uuid, done bigint, failed bigint, pending bigint)
language sql stable set search_path to 'public' as $$
  select p.bot_id, count(*) filter (where p.status = 'done'), count(*) filter (where p.status in ('error','skipped')), count(*) filter (where p.status in ('pending','processing'))
  from public.pages p join public.bots b on b.id = p.bot_id and b.owner_id = (select public.request_owner())
  group by p.bot_id;
$$;
create or replace function public.usage_by_bot(p_days integer default 7) returns table(bot_id uuid, questions bigint, answered bigint, unanswered_open bigint, visitors bigint, last_question_at timestamptz, prev_questions bigint)
language sql stable set search_path to 'public' as $$
  select b.id,
    count(c.id) filter (where c.created_at >= now() - make_interval(days => p_days)),
    count(c.id) filter (where c.created_at >= now() - make_interval(days => p_days) and c.answered),
    count(c.id) filter (where c.answered = false and not c.resolved),
    count(distinct c.visitor_id) filter (where c.created_at >= now() - make_interval(days => p_days)),
    max(c.created_at),
    count(c.id) filter (where c.created_at >= now() - make_interval(days => 2 * p_days) and c.created_at < now() - make_interval(days => p_days))
  from public.bots b
  left join public.chat_logs c on c.bot_id = b.id and c.created_at >= now() - make_interval(days => greatest(2 * p_days, 90))
  where b.owner_id = (select public.request_owner())
  group by b.id;
$$;
create or replace function public.usage_daily(p_days integer default 14) returns table(day date, bot_id uuid, questions bigint)
language sql stable set search_path to 'public' as $$
  select (c.created_at at time zone 'Asia/Karachi')::date, c.bot_id, count(*)
  from public.chat_logs c join public.bots b on b.id = c.bot_id and b.owner_id = (select public.request_owner())
  where c.created_at >= now() - make_interval(days => p_days)
  group by 1, 2 order by 1;
$$;
grant execute on function public.page_stats(), public.usage_by_bot(integer), public.usage_daily(integer) to anon, authenticated;
