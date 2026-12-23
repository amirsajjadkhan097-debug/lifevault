# LifeVault: email reminders and account deletion (setup guide)

This guide sets up two small server programs ("Edge Functions") on Supabase:

- **send-reminders** emails each user ONE message a day listing warranties, documents and services that are due in 30 days, 7 days, today, or were due yesterday (a single catch-up notice, only if the "today" email was never sent). Users who turned off email reminders in Settings are skipped.
- **delete-account** lets a logged-in user delete their own account and files from Settings.

You do this once. No coding is needed. Allow about 30 minutes.

## What you need first

1. Your Supabase project (the one LifeVault already uses).
2. A free account at https://resend.com (this is the service that sends the emails).
3. A domain you own (for example lifevault.digital) so emails come from an address like `reminders@lifevault.digital`.

## Step 1. Run the database script

1. Supabase dashboard > **SQL Editor** > **New query**.
2. Open the file `supabase/reminders.sql` from this project, copy everything, paste, press **Run**.
3. It creates two tables (`user_settings` and `reminder_log`). It is safe to run twice.

## Step 2. Set up Resend

1. In Resend: **Domains** > **Add Domain**, enter your domain, and add the DNS records it shows at your domain provider. Wait until it says **Verified**.
2. **API Keys** > **Create API Key** (permission: Sending access). Copy the key (starts with `re_`). You only see it once.

Until your domain is verified, Resend only lets you send to your own email address. That is fine for testing.

## Step 3. Make a secret password for the scheduler

Make up a long random string, for example 40 random letters and numbers. This is your `CRON_SECRET`. Keep a copy; you will use it twice (Step 4 and Step 6).

## Step 4. Deploy the functions

### Option A: Supabase CLI (recommended)

Install the CLI once (see https://supabase.com/docs/guides/cli). In a terminal, inside the project folder:

```
supabase login
supabase link --project-ref <project-ref>
supabase secrets set CRON_SECRET=<your secret> RESEND_API_KEY=<re_...> FROM_EMAIL="LifeVault <reminders@yourdomain.com>" SITE_URL=https://www.lifevault.digital
supabase functions deploy send-reminders --no-verify-jwt
supabase functions deploy delete-account --no-verify-jwt
```

`<project-ref>` is the part before `.supabase.co` in your project URL. `--no-verify-jwt` is correct here: send-reminders is protected by the secret header, and delete-account checks the user's login itself (this also lets the browser's pre-flight request through). Do not set `SUPABASE_URL`, `SUPABASE_ANON_KEY` or `SUPABASE_SERVICE_ROLE_KEY`: Supabase provides them automatically.

### Option B: Dashboard only (no terminal)

1. Dashboard > **Edge Functions** > **Deploy a new function** > **Via Editor**.
2. Name it exactly `send-reminders`. Paste the contents of `supabase/functions/send-reminders/index.ts` into the main file, then add a second file named `logic.ts` and paste `supabase/functions/send-reminders/logic.ts` into it. Deploy.
3. Open the function's settings and turn **Verify JWT** OFF.
4. Repeat for `delete-account` (just one file, `index.ts`), Verify JWT OFF.
5. Dashboard > **Edge Functions** > **Secrets** (or Project Settings > Edge Functions): add `CRON_SECRET`, `RESEND_API_KEY`, `FROM_EMAIL` and `SITE_URL` (the values from the Option A command).

## Step 5. Test it by hand (nothing is emailed)

Replace the two placeholders and run in a terminal:

```
curl -X POST "https://<project-ref>.supabase.co/functions/v1/send-reminders?dry_run=1" -H "x-cron-secret: <your secret>"
```

You should get JSON such as `{"users":1,"emails_sent":0,"items":2,...,"would_send":[...]}`. `dry_run=1` sends no emails and writes nothing, so you can repeat it freely. If you have no items due in exactly 30 days, 7 days or today, you will see `"users":0`; to try it, edit one warranty or document in the app so it expires today, then run again.

To send for real, run the same command without `?dry_run=1`. Check your inbox. Running it again straight away sends nothing, because every reminder is recorded in `reminder_log`.

Test delete-account only with a throwaway account: log in as that account, press **Delete my account** in Settings, and confirm the account is gone.

## Step 6. Schedule it daily

1. Dashboard > **Database** > **Extensions**: enable **pg_cron** and **pg_net**.
2. SQL Editor: open `supabase/reminders.sql`, copy the commented `cron.schedule(...)` block at the bottom, remove the leading `-- `, replace `<project-ref>` and `<CRON_SECRET>`, and Run. It runs every day at 07:00 UTC. Change `'0 7 * * *'` for another time.

Running it more than once a day is safe (duplicates are blocked), and helps if a day's run was cut short.

## Seeing logs and results

- Dashboard > **Edge Functions** > `send-reminders` > **Logs** shows each run, including errors per user.
- Scheduler runs: in the SQL Editor run `select * from cron.job_run_details order by start_time desc limit 10;`
- What the scheduler received: `select status_code, content from net._http_response order by created desc limit 10;`
- Every reminder sent: `select * from reminder_log order by id desc limit 50;`

The function replies with a summary: `users` (people with something due), `emails_sent`, `items` (reminders sent), `errors` (count) plus `error_details`. If `truncated` is true the run stopped early to stay within time limits; run it again and it continues where it stopped (about 150 to 250 users per run).

## If emails do not arrive

1. Run the dry run (Step 5). If it shows `"users":0`, nothing is due in exactly 30, 7 or 0 days, or the user turned reminders off in Settings.
2. If `errors` is above 0, read `error_details` and the function Logs. "Resend HTTP 403" or "domain is not verified" means Step 2 is not finished, or `FROM_EMAIL` uses a different domain than the one you verified. "Resend HTTP 401" means the API key is wrong.
3. `401 unauthorized` means the `x-cron-secret` header does not match the `CRON_SECRET` secret. Re-set the secret and re-deploy.
4. Check the spam folder. Resend > **Emails** shows whether each message was delivered or bounced.
5. After a failed send the function removes its record, so the next run retries automatically. To force a re-send of something that was already sent, delete its row from `reminder_log` in the Table Editor.
6. Reminders are based on dates in UTC, so near midnight a day can differ by one from the user's local date.

## Notes

- Service reminders use only the next service DATE of the latest record for each vehicle or asset and service title. Reminders based on odometer readings are not emailed.
- You can cap log growth by running the optional delete statement in `reminders.sql` once a year.
- If you change the code, re-deploy with the same `supabase functions deploy` command.
