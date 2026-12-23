/* LifeVault receipt / warranty-card text parser.
   Pure function: takes OCR text, returns the asset fields it is reasonably sure about.
   Nothing here saves anything; the user always reviews the form first. */
(function (root) {
  const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
    january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
  const BRANDS = ['Samsung', 'LG', 'Haier', 'Dawlance', 'PEL', 'Orient', 'Gree', 'TCL', 'Sony', 'Apple', 'iPhone', 'Xiaomi', 'Redmi', 'Oppo', 'Vivo', 'Infinix', 'Tecno', 'Realme', 'Huawei', 'Nokia', 'Motorola', 'HP', 'Dell', 'Lenovo', 'Asus', 'Acer', 'MSI', 'Honda', 'Suzuki', 'Toyota', 'Yamaha', 'Kia', 'Hyundai', 'Changan', 'United', 'Kenwood', 'Panasonic', 'Philips', 'Bosch', 'Whirlpool', 'Hisense', 'Changhong', 'Ecostar', 'Nasgas', 'Boss', 'Super Asia', 'Anex', 'Westpoint', 'National', 'Sharp', 'Toshiba', 'Daikin', 'Carrier', 'Midea', 'Mitsubishi', 'Singer', 'Gaba', 'Homage', 'Black & Decker', 'Braun', 'Tefal', 'Sandisk', 'Canon', 'Nikon', 'Epson', 'Brother', 'Interwood', 'Habitt', 'Master'];
  const CATEGORY_RULES = [
    ['Refrigerator', /refrigerator|fridge|freezer|deep\s*freez/i],
    ['Air Conditioner', /air\s*condition|split\s*a\.?c|inverter\s*a\.?c|\bA\/?C\b|\bsplit\b/i],
    ['Washing Machine', /washing\s*machine|washer|dryer\s*machine|spin\s*dryer/i],
    ['LED / Smart TV', /\bLED\b|smart\s*tv|television|\bTV\b|\bQLED\b|\bOLED\b/i],
    ['Mobile Phone', /mobile|smart\s*phone|smartphone|iphone|galaxy|\bIMEI\b|redmi|handset/i],
    ['Laptop / Computer', /laptop|notebook|macbook|computer|\bPC\b|desktop|monitor|printer/i],
    ['Motorcycle', /motor\s*cycle|motorbike|\bbike\b|\bCD\s*70\b|\bCG\s*125\b/i],
    ['Car', /\bcar\b|vehicle|sedan|\bSUV\b|\bcorolla\b|\bcivic\b|\bcultus\b/i],
    ['Furniture', /furniture|sofa|\bbed\b|mattress|wardrobe|dining|table|chair/i],
    ['Home Appliances', /microwave|oven|geyser|water\s*dispenser|blender|juicer|iron|heater|\bfan\b|vacuum|cooker|kettle|toaster|stabilizer|\bUPS\b|inverter|generator|water\s*pump/i],
  ];

  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  function validDate(y, m, d) {
    if (y < 100) y += 2000;
    if (y < 2000 || y > new Date().getFullYear() + 12 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const dt = new Date(y, m - 1, d);
    return dt.getMonth() === m - 1 ? { y, m, d } : null;
  }

  /* Every date found in a string: [{ iso, index }] */
  function findDates(s) {
    const out = [];
    let m;
    const num = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g;
    while ((m = num.exec(s))) {
      let a = +m[1], b = +m[2], y = +m[3], day = a, mon = b;
      if (a > 12 && b <= 12) { day = a; mon = b; } else if (b > 12 && a <= 12) { day = b; mon = a; } // else day-first (Pakistan / UK)
      const v = validDate(y, mon, day); if (v) out.push({ iso: iso(v.y, v.m, v.d), index: m.index });
    }
    const ymd = /\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g;
    while ((m = ymd.exec(s))) { const v = validDate(+m[1], +m[2], +m[3]); if (v) out.push({ iso: iso(v.y, v.m, v.d), index: m.index }); }
    const dmy = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-.,]+([A-Za-z]{3,9})[\s\-.,]+(\d{2,4})\b/g;
    while ((m = dmy.exec(s))) { const mo = MONTHS[m[2].toLowerCase()]; const v = mo && validDate(+m[3], mo, +m[1]); if (v) out.push({ iso: iso(v.y, v.m, v.d), index: m.index }); }
    const mdy = /\b([A-Za-z]{3,9})[\s\-.]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-.]+(\d{4})\b/g;
    while ((m = mdy.exec(s))) { const mo = MONTHS[m[1].toLowerCase()]; const v = mo && validDate(+m[3], mo, +m[2]); if (v) out.push({ iso: iso(v.y, v.m, v.d), index: m.index }); }
    return out.sort((x, y) => x.index - y.index);
  }

  function monthsBetween(fromIso, toIso) {
    const [fy, fm, fd] = fromIso.split('-').map(Number), [ty, tm, td] = toIso.split('-').map(Number);
    let n = (ty - fy) * 12 + (tm - fm); if (td < fd - 3) n -= 1;
    return n;
  }

  function parseAmount(str) {
    // "1,25,000.50" / "125,000" / "125000.00" / "1 250,50"
    let t = str.replace(/\s/g, '');
    if (/,\d{2}$/.test(t) && !/\./.test(t)) t = t.replace(/,(\d{2})$/, '.$1');
    t = t.replace(/,/g, '');
    const n = parseFloat(t);
    return isFinite(n) ? n : null;
  }

  function parse(raw, todayIso) {
    const text = String(raw || '').replace(/\r/g, '').replace(/[|]/g, 'I');
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const today = todayIso || new Date().toISOString().slice(0, 10);
    const r = {};

    /* ---- dates ---- */
    const dated = [];
    lines.forEach((l, i) => findDates(l).forEach((d) => dated.push({ ...d, line: l, i })));
    const expiryWord = /expir|valid\s*(till|until|upto|up to|thru)|warranty\s*(till|until|ends?|upto)|good\s*until/i;
    const buyWord = /purchase|invoice|bill|receipt|sale|\bdate\b|dated|sold|issued|\bdt\b/i;
    let buy = dated.find((d) => buyWord.test(d.line) && !expiryWord.test(d.line) && d.iso <= today)
      || dated.find((d) => !expiryWord.test(d.line) && d.iso <= today);
    const exp = dated.find((d) => expiryWord.test(d.line) && (!buy || d.iso > buy.iso));
    if (buy) r.purchase_date = buy.iso;

    /* ---- warranty months ---- */
    let months = null, m;
    const found = [];
    const pats = [
      [/(\d{1,2})\s*(?:years?|yrs?|yr)\b[^\n]{0,20}?(?:warranty|guarantee|warrenty)/gi, 12],
      [/(\d{1,3})\s*(?:months?|mths?|mos?)\b[^\n]{0,20}?(?:warranty|guarantee|warrenty)/gi, 1],
      [/(?:warranty|guarantee|warrenty)[^\n]{0,30}?(\d{1,2})\s*(?:years?|yrs?|yr)\b/gi, 12],
      [/(?:warranty|guarantee|warrenty)[^\n]{0,30}?(\d{1,3})\s*(?:months?|mths?|mos?)\b/gi, 1],
    ];
    pats.forEach(([re, k]) => { let x; while ((x = re.exec(text))) found.push(+x[1] * k); });
    if ((m = text.match(/\b(one|two|three|five|ten)\s*years?\s*(warranty|guarantee)/i))) found.push({ one: 1, two: 2, three: 3, five: 5, ten: 10 }[m[1].toLowerCase()] * 12);
    const okM = found.filter((n) => n > 0 && n <= 240);
    if (okM.length) months = Math.min(...okM); // several warranties (e.g. compressor vs parts): use the shortest so reminders are never late
    if (months == null && exp && (buy || r.purchase_date)) {
      const n = monthsBetween(r.purchase_date, exp.iso); if (n > 0 && n <= 240) months = n;
    }
    if (months != null && months > 0 && months <= 240) r.warranty_months = months;

    /* ---- price + currency ---- */
    const amt = /(?:rs\.?|pkr|usd|aed|inr|sar|₨|\$|£|€)?\s*(\d{1,3}(?:[,\s]\d{2,3})+(?:\.\d{1,2})?|\d{3,9}(?:\.\d{1,2})?)/gi;
    const keyed = [], all = [];
    lines.forEach((l) => {
      if (/imei|serial|s\/n|phone|tel|mobile\s*no|cell|ntn|strn|invoice\s*no|bill\s*no|model|cnic|\bid\b/i.test(l) && !/total|amount|price/i.test(l)) return;
      let a; amt.lastIndex = 0;
      while ((a = amt.exec(l))) {
        if (findDates(a[0]).length) continue;
        const v = parseAmount(a[1]); if (v == null || v < 50 || v > 99999999) continue;
        all.push(v);
        if (/grand\s*total|net\s*(amount|total|payable)|total\s*(amount|payable|price)?|amount\s*(payable|due|paid)|\bprice\b|\bamount\b|\bcash\b/i.test(l)) keyed.push({ v, grand: /grand|net|payable|due/i.test(l) });
      }
    });
    if (keyed.length) { const g = keyed.filter((k) => k.grand); r.price = (g.length ? g : keyed).reduce((x, y) => (y.v > x.v ? y : x)).v; }
    else if (all.length) r.price = Math.max(...all);
    if (/\brs\.?\b|pkr|₨|rupee/i.test(text)) r.currency = 'PKR';
    else if (/\baed\b|dirham/i.test(text)) r.currency = 'AED';
    else if (/\bsar\b|riyal/i.test(text)) r.currency = 'SAR';
    else if (/\binr\b/i.test(text)) r.currency = 'INR';
    else if (/£|\bgbp\b/i.test(text)) r.currency = 'GBP';
    else if (/€|\beur\b/i.test(text)) r.currency = 'EUR';
    else if (/\$|\busd\b/i.test(text)) r.currency = 'USD';

    /* ---- serial / IMEI / model ---- */
    if ((m = text.match(/(?:serial|s\/n|\bsn\b|s\.no|imei)[\s:.#\-no]*([A-Z0-9][A-Z0-9\-]{5,24})/i))) r.serial_number = m[1].toUpperCase();
    if ((m = text.match(/model[\s:.#\-]*(?:no\.?|number)?[\s:.#\-]*([A-Z0-9][A-Z0-9\-\/ ]{2,24})/i))) {
      const v = m[1].split(/\s{2,}|\n/)[0].trim().replace(/\s+(?:serial|s\/n|sn|imei|price|date|qty).*$/i, '');
      if (v.length >= 3 && /\d/.test(v)) r.model = v.toUpperCase();
    }

    /* ---- brand, category, name ---- */
    let bestBrand = null, bestAt = Infinity;
    BRANDS.forEach((b) => { const re = new RegExp('(^|[^A-Za-z])' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z])', 'i'); const x = re.exec(text); if (x && x.index < bestAt) { bestAt = x.index; bestBrand = b; } });
    if (bestBrand) r.brand = bestBrand === 'iPhone' ? 'Apple' : bestBrand;
    for (const [cat, re] of CATEGORY_RULES) { if (re.test(text)) { r.category = cat; break; } }
    const catWord = { 'Refrigerator': 'Refrigerator', 'Air Conditioner': 'Air Conditioner', 'Washing Machine': 'Washing Machine', 'LED / Smart TV': 'TV', 'Mobile Phone': 'Phone', 'Laptop / Computer': 'Laptop', 'Motorcycle': 'Motorcycle', 'Car': 'Car' }[r.category];
    const nm = [r.brand, catWord, !catWord ? r.model : ''].filter(Boolean).join(' ').trim();
    if (nm) r.name = nm;

    /* ---- seller ---- */
    const shop = lines.find((l) => /traders|store|electronics|electronic|mart|centre|center|shop|enterprises|corporation|ltd|limited|pvt|company|brothers|bros|showroom|dealer|motors|mobiles?\b/i.test(l) && /[A-Za-z]{4}/.test(l) && l.length <= 60);
    const isProduct = (l) => BRANDS.some((b) => new RegExp('\\b' + b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(l)) || CATEGORY_RULES.some(([, re]) => re.test(l));
    const first = lines.slice(0, 4).find((l) => /[A-Za-z]{3,}.*[A-Za-z]{3,}|^[A-Za-z]{4,}/.test(l) && l.length <= 50 && !isProduct(l) && !/model|serial|s\/n|\bsn\b|imei|price|total|amount|qty|warranty|valid|\d/i.test(l) && !/invoice|receipt|cash\s*memo|bill|tax|date|tel|phone|ntn|strn/i.test(l));
    const seller = (shop || first || '').replace(/[^\w &.'\-]/g, '').trim();
    if (seller.length >= 3) r.seller = seller;

    if (!r.purchase_date && !r.brand && !r.category && !r.warranty_months && !r.serial_number) return {};
    return r;
  }


  /* ---- documents (passport, licence, insurance...) ---- */
  const DOC_RULES = [
    [/passport/i, 'Passport', 'Identity'], [/national\s*identity|\bcnic\b|identity\s*card|\bnadra\b|\bnicop\b/i, 'CNIC / ID card', 'Identity'],
    [/driving\s*licen[cs]e|driver'?s?\s*licen[cs]e/i, 'Driving licence', 'Identity'],
    [/insurance|policy\s*(no|number)|premium/i, 'Insurance policy', 'Insurance'],
    [/registration|excise|token\s*tax|number\s*plate|book\s*no/i, 'Vehicle registration', 'Vehicle'],
    [/\bdeed\b|registry|\bfard\b|plot|property|\bmutation\b/i, 'Property papers', 'Property'],
    [/degree|diploma|certificate|transcript/i, 'Degree / certificate', 'Certificates'],
    [/electricity|\bgas\b|water\s*bill|utility|\bpta\b|internet\s*bill|\bwapda\b|\bk-?electric\b|\bsngpl\b/i, 'Utility bill', 'Other'],
  ];
  function parseDocument(raw, todayIso) {
    const text = String(raw || '').replace(/\r/g, '');
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const today = todayIso || new Date().toISOString().slice(0, 10), r = {};
    for (const [re, title, cat] of DOC_RULES) { if (re.test(text)) { r.title = title; r.category = cat; break; } }
    const dated = []; lines.forEach((l) => findDates(l).forEach((d) => dated.push({ ...d, line: l })));
    const expiryWord = /expir|valid\s*(till|until|upto|up to|thru)|date\s*of\s*expiry|renew|due\s*date|\bexp\b/i;
    const exp = dated.find((d) => expiryWord.test(d.line) && d.iso >= today) || dated.find((d) => expiryWord.test(d.line));
    if (exp) r.expiry_date = exp.iso;
    else if (r.title && /Passport|ID card|licence/.test(r.title)) { const fut = dated.filter((d) => d.iso > today).map((d) => d.iso).sort(); if (fut.length) r.expiry_date = fut[fut.length - 1]; }
    if (!r.title && !r.expiry_date) return {};
    return r;
  }

  const api = { parse, parseDocument, findDates };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LVParse = api;
})(typeof window !== 'undefined' ? window : globalThis);
