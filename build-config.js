// Runs on Vercel build: writes public/config.js from environment variables.
const fs = require('fs');
const url = process.env.SUPABASE_URL || '';
const key = process.env.SUPABASE_ANON_KEY || '';
if (/service_role/i.test(key)) { console.error('Do not use a service_role key.'); process.exit(1); }
fs.writeFileSync('public/config.js',
  'window.LIFEVAULT_CONFIG=' + JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key }) + ';\n');
console.log(url && key ? 'config.js written' : 'WARNING: Supabase variables missing');
