import { createStore, uid, cloudAvailable, getFamilyId, setFamilyId, newFamilyCode } from './store.js';

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const atTime = (date, t) => { const [h, m] = t.split(':').map(Number); const d = new Date(date); d.setHours(h, m, 0, 0); return d; };
const dayDate = k => new Date(k + 'T12:00');
const daysBetween = (a, b) => Math.round((dayDate(b) - dayDate(a)) / 864e5);
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const fmtDay = k => {
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (k === dayKey()) return 'היום';
  if (k === dayKey(y)) return 'אתמול';
  const d = dayDate(k);
  return `יום ${WEEKDAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
};
const ago = ts => {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'עכשיו';
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.floor(m / 60);
  if (h < 24) return `לפני ${h} ש׳`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'אתמול' : `לפני ${d} ימים`;
};
const mins = (a, b) => Math.max(1, Math.round((b - a) / 60000));
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600); return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`; };
const me = () => localStorage.getItem('dog-me') || '';
const confirmInline = msg => window.confirm(msg);

function toast(msg, action, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { t.classList.remove('show'); fn(); };
  t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), action ? 5000 : 2500);
}

let store, S, tab = sessionStorage.getItem('dog-tab') || 'today', setPage = '', walkOpen = false;

// ---------- dogs & people ----------
function dogs() {
  const d = S.settings.dogs;
  return d && d.length ? d : [{ id: 'nessi', name: S.settings.dogName || 'נסי', photo: '' }];
}
const firstDogId = () => dogs()[0].id;
const dog = () => dogs().find(d => d.id === localStorage.getItem('dog-current')) || dogs()[0];
const dogOf = x => x.dogId || firstDogId();
const mine = list => list.filter(x => dogOf(x) === dog().id);
const dogPic = (d = dog()) => d.photo || 'img/nessi.svg';
const memberPhoto = m => S.settings.memberPhotos?.[m] || '';
const avatar = (m, cls = '') => {
  const p = memberPhoto(m);
  return p ? `<img src="${p}" alt="" class="mav ${cls}">` : `<span class="mav initial ${cls}">${esc((m || '?').slice(0, 1))}</span>`;
};

const EVENT_TYPES = {
  food: { icon: '🍖', label: 'האכלה', done: 'נרשמה האכלה' },
  teeth: { icon: '🪥', label: 'צחצוח שיניים', done: 'צחצוח שיניים נרשם' },
  bath: { icon: '🛁', label: 'מקלחת', done: 'מקלחת נרשמה' },
  brush: { icon: '🪮', label: 'סירוק פרווה', done: 'סירוק נרשם' }
};
const evType = e => e.type || 'food';

