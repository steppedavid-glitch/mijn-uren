'use strict';
const STORE = 'mijn-uren';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clone = o => JSON.parse(JSON.stringify(o));
const nice = (k, o) => toDate(k).toLocaleDateString('nl-BE', o || { weekday: 'long', day: 'numeric', month: 'long' });
const cap = s => s[0].toUpperCase() + s.slice(1);
const MONTHS = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
const DOW = ['zondag', 'maandag', 'dinsdag', 'woensdag', 'donderdag', 'vrijdag', 'zaterdag'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

let state = load();
const ui = { tab: 'today', month: todayKey().slice(0, 7), year: null, bar: null, form: null, draft: null };

function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE); } catch { }
  if (!raw) return newState();
  try { const o = JSON.parse(raw); if (validState(o)) { o.leave[2026] ??= 0; return o; } } catch { }
  // Onleesbare gegevens nooit overschrijven: eerst opzij zetten.
  try { localStorage.setItem(STORE + '-kapot', raw); } catch { }
  setTimeout(() => toast('De bewaarde gegevens zijn onleesbaar. Zet je back-up terug via Instellingen.'), 300);
  return newState();
}
function save() {
  if (!validState(state)) { toast('Niet bewaard: kijk de ingevulde waarden na.'); return false; }
  try { localStorage.setItem(STORE, JSON.stringify(state)); return true; }
  catch { toast('Bewaren is niet gelukt. Staat Safari in privémodus?'); return false; }
}
// Wijzig de gegevens, bewaar, en bied 'Ongedaan' aan.
function commit(msg, fn) {
  const before = clone(state);
  fn();
  if (!save()) { state = before; render(); return; }
  render();
  if (msg) toast(msg, () => { state = before; save(); ui.form = null; render(); });
}
let toastTimer;
function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Ongedaan</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { t.classList.remove('show'); undo(); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), undo ? 6000 : 4500);
}

const badge = t => `<span class="badge ${t}" aria-hidden="true">${TYPES[t].c}</span>`;
const activeYear = () => Math.max(+todayKey().slice(0, 4), +state.start.slice(0, 4));
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
const standalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

/* ---------- schermen ---------- */
const ICONS = {
  today: '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  stats: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
};
const TABS = { today: 'Vandaag', cal: 'Kalender', stats: 'Overzicht', settings: 'Instellingen' };

function render() {
  const nav = $('#tabs');
  if (!state.setup) { nav.hidden = true; $('#view').innerHTML = vSetup(); return; }
  nav.hidden = false;
  nav.innerHTML = Object.entries(TABS).map(([k, l]) =>
    `<button data-act="tab" data-v="${k}" ${ui.tab === k ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>${l}</button>`).join('');
  $('#view').innerHTML = { today: vToday, cal: vCal, stats: vStats, settings: vSettings }[ui.tab]();
}

function describe(c) {
  const p = [];
  if (c.type === 'work' || c.e.half) p.push(`${c.e.s} – ${c.e.e}`, fmt(c.worked));
  if (c.extra) p.push('extra dag');
  if (c.type === 'leave') p.push(c.kind ? KINDS[c.kind].l + (c.e.half ? ', halve dag' : '') : c.leave === .5 ? 'halve verlofdag' : '1 verlofdag');
  if (c.type === 'closed') p.push('doorbetaald');
  if (c.type === 'holiday' && c.hol) p.push(c.hol);
  if (c.delta) p.push(`${fmt(c.delta, true)} overuren`);
  return p.join(' · ');
}

