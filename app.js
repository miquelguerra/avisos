import { parse, streak, iso, toDate, daysLeft, plusDays } from './parser.js';

// Clau pública: només permet el que autoritzen les regles de la base de dades.
const URL_ = 'https://qupmamzedfpcriisqugr.supabase.co';
const KEY = 'sb_publishable_UEgdEFnHkPSgYvZD4-NCjg_AQs7DTXV';
const FN = URL_ + '/functions/v1/avisos';
const db = supabase.createClient(URL_, KEY);

// No es pot incrustar en webs alienes.
if (top !== self) { document.body.textContent = ''; throw new Error('incrustat'); }

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const app = $('#app'), nav = $('#nav'), dlg = $('#dlg');
const TABS = { avui: 'Avui', cal: 'Calendari', caduca: 'Caduca', deute: 'Em deuen', rutina: 'Rutines' };
const KINDS = { avis: 'Recordatori', caduca: 'Caduca', deute: 'Em deuen', rutina: 'Rutina' };
const DS = ['dg', 'dl', 'dt', 'dc', 'dj', 'dv', 'ds'];
const PATHS = {
  avui: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  caduca: '<path d="M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9"/>',
  micro: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  enrere: '<path d="M15 5l-7 7 7 7"/>', endavant: '<path d="M9 5l7 7-7 7"/>',
  deute: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.500-6 6-6s6 2.500 6 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .9 3 2.900 3 5.500"/>',
  rutina: '<path d="M4 11a8 8 0 0 1 14-4l2 2M20 4v5h-5M20 13a8 8 0 0 1-14 4l-2-2M4 20v-5h5"/>',
  ajustos: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.500"/><circle cx="8" cy="17" r="2.500"/>',
  envia: '<path d="M12 19V5M6 11l6-6 6 6"/>', fet: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
  flama: '<path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 1.500-2 .5-6 2-9.500z"/>',
  clip: '<path d="M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700L9.500 17a1.700 1.700 0 0 1-2.400-2.400L14.500 7"/>',
  mes: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  compartir: '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"/>', afegir: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.500v7M8.500 12h7"/>',
  correu: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7.500l8 6 8-6"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
const euro = (n) => Number(n).toLocaleString('ca-ES', { style: 'currency', currency: 'EUR' });
let calMode = 'mes', sel = iso(new Date());
let user, tab = 'avui', items = [], log = [], morning = '08:00';

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  if (dlg.open) dlg.append(t); else document.body.append(t);
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
}
const ok = ({ data, error }) => { if (error) throw error; return data; };
// Executa una acció i mostra l'error si falla; evita dobles tocs.
let busy = false;
async function run(fn) {
  if (busy) return;
  busy = true;
  try { await fn(); } catch (e) { console.error(e); toast(navigator.onLine ? 'No ha funcionat: ' + (e.message || 'error') : 'No tens connexió.'); }
  finally { busy = false; }
}

/* ---------- Dades ---------- */
async function load() {
  const [a, b, c] = await Promise.all([
    db.from('items').select('*').eq('done', false).order('due', { nullsFirst: false }).order('time'),
    db.from('routine_log').select('item_id,day').order('day', { ascending: false }),
    db.from('settings').select('morning').maybeSingle(),
  ]);
  items = ok(a); log = ok(b); morning = (ok(c)?.morning ?? '08:00').slice(0, 5);
  render();
}
const doneDays = (id) => log.filter((l) => l.item_id === id).map((l) => l.day);

