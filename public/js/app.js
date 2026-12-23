(async function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = (n, c = '') => `<svg class="ico ${c}" aria-hidden="true"><use href="/images/icons.svg#${n}"/></svg>`;
  const view = $('#view');
  let installEvt = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  const LI = window.LVI18N, t = (s) => LI.t(s);

  if (!window.lvConfigured) { view.innerHTML = '<div class="err">Cloud storage is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel and redeploy (see SETUP.md). Nothing is being saved.</div><a href="/login">Back to sign in</a>'; return; }
  const sb = window.lvClient;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { const h = location.hash.slice(1); location.href = '/login' + (/^[a-z]+$/.test(h) ? '?next=' + h : ''); return; }
  const uid = session.user.id;
  $('#who').textContent = session.user.email;
  $('#out').onclick = async () => { await sb.auth.signOut(); location.href = '/login'; };

  /* ---------- settings (language, email reminders) ---------- */
  let SET = { email_reminders: true, language: LI.lang };
  try { const { data } = await sb.from('user_settings').select('*').maybeSingle(); if (data) { SET = { ...SET, ...data }; if (data.language && data.language !== LI.lang) LI.setLang(data.language); } } catch (e) {}
  async function saveSettings(patch) { SET = { ...SET, ...patch }; try { const { error } = await sb.from('user_settings').upsert({ user_id: uid, email_reminders: SET.email_reminders, language: SET.language, updated_at: new Date().toISOString() }); if (error) throw error; } catch (e) { toast(e.message || 'Could not save settings'); } }

  const TABLES = ['vehicles', 'assets', 'documents', 'service_records', 'fuel_logs', 'trips'];
  const DB = {};
  const MAXMB = 10, OKTYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  const pad = (n) => String(n).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const days = (s) => Math.round((new Date(s + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 864e5);
  const money = (n) => (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const vname = (id) => (DB.vehicles.find((v) => v.id === id) || {}).name || t('Unknown vehicle');
  const aname = (id) => (DB.assets.find((v) => v.id === id) || {}).name || '';
  function toast(m) { const e = $('#toast'); e.textContent = m; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (e.style.display = 'none'), 2600); }
  const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  async function load() {
    const r = await Promise.all(TABLES.map((x) => sb.from(x).select('*').order('created_at', { ascending: false })));
    r.forEach((x, i) => { if (x.error) throw x.error; DB[TABLES[i]] = x.data; });
  }

  /* ---------- module definitions ---------- */
  const CATS = ['Refrigerator', 'Air Conditioner', 'Washing Machine', 'LED / Smart TV', 'Mobile Phone', 'Laptop / Computer', 'Home Appliances', 'Furniture', 'Car', 'Motorcycle', 'Other Personal Assets'];
  const DOC_CATS = ['Identity', 'Certificates', 'Insurance', 'Property', 'Vehicle', 'Personal', 'Other'];
  const TEMPLATES = [['Passport', 'Identity'], ['CNIC / ID card', 'Identity'], ['Driving licence', 'Identity'], ['Vehicle registration', 'Vehicle'], ['Insurance policy', 'Insurance'], ['Property papers', 'Property'], ['Degree / certificate', 'Certificates'], ['Utility bill', 'Other'], ['Tax return', 'Other']];
  const M = {
    assets: { t: 'assets', ic: 'box', title: 'Assets & Warranties', add: 'Add asset', filter: 'category', files: 'Product photo, warranty card, receipt, other documents', scan: 'assets', ocr: true,
      f: [['name', 'Asset name', 'text', 1], ['category', 'Category', 'select', 1, CATS], ['brand', 'Brand', 'text'], ['model', 'Model', 'text'], ['purchase_date', 'Purchase date', 'date'], ['price', 'Purchase price', 'number'], ['currency', 'Currency', 'text', 0, null, 'USD'], ['warranty_months', 'Warranty (months)', 'number'], ['serial_number', 'Serial number', 'text'], ['seller', 'Store / seller', 'text'], ['notes', 'Notes', 'textarea']],
      head: (r) => [r.name, [r.category, r.brand, r.model].filter(Boolean).join(' · '),
        (r.price != null ? `<span class="chip">${esc(r.currency || '')} ${money(r.price)}</span>` : '') + (r.warranty_expiry ? wchip(r.warranty_expiry) : `<span class="chip">${esc(t('No warranty set'))}</span>`)] },
    vehicles: { t: 'vehicles', ic: 'car', title: 'Vehicles', add: 'Add vehicle', filter: 'type', files: 'Registration, insurance, photos',
      f: [['type', 'Type', 'select', 1, [['car', 'Car'], ['motorcycle', 'Motorcycle']]], ['name', 'Vehicle name', 'text', 1], ['registration', 'Registration no.', 'text'], ['model', 'Model / year', 'text'], ['odometer', 'Current odometer', 'number', 1, null, 0], ['notes', 'Notes', 'textarea']],
      head: (r) => { const s = DB.service_records.filter((x) => x.vehicle_id === r.id).reduce((a, x) => a + Number(x.cost || 0), 0), fu = DB.fuel_logs.filter((x) => x.vehicle_id === r.id).reduce((a, x) => a + Number(x.total || 0), 0);
        return [r.name, [r.registration, r.model].filter(Boolean).join(' · '),
          `<span class="chip">${esc(t('Odometer'))} ${money(r.odometer)}</span><span class="chip">${esc(t('Maintenance'))} ${money(s)}</span><span class="chip">${esc(t('Fuel'))} ${money(fu)}</span><span class="chip">${esc(t('Total'))} ${money(s + fu)}</span>`]; } },
    service: { t: 'service_records', ic: 'wrench', title: 'Service & Maintenance', add: 'Add service record', filter: 'service_type', files: 'Invoice or receipt',
      f: [['vehicle_id', 'Vehicle', 'vehicle'], ['asset_id', 'Or household item', 'asset'], ['title', 'What was serviced', 'text', 1], ['service_type', 'Type', 'select', 1, ['Oil change', 'General service', 'Repair', 'Filter / part', 'Other']], ['service_date', 'Service date', 'date', 1], ['reading', 'Odometer / usage reading', 'number'], ['cost', 'Cost', 'number'], ['next_service_date', 'Next service date', 'date'], ['next_service_reading', 'Next service at (reading)', 'number'], ['notes', 'Notes', 'textarea']],
      check: (p) => { if (!p.vehicle_id && !p.asset_id) throw new Error(t('Choose a vehicle or a household item.')); if (p.vehicle_id && p.asset_id) throw new Error(t('Choose either a vehicle or a household item, not both.')); },
      head: (r) => { const st = latestStatus(r); return [r.title, `${r.vehicle_id ? vname(r.vehicle_id) : aname(r.asset_id)} · ${r.service_date}`,
        `<span class="chip">${esc(t('Cost'))} ${money(r.cost)}</span>` + (r.next_service_date ? `<span class="chip">${esc(t('Next'))} ${esc(r.next_service_date)}</span>` : '') + (r.next_service_reading != null ? `<span class="chip">${esc(t('Next at'))} ${money(r.next_service_reading)}</span>` : '') + st]; } },
    fuel: { t: 'fuel_logs', ic: 'fuel', title: 'Fuel Tracker', add: 'Add fuel record', filter: 'vehicle_id', files: 'Fuel receipt, meter photo',
      f: [['vehicle_id', 'Vehicle', 'vehicle', 1], ['fuel_date', 'Date', 'date', 1], ['odometer', 'Odometer', 'number', 1], ['quantity', 'Fuel quantity', 'number', 1], ['unit', 'Unit', 'select', 1, [['litre', 'Litres'], ['gallon', 'Gallons']]], ['price_per_unit', 'Price per unit', 'number'], ['total', 'Total amount', 'number'], ['station', 'Fuel station', 'text'], ['full_tank', 'Filled the tank completely', 'checkbox', 0, null, true]],
      check: (p) => { if (p.quantity <= 0) throw new Error('Fuel quantity must be above zero.'); if (p.total == null && p.price_per_unit != null) p.total = Math.round(p.quantity * p.price_per_unit * 100) / 100; if (p.price_per_unit == null && p.total != null) p.price_per_unit = Math.round(p.total / p.quantity * 1000) / 1000; },
      head: (r) => { const s = fuelStats()[r.id] || {}, d = r.unit === 'gallon' ? 'mpg' : 'km/L';
        return [`${vname(r.vehicle_id)} · ${r.fuel_date}`, `${r.quantity} ${r.unit === 'gallon' ? 'gal' : 'L'} @ ${money(r.odometer)}${r.station ? ' · ' + r.station : ''}`,
          `<span class="chip">${esc(t('Total'))} ${money(r.total)}</span>` + (s.avg ? `<span class="chip ok">${s.avg.toFixed(2)} ${d}</span><span class="chip">${money(s.dist)} ${esc(t('driven'))}</span><span class="chip">${s.cpk.toFixed(3)} / ${r.unit === 'gallon' ? 'mi' : 'km'}</span>` : `<span class="chip">${esc(t(s.note || 'Average needs a full-tank record'))}</span>`)]; } },
    trips: { t: 'trips', ic: 'compass', title: 'Trips', add: 'Add trip', filter: 'vehicle_id', files: null,
      f: [['vehicle_id', 'Vehicle', 'vehicle', 1], ['trip_date', 'Date', 'date', 1], ['start_location', 'Starting location', 'text', 1], ['destination', 'Destination', 'text', 1], ['start_odometer', 'Starting odometer', 'number', 1], ['end_odometer', 'Ending odometer', 'number', 1], ['notes', 'Notes', 'textarea']],
      check: (p) => { if (p.end_odometer < p.start_odometer) throw new Error('Ending odometer cannot be lower than starting odometer.'); },
      head: (r) => [`${r.start_location} → ${r.destination}`, `${vname(r.vehicle_id)} · ${r.trip_date}`, `<span class="chip ok">${money(r.distance)} ${esc(t('distance'))}</span>`] },
    documents: { t: 'documents', ic: 'file', title: 'Document Vault', add: 'Add document', filter: 'category', files: 'Image or PDF', scan: 'documents', ocr: true,
      f: [['title', 'Title', 'text', 1], ['category', 'Category', 'select', 1, DOC_CATS], ['expiry_date', 'Expiry date (if any)', 'date'], ['notes', 'Notes', 'textarea']],
      head: (r) => [r.title, r.category, r.expiry_date ? wchip(r.expiry_date, 'Expires') : `<span class="chip">${esc(t('No expiry'))}</span>`] },
  };
  const TBL2KEY = { assets: 'assets', vehicles: 'vehicles', documents: 'documents', service_records: 'service', fuel_logs: 'fuel', trips: 'trips' };
  const NAV = [['dashboard', 'home', 'Dashboard'], ['assets', 'box', 'Assets'], ['vehicles', 'car', 'Vehicles'], ['service', 'wrench', 'Service'], ['fuel', 'fuel', 'Fuel'], ['trips', 'compass', 'Trips'], ['documents', 'file', 'Documents'], ['backup', 'download', 'Backup'], ['settings', 'settings', 'Settings']];

  function wchip(d, label) {
    const n = days(d); label = label || 'Warranty to';
    if (n < 0) return `<span class="chip bad">${esc(t(label === 'Expires' ? 'Expired' : 'Warranty expired'))} ${esc(d)}</span>`;
    return `<span class="chip ${n <= 30 ? 'warn' : 'ok'}">${esc(t(label))} ${esc(d)} (${n}${esc(t('d'))})</span>`;
  }

  /* ---------- fuel, service and reminder logic ---------- */
  function fuelStats() {
    const out = {}, by = {};
    DB.fuel_logs.forEach((r) => (by[r.vehicle_id] = by[r.vehicle_id] || []).push(r));
    Object.values(by).forEach((arr) => {
      arr.sort((a, b) => a.odometer - b.odometer || a.fuel_date.localeCompare(b.fuel_date));
      let base = null, sum = 0;
      arr.forEach((r) => {
        if (base !== null) sum += Number(r.quantity);
        if (r.full_tank) {
          if (base !== null && r.odometer > base && sum > 0) { const dist = r.odometer - base; out[r.id] = { avg: dist / sum, dist, cpk: arr.filter((x) => x.odometer > base && x.odometer <= r.odometer).reduce((a, x) => a + Number(x.total || 0), 0) / dist }; }
          else out[r.id] = { note: 'First full tank: baseline only' };
          base = r.odometer; sum = 0;
        } else out[r.id] = { note: 'Partial fill: counted in the next full-tank average' };
      });
    });
    return out;
  }
  function latestRecords() {
    const m = {};
    DB.service_records.forEach((r) => { const k = (r.vehicle_id || r.asset_id) + '|' + r.title.toLowerCase(); if (!m[k] || r.service_date > m[k].service_date) m[k] = r; });
    return Object.values(m);
  }
  function dueOf(r) {
    const v = r.vehicle_id ? DB.vehicles.find((x) => x.id === r.vehicle_id) : null; let lvl = null, why = '';
    if (r.next_service_date) { const n = days(r.next_service_date); if (n < 0) { lvl = 'bad'; why = `overdue by ${-n} day(s)`; } else if (n <= 30) { lvl = 'warn'; why = `due in ${n} day(s)`; } }
    if (v && r.next_service_reading != null) { const left = r.next_service_reading - v.odometer; if (left <= 0) { lvl = 'bad'; why = `overdue by ${money(-left)} (reading)`; } else if (left <= 500 && lvl !== 'bad') { lvl = 'warn'; why = `due in ${money(left)} (reading)`; } }
    return lvl ? { lvl, why } : null;
  }
  function latestStatus(r) { const l = latestRecords().find((x) => x.id === r.id); if (!l) return `<span class="chip">${esc(t('Superseded by a newer record'))}</span>`; const d = dueOf(r); return d ? `<span class="chip ${d.lvl}">${esc(t(d.lvl === 'bad' ? 'Overdue' : 'Due soon'))}: ${esc(d.why)}</span>` : ''; }
  function reminders() {
    const out = [];
    DB.assets.forEach((a) => { if (a.warranty_expiry) { const n = days(a.warranty_expiry); if (n >= 0 && n <= 30) out.push({ k: 'warranty', lvl: n <= 7 ? 'bad' : 'warn', txt: `${t('Warranty for')} ${a.name} ${t('expires in')} ${n} ${t('day(s)')} (${a.warranty_expiry}).` }); } });
    DB.documents.forEach((d) => { if (d.expiry_date) { const n = days(d.expiry_date); if (n < 0) out.push({ k: 'overdue', lvl: 'bad', txt: `${d.title} ${t('expired on')} ${d.expiry_date}.` }); else if (n <= 30) out.push({ k: 'document', lvl: 'warn', txt: `${d.title} ${t('expires in')} ${n} ${t('day(s)')}.` }); } });
    latestRecords().forEach((r) => { const d = dueOf(r); if (d) out.push({ k: d.lvl === 'bad' ? 'overdue' : 'upcoming', lvl: d.lvl, txt: `${r.title} (${r.vehicle_id ? vname(r.vehicle_id) : aname(r.asset_id)}): ${d.why}.` }); });
    return out.sort((a, b) => (a.lvl === 'bad' ? 0 : 1) - (b.lvl === 'bad' ? 0 : 1));
  }

  /* ---------- navigation chrome ---------- */
  const S = { q: '', f: '', gq: '' };
  function nav(cur) {
    $('#nav').innerHTML = NAV.map(([k, ic, l]) => `<a href="#${k}" class="${k === cur ? 'on' : ''}">${I(ic)}<span>${esc(t(l))}</span></a>`).join('');
    const tab = (k, ic, l) => `<a href="#${k}" class="${k === cur ? 'on' : ''}">${I(ic)}<span>${esc(t(l))}</span></a>`;
    $('#tabbar').innerHTML = tab('dashboard', 'home', 'Home') + tab('assets', 'box', 'Assets') +
      `<button type="button" class="fab" data-qa="open" aria-label="${esc(t('Add'))}"><span class="circle">${I('plus', 'lg')}</span></button>` +
      tab('documents', 'file', 'Documents') + `<button type="button" data-more="1" class="${['vehicles', 'service', 'fuel', 'trips', 'backup', 'settings'].includes(cur) ? 'on' : ''}">${I('menu')}<span>${esc(t('More'))}</span></button>`;
    $('#gq').placeholder = t('Search everything…'); $('#qa-btn span').textContent = t('Add'); $('#out').textContent = t('Sign out');
  }
  function menu(items, anchor) {
    const q = $('#qa'); q.innerHTML = items.map(([id, ic, l]) => `<button type="button" role="menuitem" data-qaid="${id}">${I(ic)}<span>${esc(t(l))}</span></button>`).join('');
    q.classList.remove('hide'); q.dataset.open = '1';
  }
  const closeMenu = () => { const q = $('#qa'); q.classList.add('hide'); q.dataset.open = ''; $('#qa-btn').setAttribute('aria-expanded', 'false'); };
  const ADD_ITEMS = [['scan', 'camera', 'Scan a bill'], ['assets', 'box', 'Add asset'], ['scandoc', 'scan', 'Scan a document'], ['documents', 'file', 'Add document'], ['vehicles', 'car', 'Add vehicle'], ['fuel', 'fuel', 'Add fuel record'], ['service', 'wrench', 'Add service record'], ['trips', 'compass', 'Add trip']];
  const MORE_ITEMS = [['go:vehicles', 'car', 'Vehicles'], ['go:service', 'wrench', 'Service'], ['go:fuel', 'fuel', 'Fuel'], ['go:trips', 'compass', 'Trips'], ['go:backup', 'download', 'Backup'], ['go:settings', 'settings', 'Settings']];

  /* ---------- dashboard ---------- */
  function checklist() {
    return [
      ['Add your first asset', DB.assets.length > 0, 'assets'], ['Attach a receipt or warranty card', DB.assets.some((a) => (a.files || []).length > 0), 'assets'],
      ['Add a vehicle', DB.vehicles.length > 0, 'vehicles'], ['Save a document with an expiry date', DB.documents.some((d) => d.expiry_date), 'documents'],
      ['Download a backup', !!lsGet('lv_backup_' + uid), 'backup'],
    ];
  }
  function dashboard() {
    const rem = reminders(), today = todayStr();
    const active = DB.assets.filter((a) => a.warranty_expiry && a.warranty_expiry >= today).length;
    const expiring = rem.filter((r) => r.k === 'warranty').length, upcoming = rem.filter((r) => r.k === 'upcoming' || r.k === 'document').length, over = rem.filter((r) => r.k === 'overdue').length;
    const svc = DB.service_records.filter((x) => x.vehicle_id).reduce((a, x) => a + Number(x.cost || 0), 0), fuel = DB.fuel_logs.reduce((a, x) => a + Number(x.total || 0), 0);
    const fs = fuelStats(), last = DB.fuel_logs.find((r) => fs[r.id] && fs[r.id].avg);
    const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); }
    const val = months.map((m) => ({ m, f: DB.fuel_logs.filter((x) => x.fuel_date.startsWith(m)).reduce((a, x) => a + Number(x.total || 0), 0), s: DB.service_records.filter((x) => x.vehicle_id && x.service_date.startsWith(m)).reduce((a, x) => a + Number(x.cost || 0), 0) }));
    const mx = Math.max(1, ...val.map((v) => v.f + v.s));
    const bars = val.map((v, i) => { const x = 10 + i * 58, hf = v.f / mx * 100, hs = v.s / mx * 100; return `<rect x="${x}" y="${110 - hf - hs}" width="40" height="${hs}" rx="4" fill="#45a8ff"/><rect x="${x}" y="${110 - hf}" width="40" height="${hf}" rx="4" fill="#4c45ef"/><text x="${x + 20}" y="128" fill="#5b6b88" font-size="10" text-anchor="middle">${v.m.slice(5)}</text>`; }).join('');
    const act = []; TABLES.forEach((x) => DB[x].forEach((r) => act.push({ t: x, r }))); act.sort((a, b) => b.r.created_at.localeCompare(a.r.created_at));
    const lab = { assets: (r) => `${t('Added asset')} “${r.name}”`, vehicles: (r) => `${t('Added vehicle')} “${r.name}”`, documents: (r) => `${t('Added document')} “${r.title}”`, service_records: (r) => `${t('Logged service')} “${r.title}”`, fuel_logs: (r) => `${t('Logged fuel on')} ${r.fuel_date}`, trips: (r) => `${t('Logged trip to')} ${r.destination}` };
    const cl = checklist(), done = cl.filter((c) => c[1]).length, pct = Math.round(done / cl.length * 100);
    const setup = done < cl.length ? `<section class="setup" aria-label="${esc(t('Get set up'))}"><div class="top"><div><b>${esc(t('Get set up'))}</b><div class="muted">${done}/${cl.length} ${esc(t('done'))} · ${pct}%</div></div><button class="pri" type="button" data-qaid="scan">${I('camera')} ${esc(t('Scan a bill'))}</button></div><div class="meter" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>
      <ul class="todo">${cl.map((c) => `<li class="${c[1] ? 'done' : ''}"><span class="dot">${c[1] ? I('check') : ''}</span><span>${c[1] ? esc(t(c[0])) : `<a href="#${c[2]}">${esc(t(c[0]))}</a>`}</span></li>`).join('')}</ul></section>` : '';
    view.innerHTML = `<h1>${esc(t('Dashboard'))}</h1><p class="lead2">${esc(t('Everything below comes from your own records.'))}</p>${setup}
    <div class="grid">
      <div class="stat"><b>${DB.assets.length}</b>${esc(t('Registered assets'))}</div><div class="stat ok"><b>${active}</b>${esc(t('Active warranties'))}</div>
      <div class="stat warn"><b>${expiring}</b>${esc(t('Warranties expiring (30 days)'))}</div><div class="stat warn"><b>${upcoming}</b>${esc(t('Upcoming maintenance / expiries'))}</div>
      <div class="stat bad"><b>${over}</b>${esc(t('Overdue tasks'))}</div><div class="stat"><b>${money(svc + fuel)}</b>${esc(t('Total vehicle expenses'))}</div></div>
    <div class="two"><div><h2>${esc(t('Reminders'))}</h2>${rem.length ? rem.map((r) => `<div class="alert ${r.lvl}">${I(r.lvl === 'bad' ? 'alert' : 'clock')}<span>${esc(r.txt)}</span></div>`).join('') : `<div class="empty">${esc(t('Nothing due. Add warranties, documents and service records to get reminders.'))}</div>`}
      <h2>${esc(t('Fuel'))}</h2><div class="panel">${esc(t('Fuel spent'))}: <b>${money(fuel)}</b> · ${DB.fuel_logs.length} ${esc(t('record(s)'))}<br>${last ? `${esc(t('Latest tank-to-tank average'))}: <b>${fs[last.id].avg.toFixed(2)} ${last.unit === 'gallon' ? 'mpg' : 'km/L'}</b>` : esc(t('Averages appear after two full-tank records for a vehicle.'))}</div></div>
      <div><h2>${esc(t('Monthly vehicle spend'))}</h2><div class="panel"><svg viewBox="0 0 360 136" role="img" aria-label="${esc(t('Fuel and service spend for the last six months'))}" width="100%">${bars}</svg><span class="chip" style="color:#4c45ef">${esc(t('Fuel'))}</span><span class="chip" style="color:#1c7bd8">${esc(t('Service'))}</span></div>
      <h2>${esc(t('Recent activity'))}</h2>${act.slice(0, 6).map((a) => `<div class="card" style="padding:9px 12px;margin-bottom:6px">${esc(lab[a.t](a.r))} <span class="muted">· ${new Date(a.r.created_at).toLocaleDateString()}</span></div>`).join('') || `<div class="empty">${esc(t('No activity yet.'))}</div>`}</div></div>`;
  }

  /* ---------- module list pages ---------- */
  function page(key) {
    const m = M[key];
    const vals = [...new Set(DB[m.t].map((r) => r[m.filter]).filter(Boolean))];
    const lbl = (v) => (m.filter === 'vehicle_id' ? vname(v) : m.filter === 'type' ? t(v === 'car' ? 'Car' : 'Motorcycle') : t(v));
    const slug = (x) => x.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
    const tiles = key === 'assets' ? `<div class="cats">${CATS.map((c) => `<button type="button" class="cat ${S.f === c ? 'on' : ''}" data-cat="${esc(c)}" style="--img:url(/images/cat/${slug(c)}.jpg)" aria-pressed="${S.f === c}">${esc(t(c))}<small>${DB.assets.filter((x) => x.category === c).length || ''}</small></button>`).join('')}</div>` : '';
    view.innerHTML = `<h1>${esc(t(m.title))}</h1>${tiles}
    <div class="bar"><input id="q" type="search" placeholder="${esc(t('Search…'))}" aria-label="${esc(t('Search'))}" value="${esc(S.q)}"><select id="flt" aria-label="${esc(t('Filter'))}"><option value="">${esc(t('All'))}</option>${vals.map((v) => `<option value="${esc(v)}" ${S.f === v ? 'selected' : ''}>${esc(lbl(v))}</option>`).join('')}</select>
      ${key === 'documents' ? `<button class="sec" type="button" data-act="bulk">${I('plus')} ${esc(t('Upload many'))}</button>` : ''}<button class="pri" type="button" data-act="add">${esc(t(m.add))}</button></div>
    ${key === 'fuel' ? `<p class="muted">${esc(t('Averages are exact between two full-tank fills. Partial fills are included in the next full-tank average, and the first full tank is only a baseline.'))}</p>` : ''}<div id="list"></div>`;
    $('#q').oninput = (e) => { S.q = e.target.value; rows(key); };
    $('#flt').onchange = (e) => { S.f = e.target.value; rows(key); };
    rows(key);
  }
  function cardHtml(key, x, showModule) {
    const m = M[key], [h, s, c] = m.head(x);
    const fl = (x.files || []).map((f) => `<button type="button" data-act="open" data-path="${esc(f.path)}">${I('clip')} ${esc(f.name)}</button>`).join('');
    const rep = ['assets', 'vehicles'].includes(key) ? `<button type="button" data-act="report">${I('print')} ${esc(t('Report'))}</button><button type="button" data-act="share">${I('share')} ${esc(t('Share'))}</button>` : '';
    return `<div class="card" data-id="${x.id}" data-key="${key}"><h3>${showModule ? `<span class="muted">${I(m.ic)} </span>` : ''}${esc(h)}</h3><div class="sub">${esc(s)}</div><div class="chips">${c}</div><div class="acts">${fl}${rep}<button type="button" data-act="edit">${I('edit')} ${esc(t('Edit'))}</button><button type="button" class="dng" data-act="del">${I('trash')} ${esc(t('Delete'))}</button></div></div>`;
  }
  function rows(key) {
    const m = M[key], q = S.q.toLowerCase();
    const r = DB[m.t].filter((x) => (!S.f || x[m.filter] === S.f) && (!q || JSON.stringify(Object.values(x)).toLowerCase().includes(q)));
    $('#list').innerHTML = r.length ? r.map((x) => cardHtml(key, x)).join('') : `<div class="empty">${esc(DB[m.t].length ? t('No records match your search.') : `${t('No records yet. Use')} “${t(m.add)}” ${t('to create your first one.')}`)}</div>`;
  }

  /* ---------- global search ---------- */
  function searchView() {
    const q = S.gq.trim().toLowerCase();
    let html = '', n = 0;
    if (q) Object.entries(TBL2KEY).forEach(([tb, key]) => {
      const hits = DB[tb].filter((x) => JSON.stringify(Object.values(x).filter((v) => typeof v !== 'object')).toLowerCase().includes(q) || String(x.ocr_text || '').toLowerCase().includes(q));
      n += hits.length; html += hits.slice(0, 30).map((x) => cardHtml(key, x, true)).join('');
    });
    view.innerHTML = `<h1>${esc(t('Search'))}</h1><p class="lead2">${q ? `${n} ${esc(t('result(s) for'))} “${esc(S.gq)}”` : esc(t('Type in the search box above.'))}</p>${html || (q ? `<div class="empty">${esc(t('Nothing found.'))}</div>` : '')}`;
  }

  /* ---------- forms ---------- */
  function fieldHtml([k, l, ty, req, opts, def], v) {
    const val = v === undefined || v === null ? (def ?? '') : v, rq = req ? 'required' : '', L = esc(t(l));
    const lab = `<label for="f_${k}">${L}${req ? ' *' : ''}</label>`;
    if (ty === 'checkbox') return `<div class="ck w"><input type="checkbox" id="f_${k}" name="${k}" ${val ? 'checked' : ''}><label for="f_${k}">${L}</label></div>`;
    if (ty === 'textarea') return `<div class="w">${lab}<textarea id="f_${k}" name="${k}" rows="2">${esc(val)}</textarea></div>`;
    if (ty === 'select') return `<div>${lab}<select id="f_${k}" name="${k}" ${rq}>${opts.map((o) => { o = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(o[0])}" ${o[0] === val ? 'selected' : ''}>${esc(t(o[1]))}</option>`; }).join('')}</select></div>`;
    if (ty === 'vehicle' || ty === 'asset') { const src = ty === 'vehicle' ? DB.vehicles : DB.assets; return `<div>${lab}<select id="f_${k}" name="${k}" ${rq}><option value="">${req ? esc(t('Choose…')) : '—'}</option>${src.map((o) => `<option value="${o.id}" ${o.id === val ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>`; }
    return `<div>${lab}<input id="f_${k}" name="${k}" type="${ty}" ${ty === 'number' ? 'step="any" min="0"' : ''} value="${esc(val)}" ${rq}></div>`;
  }
  function scanHtml(kind) {
    return `<div class="w scan"><b>${I('camera')} ${esc(t(kind === 'documents' ? 'Scan a document' : 'Scan a bill or warranty card'))}</b>
    <p class="muted" style="margin:4px 0 8px">${esc(t('Take a photo or choose one. LifeVault reads it on your device and fills the form below. You check everything, then press Save.'))}</p>
    <div class="row"><button type="button" class="pri" id="scan-cam">${esc(t('Take photo'))}</button><button type="button" class="sec" id="scan-pick">${esc(t('Choose image'))}</button></div>
    <input type="file" id="scan-in-cam" accept="image/*" capture="environment" hidden><input type="file" id="scan-in-pick" accept="image/*" hidden>
    <div id="scan-msg" class="muted" role="status" aria-live="polite" style="margin-top:8px"></div>
    <details id="scan-raw" hidden><summary>${esc(t('Text the scanner read'))}</summary><pre id="scan-txt"></pre></details></div>`;
  }
  function openForm(key, id) {
    const m = M[key], rec = id ? DB[m.t].find((r) => r.id === id) : null;
    if (['fuel', 'trips'].includes(key) && !DB.vehicles.length) { toast(t('Add a vehicle first')); location.hash = '#vehicles'; return; }
    const old = rec ? rec.files || [] : [];
    const tpl = key === 'documents' && !rec ? `<div class="w"><label>${esc(t('Quick pick'))}</label><div class="tpl">${TEMPLATES.map(([n, c]) => `<button type="button" data-tpl="${esc(n)}" data-cat="${esc(c)}">${esc(t(n))}</button>`).join('')}</div></div>` : '';
    $('#dlg').innerHTML = `<form id="frm" novalidate><h2>${esc(t(rec ? 'Edit' : m.add))}</h2><div class="f">${m.scan ? scanHtml(m.scan) : ''}${tpl}${m.f.map((f) => fieldHtml(f, rec ? rec[f[0]] : undefined)).join('')}
    ${m.files ? `<div class="w"><label for="f_upl">${esc(t('Attachments'))}: ${esc(t(m.files))} (JPG, PNG, WebP, PDF, max ${MAXMB} MB)</label><input id="f_upl" name="upl" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf">${old.map((f) => `<label class="ck"><input type="checkbox" name="rm" value="${esc(f.path)}"> ${esc(t('Remove'))} ${esc(f.name)}</label>`).join('')}</div>` : ''}</div>
    <div id="ferr" class="err" style="display:none" role="alert"></div>
    <div class="bar" style="justify-content:flex-end"><button type="button" class="sec" id="cancel">${esc(t('Cancel'))}</button><button class="pri" type="submit">${esc(t('Save'))}</button></div></form>`;
    $('#dlg').showModal(); $('#cancel').onclick = () => $('#dlg').close();
    const form = $('#frm');
    form.addEventListener('input', (e) => { e.target.dataset.touched = '1'; e.target.classList.remove('autofilled'); });
    form.addEventListener('change', (e) => { e.target.dataset.touched = '1'; e.target.classList.remove('autofilled'); });
    form.querySelectorAll('[data-tpl]').forEach((b) => { b.onclick = () => { const ti = form.elements.title, ca = form.elements.category; ti.value = b.dataset.tpl; ti.dataset.touched = '1'; ca.value = b.dataset.cat; const e = form.elements.expiry_date; if (e) e.focus(); }; });
    if (m.scan) setupScan(form, !!rec, m.scan);
    form.onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; $('#ferr').style.display = 'none';
      try { await save(key, id, form); $('#dlg').close(); toast(t('Saved')); route(); } catch (x) { $('#ferr').textContent = x.message || t('Could not save.'); $('#ferr').style.display = 'block'; } b.disabled = false; };
    return form;
  }
  async function uploadFiles(table, files) {
    const up = [];
    for (const f of files) {
      if (!OKTYPES.includes(f.type)) throw new Error(`${f.name}: ${t('only JPG, PNG, WebP or PDF files are allowed.')}`);
      if (f.size > MAXMB * 1048576) throw new Error(`${f.name}: ${t('is larger than')} ${MAXMB} MB.`);
      const path = `${uid}/${table}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
      const { error } = await sb.storage.from('vault').upload(path, f, { contentType: f.type }); if (error) throw error;
      up.push({ path, name: f.name, type: f.type });
    }
    return up;
  }
  async function save(key, id, form) {
    const m = M[key], p = {};
    for (const [k, l, ty, req] of m.f) { const el = form.elements[k]; let v;
      if (ty === 'checkbox') v = el.checked; else { v = el.value.trim(); if (v === '') v = null; else if (ty === 'number') { v = Number(v); if (!isFinite(v) || v < 0) throw new Error(`${t(l)}: ${t('must be a number of zero or more.')}`); } }
      if (req && v === null) throw new Error(`${t(l)} ${t('is required.')}`); p[k] = v; }
    if (m.check) m.check(p);
    if (m.ocr && form.dataset.ocr) p.ocr_text = form.dataset.ocr;
    const rec = id ? DB[m.t].find((r) => r.id === id) : null, old = rec ? rec.files || [] : [];
    const rmPaths = [...form.querySelectorAll('input[name=rm]:checked')].map((x) => x.value);
    const inp = form.elements.upl, up = await uploadFiles(m.t, inp ? [...inp.files] : []);
    p.files = [...old.filter((f) => !rmPaths.includes(f.path)), ...up];
    const { error } = id ? await sb.from(m.t).update(p).eq('id', id) : await sb.from(m.t).insert(p);
    if (error) { if (up.length) sb.storage.from('vault').remove(up.map((f) => f.path)); throw error; }
    if (rmPaths.length) await sb.storage.from('vault').remove(rmPaths);
    const vo = { fuel: p.odometer, trips: p.end_odometer, service: p.reading }[key], v = p.vehicle_id && DB.vehicles.find((x) => x.id === p.vehicle_id);
    if (vo != null && v && vo > Number(v.odometer || 0)) await sb.from('vehicles').update({ odometer: vo }).eq('id', v.id);
    await load();
  }
  async function del(key, id) {
    const m = M[key], rec = DB[m.t].find((r) => r.id === id);
    if (!confirm(t('Delete this record') + ((rec.files || []).length ? ' ' + t('and its files') : '') + '? ' + t('This cannot be undone.'))) return;
    const { error } = await sb.from(m.t).delete().eq('id', id); if (error) return toast(error.message);
    if ((rec.files || []).length) await sb.storage.from('vault').remove(rec.files.map((f) => f.path));
    await load(); toast(t('Deleted')); route();
  }

  /* ---------- bulk document upload ---------- */
  function bulkDocs() {
    $('#dlg').innerHTML = `<form id="bf"><h2>${esc(t('Upload many'))}</h2><p class="muted">${esc(t('Choose several photos or PDFs. One document is created for each file; you can edit titles later.'))}</p>
    <label for="bf-cat">${esc(t('Category'))}</label><select id="bf-cat">${DOC_CATS.map((c) => `<option value="${c}">${esc(t(c))}</option>`).join('')}</select>
    <label for="bf-files" style="margin-top:10px">${esc(t('Files'))}</label><input id="bf-files" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf">
    <div id="bf-msg" class="muted" style="margin-top:10px" role="status"></div>
    <div class="bar" style="justify-content:flex-end"><button type="button" class="sec" id="bf-x">${esc(t('Cancel'))}</button><button class="pri" type="submit">${esc(t('Upload'))}</button></div></form>`;
    $('#dlg').showModal(); $('#bf-x').onclick = () => $('#dlg').close();
    $('#bf').onsubmit = async (e) => { e.preventDefault(); const b = e.submitter, files = [...$('#bf-files').files], msg = $('#bf-msg'); if (!files.length) { msg.textContent = t('Choose at least one file.'); return; }
      b.disabled = true; let ok = 0;
      try { for (const f of files) { msg.textContent = `${t('Uploading')} ${ok + 1}/${files.length}…`; const up = await uploadFiles('documents', [f]);
          const title = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || 'Document';
          const { error } = await sb.from('documents').insert({ title, category: $('#bf-cat').value, files: up }); if (error) { sb.storage.from('vault').remove(up.map((x) => x.path)); throw error; } ok++; }
        await load(); $('#dlg').close(); toast(`${ok} ${t('document(s) added')}`); route();
      } catch (x) { msg.textContent = `${ok} ${t('added')}. ${x.message || ''}`; await load().catch(() => {}); }
      b.disabled = false; };
  }

  /* ---------- receipt scanner (OCR runs in the browser) ---------- */
  let tessLoad = null;
  function loadTess() {
    if (window.Tesseract) return Promise.resolve();
    return tessLoad || (tessLoad = new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; s.onload = ok; s.onerror = () => { tessLoad = null; no(new Error(t('Could not load the scanner. Check your internet connection and try again.'))); }; document.head.appendChild(s); }));
  }
  function loadImg(file) { return new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error(t('This image could not be opened. Try a JPG or PNG photo.'))); }; i.src = u; }); }
  async function prepImage(file) {
    const img = await loadImg(file), k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const col = document.createElement('canvas'); col.width = w; col.height = h; col.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((ok) => col.toBlob(ok, 'image/jpeg', 0.85));
    const g = document.createElement('canvas'); g.width = w; g.height = h; const ctx = g.getContext('2d'); ctx.drawImage(col, 0, 0);
    const d = ctx.getImageData(0, 0, w, h), px = d.data, hist = new Array(256).fill(0);
    for (let i = 0; i < px.length; i += 4) { const v = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) | 0; px[i] = v; hist[v]++; }
    const n = w * h; let lo = 0, hi = 255, a = 0; while (lo < 255 && (a += hist[lo]) < n * 0.02) lo++; a = 0; while (hi > 0 && (a += hist[hi]) < n * 0.02) hi--;
    const sc = hi > lo + 20 ? 255 / (hi - lo) : 1;
    for (let i = 0; i < px.length; i += 4) { const v = Math.max(0, Math.min(255, (px[i] - lo) * sc)); px[i] = px[i + 1] = px[i + 2] = v; }
    ctx.putImageData(d, 0, 0);
    return { blob, gray: g };
  }
  function setupScan(form, editing, kind) {
    const msg = $('#scan-msg'), say = (x) => { msg.textContent = x; }, btns = [$('#scan-cam'), $('#scan-pick')];
    $('#scan-cam').onclick = () => $('#scan-in-cam').click(); $('#scan-pick').onclick = () => $('#scan-in-pick').click();
    const run = async (file) => {
      if (!file) return;
      if (!/^image\//.test(file.type)) return say(t('Please choose an image (photo) of the bill.'));
      btns.forEach((b) => (b.disabled = true));
      try {
        say(t('Preparing photo…')); const { blob, gray } = await prepImage(file);
        say(t('Loading scanner (first time only)…')); await loadTess();
        const worker = await Tesseract.createWorker('eng', 1, { logger: (m) => { if (m.status === 'recognizing text') say(t('Reading text…') + ' ' + Math.round(m.progress * 100) + '%'); } });
        let text = ''; try { text = (await worker.recognize(gray)).data.text; } finally { await worker.terminate(); }
        if (!document.body.contains(form)) return;
        $('#scan-txt').textContent = text; $('#scan-raw').hidden = !text.trim();
        form.dataset.ocr = text.trim().slice(0, 20000);
        const found = kind === 'documents' ? window.LVParse.parseDocument(text, todayStr()) : window.LVParse.parse(text, todayStr()), labels = [];
        Object.entries(found).forEach(([k, v]) => {
          const el = form.elements[k]; if (!el || el.dataset.touched) return;
          if (el.value !== '' && !(!editing && (k === 'category' || k === 'currency'))) return;
          if (String(el.value) === String(v)) return;
          el.value = v; el.classList.add('autofilled'); labels.push(t((form.querySelector(`label[for="f_${k}"]`) || {}).textContent || k).replace(/\s*\*$/, ''));
        });
        const upl = form.elements.upl;
        if (upl && window.DataTransfer) { const dt = new DataTransfer(); [...upl.files].forEach((f) => dt.items.add(f)); dt.items.add(new File([blob], 'scan-' + todayStr() + '.jpg', { type: 'image/jpeg' })); upl.files = dt.files; }
        say(labels.length ? `${t('Filled')} ${labels.length}: ${labels.join(', ')}. ${t('The photo was added to attachments. Please check every value before saving.')}` : t('Could not read useful details. Try a brighter, flat photo with the whole bill in view, or fill the form by hand.'));
      } catch (x) { say(x.message || t('Scanning failed. You can still fill the form by hand.')); }
      btns.forEach((b) => (b.disabled = false));
    };
    const pick = (e) => { const f = e.target.files[0]; e.target.value = ''; run(f); };
    $('#scan-in-cam').onchange = pick; $('#scan-in-pick').onchange = pick;
    form._scanFile = run;
  }

  /* ---------- reports and sharing ---------- */
  function lines(key, r) {
    if (key === 'assets') return [[t('Category'), r.category], [t('Brand'), r.brand], [t('Model'), r.model], [t('Serial number'), r.serial_number], [t('Purchase date'), r.purchase_date], [t('Purchase price'), r.price != null ? `${r.currency || ''} ${money(r.price)}` : ''], [t('Store / seller'), r.seller], [t('Warranty (months)'), r.warranty_months], [t('Warranty expiry'), r.warranty_expiry ? `${r.warranty_expiry} (${days(r.warranty_expiry)}${t('d')})` : ''], [t('Notes'), r.notes]];
    return [[t('Type'), r.type === 'car' ? t('Car') : t('Motorcycle')], [t('Registration no.'), r.registration], [t('Model / year'), r.model], [t('Current odometer'), money(r.odometer)], [t('Notes'), r.notes]];
  }
  function summaryText(key, r) { return [`LifeVault: ${r.name}`, ...lines(key, r).filter((x) => x[1] !== '' && x[1] != null).map((x) => `${x[0]}: ${x[1]}`)].join('\n'); }
  async function shareSummary(key, id) {
    const r = DB[M[key].t].find((x) => x.id === id), text = summaryText(key, r);
    try { if (navigator.share) { await navigator.share({ title: r.name, text }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast(t('Summary copied')); } catch (e) { toast(t('Could not copy')); }
  }
  async function report(key, id) {
    const w = window.open('', '_blank'); if (!w) return toast(t('Allow pop-ups to open the report.'));
    const r = DB[M[key].t].find((x) => x.id === id);
    const imgs = []; for (const f of (r.files || []).filter((x) => /^image\//.test(x.type)).slice(0, 4)) { const { data } = await sb.storage.from('vault').createSignedUrl(f.path, 3600); if (data) imgs.push(data.signedUrl); }
    const rows2 = lines(key, r).filter((x) => x[1] !== '' && x[1] != null).map((x) => `<tr><th>${esc(x[0])}</th><td>${esc(x[1])}</td></tr>`).join('');
    const sv = DB.service_records.filter((x) => (key === 'assets' ? x.asset_id : x.vehicle_id) === id).sort((a, b) => b.service_date.localeCompare(a.service_date));
    const fu = key === 'vehicles' ? DB.fuel_logs.filter((x) => x.vehicle_id === id).sort((a, b) => b.fuel_date.localeCompare(a.fuel_date)).slice(0, 15) : [];
    const tot = sv.reduce((a, x) => a + Number(x.cost || 0), 0);
    const tbl = (title, head, body) => body ? `<h2>${esc(title)}</h2><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table>` : '';
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(r.name)} - LifeVault</title><style>body{font:15px/1.5 system-ui,Arial,sans-serif;color:#10254b;max-width:780px;margin:24px auto;padding:0 18px}h1{margin:0}h2{margin:22px 0 6px;font-size:1.05rem}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfd9ec;padding:7px 10px;text-align:left;vertical-align:top;font-size:.92rem}th{background:#eef3ff;width:34%}.ph{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-top:10px}.ph img{width:100%;border:1px solid #cfd9ec;border-radius:8px}.m{color:#5b6b88;font-size:.85rem}button{margin:12px 0;padding:9px 16px;border-radius:9px;border:0;background:#2b6df0;color:#fff;font-weight:700;cursor:pointer}@media print{button{display:none}}</style></head><body>
    <button onclick="window.print()">${esc(t('Print / Save as PDF'))}</button><h1>${esc(r.name)}</h1><div class="m">${esc(t(key === 'assets' ? 'Asset and warranty report' : 'Vehicle report'))} · ${esc(todayStr())} · LifeVault</div>
    <h2>${esc(t('Details'))}</h2><table>${rows2}</table>
    ${tbl(t('Service history') + (tot ? ` (${t('Total')} ${money(tot)})` : ''), [t('Date'), t('Service'), t('Cost'), t('Next')], sv.map((x) => `<tr><td>${esc(x.service_date)}</td><td>${esc(x.title)}</td><td>${money(x.cost)}</td><td>${esc(x.next_service_date || '')}</td></tr>`).join(''))}
    ${tbl(t('Recent fuel'), [t('Date'), t('Odometer'), t('Fuel quantity'), t('Total')], fu.map((x) => `<tr><td>${esc(x.fuel_date)}</td><td>${money(x.odometer)}</td><td>${x.quantity} ${x.unit}</td><td>${money(x.total)}</td></tr>`).join(''))}
    ${imgs.length ? `<h2>${esc(t('Attachments'))}</h2><div class="ph">${imgs.map((u) => `<img src="${esc(u)}" alt="">`).join('')}</div>` : ''}
    <p class="m">${esc(t('Generated from the owner’s own records. Check original documents for official terms.'))}</p></body></html>`;
    w.document.open(); w.document.write(html); w.document.close();
  }

  /* ---------- backup + settings ---------- */
  function backup() {
    const last = lsGet('lv_backup_' + uid);
    view.innerHTML = `<h1>${esc(t('Backup & Restore'))}</h1><div class="panel"><p><b>${esc(t('Included'))}:</b> ${esc(t('all your assets, vehicles, service records, fuel logs, trips and documents (data and file references).'))}<br><b>${esc(t('Not included'))}:</b> ${esc(t('the uploaded image/PDF files themselves. They stay in your private cloud storage and are re-linked on restore only if they still exist.'))}</p>
    <p class="muted">${esc(t('Last backup downloaded from this browser'))}: ${last ? new Date(last).toLocaleString() : esc(t('never'))}</p><button class="pri" type="button" id="exp">${I('download')} ${esc(t('Download backup'))}</button></div>
    <h2>${esc(t('Restore'))}</h2><div class="panel"><p>${esc(t('Restoring adds or overwrites records with the same ID in your account. It never touches other users.'))}</p><input type="file" id="rst" accept=".json,application/json"><div id="rmsg"></div></div>`;
    $('#exp').onclick = () => { const o = { app: 'LifeVault', version: 1, exported_at: new Date().toISOString(), tables: {} }; TABLES.forEach((x) => (o.tables[x] = DB[x]));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' })); a.download = `lifevault-backup-${todayStr()}.json`; a.click();
      lsSet('lv_backup_' + uid, new Date().toISOString()); toast(t('Backup downloaded')); backup(); };
    $('#rst').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const box = $('#rmsg');
      try { const o = JSON.parse(await f.text()); if (o.app !== 'LifeVault' || !o.tables) throw new Error(t('This is not a LifeVault backup file.'));
        const n = TABLES.reduce((a, x) => a + (Array.isArray(o.tables[x]) ? o.tables[x].length : 0), 0); if (!confirm(`${t('Restore')} ${n} ${t('record(s)')}?`)) return;
        for (const x of TABLES) { const rs = (o.tables[x] || []).map((r) => { const c = { ...r, user_id: uid }; delete c.distance; return c; }); if (rs.length) { const { error } = await sb.from(x).upsert(rs); if (error) throw new Error(`${x}: ${error.message}`); } }
        await load(); box.innerHTML = `<p class="chip ok">${esc(t('Restored'))} ${n} ${esc(t('record(s)'))}.</p>`; toast(t('Restored')); }
      catch (x) { box.innerHTML = `<div class="err">${esc(x.message)}</div>`; } };
  }
  function settings() {
    const p = 'Notification' in window ? Notification.permission : 'unsupported';
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    view.innerHTML = `<h1>${esc(t('Settings'))}</h1>
    <h2>${esc(t('Language'))}</h2><div class="panel"><label for="lang">${esc(t('Interface language'))}</label><select id="lang"><option value="en" ${LI.lang === 'en' ? 'selected' : ''}>English</option><option value="ur" ${LI.lang === 'ur' ? 'selected' : ''}>اردو (Urdu)</option></select></div>
    <h2>${esc(t('Reminders'))}</h2><div class="panel"><div class="ck" style="display:flex;gap:10px;align-items:center"><input type="checkbox" id="em" ${SET.email_reminders ? 'checked' : ''}><label for="em" style="margin:0">${esc(t('Email me about warranties, documents and services that are due'))}</label></div>
    <p class="muted" style="margin-top:10px">${esc(t('Reminders also appear on your dashboard. Browser notifications only work while the app is open.'))}</p>
    <p>${esc(t('Browser notifications'))}: <b>${esc(p)}</b></p>${p === 'default' ? `<button class="pri" type="button" id="np">${esc(t('Allow notifications'))}</button>` : ''}</div>
    <h2>${esc(t('Install on your phone'))}</h2><div class="panel">${standalone ? `<p>${esc(t('LifeVault is installed on this device.'))}</p>` : installEvt ? `<button class="pri" type="button" id="inst">${I('download')} ${esc(t('Install LifeVault'))}</button>` : `<p class="muted">${esc(ios ? t('On iPhone: tap the Share button in Safari, then “Add to Home Screen”.') : t('Open the browser menu and choose “Install app” or “Add to Home screen”.'))}</p>`}</div>
    <h2>${esc(t('Account'))}</h2><div class="panel">${esc(t('Signed in as'))} ${esc(session.user.email)}.<br><button class="sec" type="button" id="pw" style="margin-top:8px">${esc(t('Send password reset email'))}</button></div>
    <h2>${esc(t('Delete my account'))}</h2><div class="panel"><p>${esc(t('This permanently deletes your account, all records and all uploaded files. Download a backup first. This cannot be undone.'))}</p>
    <label for="dc">${esc(t('Type DELETE to confirm'))}</label><input id="dc" autocomplete="off" style="max-width:240px"><div id="dmsg"></div><button class="sec" type="button" id="dacc" style="margin-top:10px;color:var(--bad);border-color:#f0c4cc">${I('trash')} ${esc(t('Delete my account'))}</button></div>`;
    $('#lang').onchange = async (e) => { LI.setLang(e.target.value); await saveSettings({ language: e.target.value }); route(); };
    $('#em').onchange = async (e) => { await saveSettings({ email_reminders: e.target.checked }); toast(t('Saved')); };
    const b = $('#np'); if (b) b.onclick = async () => { await Notification.requestPermission(); settings(); };
    const bi = $('#inst'); if (bi) bi.onclick = async () => { installEvt.prompt(); await installEvt.userChoice; installEvt = null; settings(); };
    $('#pw').onclick = async () => { const { error } = await sb.auth.resetPasswordForEmail(session.user.email, { redirectTo: location.origin + '/login' }); toast(error ? error.message : t('Reset email sent')); };
    $('#dacc').onclick = async () => {
      const box = $('#dmsg'); if ($('#dc').value.trim() !== 'DELETE') { box.innerHTML = `<div class="err">${esc(t('Type DELETE in capital letters to confirm.'))}</div>`; return; }
      if (!confirm(t('Delete your account and all data now?'))) return;
      $('#dacc').disabled = true; box.textContent = t('Deleting…');
      try { const { data, error } = await sb.functions.invoke('delete-account', { body: { confirm: 'DELETE' } }); if (error || (data && data.error)) throw new Error((error && error.message) || data.error);
        await sb.auth.signOut(); location.href = '/?deleted=1'; }
      catch (x) { box.innerHTML = `<div class="err">${esc(t('Could not delete the account'))}: ${esc(x.message || '')}. ${esc(t('Please email us and we will delete it.'))}</div>`; $('#dacc').disabled = false; }
    };
  }

  /* ---------- routing + events ---------- */
  function route() {
    const k = location.hash.slice(1) || 'dashboard'; nav(k === 'search' ? '' : k);
    if (k === 'dashboard') dashboard(); else if (k === 'search') searchView(); else if (M[k]) page(k); else if (k === 'backup') backup(); else if (k === 'settings') settings(); else dashboard();
  }
  window.addEventListener('hashchange', () => { if (location.hash !== '#search') { S.q = ''; S.f = ''; } closeMenu(); route(); window.scrollTo(0, 0); view.focus({ preventScroll: true }); });
  $('#gform').onsubmit = (e) => { e.preventDefault(); S.gq = $('#gq').value; if (location.hash === '#search') route(); else location.hash = '#search'; };
  $('#qa-btn').onclick = (e) => { e.stopPropagation(); if ($('#qa').dataset.open) return closeMenu(); menu(ADD_ITEMS); e.currentTarget.setAttribute('aria-expanded', 'true'); };
  document.addEventListener('click', (e) => { if ($('#qa').dataset.open && !e.target.closest('#qa') && !e.target.closest('#qa-btn') && !e.target.closest('[data-qa],[data-more]')) closeMenu(); });
  function quickAdd(id) {
    closeMenu();
    if (id.startsWith('go:')) { location.hash = '#' + id.slice(3); return; }
    if (id === 'scan' || id === 'scandoc') { const key = id === 'scan' ? 'assets' : 'documents'; if (location.hash !== '#' + key) location.hash = '#' + key; const f = openForm(key); if (f) { const c = $('#scan-in-cam'); if (c) c.click(); } return; }
    if (location.hash !== '#' + id) location.hash = '#' + id;
    openForm(id);
  }
  document.addEventListener('click', async (e) => {
    const qa = e.target.closest('[data-qaid]'); if (qa) { quickAdd(qa.dataset.qaid); return; }
    if (e.target.closest('[data-qa]')) { e.stopPropagation(); if ($('#qa').dataset.open) return closeMenu(); menu(ADD_ITEMS); return; }
    if (e.target.closest('[data-more]')) { e.stopPropagation(); if ($('#qa').dataset.open) return closeMenu(); menu(MORE_ITEMS); return; }
  });
  view.addEventListener('click', async (e) => {
    const ct = e.target.closest('[data-cat]'); if (ct) { S.f = S.f === ct.dataset.cat ? '' : ct.dataset.cat; page('assets'); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const card = b.closest('.card'), id = card && card.dataset.id, key = (card && card.dataset.key) || location.hash.slice(1);
    const a = b.dataset.act;
    if (a === 'add') openForm(key); else if (a === 'edit') openForm(key, id); else if (a === 'del') del(key, id); else if (a === 'bulk') bulkDocs();
    else if (a === 'report') report(key, id); else if (a === 'share') shareSummary(key, id);
    else if (a === 'open') { const { data, error } = await sb.storage.from('vault').createSignedUrl(b.dataset.path, 120); if (error) toast(error.message); else window.open(data.signedUrl, '_blank', 'noopener'); }
  });

  /* ---------- files shared into the installed app ---------- */
  async function consumeShare() {
    if (!/[?&]shared=1/.test(location.search)) return;
    history.replaceState(null, '', '/app');
    try {
      const c = await caches.open('lv-share'), keys = await c.keys(), files = [];
      for (const k of keys) { const r = await c.match(k), b = await r.blob(); files.push(new File([b], decodeURIComponent(r.headers.get('X-Name') || 'shared'), { type: b.type || r.headers.get('Content-Type') || '' })); }
      await Promise.all(keys.map((k) => c.delete(k)));
      if (!files.length) return;
      const img = files.find((f) => /^image\//.test(f.type));
      if (img) { location.hash = '#assets'; const f = openForm('assets'); if (f && f._scanFile) f._scanFile(img); }
      else { location.hash = '#documents'; const f = openForm('documents'); const upl = f && f.elements.upl; if (upl && window.DataTransfer) { const dt = new DataTransfer(); files.forEach((x) => dt.items.add(x)); upl.files = dt.files; } }
    } catch (e) { /* ignore */ }
  }

  try { await load(); } catch (x) { view.innerHTML = `<div class="err">${esc(t('Could not load your data'))}: ${esc(x.message)}. ${esc(t('Check that schema.sql was run in Supabase.'))}</div>`; return; }
  route();
  consumeShare();
  if (/[?&]action=scan/.test(location.search)) { history.replaceState(null, '', '/app'); location.hash = '#assets'; openForm('assets'); }
  if ('Notification' in window && Notification.permission === 'granted') {
    const key = 'lv_notified_' + uid;
    if (lsGet(key) !== todayStr()) { reminders().slice(0, 3).forEach((r) => new Notification('LifeVault', { body: r.txt })); lsSet(key, todayStr()); }
  }
})();
