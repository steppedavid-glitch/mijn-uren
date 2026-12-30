'use strict';
// Pure rekenlogica: geen scherm, geen opslag. Alle duurtijden in minuten, datums als 'JJJJ-MM-DD'.

const pad = n => String(n).padStart(2, '0');
const key = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return key(d); };
const todayKey = () => key(new Date());
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const clock = m => `${pad(Math.floor(m / 60))}:${pad(Math.round(m % 60))}`;

function fmt(m, sign) {
  m = Math.round(m);
  const a = Math.abs(m), s = m < 0 ? '−' : (sign && m > 0 ? '+' : '');
  return `${s}${Math.floor(a / 60)}u${pad(a % 60)}`;
}
const fmtDays = n => String(Math.round(n * 100) / 100).replace('.', ',');

const TYPES = {
  work:    { l: 'Gewerkt',            c: 'W', d: 'Uren zoals gepland of aangepast' },
  leave:   { l: 'Verlof',             c: 'V', d: 'Kies hieronder welk soort verlof' },
  closed:  { l: 'Praktijk dicht',     c: 'D', d: 'Doorbetaald, geen verlof' },
  sick:    { l: 'Ziek',               c: 'Z', d: 'Geen verlof, geen minuren' },
  swap:    { l: 'Vrije dag verschoven', c: 'S', d: 'Vandaag vrij, andere dag gewerkt' },
  recup:   { l: 'Overuren opgenomen', c: 'O', d: 'Gaat af van je overuren' },
  holiday: { l: 'Feestdag',           c: 'F', d: 'Betaald, geen verlof' }
};

// Verlof dat niet van de jaarlijkse verlofdagen afgaat. Zonder 'kind' is het gewoon jaarlijks verlof.
const KINDS = {
  kv:     { l: 'Klein verlet',        a: 'klein' },
  edu:    { l: 'Educatief verlof',    a: 'educ.' },
  repl:   { l: 'Vervangdag feestdag', a: 'verv.' },
  unpaid: { l: 'Onbetaald verlof',    a: 'onbet.' }
};

const holidayCache = {};
function holidays(y) {
  if (holidayCache[y]) return holidayCache[y];
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4,
    f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30,
    i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
    mo = Math.floor((h + l - 7 * m + 114) / 31), da = (h + l - 7 * m + 114) % 31 + 1;
  const easter = `${y}-${pad(mo)}-${pad(da)}`;
  return holidayCache[y] = {
    [`${y}-01-01`]: 'Nieuwjaar', [addDays(easter, 1)]: 'Paasmaandag', [`${y}-05-01`]: 'Dag van de Arbeid',
    [addDays(easter, 39)]: 'O.L.H.-Hemelvaart', [addDays(easter, 50)]: 'Pinkstermaandag',
    [`${y}-07-21`]: 'Nationale feestdag', [`${y}-08-15`]: 'O.L.V.-Hemelvaart', [`${y}-11-01`]: 'Allerheiligen',
    [`${y}-11-11`]: 'Wapenstilstand', [`${y}-12-25`]: 'Kerstmis'
  };
}
const holidayName = k => holidays(+k.slice(0, 4))[k] || '';

function defaultDays() {
  const long = () => ({ on: true, s: '08:30', e: '18:30', b: 60 });
  const off = () => ({ on: false, s: '08:30', e: '18:30', b: 60 });
  return { 1: long(), 2: long(), 3: long(), 4: off(), 5: { on: true, s: '08:30', e: '14:00', b: 0, c: 300 }, 6: off(), 0: off() };
}
function newState() {
  return { v: 1, setup: false, name: '', start: todayKey(), schedules: [{ from: '2000-01-01', days: defaultDays() }],
    leaveDefault: 16, leave: { 2026: 0 }, // 2026: geen verlofdagen meer over
    opening: 0, entries: {}, adjust: [], lastBackup: '' };
}

const span = x => Math.max(0, mins(x.e) - mins(x.s) - (x.b || 0));
function schedFor(st, k) {
  let r = st.schedules[0];
  for (const s of st.schedules) if (s.from <= k) r = s;
  return r.days[toDate(k).getDay()];
}
// c = contracturen van die dag in minuten; 0 of leeg = gelijk aan de gewerkte uren.
const contract = d => d.c || span(d);
const plannedFor = (st, k) => { const s = schedFor(st, k); return s.on ? contract(s) : 0; };
const weekContract = days => Object.values(days).reduce((t, d) => t + (d.on ? contract(d) : 0), 0);
const weekTotal = days => Object.values(days).reduce((t, d) => t + (d.on ? span(d) : 0), 0);
const leaveFor = (st, y) => st.leave[y] ?? st.leaveDefault;

// Een jaar met 0 verlofdagen: alle gewone verlof telt dan als onbetaald verlof.
const noLeave = (st, k) => leaveFor(st, +k.slice(0, 4)) === 0;

// Eén dag uitrekenen. delta = invloed op het overurensaldo.
function calc(st, k, entry) {
  const hol = holidayName(k), planned = plannedFor(st, k);
  let e = entry === undefined ? st.entries[k] : entry, auto = false;
  if (!e && hol && planned && k >= st.start) { e = { t: 'holiday' }; auto = true; }
  const r = { type: e ? e.t : null, auto, hol, planned, worked: 0, delta: 0, leave: 0, other: 0, given: 0, extra: false, kind: '', e };
  if (!e) return r;
  if (e.t === 'work') {
    r.worked = span(e);
    // Werken op een feestdag telt volledig als extra: de feestdag zelf was al betaald.
    const base = hol ? 0 : planned;
    r.extra = base === 0;
    r.delta = r.worked - base;
    if (r.delta < 0 && e.paid) { r.given = -r.delta; r.delta = 0; }
  } else if (e.t === 'leave') {
    r.kind = e.kind || (noLeave(st, k) ? 'unpaid' : '');
    if (planned) r[r.kind ? 'other' : 'leave'] = e.half ? 0.5 : 1;
    if (e.half) { r.worked = span(e); r.delta = r.worked - planned / 2; }
  } else if (e.t === 'closed') r.given = planned;
  else if (e.t === 'swap' || e.t === 'recup') r.delta = -planned;
  return r;
}

