create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.settings (key text primary key, value text not null);
insert into private.settings(key, value) values ('internal_secret', encode(extensions.gen_random_bytes(32), 'hex'));

create or replace function public.internal_secret()
returns text language sql stable security definer set search_path = '' as $$
  select value from private.settings where key = 'internal_secret';
$$;
revoke execute on function public.internal_secret() from public, anon, authenticated;
grant execute on function public.internal_secret() to service_role;

-- one-time token so only the chat request that asked a question can save its answer
alter table public.chat_logs add column finish_token text default encode(extensions.gen_random_bytes(16), 'hex');
alter table public.bots add column daily_message_limit int not null default 300;