function vToday() {
  const t = todayKey(), c = calc(state, t), s = schedFor(state, t), miss = missing(state), y = activeYear(), ys = yearStats(state, y), bal = balance(state);
  let card;
  if (c.type) card = `<div class="row">${badge(c.type)}<div class="grow"><h2>${TYPES[c.type].l}</h2><p class="sub">${describe(c)}</p></div></div>
      ${c.e.note ? `<p class="sub" style="margin-top:10px">${esc(c.e.note)}</p>` : ''}
      <button class="btn soft" style="margin-top:16px" data-act="open" data-v="${t}">Aanpassen</button>`;
  else if (c.planned) card = `<p class="sub">Volgens je rooster</p><h2 style="font-size:24px;margin-bottom:16px">${s.s} – ${s.e}</h2>
      <button class="btn" data-act="asplanned">Gewerkt zoals gepland</button>
      <button class="btn soft" data-act="open" data-v="${t}">Iets anders</button>`;
  else card = `<h2>Vrije dag</h2><p class="sub" style="margin-bottom:16px">Je hoeft niets in te vullen.</p>
      <button class="btn soft" data-act="open" data-v="${t}">Toch gewerkt</button>`;
  const install = isIos && !standalone() ? `<div class="notice"><b>Zet de app eerst op je beginscherm</b><p>Tik in Safari op Deel en kies Zet op beginscherm. Open de app daarna altijd daar: wat je hier in Safari invult, komt niet mee.</p></div>` : '';
  return `<header class="banner">${state.name ? `<p>Dag ${esc(state.name)}</p>` : ''}<h1>${cap(nice(t))}</h1></header>${install}<section class="card">${card}</section>
    ${miss.length ? `<section class="card"><h2>Nog in te vullen</h2><p class="sub">${miss.length === 1 ? '1 werkdag' : miss.length + ' werkdagen'}</p>
      ${miss.slice(-7).reverse().map(k => `<button class="item" data-act="open" data-v="${k}"><span class="badge todo" aria-hidden="true">?</span><span class="grow">${cap(nice(k))}</span><span class="sub num">${fmt(plannedFor(state, k))}</span></button>`).join('')}
      ${miss.length > 7 ? `<p class="sub" style="padding-bottom:10px">en ${miss.length - 7} eerdere, zie de kalender</p>` : ''}
      <button class="btn soft" data-act="fillall">${miss.length === 1 ? 'Gewerkt zoals gepland' : `Alle ${miss.length} gewerkt zoals gepland`}</button></section>` : ''}
    <div class="tiles">
      <button class="tile" data-act="tab" data-v="stats"><span class="sub">Overuren</span><b>${fmt(bal, true)}</b><span class="sub">${bal < 0 ? 'te weinig gewerkt' : 'saldo tot vandaag'}</span></button>
      <button class="tile" data-act="tab" data-v="stats"><span class="sub">Verlof ${y}</span><b>${fmtDays(ys.leaveLeft)}</b><span class="sub">${ys.leaveTotal ? `van ${fmtDays(ys.leaveTotal)} dagen over` : 'nieuw verlof is onbetaald'}</span></button>
    </div>${backupNotice()}`;
}

function backupNotice() {
  if (Object.keys(state.entries).length < 10 || (state.lastBackup && addDays(state.lastBackup, 30) > todayKey())) return '';
  return `<div class="notice"><b>Tijd voor een back-up</b><p style="margin-bottom:12px">Je gegevens staan alleen op dit toestel. Bewaar een kopie, bijvoorbeeld in iCloud Drive.</p><button class="btn soft small" data-act="backup">Back-up maken</button></div>`;
}

function vCal() {
  const [y, m] = ui.month.split('-').map(Number), t = todayKey(), n = new Date(y, m, 0).getDate(), lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  let cells = '<span></span>'.repeat(lead), worked = 0, delta = 0, leave = 0;
  for (let d = 1; d <= n; d++) {
    const k = `${ui.month}-${pad(d)}`, c = calc(state, k);
    let b, sm = '', lab = '';
    if (c.type) {
      b = badge(c.type); lab = TYPES[c.type].l;
      if (c.worked) sm = fmt(c.worked);
      else if (c.type === 'leave') sm = c.kind ? KINDS[c.kind].a : '';
      if (k <= t) { worked += c.worked; delta += c.delta; }
      leave += c.leave + c.other;
    } else if (c.planned && k < t && k >= state.start) { b = '<span class="badge todo">?</span>'; lab = 'nog in te vullen'; }
    else if (c.planned) { b = '<span class="badge plan"></span>'; sm = fmt(c.planned); lab = 'werkdag'; }
    else { b = '<span class="badge none"></span>'; lab = 'vrij'; }
    cells += `<button class="day ${!c.type && !c.planned ? 'off' : ''} ${k === t ? 'today' : ''}" data-act="open" data-v="${k}" aria-label="${nice(k)}: ${lab}"><span>${d}</span>${b}<small>${sm}</small></button>`;
  }
  return `<div class="head banner"><button class="arrow" data-act="month" data-v="-1" aria-label="Vorige maand">‹</button><h1>${cap(MONTHS[m - 1])} ${y}</h1><button class="arrow" data-act="month" data-v="1" aria-label="Volgende maand">›</button></div>
    <section class="card" style="padding:14px 8px"><div class="cal">${['ma', 'di', 'wo', 'do', 'vr', 'za', 'zo'].map(d => `<span class="dow">${d}</span>`).join('')}${cells}</div></section>
    <section class="card"><div class="row between" style="text-align:center">
      <div class="grow"><p class="sub">Gewerkt</p><b class="num">${fmt(worked)}</b></div><div class="grow"><p class="sub">Overuren</p><b class="num">${fmt(delta, true)}</b></div><div class="grow"><p class="sub">Verlof</p><b>${fmtDays(leave)} d</b></div></div></section>
    <div class="legend">${Object.keys(TYPES).map(k => `<span>${badge(k)}${TYPES[k].l}</span>`).join('')}<span><i class="badge todo" style="font-style:normal">?</i>Nog in te vullen</span></div>
    ${ui.month !== t.slice(0, 7) ? '<button class="btn soft" style="margin-top:18px" data-act="month" data-v="0">Naar deze maand</button>' : ''}`;
}

