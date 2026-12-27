// נסי בקצרה, v3. הנתונים משותפים לכל המשפחה דרך store.js.
import { openStore, familyId, joinFamily, leaveFamily, newFamily } from './store.js';
const HOUR = 36e5, FED_RECENTLY = 3 * HOUR;
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const hm = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const at = (day, time) => new Date(`${day}T${time}`).getTime();
const shift = (day, n) => { const d = new Date(`${day}T12:00`); d.setDate(d.getDate() + n); return dayKey(d); };
const weekday = day => new Date(`${day}T12:00`).getDay();
const daysBetween = (a, b) => Math.round((at(b, '12:00') - at(a, '12:00')) / 864e5);
const WEEK = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const REPEAT = { daily: 'כל יום', weekly: 'כל שבוע', monthly: 'כל חודש', interval: 'כל כמה ימים', once: 'פעם אחת' };
const KINDS = { food: 'אוכל', bath: 'מקלחת', brush: 'סירוק', teeth: 'צחצוח שיניים' };
const count = (n, one, two, many) => n === 1 ? one : n === 2 ? two : `${n} ${many}`;
const ago = t => {
  const m = Math.max(0, Math.round((Date.now() - t) / 6e4));
  if (m < 2) return 'עכשיו';
  if (m < 60) return `לפני ${m} דקות`;
  const h = Math.round(m / 60);
  return 'לפני ' + (h < 24 ? count(h, 'שעה', 'שעתיים', 'שעות') : count(Math.round(h / 24), 'יום', 'יומיים', 'ימים'));
};
const dayName = d => d === dayKey() ? 'היום' : d === shift(dayKey(), -1) ? 'אתמול' : `יום ${WEEK[weekday(d)]}, ${+d.slice(8)}.${+d.slice(5, 7)}`;

const ICON = Object.fromEntries(Object.entries({
  walk: '<circle cx="6" cy="11" r="2"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="6" r="2"/><circle cx="19" cy="11" r="2"/><path d="M12.5 11.5c-2.5 0-5 3-5 5.5 0 3 3 2.5 5 2.5s5 .5 5-2.5c0-2.5-2.5-5.5-5-5.5z"/>',
  food: '<path d="M3 12h18l-2 7H5z"/><path d="M7 12c0-3 2-4 3-3 1-3 5-2 5 0 2-1 3 1 3 3"/>',
  med: '<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-45 12 12)"/><path d="m9 9 6 6"/>',
  bath: '<path d="M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM6 12V6a2 2 0 0 1 4 0"/>',
  brush: '<path d="M3 8h18v4H3zM6 12v6M10 12v6M14 12v6M18 12v6"/>',
  teeth: '<path d="M12 6c-2-2-7-2-7 3 0 4 2 5 2 9 0 3 3 2 3-1 0-2 1-3 2-3s2 1 2 3c0 3 3 4 3 1 0-4 2-5 2-9 0-5-5-5-7-3z"/>',
  home: '<path d="m3 11 9-8 9 8M6 9v11h12V9"/>', log: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  set: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  phone: '<path d="M5 3h4l2 5-3 2c1 3 3 5 6 6l2-3 5 2v4c0 1-1 2-2 2C11 21 3 13 3 5c0-1 1-2 2-2z"/>',
  ok: '<path d="m5 12 5 5 9-10"/>'
}).map(([k, p]) => [k, `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`]));

// ---------- נתונים ----------
let store, S, tx = null;
const me = () => localStorage.getItem('dog-me') || '';
const dogId = () => S.settings.dogs?.[0]?.id || 'nessi', dogName = () => S.settings.dogs?.[0]?.name || S.settings.dogName;
const nm = m => S.settings.aliases?.[m] || m || ''; // השם להצגה
// גרסה פשוטה: כלב אחד. אם ב-v2 נרשם עוד כלב, הרישומים שלו נשמרים ולא מוצגים כאן
function load(state) {
  const first = state.settings.dogs?.[0]?.id || 'nessi', mine = x => !x.dogId || x.dogId === first;
  const other = new Set(state.meds.filter(m => !mine(m)).map(m => m.id));
  S = { ...state, walks: state.walks.filter(mine), feeds: state.feeds.filter(mine), meds: state.meds.filter(mine).map(m => ({ ...m, times: m.times || [], start: m.start || '2020-01-01' })), medlog: state.medlog.filter(l => !other.has(l.medId)) };
}
// כל שינוי עובר כאן, ולכן כל שינוי ניתן לביטול. הביטול מחזיר רק את מה ששינינו, ולא נוגע ברישומים של אחרים
function change(msg, fn) {
  tx = []; fn(); const ops = tx.reverse(); tx = null;
  if (msg) toast(msg, () => ops.forEach(o => o()));
}
const put = (col, x) => {
  const before = S[col].find(y => y.id === x.id);
  tx?.push(() => before ? store.put(col, before) : store.drop(col, x.id));
  store.put(col, ['walks', 'feeds', 'meds'].includes(col) ? { dogId: dogId(), ...x } : x);
};
const drop = (col, id) => { const before = S[col].find(x => x.id === id); if (!before) return; tx?.push(() => store.put(col, before)); store.drop(col, id); };
const patch = p => { const before = Object.fromEntries(Object.keys(p).map(k => [k, S.settings[k] ?? null])); tx?.push(() => store.patch(before)); store.patch(p); };

