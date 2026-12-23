/* LifeVault blog admin. Plain JS. All DB text is inserted via textContent / safe renderer. */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var sb = window.lvClient;
  var state = { user: null, post: null, dirty: false, slugTouched: false, saving: false };

  function show(id) { ['v-login', 'v-denied', 'v-list', 'v-edit'].forEach(function (v) { $(v).classList.toggle('hide', v !== id); }); window.scrollTo(0, 0); }
  function notice(msg, kind) { var n = $('notice'); if (!msg) { n.className = 'ad-note hide'; n.textContent = ''; return; } n.textContent = msg; n.className = 'ad-note ' + (kind || 'bad'); }
  var toastT;
  function toast(msg, bad) { var t = $('toast'); t.textContent = msg; t.className = 'ad-toast' + (bad ? ' bad' : ''); clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'ad-toast hide'; }, bad ? 6000 : 3000); }
  function errText(e) {
    if (!e) return 'Something went wrong.';
    var m = e.message || String(e), c = e.code || '';
    if (/failed to fetch|networkerror|load failed/i.test(m)) return 'Cannot reach Supabase. Check your internet connection and SUPABASE_URL in Vercel.';
    if (c === '23505' || /duplicate key/i.test(m)) return 'That web address (slug) is already used by another post. Change the slug.';
    if (c === '23514' || /check constraint/i.test(m)) return 'The slug may only contain lowercase letters, numbers and hyphens.';
    if (c === '42501' || /row-level security|permission denied/i.test(m)) return 'Permission denied: this account is not an admin (see BLOG_NOTES.md). Details: ' + m;
    if (/invalid login/i.test(m)) return 'Wrong email or password.';
    if (/email not confirmed/i.test(m)) return 'Please confirm your email first (check your inbox).';
    if (/bucket not found/i.test(m)) return 'The "blog" storage bucket does not exist. Run supabase/blog.sql.';
    if (/exceeded the maximum|too large|payload/i.test(m)) return 'The file is too large (limit 5 MB).';
    return m + (e.details ? ' (' + e.details + ')' : '') + (e.hint ? ' Hint: ' + e.hint : '');
  }

  // ---------- helpers ----------
  function slugify(t) { return String(t || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, ''); }
  var SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function toLocalInput(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return ''; return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function fmtDate(iso) { if (!iso) return ''; var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  function rand() { var a = new Uint8Array(6); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; }); return Array.prototype.map.call(a, function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  function safeName(n) { var m = /\.([a-z0-9]+)$/i.exec(n || ''); var ext = m ? m[1].toLowerCase() : 'jpg'; var base = String(n || 'image').replace(/\.[^.]*$/, ''); base = slugify(base) || 'image'; return rand() + '-' + base.slice(0, 40) + '.' + ext.slice(0, 5); }
  function el(tag, props, kids) {
    var e = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === 'text') e.textContent = props[k]; else if (k === 'class') e.className = props[k]; else e.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { e.appendChild(c); });
    return e;
  }
  function setDirty(v) { state.dirty = v; }

  // ---------- auth ----------
  async function boot() {
    if (!window.lvConfigured || !sb) { show('v-login'); notice('Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in Vercel and redeploy.'); $('li-go').disabled = true; return; }
    sb.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_OUT') { state.user = null; $('user-box').classList.add('hide'); show('v-login'); } });
    var r = await sb.auth.getSession();
    if (r.data && r.data.session) await afterSignIn(r.data.session.user); else show('v-login');
  }
  async function afterSignIn(user) {
    state.user = user; notice('');
    $('user-email').textContent = user.email || ''; $('denied-email').textContent = user.email || '';
    $('user-box').classList.remove('hide');
    var r = await sb.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
    if (r.error) { show('v-denied'); notice('Could not check admin status: ' + errText(r.error) + ' Did you run supabase/blog.sql?'); return; }
    if (!r.data) { show('v-denied'); return; }
    await loadList();
  }
  $('f-login').addEventListener('submit', async function (e) {
    e.preventDefault(); notice('');
    var email = $('li-email').value.trim(), pass = $('li-pass').value;
    if (!email || !pass) { notice('Enter your email and password.'); return; }
    var b = $('li-go'); b.disabled = true; b.textContent = 'Signing in...';
    try {
      var r = await sb.auth.signInWithPassword({ email: email, password: pass });
      if (r.error) notice(errText(r.error)); else await afterSignIn(r.data.user || (r.data.session && r.data.session.user));
    } catch (x) { notice(errText(x)); }
    b.disabled = false; b.textContent = 'Sign in';
  });
  async function signOut() { if (state.dirty && !confirm('You have unsaved changes. Sign out anyway?')) return; setDirty(false); try { await sb.auth.signOut(); } catch (e) { /* ignore */ } state.user = null; $('user-box').classList.add('hide'); show('v-login'); }
  $('btn-signout').onclick = signOut; $('btn-denied-out').onclick = signOut;

  // ---------- list ----------
  async function loadList() {
    show('v-list');
    var r = await sb.from('posts').select('id,slug,title,published,published_at,updated_at').order('created_at', { ascending: false });
    if (r.error) { notice('Could not load posts: ' + errText(r.error)); return; }
    notice('');
    var tb = $('post-rows'); tb.textContent = '';
    var rows = r.data || [];
    $('list-empty').classList.toggle('hide', rows.length > 0);
    rows.forEach(function (p) {
      var live = p.published && (!p.published_at || new Date(p.published_at) <= new Date());
      var status = !p.published ? 'Draft' : (live ? 'Published' : 'Scheduled');
      var tr = el('tr');
      tr.appendChild(el('td', {}, [el('span', { class: 't-title', text: p.title }), el('span', { class: 't-slug', text: '/blog/' + p.slug })]));
      tr.appendChild(el('td', {}, [el('span', { class: 'chip ' + (live ? 'ok' : (p.published ? 'warn' : '')), text: status })]));
      tr.appendChild(el('td', { text: fmtDate(p.published_at || p.updated_at) }));
      var btns = el('div', { class: 'ad-row-btns' });
      var ed = el('button', { class: 'btn sm', type: 'button', text: 'Edit' }); ed.onclick = function () { openEditor(p.id); };
      btns.appendChild(ed);
      if (live) { var v = el('a', { class: 'btn sm', target: '_blank', rel: 'noopener', text: 'View' }); v.href = '/blog/' + encodeURIComponent(p.slug); btns.appendChild(v); }
      var del = el('button', { class: 'btn sm danger', type: 'button', text: 'Delete' });
      del.onclick = async function () {
        if (!confirm('Delete "' + p.title + '" permanently? This cannot be undone.')) return;
        var d = await sb.from('posts').delete().eq('id', p.id);
        if (d.error) toast(errText(d.error), true); else { toast('Deleted.'); loadList(); }
      };
      btns.appendChild(del);
      tr.appendChild(el('td', {}, [btns]));
      tb.appendChild(tr);
    });
  }
  $('btn-new').onclick = function () { openEditor(null); };

  // ---------- editor ----------
  var F = {};
  ['title', 'slug', 'excerpt', 'tags', 'date', 'mtitle', 'mdesc', 'published', 'content'].forEach(function (k) { F[k] = $('p-' + k); });
  var coverUrl = '';
  function setCover(u) {
    coverUrl = u || '';
    var box = $('cover-prev'); box.textContent = '';
    if (coverUrl) { var i = el('img', { alt: 'Cover preview' }); i.src = coverUrl; box.appendChild(i); } else box.appendChild(el('span', { class: 'muted', text: 'No cover image' }));
    $('btn-cover-rm').classList.toggle('hide', !coverUrl);
  }
  async function openEditor(id) {
    notice('');
    var p = null;
    if (id) {
      var r = await sb.from('posts').select('*').eq('id', id).single();
      if (r.error) { toast(errText(r.error), true); return; }
      p = r.data;
    }
    state.post = p; state.slugTouched = !!p;
    $('ed-heading').textContent = p ? 'Edit post' : 'New post';
    F.title.value = p ? p.title : ''; F.slug.value = p ? p.slug : '';
    F.excerpt.value = (p && p.excerpt) || ''; F.tags.value = ((p && p.tags) || []).join(', ');
    F.date.value = p ? toLocalInput(p.published_at) : '';
    F.mtitle.value = (p && p.meta_title) || ''; F.mdesc.value = (p && p.meta_description) || '';
    F.published.checked = !!(p && p.published); F.content.value = (p && p.content) || '';
    setCover(p && p.cover_url);
    document.querySelectorAll('.invalid').forEach(function (x) { x.classList.remove('invalid'); });
    refresh(); setDirty(false); setSplit(false); show('v-edit');
  }
  function refresh() {
    $('preview').innerHTML = window.LVMarkdown.render(F.content.value);
    var words = (F.content.value.match(/\S+/g) || []).length;
    $('wc').textContent = words + ' word' + (words === 1 ? '' : 's');
    $('rt').textContent = window.LVMarkdown.readingTime(F.content.value) + ' min read';
    $('mt-count').textContent = F.mtitle.value.length; $('md-count').textContent = F.mdesc.value.length;
    var pub = F.published.checked;
    $('btn-publish').textContent = state.post && state.post.published ? 'Update' : 'Publish';
    $('ed-status').textContent = state.post ? 'Status: ' + (state.post.published ? 'published' : 'draft') + (state.post.updated_at ? '. Last saved ' + fmtDate(state.post.updated_at) + '.' : '.') : 'New post, not saved yet.';
    void pub;
  }
  var pt; function previewSoon() { clearTimeout(pt); pt = setTimeout(refresh, 120); }
  Object.keys(F).forEach(function (k) { F[k].addEventListener(k === 'published' || k === 'date' ? 'change' : 'input', function () { setDirty(true); previewSoon(); }); });
  F.title.addEventListener('input', function () { if (!state.slugTouched) F.slug.value = slugify(F.title.value); validateSlug(); });
  F.slug.addEventListener('input', function () { state.slugTouched = true; validateSlug(); });
  function validateSlug() { var ok = !F.slug.value || SLUG.test(F.slug.value); F.slug.classList.toggle('invalid', !ok); $('slug-help').textContent = ok ? 'Lowercase letters, numbers and hyphens only. Made from the title automatically.' : 'Not valid: use only lowercase letters, numbers and single hyphens.'; return ok; }

  // split / tabs (mobile)
  function setSplit(prev) { $('split').classList.toggle('show-prev', prev); $('tab-write').setAttribute('aria-pressed', !prev); $('tab-prev').setAttribute('aria-pressed', prev); }
  $('tab-write').onclick = function () { setSplit(false); }; $('tab-prev').onclick = function () { refresh(); setSplit(true); };

  // image upload
  async function upload(file) {
    if (!file) return null;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) { toast('Please choose a JPG, PNG, WebP or GIF image.', true); return null; }
    if (file.size > 5 * 1024 * 1024) { toast('That image is over 5 MB. Please use a smaller one.', true); return null; }
    var path = safeName(file.name);
    toast('Uploading...');
    var r = await sb.storage.from('blog').upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
    if (r.error) { toast('Upload failed: ' + errText(r.error), true); return null; }
    var u = sb.storage.from('blog').getPublicUrl(path);
    toast('Image uploaded.');
    return u && u.data && u.data.publicUrl;
  }
  $('btn-cover').onclick = function () { $('cover-file').click(); };
  $('cover-file').onchange = async function () { var f = this.files[0]; this.value = ''; var u = await upload(f); if (u) { setCover(u); setDirty(true); } };
  $('btn-cover-rm').onclick = function () { setCover(''); setDirty(true); };

  // toolbar
  function wrap(before, after, ph) {
    var t = F.content, s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e) || ph;
    t.value = t.value.slice(0, s) + before + sel + after + t.value.slice(e);
    t.focus(); t.setSelectionRange(s + before.length, s + before.length + sel.length); changed();
  }
  function linePrefix(fn) {
    var t = F.content, s = t.selectionStart, e = t.selectionEnd, v = t.value;
    var a = v.lastIndexOf('\n', s - 1) + 1, b = v.indexOf('\n', e); if (b < 0) b = v.length;
    var lines = v.slice(a, b).split('\n').map(fn).join('\n');
    t.value = v.slice(0, a) + lines + v.slice(b); t.focus(); t.setSelectionRange(a, a + lines.length); changed();
  }
  function insert(txt) { var t = F.content, s = t.selectionStart; t.value = t.value.slice(0, s) + txt + t.value.slice(t.selectionEnd); t.focus(); t.setSelectionRange(s + txt.length, s + txt.length); changed(); }
  function changed() { setDirty(true); refresh(); }
  $('toolbar').addEventListener('click', async function (ev) {
    var b = ev.target.closest('button[data-cmd]'); if (!b) return;
    var c = b.getAttribute('data-cmd');
    if (c === 'h2') linePrefix(function (l) { return '## ' + l.replace(/^#+\s*/, ''); });
    else if (c === 'h3') linePrefix(function (l) { return '### ' + l.replace(/^#+\s*/, ''); });
    else if (c === 'bold') wrap('**', '**', 'bold text');
    else if (c === 'italic') wrap('*', '*', 'italic text');
    else if (c === 'ul') linePrefix(function (l) { return '- ' + l.replace(/^[-*]\s+/, ''); });
    else if (c === 'ol') { var n = 0; linePrefix(function (l) { n++; return n + '. ' + l.replace(/^\d+\.\s+/, ''); }); }
    else if (c === 'quote') linePrefix(function (l) { return '> ' + l.replace(/^>\s?/, ''); });
    else if (c === 'link') {
      var u = prompt('Link address (https://... or /page):', 'https://'); if (!u) return;
      var t = F.content, sel = t.value.slice(t.selectionStart, t.selectionEnd) || 'link text';
      insert('[' + sel + '](' + u.trim() + ')');
    } else if (c === 'image') $('img-file').click();
  });
  $('img-file').onchange = async function () {
    var f = this.files[0]; this.value = ''; var u = await upload(f); if (!u) return;
    var alt = (prompt('Describe the image briefly (alt text, helps SEO and accessibility):', '') || '').replace(/[\[\]\n]/g, ' ').trim();
    insert('\n\n![' + alt + '](' + u + ')\n\n');
  };

  // save
  function collect(publish) {
    var title = F.title.value.trim(), slug = F.slug.value.trim() || slugify(title), content = F.content.value;
    var errs = [];
    if (!title) { errs.push('Enter a title.'); F.title.classList.add('invalid'); } else F.title.classList.remove('invalid');
    if (!SLUG.test(slug)) { errs.push('The slug is not valid (lowercase letters, numbers, hyphens).'); F.slug.classList.add('invalid'); } else F.slug.classList.remove('invalid');
    if (!content.trim()) { errs.push('The article body is empty.'); F.content.classList.add('invalid'); } else F.content.classList.remove('invalid');
    if (errs.length) { toast(errs.join(' '), true); return null; }
    var pubAt = null;
    if (F.date.value) { var d = new Date(F.date.value); if (isNaN(d)) { toast('The publish date is not valid.', true); return null; } pubAt = d.toISOString(); }
    else if (publish) pubAt = new Date().toISOString();
    var tags = F.tags.value.split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean).filter(function (x, i, a) { return a.indexOf(x) === i; }).map(function (x) { return x.replace(/[{}",\\]/g, ''); });
    return {
      slug: slug, title: title, excerpt: F.excerpt.value.trim() || null, content: content, cover_url: coverUrl || null,
      meta_title: F.mtitle.value.trim() || null, meta_description: F.mdesc.value.trim() || null,
      tags: tags, published: !!publish, published_at: pubAt
    };
  }
  async function save(publish) {
    if (state.saving) return;
    if (!publish && state.post && state.post.published && !confirm('This will take the article offline and save it as a draft. Continue?')) return;
    var payload = collect(publish); if (!payload) return;
    state.saving = true; $('btn-draft').disabled = $('btn-publish').disabled = true;
    var r;
    try {
      r = state.post
        ? await sb.from('posts').update(payload).eq('id', state.post.id).select().single()
        : await sb.from('posts').insert(payload).select().single();
    } catch (x) { r = { error: x }; }
    state.saving = false; $('btn-draft').disabled = $('btn-publish').disabled = false;
    if (r.error) { toast('Not saved: ' + errText(r.error), true); return; }
    state.post = r.data || Object.assign({}, state.post || {}, payload);
    F.slug.value = payload.slug; F.published.checked = payload.published; if (payload.published_at) F.date.value = toLocalInput(payload.published_at);
    $('ed-heading').textContent = 'Edit post'; state.slugTouched = true;
    setDirty(false); refresh();
    var future = payload.published && payload.published_at && new Date(payload.published_at) > new Date();
    toast(!publish ? 'Draft saved.' : (future ? 'Saved. It will appear on its publish date.' : 'Published. The website updates within about 5 minutes.'));
  }
  $('btn-draft').onclick = function () { save(false); };
  $('btn-publish').onclick = function () { save(true); };
  $('btn-back').onclick = function () { if (state.dirty && !confirm('You have unsaved changes. Leave without saving?')) return; setDirty(false); loadList(); };
  window.addEventListener('beforeunload', function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ''; } });
  F.published.addEventListener('change', function () { /* applied by the Save draft / Publish buttons */ });

  boot().catch(function (e) { notice('Startup error: ' + errText(e)); });
})();
