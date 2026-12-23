// GET /sitemap.xml -> static pages + /blog + all published posts
const SITE = 'https://www.lifevault.digital';
const STATIC = ['/', '/tools', '/tools/fuel-average-calculator', '/tools/warranty-expiry-calculator', '/tools/trip-distance-calculator', '/blog', '/pricing', '/tutorials', '/about', '/contact', '/privacy', '/terms', '/cookies', '/disclaimer'];
const xe = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const day = (d) => { const t = new Date(d); return isNaN(t) ? '' : t.toISOString().slice(0, 10); };

module.exports = async (req, res) => {
  let posts = [];
  try {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
    if (url && key) {
      const now = encodeURIComponent(new Date().toISOString());
      const r = await fetch(url.replace(/\/+$/, '') + `/rest/v1/posts?select=slug,updated_at,published_at&published=eq.true&published_at=lte.${now}&order=published_at.desc&limit=5000`, {
        headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000),
      });
      if (r.ok) posts = await r.json();
    }
  } catch (e) { posts = []; }
  if (!Array.isArray(posts)) posts = [];
  const today = day(new Date());
  const items = STATIC.map((p) => `<url><loc>${xe(SITE + p)}</loc><lastmod>${today}</lastmod></url>`);
  posts.forEach((p) => {
    if (!p || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug || '')) return;
    const lm = day(p.updated_at || p.published_at);
    items.push(`<url><loc>${xe(SITE + '/blog/' + p.slug)}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ''}</url>`);
  });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
  res.end('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + items.join('\n') + '\n</urlset>\n');
};
