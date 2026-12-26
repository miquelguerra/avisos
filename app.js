import { parse, streak, iso, toDate, daysLeft } from './parser.js';

// Clau pública: només permet el que autoritzen les regles de la base de dades.
const URL_ = 'https://qupmamzedfpcriisqugr.supabase.co';
const KEY = 'sb_publishable_UEgdEFnHkPSgYvZD4-NCjg_AQs7DTXV';
const FN = URL_ + '/functions/v1/avisos';
const db = supabase.createClient(URL_, KEY);

const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const app = $('#app'), nav = $('#nav'), dlg = $('#dlg');
const TABS = { avui: 'Avui', caduca: 'Caduca', deute: 'Em deuen', rutina: 'Rutines' };
const KINDS = { avis: 'Recordatori', caduca: 'Caduca', deute: 'Em deuen', rutina: 'Rutina' };
const DS = ['dg', 'dl', 'dt', 'dc', 'dj', 'dv', 'ds'];
const euro = (n) => Number(n).toLocaleString('ca-ES', { style: 'currency', currency: 'EUR' });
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
function row(i) {
  let sub, tag = '', on = false;
  if (i.kind === 'rutina') {
    const d = doneDays(i.id), n = streak(i.days, d);
    on = d.includes(iso(new Date()));
    sub = (i.days.length === 7 ? 'cada dia' : [1, 2, 3, 4, 5, 6, 0].filter((x) => i.days.includes(x)).map((x) => DS[x]).join(', ')) + ', ' + i.time.slice(0, 5);
    tag = `<span class="tag" aria-label="ratxa de ${n}">🔥 ${n}</span>`;
  } else if (i.kind === 'deute') {
    const n = -daysLeft(iso(new Date(i.created_at)));
    sub = `${i.title}, ${n ? `fa ${n} ${n === 1 ? 'dia' : 'dies'}` : 'des d’avui'}`;
    tag = i.amount ? `<span class="tag">${euro(i.amount)}</span>` : '';
  } else {
    sub = longDate(i.due) + (i.kind === 'avis' ? ', ' + i.time.slice(0, 5) : '') + (i.photo ? ' 📎' : '');
    tag = `<span class="tag ${daysLeft(i.due) <= 1 ? 'warn' : ''}">${when(i)}</span>`;
  }
  const name = i.kind === 'deute' ? i.person || 'Algú' : i.title;
  return `<div class="item"><button class="open" data-edit="${i.id}">${esc(name)}<small>${esc(sub)}</small></button>${tag}
    <button class="check ${on ? 'on' : ''}" data-done="${i.id}" aria-label="${on ? 'Desmarcar' : 'Marcar com a fet'}: ${esc(name)}">${on ? '✓' : ''}</button></div>`;
}
const section = (title, list) => (list.length ? `<h2>${title}</h2>${list.map(row).join('')}` : '');

function render() {
  if (!user) return;
  const draft = $('#say input')?.value ?? '';
  const of = (k) => items.filter((i) => i.kind === k);
  let body;
  if (tab === 'avui') {
    const dated = items.filter((i) => i.kind !== 'rutina' && i.due);
    const soon = dated.filter((i) => daysLeft(i.due) > 0 && daysLeft(i.due) <= 7);
    body = section('Endarrerit', dated.filter((i) => daysLeft(i.due) < 0))
      + section('Avui', dated.filter((i) => daysLeft(i.due) === 0))
      + section('Rutines d’avui', of('rutina').filter((i) => i.days.includes(new Date().getDay())))
      + section('Propers 7 dies', soon)
      + section('Més endavant', of('avis').filter((i) => daysLeft(i.due) > 7))
      || '<p class="empty">No tens res pendent. Prova amb «torna la jaqueta divendres».</p>';
  } else if (tab === 'deute') {
    const l = of('deute');
    body = l.length ? `<p class="total">${euro(l.reduce((s, i) => s + Number(i.amount || 0), 0))}</p>${l.map(row).join('')}<p class="muted small">L’avís només t’arriba a tu.</p>`
      : '<p class="empty">Ningú et deu res. Prova amb «la Marta em deu 25 euros del sopar».</p>';
  } else {
    body = of(tab).map(row).join('') || `<p class="empty">${tab === 'caduca' ? 'Res per caducar. Prova amb «la garantia de la rentadora caduca d’aquí a 3 anys».' : 'Encara no tens rutines. Prova amb «caminar cada dia a les 7 de la tarda».'}</p>`;
  }
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const note = !standalone ? '<div class="note">Per rebre avisos a l’iPhone: Compartir, «Afegir a la pantalla d’inici» i obre l’app des d’allà.</div>'
    : 'Notification' in window && Notification.permission === 'default' ? '<div class="note">Encara no tens els avisos activats.<br><button class="main" data-act="push" style="margin-top:8px">Activar avisos</button></div>' : '';
  app.innerHTML = `<div class="top"><h1>${TABS[tab]}</h1><button data-act="settings">Ajustos</button></div>
    <form id="say"><input name="q" aria-label="Escriu o dicta una frase" placeholder="Escriu o dicta una frase…" autocomplete="off" enterkeyhint="go" maxlength="300"><button class="main">Afegir</button></form>${note}${body}`;
  $('#say input').value = draft;
  nav.hidden = false;
  nav.innerHTML = Object.entries(TABS).map(([k, v]) => `<button data-tab="${k}" ${k === tab ? 'aria-current="page"' : ''}>${v}</button>`).join('');
}

