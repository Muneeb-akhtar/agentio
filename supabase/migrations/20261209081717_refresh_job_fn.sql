create or replace function public.refresh_job(p_job uuid)
returns public.crawl_jobs
language plpgsql security definer set search_path = '' as $$
declare
  j public.crawl_jobs;
  total int; finished int; open_count int; ok_count int;
begin
  select count(*),
         count(*) filter (where status in ('done','skipped','error') or (status <> 'done' and attempts >= 3 and status <> 'pending')),
         count(*) filter (where status = 'pending' or (status = 'processing' and attempts < 3)),
         count(*) filter (where status = 'done')
    into total, finished, open_count, ok_count
    from public.pages where job_id = p_job;

  update public.crawl_jobs
     set pages_found = total,
         pages_done = finished,
         status = case when status in ('done','error') then status
                       when open_count = 0 and total > 0 then 'done'
                       else status end,
         finished_at = case when open_count = 0 and total > 0 and finished_at is null then now() else finished_at end
   where id = p_job
  returning * into j;

  if j.status = 'done' then
    update public.bots set status = case when ok_count > 0 then 'ready' else 'error' end where id = j.bot_id;
  end if;
  return j;
end $$;
revoke execute on function public.refresh_job(uuid) from public, anon, authenticated;
grant execute on function public.refresh_job(uuid) to service_role;