function vStats() {
  const y = ui.year || activeYear(), s = yearStats(state, y), bal = balance(state), tot = Math.max(s.leaveTotal, s.leaveTaken + s.leavePlanned, 1);
  const vals = s.months.map(m => m.delta), max = Math.max(60, ...vals.map(Math.abs)), sel = ui.bar;
  const lines = [['work', s.count.work || 0, fmt(s.worked) + ' gewerkt in totaal'], ['leave', s.leaveTaken, s.leavePlanned ? `nog ${fmtDays(s.leavePlanned)} gepland` : ''],
    ...Object.keys(KINDS).filter(k => s.kinds[k]).map(k => ['leave', s.kinds[k].taken, s.kinds[k].planned ? `nog ${fmtDays(s.kinds[k].planned)} gepland` : '', KINDS[k].l]),
    ['closed', s.count.closed || 0, s.given ? `${fmt(s.given)} doorbetaald zonder werken` : ''], ['swap', s.count.swap || 0, ''], ['recup', s.count.recup || 0, ''], ['sick', s.count.sick || 0, ''], ['holiday', s.count.holiday || 0, '']];
  return `<div class="head banner"><button class="arrow" data-act="year" data-v="${y - 1}" aria-label="Vorig jaar">‹</button><h1>Overzicht ${y}</h1><button class="arrow" data-act="year" data-v="${y + 1}" aria-label="Volgend jaar">›</button></div>
    <section class="card"><p class="sub">Overuren, saldo tot vandaag</p><p class="hero">${fmt(bal, true)}</p>
      <p class="sub">In ${y}: ${fmt(s.delta, true)}${s.adj ? ` en ${fmt(s.adj, true)} aan correcties` : ''}</p></section>
    <section class="card"><p class="sub">Verlofdagen over</p><p class="hero">${fmtDays(s.leaveLeft)}<span style="font-size:18px;font-weight:500;letter-spacing:0"> van ${fmtDays(s.leaveTotal)}</span></p>
      <div class="meter" aria-hidden="true"><i style="width:${s.leaveTaken / tot * 100}%"></i><i class="p" style="width:${s.leavePlanned / tot * 100}%"></i></div>
      <p class="sub">${s.leaveTotal ? `${fmtDays(s.leaveTaken)} opgenomen, ${fmtDays(s.leavePlanned)} gepland` : `Geen verlofdagen meer in ${y}. Verlof telt als onbetaald: ${fmtDays(s.kinds.unpaid?.taken || 0)} opgenomen, ${fmtDays(s.kinds.unpaid?.planned || 0)} gepland.`}</p></section>
    <div class="tiles"><div class="tile"><span class="sub">Extra dagen gewerkt</span><b>${s.extraDays}</b><span class="sub">${fmt(s.extraMin)}</span></div>
      <div class="tile"><span class="sub">Dicht en doorbetaald</span><b>${s.count.closed || 0}</b><span class="sub">${fmt(s.given)} gekregen</span></div></div>
    <section class="card"><h2>Overuren per maand</h2><p class="sub" aria-live="polite">${sel === null ? 'Tik op een maand voor de details' : `${cap(MONTHS[sel])}: ${fmt(vals[sel], true)}, ${fmt(s.months[sel].worked)} gewerkt`}</p>
      <div class="chart">${vals.map((v, i) => `<button class="col" data-act="bar" data-v="${i}" aria-pressed="${sel === i}" title="${MONTHS[i]}: ${fmt(v, true)}" aria-label="${MONTHS[i]}: ${fmt(v, true)}"><span class="up">${v > 0 ? `<i style="height:${Math.max(3, v / max * 60)}px"></i>` : ''}</span><span class="dn">${v < 0 ? `<i style="height:${Math.max(3, -v / max * 60)}px"></i>` : ''}</span><small>${MONTHS[i][0].toUpperCase()}</small></button>`).join('')}</div>
      <details><summary>Toon als tabel</summary><table><tr><th>Maand</th><th>Dagen</th><th>Gewerkt</th><th>Overuren</th><th>Verlof</th></tr>${s.months.map((m, i) => `<tr><td>${cap(MONTHS[i])}</td><td>${m.workDays}</td><td>${fmt(m.worked)}</td><td>${fmt(m.delta, true)}</td><td>${fmtDays(m.leave)}</td></tr>`).join('')}</table></details></section>
    <section class="card"><h2>Alle dagen tot vandaag</h2>${lines.map(([t, n, x, l]) => `<div class="item">${badge(t)}<div class="grow">${l || (t === 'leave' ? 'Jaarlijks verlof' : TYPES[t].l)}${x ? `<p class="sub">${x}</p>` : ''}</div><b class="num">${fmtDays(n)}</b></div>`).join('')}</section>
    <button class="btn soft" data-act="csv" data-v="${y}">Exporteer ${y} naar Excel</button>`;
}

