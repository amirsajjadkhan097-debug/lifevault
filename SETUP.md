# LifeVault – Final Setup (do this once)

Stack: static site + Vercel serverless (`/api`) + Supabase. After setup you only post articles from `/admin`.

## 1. Supabase (SQL Editor, in this order)
1. `supabase/schema.sql` (new project). If the database already exists from the old version, run `supabase/upgrade_v2.sql` instead.
2. `supabase/blog.sql` (blog tables, `blog` image bucket, 3 sample articles).
3. Make yourself admin (after you have signed up on the site once):
   `insert into public.admins select id from auth.users where email='amir71485@gmail.com';`
4. `supabase/reminders.sql` and the Edge Functions: follow `FUNCTIONS_SETUP.md` (needs a free Resend account and a verified sending domain). Without this, email reminders and "Delete account" will not work. Until done, consider removing "Email reminders" from /pricing.
5. Auth > URL Configuration: Site URL `https://www.lifevault.digital`, add redirect `https://www.lifevault.digital/*`. Set up SMTP (Resend) so confirmation emails are reliable.

## 2. Vercel
Environment variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY` (anon key only, never the service key). Deploy the folder (build runs `build-config.js`).

## 3. After deploy
- Open `/status` to see which parts are working.
- Submit `https://www.lifevault.digital/sitemap.xml` in Google Search Console.
- Posting articles: see `BLOG_NOTES.md` (log in, open `/admin`, write in Markdown, add a cover image, Publish). No redeploy needed; pages refresh within about 5 minutes.

## 4. Owner test checklist
Register and log in; add an asset by scanning a real bill and check the filled values; attach a photo; add a vehicle, fuel and service; add a document with an expiry; search; print a report; Backup then Restore; Settings: Urdu language, email reminders, Delete account (use a test account); post a test article and open it at `/blog`; install on phone (Add to Home Screen).

## Not built / not tested (honest list)
- Not built: family sharing, email-forward document intake, PDF scanning, Urdu-text scanning (OCR is English only), self-hosted fonts/libraries, SRI hashes.
- Not tested against real services: Supabase RLS/storage/SQL, Edge Functions, Resend, Vercel runtime, OCR accuracy on real bills. UI was tested with mocked data on desktop and 390px mobile.
- Share-to-app works on Android only (iOS does not support it). Urdu translation is partial.
