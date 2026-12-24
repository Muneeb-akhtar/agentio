create extension if not exists pg_net with schema extensions;

-- Lets the database itself nudge the crawler (used by the resume cron and for testing); the secret never leaves the server.
create or replace function public.kick_crawler(p_job uuid, p_action text default 'process')
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  rid bigint;
begin
  select net.http_post(
    url := 'https://ptzdiwpzeudfxynuyfsb.supabase.co/functions/v1/crawl',
    body := jsonb_build_object('action', p_action, 'job_id', p_job),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-agentio-secret', (select value from private.settings where key = 'internal_secret'))
  ) into rid;
  return rid;
end $$;
revoke execute on function public.kick_crawler(uuid, text) from public, anon, authenticated;
grant execute on function public.kick_crawler(uuid, text) to service_role;