const breakOpts = v => [...new Set([0, 10, 15, 20, 30, 45, 60, 75, 90, 105, 120, 150, 180, v])].sort((a, b) => a - b).map(n => `<option value="${n}" ${n === v ? 'selected' : ''}>${n ? n + ' min' : 'geen'}</option>`).join('');
const timeRow = (p, x) => `<div class="grid3"><label class="f">Van<input type="time" data-m="${p}.s" value="${x.s}"></label><label class="f">Tot<input type="time" data-m="${p}.e" value="${x.e}"></label><label class="f">Pauze<select data-m="${p}.b" data-n>${breakOpts(x.b)}</select></label></div>`;
const contractOpts = v => [...new Set([0, ...Array.from({ length: 48 }, (_, i) => (i + 1) * 15), v])].sort((a, b) => a - b).map(n => `<option value="${n}" ${n === v ? 'selected' : ''}>${n ? fmt(n) : 'zoals hierboven'}</option>`).join('');
function weekResult(days) {
  if (Object.values(days).some(d => d.on && (!d.s || !d.e))) return 'Vul overal een begin- en einduur in.';
  const c = weekContract(days), diff = weekTotal(days) - c;
  return `Contract: <b>${fmt(c)}</b> per week<p class="sub">${diff ? `Je vaste uren zijn samen ${fmt(weekTotal(days))}. Een gewone week geeft dus ${fmt(diff, true)} overuren.` : 'Je vaste uren komen hiermee overeen.'}</p>`;
}
function schedEditor(f) {
  return ORDER.map(i => { const d = f.days[i]; return `<div class="dayrow"><label class="row between"><span>${cap(DOW[i])}</span><input type="checkbox" class="switch" data-m="days.${i}.on" data-r ${d.on ? 'checked' : ''}></label>${d.on ? timeRow('days.' + i, d) + `<label class="row between sub" style="margin-top:10px"><span>Uren volgens contract</span><select style="width:auto;min-width:150px;color:var(--ink)" data-m="days.${i}.c" data-n>${contractOpts(d.c || 0)}</select></label>` : ''}</div>`; }).join('')
    + `<div class="result" id="weekres" style="margin-top:8px">${weekResult(f.days)}</div>`;
}
const signed = (p, f, a, b) => `<div class="stack"><div class="seg"><button data-act="sign" data-v="1" data-p="${p}" aria-pressed="${f[p].sign > 0}">${a}</button><button data-act="sign" data-v="-1" data-p="${p}" aria-pressed="${f[p].sign < 0}">${b}</button></div>
  <div class="grid2"><label class="f">Uren<input inputmode="numeric" type="number" min="0" data-m="${p}.h" data-n value="${f[p].h}"></label><label class="f">Minuten<input inputmode="numeric" type="number" min="0" max="59" data-m="${p}.m" data-n value="${f[p].m}"></label></div></div>`;
const split = v => ({ sign: v < 0 ? -1 : 1, h: Math.floor(Math.abs(v) / 60), m: Math.abs(v) % 60 });
const join = o => o.sign * ((+o.h || 0) * 60 + (+o.m || 0));

function getForm() {
  if (ui.form) return ui.form;
  const t = todayKey(), y = activeYear();
  // In december ingesteld: standaard proper beginnen op 1 januari.
  const start = state.setup ? state.start : (t.slice(5, 7) === '12' ? `${+t.slice(0, 4) + 1}-01-01` : t);
  return ui.form = { days: clone(schedFor2(t)), from: t, start, name: state.name || '', leave: state.leaveDefault, opening: split(state.opening), adj: { sign: -1, h: 0, m: 0 }, adjD: t, adjN: '' };
}
const schedFor2 = k => { let r = state.schedules[0]; for (const s of state.schedules) if (s.from <= k) r = s; return r.days; };

function vSetup() {
  const f = getForm();
  const inst = isIos && !standalone() ? `<div class="notice"><b>Eerst op je beginscherm zetten</b><p>Tik in Safari op Deel, kies Zet op beginscherm en open de app daar. Vul pas daarna dit scherm in, want gegevens uit Safari gaan niet mee.</p></div>` : '';
  return `<header class="banner"><h1>Welkom bij Mijn uren</h1><p>Kijk dit even na. Je kunt alles later nog wijzigen.</p></header>${inst}
    <section class="card"><h2>Wie ben je?</h2><label class="f">Voornaam<input data-m="name" maxlength="40" autocomplete="given-name" value="${esc(f.name)}"></label></section>
    <section class="card"><h2>Je vaste werkweek</h2>${schedEditor(f)}</section>
    <section class="card stack"><h2>Je verlof</h2><label class="f">Verlofdagen per jaar, vanaf 2027<input type="number" inputmode="decimal" step="0.5" min="0" data-m="leave" data-n value="${f.leave}"></label><p class="sub">16 is een voorbeeld: 4/5 van 20 dagen. Vraag het juiste aantal na op het werk. In 2026 zijn er geen dagen meer over: verlof telt dan als onbetaald.</p></section>
    <section class="card stack"><h2>Vanaf wanneer?</h2><label class="f">Eerste dag die je bijhoudt<input type="date" data-m="start" value="${f.start}"></label><p class="sub">Vroegere dagen kun je ook nog invullen via de kalender.</p></section>
    <section class="card stack"><h2>Overuren die je al hebt</h2>${signed('opening', f, 'Te goed', 'Te weinig')}</section>
    <button class="btn" data-act="setup">Beginnen</button>
    <button class="btn soft" data-act="import">Ik heb een back-up</button>`;
}

