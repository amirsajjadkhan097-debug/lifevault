// GET /blog/:slug  (vercel rewrite passes ?slug=)  -> server-rendered article
const { SITE, esc, page } = require('./_lib/layout.js');
const md = require('../public/js/md.js');

const CACHE = 'public, s-maxage=300, stale-while-revalidate=86400';
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function sb(query) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('missing env');
  const r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/posts?' + query, {
    headers: { apikey: key, Authorization: 'Bearer ' + key },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('supabase ' + r.status);
  return r.json();
}
const imgOk = (u) => (typeof u === 'string' && /^(https:\/\/|\/(?!\/))[^\s"'<>\\]+$/.test(u)) ? u : '';
const abs = (u) => (u.startsWith('/') ? SITE + u : u);
const fmt = (d) => { try { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return ''; } };
const ico = (n) => `<svg class="ico" aria-hidden="true"><use href="/images/icons.svg#${n}"/></svg>`;
const chipTag = (t) => `<a class="chip" href="/blog?tag=${esc(encodeURIComponent(t))}">${esc(t)}</a>`;

function send(res, status, html, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', cache);
  res.end(html);
}
function notFound(res, status, msg) {
  const body = `<div class="wrap narrow"><div class="page center"><p class="eyebrow">${status === 404 ? '404' : 'Oops'}</p><h1>${esc(msg)}</h1><p class="sub">The article you are looking for is not available.</p><a class="btn pri" href="/blog">Browse all articles</a></div></div>`;
  send(res, status, page({ title: 'Article not found | LifeVault', desc: 'This article could not be found.', path: '/blog', body, active: 'blog', noindex: true }), 'public, s-maxage=60');
}

module.exports = async (req, res) => {
  let slug = '';
  try { slug = (new URL(req.url || '/', 'http://x').searchParams.get('slug') || '').toLowerCase(); } catch (e) { /* ignore */ }
  if (!slug && req.query && typeof req.query.slug === 'string') slug = req.query.slug.toLowerCase();
  if (!SLUG.test(slug) || slug.length > 120) return notFound(res, 404, 'Article not found');

  const now = encodeURIComponent(new Date().toISOString());
  const pub = `published=eq.true&published_at=lte.${now}`;
  let post, related = [];
  try {
    const rows = await sb(`select=*&slug=eq.${encodeURIComponent(slug)}&${pub}&limit=1`);
    post = rows && rows[0];
    if (post) {
      const sel = 'select=slug,title,excerpt,cover_url,tags,published_at';
      const ex = `&slug=neq.${encodeURIComponent(slug)}`;
      try {
        const tags = (post.tags || []).filter((t) => t && !/[{}",\\]/.test(t));
        if (tags.length) related = await sb(`${sel}&${pub}${ex}&tags=ov.${encodeURIComponent('{' + tags.map((t) => '"' + t + '"').join(',') + '}')}&order=published_at.desc&limit=3`);
        if (related.length < 3) {
          const have = related.map((r) => r.slug).concat(slug).map((s) => encodeURIComponent(s)).join(',');
          const more = await sb(`${sel}&${pub}&slug=not.in.(${have})&order=published_at.desc&limit=${3 - related.length}`);
          related = related.concat(more);
        }
      } catch (e) { related = []; }
    }
  } catch (e) {
    return notFound(res, 503, 'Article temporarily unavailable');
  }
  if (!post) return notFound(res, 404, 'Article not found');

  const path = '/blog/' + encodeURIComponent(post.slug);
  const url = SITE + path;
  const mins = md.readingTime(post.content);
  const rendered = md.render(post.content).replace(/<(\/?)h1(?=[ >])/g, '<$1h2');
  const toc = md.toc(post.content).filter((h) => h.level === 2);
  const plainDesc = String(post.content || '').replace(/[#>*_`\[\]()!|-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155);
  const desc = post.meta_description || post.excerpt || plainDesc;
  const title = post.meta_title || post.title;
  const cover = imgOk(post.cover_url);
  const published = post.published_at || post.created_at;
  const author = post.author || 'LifeVault Team';
  const tags = (post.tags || []).filter(Boolean);

  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Article',
      mainEntityOfPage: { '@type': 'WebPage', '@id': url },
      headline: String(post.title).slice(0, 110), description: desc,
      datePublished: published, dateModified: post.updated_at || published,
      author: { '@type': 'Organization', name: author },
      image: [cover ? abs(cover) : SITE + '/images/og-image.png'],
      publisher: { '@type': 'Organization', name: 'LifeVault', logo: { '@type': 'ImageObject', url: 'https://www.lifevault.digital/icons/icon-512.png' } },
    },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: 'Blog', item: SITE + '/blog' },
        { '@type': 'ListItem', position: 3, name: post.title, item: url },
      ],
    },
  ];

  const tocHtml = toc.length >= 3
    ? `<nav aria-label="In this article" style="background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px 20px;margin:0 0 26px"><strong>In this article</strong><ul style="margin:8px 0 0;padding-left:1.2em">${toc.map((h) => `<li><a href="#${esc(h.id)}">${esc(h.text)}</a></li>`).join('')}</ul></nav>`
    : '';
  const relHtml = related.length
    ? `<section class="s" style="padding:10px 0 0"><h2>Keep reading</h2><div class="post-grid">${related.map((p) => {
      const i = imgOk(p.cover_url);
      return `<a class="post-card" href="/blog/${esc(encodeURIComponent(p.slug))}"><div class="cover">${i ? `<img src="${esc(i)}" alt="" loading="lazy" decoding="async">` : ico('book')}</div><div class="body"><div class="post-meta"><span>${ico('calendar')} ${esc(fmt(p.published_at))}</span></div><h3>${esc(p.title)}</h3>${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ''}</div></a>`;
    }).join('')}</div></section>`
    : '';

  const body = `<div class="wrap narrow"><article class="page" style="max-width:none">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/blog">Blog</a> / <span>${esc(post.title)}</span></nav>
<header class="post-head"><h1>${esc(post.title)}</h1>
<div class="post-meta"><span>${ico('calendar')} <time datetime="${esc(published)}">${esc(fmt(published))}</time></span><span>${ico('clock')} ${mins} min read</span><span>By ${esc(author)}</span></div>
${tags.length ? `<p style="margin:14px 0 0">${tags.map(chipTag).join('')}</p>` : ''}</header>
${cover ? `<div class="post-cover"><img src="${esc(cover)}" alt="${esc(post.title)}" width="1200" height="630" decoding="async"></div>` : ''}
${tocHtml}<div class="prose">${rendered}</div>
<div class="cta-band"><div><h3>Keep every warranty and receipt in one place</h3><p>Create a free LifeVault account and never lose a document again.</p></div><a class="btn" href="/login?mode=signup">Get started free</a></div>
${relHtml}</article></div>`;

  send(res, 200, page({ title, desc, path, body, active: 'blog', ogImage: cover ? abs(cover) : undefined, ogType: 'article', ld }), CACHE);
};
