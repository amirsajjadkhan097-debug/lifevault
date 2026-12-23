// GET /feed.xml -> RSS 2.0, latest 20 published posts
const SITE = 'https://www.lifevault.digital';
const xe = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const rfc = (d) => { const t = new Date(d); return isNaN(t) ? new Date().toUTCString() : t.toUTCString(); };

module.exports = async (req, res) => {
  let posts = [];
  try {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
    if (url && key) {
      const now = encodeURIComponent(new Date().toISOString());
      const r = await fetch(url.replace(/\/+$/, '') + `/rest/v1/posts?select=slug,title,excerpt,tags,published_at,author&published=eq.true&published_at=lte.${now}&order=published_at.desc&limit=20`, {
        headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000),
      });
      if (r.ok) posts = await r.json();
    }
  } catch (e) { posts = []; }
  if (!Array.isArray(posts)) posts = [];
  posts = posts.filter((p) => p && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug || ''));
  const items = posts.map((p) => {
    const link = SITE + '/blog/' + p.slug;
    return `<item><title>${xe(p.title)}</title><link>${xe(link)}</link><guid isPermaLink="true">${xe(link)}</guid><pubDate>${rfc(p.published_at)}</pubDate><description>${xe(p.excerpt || '')}</description>${(p.tags || []).map((t) => `<category>${xe(t)}</category>`).join('')}</item>`;
  });
  const last = posts[0] ? rfc(posts[0].published_at) : new Date().toUTCString();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
  res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>LifeVault blog</title><link>${SITE}/blog</link><description>Practical guides on warranties, receipts and vehicle care from LifeVault.</description><language>en</language><lastBuildDate>${last}</lastBuildDate><atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>\n${items.join('\n')}\n</channel></rss>\n`);
};