function vSettings() {
  const f = getForm(), y = activeYear();
  return `<header class="banner"><h1>Instellingen</h1></header>
    <section class="card"><label class="f">Voornaam<input data-act-change="name" maxlength="40" autocomplete="given-name" value="${esc(state.name)}"></label></section>
    <section class="card"><h2>Werkuren en werkdagen</h2>${schedEditor(f)}
      <div class="stack" style="margin-top:14px"><label class="f">Nieuw rooster geldt vanaf<input type="date" data-m="from" value="${f.from}"></label><p class="sub">Eerdere dagen houden hun oude rooster. Verbeter je een fout? Kies dan je startdatum.</p><button class="btn" data-act="savesched">Rooster bewaren</button></div>
      ${state.schedules.length > 1 ? `<div style="margin-top:14px">${state.schedules.map((s, i) => `<div class="item"><span class="grow">${i ? 'Vanaf ' + nice(s.from, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Eerste rooster'}<p class="sub">${fmt(weekContract(s.days))} per week</p></span>${i ? `<button class="btn soft small" data-act="delsched" data-v="${i}">Wissen</button>` : ''}</div>`).join('')}</div>` : ''}</section>
    <section class="card"><h2>Verlofdagen</h2><p class="sub" style="margin-bottom:12px">Tel overgedragen dagen van vorig jaar erbij. Staat een jaar op 0, dan telt verlof in dat jaar als onbetaald.</p><div class="grid2">${[y, y + 1].map(n => `<label class="f">${n}<input type="number" inputmode="decimal" step="0.5" min="0" data-act-change="leave" data-v="${n}" value="${leaveFor(state, n)}"></label>`).join('')}</div></section>
    <section class="card stack"><h2>Overuren uitbetaald of aangepast</h2>${signed('adj', f, 'Erbij', 'Eraf')}<label class="f">Datum<input type="date" data-m="adjD" value="${f.adjD}"></label><label class="f">Reden<input data-m="adjN" maxlength="80" placeholder="Bijvoorbeeld: uitbetaald" value="${esc(f.adjN)}"></label><button class="btn soft" data-act="addadj">Toevoegen</button>
      ${state.adjust.length ? `<div>${state.adjust.map((a, i) => `<div class="item"><span class="grow">${fmt(a.m, true)}<p class="sub">${nice(a.d, { day: 'numeric', month: 'short', year: 'numeric' })}${a.note ? ' · ' + esc(a.note) : ''}</p></span><button class="btn soft small" data-act="deladj" data-v="${i}">Wissen</button></div>`).join('')}</div>` : ''}</section>
    <section class="card stack"><h2>Startpunt</h2><label class="f">Bijhouden vanaf<input type="date" data-m="start" value="${f.start}"></label><p class="sub">Overuren bij de start</p>${signed('opening', f, 'Te goed', 'Te weinig')}<button class="btn soft" data-act="savestart">Startpunt bewaren</button></section>
    <section class="card"><h2>Back-up</h2><p class="sub" style="margin-bottom:14px">Je gegevens staan alleen op dit toestel en worden nergens naartoe gestuurd. ${state.lastBackup ? 'Laatste back-up: ' + nice(state.lastBackup, { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : 'Je hebt nog geen back-up.'}</p>
      <button class="btn soft" data-act="backup">Back-up maken</button><button class="btn soft" data-act="import">Back-up terugzetten</button><button class="btn plain" data-act="wipe">Alles wissen</button></section>`;
}

/* ---------- dag invullen ---------- */
function openDay(k) {
  $('#toast').classList.remove('show');
  const s = schedFor(state, k), e = state.entries[k], planned = plannedFor(state, k);
  ui.draft = { k, t: e ? e.t : (holidayName(k) && planned ? 'holiday' : 'work'), half: !!(e && e.half), kind: e?.kind || (noLeave(state, k) ? 'unpaid' : ''), paid: !!(e && e.paid), note: e?.note || '', to: '', other: '',
    w: { s: e?.s || s.s, e: e?.e || s.e, b: e?.b ?? s.b } };
  drawSheet(); $('#sheet-wrap').hidden = false; document.body.style.overflow = 'hidden';
  $('#sheet').scrollTop = 0; $('#sheet .close').focus({ preventScroll: true });
}
function closeSheet() { ui.draft = null; $('#sheet-wrap').hidden = true; document.body.style.overflow = ''; }

