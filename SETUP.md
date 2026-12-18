# LifeVault setup (≈15 minutes)

## 1. Supabase
1. supabase.com → New project (pick a region near your users).
2. SQL Editor → paste all of `supabase/schema.sql` → Run. This creates the tables, Row Level Security, the private `vault` storage bucket and its policies.
3. Authentication → URL Configuration: Site URL `https://www.lifevault.digital`; add Redirect URLs `https://www.lifevault.digital/login` and `https://lifevault.digital/login`.
4. Authentication → Providers → Email: keep "Confirm email" on.
5. Project Settings → API: copy the Project URL and the **anon public** key. Never use `service_role` in this project.

## 2. Vercel
1. Project → Settings → Environment Variables: add `SUPABASE_URL` and `SUPABASE_ANON_KEY` (all environments).
2. Framework preset: Other. `vercel.json` already sets build command and output folder `public`.
3. Push this folder to https://github.com/amirsajjadkhan097-debug/lifevault (main branch) → Vercel redeploys.

## 3. Check it works
- Open /status first: all lines should say PASS. Then /login, register, confirm email, sign in.
- Not configured? The login page shows a clear warning instead of pretending to save.

## Notes
- `config.js` is generated at build time and holds only the public anon key; data safety comes from RLS.
- Status: written but NOT yet tested against a live Supabase project (no network here). Test steps above are yours to confirm.

## Sign-up not working? (most common problems)
1. Open `/status` on your site. Every line must say PASS.
2. Supabase's built-in email only sends to your own team email and only a few per hour.
   - For testing: Supabase, Authentication, Providers, Email, turn **Confirm email OFF**. New accounts then work instantly.
   - For real users: Authentication, Emails, SMTP Settings, add a custom SMTP (for example Resend, Brevo or Gmail app password).
3. After changing Vercel variables you must click **Redeploy**.
4. Use the **anon public** key (starts with `eyJ`). If you only see `sb_publishable_` keys and sign-in fails, open the Legacy API Keys tab and use the anon key.
