// Entén frases en català amb regles: sense IA, sense xarxa i sense cost.
const DIES = ['diumenge', 'dilluns', 'dimarts', 'dimecres', 'dijous', 'divendres', 'dissabte'];
const MESOS = ['gener', 'febrer', 'marc', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
const NUMS = { un: 1, una: 1, dos: 2, dues: 2, tres: 3, quatre: 4, cinc: 5, sis: 6, set: 7, vuit: 8, nou: 9, deu: 10, onze: 11, dotze: 12, quinze: 15, vint: 20, trenta: 30 };
const N = `(\\d{1,3}|${Object.keys(NUMS).join('|')})`;
const DIA = `(?:${DIES.join('|')})s?`;
const PRE = "(?:\\b(?:abans |fins )?(?:per )?(?:a |al |del |de |d'|el |aquest )*)?";
const PART = "(?: (del mati|de la matinada|del migdia|de la tarda|del vespre|de la nit))?";

// Treu accents mantenint la llargada, per poder retallar el text original.
const norm = (s) => [...s].map((c) => c.normalize('NFD')[0]).join('').toLowerCase();
const num = (s) => NUMS[s] ?? +s;
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const plusDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
export const daysLeft = (due, now = new Date()) => Math.round((toDate(due) - toDate(iso(now))) / 864e5);
function plusMonths(d, n) {
  const r = new Date(d.getFullYear(), d.getMonth() + n, 1, 12);
  const last = new Date(r.getFullYear(), r.getMonth() + 1, 0).getDate();
  r.setDate(Math.min(d.getDate(), last));
  return r;
}
// Rebutja dates que no existeixen, com el 31 de febrer.
function real(y, m, d) { const r = new Date(y, m, d, 12); return r.getMonth() === m && r.getDate() === d ? r : null; }

export function parse(text, now = new Date()) {
  const orig = text.trim().replace(/[’‘`´]/g, "'").normalize('NFC');
  const whole = norm(orig);
  let t = whole;
  const keep = [...orig];
  const cut = (a, b) => { for (let i = a; i < b; i++) keep[i] = ' '; t = t.slice(0, a) + ' '.repeat(b - a) + t.slice(b); };
  const take = (re) => { const m = re.exec(t); if (m) cut(m.index, m.index + m[0].length); return m; };
  const today = toDate(iso(now));
  const r = { kind: 'avis', title: '', person: '', amount: null, due: null, time: '09:00', notify_days: [0], days: [] };

  take(/^(?:recorda'?m|recordar|recorda|avisa'?m)(?: que | de | d'| )/);

  // Deutes
  let m = /(?:\b(?:la|el|en|l')\s*)?\b([a-z]+(?: [a-z]+)?) (?:em|me) deu(?:en)?\b/d.exec(t)
    || /\bem deu(?:en)? (?:la |el |en |l')([a-z]+)\b/d.exec(t);
  if (m) {
    r.kind = 'deute';
  } else if ((m = /\b(?:he deixat|he prestat|vaig deixar) .+?( (?:a la |a en |al |a l'|a )([a-z]+))\b/d.exec(t))) {
    r.kind = 'deute';
  }
  if (r.kind === 'deute') {
    const last = m.indices.length - 1;
    r.person = keep.slice(...m.indices[last]).join('');
    if (last === 1) cut(m.index, m.index + m[0].length);
    else { cut(...m.indices[1]); take(/\b(?:he deixat|he prestat|vaig deixar)\b/); }
    const a = take(/(\d+(?:[.,]\d{1,2})?)\s*(?:€|euros?\b|eur\b)/);
    if (a) r.amount = +a[1].replace(',', '.');
  }

  // Rutines
  if (r.kind === 'avis') {
    if ((m = take(/\b(?:cada dia feiner|els dies feiners|entre setmana)\b/))) r.days = [1, 2, 3, 4, 5];
    else if ((m = take(/\b(?:cada dia|tots els dies|cada (?:mati|tarda|vespre|nit))\b/))) {
      r.days = [0, 1, 2, 3, 4, 5, 6];
      r.time = { mati: '09:00', tarda: '17:00', vespre: '20:00', nit: '21:00' }[m[0].split(' ')[1]] ?? r.time;
    } else if ((m = take(/\b(?:cada cap de setmana|els caps de setmana)\b/))) r.days = [0, 6];
    else if ((m = take(new RegExp(`\\b(?:cada|(?:tots )?els) ${DIA}(?:(?:, | i |, i )(?:cada |els )?${DIA})*\\b`))))
      r.days = DIES.map((d, i) => (m[0].includes(d) ? i : -1)).filter((i) => i >= 0);
    else if (take(/\bcada setmana\b/)) r.days = [today.getDay()];
    if (r.days.length) r.kind = 'rutina';
  }

  // Hora
  const setTime = (h, min, part = '') => {
    if (/tarda|vespre|nit|migdia/.test(part) ? h < 12 && !(part.includes('migdia') && h > 10) : !part && h >= 1 && h <= 7) h += 12;
    if (h < 24 && min < 60) { r.time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; return true; }
    return false;
  };
  let hasTime = false;
  if ((m = take(new RegExp(`\\ba (un|dos|tres) quarts? (?:de |d')${N}\\b${PART}`)))) {
    const h = num(m[2]) - 1;
    hasTime = setTime(h || 12, num(m[1]) * 15, m[3]);
  } else if ((m = take(new RegExp(`\\b(?:a|cap a) (?:les |la )${N}(?:\\s?[:.h]\\s?(\\d{2})\\b)?(?:\\s?h\\b)?( i mitja| i quart)?${PART}(?![a-z0-9])`)))) {
    hasTime = setTime(num(m[1]), m[2] ? +m[2] : m[3] === ' i mitja' ? 30 : m[3] ? 15 : 0, m[4]);
  } else if ((m = take(/\b(?:al|a la|aquest|aquesta|pel|per la) (mati|migdia|tarda|vespre|nit)\b/))) {
    r.time = { mati: '09:00', migdia: '13:00', tarda: '17:00', vespre: '20:00', nit: '21:00' }[m[1]];
    hasTime = true;
  }

  // Data
  const long = /\b(garantia|dni|passaport|itv|carnet)\b/.test(whole);
  const trial = /\b(prova|garantia)\b/.test(whole);
  if (r.kind !== 'rutina') {
    let d = null;
    const unit = '(dies|dia|setmanes|setmana|mesos|mes|anys|any)';
    if ((m = take(new RegExp(`\\b(?:d'aqui (?:a )?|dins (?:de |d')?|en )${N} ${unit}\\b`)))
      || (trial && (m = take(new RegExp(`(?:\\b(?:de |d'))?\\b${N} ${unit}\\b`))))) {
      const n = num(m[1]);
      d = m[2].startsWith('di') ? plusDays(today, n) : m[2].startsWith('s') ? plusDays(today, n * 7)
        : plusMonths(today, m[2].startsWith('m') ? n : n * 12);
    } else if ((m = take(new RegExp(`${PRE}(?:dia )?\\b(\\d{1,2}|primer|u) (?:de |d')(${MESOS.join('|')})(?: (?:de |del )?(\\d{4}))?\\b`)))) {
      const day = +m[1] || 1, mo = MESOS.indexOf(m[2]);
      d = real(m[3] ? +m[3] : today.getFullYear(), mo, day);
      if (d && !m[3] && d < today) d = real(today.getFullYear() + 1, mo, day);
    } else if ((m = take(new RegExp(`${PRE}(?:dia )?\\b(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{4}|\\d{2}))?\\b`)))) {
      const y = m[3] ? +m[3] + (m[3].length === 2 ? 2000 : 0) : today.getFullYear();
      d = real(y, +m[2] - 1, +m[1]);
      if (d && !m[3] && d < today) d = real(y + 1, +m[2] - 1, +m[1]);
    } else if ((m = take(new RegExp(`${PRE}dia (\\d{1,2})\\b`)))) {
      for (let i = 0; i < 12 && (!d || d < today); i++) d = real(today.getFullYear() + Math.floor((today.getMonth() + i) / 12), (today.getMonth() + i) % 12, +m[1]);
    } else if (take(new RegExp(`${PRE}\\bdema passat\\b`))) d = plusDays(today, 2);
    else if (take(new RegExp(`${PRE}\\bdema\\b`))) d = plusDays(today, 1);
    else if (take(new RegExp(`${PRE}\\bavui\\b`))) d = today;
    else if ((m = take(new RegExp(`${PRE}\\b(${DIES.join('|')})(?: que ve| vinent)?\\b`))))
      d = plusDays(today, (DIES.indexOf(m[1]) - today.getDay() + 7) % 7 || 7);
    else if (take(/\b(?:la )?setmana (?:que ve|vinent)\b/)) d = plusDays(today, 7);
    else if (take(/\b(?:el )?mes (?:que ve|vinent)\b/)) d = plusMonths(today, 1);
    else if (take(/\b(?:a )?finals? de mes\b/)) d = new Date(today.getFullYear(), today.getMonth() + 1, 0, 12);
    else if (hasTime) d = r.time > `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}` ? today : plusDays(today, 1);
    else if (r.kind === 'deute') d = plusDays(today, 7);
    r.due = d && iso(d);
  }

  if (r.kind === 'avis' && (long || /\bcaduc|\bvenc\b|\bprova gratuita|\bperiode de prova|\bdevolu|\b(?:re)?torna(?:r)? (?!a )|\bsubscripcio/.test(whole))) {
    r.kind = 'caduca';
    r.notify_days = long ? [30, 7, 0] : [1, 0];
  }

  let title = keep.join('').replace(/\s+/g, ' ').trim();
  const tail = /(?:^|[\s,.;:]+)(?:el|la|a|al|de|del|d'|per|que|i|en|abans|fins|caduca|venc|s'acaba|acaba|em)$|[\s,.;:]+$/;
  for (let k; (k = tail.exec(norm(title)));) title = title.slice(0, k.index);
  title = title.replace(/^[\s,.;:]+/, '');
  if (r.kind === 'deute') title = title.replace(/^(?:del|de la|de l'|de|d'|pel|per la|per)\s*/i, '') || (r.amount ? 'Diners' : 'Deute');
  r.title = title.charAt(0).toUpperCase() + title.slice(1);
  return r;
}

// Dies programats seguits complerts. El d'avui, si encara no és fet, no trenca la ratxa.
export function streak(days, done, now = new Date()) {
  if (!days.length) return 0;
  const set = new Set(done);
  let n = 0;
  for (let i = 0, d = toDate(iso(now)); i < 1500; i++, d = plusDays(d, -1)) {
    if (!days.includes(d.getDay())) continue;
    if (set.has(iso(d))) n++;
    else if (i > 0) break;
  }
  return n;
}
