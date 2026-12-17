# LifeVault

Static site (HTML/CSS/vanilla JS) + Supabase backend, deployed on Vercel.

## Deploy in one go
1. Follow `SETUP.md` (Supabase project, run `supabase/schema.sql`, auth URLs).
2. Extract this ZIP and copy everything (including hidden files) into your local clone of
   https://github.com/amirsajjadkhan097-debug/lifevault, replacing old files.
3. `git add . && git commit -m "Rebuild LifeVault" && git push`
4. Vercel → Environment Variables: `SUPABASE_URL`, `SUPABASE_ANON_KEY` → redeploy.
5. Submit `https://www.lifevault.digital/sitemap.xml` in Google Search Console.

## Structure
- `public/` index, pricing, tutorials, about, contact, privacy, terms, cookies, disclaimer, login, app, 404, sitemap.xml, robots.txt
- `public/js/app.js` the whole app (dashboard, CRUD modules, uploads, backup)
- `supabase/schema.sql` tables, RLS, storage policies
- `build-config.js` writes `public/config.js` from env vars at build time
