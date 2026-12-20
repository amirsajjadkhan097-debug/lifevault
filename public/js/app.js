(async function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view');
  if (!window.lvConfigured) { view.innerHTML = '<div class="err">Cloud storage is not configured. Add SUPABASE_URL and SUPABASE_ANON_KEY in Vercel and redeploy (see SETUP.md). Nothing is being saved.</div><a href="/login">Back to sign in</a>'; return; }
  const sb = window.lvClient;
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { const h = location.hash.slice(1); location.href = '/login' + (/^[a-z]+$/.test(h) ? '?next=' + h : ''); return; }
  const uid = session.user.id;
  $('#who').textContent = session.user.email;
  $('#out').onclick = async () => { await sb.auth.signOut(); location.href = '/login'; };

  const TABLES = ['vehicles', 'assets', 'documents', 'service_records', 'fuel_logs', 'trips'];
  const DB = {};
  const MAXMB = 10, OKTYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
  const pad = (n) => String(n).padStart(2, '0');
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const days = (s) => Math.round((new Date(s + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 864e5);
  const money = (n) => (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const vname = (id) => (DB.vehicles.find((v) => v.id === id) || {}).name || 'Unknown vehicle';
  const aname = (id) => (DB.assets.find((v) => v.id === id) || {}).name || '';
  function toast(t) { const e = $('#toast'); e.textContent = t; e.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (e.style.display = 'none'), 2400); }

  async function load() {
    const r = await Promise.all(TABLES.map((t) => sb.from(t).select('*').order('created_at', { ascending: false })));
    r.forEach((x, i) => { if (x.error) throw x.error; DB[TABLES[i]] = x.data; });
  }

  const CATS = ['Refrigerator', 'Air Conditioner', 'Washing Machine', 'LED / Smart TV', 'Mobile Phone', 'Laptop / Computer', 'Home Appliances', 'Furniture', 'Car', 'Motorcycle', 'Other Personal Assets'];
  const ICON = { Refrigerator: '🧊', 'Air Conditioner': '❄️', 'Washing Machine': '🧺', 'LED / Smart TV': '📺', 'Mobile Phone': '📱', 'Laptop / Computer': '💻', 'Home Appliances': '🔌', Furniture: '🛋️', Car: '🚗', Motorcycle: '🏍️', 'Other Personal Assets': '📦' };
  // field: [key, label, type, required, options, default]
  const M = {
    assets: { t: 'assets', title: 'Assets & Warranties', add: 'Add asset', filter: 'category', files: 'Product photo, warranty card, receipt, other documents',
      f: [['name', 'Asset name', 'text', 1], ['category', 'Category', 'select', 1, CATS], ['brand', 'Brand', 'text'], ['model', 'Model', 'text'], ['purchase_date', 'Purchase date', 'date'], ['price', 'Purchase price', 'number'], ['currency', 'Currency', 'text', 0, null, 'USD'], ['warranty_months', 'Warranty (months)', 'number'], ['serial_number', 'Serial number', 'text'], ['seller', 'Store / seller', 'text'], ['notes', 'Notes', 'textarea']],
      head: (r) => [`${ICON[r.category] || '📦'} ${r.name}`, [r.category, r.brand, r.model].filter(Boolean).join(' · '),
        (r.price != null ? `<span class="chip">${esc(r.currency || '')} ${money(r.price)}</span>` : '') + (r.warranty_expiry ? wchip(r.warranty_expiry) : '<span class="chip">No warranty set</span>')] },
    vehicles: { t: 'vehicles', title: 'Vehicles', add: 'Add vehicle', filter: 'type', files: 'Registration, insurance, photos',
      f: [['type', 'Type', 'select', 1, [['car', 'Car'], ['motorcycle', 'Motorcycle']]], ['name', 'Vehicle name', 'text', 1], ['registration', 'Registration no.', 'text'], ['model', 'Model / year', 'text'], ['odometer', 'Current odometer', 'number', 1, null, 0], ['notes', 'Notes', 'textarea']],
      head: (r) => { const s = DB.service_records.filter((x) => x.vehicle_id === r.id).reduce((a, x) => a + Number(x.cost || 0), 0), fu = DB.fuel_logs.filter((x) => x.vehicle_id === r.id).reduce((a, x) => a + Number(x.total || 0), 0);
        return [`${r.type === 'car' ? '🚗' : '🏍️'} ${r.name}`, [r.registration, r.model].filter(Boolean).join(' · '),
          `<span class="chip">Odometer ${money(r.odometer)}</span><span class="chip">Maintenance ${money(s)}</span><span class="chip">Fuel ${money(fu)}</span><span class="chip">Total ${money(s + fu)}</span>`]; } },
    service: { t: 'service_records', title: 'Service & Maintenance', add: 'Add service record', filter: 'service_type', files: 'Invoice or receipt',
      f: [['vehicle_id', 'Vehicle', 'vehicle'], ['asset_id', 'Or household item', 'asset'], ['title', 'What was serviced', 'text', 1], ['service_type', 'Type', 'select', 1, ['Oil change', 'General service', 'Repair', 'Filter / part', 'Other']], ['service_date', 'Service date', 'date', 1], ['reading', 'Odometer / usage reading', 'number'], ['cost', 'Cost', 'number'], ['next_service_date', 'Next service date', 'date'], ['next_service_reading', 'Next service at (reading)', 'number'], ['notes', 'Notes', 'textarea']],
      check: (p) => { if (!p.vehicle_id && !p.asset_id) throw new Error('Choose a vehicle or a household item.'); if (p.vehicle_id && p.asset_id) throw new Error('Choose either a vehicle or a household item, not both.'); },
      head: (r) => { const st = latestStatus(r); return [`🔧 ${r.title}`, `${r.vehicle_id ? vname(r.vehicle_id) : aname(r.asset_id)} · ${r.service_date}`,
        `<span class="chip">Cost ${money(r.cost)}</span>` + (r.next_service_date ? `<span class="chip">Next ${r.next_service_date}</span>` : '') + (r.next_service_reading != null ? `<span class="chip">Next at ${money(r.next_service_reading)}</span>` : '') + st]; } },
    fuel: { t: 'fuel_logs', title: 'Fuel Tracker', add: 'Add fuel record', filter: 'vehicle_id', files: 'Fuel receipt, meter photo',
      f: [['vehicle_id', 'Vehicle', 'vehicle', 1], ['fuel_date', 'Date', 'date', 1], ['odometer', 'Odometer', 'number', 1], ['quantity', 'Fuel quantity', 'number', 1], ['unit', 'Unit', 'select', 1, [['litre', 'Litres'], ['gallon', 'Gallons']]], ['price_per_unit', 'Price per unit', 'number'], ['total', 'Total amount', 'number'], ['station', 'Fuel station', 'text'], ['full_tank', 'Filled the tank completely', 'checkbox', 0, null, true]],
      check: (p) => { if (p.quantity <= 0) throw new Error('Fuel quantity must be above zero.'); if (p.total == null && p.price_per_unit != null) p.total = Math.round(p.quantity * p.price_per_unit * 100) / 100; if (p.price_per_unit == null && p.total != null) p.price_per_unit = Math.round(p.total / p.quantity * 1000) / 1000; },
      head: (r) => { const s = fuelStats()[r.id] || {}, d = r.unit === 'gallon' ? 'mpg' : 'km/L';
        return [`⛽ ${vname(r.vehicle_id)} · ${r.fuel_date}`, `${r.quantity} ${r.unit === 'gallon' ? 'gal' : 'L'} at odometer ${money(r.odometer)}${r.station ? ' · ' + r.station : ''}`,
          `<span class="chip">Total ${money(r.total)}</span>` + (s.avg ? `<span class="chip ok">${s.avg.toFixed(2)} ${d}</span><span class="chip">${money(s.dist)} driven</span><span class="chip">${s.cpk.toFixed(3)} per ${r.unit === 'gallon' ? 'mile' : 'km'}</span>` : `<span class="chip">${esc(s.note || 'Average needs a full-tank record')}</span>`)]; } },
    trips: { t: 'trips', title: 'Trips', add: 'Add trip', filter: 'vehicle_id', files: null,
      f: [['vehicle_id', 'Vehicle', 'vehicle', 1], ['trip_date', 'Date', 'date', 1], ['start_location', 'Starting location', 'text', 1], ['destination', 'Destination', 'text', 1], ['start_odometer', 'Starting odometer', 'number', 1], ['end_odometer', 'Ending odometer', 'number', 1], ['notes', 'Notes', 'textarea']],
      check: (p) => { if (p.end_odometer < p.start_odometer) throw new Error('Ending odometer cannot be lower than starting odometer.'); },
      head: (r) => [`🧭 ${r.start_location} → ${r.destination}`, `${vname(r.vehicle_id)} · ${r.trip_date}`, `<span class="chip ok">${money(r.distance)} distance</span>`] },
    documents: { t: 'documents', title: 'Document Vault', add: 'Add document', filter: 'category', files: 'Image or PDF',
      f: [['title', 'Title', 'text', 1], ['category', 'Category', 'select', 1, ['Identity', 'Certificates', 'Insurance', 'Property', 'Vehicle', 'Personal', 'Other']], ['expiry_date', 'Expiry date (if any)', 'date'], ['notes', 'Notes', 'textarea']],
      head: (r) => [`📄 ${r.title}`, r.category, r.expiry_date ? wchip(r.expiry_date, 'Expires') : '<span class="chip">No expiry</span>'] },
  };
  const NAV = [['dashboard', '🏠 Dashboard'], ['assets', '📦 Assets'], ['vehicles', '🚗 Vehicles'], ['service', '🔧 Service'], ['fuel', '⛽ Fuel'], ['trips', '🧭 Trips'], ['documents', '📄 Documents'], ['backup', '💾 Backup'], ['settings', '⚙️ Settings']];

  function wchip(d, label) { const n = days(d); label = label || 'Warranty to';
    if (n < 0) return `<span class="chip bad">${label === 'Expires' ? 'Expired' : 'Warranty expired'} ${d}</span>`;
    return `<span class="chip ${n <= 30 ? 'warn' : 'ok'}">${label} ${d} (${n}d)</span>`; }

  // Fuel: tank-to-tank average between two full-tank records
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
  function latestStatus(r) { const l = latestRecords().find((x) => x.id === r.id); if (!l) return '<span class="chip">Superseded by a newer record</span>'; const d = dueOf(r); return d ? `<span class="chip ${d.lvl}">${d.lvl === 'bad' ? 'Overdue' : 'Due soon'}: ${d.why}</span>` : ''; }

  function reminders() {
    const out = [];
    DB.assets.forEach((a) => { if (a.warranty_expiry) { const n = days(a.warranty_expiry); if (n >= 0 && n <= 30) out.push({ k: 'warranty', lvl: n <= 7 ? 'bad' : 'warn', txt: `Warranty for ${a.name} expires in ${n} day(s) (${a.warranty_expiry}).` }); } });
    DB.documents.forEach((d) => { if (d.expiry_date) { const n = days(d.expiry_date); if (n < 0) out.push({ k: 'overdue', lvl: 'bad', txt: `${d.title} expired on ${d.expiry_date}.` }); else if (n <= 30) out.push({ k: 'document', lvl: 'warn', txt: `${d.title} expires in ${n} day(s).` }); } });
    latestRecords().forEach((r) => { const d = dueOf(r); if (d) out.push({ k: d.lvl === 'bad' ? 'overdue' : 'upcoming', lvl: d.lvl, txt: `${r.title} (${r.vehicle_id ? vname(r.vehicle_id) : aname(r.asset_id)}): ${d.why}.` }); });
    return out;
  }

  const S = { q: '', f: '' };
  function nav(cur) { $('#nav').innerHTML = NAV.map(([k, l]) => `<a href="#${k}" class="${k === cur ? 'on' : ''}">${l}</a>`).join(''); }

  function dashboard() {
    const rem = reminders(), today = todayStr();
    const active = DB.assets.filter((a) => a.warranty_expiry && a.warranty_expiry >= today).length;
    const expiring = rem.filter((r) => r.k === 'warranty').length, upcoming = rem.filter((r) => r.k === 'upcoming' || r.k === 'document').length, over = rem.filter((r) => r.k === 'overdue').length;
    const svc = DB.service_records.filter((x) => x.vehicle_id).reduce((a, x) => a + Number(x.cost || 0), 0), fuel = DB.fuel_logs.reduce((a, x) => a + Number(x.total || 0), 0);
    const fs = fuelStats(), last = DB.fuel_logs.find((r) => fs[r.id] && fs[r.id].avg);
    const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); months.push(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); }
    const val = months.map((m) => ({ m, f: DB.fuel_logs.filter((x) => x.fuel_date.startsWith(m)).reduce((a, x) => a + Number(x.total || 0), 0), s: DB.service_records.filter((x) => x.service_date.startsWith(m)).reduce((a, x) => a + Number(x.cost || 0), 0) }));
    const mx = Math.max(1, ...val.map((v) => v.f + v.s));
    const bars = val.map((v, i) => { const x = 10 + i * 58, hf = v.f / mx * 100, hs = v.s / mx * 100; return `<rect x="${x}" y="${110 - hf - hs}" width="40" height="${hs}" fill="#27e0ff"/><rect x="${x}" y="${110 - hf}" width="40" height="${hf}" fill="#2f7bff"/><text x="${x + 20}" y="128" fill="#8da2cc" font-size="10" text-anchor="middle">${v.m.slice(5)}</text>`; }).join('');
    const act = []; TABLES.forEach((t) => DB[t].forEach((r) => act.push({ t, r }))); act.sort((a, b) => b.r.created_at.localeCompare(a.r.created_at));
    const lab = { assets: (r) => `Added asset “${r.name}”`, vehicles: (r) => `Added vehicle “${r.name}”`, documents: (r) => `Added document “${r.title}”`, service_records: (r) => `Logged service “${r.title}”`, fuel_logs: (r) => `Logged fuel on ${r.fuel_date}`, trips: (r) => `Logged trip to ${r.destination}` };
    view.innerHTML = `<h1>Dashboard</h1><p class="muted">Everything below comes from your own records.</p>
    <div class="grid" style="margin-top:14px">
      <div class="stat"><b>${DB.assets.length}</b>Registered assets</div><div class="stat ok"><b>${active}</b>Active warranties</div>
      <div class="stat warn"><b>${expiring}</b>Warranties expiring (30 days)</div><div class="stat warn"><b>${upcoming}</b>Upcoming maintenance / expiries</div>
      <div class="stat bad"><b>${over}</b>Overdue tasks</div><div class="stat"><b>${money(svc + fuel)}</b>Total vehicle expenses</div></div>
    <div class="two"><div><h2>Reminders</h2>${rem.length ? rem.map((r) => `<div class="alert ${r.lvl}">${esc(r.txt)}</div>`).join('') : '<div class="empty">Nothing due. Add warranties, documents and service records to get reminders.</div>'}
      <h2>Fuel</h2><div class="panel">Fuel spent: <b>${money(fuel)}</b> across ${DB.fuel_logs.length} record(s).<br>${last ? `Latest tank-to-tank average: <b>${fs[last.id].avg.toFixed(2)} ${last.unit === 'gallon' ? 'mpg' : 'km/L'}</b>` : 'Averages appear after two full-tank records for a vehicle.'}</div></div>
      <div><h2>Monthly vehicle spend</h2><div class="panel"><svg viewBox="0 0 360 136" role="img" aria-label="Fuel and service spend for the last six months" width="100%">${bars}</svg><span class="chip" style="color:#2f7bff">Fuel</span> <span class="chip" style="color:#27e0ff">Service</span></div>
      <h2>Recent activity</h2>${act.slice(0, 8).map((a) => `<div class="card" style="padding:9px 12px">${esc(lab[a.t](a.r))} <span class="muted">· ${new Date(a.r.created_at).toLocaleDateString()}</span></div>`).join('') || '<div class="empty">No activity yet.</div>'}</div></div>`;
  }

  function page(key) {
    const m = M[key];
    const vals = [...new Set(DB[m.t].map((r) => r[m.filter]).filter(Boolean))];
    const lbl = (v) => (m.filter === 'vehicle_id' ? vname(v) : m.filter === 'type' ? (v === 'car' ? 'Car' : 'Motorcycle') : v);
    const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');
    const tiles = key === 'assets' ? `<div class="cats">${CATS.map((c) => `<button type="button" class="cat ${S.f === c ? 'on' : ''}" data-cat="${esc(c)}" style="--img:url(/images/cat/${slug(c)}.jpg)" aria-pressed="${S.f === c}"><span>${ICON[c]}</span>${esc(c)} <small>${DB.assets.filter((x) => x.category === c).length || ''}</small></button>`).join('')}</div>` : '';
    view.innerHTML = `<h1>${m.title}</h1>${tiles}
    <div class="bar"><input id="q" type="search" placeholder="Search…" aria-label="Search" value="${esc(S.q)}"><select id="flt" aria-label="Filter"><option value="">All</option>${vals.map((v) => `<option value="${esc(v)}" ${S.f === v ? 'selected' : ''}>${esc(lbl(v))}</option>`).join('')}</select><button class="pri" data-act="add">${m.add}</button></div>
    ${key === 'fuel' ? '<p class="muted">Averages are exact between two full-tank fills. Partial fills are included in the next full-tank average, and the first full tank is only a baseline.</p>' : ''}<div id="list"></div>`;
    $('#q').oninput = (e) => { S.q = e.target.value; rows(key); };
    $('#flt').onchange = (e) => { S.f = e.target.value; rows(key); };
    rows(key);
  }
  function rows(key) {
    const m = M[key], q = S.q.toLowerCase();
    const r = DB[m.t].filter((x) => (!S.f || x[m.filter] === S.f) && (!q || JSON.stringify(Object.values(x)).toLowerCase().includes(q)));
    $('#list').innerHTML = r.length ? r.map((x) => { const [h, s, c] = m.head(x); const fl = (x.files || []).map((f, i) => `<button data-act="open" data-path="${esc(f.path)}">📎 ${esc(f.name)}</button>`).join('');
      return `<div class="card" data-id="${x.id}"><h3>${esc(h)}</h3><div class="sub">${esc(s)}</div><div class="chips" style="margin-top:8px">${c}</div><div class="acts">${fl}<button data-act="edit">Edit</button><button class="dng" data-act="del">Delete</button></div></div>`; }).join('')
      : `<div class="empty">${DB[m.t].length ? 'No records match your search.' : 'No records yet. Use “' + m.add + '” to create your first one.'}</div>`;
  }

  function fieldHtml([k, l, ty, req, opts, def], v) {
    const val = v === undefined || v === null ? (def ?? '') : v, rq = req ? 'required' : '';
    const lab = `<label for="f_${k}">${l}${req ? ' *' : ''}</label>`;
    if (ty === 'checkbox') return `<div class="ck w"><input type="checkbox" id="f_${k}" name="${k}" ${val ? 'checked' : ''}><label for="f_${k}">${l}</label></div>`;
    if (ty === 'textarea') return `<div class="w">${lab}<textarea id="f_${k}" name="${k}" rows="2">${esc(val)}</textarea></div>`;
    if (ty === 'select') return `<div>${lab}<select id="f_${k}" name="${k}" ${rq}>${opts.map((o) => { o = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(o[0])}" ${o[0] === val ? 'selected' : ''}>${esc(o[1])}</option>`; }).join('')}</select></div>`;
    if (ty === 'vehicle' || ty === 'asset') { const src = ty === 'vehicle' ? DB.vehicles : DB.assets; return `<div>${lab}<select id="f_${k}" name="${k}" ${rq}><option value="">${req ? 'Choose…' : '—'}</option>${src.map((o) => `<option value="${o.id}" ${o.id === val ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select></div>`; }
    return `<div>${lab}<input id="f_${k}" name="${k}" type="${ty}" ${ty === 'number' ? 'step="any" min="0"' : ''} value="${esc(val)}" ${rq}></div>`;
  }
  function openForm(key, id) {
    const m = M[key], rec = id ? DB[m.t].find((r) => r.id === id) : null;
    if (['fuel', 'trips'].includes(key) && !DB.vehicles.length) { toast('Add a vehicle first'); location.hash = '#vehicles'; return; }
    const old = rec ? rec.files || [] : [];
    $('#dlg').innerHTML = `<form id="frm" novalidate><h2 style="margin-top:0">${rec ? 'Edit' : m.add}</h2><div class="f">${m.f.map((f) => fieldHtml(f, rec ? rec[f[0]] : undefined)).join('')}
    ${m.files ? `<div class="w"><label for="f_upl">Attachments: ${m.files} (JPG, PNG, WebP or PDF, max ${MAXMB} MB each)</label><input id="f_upl" name="upl" type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf">${old.map((f) => `<label class="ck"><input type="checkbox" name="rm" value="${esc(f.path)}" style="width:auto"> Remove ${esc(f.name)}</label>`).join('')}</div>` : ''}</div>
    <div id="ferr" class="err" style="display:none" role="alert"></div>
    <div class="bar" style="justify-content:flex-end"><button type="button" id="cancel">Cancel</button><button class="pri" type="submit">Save</button></div></form>`;
    $('#dlg').showModal(); $('#cancel').onclick = () => $('#dlg').close();
    $('#frm').onsubmit = async (e) => { e.preventDefault(); const b = e.submitter; b.disabled = true; $('#ferr').style.display = 'none';
      try { await save(key, id, e.target); $('#dlg').close(); toast('Saved'); route(); } catch (x) { $('#ferr').textContent = x.message || 'Could not save.'; $('#ferr').style.display = 'block'; } b.disabled = false; };
  }
  async function save(key, id, form) {
    const m = M[key], p = {};
    for (const [k, l, ty, req] of m.f) { const el = form.elements[k]; let v;
      if (ty === 'checkbox') v = el.checked; else { v = el.value.trim(); if (v === '') v = null; else if (ty === 'number') { v = Number(v); if (!isFinite(v) || v < 0) throw new Error(`${l} must be a number of zero or more.`); } }
      if (req && v === null) throw new Error(`${l} is required.`); p[k] = v; }
    if (m.check) m.check(p);
    const rec = id ? DB[m.t].find((r) => r.id === id) : null, old = rec ? rec.files || [] : [];
    const rm = form.querySelectorAll('input[name=rm]:checked'), rmPaths = [...rm].map((x) => x.value);
    const up = [], inp = form.elements.upl;
    for (const f of (inp ? inp.files : [])) {
      if (!OKTYPES.includes(f.type)) throw new Error(`${f.name}: only JPG, PNG, WebP or PDF files are allowed.`);
      if (f.size > MAXMB * 1048576) throw new Error(`${f.name} is larger than ${MAXMB} MB.`);
      const path = `${uid}/${m.t}/${crypto.randomUUID()}-${f.name.replace(/[^\w.\-]+/g, '_')}`;
      const { error } = await sb.storage.from('vault').upload(path, f, { contentType: f.type }); if (error) throw error;
      up.push({ path, name: f.name, type: f.type });
    }
    p.files = [...old.filter((f) => !rmPaths.includes(f.path)), ...up];
    const { error } = id ? await sb.from(m.t).update(p).eq('id', id) : await sb.from(m.t).insert(p);
    if (error) throw error;
    if (rmPaths.length) await sb.storage.from('vault').remove(rmPaths);
    const vo = { fuel: p.odometer, trips: p.end_odometer, service: p.reading }[key], v = p.vehicle_id && DB.vehicles.find((x) => x.id === p.vehicle_id);
    if (vo != null && v && vo > Number(v.odometer || 0)) await sb.from('vehicles').update({ odometer: vo }).eq('id', v.id);
    await load();
  }
  async function del(key, id) {
    const m = M[key], rec = DB[m.t].find((r) => r.id === id);
    if (!confirm('Delete this record' + ((rec.files || []).length ? ' and its files' : '') + '? This cannot be undone.')) return;
    const { error } = await sb.from(m.t).delete().eq('id', id); if (error) return toast(error.message);
    if ((rec.files || []).length) await sb.storage.from('vault').remove(rec.files.map((f) => f.path));
    await load(); toast('Deleted'); route();
  }

  function backup() {
    let last = ''; try { last = localStorage.getItem('lv_backup_' + uid) || ''; } catch (e) {}
    view.innerHTML = `<h1>Backup & Restore</h1><div class="panel"><p><b>Included:</b> all your assets, vehicles, service records, fuel logs, trips and documents (data and file references).<br><b>Not included:</b> the uploaded image/PDF files themselves. They stay in your private cloud storage and are re-linked on restore only if they still exist.</p>
    <p class="muted">Last backup downloaded from this browser: ${last ? new Date(last).toLocaleString() : 'never'}</p><button class="pri" id="exp">Download backup</button></div>
    <h2>Restore</h2><div class="panel"><p>Restoring adds or overwrites records with the same ID in your account. It never touches other users.</p><input type="file" id="rst" accept=".json,application/json"><div id="rmsg"></div></div>`;
    $('#exp').onclick = () => { const o = { app: 'LifeVault', version: 1, exported_at: new Date().toISOString(), tables: {} }; TABLES.forEach((t) => (o.tables[t] = DB[t]));
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' })); a.download = `lifevault-backup-${todayStr()}.json`; a.click();
      try { localStorage.setItem('lv_backup_' + uid, new Date().toISOString()); } catch (e) {} toast('Backup downloaded'); backup(); };
    $('#rst').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; const box = $('#rmsg');
      try { const o = JSON.parse(await f.text()); if (o.app !== 'LifeVault' || !o.tables) throw new Error('This is not a LifeVault backup file.');
        const n = TABLES.reduce((a, t) => a + (Array.isArray(o.tables[t]) ? o.tables[t].length : 0), 0); if (!confirm(`Restore ${n} record(s)?`)) return;
        for (const t of TABLES) { const rs = (o.tables[t] || []).map((r) => { const c = { ...r, user_id: uid }; delete c.distance; return c; }); if (rs.length) { const { error } = await sb.from(t).upsert(rs); if (error) throw new Error(`${t}: ${error.message}`); } }
        await load(); box.innerHTML = `<p class="chip ok">Restored ${n} record(s).</p>`; toast('Restored'); }
      catch (x) { box.innerHTML = `<div class="err">${esc(x.message)}</div>`; } };
  }
  function settings() {
    const p = 'Notification' in window ? Notification.permission : 'unsupported';
    view.innerHTML = `<h1>Settings</h1><h2>Reminders</h2><div class="panel"><p>LifeVault shows warranty, maintenance and document reminders on your dashboard. If you allow browser notifications, it also alerts you when you open the app.</p>
    <p class="muted"><b>Limitation:</b> notifications do not arrive while LifeVault is closed. Background push is not built yet.</p>
    <p>Browser notifications: <b>${p}</b></p>${p === 'default' ? '<button class="pri" id="np">Allow notifications</button>' : ''}</div>
    <h2>Account</h2><div class="panel">Signed in as ${esc(session.user.email)}.<br><button id="pw" style="margin-top:8px">Send password reset email</button></div>`;
    const b = $('#np'); if (b) b.onclick = async () => { await Notification.requestPermission(); settings(); };
    $('#pw').onclick = async () => { const { error } = await sb.auth.resetPasswordForEmail(session.user.email, { redirectTo: location.origin + '/login' }); toast(error ? error.message : 'Reset email sent'); };
  }

  function route() {
    const k = location.hash.slice(1) || 'dashboard'; nav(k);
    if (k === 'dashboard') dashboard(); else if (M[k]) page(k); else if (k === 'backup') backup(); else if (k === 'settings') settings(); else dashboard();
  }
  let cur = '';
  window.addEventListener('hashchange', () => { S.q = ''; S.f = ''; route(); view.focus(); });
  view.addEventListener('click', async (e) => {
    const ct = e.target.closest('[data-cat]'); if (ct) { S.f = S.f === ct.dataset.cat ? '' : ct.dataset.cat; page('assets'); return; }
    const b = e.target.closest('[data-act]'); if (!b) return; const key = location.hash.slice(1), id = b.closest('.card') && b.closest('.card').dataset.id;
    if (b.dataset.act === 'add') openForm(key); else if (b.dataset.act === 'edit') openForm(key, id); else if (b.dataset.act === 'del') del(key, id);
    else if (b.dataset.act === 'open') { const { data, error } = await sb.storage.from('vault').createSignedUrl(b.dataset.path, 120); if (error) toast(error.message); else window.open(data.signedUrl, '_blank', 'noopener'); }
  });

  try { await load(); } catch (x) { view.innerHTML = `<div class="err">Could not load your data: ${esc(x.message)}. Check that schema.sql was run in Supabase.</div>`; return; }
  route();
  if ('Notification' in window && Notification.permission === 'granted') {
    let seen = ''; const key = 'lv_notified_' + uid; try { seen = localStorage.getItem(key) || ''; } catch (e) {}
    if (seen !== todayStr()) { reminders().slice(0, 3).forEach((r) => new Notification('LifeVault', { body: r.txt })); try { localStorage.setItem(key, todayStr()); } catch (e) {} }
  }
})();