function draftEntry(d) {
  const e = { t: d.t };
  if (d.t === 'work' || (d.t === 'leave' && d.half)) Object.assign(e, { s: d.w.s, e: d.w.e, b: d.w.b });
  if (d.t === 'leave' && d.half) e.half = true;
  if (d.t === 'leave' && d.kind) e.kind = d.kind;
  if (d.t === 'work' && d.paid) e.paid = true;
  if (d.note.trim()) e.note = d.note.trim();
  return e;
}
const badTimes = w => !w.s || !w.e || mins(w.e) - mins(w.s) - w.b <= 0;

function resultHtml(d) {
  const e = draftEntry(d);
  if (e.s !== undefined && badTimes(d.w)) return '<div class="result">Het einduur moet na het beginuur liggen, met genoeg tijd voor de pauze.</div>';
  const c = calc(state, d.k, e), short = d.t === 'work' && !c.hol && c.worked < c.planned;
  let txt = { closed: 'Doorbetaald. Er gaat geen verlof en er gaan geen overuren af.', sick: 'Er gaat geen verlof en er gaan geen overuren af.', holiday: 'Betaalde feestdag. Er gaat geen verlof af.' }[d.t];
  if (!txt) {
    const p = [];
    if (e.s) p.push(`<b>${fmt(c.worked)}</b> gewerkt`);
    if (c.leave) p.push(`<b>${fmtDays(c.leave)}</b> verlofdag eraf`);
    if (c.other) p.push(`<b>${KINDS[c.kind].l}</b> (${c.other === .5 ? 'halve' : 'hele'} dag), er gaat geen jaarlijks verlof af`);
    p.push(c.delta ? `<b>${fmt(c.delta, true)}</b> overuren` : 'geen verschil in overuren');
    txt = p.join(', ');
  }
  return `<div class="result">${txt}</div>${short ? `<label class="row between" style="margin-top:12px"><span>Rest van de dag is doorbetaald<p class="sub">Bijvoorbeeld als de praktijk vroeger sloot</p></span><input type="checkbox" class="switch" data-d="paid" ${d.paid ? 'checked' : ''}></label>` : ''}`;
}

function drawSheet() {
  const d = ui.draft, planned = plannedFor(state, d.k), hol = holidayName(d.k), has = !!state.entries[d.k];
  const types = !planned ? ['work'] : Object.keys(TYPES).filter(t => t !== 'holiday' || hol || d.t === 'holiday');
  const times = d.t === 'work' || (d.t === 'leave' && d.half);
  const range = planned && !has && (['closed', 'sick', 'recup'].includes(d.t) || (d.t === 'leave' && !d.half));
  $('#sheet').innerHTML = `<div class="row between" style="margin-bottom:14px"><div><h2 style="font-size:20px">${cap(nice(d.k))}</h2><p class="sub">${hol ? hol + '. ' : ''}${planned ? 'Rooster: ' + schedFor(state, d.k).s + ' – ' + schedFor(state, d.k).e : 'Normaal een vrije dag'}</p></div><button class="close" data-act="close" aria-label="Sluiten">✕</button></div>
    <div class="stack"><div class="types">${types.map(t => `<button class="type" data-act="type" data-v="${t}" aria-pressed="${d.t === t}">${badge(t)}<span><b>${!planned ? 'Extra gewerkt' : TYPES[t].l}</b>${!planned ? '<span class="sub">Telt volledig als overuren</span>' : ''}</span></button>`).join('')}</div>
    ${planned ? `<p class="sub">${TYPES[d.t].d}</p>` : ''}
    ${d.t === 'leave' ? `<select data-d="kind" aria-label="Soort verlof">${noLeave(state, d.k) ? '' : '<option value="">Jaarlijks verlof</option>'}${Object.keys(KINDS).map(k => `<option value="${k}" ${d.kind === k ? 'selected' : ''}>${KINDS[k].l}</option>`).join('')}</select><div class="seg"><button data-act="half" data-v="" aria-pressed="${!d.half}">Hele dag</button><button data-act="half" data-v="1" aria-pressed="${d.half}">Halve dag</button></div>` : ''}
    ${times ? `<div>${d.half && d.t === 'leave' ? '<p class="sub" style="margin-bottom:6px">Wanneer heb je wel gewerkt?</p>' : ''}<div class="grid3"><label class="f">Van<input type="time" data-d="w.s" value="${d.w.s}"></label><label class="f">Tot<input type="time" data-d="w.e" value="${d.w.e}"></label><label class="f">Pauze<select data-d="w.b">${breakOpts(d.w.b)}</select></label></div></div>` : ''}
    ${d.t === 'swap' && !has ? `<label class="f">Welke dag werk je in de plaats? (mag leeg blijven)<input type="date" data-d="other" value="${d.other}"></label>` : ''}
    ${range ? `<label class="f">Meerdere dagen? Tot en met (mag leeg blijven)<input type="date" data-d="to" min="${d.k}" value="${d.to}"></label>` : ''}
    <div id="result">${resultHtml(d)}</div>
    <label class="f">Notitie<input data-d="note" maxlength="200" placeholder="Mag leeg blijven" value="${esc(d.note)}"></label>
    <div><button class="btn" data-act="saveday">Bewaren</button>${has ? '<button class="btn plain" data-act="delday">Registratie wissen</button>' : ''}</div></div>`;
}

