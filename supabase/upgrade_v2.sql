-- Run this ONLY if you already ran the OLD schema.sql before this version.
-- (A fresh project should run schema.sql instead and skip this file.)
alter table public.assets    add column if not exists ocr_text text;
alter table public.documents add column if not exists ocr_text text;
create table if not exists public.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  email_reminders boolean not null default true,
  language text not null default 'en' check (language in ('en','ur')),
  updated_at timestamptz default now()
);
alter table public.user_settings enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='user_settings' and policyname='own settings') then
    create policy "own settings" on public.user_settings for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;
