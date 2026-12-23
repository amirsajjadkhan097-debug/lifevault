# LifeVault blog: setup notes

## One-time setup (about 5 minutes)

1. Open Supabase, then SQL Editor. Paste the whole file `supabase/blog.sql` and click Run. (Safe to run twice.)
   This creates the blog tables, the image storage, and 3 starter articles.
2. Make yourself admin. Create your LifeVault account first (sign up at /login with amir71485@gmail.com), then run this one line in the SQL Editor:

   ```sql
   insert into public.admins select id from auth.users where email='amir71485@gmail.com';
   ```
3. Add the rewrites below to `vercel.json`, delete `public/sitemap.xml` (the blog generates the sitemap now), and deploy once.
4. Optional: add `Disallow: /admin` to `public/robots.txt`.

After this you never need to touch the code or redeploy to publish.

## vercel.json rewrites

Add this next to the existing "headers" key:

```json
"rewrites": [
  { "source": "/blog", "destination": "/api/blog" },
  { "source": "/blog/:slug", "destination": "/api/post?slug=:slug" },
  { "source": "/sitemap.xml", "destination": "/api/sitemap" },
  { "source": "/feed.xml", "destination": "/api/feed" }
]
```

`/admin` works by itself (cleanUrls). `/api/latest` works by itself.

## How to write a post

1. Go to `https://www.lifevault.digital/admin` and sign in with your normal LifeVault email and password.
2. Click New post. Type a title (the web address is made for you).
3. Fill in the short summary and tags (separated by commas, for example: warranty, tips).
4. Write the article on the left. Use the buttons above the box (H2 for headings, B for bold, List, Link, Quote). The right side shows how it will look.
5. Click Save draft to keep it private, or Publish to put it on the website. New posts appear within about 5 minutes.
6. To fix a typo later: Edit, change, then click Update.

Tip: use `##` for section headings, and leave a blank line between paragraphs.

## How to add images

- Cover image: in the editor click Upload image under "Cover image".
- Image inside the article: click the Image button in the toolbar, choose a file, type a short description. It is uploaded and inserted where your cursor is.
- JPG, PNG, WebP or GIF, up to 5 MB each.

## Scheduling

Set a Publish date in the future and click Publish. The post goes live on that date (within 5 minutes).

## If something goes wrong

- "This account is not an admin": run the SQL line from step 2 using the exact email you sign in with.
- "Wrong email or password": use the same login as the LifeVault app. Use "Forgot password" on /login if needed.
- Cannot reach Supabase / not configured: check SUPABASE_URL and SUPABASE_ANON_KEY in Vercel, then redeploy.
- "Slug already used": change the web address field; every post needs a different one.
- Upload fails with "bucket not found": run `supabase/blog.sql` again.
- Post saved but not visible: wait 5 minutes, check it is Published and the date is not in the future.
- Blog page says "Articles are coming soon": Supabase could not be reached or there are no published posts yet.
- Old sitemap shown: delete `public/sitemap.xml` and redeploy.
