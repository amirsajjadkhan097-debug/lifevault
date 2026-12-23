// GET /blog  (?tag=x &page=N)  -> server-rendered blog index
const { esc, page } = require('./_lib/layout.js');

const PER = 9;
const CACHE = 'public, s-maxage=300, stale-while-revalidate=86400';

async function sb(query, extra) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error('missing env');
  const r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/posts?' + query, {
    headers: Object.assign({ apikey: key, Authorization: 'Bearer ' + key }, extra || {}),
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error('supabase ' + r.status);
  return r;
}
const imgOk = (u) => (typeof u === 'string' && /^(https:\/\/|\/(?!\/))[^\s"'<>\\]+$/.test(u)) ? u : '';
const fmt = (d) => { try { return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }); } catch (e) { return ''; } };
const ico = (n) => `<svg class="ico" aria-hidden="true"><use href="/images/icons.svg#${n}"/></svg>`;

function card(p) {
  const img = imgOk(p.cover_url);
  const cover = img ? `<img src="${esc(img)}" alt="" loading="lazy" decoding="async">` : ico('book');
  return `<a class="post-card" href="/blog/${esc(encodeURIComponent(p.slug))}"><div class="cover">${cover}</div><div class="body"><div class="post-meta"><span>${ico('calendar')} ${esc(fmt(p.published_at))}</span></div><h3>${esc(p.title)}</h3>${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ''}</div></a>`;
}

module.exports = async (req, res) => {
  let q;
  try { q = new URL(req.url || '/blog', 'http://x').searchParams; } catch (e) { q = new URLSearchParams(); }
  const tag = (q.get('tag') || '').trim().slice(0, 40).replace(/[{}",\\]/g, '');
  const pg = Math.min(Math.max(parseInt(q.get('page'), 10) || 1, 1), 1000);

  let posts = [], total = 0, tags = [], failed = false;
  try {
    const now = encodeURIComponent(new Date().toISOString());
    let f = `select=slug,title,excerpt,cover_url,tags,published_at&published=eq.true&published_at=lte.${now}&order=published_at.desc`;
    if (tag) f += '&tags=cs.' + encodeURIComponent('{"' + tag + '"}');
    const r = await sb(f + `&limit=${PER}&offset=${(pg - 1) * PER}`, { Prefer: 'count=exact' });
    posts = await r.json();
    const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
    total = m ? +m[1] : posts.length;
    try {
      const tr = await sb(`select=tags&published=eq.true&published_at=lte.${now}&limit=500`);
      const cnt = {};
      (await tr.json()).forEach((x) => (x.tags || []).forEach((t) => { if (t) cnt[t] = (cnt[t] || 0) + 1; }));
      tags = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a] || a.localeCompare(b)).slice(0, 14);
    } catch (e) { /* tags are optional */ }
  } catch (e) { failed = true; }

  const pages = Math.max(1, Math.ceil(total / PER));
  const link = (n) => { const p = [tag ? 'tag=' + encodeURIComponent(tag) : '', n > 1 ? 'page=' + n : ''].filter(Boolean); return '/blog' + (p.length ? '?' + p.join('&') : ''); };
  const path = link(pg);

  let inner;
  if (failed || (!posts.length && !tag && pg === 1)) {
    inner = `<div class="center" style="padding:50px 0"><h2>Articles are coming soon</h2><p class="sub">We are writing practical guides on warranties, receipts and vehicle care. Check back shortly.</p><a class="btn pri" href="/tools">Try the free tools</a></div>`;
  } else {
    const chips = tags.length ? `<p style="margin:0 0 22px"><a class="chip" href="/blog" ${!tag ? 'aria-current="true"' : ''}>All</a>${tags.map((t) => `<a class="chip${t === tag ? ' ok' : ''}" href="/blog?tag=${esc(encodeURIComponent(t))}">${esc(t)}</a>`).join('')}</p>` : '';
    let list;
    if (posts.length) list = `<div class="post-grid">${posts.map(card).join('')}</div>`;
    else list = `<div class="center" style="padding:40px 0"><h2>No articles here</h2><p class="sub">${tag ? 'There are no articles with this tag yet.' : 'This page is empty.'}</p><a class="btn" href="/blog">Back to all articles</a></div>`;
    let nav = '';
    if (pages > 1) {
      nav = `<nav class="center" style="margin-top:34px" aria-label="Pagination">${pg > 1 ? `<a class="btn sm" href="${esc(link(pg - 1))}">${ico('back')} Newer</a> ` : ''}<span class="muted" style="margin:0 12px">Page ${pg} of ${pages}</span>${pg < pages ? ` <a class="btn sm" href="${esc(link(pg + 1))}">Older</a>` : ''}</nav>`;
    }
    inner = chips + list + nav;
  }

  const title = tag ? `${tag} articles | LifeVault blog` : 'LifeVault blog | Warranty, receipt and vehicle care guides';
  const desc = tag ? `Articles about ${tag} from the LifeVault blog.` : 'Practical guides on organizing warranties and receipts, calculating fuel average and keeping up with vehicle maintenance.';
  const body = `<div class="wrap"><div class="page" style="max-width:none"><p class="eyebrow">LifeVault blog</p><h1>${tag ? esc('Articles tagged "' + tag + '"') : 'LifeVault blog'}</h1><p class="sub">${tag ? 'Everything we have published on this topic.' : 'Simple, practical guides for keeping your warranties, receipts and vehicles under control.'}</p>${inner}</div></div>`;
  const html = page({
    title, desc, path, body, active: 'blog',
    noindex: failed || (!posts.length && pg > 1),
    ld: [{ '@context': 'https://schema.org', '@type': 'Blog', name: 'LifeVault blog', url: 'https://www.lifevault.digital/blog' }],
  });
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', failed ? 'public, s-maxage=30' : CACHE);
  res.end(html);
};
