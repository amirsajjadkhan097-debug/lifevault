(async () => {
  const c = window.LIFEVAULT_CONFIG || {}, u = (c.SUPABASE_URL || '').replace(/\/+$/, ''), k = c.SUPABASE_ANON_KEY || '', R = [];
  const esc = (s) => String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const add = (ok, t, h) => R.push(`<div class="r"><b class="${ok ? 'ok' : 'no'}">${ok ? 'PASS' : 'FAIL'}</b><div>${esc(t)}${h ? `<small>${esc(h)}</small>` : ''}</div></div>`);
  add(!!u && !!k, 'Vercel variables reached the site', u && k ? '' : 'SUPABASE_URL or SUPABASE_ANON_KEY is empty. Add both in Vercel, Settings, Environment Variables, then Redeploy.');
  if (u && k) {
    const fmt = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(u); add(fmt, 'SUPABASE_URL format: ' + (fmt ? u.replace('https://', '') : 'invalid'), fmt ? '' : 'It must look like https://abcdxyz.supabase.co (no /rest/v1, no spaces).');
    let role = 'unknown'; try { role = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role; } catch (e) {}
    if (k.startsWith('sb_publishable_')) add(true, 'Key type: publishable key', 'If sign-in fails, use the Legacy anon key instead (Supabase, Project Settings, API Keys, Legacy tab).');
    else if (k.startsWith('sb_secret_') || role === 'service_role') add(false, 'Key type: SECRET key. Remove it now!', 'Never put a secret/service_role key here. Use the anon public key and rotate the exposed one.');
    else add(role === 'anon', 'Key type: ' + role, role === 'anon' ? '' : 'Expected the anon public key (starts with eyJ).');
    try { const h = await fetch(u + '/auth/v1/health', { headers: { apikey: k } }); add(h.ok, 'Supabase Auth reachable (HTTP ' + h.status + ')', h.ok ? '' : 'The project URL or key is wrong, or the project is paused.'); } catch (e) { add(false, 'Cannot reach Supabase', 'Typo in SUPABASE_URL, or the project is paused (Supabase dashboard).'); }
    try { const g = await fetch(u + '/auth/v1/settings', { headers: { apikey: k } }); if (g.ok) { const j = await g.json(); const em = j.external && j.external.email !== false && !j.disable_signup; add(em, 'Email sign-up enabled', em ? '' : 'Turn on Email provider and Allow new users to sign up (Supabase, Authentication, Providers, Email).'); const ac = !!j.mailer_autoconfirm; add(true, 'Email confirmation: ' + (ac ? 'OFF (accounts work immediately)' : 'ON (users must click the email link)'), ac ? '' : 'Supabase free built-in email only sends to your own team address and a few per hour. For testing, switch Confirm email OFF. For real users, set up custom SMTP.'); } } catch (e) {}
    const tb = async (name, label, fix) => { try { const t = await fetch(u + '/rest/v1/' + name + '?select=*&limit=1', { headers: { apikey: k, Authorization: 'Bearer ' + k } }); add(t.status === 200, label + ' (HTTP ' + t.status + ')', t.status === 200 ? '' : fix); } catch (e) { add(false, label + ': network error'); } };
    await tb('assets', 'Database tables found', 'schema.sql was not run. Paste it into Supabase SQL Editor and click Run.');
    await tb('user_settings', 'Settings table found', 'Run supabase/upgrade_v2.sql (or the new schema.sql).');
    await tb('posts', 'Blog table found (optional)', 'Run supabase/blog.sql to enable the blog.');
  }
  document.getElementById('out').innerHTML = R.join('');
})();