const rota = () => S.settings.rotas?.[dogId()] || S.settings.rota || {};
const turnOf = (day, slot) => (S.assign.find(a => a.id === `${day}_${slot}`) || {}).member || rota()[weekday(day)]?.[slot] || '';
const active = () => S.walks.find(w => !w.end);
const slotDone = (day, slot) => S.walks.some(w => w.day === day && w.slot === slot);
function nextSlot() {
  for (const day of [dayKey(), shift(dayKey(), 1)]) for (const s of S.settings.slots)
    if (!slotDone(day, s.id) && at(day, s.time) > Date.now() - 3 * HOUR) return { ...s, day, late: at(day, s.time) < Date.now() - HOUR / 2 };
}
function guessSlot(t) {
  const day = dayKey(t);
  return S.settings.slots.map(s => [Math.abs(at(day, s.time) - t), s.id]).filter(([d, id]) => d < 2.5 * HOUR && !slotDone(day, id)).sort((a, b) => a[0] - b[0])[0]?.[1] || '';
}
function medDue(m, day) {
  if (m.paused || day < m.start || (m.end && day > m.end)) return false;
  const n = daysBetween(m.start, day), d = new Date(`${day}T12:00`);
  return { weekly: n % 7 === 0, interval: n % (+m.every || 1) === 0, once: n === 0,
    monthly: d.getDate() === Math.min(+m.start.slice(8), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()) }[m.repeat] ?? true;
}
const medsOn = day => S.meds.filter(m => medDue(m, day)).flatMap(m => m.times.map(time => ({ m, time, day, log: S.medlog.find(l => l.medId === m.id && l.day === day && l.time === time) }))).sort((a, b) => a.time.localeCompare(b.time));
// אחרי חצות עדיין מוצגת תרופה מאתמול שלא נרשמה ב-6 השעות האחרונות
const medsToday = () => [...medsOn(shift(dayKey(), -1)).filter(x => !x.log && Date.now() - at(x.day, x.time) < 6 * HOUR), ...medsOn(dayKey())];
const isFood = f => (f.type || 'food') === 'food';

// ---------- שימו לב ----------
// הכללים קבועים בכוונה, בלי מסך הגדרות. מבוססים על מה שנרשם, ולכן הניסוח הוא "לא נרשם".
const RULES = { walk: 8, medLate: .5, medAsk: 6, longPee: 24, poop: 12, longPoop: 48, longFood: 24, quietFrom: 23, quietTo: 7 };
const hiddenTips = () => JSON.parse(localStorage.getItem('nessi-hidden') || '[]'); // לכל מכשיר בנפרד
function tips() {
  if (active()) return [];
  const now = Date.now(), h = new Date().getHours(), quiet = h >= RULES.quietFrom || h < RULES.quietTo, out = [], since = t => (now - t) / HOUR;
  const add = (rank, key, title, text) => out.push({ rank, key, title, text });
  const walks = S.walks.filter(w => w.end).sort((a, b) => a.end - b.end), last = walks.at(-1);
  if (last) {
    // כמה זמן עבר מהפעם האחרונה שנרשם, ורק אם מאז היה טיול בלי
    const gap = k => last[k] ? 0 : since((walks.findLast(w => w[k]) || walks[0]).end), pee = gap('pee'), poop = gap('poop');
    if (pee >= RULES.longPee) add(0, `longpee_${last.id}`, 'לא נרשם פיפי כבר יממה', 'כדאי לבדוק אם עשתה ולא סימנו.');
    else if (!last.pee) add(2, `pee_${last.id}`, 'לא נרשם פיפי בטיול האחרון', 'כדאי לצאת שוב בקרוב.');
    if (poop >= RULES.longPoop) add(0, `longpoop_${last.id}`, 'לא נרשם קקי כבר יומיים', 'כדאי לבדוק אם עשתה ולא סימנו.');
    else if (poop >= RULES.poop) add(5, `poop_${last.id}`, 'לא נרשם קקי בטיול האחרון', 'בטיול הבא כדאי לתת לה קצת יותר זמן.');
    if (!quiet && since(last.end) >= RULES.walk) add(3, `walk_${last.id}`, `עברו ${Math.floor(since(last.end))} שעות מהטיול האחרון`, 'כדאי לצאת בהקדם, גם לסיבוב קצר.');
  }
  for (const { m, time, day, log } of medsToday()) {
    const late = since(at(day, time)); if (log || late < RULES.medLate) continue;
    const next = m.times.filter(t => t > time).map(t => at(day, t))[0], ask = late >= RULES.medAsk || (next && next - now < now - at(day, time));
    add(1, `med_${m.id}_${day}_${time}`, `${m.name}: עוד לא נרשם שניתנה`, ask ? 'עבר הרבה זמן. כדאי לבדוק בהוראות אם לתת עכשיו או לדלג. לא נותנים מנה כפולה.' : `הייתה צריכה להינתן ב-${time}. כדאי לתת עכשיו, אם ההוראות של התרופה מאפשרות.`);
  }
  // משווים למספר הארוחות הרגיל עד השעה הזאת בשבוע האחרון
  const food = S.feeds.filter(isFood).sort((a, b) => a.at - b.at), lastFood = food.at(-1);
  if (lastFood && since(lastFood.at) >= RULES.longFood) add(0, `longfood_${lastFood.id}`, 'לא נרשם אוכל כבר יממה', 'כדאי לבדוק אם אכלה ולא רשמו.');
  else if (!quiet) {
    const until = hm(now - HOUR), days = [1, 2, 3, 4, 5, 6, 7].map(n => food.filter(f => f.day === shift(dayKey(), -n))).filter(d => d.length).map(d => d.filter(f => hm(f.at) <= until).length).sort((a, b) => a - b);
    const usual = days.length >= 3 ? days[Math.floor((days.length - 1) / 2)] : h >= 10 ? 1 : 0, n = food.filter(f => f.day === dayKey()).length;
    if ((lastFood || walks.length) && n < usual && !(lastFood && since(lastFood.at) < 3)) add(4, `food_${dayKey()}_${n}`, n ? 'הארוחה הבאה עוד לא נרשמה' : 'היום עוד לא נרשם אוכל', n || days.length >= 3 ? 'בדרך כלל בשעה הזאת היא כבר אכלה.' : 'כדאי לבדוק אם מישהו כבר נתן.');
  }
  const hidden = hiddenTips();
  return out.filter(t => !hidden.includes(t.key)).sort((a, b) => a.rank - b.rank);
}
const tipBox = list => !list.length ? '' : `<section class="tips"><h2>שימו לב</h2>${(allTips ? list : list.slice(0, 1)).map(t => `<div class="${t.rank ? '' : 'strong'}"><span><b>${esc(t.title)}</b>${esc(t.text)}</span><button class="x" data-a="hideTip" data-id="${esc(t.key)}" aria-label="הסתרה">×</button></div>`).join('')}${list.length > 1 ? `<button class="text wide" data-a="tips">${allTips ? 'להציג פחות' : list.length === 2 ? 'ועוד דבר אחד' : `ועוד ${list.length - 1} דברים`}</button>` : ''}</section>`;