// ---------- domain ----------
const activeWalk = () => mine(S.walks).find(w => !w.end);
const assignId = (k, slot) => dog().id === firstDogId() ? `${k}_${slot}` : `${dog().id}~${k}_${slot}`;
function assigneeFor(k, slotId) {
  const a = S.assign.find(x => x.id === assignId(k, slotId));
  if (a && a.member) return a.member;
  const wd = dayDate(k).getDay();
  const rota = S.settings.rotas?.[dog().id] || (dog().id === firstDogId() ? S.settings.rota : null);
  return rota?.[wd]?.[slotId] || '';
}
const slotWalk = (k, slotId) => mine(S.walks).find(w => w.day === k && w.slot === slotId);
function guessSlot(d = new Date()) {
  const t = d.getHours() * 60 + d.getMinutes();
  let best = '', bestDiff = 121;
  for (const s of S.settings.slots) {
    const [h, m] = s.time.split(':').map(Number);
    const diff = Math.abs(h * 60 + m - t);
    if (diff < bestDiff && !slotWalk(dayKey(d), s.id)) { best = s.id; bestDiff = diff; }
  }
  return best;
}
function medDueOn(m, k) {
  if (m.paused) return false;
  const start = m.start || k;
  if (k < start || (m.end && k > m.end)) return false;
  const r = m.repeat || 'daily', n = Math.max(1, +m.every || 1);
  if (r === 'daily') return true;
  if (r === 'interval') return daysBetween(start, k) % n === 0;
  if (r === 'weekly') return daysBetween(start, k) % 7 === 0;
  if (r === 'monthly') {
    const sd = dayDate(start).getDate(), d = dayDate(k), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    return d.getDate() === Math.min(sd, last);
  }
  if (r === 'once') return k === start;
  return true;
}
const repeatText = m => ({ daily: 'כל יום', weekly: 'כל שבוע', monthly: 'כל חודש', once: 'פעם אחת', interval: `כל ${m.every || 1} ימים` }[m.repeat || 'daily']);
function nextDue(m) {
  for (let i = 0; i < 400; i++) { const d = new Date(); d.setDate(d.getDate() + i); const k = dayKey(d); if (medDueOn(m, k)) return k; }
  return '';
}
function medsDue(k) {
  const out = [];
  for (const m of mine(S.meds)) {
    if (!medDueOn(m, k)) continue;
    for (const t of m.times || []) out.push({ med: m, time: t, log: S.medlog.find(l => l.medId === m.id && l.day === k && l.time === t) });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
const lastEvent = type => mine(S.feeds).filter(e => evType(e) === type).sort((a, b) => b.at - a.at)[0];
const memberOptions = (sel, empty = '— לא נקבע —') =>
  `<option value="">${empty}</option>` + S.settings.members.map(m => `<option ${m === sel ? 'selected' : ''}>${esc(m)}</option>`).join('');
const whoChips = (by, name = 'by') => `<div class="who">${S.settings.members.map(m => `<label class="chipradio"><input type="radio" name="${name}" value="${esc(m)}" ${m === by ? 'checked' : ''}><span>${avatar(m, 'tiny')}${esc(m)}</span></label>`).join('')}</div>`;

// ---------- actions ----------
const actions = {
  startWalk(slot) {
    if (activeWalk()) { walkOpen = true; return renderWalk(); }
    const now = new Date();
    store.add('walks', { id: uid(), dogId: dog().id, day: dayKey(now), start: now.getTime(), end: null, by: me(), slot: slot ?? guessSlot(now), notes: '', pee: false, poop: false });
    walkOpen = true; renderWalk();
  },
  openWalk() { walkOpen = true; renderWalk(); },
  closeWalk() { walkOpen = false; renderWalk(); render(); },
  toggle(kind) {
    const w = activeWalk(); if (!w) return;
    const on = !w[kind];
    store.update('walks', w.id, { [kind]: on, [kind + 'At']: on ? Date.now() : null });
    if (navigator.vibrate) navigator.vibrate(30);
  },
  cancelWalk() {
    const w = activeWalk();
    if (w && confirmInline('לבטל את הטיול בלי לשמור?')) { store.remove('walks', w.id); walkOpen = false; renderWalk(); }
  },
  endWalk() {
    const w = activeWalk(); if (!w) return;
    const end = Date.now(), done = { ...w, end, duration: mins(w.start, end), by: w.by || me() };
    store.update('walks', w.id, { end, duration: done.duration, by: done.by });
    walkOpen = false; renderWalk();
    finishWalk(done);
  },
  logEvent(type) {
    const now = new Date(), e = { id: uid(), dogId: dog().id, type, day: dayKey(now), at: now.getTime(), by: me(), notes: '' };
    store.add('feeds', e);
    if (type === 'food') return editEvent(e, true);
    toast(`${EVENT_TYPES[type].icon} ${EVENT_TYPES[type].done}`, 'ביטול', () => store.remove('feeds', e.id));
  },
  assign(k, slot, member) {
    store.add('assign', { id: assignId(k, slot), member, by: me(), at: Date.now() });
    toast(member ? `${member} אחראי/ת על הטיול` : 'האחריות בוטלה');
  },
  giveMed(medId, time) {
    store.add('medlog', { id: `${medId}_${dayKey()}_${time}`, medId, day: dayKey(), time, by: me(), at: Date.now() });
    toast('💊 נרשם שהתרופה ניתנה');
  },
  undoMed(id) { store.remove('medlog', id); },
};

// ---------- dialogs ----------
function openDialog(html, onSubmit, { okText = 'שמירה', cancelText = 'ביטול' } = {}) {
  const dlg = $('#dlg'), f = $('#dlgForm');
  f.innerHTML = html + `<div class="row end"><button value="cancel" formnovalidate class="ghost">${cancelText}</button><button value="ok" class="primary">${okText}</button></div>`;
  f.onsubmit = e => {
    if (e.submitter?.value !== 'ok') return;
    const data = Object.fromEntries(new FormData(f));
    f.querySelectorAll('input[type=checkbox]').forEach(c => data[c.name] = c.checked);
    onSubmit(data);
  };
  dlg.showModal();
  // אייפון ממקד אוטומטית את השדה הראשון ופותח את בורר השעה; ממקדים את הכותרת במקום
  const h = f.querySelector('h2');
  if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } else document.activeElement?.blur();
  return f;
}

const slotChips = sel => `<div class="who">${[...S.settings.slots, { id: '', label: 'אחר' }].map(s => `<label class="chipradio"><input type="radio" name="slot" value="${s.id}" ${s.id === (sel || '') ? 'checked' : ''}><span>${esc(s.label)}</span></label>`).join('')}</div>`;
const peePoop = w => `<div class="toggles">
  <label class="toggle"><input type="checkbox" name="pee" ${w.pee ? 'checked' : ''}><span>💧 פיפי</span></label>
  <label class="toggle"><input type="checkbox" name="poop" ${w.poop ? 'checked' : ''}><span>💩 קקי</span></label></div>`;

// סיום טיול: הערות (כל השאר כבר מולא)
function finishWalk(w) {
  const f = openDialog(`
    <div class="finish-head"><img src="${dogPic()}" alt="" class="avatar big"><div><h2>איך היה הטיול?</h2>
      <div class="muted">${hm(new Date(w.start))} · ${w.duration} דק׳ ${w.pee ? '· 💧' : ''}${w.poop ? ' 💩' : ''}</div></div></div>
    <label>הערות<textarea name="notes" rows="3" placeholder="פגשה את רקסי, משכה ברצועה..." >${esc(w.notes)}</textarea></label>
    <details class="more"><summary>עריכת פרטים</summary>
      ${peePoop(w)}
      <label>משך (דקות)<input type="number" name="duration" min="1" max="600" value="${w.duration}" inputmode="numeric"></label>
      <div class="lbl">סוג טיול</div>${slotChips(w.slot)}
      <div class="lbl">מי הוציא/ה</div>${whoChips(w.by)}
    </details>`,
    d => {
      store.update('walks', w.id, { notes: d.notes.trim(), pee: d.pee, poop: d.poop, duration: +d.duration || w.duration, end: w.start + (+d.duration || w.duration) * 60000, slot: d.slot ?? w.slot, by: d.by || w.by });
      toast('הטיול נשמר 🐾');
    }, { cancelText: 'דילוג' });
  setTimeout(() => f.querySelector('textarea')?.focus(), 50);
}

// טיול ידני / עריכה
function editWalk(w) {
  const isNew = !S.walks.some(x => x.id === w.id);
  const start = new Date(w.start || Date.now());
  const f = openDialog(`
    <h2>${isNew ? 'הוספת טיול' : `טיול · ${fmtDay(w.day)}`}</h2>
    ${peePoop(w)}
    <div class="row">
      <label>שעת יציאה<input type="time" name="time" value="${hm(start)}" required></label>
      <label>משך (דקות)<input type="number" name="duration" min="1" max="600" value="${w.duration || 20}" inputmode="numeric" required></label>
    </div>
    <label>הערות<textarea name="notes" rows="2">${esc(w.notes)}</textarea></label>
    <div class="lbl">סוג טיול</div>${slotChips(w.slot)}
    <div class="lbl">מי הוציא/ה</div>${whoChips(w.by || me())}
    <label>תאריך<input type="date" name="day" value="${w.day || dayKey(start)}" required></label>
    ${isNew ? '' : `<button type="button" class="danger small" id="del">מחיקת הטיול</button>`}`,
    d => {
      const st = atTime(dayDate(d.day), d.time).getTime();
      store.add('walks', { ...w, dogId: dogOf(w), day: d.day, slot: d.slot || '', start: st, end: st + d.duration * 60000, duration: +d.duration, by: d.by || me(), notes: d.notes.trim(), pee: d.pee, poop: d.poop });
    });
  f.querySelector('#del')?.addEventListener('click', () => { if (confirmInline('למחוק את הטיול?')) { store.remove('walks', w.id); $('#dlg').close(); } });
}

// האכלה / היגיינה: שעה (ניתנת לשינוי) והערות
function editEvent(e, justLogged = false) {
  const T = EVENT_TYPES[evType(e)];
  const f = openDialog(`
    <h2>${T.icon} ${justLogged ? T.done : T.label}</h2>
    <div class="row">
      <label>שעה<input type="time" name="time" value="${hm(new Date(e.at))}" required></label>
      <label>תאריך<input type="date" name="day" value="${e.day}" required></label>
    </div>
    <label>הערות<textarea name="notes" rows="2" placeholder="${evType(e) === 'food' ? 'כמה אכלה, איזה אוכל...' : ''}">${esc(e.notes)}</textarea></label>
    <div class="lbl">מי</div>${whoChips(e.by || me())}
    <button type="button" class="danger small" id="del">מחיקה</button>`,
    d => store.add('feeds', { ...e, day: d.day, at: atTime(dayDate(d.day), d.time).getTime(), notes: d.notes.trim(), by: d.by || e.by }),
    { cancelText: justLogged ? 'סגירה' : 'ביטול' });
  f.querySelector('#del').addEventListener('click', () => { store.remove('feeds', e.id); $('#dlg').close(); toast('נמחק'); });
}

function editMed(m = { id: uid(), times: ['08:00'], repeat: 'daily' }) {
  const isNew = !S.meds.some(x => x.id === m.id);
  const r = m.repeat || 'daily';
  const f = openDialog(`
    <h2>${isNew ? 'תרופה חדשה' : 'עריכת תרופה'}</h2>
    <label>שם התרופה<input name="name" value="${esc(m.name)}" required placeholder="למשל: נקסגארד"></label>
    <label>מינון<input name="dose" value="${esc(m.dose)}" placeholder="למשל: חצי כדור עם האוכל"></label>
    <label>באיזו תדירות
      <select name="repeat">
        ${[['daily', 'כל יום'], ['interval', 'כל כמה ימים'], ['weekly', 'כל שבוע'], ['monthly', 'כל חודש'], ['once', 'פעם אחת']].map(([v, t]) => `<option value="${v}" ${v === r ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
    <label class="every" ${r === 'interval' ? '' : 'hidden'}>כל כמה ימים<input type="number" name="every" min="2" max="365" value="${m.every || 2}" inputmode="numeric"></label>
    <label>שעות (מופרדות בפסיק)<input name="times" value="${esc((m.times || []).join(', '))}" placeholder="08:00, 20:00" pattern="\\s*\\d{1,2}:\\d{2}(\\s*,\\s*\\d{1,2}:\\d{2})*\\s*" required></label>
    <div class="row">
      <label>מתאריך<input type="date" name="start" value="${m.start || dayKey()}"></label>
      <label>עד (לא חובה)<input type="date" name="end" value="${m.end || ''}"></label>
    </div>
    <label>הערות<textarea name="notes" rows="2">${esc(m.notes)}</textarea></label>
    <label class="check"><input type="checkbox" name="paused" ${m.paused ? 'checked' : ''}> מושהית</label>
    <p class="muted small">🔔 תזכורת בשעה שנקבעה, וחוזרת כל ${S.settings.medNag} דק׳ עד שמסמנים "ניתן".</p>
    ${isNew ? '' : `<button type="button" class="danger small" id="del">מחיקת התרופה</button>`}`,
    d => {
      const times = d.times.split(',').map(t => t.trim()).filter(Boolean).map(t => t.padStart(5, '0')).sort();
      store.add('meds', { ...m, dogId: dogOf(m), name: d.name.trim(), dose: d.dose.trim(), repeat: d.repeat, every: +d.every || 2, times, start: d.start || dayKey(), end: d.end, notes: d.notes.trim(), paused: d.paused });
    });
  f.querySelector('select[name=repeat]').addEventListener('change', e => f.querySelector('.every').hidden = e.target.value !== 'interval');
  f.querySelector('#del')?.addEventListener('click', () => { if (confirmInline('למחוק את התרופה?')) { store.remove('meds', m.id); $('#dlg').close(); } });
}

function pickMe() {
  openDialog(`<h2>מי את/ה?</h2><p class="muted">כך נדע למי לשלוח תזכורות ומי רשם/ה מה.</p>${whoChips(me(), 'me')}`,
    d => { if (d.me) localStorage.setItem('dog-me', d.me); render(); });
}
function pickDog() {
  openDialog(`<h2>איזה כלב?</h2><div class="who">${dogs().map(d => `<label class="chipradio"><input type="radio" name="dog" value="${d.id}" ${d.id === dog().id ? 'checked' : ''}><span><img src="${dogPic(d)}" class="mav tiny" alt="">${esc(d.name)}</span></label>`).join('')}</div>`,
    d => { localStorage.setItem('dog-current', d.dog); render(); }, { okText: 'בחירה' });
}

// תמונה: חיתוך לריבוע והקטנה ל-256 פיקסלים כדי שתסתנכרן מהר
function pickPhoto(cb) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = () => {
    const file = inp.files[0]; if (!file) return;
    const img = new Image();
    img.onload = () => {
      const s = Math.min(img.width, img.height), c = document.createElement('canvas');
      c.width = c.height = 256;
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 256, 256);
      URL.revokeObjectURL(img.src);
      cb(c.toDataURL('image/jpeg', 0.8));
    };
    img.src = URL.createObjectURL(file);
  };
  inp.click();
}

// ---------- walk screen ----------
const RING = 2 * Math.PI * 140;
function renderWalk() {
  const el = $('#walkView'), w = activeWalk();
  if (!walkOpen || !w) { el.hidden = true; document.body.classList.remove('locked'); return; }
  document.body.classList.add('locked');
  el.hidden = false;
  el.innerHTML = `
    <div class="wv-top">
      <button class="round sm" data-act="closeWalk" aria-label="חזרה">›</button>
      <div class="wv-title"><img src="${dogPic()}" alt="" class="avatar">${esc(dog().name)} בטיול</div>
      <button class="round sm" data-act="cancelWalk" aria-label="ביטול הטיול">✕</button>
    </div>
    <div class="wv-ring">
      <svg viewBox="0 0 300 300"><circle cx="150" cy="150" r="140" class="track"/><circle cx="150" cy="150" r="140" class="prog" id="wvProg" stroke-dasharray="${RING}" transform="rotate(-90 150 150)"/></svg>
      <div class="wv-center">
        <div class="wv-sub">🦮 ${hm(new Date(w.start))}</div>
        <div class="wv-time" id="wvTime">${clock(Date.now() - w.start)}</div>
        <div class="wv-sub">${esc(w.by || '')}</div>
      </div>
    </div>
    <div class="wv-buttons">
      <button class="round big ${w.pee ? 'on' : ''}" data-toggle="pee"><span>💧</span>פיפי${w.peeAt ? `<small>${hm(new Date(w.peeAt))}</small>` : ''}</button>
      <button class="round big ${w.poop ? 'on' : ''}" data-toggle="poop"><span>💩</span>קקי${w.poopAt ? `<small>${hm(new Date(w.poopAt))}</small>` : ''}</button>
    </div>
    <button class="primary wv-end" data-act="endWalk">סיימנו טיול</button>`;
  tickWalk();
}
function tickWalk() {
  const w = activeWalk(); if (!walkOpen || !w) return;
  const ms = Date.now() - w.start, goal = (S.settings.walkGoal || 30) * 60000;
  const t = $('#wvTime'), p = $('#wvProg');
  if (t) t.textContent = clock(ms);
  if (p) { p.style.strokeDashoffset = RING * (1 - Math.min(1, ms / goal)); p.classList.toggle('done', ms >= goal); }
}

// ---------- views ----------
const PHOTOS = [
  { src: 'img/field.jpg', pos: '30% 35%' },
  { src: 'img/tree.jpg', pos: '50% 62%' },
  { src: 'img/walk1.jpg', pos: '70% 0%' }
];
function greeting() {
  const h = new Date().getHours();
  const part = h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
  return `${part} מ${esc(dog().name)}!`;
}
const emptyPic = msg => `<div class="empty"><img src="${dogPic()}" alt=""><p>${msg}</p></div>`;

function viewToday() {
  const k = dayKey(), aw = activeWalk(), d = dog();
  const ph = d.id === 'nessi' ? PHOTOS[Math.floor(Date.now() / 864e5) % PHOTOS.length] : d.photo ? { src: d.photo, pos: '50% 40%' } : null;
  const done = mine(S.walks).filter(w => w.end);
  const last = [...done].sort((a, b) => b.end - a.end)[0];
  const today = done.filter(w => w.day === k);
  const lastFood = lastEvent('food'), foodToday = mine(S.feeds).filter(e => evType(e) === 'food' && e.day === k).length;
  return `
  ${ph ? `<div class="photo" style="background-image:url(${ph.src});background-position:${ph.pos}">
    <div class="photo-cap"><img src="${dogPic()}" alt="" class="avatar big">${greeting()}</div></div>`
    : `<div class="hello"><img src="${dogPic()}" alt="" class="avatar big">${greeting()}</div>`}
  ${aw ? `<button class="walkbar" data-act="openWalk"><span>🦮 בטיול עכשיו · ${esc(aw.by)}</span><b data-timer="${aw.start}">${clock(Date.now() - aw.start)}</b></button>`
    : `<button class="primary go" data-act="startWalk">🦮 יוצאים לטיול</button>`}
  <div class="muted small center lastline">${last ? `טיול אחרון ${ago(last.end)} (${esc(last.by)}, ${last.duration} דק׳)` : 'עוד לא נרשמו טיולים'} · היום ${today.length} טיולים</div>

  <h2>🍖 אוכל</h2>
  <button class="bigaction" data-log="food"><span class="ti">🍖</span><span class="grow"><b>האכלתי</b><small>${lastFood ? `אחרונה ${ago(lastFood.at)} · היום ${foodToday} פעמים` : 'עוד לא נרשמה האכלה'}</small></span><span class="plus">+</span></button>

  <h2>💊 תרופות</h2>
  ${medsList(k) || `<p class="muted small card">אין תרופות להיום. מוסיפים תרופה בהגדרות ← תרופות.</p>`}

  <h2>📅 תורנות טיולים היום</h2>
  <section class="card list">
    ${S.settings.slots.map(s => {
      const who = assigneeFor(k, s.id), w = slotWalk(k, s.id);
      const late = !w && atTime(new Date(), s.time) < Date.now() - 30 * 60000;
      return `<div class="item ${w ? 'done' : late ? 'late' : ''}">
        <div class="when"><b>${esc(s.label)}</b><span>${s.time}</span></div>
        <div class="grow">
          <select data-assign="${s.id}" aria-label="אחראי/ת">${memberOptions(who)}</select>
          ${w ? `<div class="muted small">✔️ ${esc(w.by)} · ${w.end ? `${w.duration} דק׳` : 'בטיול עכשיו'}${w.pee ? ' 💧' : ''}${w.poop ? ' 💩' : ''}</div>` : late ? `<div class="warn small">עוד לא יצאו</div>` : ''}
        </div>
        ${w ? (w.end ? `<button class="icon" data-editwalk="${w.id}" aria-label="עריכה">✏️</button>` : '')
          : who !== me() && me() ? `<button class="small ghost" data-take="${s.id}">אני אוציא</button>` : ''}
      </div>`;
    }).join('')}
  </section>`;
}

function medsList(k) {
  const due = medsDue(k);
  if (!due.length) return '';
  return `<section class="card list">
    ${due.map(({ med, time, log }) => `<div class="item ${log ? 'done' : atTime(new Date(), time) < Date.now() ? 'late' : ''}">
      <div class="when"><b>💊</b><span>${time}</span></div>
      <div class="grow"><b>${esc(med.name)}</b> <span class="muted">${esc(med.dose)}</span>
        ${log ? `<div class="muted small">✔️ ${esc(log.by)} נתן/ה ב-${hm(new Date(log.at))}</div>` : ''}</div>
      ${log ? `<button class="link small" data-undomed="${log.id}">ביטול</button>` : `<button class="small primary" data-givemed="${med.id}|${time}">ניתן</button>`}
    </div>`).join('')}
  </section>`;
}

function viewCare() {
  const btn = type => { const T = EVENT_TYPES[type], l = lastEvent(type); return `<button class="bigaction care" data-log="${type}"><span class="ti">${T.icon}</span><span class="grow"><b>${T.label}</b><small>${l ? `אחרון ${ago(l.at)} · ${esc(l.by)}` : 'עוד לא נרשם'}</small></span><span class="plus">+</span></button>`; };
  const hist = mine(S.feeds).filter(e => evType(e) !== 'food').sort((a, b) => b.at - a.at).slice(0, 60);
  return `<h2>🪮 טיפוח</h2>
  <div class="carelist">${btn('teeth')}${btn('bath')}${btn('brush')}</div>
  <h3>היסטוריה</h3>
  ${hist.length ? `<section class="card list">${hist.map(e => `<div class="item" data-editev="${e.id}"><div class="when"><b>${EVENT_TYPES[evType(e)].icon}</b><span>${hm(new Date(e.at))}</span></div>
    <div class="grow"><b>${EVENT_TYPES[evType(e)].label}</b> <span class="muted small">${fmtDay(e.day)} · ${esc(e.by)}</span>${e.notes ? `<div class="muted small">${esc(e.notes)}</div>` : ''}</div></div>`).join('')}</section>`
    : emptyPic('לחיצה אחת על כפתור רושמת את הטיפול עם השעה.')}`;
}

function viewLog() {
  const walks = mine(S.walks).filter(w => w.end), events = mine(S.feeds);
  const weekAgo = Date.now() - 7 * 864e5, week = walks.filter(w => w.start > weekAgo);
  const per = {};
  week.forEach(w => { const p = per[w.by || '?'] ||= { n: 0, m: 0 }; p.n++; p.m += w.duration || 0; });
  const items = [
    ...walks.map(w => ({ t: w.start, day: w.day, html: `<div class="item" data-editwalk="${w.id}"><div class="when"><b>🦮</b><span>${hm(new Date(w.start))}</span></div>
      <div class="grow"><b>טיול ${w.duration} דק׳</b> ${w.pee ? '💧' : ''}${w.poop ? '💩' : ''} <span class="muted small">${esc(w.by)}</span>${w.notes ? `<div class="muted small">${esc(w.notes)}</div>` : ''}</div></div>` })),
    ...events.map(e => ({ t: e.at, day: e.day, html: `<div class="item" data-editev="${e.id}"><div class="when"><b>${EVENT_TYPES[evType(e)].icon}</b><span>${hm(new Date(e.at))}</span></div>
      <div class="grow"><b>${EVENT_TYPES[evType(e)].label}</b> <span class="muted small">${esc(e.by)}</span>${e.notes ? `<div class="muted small">${esc(e.notes)}</div>` : ''}</div></div>` })),
    ...S.medlog.filter(l => S.meds.some(m => m.id === l.medId && dogOf(m) === dog().id)).map(l => ({ t: l.at, day: l.day, html: `<div class="item"><div class="when"><b>💊</b><span>${hm(new Date(l.at))}</span></div>
      <div class="grow"><b>${esc(S.meds.find(m => m.id === l.medId)?.name)}</b> <span class="muted small">${esc(l.by)}</span></div></div>` }))
  ].sort((a, b) => b.t - a.t).slice(0, 300);
  const byDay = {};
  items.forEach(i => (byDay[i.day] ||= []).push(i.html));
  return `
  <div class="row between"><h2>יומן</h2><button class="primary small" data-act="addWalk">+ טיול ידני</button></div>
  <section class="card">
    <b>7 ימים אחרונים:</b> ${week.length} טיולים, ממוצע ${week.length ? Math.round(week.reduce((s, w) => s + w.duration, 0) / week.length) : 0} דק׳
    <div class="bars">${Object.entries(per).sort((a, b) => b[1].n - a[1].n).map(([who, p]) =>
      `<div class="bar"><span>${esc(who)}</span><i style="width:${Math.round(100 * p.n / week.length)}%"></i><span>${p.n} · ${p.m} דק׳</span></div>`).join('')}</div>
  </section>
  ${Object.entries(byDay).map(([day, list]) => `<h3>${fmtDay(day)}</h3><section class="card list">${list.join('')}</section>`).join('') || emptyPic('עוד אין רישומים. התחילו בכפתור "יוצאים לטיול".')}`;
}

function setMeds() {
  const list = mine(S.meds);
  return `
  <button class="primary wide" data-act="addMed">+ הוספת תרופה</button>
  <section class="card list" style="margin-top:10px">
    ${list.map(m => { const nd = nextDue(m); return `<div class="item ${m.paused || !nd ? 'dim' : ''}" data-editmed="${m.id}">
      <div class="when"><b>💊</b></div>
      <div class="grow"><b>${esc(m.name)}</b> <span class="muted">${esc(m.dose)}</span>
        <div class="muted small">🔁 ${repeatText(m)} · ${(m.times || []).join(', ')}${m.paused ? ' · מושהית' : nd && nd !== dayKey() ? ` · הבא: ${fmtDay(nd)}` : ''}</div>
        ${m.notes ? `<div class="muted small">${esc(m.notes)}</div>` : ''}</div>
      <span class="muted">‹</span></div>`; }).join('') || emptyPic('אין תרופות. הוסיפו תרופה ונזכיר לתת אותה בזמן, כל יום, כל שבוע או כל חודש.')}
  </section>`;
}

const SET_PAGES = {
  meds: ['💊', 'תרופות'], users: ['👥', 'משתמשים'], dogs: ['🐕', 'כלבים'], rota: ['📅', 'תורנויות וזמני טיול'],
  reminders: ['🔔', 'תזכורות'], device: ['📱', 'המכשיר הזה'], sync: ['👨‍👩‍👧', 'סנכרון משפחתי']
};
function viewSettings() {
  if (!setPage) return `<h2>הגדרות</h2><section class="card list menu">
    ${Object.entries(SET_PAGES).map(([k, [i, t]]) => `<button class="item" data-setpage="${k}"><span class="mi">${i}</span><span class="grow">${t}</span><span class="muted">‹</span></button>`).join('')}
    </section><p class="muted small center">יומן הכלבה · גרסה 0.5</p>`;
  const [i, t] = SET_PAGES[setPage];
  return `<button class="link back" data-setpage="">› הגדרות</button><h2>${i} ${t}</h2>` + ({ meds: setMeds, users: setUsers, dogs: setDogs, rota: setRota, reminders: setReminders, device: setDevice, sync: setSync }[setPage])();
}
const setUsers = () => `<section class="card list">
  ${S.settings.members.map((m, i) => `<div class="item">${avatar(m)}<b class="grow">${esc(m)}${m === me() ? ' <span class="muted small">(אני)</span>' : ''}</b>
    <button class="small ghost" data-userphoto="${i}">📷 תמונה</button><button class="icon" data-deluser="${i}" aria-label="מחיקה">🗑️</button></div>`).join('')}
  </section>
  <form class="card row" id="addUser"><input name="name" placeholder="שם משתמש חדש" required><button class="primary small">הוספה</button></form>`;
const setDogs = () => `<section class="card list">
  ${dogs().map(d => `<div class="item"><img src="${dogPic(d)}" class="mav" alt="">
    <input class="grow" value="${esc(d.name)}" data-dogname="${d.id}" aria-label="שם">
    <button class="small ghost" data-dogphoto="${d.id}">📷</button>
    ${dogs().length > 1 ? `<button class="icon" data-deldog="${d.id}" aria-label="מחיקה">🗑️</button>` : ''}</div>`).join('')}
  </section>
  <form class="card row" id="addDog"><input name="name" placeholder="שם כלב/ה נוסף/ת" required><button class="primary small">הוספה</button></form>
  ${dogs().length > 1 ? `<p class="muted small">מחליפים כלב בלחיצה על התמונה שלמעלה.</p>` : ''}`;
function setRota() {
  const st = S.settings, rota = st.rotas?.[dog().id] || (dog().id === firstDogId() ? st.rota : {}) || {};
  return `<form class="card" id="slotForm">
    <h3>זמני טיול קבועים</h3>
    ${st.slots.map((s, i) => `<div class="row slot"><input name="sl_${i}" value="${esc(s.label)}" aria-label="שם"><input type="time" name="st_${i}" value="${s.time}" aria-label="שעה"><button type="button" class="icon" data-delslot="${i}" aria-label="מחיקה">🗑️</button></div>`).join('')}
    <button type="button" class="link" data-act="addSlot">+ זמן טיול</button>
    <button class="primary wide">שמירת זמנים</button>
  </form>
  <h3>תורנות קבועה לפי ימים${dogs().length > 1 ? ` (${esc(dog().name)})` : ''}</h3>
  <p class="muted small">ברירת המחדל לכל שבוע. אפשר לשנות טיול מסוים במסך "היום".</p>
  <section class="card rota"><table>
    <tr><th></th>${st.slots.map(s => `<th>${esc(s.label)}</th>`).join('')}</tr>
    ${WEEKDAYS.map((d, wd) => `<tr><th>${d}</th>${st.slots.map(s => `<td><select data-rota="${wd}|${s.id}">${memberOptions(rota?.[wd]?.[s.id], '—')}</select></td>`).join('')}</tr>`).join('')}
  </table></section>`;
}
const setReminders = () => `<form class="card" id="remForm">
  <label>תזכורת לתורן/ית כמה דקות לפני הטיול<input type="number" name="remindBefore" min="0" max="120" value="${S.settings.remindBefore}" inputmode="numeric"></label>
  <label>תזכורת חוזרת לתרופה כל (דקות)<input type="number" name="medNag" min="5" max="240" value="${S.settings.medNag}" inputmode="numeric"></label>
  <label>יעד אורך טיול (דקות, לטבעת בשעון)<input type="number" name="walkGoal" min="5" max="240" value="${S.settings.walkGoal}" inputmode="numeric"></label>
  <button class="primary wide">שמירה</button></form>`;
function setDevice() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  return `<section class="card">
    <div class="row between"><span>אני: <b>${esc(me()) || 'לא נבחר'}</b></span><button class="small ghost" data-act="pickMe">שינוי</button></div>
    <div class="row between"><span>התראות: <b>${{ granted: 'פעילות ✔️', denied: 'חסומות בהגדרות הטלפון', default: 'כבויות', unsupported: 'לא נתמכות (באייפון: רק מהאייקון שהותקן)' }[perm]}</b></span>
      ${perm === 'default' ? '<button class="small primary" data-act="enableNotif">הפעלה</button>' : perm === 'granted' ? '<button class="small ghost" data-act="testNotif">בדיקה</button>' : ''}</div>
  </section>`;
}
function setSync() {
  const fid = getFamilyId();
  return `<section class="card">
    ${!cloudAvailable() ? `<p class="muted">הסנכרון לא הוגדר. הנתונים נשמרים רק במכשיר הזה.</p>`
    : store.mode === 'cloud' ? `<p>✔️ מחובר/ת למשפחה. כל שינוי מופיע אצל כולם.</p>
      <p>קוד המשפחה: <b class="code">${esc(fid)}</b></p>
      <div class="row"><button class="small primary" data-act="shareFamily">שליחת הזמנה</button><button class="small ghost" data-act="leaveFamily">התנתקות</button></div>`
    : `<p class="muted">${esc(store.error || 'כרגע הנתונים רק במכשיר הזה.')}</p>
      <button class="primary wide" data-act="createFamily">יצירת משפחה חדשה (הנתונים מכאן יעלו)</button>
      <div class="row"><input id="joinCode" placeholder="קוד משפחה שקיבלתם" autocomplete="off"><button class="small" data-act="joinFamily">הצטרפות</button></div>`}
  </section>`;
}

const VIEWS = { today: viewToday, care: viewCare, log: viewLog, settings: viewSettings };

function render() {
  if (!S) return;
  const a = document.activeElement;
  if (a && a.closest?.('#view form, #view input:not([type=file])') && a.tagName !== 'BUTTON') return; // לא לדרוס הקלדה
  if (!VIEWS[tab]) tab = 'today';
  document.title = `יומן ${dog().name}`;
  $('#title').innerHTML = `<img src="${dogPic()}" alt="" class="avatar">${esc(dog().name)}${dogs().length > 1 ? ' <small>▾</small>' : ''}`;
  $('#whoami').innerHTML = me() ? `${avatar(me(), 'tiny')}${esc(me())}` : '👤 מי את/ה?';
  $('#view').innerHTML = VIEWS[tab]();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  if (walkOpen) renderWalk();
}

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button, [data-editwalk], [data-editev], [data-editmed], #title');
  if (!t || t.closest('dialog')) return;
  const d = t.dataset;
  if (t.id === 'title') return dogs().length > 1 && pickDog();
  if (t.id === 'whoami') return pickMe();
  if (d.tab) { tab = d.tab; setPage = ''; sessionStorage.setItem('dog-tab', tab); render(); scrollTo(0, 0); return; }
  if (d.setpage !== undefined) { setPage = d.setpage; render(); scrollTo(0, 0); return; }
  if (d.toggle) return actions.toggle(d.toggle);
  if (d.log) return actions.logEvent(d.log);
  if (d.act) {
    const a = d.act;
    if (actions[a]) return actions[a]();
    if (a === 'addWalk') return editWalk({ id: uid(), dogId: dog().id, by: me(), slot: guessSlot() });
    if (a === 'addMed') return editMed({ id: uid(), dogId: dog().id, times: ['08:00'], repeat: 'daily' });
    if (a === 'pickMe') return pickMe();
    if (a === 'enableNotif') return Notification.requestPermission().then(render);
    if (a === 'testNotif') return notify('בדיקה', 'ככה תיראה תזכורת 🐕', 'test');
    if (a === 'addSlot') return store.setSettings({ slots: [...S.settings.slots, { id: uid(), label: 'טיול', time: '16:00' }] });
    if (a === 'createFamily') { const c = newFamilyCode(); localStorage.setItem('dog-family-new', c); setFamilyId(c); return location.reload(); }
    if (a === 'joinFamily') { const c = $('#joinCode').value.trim().toLowerCase(); if (!c) return toast('הזינו קוד'); setFamilyId(c); return location.reload(); }
    if (a === 'leaveFamily') { if (confirmInline('להתנתק מהמשפחה במכשיר הזה?')) { setFamilyId(null); localStorage.removeItem('dog-family-ok'); location.reload(); } return; }
    if (a === 'shareFamily') return shareInvite();
  }
  if (d.delslot) { const sl = [...S.settings.slots]; sl.splice(+d.delslot, 1); return store.setSettings({ slots: sl }); }
  if (d.take) return actions.assign(dayKey(), d.take, me());
  if (d.givemed) { const [id, time] = d.givemed.split('|'); return actions.giveMed(id, time); }
  if (d.undomed) return actions.undoMed(d.undomed);
  if (d.editwalk) return editWalk(S.walks.find(w => w.id === d.editwalk));
  if (d.editev) return editEvent(S.feeds.find(x => x.id === d.editev));
  if (d.editmed) return editMed(S.meds.find(m => m.id === d.editmed));
  if (d.userphoto) { const m = S.settings.members[+d.userphoto]; return pickPhoto(url => store.setSettings({ memberPhotos: { ...(S.settings.memberPhotos || {}), [m]: url } })); }
  if (d.deluser) {
    const m = S.settings.members[+d.deluser];
    if (S.settings.members.length > 1 && confirmInline(`להסיר את ${m}? ההיסטוריה שלו/ה נשארת.`)) store.setSettings({ members: S.settings.members.filter(x => x !== m) });
    return;
  }
  if (d.dogphoto) return pickPhoto(url => store.setSettings({ dogs: dogs().map(x => x.id === d.dogphoto ? { ...x, photo: url } : x) }));
  if (d.deldog) {
    const x = dogs().find(y => y.id === d.deldog);
    if (confirmInline(`להסיר את ${x.name}? הרישומים שלו/ה יוסתרו.`)) { store.setSettings({ dogs: dogs().filter(y => y.id !== d.deldog) }); if (dog().id === d.deldog) localStorage.removeItem('dog-current'); }
  }
});

document.addEventListener('change', e => {
  const d = e.target.dataset;
  if (d.assign !== undefined) actions.assign(dayKey(), d.assign, e.target.value);
  if (d.rota) {
    const [wd, slot] = d.rota.split('|');
    const cur = S.settings.rotas?.[dog().id] || (dog().id === firstDogId() ? S.settings.rota : {}) || {};
    const rota = structuredClone(cur);
    (rota[wd] ||= {})[slot] = e.target.value;
    store.setSettings({ rotas: { ...(S.settings.rotas || {}), [dog().id]: rota } });
  }
  if (d.dogname) { const v = e.target.value.trim(); if (v) { e.target.blur(); store.setSettings({ dogs: dogs().map(x => x.id === d.dogname ? { ...x, name: v } : x) }); } }
});

document.addEventListener('submit', e => {
  const id = e.target.id, f = Object.fromEntries(new FormData(e.target));
  if (!['slotForm', 'remForm', 'addUser', 'addDog'].includes(id)) return;
  e.preventDefault(); document.activeElement?.blur();
  if (id === 'slotForm') {
    const slots = S.settings.slots.map((s, i) => ({ ...s, label: f[`sl_${i}`] || s.label, time: f[`st_${i}`] || s.time })).sort((a, b) => a.time.localeCompare(b.time));
    store.setSettings({ slots });
  }
  if (id === 'remForm') store.setSettings({ remindBefore: +f.remindBefore || 0, medNag: Math.max(5, +f.medNag || 30), walkGoal: Math.max(5, +f.walkGoal || 30) });
  if (id === 'addUser') { const n = f.name.trim(); if (n && !S.settings.members.includes(n)) store.setSettings({ members: [...S.settings.members, n] }); }
  if (id === 'addDog') { const n = f.name.trim(); if (n) store.setSettings({ dogs: [...dogs(), { id: uid(), name: n, photo: '' }] }); }
  toast('נשמר');
});

async function shareInvite() {
  const url = `${location.origin}${location.pathname}?join=${getFamilyId()}`;
  const text = `הצטרפו ליומן של ${dog().name}: ${url}`;
  if (navigator.share) { try { await navigator.share({ title: 'יומן הכלבה', text, url }); } catch { } }
  else { await navigator.clipboard?.writeText(text); toast('הקישור הועתק'); }
}

// ---------- reminders ----------
async function notify(title, body, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') { toast(`🔔 ${body}`); return; }
  const reg = await navigator.serviceWorker?.getRegistration();
  const opts = { body, tag, renotify: true, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'he', dir: 'rtl', vibrate: [200, 100, 200] };
  if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
}
const once = (key, fn) => { const k = `dog-n-${key}`; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); fn(); };
let lastAssign = null;

function checkReminders() {
  if (!S) return;
  const k = dayKey(), now = Date.now(), iam = me(), cur = localStorage.getItem('dog-current');
  for (const dd of dogs()) {
    localStorage.setItem('dog-current', dd.id); // הערכה לכל כלב
    const name = dd.name;
    for (const s of S.settings.slots) {
      const at = atTime(new Date(), s.time).getTime(), who = assigneeFor(k, s.id);
      if (slotWalk(k, s.id)) continue;
      if (who && who === iam && now >= at - S.settings.remindBefore * 60000 && now < at + 60 * 60000)
        once(`walk-${dd.id}-${k}-${s.id}`, () => notify(`תורך להוציא את ${name} 🦮`, `טיול ${s.label} בשעה ${s.time}`, `walk-${s.id}`));
      if (now >= at + 45 * 60000 && now < at + 3 * 3600000)
        once(`late-${dd.id}-${k}-${s.id}`, () => notify(`טיול ה${s.label} של ${name} עוד לא סומן`, who ? `${who} אחראי/ת. מישהו הוציא?` : 'אף אחד לא אחראי. מישהו יכול לצאת?', `late-${s.id}`));
    }
    const nag = (S.settings.medNag || 30) * 60000;
    for (const { med, time, log } of medsDue(k)) {
      const at = atTime(new Date(), time).getTime();
      if (log || now < at || now > at + 4 * 3600000) continue;
      const n = Math.floor((now - at) / nag);
      once(`med-${k}-${med.id}-${time}-${n}`, () => notify(`${n ? 'תזכורת: ' : ''}הגיע זמן ${med.name} 💊`, `${name}: ${med.dose || ''} (${time})`.trim(), `med-${med.id}`));
    }
  }
  cur ? localStorage.setItem('dog-current', cur) : localStorage.removeItem('dog-current');
  // עדכון: מישהו אחר העביר אליי טיול
  const now_ = new Map(S.settings.slots.map(s => [s.id, assigneeFor(k, s.id)]));
  if (lastAssign && iam) for (const [slot, who] of now_) {
    const a = S.assign.find(x => x.id === assignId(k, slot));
    if (who === iam && lastAssign.get(slot) !== iam && a && a.by !== iam) {
      const s = S.settings.slots.find(x => x.id === slot);
      notify('עדכון תורנות', `${a.by || 'מישהו'} העביר/ה אלייך את טיול ה${s.label} (${s.time})`, `assign-${slot}`);
    }
  }
  lastAssign = now_;
}

// ---------- boot ----------
(async () => {
  const join = new URLSearchParams(location.search).get('join');
  if (join && cloudAvailable() && join !== getFamilyId()) { setFamilyId(join); history.replaceState(null, '', location.pathname); }
  store = await createStore();
  store.onError = () => toast('שגיאת סנכרון, נסו שוב');
  if (store.error) toast(store.error);
  store.on(state => { S = state; render(); renderWalk(); checkReminders(); });
  if (!me()) pickMe();
  setInterval(() => {
    tickWalk();
    document.querySelectorAll('[data-timer]').forEach(el => el.textContent = clock(Date.now() - +el.dataset.timer));
  }, 1000);
  setInterval(checkReminders, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); checkReminders(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