function saveDay() {
  const d = ui.draft, e = draftEntry(d);
  if (e.s !== undefined && badTimes(d.w)) return toast('Kijk de uren even na.');
  const extra = [];
  let skipped = 0, msg = 'Bewaard';
  const isRange = d.to && !state.entries[d.k] && !d.half && ['leave', 'closed', 'sick', 'recup'].includes(d.t);
  if (isRange) {
    if (d.to < d.k) return toast('De einddatum ligt voor de begindatum.');
    if (d.t === 'leave' && noLeave(state, d.k) !== noLeave(state, d.to)) return toast('Vul het verlof van beide jaren apart in: het ene is onbetaald, het andere niet.');
    if (d.to > addDays(d.k, 366)) return toast('Kies een periode van hoogstens een jaar.');
    for (let k = addDays(d.k, 1); k <= d.to; k = addDays(k, 1)) {
      if (!plannedFor(state, k) || holidayName(k)) continue;
      if (state.entries[k]) skipped++; else extra.push([k, clone(e)]);
    }
    if (extra.length) msg = `${extra.length + 1} werkdagen bewaard`;
    if (skipped) msg += `, ${skipped} al ingevulde overgeslagen`;
  }
  if (d.t === 'swap' && d.other && !state.entries[d.k]) {
    if (state.entries[d.other]) return toast('Die andere dag is al ingevuld. Laat het veld leeg of kies een andere dag.');
    if (plannedFor(state, d.other)) return toast('Op die dag werk je normaal al. Kies een vrije dag.');
    const s = schedFor(state, d.k);
    extra.push([d.other, { t: 'work', s: s.s, e: s.e, b: s.b, note: 'In plaats van ' + nice(d.k) }]);
    msg = 'Beide dagen bewaard';
  }
  closeSheet();
  commit(msg, () => { state.entries[d.k] = e; for (const [k, x] of extra) state.entries[k] = x; });
}