/* ---------- Pantalles ---------- */
function when(i) {
  const n = daysLeft(i.due);
  if (n < -1) return `fa ${-n} dies`;
  if (n === -1) return 'ahir';
  if (n === 0) return 'avui';
  if (n === 1) return 'demà';
  if (n < 60) return `${n} dies`;
  return n < 730 ? `${Math.round(n / 30.4)} mesos` : `${Math.floor(n / 365)} anys`;
}
const longDate = (s) => toDate(s).toLocaleDateString('ca-ES', { weekday: 'long', day: 'numeric', month: 'long', ...(s.slice(0, 4) !== iso(new Date()).slice(0, 4) && { year: 'numeric' }) });
function row(i, day = iso(new Date())) {
  const future = day > iso(new Date());
  let sub, tag = '', on = false;
  if (i.kind === 'rutina') {
    const d = doneDays(i.id), n = streak(i.days, d);
    on = d.includes(day);
    sub = (i.days.length === 7 ? 'cada dia' : [1, 2, 3, 4, 5, 6, 0].filter((x) => i.days.includes(x)).map((x) => DS[x]).join(', ')) + ', ' + i.time.slice(0, 5);
    tag = `<span class="tag" aria-label="ratxa de ${n}">${icon('flama')}${n}</span>`;
  } else if (i.kind === 'deute') {
    const n = -daysLeft(iso(new Date(i.created_at)));
    sub = `${i.title}, ${n ? `fa ${n} ${n === 1 ? 'dia' : 'dies'}` : 'des d’avui'}`;
    tag = i.amount ? `<span class="tag">${euro(i.amount)}</span>` : '';
  } else {
    sub = (i.kind === 'avis' && daysLeft(i.due) === 0 ? 'a les ' + i.time.slice(0, 5) : longDate(i.due) + (i.kind === 'avis' ? ', ' + i.time.slice(0, 5) : '')) + (i.photo ? ', amb foto' : '');
    tag = `<span class="tag ${daysLeft(i.due) <= 1 ? 'warn' : ''}">${when(i)}</span>`;
  }
  const name = i.kind === 'deute' ? i.person || 'Algú' : i.title;
  const check = i.kind === 'rutina' && future ? '<span class="nocheck"></span>' : `<button class="check ${on ? 'on' : ''}" data-done="${i.id}" data-day="${day}" aria-label="${on ? 'Desmarcar' : 'Marcar com a fet'}: ${esc(name)}">${on ? icon('fet') : ''}</button>`;
  return `<div class="item">${check}<button class="open" data-edit="${i.id}">${esc(name)}<small>${esc(sub)}</small></button>${tag}</div>`;
}
const listOf = (l, day) => `<div class="list">${l.map((i) => row(i, day)).join('')}</div>`;
const section = (title, l) => (l.length ? `<h2>${title}</h2>${listOf(l)}` : '');
const empty = (title, text, tries) => `<div class="empty"><strong>${title}</strong><p class="muted">${text}</p><div class="try">${tries.map((x) => `<button data-try="${x}">«${x}»</button>`).join('')}</div></div>`;

/* ---------- Calendari ---------- */
const DAYNAMES = ['dl', 'dt', 'dc', 'dj', 'dv', 'ds', 'dg'];
const monday = (d) => plusDays(d, -((d.getDay() + 6) % 7));
const datedOn = (day) => items.filter((i) => i.kind !== 'rutina' && i.due === day);
const agenda = (day) => [...datedOn(day), ...items.filter((i) => i.kind === 'rutina' && i.days.includes(toDate(day).getDay()) && iso(new Date(i.created_at)) <= day)]
  .sort((a, b) => a.time.localeCompare(b.time));
