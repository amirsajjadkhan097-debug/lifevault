/* LifeVault free calculators. No dependencies.
   Pure functions are exported for Node tests; the DOM part runs only in a browser
   and finds the calculator on the page through the data-tool attribute. */
(function () {
  'use strict';

  var KM_PER_MILE = 1.609344;
  var L_PER_US_GAL = 3.785411784;

  // ---------- helpers ----------
  function parseNum(v) {
    if (v === null || v === undefined) return NaN;
    var s = String(v).trim().replace(/\s/g, '');
    if (s === '') return NaN;
    if (/^\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, '');            // 45,200 -> 45200
    else if (s.indexOf('.') === -1 && s.indexOf(',') !== -1) s = s.replace(',', '.'); // 12,5 -> 12.5
    else s = s.replace(/,/g, '');                                                  // 1,234.5 -> 1234.5
    if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    return Number(s);
  }
  function isBlank(v) { return v === null || v === undefined || String(v).trim() === ''; }
  function round(n, d) { var f = Math.pow(10, d); return Math.round((n + Number.EPSILON) * f) / f; }

  function daysInMonth(y, m0) { return new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate(); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseISODate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (y < 1900 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo - 1)) return null;
    return { y: y, m: mo, d: d };
  }
  function toISO(o) { return o.y + '-' + pad(o.m) + '-' + pad(o.d); }
  function dayNumber(o) { return Math.round(Date.UTC(o.y, o.m - 1, o.d) / 86400000); }
  // Add whole months, clamping to the last day of the target month (31 Jan + 1 month = 28/29 Feb).
  function addMonths(o, n) {
    var idx = o.y * 12 + (o.m - 1) + n;
    var y = Math.floor(idx / 12), m0 = idx - y * 12;
    return { y: y, m: m0 + 1, d: Math.min(o.d, daysInMonth(y, m0)) };
  }
  function todayLocal(now) {
    var d = now || new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() };
  }

  // ---------- fuel average (full-tank method) ----------
  // input: {start, end, qty, cost, system: 'metric'|'imperial'}  (strings or numbers)
  function fuelAverage(inp) {
    var errors = {};
    var imperial = inp.system === 'imperial';
    var distName = imperial ? 'miles' : 'kilometres', qtyName = imperial ? 'gallons' : 'litres';
    var start = parseNum(inp.start), end = parseNum(inp.end), qty = parseNum(inp.qty);
    var hasCost = !isBlank(inp.cost), cost = hasCost ? parseNum(inp.cost) : NaN;
    if (isNaN(start) || start < 0) errors.start = 'Enter the odometer reading from your previous full-tank fill (0 or more).';
    if (isNaN(end) || end < 0) errors.end = 'Enter the odometer reading from your latest full-tank fill (0 or more).';
    if (!errors.start && !errors.end && end <= start) errors.end = 'The current odometer must be higher than the previous one. Check that you did not swap the two readings.';
    if (isNaN(qty) || qty <= 0) errors.qty = 'Enter the ' + qtyName + ' added since the previous full tank. It must be more than 0.';
    if (hasCost && (isNaN(cost) || cost < 0)) errors.cost = 'Total cost must be a number, 0 or more. Leave it empty if you do not want a cost figure.';
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var distance = end - start;
    var res = { ok: true, system: inp.system === 'imperial' ? 'imperial' : 'metric', distance: round(distance, 1) };
    var km = imperial ? distance * KM_PER_MILE : distance;
    var litres = imperial ? qty * L_PER_US_GAL : qty;
    res.kmPerL = round(km / litres, 2);
    res.lPer100km = round(litres / km * 100, 2);
    if (imperial) res.mpg = round(distance / qty, 2);
    if (hasCost) {
      res.costPerDistance = round(cost / distance, 3);
      res.costPer100 = round(cost / distance * 100, 2);
    }
    return res;
  }

  // ---------- warranty expiry ----------
  // input: {purchase:'YYYY-MM-DD', length, unit:'months'|'years', extra (months, optional), today:{y,m,d} optional}
  function warrantyExpiry(inp) {
    var errors = {};
    var p = parseISODate(inp.purchase);
    if (!p) errors.purchase = 'Choose a valid purchase date (between 1900 and 2100).';
    var len = parseNum(inp.length);
    var unit = inp.unit === 'years' ? 'years' : 'months';
    if (isNaN(len) || len <= 0) errors.length = 'Enter the warranty length as a number above 0.';
    else if (unit === 'months' && len % 1 !== 0) errors.length = 'Enter whole months, for example 24. For 1.5 years, use 18 months.';
    else if (unit === 'years' && (len * 2) % 1 !== 0) errors.length = 'Enter whole or half years (for example 2 or 2.5), or switch to months.';
    else if ((unit === 'years' ? len * 12 : len) > 600) errors.length = 'That is over 50 years. Please check the length.';
    var hasExtra = !isBlank(inp.extra), extra = hasExtra ? parseNum(inp.extra) : 0;
    if (hasExtra && (isNaN(extra) || extra < 0 || extra % 1 !== 0 || extra > 600)) errors.extra = 'Extended warranty must be a whole number of months, 0 or more. Leave it empty if there is none.';
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var baseMonths = Math.round(unit === 'years' ? len * 12 : len);
    var base = addMonths(p, baseMonths);
    var total = extra > 0 ? addMonths(p, baseMonths + extra) : base; // from purchase date, so month-ends stay consistent
    var today = inp.today || todayLocal();
    var days = dayNumber(total) - dayNumber(today);
    var status, state;
    if (days > 30) { state = 'active'; status = 'Covered. The warranty is active.'; }
    else if (days > 0) { state = 'soon'; status = 'Covered, but expiring soon. Act now if you need a repair or claim.'; }
    else if (days === 0) { state = 'today'; status = 'The warranty expires today. This is the last day to make a claim.'; }
    else { state = 'expired'; status = 'The warranty has expired.'; }
    return {
      ok: true, baseMonths: baseMonths, extraMonths: extra, totalMonths: baseMonths + extra,
      baseExpiry: toISO(base), expiry: toISO(total), hasExtra: extra > 0,
      daysRemaining: days, state: state, status: status,
      weekday: new Date(Date.UTC(total.y, total.m - 1, total.d)).getUTCDay()
    };
  }

  // ---------- trip distance and cost ----------
  // input: {start, end, distUnit:'km'|'mi', avg, avgUnit:'kmpl'|'l100'|'mpg', price, pass}
  function tripCost(inp) {
    var errors = {};
    var mi = inp.distUnit === 'mi';
    var start = parseNum(inp.start), end = parseNum(inp.end);
    if (isNaN(start) || start < 0) errors.start = 'Enter the odometer reading at the start of the trip (0 or more).';
    if (isNaN(end) || end < 0) errors.end = 'Enter the odometer reading at the end of the trip (0 or more).';
    if (!errors.start && !errors.end && end < start) errors.end = 'The end reading cannot be lower than the start reading.';
    var avgUnit = ['kmpl', 'l100', 'mpg'].indexOf(inp.avgUnit) >= 0 ? inp.avgUnit : 'kmpl';
    var hasAvg = !isBlank(inp.avg), hasPrice = !isBlank(inp.price), hasPass = !isBlank(inp.pass);
    var avg = hasAvg ? parseNum(inp.avg) : NaN, price = hasPrice ? parseNum(inp.price) : NaN, pass = hasPass ? parseNum(inp.pass) : NaN;
    if (hasAvg && (isNaN(avg) || avg <= 0)) errors.avg = 'Fuel average must be a number above 0, or leave it empty.';
    if (hasPrice && (isNaN(price) || price < 0)) errors.price = 'Fuel price must be a number, 0 or more, or leave it empty.';
    if (hasPrice && !hasAvg && !errors.avg) errors.avg = 'Enter your fuel average too, so the fuel used can be worked out.';
    if (hasPass && (isNaN(pass) || pass < 1 || pass % 1 !== 0 || pass > 100)) errors.pass = 'Enter a whole number of people, 1 or more.';
    if (Object.keys(errors).length) return { ok: false, errors: errors };

    var distance = end - start;
    var km = mi ? distance * KM_PER_MILE : distance;
    var res = { ok: true, distance: round(distance, 1), distUnit: mi ? 'mi' : 'km', distanceKm: round(km, 1), distanceMi: round(km / KM_PER_MILE, 1) };
    if (hasAvg) {
      var kmPerL = avgUnit === 'kmpl' ? avg : avgUnit === 'l100' ? 100 / avg : avg * KM_PER_MILE / L_PER_US_GAL;
      var litres = km / kmPerL;
      var inGallons = avgUnit === 'mpg';
      res.fuelUsed = round(inGallons ? litres / L_PER_US_GAL : litres, 2);
      res.fuelUnit = inGallons ? 'gallons' : 'litres';
      if (hasPrice) {
        var total = res.fuelUsed * price;
        res.cost = round(total, 2);
        res.costPerDistance = distance > 0 ? round(total / distance, 3) : 0;
        if (hasPass) res.perPerson = round(total / pass, 2);
        res.passengers = hasPass ? pass : null;
      }
    }
    return res;
  }

  var api = {
    parseNum: parseNum, addMonths: addMonths, parseISODate: parseISODate, toISO: toISO, dayNumber: dayNumber,
    fuelAverage: fuelAverage, warrantyExpiry: warrantyExpiry, tripCost: tripCost,
    KM_PER_MILE: KM_PER_MILE, L_PER_US_GAL: L_PER_US_GAL
  };
  if (typeof module !== 'undefined') module.exports = api;
  if (typeof document === 'undefined') return;

  // ---------- DOM ----------
  function fmt(n, d) {
    return Number(n).toLocaleString(undefined, { minimumFractionDigits: d === undefined ? 0 : d, maximumFractionDigits: d === undefined ? 2 : d });
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function line(parent, label, value) { var p = el('div'); p.appendChild(document.createTextNode(label + ': ')); p.appendChild(el('strong', '', value)); parent.appendChild(p); }

  function init(root) {
    var kind = root.getAttribute('data-tool');
    var form = root.querySelector('form');
    var out = root.querySelector('[data-result]');
    var errBox = root.querySelector('[data-errors]');
    if (!form || !out) return;
    function ctl(name) { return form.querySelector('[name="' + name + '"]'); } // not form.elements: elements.length is a number
    function val(name) { var f = ctl(name); return f ? f.value : ''; }
    function clear() {
      out.hidden = true; out.textContent = ''; errBox.textContent = '';
      Array.prototype.forEach.call(form.elements, function (f) { if (f.removeAttribute) { f.removeAttribute('aria-invalid'); } });
    }
    function showErrors(errors) {
      var first = null, list = el('ul'); list.style.margin = '0'; list.style.paddingLeft = '1.2em';
      Object.keys(errors).forEach(function (k) {
        list.appendChild(el('li', '', errors[k]));
        var f = ctl(k); if (f) { f.setAttribute('aria-invalid', 'true'); if (!first) first = f; }
      });
      errBox.appendChild(list);
      if (first) first.focus();
    }
    function metricToggle() {
      var imp = val('system') === 'imperial';
      root.querySelectorAll('[data-unit-dist]').forEach(function (n) { n.textContent = imp ? 'miles' : 'km'; });
      root.querySelectorAll('[data-unit-qty]').forEach(function (n) { n.textContent = imp ? 'US gallons' : 'litres'; });
      root.querySelectorAll('[data-unit-cost]').forEach(function (n) { n.textContent = imp ? 'mile' : 'km'; });
    }
    function tripToggle() {
      var u = val('avgUnit');
      root.querySelectorAll('[data-unit-price]').forEach(function (n) { n.textContent = u === 'mpg' ? 'US gallon' : 'litre'; });
    }
    function run() {
      clear();
      var r, big, wrap;
      if (kind === 'fuel') {
        r = fuelAverage({ start: val('start'), end: val('end'), qty: val('qty'), cost: val('cost'), system: val('system') });
        if (!r.ok) return showErrors(r.errors);
        var imp = r.system === 'imperial';
        big = el('span', 'big', imp ? fmt(r.mpg, 2) + ' mpg (US)' : fmt(r.kmPerL, 2) + ' km/L');
        out.appendChild(big);
        line(out, 'Distance driven', fmt(r.distance, 1) + (imp ? ' miles' : ' km'));
        if (imp) line(out, 'Km per litre', fmt(r.kmPerL, 2) + ' km/L');
        line(out, 'Litres per 100 km', fmt(r.lPer100km, 2) + ' L/100km');
        if (r.costPerDistance !== undefined) line(out, 'Fuel cost per ' + (imp ? 'mile' : 'km'), fmt(r.costPerDistance, 3));
        if (r.costPer100 !== undefined) line(out, 'Fuel cost per 100 ' + (imp ? 'miles' : 'km'), fmt(r.costPer100, 2));
      } else if (kind === 'warranty') {
        r = warrantyExpiry({ purchase: val('purchase'), length: val('length'), unit: val('unit'), extra: val('extra') });
        if (!r.ok) return showErrors(r.errors);
        var dt = function (iso) { var o = parseISODate(iso); return new Date(Date.UTC(o.y, o.m - 1, o.d)).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }); };
        out.appendChild(el('span', 'big', dt(r.expiry)));
        var d = r.daysRemaining;
        line(out, d >= 0 ? 'Days remaining' : 'Days since expiry', d === 0 ? '0 (today)' : fmt(Math.abs(d)));
        line(out, 'Status', r.status);
        if (r.hasExtra) { line(out, 'Standard warranty ends', dt(r.baseExpiry)); line(out, 'Total cover', r.totalMonths + ' months'); }
      } else if (kind === 'trip') {
        r = tripCost({ start: val('start'), end: val('end'), distUnit: val('distUnit'), avg: val('avg'), avgUnit: val('avgUnit'), price: val('price'), pass: val('pass') });
        if (!r.ok) return showErrors(r.errors);
        out.appendChild(el('span', 'big', fmt(r.distance, 1) + ' ' + r.distUnit));
        line(out, 'Also', r.distUnit === 'km' ? fmt(r.distanceMi, 1) + ' miles' : fmt(r.distanceKm, 1) + ' km');
        if (r.fuelUsed !== undefined) line(out, 'Estimated fuel used', fmt(r.fuelUsed, 2) + ' ' + r.fuelUnit);
        if (r.cost !== undefined) {
          line(out, 'Estimated fuel cost', fmt(r.cost, 2));
          line(out, 'Cost per ' + r.distUnit, fmt(r.costPerDistance, 3));
          if (r.perPerson !== undefined) line(out, 'Each of ' + r.passengers + (r.passengers === 1 ? ' person pays' : ' people pays'), fmt(r.perPerson, 2));
        }
        if (r.distance === 0) out.appendChild(el('div', '', 'Both readings are the same, so the distance is 0.'));
      }
      out.hidden = false;
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); run(); });
    form.addEventListener('change', function (e) { if (e.target.name === 'system') metricToggle(); if (e.target.name === 'avgUnit') tripToggle(); });
    var rst = form.querySelector('[data-reset]');
    if (rst) rst.addEventListener('click', function () { form.reset(); clear(); metricToggle(); tripToggle(); });
    metricToggle(); tripToggle();
  }

  function boot() { document.querySelectorAll('[data-tool]').forEach(init); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
