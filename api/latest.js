// GET /api/latest -> JSON of the 3 newest published posts (for the homepage)
module.exports = async (req, res) => {
  let posts = [];
  let ok = true;
  try {
    const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('missing env');
    const now = encodeURIComponent(new Date().toISOString());
    const r = await fetch(url.replace(/\/+$/, '') + `/rest/v1/posts?select=slug,title,excerpt,cover_url,published_at&published=eq.true&published_at=lte.${now}&order=published_at.desc&limit=3`, {
      headers: { apikey: key, Authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error('supabase ' + r.status);
    const rows = await r.json();
    posts = (Array.isArray(rows) ? rows : []).map((p) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt || '', cover_url: p.cover_url || '', published_at: p.published_at }));
  } catch (e) { ok = false; posts = []; }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', ok ? 'public, s-maxage=300, stale-while-revalidate=86400' : 'public, s-maxage=30');
  res.end(JSON.stringify(posts));
};
