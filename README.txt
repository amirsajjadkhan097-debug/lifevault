LIFEVault VERSION 6 — FINAL EMAIL-CONFIGURED PUBLISHING PACKAGE

CONTENTS
- index.html, style.css, app.js: responsive LifeVault app and homepage.
- pages/: About, Contact, Privacy Policy, Terms & Conditions, Cookie Policy, Disclaimer.
- Long-form original LifeVault guide on homepage (approximately 1,000 words).
- manifest.webmanifest and sw.js: installable PWA shell / offline cache.
- Backup export and restore using JSON.
- supabase/schema.sql: cloud database schema and row-level security policies starter.
- robots.txt and sitemap.xml: replace placeholder domain before publishing.

IMPORTANT BEFORE PUBLISHING
1. Replace amir71485@gmail.com on Contact, Privacy, Terms, Cookies and Disclaimer pages with a real monitored email.
2. Replace https://YOUR-DOMAIN.example in robots.txt and sitemap.xml with the real HTTPS domain.
3. Add a real About/Contact identity and business/operator details where appropriate for your jurisdiction.
4. Review legal pages against your real hosting, analytics, cookies, advertising and data processing setup. These are starter templates, not legal advice.
5. AdSense approval is not guaranteed. Ensure original useful content, clear navigation, a working site, no placeholder pages, valid ownership, and compliance with current Google publisher policies. There is no universal requirement to have a certain number of words, pages or videos. Videos are not a general prerequisite for AdSense approval.
6. This release is local-first. Data remains in the current browser. Supabase cloud sync is NOT active just because schema.sql is included. To activate it, create a Supabase project, run schema.sql, configure auth and storage policies, then integrate the project URL and anon key in the client. Never use the service_role key in frontend code.
7. Test forms, mobile layout, legal links, backups and PWA installation on the actual domain over HTTPS.

LOCAL TEST
Run a local static server in this folder (for example: python -m http.server 8000) and open http://localhost:8000. PWA installation requires HTTPS or localhost.


VERSION 5 ADDITIONS
- Dedicated Articles / Learning Center with three original practical guides.
- FAQ section on homepage.
- WebSite, Organization and SoftwareApplication structured data starter.
- Expanded sitemap including articles and policy pages.
- Article listing and internal links.

PUBLISHING CHECKLIST
- Replace YOUR-DOMAIN.example in canonical links, structured data, sitemap and robots.
- Replace amir71485@gmail.com with a monitored address.
- Review each article for accuracy and add first-hand images/examples where genuinely available.
- Add a real operator identity, working contact method and any required disclosures.
- Do not add ads.txt or publisher IDs until an AdSense account issues the correct values.
- AdSense approval is never guaranteed by a template, word count or structured data.

FINAL CHECKLIST
- Update YOUR-DOMAIN.example in sitemap.xml, robots.txt and the WebSite/Organization JSON-LD in index.html after choosing your domain.
- Confirm the email inbox is active and monitored.
- Review legal wording for the exact analytics, advertising, hosting and account features you enable.
- Deploy the complete LifeVault_v5 folder contents to the web root; do not upload only index.html.