// ---------- רכיבים ----------
const avatar = n => { const p = S.settings.memberPhotos?.[n], i = S.settings.members.indexOf(n); return p ? `<img class="av" src="${esc(p)}" alt="">` : `<span class="av m${i < 0 ? 'x' : i % 4}" aria-hidden="true">${esc(nm(n)[0] || '?')}</span>`; };
const chips = (name, list, sel, cls = '', type = 'radio') => `<div class="chips ${cls}">${list.map(([v, t]) => `<label><input type="${type}" name="${name}" value="${esc(v)}" ${[].concat(sel).includes(v) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>`;
const people = (name, sel) => chips(name, S.settings.members.map(m => [m, nm(m)]), sel);
const field = (label, html) => `<fieldset><legend>${label}</legend>${html}</fieldset>`;
const peePoop = w => field('מה היה?', chips('did', [['pee', 'פיפי'], ['poop', 'קקי']], [w.pee && 'pee', w.poop && 'poop'], 'xl', 'checkbox'));
const stepper = n => field('כמה זמן?', `<div class="step"><button type="button" data-step="5" aria-label="עוד 5 דקות">+</button><output id="dur">${n} דקות</output><button type="button" data-step="-5" aria-label="פחות 5 דקות">−</button><input type="hidden" name="duration" id="durv" value="${n}"></div>`);
const ok = t => `<button class="main big" style="margin:0" value="ok">${t}</button>`;
const close = (t = 'סגירה') => `<button type="button" class="wide text" data-a="close">${t}</button>`;

function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">ביטול</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { undo(); t.classList.remove('on'); };
  t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 7000);
}

// ---------- מסכים ----------
let view = 'today', more = 7, allTips = false;
const walkText = w => [nm(w.by), `${w.duration} דקות`, [w.pee && 'פיפי', w.poop && 'קקי'].filter(Boolean).join(' ו')].filter(Boolean).join(' · ');

function today() {
  const aw = active(), last = S.walks.filter(w => w.end).sort((a, b) => b.end - a.end)[0], nx = nextSlot(), who = nx && turnOf(nx.day, nx.id);
  const meals = S.feeds.filter(f => (f.type || 'food') === 'food' && f.day === dayKey()).sort((a, b) => a.at - b.at), name = esc(dogName());
  const title = aw ? `${name} בטיול` : last ? `${name} חזרה ${ago(last.end)}` : `${name} מחכה לטיול`;
  const sub = aw ? `עם ${esc(nm(aw.by))}, מאז ${hm(aw.start)}` : last ? esc(walkText(last)) : 'עוד לא נרשמו טיולים';
  return `<header class="hero"><div class="col">
    <div class="bar"><button class="me" data-a="who">${me() ? avatar(me()) + esc(nm(me())) : 'מי את/ה?'}</button><div><button data-a="go" data-v="settings" aria-label="הגדרות">${ICON.set}</button></div></div>
    <h1>${title}</h1><p>${sub}</p></div></header>
  <div class="col">${tipBox(tips())}
    <section class="act">
      ${aw ? `<button class="main big" style="margin:0" data-a="finish">חזרנו מהטיול</button><button class="wide text" data-a="cancelWalk">לא יצאנו, לבטל</button>`
      : `${nx ? `<div class="head"><span class="ic">${ICON.walk}</span><div><h2>טיול ${esc(nx.label)}${nx.day !== dayKey() ? ' מחר' : ''}, ${nx.time}</h2>${nx.late ? '<p class="late">עוד לא נרשם שיצאו</p>' : ''}</div></div>
        <div class="turn">${avatar(who)}<span>${who ? (who === me() ? 'התור שלך' : `התור של ${esc(nm(who))}`) : 'עוד לא נקבע מי יוצא'}</span><button class="text" data-a="turn">${who ? 'החלפה' : 'לקבוע'}</button></div>` : ''}
        <button class="main big" data-a="start">יוצאים לטיול</button><button class="wide text" data-a="past">כבר חזרנו, רק לרשום</button>`}
    </section>
    <section class="act head"><span class="ic">${ICON.food}</span><div><h2>אוכל</h2><p class="mute">${meals.length ? 'היום: ' + meals.map(f => `${hm(f.at)} ${esc(nm(f.by))}`).join(', ') : 'היום עוד לא אכלה'}</p></div><button class="main" data-a="feed">האכלתי</button></section>
    ${medsToday().map(({ m, time, day, log }) => `<section class="act head"><span class="ic">${ICON.med}</span><div><h2>${esc(m.name)}</h2><p class="${!log && at(day, time) < Date.now() - 6e4 ? 'late' : 'mute'}">${log ? `${esc(nm(log.by))}, ${hm(log.at)}` : `${time}${m.dose ? ' · ' + esc(m.dose) : ''}`}</p></div>${log ? `<span class="done">${ICON.ok}ניתנה</span>` : `<button class="main" data-a="med" data-id="${esc(m.id)}" data-t="${time}" data-d="${day}">נתתי</button>`}</section>`).join('')}
    <section class="act head"><span class="ic">${ICON.brush}</span><div><h2>טיפוח</h2><p class="mute">מקלחת, סירוק, שיניים</p></div><button class="main" data-a="other">+ הוספה</button></section>
    ${store.cloud ? '' : '<p class="demo">המכשיר הזה לא מחובר למשפחה, והרישומים נשמרים רק בו. <button data-a="go" data-v="settings">לחיבור</button></p>'}
  </div>`;
}

function journal() {
  const since = Date.now() - 7 * 864e5, week = S.walks.filter(w => w.end && w.start > since);
  const items = [
    ...S.walks.filter(w => w.end).map(w => ({ t: w.start, day: w.day, i: 'walk', b: 'טיול', s: walkText(w), n: w.notes, k: 'walks', id: w.id })),
    ...S.feeds.map(f => ({ t: f.at, day: f.day, i: f.type || 'food', b: KINDS[f.type || 'food'], s: nm(f.by), n: f.notes, k: 'feeds', id: f.id })),
    ...S.medlog.map(l => ({ t: l.at, day: l.day, i: 'med', b: l.name || S.meds.find(m => m.id === l.medId)?.name || 'תרופה', s: nm(l.by), k: 'medlog', id: l.id }))
  ].sort((a, b) => b.t - a.t);
  const days = [...new Set(items.map(i => i.day))].sort().reverse();
  return `<div class="col page"><h1>יומן</h1>
    <h2 style="margin-top:0">טיולים ב-7 הימים האחרונים</h2>
    <div class="week">${S.settings.members.map(m => `<div>${avatar(m)}<strong>${week.filter(w => w.by === m).length}</strong>${esc(nm(m))}</div>`).join('')}</div>
    ${days.slice(0, more).map(d => `<h2>${dayName(d)}</h2>${items.filter(i => i.day === d).map(i => `<button class="row" data-a="edit" data-k="${i.k}" data-id="${esc(i.id)}"><time>${hm(i.t)}</time><span><b>${esc(i.b)}</b><span class="mute">${esc(i.s)}${i.n ? '<br>' + esc(i.n) : ''}</span></span>${ICON[i.i] || ''}</button>`).join('')}`).join('') || '<p style="padding:24px 0">עוד אין רישומים. מה שתרשמו במסך היום יופיע כאן.</p>'}
    ${days.length > more ? '<button class="wide text" data-a="more">להציג ימים קודמים</button>' : ''}</div>`;
}

const settings = () => `<div class="col page"><h1>הגדרות</h1>
  <h2>טיולים קבועים</h2><p class="mute" style="margin-bottom:10px">${S.settings.slots.map(s => `${esc(s.label)} ${s.time}`).join(' · ')}</p><button class="soft wide" data-a="rota">מי יוצא ומתי</button><button class="soft wide" style="margin-top:8px" data-a="hours">שינוי שעות</button>
  <h2>המשפחה</h2>${S.settings.members.map(m => `<button class="row" data-a="member" data-id="${esc(m)}">${avatar(m)}<span><b>${esc(nm(m))}${m === me() ? ' (אני)' : ''}</b></span><span class="mute">עריכה</span></button>`).join('')}
  <button class="soft wide" style="margin-top:12px" data-a="member">הוספת בן או בת משפחה</button>
  <h2>חיבור המשפחה</h2>${store.cloud ? `<p>מחובר. כל רישום מופיע אצל כולם.</p><p class="mute">קוד המשפחה: <bdi class="code">${esc(familyId())}</bdi></p><button class="soft wide" style="margin-top:12px" data-a="invite">שליחת הזמנה</button><button class="text wide" data-a="leave">התנתקות</button>`
    : '<p class="mute">כדי לראות את הרישומים של כולם צריך קוד משפחה. הוא מופיע בהגדרות אצל מי שכבר מחובר.</p><button class="main big" data-a="join">יש לי קוד משפחה</button><button class="text wide" data-a="create">ליצור משפחה חדשה</button>'}
  <h2>תזכורות</h2>${{ granted: '<p>פעילות. הן קופצות כשהאפליקציה פתוחה או הייתה פתוחה לאחרונה.</p>', denied: '<p>חסומות. אפשר לפתוח אותן בהגדרות הטלפון.</p>', default: '<p class="mute">לפני התור שלך, כשטיול לא נרשם וכשתרופה לא ניתנה.</p><button class="soft wide" style="margin-top:12px" data-a="notifOn">הפעלת תזכורות</button>', none: '<p class="mute">באייפון צריך קודם להוסיף את האפליקציה למסך הבית ולפתוח אותה משם.</p>' }[notifState()]}
  <p class="demo">נסי בקצרה, גרסה 3.0</p></div>`;
const notifState = () => 'Notification' in window ? Notification.permission : 'none';

// ---------- הכרטיס של נסי ----------
const profile = () => ({ sex: 'נקבה', weight: '', weightAt: '', vet: {}, ...S.settings.profile });
const setProfile = p => patch({ profile: { ...profile(), ...p } });
const telOf = v => String(v || '').replace(/[^\d+*]/g, '');
const shortDate = d => `${+d.slice(8)}.${+d.slice(5, 7)}.${d.slice(0, 4)}`;
function card() {
  const p = profile(), v = p.vet, tel = telOf(v.phone);
  return `<div class="col page">
  <div class="id"><span class="pic" role="img" aria-label="תמונה של ${esc(dogName())}"></span><h1>${esc(dogName())}</h1></div>
  <dl><div><dt>מין</dt><dd>${esc(p.sex)}</dd></div><div><dt>משקל</dt><dd>${p.weight ? `${esc(p.weight)} ק״ג<small>${p.weightAt ? 'נכון ל-' + shortDate(p.weightAt) : ''}</small>` : '<small>עוד לא מולא</small>'}</dd></div></dl>
  <button class="soft wide" data-a="profile">עדכון פרטים</button>
  <h2>תרופות</h2>${S.meds.map(m => `<button class="row" data-a="medEdit" data-id="${esc(m.id)}"><span class="ic">${ICON.med}</span><span><b>${esc(m.name)}</b><span class="mute">${m.paused ? 'מושהית' : `${REPEAT[m.repeat] || REPEAT.daily}, ${m.times.join(', ')}`}</span></span></button>`).join('')}
  <button class="soft wide" style="margin-top:12px" data-a="medEdit">הוספת תרופה</button>
  <h2>וטרינר</h2>${v.name || tel ? `<p><b>${esc(v.name || 'וטרינר')}</b>${v.address ? `<br>${esc(v.address)}` : ''}${v.phone ? `<br><bdi dir="ltr">${esc(v.phone)}</bdi>` : ''}</p>${tel ? `<a class="main big call" href="tel:${esc(tel)}">${ICON.phone}להתקשר לווטרינר</a>` : ''}<button class="text wide" data-a="vet">עריכת פרטי הווטרינר</button>`
    : '<p class="mute">עם מספר טלפון יופיע כאן כפתור חיוג.</p><button class="soft wide" style="margin-top:12px" data-a="vet">הוספת וטרינר</button>'}</div>`;
}

function render() {
  if (!S) return;
  document.title = `${dogName()} בקצרה`;
  $('#view').innerHTML = { today, journal, card, settings }[view]();
  $('#tabs').innerHTML = [['today', 'היום', 'home'], ['journal', 'יומן', 'log'], ['card', dogName(), 'walk']].map(([v, t, i]) => `<button data-a="go" data-v="${v}" ${v === view ? 'aria-current="page"' : ''}>${ICON[i]}${esc(t)}</button>`).join('');
}

// ---------- חלונות ----------
// כל חלון מחזיר [html, מה עושים בשמירה]. הארגומנט הוא JSON כדי שאפשר יהיה לשחזר חלון פתוח.
const vals = () => { const d = new FormData($('#form')); return { ...Object.fromEntries(d), did: d.getAll('did'), times: d.getAll('times') }; };
const SHEETS = {
  who: ({ then }) => [`<h2>מי רושם במכשיר הזה?</h2>${chips('me', S.settings.members.map(m => [m, nm(m)]), me(), 'xl')}${ok('זה אני')}`,
    v => { if (!v.me) return; localStorage.setItem('dog-me', v.me); render(); if (then) A[then.a](then); }],
  walk: ({ w, late }) => [`<h2>איך היה הטיול?</h2>${late ? '<p class="late">הטיול נשאר פתוח הרבה זמן. כדאי לבדוק את המשך.</p>' : ''}${peePoop(w)}${stepper(w.duration)}<label><span>הערות (לא חובה)</span><textarea name="notes" rows="2" placeholder="למשל: פגשה חברים, משכה ברצועה">${esc(w.notes)}</textarea></label>${ok('שמירה')}${close('עוד לא, חזרה')}`,
    v => { const duration = +v.duration, start = w.live ? w.start : Date.now() - duration * 6e4, { live, ...x } = w;
      change('הטיול נרשם', () => put('walks', { ...x, by: x.by || me(), notes: v.notes.trim(), start, day: dayKey(start), slot: w.live ? w.slot : guessSlot(start), end: start + duration * 6e4, duration, pee: v.did.includes('pee'), poop: v.did.includes('poop') })); }],
  fed: ({ t, by }) => [`<h2>רגע, נראה שכבר אכלה</h2><p>${esc(nm(by))} רשם/ה אוכל ב-${hm(t)} (${ago(t)}).</p><button type="button" class="main big" style="margin:0" data-a="close">אז לא נותנים שוב</button><button class="soft wide" value="ok">לרשום ארוחה נוספת</button>`, () => logFeed('food')],
  turn: ({ day, slot }) => { const s = S.settings.slots.find(x => x.id === slot); return [`<h2>מי יוצא לטיול ${esc(s.label)}?</h2><p class="mute">רק ל${day === dayKey() ? 'היום' : 'מחר'}. התורות הקבועות לא משתנות.</p>${chips('m', S.settings.members.map(m => [m, nm(m)]), turnOf(day, slot), 'xl')}${ok('שמירה')}${close()}`,
    v => v.m && change(`${nm(v.m)} בטיול ${s.label}`, () => put('assign', { id: `${day}_${slot}`, member: v.m, by: me(), at: Date.now() }))]; },
  other: () => [`<h2>מה להוסיף?</h2>${['bath', 'brush', 'teeth'].map(k => { const l = S.feeds.filter(f => f.type === k).sort((a, b) => b.at - a.at)[0]; return `<button type="button" class="row" data-a="care" data-k="${k}"><span class="ic">${ICON[k]}</span><span><b>${KINDS[k]}</b><span class="mute">${l ? 'בפעם האחרונה ' + ago(l.at) : 'עוד לא נרשם'}</span></span><span class="plus" aria-hidden="true">+</span></button>`; }).join('')}${close()}`],
  edit: ({ k, id }) => {
    const x = S[k].find(y => y.id === id), t = x.start || x.at, walk = k === 'walks';
    return [`<h2>${walk ? 'טיול' : k === 'medlog' ? esc(x.name || 'תרופה') : KINDS[x.type || 'food']}</h2>${walk ? peePoop(x) + stepper(x.duration) : ''}
      ${field('מי?', people('by', x.by))}<div class="two"><label><span>שעה</span><input type="time" name="time" value="${hm(t)}" required></label><label><span>תאריך</span><input type="date" name="day" value="${dayKey(t)}" max="${dayKey()}" required ${k === 'medlog' ? 'readonly' : ''}></label></div>
      ${k === 'medlog' ? '' : `<label><span>הערה</span><textarea name="notes" rows="2">${esc(x.notes)}</textarea></label>`}${ok('שמירה')}<button type="button" class="wide del" data-a="del" data-k="${k}" data-id="${esc(id)}">מחיקה</button>${close()}`,
      v => { const n = at(v.day, v.time), y = { ...x, by: v.by || x.by, day: k === 'medlog' ? x.day : v.day, ...(v.notes === undefined ? {} : { notes: v.notes.trim() }) };
        Object.assign(y, walk ? { start: n, duration: +v.duration, end: n + v.duration * 6e4, pee: v.did.includes('pee'), poop: v.did.includes('poop') } : { at: n });
        change('הרישום עודכן', () => put(k, y)); }];
  },
  med: ({ id }) => {
    const m = S.meds.find(x => x.id === id) || { times: ['08:00'], repeat: 'daily', start: dayKey() };
    const kinds = ['daily', 'weekly', 'monthly', ...(['interval', 'once'].includes(m.repeat) ? [m.repeat] : [])];
    return [`<h2>${id ? 'עריכת תרופה' : 'תרופה חדשה'}</h2><label><span>שם</span><input type="text" name="name" value="${esc(m.name)}" required></label><label><span>כמה נותנים</span><input type="text" name="dose" value="${esc(m.dose)}" placeholder="למשל: כדור אחד עם האוכל"></label>
      ${field('כל כמה זמן?', chips('repeat', kinds.map(r => [r, REPEAT[r]]), m.repeat || 'daily'))}<fieldset><legend>באיזו שעה?</legend><div class="times" id="times">${m.times.map(timeRow).join('')}</div><button type="button" class="text" data-a="addTime">עוד שעה ביום</button></fieldset>
      <label id="from" ${(m.repeat || 'daily') === 'daily' ? 'hidden' : ''}><span>החל מתאריך</span><input type="date" name="start" value="${m.start || dayKey()}" required></label>${ok('שמירה')}${id ? `<button type="button" class="wide del" data-a="del" data-k="meds" data-id="${esc(id)}">הפסקנו לתת</button>` : ''}${close()}`,
      v => v.name.trim() && change('התרופה נשמרה', () => put('meds', { ...m, id: id || uid(), name: v.name.trim(), dose: v.dose.trim(), repeat: v.repeat, start: v.start, paused: false, times: [...new Set(v.times.filter(Boolean))].sort() }))];
  },
  // בוחרים שם ולוחצים על הטיולים שלו. נשמר מיד, לכל שבוע.
  rota: ({ who }) => [`<h2>מי יוצא ומתי</h2><p>בוחרים שם, ואז לוחצים על הטיולים שלו.</p>
    <div class="chips">${S.settings.members.map(m => `<label><input type="radio" name="who" value="${esc(m)}" ${m === who ? 'checked' : ''}><span>${esc(nm(m))}</span></label>`).join('')}</div>
    <div class="scroll"><table><tr><td></td>${S.settings.slots.map(s => `<th><button type="button" data-a="paint" data-s="${esc(s.id)}" aria-label="${esc(nm(who))}, ${esc(s.label)} בכל הימים">${esc(s.label)}<small>כל השבוע</small></button></th>`).join('')}</tr>
    ${WEEK.map((d, i) => `<tr><th>${d}</th>${S.settings.slots.map(s => { const m = rota()[i]?.[s.id]; return `<td><button type="button" data-a="paint" data-s="${esc(s.id)}" data-d="${i}" aria-label="${d} ${esc(s.label)}: ${esc(nm(m) || 'לא נקבע')}">${m ? avatar(m) : '<span class="av none"></span>'}</button></td>`; }).join('')}</tr>`).join('')}</table></div>${ok('סיימתי')}`, () => toast('התורות נשמרו')],
  hours: () => [`<h2>שעות הטיולים</h2>${S.settings.slots.map(s => `<div class="slot"><input type="text" name="l_${esc(s.id)}" value="${esc(s.label)}" aria-label="שם הטיול"><input type="time" name="t_${esc(s.id)}" value="${s.time}" aria-label="שעה" required>${S.settings.slots.length > 1 ? `<button type="button" class="x" data-a="rmSlot" data-id="${esc(s.id)}" aria-label="הסרת ${esc(s.label)}">×</button>` : ''}</div>`).join('')}
    <button type="button" class="soft wide" data-a="addSlot">עוד טיול קבוע</button>${ok('שמירה')}`, v => change('השעות נשמרו', () => patch({ slots: readHours(v) }))],
  profile: () => { const p = profile(); return [`<h2>הפרטים של ${esc(dogName())}</h2>${field('מין', chips('sex', [['נקבה', 'נקבה'], ['זכר', 'זכר']], p.sex))}<label><span>משקל בק״ג</span><input type="number" name="weight" inputmode="decimal" step="0.1" min="0.5" max="120" value="${esc(p.weight)}"></label>${ok('שמירה')}${close()}`,
    v => change('הפרטים נשמרו', () => setProfile({ sex: v.sex || p.sex, weight: v.weight, weightAt: v.weight === p.weight ? p.weightAt : v.weight && dayKey() }))]; },
  vet: () => { const v = profile().vet; return [`<h2>פרטי הווטרינר</h2><label><span>שם הווטרינר או המרפאה</span><input type="text" name="name" value="${esc(v.name)}"></label><label><span>טלפון</span><input type="tel" name="phone" dir="ltr" value="${esc(v.phone)}"></label><label><span>כתובת (לא חובה)</span><input type="text" name="address" value="${esc(v.address)}"></label>${ok('שמירה')}${close()}`,
    x => change('פרטי הווטרינר נשמרו', () => setProfile({ vet: { name: x.name.trim(), phone: x.phone.trim(), address: x.address.trim() } }))]; },
  member: ({ id }) => [`<h2>${id ? 'עריכת שם' : 'מי מצטרף?'}</h2><label><span>שם</span><input type="text" name="name" value="${esc(nm(id))}" required></label>${ok('שמירה')}${id && S.settings.members.length > 1 ? `<button type="button" class="wide del" data-a="rmMember" data-id="${esc(id)}">הסרה מהמשפחה</button>` : ''}${close()}`,
    v => { const n = v.name.trim(); if (!n || S.settings.members.some(m => m !== id && nm(m) === n)) return n && toast('השם הזה כבר קיים');
      if (n !== nm(id)) change(id ? 'השם עודכן' : `${n} במשפחה`, () => patch(id ? { aliases: { ...S.settings.aliases, [id]: n } } : { members: [...S.settings.members, n] })); }],
  join: () => [`<h2>מה קוד המשפחה?</h2><label><span>קוד</span><input type="text" name="code" dir="ltr" autocapitalize="off" autocomplete="off" minlength="10" required></label>${ok('חיבור')}${close()}`, v => { joinFamily(v.code.trim().toLowerCase()); location.reload(); }],
  leave: () => [`<h2>להתנתק מהמשפחה?</h2><p>הרישומים של המשפחה נשארים. כדי לחזור צריך את הקוד: <bdi class="code">${esc(familyId())}</bdi></p><button type="button" class="main big" style="margin:0" data-a="close">להישאר</button><button class="soft wide" value="ok">התנתקות</button>`, () => { leaveFamily(); location.reload(); }]
};
const timeRow = t => `<div><input type="time" name="times" value="${t}" required aria-label="שעה"><button type="button" class="x" data-a="rmTime" aria-label="הסרת השעה">×</button></div>`;
const sortSlots = l => l.sort((a, b) => a.time.localeCompare(b.time));
const readHours = v => sortSlots(S.settings.slots.map(s => ({ ...s, label: v[`l_${s.id}`]?.trim() || s.label, time: v[`t_${s.id}`] || s.time })));
let sheet = null, onOk = null;
function open(name, arg = {}) {
  const [html, fn] = SHEETS[name](arg), d = $('#sheet');
  sheet = { name, arg }; onOk = fn; $('#form').innerHTML = html;
  if (!d.open) d.showModal();
  const h = $('#form h2'); h.id = 'sheetTitle'; h.tabIndex = -1; h.focus(); d.scrollTop = 0;
}
$('#sheet').addEventListener('close', () => { sheet = null; });
$('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) $('#sheet').close(); });
$('#form').addEventListener('submit', e => { e.preventDefault(); const v = vals(), fn = onOk; $('#sheet').close(); fn?.(v); });
$('#form').addEventListener('change', e => {
  if (e.target.name === 'who') reopen({ who: e.target.value }, `[name=who][value="${CSS.escape(e.target.value)}"]`);
  if (e.target.name === 'repeat') $('#from').hidden = e.target.value === 'daily';
});
function reopen(arg, focus) { const d = $('#sheet'), y = d.scrollTop; open(sheet.name, arg); $(focus)?.focus({ preventScroll: true }); d.scrollTop = y; }

// ---------- פעולות ----------
const logFeed = type => change(type === 'food' ? 'האוכל נרשם' : `${KINDS[type]}: נרשם`, () => put('feeds', { id: uid(), type, day: dayKey(), at: Date.now(), by: me(), notes: '' }));
const NEEDS_ME = ['start', 'past', 'feed', 'med', 'care'];
const A = {
  go: d => { view = d.v; more = 7; render(); scrollTo(0, 0); },
  close: () => $('#sheet').close(),
  who: () => open('who'),
  more: () => { more += 14; render(); },
  start: () => { if (!active()) change('טיול נעים', () => put('walks', { id: uid(), day: dayKey(), start: Date.now(), end: null, by: me(), slot: guessSlot(Date.now()), notes: '', pee: false, poop: false })); },
  finish: () => { const w = active(), m = Math.max(1, Math.round((Date.now() - w.start) / 6e4)), late = m > 180; open('walk', { w: { ...w, live: true, duration: late ? 30 : m }, late }); },
  cancelWalk: () => change('הטיול בוטל', () => drop('walks', active().id)),
  past: () => open('walk', { w: { id: uid(), by: me(), notes: '', duration: 20 } }),
  turn: () => { const n = nextSlot(); open('turn', { day: n.day, slot: n.id }); },
  feed: () => { const l = S.feeds.filter(f => (f.type || 'food') === 'food').sort((a, b) => b.at - a.at)[0]; l && Date.now() - l.at < FED_RECENTLY ? open('fed', { t: l.at, by: l.by }) : logFeed('food'); },
  med: d => { const m = S.meds.find(x => x.id === d.id); change(`${m.name}: נרשם`, () => put('medlog', { id: `${m.id}_${d.d}_${d.t}`, medId: m.id, name: m.name, day: d.d, time: d.t, by: me(), at: Date.now() })); },
  tips: () => { allTips = !allTips; render(); },
  hideTip: d => { const was = hiddenTips(), set = l => { localStorage.setItem('nessi-hidden', JSON.stringify(l)); render(); }; set([...was, d.id].slice(-60)); toast('הוסתר', () => set(was)); },
  other: () => open('other'),
  care: d => { $('#sheet').close(); logFeed(d.k); },
  edit: d => open('edit', { k: d.k, id: d.id }),
  del: d => { $('#sheet').close(); change('נמחק', () => drop(d.k, d.id)); },
  profile: () => open('profile'),
  vet: () => open('vet'),
  medEdit: d => open('med', { id: d.id }),
  addTime: () => $('#times').insertAdjacentHTML('beforeend', timeRow('20:00')),
  rmTime: (d, el) => { if ($('#times').children.length > 1) el.parentElement.remove(); },
  rota: () => open('rota', { who: me() || S.settings.members[0] }),
  hours: () => open('hours'),
  paint: d => {
    const { who } = sheet.arg, days = d.d === undefined ? [0, 1, 2, 3, 4, 5, 6] : [+d.d], mine = days.every(i => rota()[i]?.[d.s] === who);
    const next = structuredClone(rota()); days.forEach(i => { (next[i] ||= {})[d.s] = mine ? '' : who; });
    patch({ rotas: { ...(S.settings.rotas || {}), [dogId()]: next } }); reopen({ who }, `[data-s="${CSS.escape(d.s)}"]${d.d === undefined ? ':not([data-d])' : `[data-d="${d.d}"]`}`);
  },
  addSlot: () => { patch({ slots: sortSlots([...readHours(vals()), { id: uid(), label: 'טיול', time: '16:00' }]) }); open('hours'); },
  rmSlot: d => { patch({ slots: readHours(vals()).filter(s => s.id !== d.id) }); open('hours'); },
  member: d => open('member', { id: d.id }),
  rmMember: d => { $('#sheet').close(); change(`${nm(d.id)}: הוסר. הרישומים נשארו`, () => patch({ members: S.settings.members.filter(m => m !== d.id) })); },
  join: () => open('join'),
  leave: () => open('leave'),
  create: () => { newFamily(); location.reload(); },
  invite: async () => {
    const url = `${location.origin}${location.pathname}?join=${familyId()}`, text = `הצטרפו ליומן של ${dogName()}`;
    try { if (navigator.share) await navigator.share({ title: text, text, url }); else { await navigator.clipboard.writeText(`${text}: ${url}`); toast('הקישור הועתק'); } } catch { }
  },
  notifOn: async () => { await Notification.requestPermission(); render(); },
  retry: () => location.reload(),
  offline: () => { leaveFamily(); location.reload(); }
};
const step = n => { const v = Math.min(300, Math.max(1, n > 0 ? Math.floor(+$('#durv').value / 5) * 5 + n : Math.ceil(+$('#durv').value / 5) * 5 + n)); $('#durv').value = v; $('#dur').textContent = `${v} דקות`; };
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.step) return step(+b.dataset.step);
  const d = { ...b.dataset }; if (!d.a) return;
  if (NEEDS_ME.includes(d.a) && !me()) return open('who', { then: d });
  A[d.a](d, b);
});

// ---------- תזכורות ----------
async function notify(title, body, tag) {
  if (notifState() !== 'granted') return toast(body);
  const reg = await navigator.serviceWorker?.getRegistration(), opts = { body, tag, renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'he', dir: 'rtl' };
  reg ? reg.showNotification(title, opts) : new Notification(title, opts);
}
// אותם מפתחות כמו ב-v2, כדי שמכשיר עם שתי הגרסאות לא יקבל תזכורת פעמיים
const once = (key, fn) => { const k = `dog-n-${key}`; if (!localStorage.getItem(k)) { localStorage.setItem(k, '1'); fn(); } };
let turns = null;
function remind() {
  if (!S) return;
  const k = dayKey(), now = Date.now(), iam = me(), dog = dogName(), aw = active(), nag = (S.settings.medNag || 30) * 6e4;
  for (const s of S.settings.slots) {
    const t = at(k, s.time), who = turnOf(k, s.id);
    if (slotDone(k, s.id)) continue;
    if (who && who === iam && now >= t - S.settings.remindBefore * 6e4 && now < t + HOUR) once(`walk-${dogId()}-${k}-${s.id}`, () => notify(`תורך להוציא את ${dog}`, `טיול ${s.label} בשעה ${s.time}`, `walk-${s.id}`));
    if (!aw && now >= t + 45 * 6e4 && now < t + 3 * HOUR) once(`late-${dogId()}-${k}-${s.id}`, () => notify(`טיול ${s.label} עוד לא נרשם`, who ? `התור של ${nm(who)}. מישהו יצא?` : 'עוד לא נקבע מי יוצא.', `late-${s.id}`));
  }
  for (const { m, time, day, log } of medsToday()) {
    const t = at(day, time); if (log || now < t || now > t + 4 * HOUR) continue;
    const n = Math.floor((now - t) / nag);
    once(`med-${day}-${m.id}-${time}-${n}`, () => notify(`הגיע הזמן לתת ${m.name}`, [dog, m.dose, time].filter(Boolean).join(', '), `med-${m.id}`));
  }
  // מישהו אחר העביר אליי טיול של היום
  const next = Object.fromEntries(S.settings.slots.map(s => [s.id, turnOf(k, s.id)]));
  if (turns && turns.day === k && iam) for (const s of S.settings.slots) {
    const a = S.assign.find(x => x.id === `${k}_${s.id}`);
    if (next[s.id] === iam && turns.t[s.id] !== iam && a && a.by !== iam) notify('הטיול עבר אליך', `טיול ${s.label} בשעה ${s.time}${a.by ? `, מאת ${nm(a.by)}` : ''}`, `assign-${s.id}`);
  }
  turns = { day: k, t: next };
}

// ---------- התחלה ----------
async function boot() {
  const join = new URLSearchParams(location.search).get('join');
  if (join) { if (join !== familyId()) joinFamily(join); history.replaceState(null, '', location.pathname); }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
  const slow = setTimeout(() => problem('החיבור לוקח זמן', 'כדאי לבדוק שיש אינטרנט. ממשיכים לנסות.'), 12000);
  try { store = await openStore(); } catch (e) {
    clearTimeout(slow); console.error(e);
    return e.code === 'no-family' ? problem('קוד המשפחה לא נמצא', `הקוד שהוזן: ${familyId()}`, true) : problem('אין חיבור לרישומים של המשפחה', 'כדאי לבדוק שיש אינטרנט ולנסות שוב.');
  }
  clearTimeout(slow);
  store.onError = () => toast('הרישום לא נשמר אצל כולם. כדאי לבדוק את החיבור');
  store.on(state => { load(state); render(); remind(); });
  setInterval(() => { if (!sheet && view === 'today') render(); remind(); }, 3e4);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!sheet) render(); remind(); } });
}
const problem = (title, text, wrong) => { $('#view').innerHTML = `<div class="col page"><h1>${title}</h1><p>${esc(text)}</p><button class="main big" data-a="retry">לנסות שוב</button>${wrong ? '<button class="text wide" data-a="offline">להזין קוד אחר</button>' : ''}</div>`; };
boot();