/* ---------- bestanden ---------- */
async function share(name, text, type) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (err) { if (err.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return true;
}
$('#import').onchange = async ev => {
  const f = ev.target.files[0]; ev.target.value = '';
  if (!f) return;
  let o; try { o = JSON.parse(await f.text()); } catch { }
  if (!o || !validState(o)) return toast('Dit is geen geldige back-up van Mijn uren.');
  if (Object.keys(state.entries).length && !confirm('De back-up vervangt alles wat nu in de app staat. Doorgaan?')) return;
  commit('Back-up teruggezet', () => { state = o; state.setup = true; ui.form = null; });
};

/* ---------- acties ---------- */
function scheduleOk(f) {
  // Vrije dagen met leeggemaakte uren krijgen weer gewone uren.
  for (const i of ORDER) if (!f.days[i].on && badTimes(f.days[i])) f.days[i] = { on: false, s: '08:30', e: '18:30', b: 60 };
  return ORDER.some(i => f.days[i].on) && ORDER.every(i => !f.days[i].on || !badTimes(f.days[i]));
}
const planEntry = k => { const s = schedFor(state, k); return { t: 'work', s: s.s, e: s.e, b: s.b }; };
const okNum = n => typeof n === 'number' && isFinite(n) && n >= 0;

const ACT = {
  tab(v) { ui.tab = v; ui.form = null; ui.bar = null; if (v === 'cal') ui.month = todayKey().slice(0, 7); render(); scrollTo(0, 0); },
  open: openDay, close: closeSheet, saveday: saveDay,
  asplanned() { const k = todayKey(); commit('Bewaard', () => { state.entries[k] = planEntry(k); }); },
  fillall() { const m = missing(state); commit(`${m.length === 1 ? '1 dag' : m.length + ' dagen'} bewaard`, () => m.forEach(k => { state.entries[k] = planEntry(k); })); },
  delday() { const k = ui.draft.k; closeSheet(); commit('Registratie gewist', () => { delete state.entries[k]; }); },
  type(v) { const d = ui.draft; if (v === 'work' && d.half) resetTimes(d); d.t = v; if (v !== 'leave') d.half = false; drawSheet(); },
  half(v) {
    const d = ui.draft; d.half = !!v; resetTimes(d);
    if (d.half) { d.w.b = 0; d.w.e = clock(mins(d.w.s) + plannedFor(state, d.k) / 2); }
    drawSheet();
  },
  month(v) { if (v === '0') ui.month = todayKey().slice(0, 7); else { const [y, m] = ui.month.split('-').map(Number); ui.month = key(new Date(y, m - 1 + +v, 1, 12)).slice(0, 7); } render(); },
  year(v) { ui.year = +v; ui.bar = null; render(); },
  bar(v) { ui.bar = ui.bar === +v ? null : +v; const open = $('details')?.open; render(); if (open) $('details').open = true; },
  sign(v, el) { ui.form[el.dataset.p].sign = +v; render(); },
  setup() {
    const f = ui.form;
    if (!scheduleOk(f)) return toast('Kijk de uren van je werkweek even na.');
    if (!okNum(f.leave)) return toast('Vul je aantal verlofdagen in.');
    if (!f.start) return toast('Kies een startdatum.');
    state.schedules = [{ from: '2000-01-01', days: f.days }];
    state.name = f.name.trim(); state.leaveDefault = f.leave; state.start = f.start; state.opening = join(f.opening); state.setup = true;
    ui.form = null; navigator.storage?.persist?.(); save(); render(); scrollTo(0, 0);
  },
  savesched() {
    const f = ui.form;
    if (!scheduleOk(f)) return toast('Kijk de uren van je werkweek even na.');
    if (!f.from) return toast('Kies vanaf wanneer het rooster geldt.');
    commit('Rooster bewaard', () => {
      const from = f.from <= state.start ? state.schedules[0].from : f.from;
      state.schedules = state.schedules.filter(s => s.from !== from);
      state.schedules.push({ from, days: clone(f.days) });
      state.schedules.sort((a, b) => a.from < b.from ? -1 : 1);
      ui.form = null;
    });
  },
  delsched(v) { commit('Rooster gewist', () => { state.schedules.splice(+v, 1); ui.form = null; }); },
  addadj() {
    const f = ui.form, m = join(f.adj);
    if (!m) return toast('Vul een aantal uren in.');
    if (!f.adjD) return toast('Kies een datum.');
    commit('Aanpassing bewaard', () => { state.adjust.push({ d: f.adjD, m, note: f.adjN.trim() }); ui.form = null; });
  },
  deladj(v) { commit('Aanpassing gewist', () => { state.adjust.splice(+v, 1); }); },
  savestart() { const f = ui.form; if (!f.start) return toast('Kies een startdatum.'); commit('Startpunt bewaard', () => { state.start = f.start; state.opening = join(f.opening); }); },
  async backup() { if (await share(`mijn-uren-backup-${todayKey()}.json`, JSON.stringify({ ...state, lastBackup: todayKey() }), 'application/json')) { state.lastBackup = todayKey(); save(); render(); } },
  import() { $('#import').click(); },
  csv(v) { share(`mijn-uren-${v}.csv`, toCsv(state, +v), 'text/csv'); },
  wipe() { if (confirm('Alle registraties en instellingen wissen? Zonder back-up ben je ze kwijt.')) { state = newState(); ui.form = null; ui.tab = 'today'; save(); render(); scrollTo(0, 0); } }
};
function resetTimes(d) { const s = schedFor(state, d.k); d.w = { s: s.s, e: s.e, b: s.b }; }
function setPath(o, p, v) { const a = p.split('.'), l = a.pop(); a.reduce((x, k) => x[k], o)[l] = v; }

document.addEventListener('click', ev => {
  if (ev.target.id === 'sheet-wrap') return closeSheet();
  const el = ev.target.closest('[data-act]');
  if (el) ACT[el.dataset.act](el.dataset.v, el);
});
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && ui.draft) closeSheet(); });
// Alleen het resultaat hertekenen, zodat de tijdkiezer van iOS open blijft.
document.addEventListener('input', ev => {
  const el = ev.target, val = el.type === 'checkbox' ? el.checked : el.value;
  if (el.dataset.d && ui.draft) {
    setPath(ui.draft, el.dataset.d, el.dataset.d === 'w.b' ? +val : val);
    if (el.dataset.d !== 'note') $('#result').innerHTML = resultHtml(ui.draft);
  } else if (el.dataset.m) {
    setPath(ui.form, el.dataset.m, 'n' in el.dataset ? (val === '' ? NaN : +val) : val);
    if ('r' in el.dataset) render();
    else if (el.dataset.m.startsWith('days.')) $('#weekres').innerHTML = weekResult(ui.form.days);
  }
});
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset.actChange === 'name') { state.name = el.value.trim(); if (save()) toast('Naam bewaard'); }
  if (el.dataset.actChange === 'leave') {
    const n = parseFloat(el.value);
    if (!okNum(n)) { render(); return toast('Vul een geldig aantal dagen in.'); }
    const y = el.dataset.v; state.leave[y] = n; if (save()) toast(`Verlof ${y} bewaard`);
  }
});
// Nieuwe dag begonnen terwijl de app openstond? Dan opnieuw tekenen.
let seen = todayKey();
document.addEventListener('visibilitychange', () => { if (!document.hidden && seen !== todayKey()) { seen = todayKey(); if (!ui.draft && ui.tab !== 'settings') render(); } });

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
