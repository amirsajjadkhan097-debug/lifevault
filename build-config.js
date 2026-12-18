// Runs on Vercel build: writes public/config.js from environment variables.
const fs = require('fs');
const path = require('path');
const url = process.env.SUPABASE_URL || '';
let key = process.env.SUPABASE_ANON_KEY || '';
let role = '';
try { role = JSON.parse(Buffer.from(key.split('.')[1], 'base64').toString()).role; } catch (e) {}
if (/^sb_secret_/.test(key) || role === 'service_role') {
  console.warn('DANGER: a secret/service_role key was supplied. It was NOT published. Use the anon public key and rotate the exposed one.');
  key = '';
}
try {
  const dir = path.join(__dirname, 'public');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.js'),
    'window.LIFEVAULT_CONFIG=' + JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key }) + ';\n');
  console.log(url && key ? 'config.js written' : 'WARNING: Supabase variables missing (site will build, sign-in will show a setup message)');
} catch (e) {
  console.warn('config.js could not be written:', e.message);
}
process.exit(0);