function calendar() {
  const d = toDate(sel), today = iso(new Date());
  const cell = (x) => {
    const k = iso(x), l = datedOn(k);
    return `<button class="day ${calMode === 'mes' && x.getMonth() !== d.getMonth() ? 'out' : ''} ${k === today ? 'today' : ''}" data-sel="${k}" aria-pressed="${k === sel}" aria-label="${longDate(k)}, ${l.length} ${l.length === 1 ? 'cosa' : 'coses'}">${x.getDate()}<span class="dots">${l.slice(0, 3).map((i) => `<i class="${i.kind}"></i>`).join('')}</span></button>`;
  };
  const cells = (from, n) => `<div class="grid">${DAYNAMES.map((x) => `<span class="dn">${x}</span>`).join('')}${Array.from({ length: n }, (_, i) => cell(plusDays(from, i))).join('')}</div>`;
  const dayList = (k) => { const l = agenda(k); return l.length ? listOf(l, k) : '<p class="muted none">Res previst.</p>'; };
  let title, body;
  if (calMode === 'mes') {
    const first = new Date(d.getFullYear(), d.getMonth(), 1, 12), start = monday(first);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0, 12);
    title = d.toLocaleDateString('ca-ES', { month: 'long', year: 'numeric' });
    body = cells(start, Math.ceil((Math.round((last - start) / 864e5) + 1) / 7) * 7) + `<h2 class="date">${longDate(sel)}</h2>${dayList(sel)}`;
  } else if (calMode === 'setmana') {
    const start = monday(d), f = (x) => x.toLocaleDateString('ca-ES', { day: 'numeric', month: 'short' });
    title = `${f(start)} – ${f(plusDays(start, 6))}`;
    const full = Array.from({ length: 7 }, (_, i) => iso(plusDays(start, i))).filter((k) => agenda(k).length);
    body = cells(start, 7) + (full.map((k) => `<h2 class="date" id="d${k}">${longDate(k)}</h2>${listOf(agenda(k), k)}`).join('') || '<p class="muted none">Cap cosa prevista aquesta setmana.</p>');
  } else {
    title = longDate(sel);
    body = dayList(sel);
  }
  return `<div class="seg" role="group" aria-label="Vista">${[['dia', 'Dia'], ['setmana', 'Setmana'], ['mes', 'Mes']].map(([k, v]) => `<button data-mode="${k}" aria-pressed="${k === calMode}">${v}</button>`).join('')}</div>
    <div class="calhead"><button class="icon plain" data-move="-1" aria-label="Anterior">${icon('enrere')}</button><strong class="date">${title}</strong><button class="icon plain" data-move="1" aria-label="Següent">${icon('endavant')}</button></div>
    ${body}${sel === today ? '' : '<div class="stack"><button data-sel="today">Tornar a avui</button></div>'}`;
}
function move(n) {
  const d = toDate(sel);
  if (calMode === 'mes') {
    const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    sel = iso(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last), 12));
  } else sel = iso(plusDays(d, n * (calMode === 'dia' ? 1 : 7)));
  render();
}

/* ---------- Dictat ---------- */
// Reconeixement de veu del mateix iPhone: gratuït. Si no hi és, queda el micròfon del teclat.
let rec = null;
function paintMic() {
  const b = $('#say [data-act=mic]');
  if (!b) return;
  b.classList.toggle('rec', !!rec);
  b.setAttribute('aria-label', rec ? 'Aturar el dictat' : 'Dictar');
  $('#say input').placeholder = rec ? 'T’escolto…' : 'Escriu o dicta…';
}
function noMic(msg) { toast(msg); $('#say input')?.focus(); }
function dictate() {
  if (rec) return rec.finish();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return noMic('Aquest mòbil no permet dictar aquí. Fes servir el micròfon del teclat.');
  const r = new SR();
  let text = '', failed = '', timer, over = false;
  r.lang = 'ca-ES'; r.interimResults = true; r.continuous = false;
  // A l'iPhone el final no sempre arriba sol: es tanca després d'un silenci.
  const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => r.finish(), ms); };
  const end = () => {
    if (over) return;
    over = true; clearTimeout(timer); rec = null; paintMic();
    if (failed) return noMic(failed);
    if (!text.trim()) return toast('No t’he sentit. Torna-ho a provar.');
    if (dlg.open || !user) return;
    $('#say').requestSubmit();
  };
  r.finish = () => { try { r.stop(); } catch {} clearTimeout(timer); timer = setTimeout(() => { try { r.abort(); } catch {} end(); }, 1200); };
  r.onresult = (e) => {
    if (over) return;
    text = [...e.results].map((x) => x[0].transcript).join(' ').replace(/\s+/g, ' ');
    const input = $('#say input'); if (input) input.value = text;
    wait(1800);
  };
  r.onerror = (e) => {
    if (e.error === 'not-allowed') failed = 'Permet el micròfon i el reconeixement de veu, o fes servir el micròfon del teclat.';
    else if (e.error === 'network') failed = 'El dictat necessita connexió.';
    else if (!['no-speech', 'aborted'].includes(e.error)) failed = 'El dictat no està disponible aquí. Fes servir el micròfon del teclat.';
  };
  r.onend = end;
  $('#say input').value = '';
  rec = r;
  try { r.start(); wait(8000); } catch { failed = 'No s’ha pogut obrir el micròfon. Fes servir el del teclat.'; end(); }
  paintMic();
}