function login(msg = '') {
  nav.hidden = true;
  app.innerHTML = `<h1>Avisos</h1><p class="muted">Entra amb el teu compte. El primer cop, crea’l.</p>
    <form id="login"><label>Correu<input name="email" type="email" autocomplete="username" required></label>
    <label>Contrasenya (mínim 10 caràcters)<input name="pass" type="password" autocomplete="current-password" minlength="10" required></label>
    <div class="row"><button class="main" value="in">Entrar</button><button value="up">Crear compte</button></div></form>${msg ? `<div class="note">${msg}</div>` : ''}`;
}

/* ---------- Formulari ---------- */
const chips = (name, opts, sel) => `<div class="chips">${opts.map(([v, l]) => `<label><input type="checkbox" name="${name}" value="${v}" ${sel.includes(v) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
function edit(i, phrase) {
  const isNew = !i.id;
  dlg.innerHTML = `<form id="edit"><h1 style="font-size:22px">${isNew ? 'Ho he entès bé?' : 'Editar'}</h1>
    ${phrase ? `<p class="muted" style="margin:4px 0 0">«${esc(phrase)}»</p>` : ''}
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
  tab = { avis: 'avui' }[kind] ?? kind;
  await load();
  toast('Desat.');
}

async function toggle(i) {
  if (i.kind === 'rutina') {
    const key = { item_id: i.id, day: iso(new Date()) };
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
  toast('Avisos activats.');
}
async function test() {
  const { data: { session } } = await db.auth.getSession();
  const res = await fetch(FN, { method: 'POST', headers: { Authorization: 'Bearer ' + session.access_token } });
  const { sent } = await res.json();
  toast(sent ? 'Enviat. T’hauria d’arribar ara.' : 'No s’ha pogut enviar. Activa primer els avisos.');
}
function settings() {
  dlg.innerHTML = `<h1 style="font-size:22px">Ajustos</h1><form id="set"><label>Hora del resum del matí<input name="morning" type="time" step="300" value="${morning}" required></label>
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
  settings, push: () => run(activate), test: () => run(test), export: () => run(exportData), close: () => dlg.close(),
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
  const { tab: t, edit: ed, done, act } = b.dataset;
  if (t) { tab = t; render(); scrollTo(0, 0); }
  else if (ed) edit(items.find((i) => i.id === ed));
  else if (done) run(() => toggle(items.find((i) => i.id === done)));
  else if (act) actions[act]();
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === 'say') {
    const q = f.q.value.trim();
    if (!q) return;
    f.q.value = ''; f.q.blur(); edit(parse(q), q);
  } else if (f.id === 'edit') run(() => save(f));
  else if (f.id === 'set') run(async () => { ok(await db.from('settings').upsert({ user_id: user.id, morning: f.morning.value })); morning = f.morning.value; toast('Hora desada.'); });
  else if (f.id === 'login') run(async () => {
    const cred = { email: f.email.value.trim(), password: f.pass.value };
    if (e.submitter?.value === 'up') {
      const { data, error } = await db.auth.signUp(cred);
      if (error) return toast(/database/i.test(error.message) ? 'Aquesta app ja té propietari.' : error.message);
      if (!data.session) login('T’hem enviat un correu. Obre l’enllaç per confirmar el compte (la pàgina que surt pot donar error, és normal), torna aquí i toca Entrar.');
    } else {
      const { error } = await db.auth.signInWithPassword(cred);
      if (error) toast(/confirm/i.test(error.message) ? 'Primer confirma el compte des del correu.' : 'Correu o contrasenya incorrectes.');
    }
  });
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && user && !dlg.open) run(load); });

navigator.serviceWorker?.register('sw.js');
db.auth.onAuthStateChange((_e, session) => {
  const was = user?.id;
  user = session?.user;
  if (!user) return login();
  if (was === user.id) return;
  // Fora del callback: supabase-js es bloqueja si s'hi fan consultes a dins.
  setTimeout(() => run(async () => {
    await load();
    if ('PushManager' in window && Notification.permission === 'granted') await subscribe();
  }), 0);
});
