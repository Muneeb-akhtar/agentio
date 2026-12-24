-- Per-bot behaviour (persona + a call-to-action button) and saved answers to repeated questions.
alter table public.bots
  add column if not exists persona text check (length(persona) <= 3000),
  add column if not exists cta_label text check (length(cta_label) between 1 and 40),
  add column if not exists cta_url text check (cta_url ~* '^https://[^\s]+$' and length(cta_url) <= 500),
  add column if not exists knowledge_version int not null default 1;

create table if not exists public.answer_cache (
  bot_id uuid not null references public.bots(id) on delete cascade,
  key text not null,
  version text not null,
  answer text not null,
  sources jsonb not null default '[]',
  created_at timestamptz not null default now(),
  primary key (bot_id, key)
);
alter table public.answer_cache enable row level security; -- no policies: only the widget function reads or writes it
revoke all on public.answer_cache from public, anon, authenticated;
grant select, insert, update, delete on public.answer_cache to service_role;

-- Anything that can change an answer moves the bot to a new version, and older saved answers stop being used.
create or replace function public.bump_bot_version() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.name, new.site_url, new.status, new.miss_mode, new.contact, new.persona, new.cta_label, new.cta_url)
     is distinct from (old.name, old.site_url, old.status, old.miss_mode, old.contact, old.persona, old.cta_label, old.cta_url) then
    new.knowledge_version := old.knowledge_version + 1;
  end if;
  return new;
end $$;
drop trigger if exists bots_version on public.bots;
create trigger bots_version before update on public.bots for each row execute function public.bump_bot_version();

create or replace function public.bump_version_for_answer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.bots set knowledge_version = knowledge_version + 1
   where id = case when tg_op = 'DELETE' then old.bot_id else new.bot_id end;
  return null;
end $$;
revoke execute on function public.bump_version_for_answer() from public, anon, authenticated;
drop trigger if exists answers_version on public.answers;
create trigger answers_version after insert or update or delete on public.answers for each row execute function public.bump_version_for_answer();