function balance(st, today = todayKey()) {
  let t = st.opening;
  for (const k in st.entries) if (k <= today) t += calc(st, k).delta;
  for (const a of st.adjust) if (a.d <= today) t += a.m;
  return t;
}

function missing(st, today = todayKey()) {
  const out = [];
  for (let k = st.start; k < today; k = addDays(k, 1))
    if (!st.entries[k] && plannedFor(st, k) && !holidayName(k)) out.push(k);
  return out;
}

function yearStats(st, y, today = todayKey()) {
  const blank = () => ({ worked: 0, delta: 0, workDays: 0, leave: 0, adj: 0 });
  const s = { months: Array.from({ length: 12 }, blank), worked: 0, delta: 0, adj: 0, workDays: 0, extraDays: 0, extraMin: 0,
    leaveTaken: 0, leavePlanned: 0, given: 0, count: {}, kinds: {} };
  for (let k = `${y}-01-01`; k <= `${y}-12-31`; k = addDays(k, 1)) {
    const c = calc(st, k);
    if (!c.type) continue;
    if (c.other) { const x = s.kinds[c.kind] ??= { taken: 0, planned: 0 }; x[k > today ? 'planned' : 'taken'] += c.other; }
    if (k > today) { s.leavePlanned += c.leave; continue; }
    const m = s.months[+k.slice(5, 7) - 1];
    s.count[c.type] = (s.count[c.type] || 0) + (c.type === 'leave' ? c.leave : 1);
    m.worked += c.worked; m.delta += c.delta; m.leave += c.leave + c.other;
    if (c.worked) { m.workDays++; s.workDays++; }
    if (c.extra) { s.extraDays++; s.extraMin += c.worked; }
    s.worked += c.worked; s.delta += c.delta; s.leaveTaken += c.leave; s.given += c.given;
  }
  for (const a of st.adjust) if (a.d.startsWith(y + '-') && a.d <= today) { s.adj += a.m; s.months[+a.d.slice(5, 7) - 1].adj += a.m; }
  s.leaveTotal = leaveFor(st, y);
  s.leaveLeft = s.leaveTotal - s.leaveTaken - s.leavePlanned;
  return s;
}

// Een back-up streng nakijken voor we hem inladen.
function validState(o) {
  const D = /^\d{4}-\d\d-\d\d$/, T = /^([01]\d|2[0-3]):[0-5]\d$/, num = n => typeof n === 'number' && isFinite(n);
  const date = k => typeof k === 'string' && D.test(k) && key(toDate(k)) === k;
  const times = x => T.test(x.s) && T.test(x.e) && mins(x.e) > mins(x.s) && num(x.b) && x.b >= 0;
  try {
    return o.v === 1 && (o.name === undefined || typeof o.name === 'string') && date(o.start) && num(o.leaveDefault) && num(o.opening)
      && Array.isArray(o.schedules) && o.schedules.length > 0
      && o.schedules.every(s => date(s.from) && [0, 1, 2, 3, 4, 5, 6].every(i => typeof s.days[i].on === 'boolean' && times(s.days[i]) && (s.days[i].c === undefined || (num(s.days[i].c) && s.days[i].c >= 0))))
      && Object.entries(o.leave).every(([y, n]) => /^\d{4}$/.test(y) && num(n))
      && Object.entries(o.entries).every(([k, e]) => date(k) && Object.hasOwn(TYPES, e.t)
        && (e.t === 'work' || e.half ? times(e) : true) && (e.kind === undefined || Object.hasOwn(KINDS, e.kind)) && (e.note === undefined || typeof e.note === 'string'))
      && Array.isArray(o.adjust) && o.adjust.every(a => date(a.d) && num(a.m) && typeof a.note === 'string');
  } catch { return false; }
}

function toCsv(st, y, today = todayKey()) {
  const q = v => `"${String(v).replace(/"/g, '""')}"`, h = m => (m / 60).toFixed(2).replace('.', ',');
  const names = ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
  const rows = [['Datum', 'Dag', 'Status', 'Van', 'Tot', 'Pauze (min)', 'Gewerkt (u)', 'Contract (u)', 'Verschil (u)', 'Verlofdagen', 'Notitie']];
  for (let k = `${y}-01-01`; k <= `${y}-12-31`; k = addDays(k, 1)) {
    const c = calc(st, k); if (!c.type) continue;
    const t = c.type === 'work' || c.e.half, d = toDate(k);
    rows.push([`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${y}`, names[d.getDay()],
      (c.kind ? KINDS[c.kind].l : TYPES[c.type].l) + (c.e.half ? ' (halve dag)' : '') + (c.extra ? ' (extra dag)' : '') + (k > today ? ' (gepland)' : ''),
      t ? c.e.s : '', t ? c.e.e : '', t ? c.e.b : '', h(c.worked), h(c.planned), h(c.delta), fmtDays(c.leave), c.e.note || c.hol || '']);
  }
  for (const a of st.adjust) if (a.d.startsWith(y + '-')) {
    const d = toDate(a.d);
    rows.push([`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${y}`, names[d.getDay()], 'Correctie overuren', '', '', '', '', '', h(a.m), '', a.note]);
  }
  return '\ufeff' + rows.map(r => r.map(q).join(';')).join('\r\n');
}