function render() {
  if (!user) return;
  const draft = $('#say input')?.value ?? '';
  const of = (k) => items.filter((i) => i.kind === k);
  let body;
  if (tab === 'cal') body = calendar();
  else if (tab === 'avui') {
    const dated = items.filter((i) => i.kind !== 'rutina' && i.due);
    const soon = dated.filter((i) => daysLeft(i.due) > 0 && daysLeft(i.due) <= 7);
    body = section('Endarrerit', dated.filter((i) => daysLeft(i.due) < 0))
      + section('Avui', dated.filter((i) => daysLeft(i.due) === 0))
      + section('Rutines d’avui', of('rutina').filter((i) => i.days.includes(new Date().getDay())))
      + section('Propers 7 dies', soon)
      + section('Més endavant', of('avis').filter((i) => daysLeft(i.due) > 7))
      || empty('Tot al dia', 'Escriu què has de recordar, o toca un exemple:', ['torna la jaqueta divendres', 'trucar al dentista demà a les 5 de la tarda']);
  } else if (tab === 'deute') {
    const l = of('deute');
    body = l.length ? `<p class="total">${euro(l.reduce((s, i) => s + Number(i.amount || 0), 0))}</p>${listOf(l)}<p class="muted small">L’avís només t’arriba a tu.</p>`
      : empty('Ningú et deu res', 'Apunta-ho aquí. L’avís només t’arriba a tu.', ['la Marta em deu 25 euros del sopar', 'he deixat un llibre a la Laia']);
  } else {
    const l = of(tab);
    body = l.length ? `<h2>${tab === 'caduca' ? 'Per ordre de data' : 'Toca el cercle quan la facis'}</h2>${listOf(l)}`
      : tab === 'caduca' ? empty('Res per caducar', 'Proves gratuïtes, devolucions, garanties o el DNI.', ['prova gratuïta de música de 14 dies', 'la garantia de la rentadora caduca d’aquí a 3 anys'])
      : empty('Encara no tens rutines', 'Digues què i cada quan.', ['caminar cada dia a les 7 de la tarda', 'regar les plantes cada dilluns i dijous']);
  }
  const note = standalone && 'Notification' in window && Notification.permission === 'default'
    ? '<div class="card"><p>Activa els avisos perquè t’arribin amb l’app tancada.</p><button class="main" data-act="push">Activar avisos</button></div>' : '';
  app.innerHTML = `<div class="top"><div><p class="muted date">${longDate(iso(new Date()))}</p><h1>${TABS[tab]}</h1></div><button class="icon" data-act="settings" aria-label="Ajustos">${icon('ajustos')}</button></div>
    <form id="say"><input name="q" aria-label="Escriu o dicta una frase" placeholder="Escriu o dicta…" autocomplete="off" enterkeyhint="go" maxlength="300"><button type="button" class="mic" data-act="mic" aria-label="Dictar">${icon('micro')}</button><button class="main" aria-label="Afegir">${icon('envia')}</button></form>${note}${body}`;
  $('#say input').value = draft;
  paintMic();
  nav.hidden = false;
  nav.innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(k)}${v}</button>`).join('');
}

const LOGO = '<img class="logo" src="icon-192.png" alt="">';
let skip = false, pending = null;
function install() {
  nav.hidden = true;
  app.innerHTML = `<div class="intro">${LOGO}<h1>Instal·la Avisos</h1><p class="muted">Tres tocs i ja la tens com qualsevol altra app.</p>
    <ol class="steps"><li>${icon('compartir')}<span>Toca <b>Compartir</b>. Si no el veus, toca primer els tres punts.</span></li>
    <li>${icon('afegir')}<span>Tria <b>Afegir a la pantalla d’inici</b> i confirma.</span></li>
    <li>${LOGO.replace('logo', 'mini')}<span>Tanca Safari i obre <b>Avisos</b> des de la icona nova.</span></li></ol>
    <div class="stack"><button class="plain" data-act="skip">Continuar sense instal·lar (sense avisos)</button></div></div>`;
}
const registered = () => localStorage.getItem('registrat');
function login(up = !registered()) {
  nav.hidden = true;
  app.innerHTML = `<div class="intro">${LOGO}<h1>${up ? 'Crea el teu compte' : 'Hola de nou'}</h1><p class="muted">${up ? 'Només cal fer-ho un cop. Després l’app s’obre directament.' : 'Entra amb el teu correu i contrasenya.'}</p>
    <form id="login" data-up="${up ? 1 : ''}"><label>Correu<input name="email" type="email" autocomplete="username" autocapitalize="off" required></label>
    <label>Contrasenya${up ? ' (mínim 10 caràcters)' : ''}<input name="pass" type="password" autocomplete="${up ? 'new' : 'current'}-password" minlength="10" required></label>
    <div class="stack"><button class="main">${up ? 'Crear compte' : 'Entrar'}</button><button type="button" class="plain" data-act="${up ? 'goin' : 'goup'}">${up ? 'Ja tinc compte' : 'Crear compte'}</button></div></form></div>`;
}
function checkMail() {
  app.innerHTML = `<div class="intro">${LOGO}<h1>Mira el correu</h1><p class="muted">Obre l’enllaç que t’hem enviat i torna aquí. La pàgina que s’obre pot dir que no carrega: és normal, el compte queda confirmat igualment.</p>
    <div class="stack"><button class="main" data-act="confirmed">Ja l’he obert, entrar</button></div></div>`;
}
async function signIn(cred) {
  const { error } = await db.auth.signInWithPassword(cred);
  if (error) return toast(/confirm/i.test(error.message) ? 'Encara no està confirmat. Obre l’enllaç del correu.' : 'Correu o contrasenya incorrectes.');
  localStorage.setItem('registrat', 1); pending = null;
}
const welcome = () => (ios && !standalone && !skip ? install() : login());

/* ---------- Formulari ---------- */
const chips = (name, opts, sel) => `<div class="chips">${opts.map(([v, l]) => `<label><input type="checkbox" name="${name}" value="${v}" ${sel.includes(v) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
function edit(i, phrase) {
  const isNew = !i.id;
  dlg.innerHTML = `<form id="edit"><h1>${isNew ? 'Ho he entès bé?' : 'Editar'}</h1>
    ${phrase ? `<p class="muted">«${esc(phrase)}»</p>` : ''}
    ${phrase && !i.due && i.kind !== 'rutina' ? '<div class="note">No he trobat la data. Posa-la aquí sota.</div>' : ''}
    <label>Tipus<select name="kind">${Object.entries(KINDS).map(([k, v]) => `<option value="${k}" ${k === i.kind ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <div class="two" data-for="deute"><label>Qui<input name="person" value="${esc(i.person)}" maxlength="80"></label><label>Euros<input name="amount" inputmode="decimal" value="${i.amount ? String(i.amount).replace('.', ',') : ''}"></label></div>
    <label>Què<input name="title" value="${esc(i.title)}" required maxlength="300"></label>
    <div class="field" data-for="rutina">Dies${chips('days', [1, 2, 3, 4, 5, 6, 0].map((d) => [d, DS[d]]), i.days)}</div>
    <div class="two"><label data-for="avis caduca deute">Data<input name="due" type="date" value="${i.due ?? ''}"></label><label>Hora de l’avís<input name="time" type="time" step="300" value="${i.time.slice(0, 5)}" required></label></div>
    <div class="field" data-for="avis caduca deute">Avisa’m${chips('notify', [[0, 'el mateix dia'], [1, '1 dia abans'], [7, '7 dies abans'], [30, '30 dies abans']], i.notify_days)}</div>
    <div data-for="caduca"><label>Foto del tiquet<input name="photo" type="file" accept="image/*"></label><div id="pic"></div><p class="muted small">Del DNI, desa’n només la data.</p></div>
    <div class="row"><button type="button" data-act="close">Cancel·lar</button><button class="main">Desar</button></div>
    ${isNew ? '' : '<div class="stack"><button type="button" class="bad plain" data-act="delete">Esborrar</button></div>'}</form>`;
  const f = $('#edit');
  const show = () => f.querySelectorAll('[data-for]').forEach((el) => { el.hidden = !el.dataset.for.split(' ').includes(f.kind.value); });
  f.kind.onchange = show; show();
  f.item = i;
  if (!dlg.open) dlg.showModal();
  if (i.photo) db.storage.from('tiquets').createSignedUrl(i.photo, 600).then(({ data }) => {
    if (data && f.isConnected) $('#pic').innerHTML = `<img class="photo" src="${esc(data.signedUrl)}" alt="Foto del tiquet">`;
  });
}

async function shrink(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { throw new Error('no puc llegir la foto'); }
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(img.src);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.75));
  if (!blob) throw new Error('no puc llegir la foto');
  return blob;
}

async function save(f) {
  const old = f.item, kind = f.kind.value;
  const checked = (n) => [...f.querySelectorAll(`[name=${n}]:checked`)].map((x) => +x.value);
  const it = { id: old.id ?? crypto.randomUUID(), kind, title: f.title.value.trim(), time: f.time.value, person: null, amount: null, due: null, notify_days: [], days: [], photo: old.photo ?? null };
  if (!it.title) return toast('Escriu què és.');
  if (kind === 'rutina') {
    it.days = checked('days');
    if (!it.days.length) return toast('Tria almenys un dia.');
  } else {
    it.due = f.due.value || null; it.notify_days = checked('notify');
    if (!it.due && kind !== 'deute') return toast('Posa la data.');
  }
  if (kind === 'deute') {
    it.person = f.person.value.trim() || null;
    const a = f.amount.value.trim().replace(',', '.');
    if (a && !(Number(a) >= 0)) return toast('L’import no és vàlid.');
    it.amount = a ? Number(a) : null;
  }
  const file = kind === 'caduca' && f.photo.files[0];
  if (file) {
    toast('Pujant la foto…');
    it.photo = `${user.id}/${it.id}-${Date.now()}.jpg`;
    ok(await db.storage.from('tiquets').upload(it.photo, await shrink(file), { contentType: 'image/jpeg' }));
  }
  ok(await db.from('items').upsert(it));
  if (file && old.photo) await db.storage.from('tiquets').remove([old.photo]);
  dlg.close();
  if (tab === 'cal') sel = it.due ?? sel; else tab = { avis: 'avui' }[kind] ?? kind;
  await load();
  toast('Desat.');
}

async function toggle(i, day) {
  if (i.kind === 'rutina') {
    const key = { item_id: i.id, day };
    ok(doneDays(i.id).includes(key.day) ? await db.from('routine_log').delete().match(key) : await db.from('routine_log').insert(key));
  } else {
    if (!confirm(i.kind === 'deute' ? `${i.person || 'Algú'} ja t’ho ha tornat?` : `Fet: «${i.title}»?`)) return;
    ok(await db.from('items').update({ done: true }).eq('id', i.id));
  }
  await load();
}

/* ---------- Avisos ---------- */
const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const res = await fetch(FN);
    if (!res.ok) throw new Error('el servidor d’avisos no respon');
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64((await res.json()).key) });
  }
  const { endpoint, keys } = sub.toJSON();
  ok(await db.from('push_subs').upsert({ endpoint, keys }));
}
async function activate() {
  if (!('Notification' in window) || !('PushManager' in window)) return toast('Obre l’app des de la pantalla d’inici per activar-los.');
  if (await Notification.requestPermission() !== 'granted') return toast('Permet les notificacions als Ajustos de l’iPhone.');
  await subscribe();
  render();
  await test();
}
async function test() {
  const { data: { session } } = await db.auth.getSession();
  const res = await fetch(FN, { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token } });
  const { sent } = await res.json();
  toast(sent ? 'Avisos activats. T’acabo d’enviar una prova.' : 'No s’ha pogut enviar. Activa primer els avisos.');
}
function settings() {
  dlg.innerHTML = `<h1>Ajustos</h1><form id="set"><label>Hora del resum del matí<input name="morning" type="time" step="300" value="${morning}" required></label>
    <div class="stack"><button class="main">Desar l’hora</button><button type="button" data-act="push">Activar avisos</button><button type="button" data-act="test">Enviar un avís de prova</button>
    <button type="button" data-act="export">Exportar les dades</button><button type="button" class="bad" data-act="logout">Tancar sessió</button><button type="button" class="plain" data-act="close">Tancar</button></div></form>`;
  dlg.showModal();
}
async function exportData() {
  const all = ok(await db.from('items').select('*'));
  const file = new File([JSON.stringify({ items: all, rutines_fetes: log }, null, 2)], `avisos-${iso(new Date())}.json`, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- Esdeveniments ---------- */
const actions = {
  settings, mic: dictate, skip: () => { skip = true; login(); }, goin: () => login(false), goup: () => login(true),
  confirmed: () => (pending ? run(() => signIn(pending)) : login(false)),
  push: () => run(activate), test: () => run(test), export: () => run(exportData), close: () => dlg.close(),
  delete: () => run(async () => {
    const i = $('#edit').item;
    if (!confirm(`Esborrar «${i.title}»? No es pot desfer.`)) return;
    ok(await db.from('items').delete().eq('id', i.id));
    if (i.photo) await db.storage.from('tiquets').remove([i.photo]);
    dlg.close(); await load();
  }),
  logout: () => run(async () => {
    const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription();
    if (sub) { ok(await db.from('push_subs').delete().eq('endpoint', sub.endpoint)); await sub.unsubscribe(); }
    dlg.close(); await db.auth.signOut();
  }),
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { tab: t, edit: ed, done, act, try: tr, sel: s, mode, move: mv, day } = b.dataset;
  if (tr) edit(parse(tr), tr);
  else if (s) {
    sel = s === 'today' ? iso(new Date()) : s; render();
    if (calMode === 'setmana') document.getElementById('d' + sel)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else if (mode) { calMode = mode; render(); }
  else if (mv) move(+mv);
  else if (t) { tab = t; render(); scrollTo(0, 0); }
  else if (ed) edit(items.find((i) => i.id === ed));
  else if (done) run(() => toggle(items.find((i) => i.id === done), day));
  else if (act) actions[act]();
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'say') {
    const q = f.q.value.trim();
    if (!q) return;
    f.q.value = ''; f.q.blur();
    const it = parse(q);
    if (tab === 'cal' && !it.due && it.kind !== 'rutina') it.due = sel; // sense data: el dia triat al calendari
    edit(it, q);
  } else if (f.id === 'edit') run(() => save(f));
  else if (f.id === 'set') run(async () => { ok(await db.from('settings').upsert({ user_id: user.id, morning: f.morning.value })); morning = f.morning.value; toast('Hora desada.'); });
  else if (f.id === 'login') run(async () => {
    const cred = { email: f.email.value.trim(), password: f.pass.value };
    if (!f.dataset.up) return signIn(cred);
    const { data, error } = await db.auth.signUp(cred);
    if (error) return toast(/database/i.test(error.message) ? 'Aquesta app ja té propietari.' : /rate/i.test(error.message) ? 'Massa intents. Torna-ho a provar d’aquí a una hora.' : error.message);
    localStorage.setItem('registrat', 1);
    if (!data.session) { pending = cred; checkMail(); }
  });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && user && !dlg.open) run(load); });

navigator.serviceWorker?.register('sw.js');
db.auth.onAuthStateChange((_e, session) => {
  const was = user?.id;
  user = session?.user;
  if (!user) return pending || welcome();
  if (was === user.id) return;
  // Fora del callback: supabase-js es bloqueja si s'hi fan consultes a dins.
  setTimeout(() => run(async () => {
    await load();
    if ('PushManager' in window && Notification.permission === 'granted') await subscribe();
  }), 0);
});
