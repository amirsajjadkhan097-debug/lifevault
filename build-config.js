// Runs on Vercel build: writes public/config.js from environment variables.
const fs = require('fs');
const path = require('path');
const url = process.env.SUPABASE_URL || '';
const key = process.env.SUPABASE_ANON_KEY || '';
try {
  if (/service_role/i.test(key)) console.warn('WARNING: this looks like a service_role key. Use the anon public key only.');
  const dir = path.join(__dirname, 'public');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'config.js'),
    'window.LIFEVAULT_CONFIG=' + JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key }) + ';\n');
  console.log(url && key ? 'config.js written' : 'WARNING: Supabase variables missing (site will build, sign-in will show a setup message)');
} catch (e) {
  console.warn('config.js could not be written:', e.message);
}
process.exit(0);
