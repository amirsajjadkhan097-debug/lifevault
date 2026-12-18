(function () {
  const $ = (id) => document.getElementById(id);
  const msg = $('msg');
  const show = (t, ok) => { msg.textContent = t; msg.className = 'msg ' + (ok ? 'ok' : 'err'); };
  const clear = () => { msg.className = 'msg'; msg.textContent = ''; };
  const views = ['signin', 'signup', 'reset', 'newpass'];
  function view(v) {
    clear();
    views.forEach((n) => $('f-' + n).classList.toggle('hide', n !== v));
    ['signin', 'signup'].forEach((n) => $('t-' + n).setAttribute('aria-selected', n === v));
    $('tabs').classList.toggle('hide', v === 'reset' || v === 'newpass');
  }
  $('t-signin').onclick = () => view('signin');
  $('t-signup').onclick = () => view('signup');
  $('to-reset').onclick = () => view('reset');
  $('back-signin').onclick = () => view('signin');

  if (!window.lvConfigured) {
    show('Cloud sign-in is not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel (see SETUP.md), then redeploy.');
    document.querySelectorAll('form button[type=submit]').forEach((b) => (b.disabled = true));
    return;
  }
  const sb = window.lvClient;
  const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  async function run(btn, fn) {
    clear(); btn.disabled = true;
    try { await fn(); } catch (e) { show(e.message || 'Something went wrong. Try again.'); }
    btn.disabled = false;
  }

  $('f-signin').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => {
    const { error } = await sb.auth.signInWithPassword({ email: $('si-email').value.trim(), password: $('si-pass').value });
    if (error) throw error;
    location.href = '/app';
  }); };

  $('f-signup').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => {
    const email = $('su-email').value.trim(), p = $('su-pass').value;
    if (!emailOk(email)) throw new Error('Enter a valid email address.');
    if (p.length < 8) throw new Error('Password must be at least 8 characters.');
    if (p !== $('su-pass2').value) throw new Error('Passwords do not match.');
    if (!$('su-terms').checked) throw new Error('Accept the Terms and Privacy Policy to continue.');
    const { data, error } = await sb.auth.signUp({ email, password: p, options: { emailRedirectTo: location.origin + '/login' } });
    if (error) throw error;
    if (data.session) location.href = '/app';
    else show('Account created. Check your email to confirm, then sign in.', true);
  }); };

  $('f-reset').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => {
    const email = $('rs-email').value.trim();
    if (!emailOk(email)) throw new Error('Enter a valid email address.');
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + '/login' });
    if (error) throw error;
    show('If that email has an account, a reset link is on its way.', true);
  }); };

  $('f-newpass').onsubmit = (e) => { e.preventDefault(); run(e.submitter, async () => {
    const p = $('np-pass').value;
    if (p.length < 8) throw new Error('Password must be at least 8 characters.');
    const { error } = await sb.auth.updateUser({ password: p });
    if (error) throw error;
    show('Password updated. Taking you to your vault…', true);
    setTimeout(() => (location.href = '/app'), 1200);
  }); };

  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') view('newpass'); });
  sb.auth.getSession().then(({ data }) => {
    if (data.session && !location.hash.includes('type=recovery')) location.href = '/app';
  });
})();
