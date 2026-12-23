-- LifeVault: email reminders support. Run once in Supabase > SQL Editor. Safe to run again.

-- 1. Per-user settings (also created by schema.sql; this makes the script work on its own).
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email_reminders boolean not null default true,
  language text default 'en',
  updated_at timestamptz default now()
);
alter table public.user_settings enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'user_settings' and policyname = 'own settings') then
    create policy "own settings" on public.user_settings for all to authenticated
      using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
end $$;

-- 2. Log of reminders already sent, so re-running the function never sends duplicates.
-- RLS is on and there are NO policies: only the service role (the Edge Function) can read or write it.
create table if not exists public.reminder_log (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,                 -- 'warranty' | 'document' | 'service'
  ref_id uuid not null,               -- id of the asset / document / service record
  window_days int not null,           -- 30, 7, 0 (today) or -1 (one day overdue)
  sent_on date not null default current_date,
  unique (user_id, kind, ref_id, window_days)
);
alter table public.reminder_log enable row level security;
create index if not exists reminder_log_user_idx on public.reminder_log (user_id);

-- 3. Optional cleanup of old log rows (older than 400 days). Run manually now and then, or schedule it.
-- delete from public.reminder_log where sent_on < current_date - 400;

-- 4. Schedule the function every day at 07:00 UTC (pg_cron + pg_net).
-- First enable both extensions: Dashboard > Database > Extensions > search "pg_cron" and "pg_net" > enable.
-- Then replace the two placeholders below, remove the leading "-- " and run it.
-- <project-ref>  = the part before .supabase.co in your project URL
-- <CRON_SECRET>  = the same secret you set with:  supabase secrets set CRON_SECRET=...
--
-- select cron.schedule(
--   'lifevault-send-reminders',
--   '0 7 * * *',
--   $cron$
--   select net.http_post(
--     url := 'https://<project-ref>.supabase.co/functions/v1/send-reminders',
--     headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
--     body := '{}'::jsonb,
--     timeout_milliseconds := 120000
--   );
--   $cron$
-- );
--
-- To see the schedule:   select * from cron.job;
-- To see recent runs:    select * from cron.job_run_details order by start_time desc limit 10;
-- To see HTTP replies:   select id, status_code, content from net._http_response order by created desc limit 10;
-- To stop it:            select cron.unschedule('lifevault-send-reminders');
