import { createStore, uid, cloudAvailable, getFamilyId, setFamilyId, newFamilyCode } from './store.js';

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const atTime = (date, t) => { const [h, m] = t.split(':').map(Number); const d = new Date(date); d.setHours(h, m, 0, 0); return d; };
const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const fmtDay = k => {
  const today = dayKey(), y = new Date(); y.setDate(y.getDate() - 1);
  if (k === today) return 'היום';
  if (k === dayKey(y)) return 'אתמול';
  const d = new Date(k + 'T12:00');
  return `יום ${WEEKDAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
};
const ago = ts => {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return 'עכשיו';
  if (m < 60) return `לפני ${m} דק׳`;
  const h = Math.floor(m / 60);
  return h < 24 ? `לפני ${h} ש׳${m % 60 ? ` ו-${m % 60} דק׳` : ''}` : `לפני ${Math.floor(h / 24)} ימים`;
};
const mins = (a, b) => Math.max(1, Math.round((b - a) / 60000));
const toast = msg => { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2500); };
const me = () => localStorage.getItem('dog-me') || '';

let store, S, tab = sessionStorage.getItem('dog-tab') || 'today';

// ---------- domain ----------
const activeWalk = () => S.walks.find(w => !w.end);
const walksOn = k => S.walks.filter(w => w.day === k);
function assigneeFor(k, slotId) {
  const a = S.assign.find(x => x.id === `${k}_${slotId}`);
  if (a && a.member) return a.member;
  const wd = new Date(k + 'T12:00').getDay();
  return S.settings.rota?.[wd]?.[slotId] || '';
}
const slotWalk = (k, slotId) => S.walks.find(w => w.day === k && w.slot === slotId);
function medsDue(k) {
  const out = [];
  for (const m of S.meds) {
    if (m.paused || (m.start && k < m.start) || (m.end && k > m.end)) continue;
    for (const t of m.times || []) {
      const log = S.medlog.find(l => l.medId === m.id && l.day === k && l.time === t);
      out.push({ med: m, time: t, log });
    }
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
const memberOptions = (sel, empty = '— לא נקבע —') =>
  `<option value="">${empty}</option>` + S.settings.members.map(m => `<option ${m === sel ? 'selected' : ''}>${esc(m)}</option>`).join('');

// ---------- actions ----------
const actions = {
  startWalk(slot = '') {
    if (activeWalk()) return toast('כבר יש טיול פעיל');
    const now = new Date();
    store.add('walks', { id: uid(), day: dayKey(now), start: now.getTime(), end: null, by: me(), slot, notes: '', pee: false, poop: false });
    toast('יצאתם לטיול 🦮');
  },
  endWalk() {
    const w = activeWalk(); if (!w) return;
    const end = Date.now();
    store.update('walks', w.id, { end, duration: mins(w.start, end) });
    editWalk({ ...w, end, duration: mins(w.start, end), by: w.by || me() }, 'איך היה הטיול?');
  },
  cancelWalk() { const w = activeWalk(); if (w && confirmInline('לבטל את הטיול הפעיל?')) store.remove('walks', w.id); },
  doneSlot(slot) { // סימון טיול שכבר קרה
    const s = S.settings.slots.find(x => x.id === slot);
    editWalk({ id: uid(), day: dayKey(), start: atTime(new Date(), s.time).getTime(), duration: 20, by: me(), slot, notes: '' });
  },
  assign(k, slot, member) {
    store.add('assign', { id: `${k}_${slot}`, member, by: me(), at: Date.now() });
    toast(member ? `${member} אחראי/ת על הטיול` : 'האחריות בוטלה');
  },
  takeSlot(k, slot) { actions.assign(k, slot, me()); },
  giveMed(medId, time) {
    store.add('medlog', { id: `${medId}_${dayKey()}_${time}`, medId, day: dayKey(), time, by: me(), at: Date.now() });
    toast('נרשם ✔️');
  },
  undoMed(id) { store.remove('medlog', id); },
  feed() { store.add('feeds', { id: uid(), day: dayKey(), at: Date.now(), by: me() }); toast('נרשמה האכלה 🍖'); },
};
const confirmInline = msg => window.confirm(msg);

// ---------- dialogs ----------
function openDialog(html, onSubmit) {
  const dlg = $('#dlg'), f = $('#dlgForm');
  f.innerHTML = html + `<div class="row end"><button value="cancel" formnovalidate class="ghost">ביטול</button><button value="ok" class="primary">שמירה</button></div>`;
  f.onsubmit = e => {
    if (e.submitter?.value !== 'ok') return;
    const data = Object.fromEntries(new FormData(f));
    f.querySelectorAll('input[type=checkbox]').forEach(c => data[c.name] = c.checked);
    onSubmit(data);
  };
  dlg.showModal();
  return f;
}

// שלב 1: בחירת סוג טיול
function chooseWalkType(onPick) {
  const dlg = $('#dlg'), f = $('#dlgForm');
  f.innerHTML = `<h2>איזה טיול?</h2>
    <div class="bigchoices">
      ${S.settings.slots.map(s => `<button type="button" class="bigchoice" data-pick="${s.id}"><b>${esc(s.label)}</b><span>${s.time}</span></button>`).join('')}
      <button type="button" class="bigchoice" data-pick=""><b>אחר</b><span>טיול נוסף</span></button>
    </div>
    <div class="row end"><button value="cancel" formnovalidate class="ghost">ביטול</button></div>`;
  f.onsubmit = null;
  f.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => onPick(b.dataset.pick)));
  dlg.showModal();
}

// טיול חדש: סוג ← פרטים
function addWalkFlow() {
  chooseWalkType(slot => {
    const now = new Date();
    editWalk({ id: uid(), day: dayKey(now), start: now.getTime(), duration: 20, by: me(), slot, notes: '' });
  });
}

// שלב 2: פיפי/קקי, הערות, שמירה (שעה, משך ומי הוציא בלחיצה על "פרטים")
function editWalk(w, title) {
  const isNew = !S.walks.some(x => x.id === w.id);
  const start = new Date(w.start || Date.now());
  const slot = S.settings.slots.find(s => s.id === w.slot);
  const by = w.by || me();
  const dur = w.duration || 20;
  title ||= isNew ? `טיול ${slot ? slot.label : 'אחר'}` : `טיול ${slot ? slot.label : ''} · ${fmtDay(w.day)}`;
  const f = openDialog(`
    <h2>${esc(title)}</h2>
    <div class="toggles">
      <label class="toggle"><input type="checkbox" name="pee" ${w.pee ? 'checked' : ''}><span>💧 פיפי</span></label>
      <label class="toggle"><input type="checkbox" name="poop" ${w.poop ? 'checked' : ''}><span>💩 קקי</span></label>
    </div>
    <div class="dur"><span>משך:</span>
      ${[10, 15, 20, 30, 45, 60].map(n => `<button type="button" class="durbtn ${n === dur ? 'on' : ''}" data-dur="${n}">${n}</button>`).join('')}
      <input type="number" name="duration" min="1" max="600" value="${dur}" inputmode="numeric" required aria-label="משך בדקות"><span>דק׳</span>
    </div>
    <label>הערות<textarea name="notes" rows="2" placeholder="פגשה את רקסי, משכה ברצועה...">${esc(w.notes)}</textarea></label>
    <div class="who">הוציא/ה: ${S.settings.members.map(m => `<label class="chipradio"><input type="radio" name="by" value="${esc(m)}" ${m === by ? 'checked' : ''}><span>${esc(m)}</span></label>`).join('')}</div>
    <details class="more">
      <summary>שעה, תאריך וסוג</summary>
      <label>שעת יציאה<input type="time" name="time" value="${hm(start)}" required></label>
      <label>תאריך<input type="date" name="day" value="${w.day || dayKey(start)}" required></label>
      <label>סוג טיול<select name="slot"><option value="">אחר</option>${S.settings.slots.map(s => `<option value="${s.id}" ${s.id === w.slot ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
    </details>
    ${isNew ? '' : `<button type="button" class="danger small" id="delWalk">מחיקת הטיול</button>`}`,
    d => {
      const st = atTime(new Date(d.day + 'T12:00'), d.time).getTime();
      store.add('walks', { ...w, day: d.day, slot: d.slot, start: st, end: st + d.duration * 60000, duration: Number(d.duration), by: d.by || by, notes: d.notes.trim(), pee: d.pee, poop: d.poop });
      toast('הטיול נשמר 🐾');
    });
  const durIn = f.querySelector('input[name=duration]');
  const syncDur = () => f.querySelectorAll('[data-dur]').forEach(b => b.classList.toggle('on', b.dataset.dur === durIn.value));
  f.querySelectorAll('[data-dur]').forEach(b => b.addEventListener('click', () => { durIn.value = b.dataset.dur; syncDur(); }));
  durIn.addEventListener('input', syncDur);
  f.querySelector('#delWalk')?.addEventListener('click', () => {
    if (confirmInline('למחוק את הטיול?')) { store.remove('walks', w.id); $('#dlg').close(); }
  });
}

function editMed(m = { id: uid(), times: ['08:00'] }) {
  const isNew = !S.meds.some(x => x.id === m.id);
  const f = openDialog(`
    <h2>${isNew ? 'תרופה חדשה' : 'עריכת תרופה'}</h2>
    <label>שם התרופה<input name="name" value="${esc(m.name)}" required placeholder="למשל: נקסגארד"></label>
    <label>מינון<input name="dose" value="${esc(m.dose)}" placeholder="למשל: חצי כדור עם האוכל"></label>
    <label>שעות מתן (מופרדות בפסיק)<input name="times" value="${esc((m.times || []).join(', '))}" placeholder="08:00, 20:00" pattern="\\s*\\d{1,2}:\\d{2}(\\s*,\\s*\\d{1,2}:\\d{2})*\\s*" required></label>
    <div class="row">
      <label>מתאריך<input type="date" name="start" value="${m.start || dayKey()}"></label>
      <label>עד תאריך (לא חובה)<input type="date" name="end" value="${m.end || ''}"></label>
    </div>
    <div class="dur"><span>משך:</span>
      ${[10, 15, 20, 30, 45, 60].map(n => `<button type="button" class="durbtn ${n === dur ? 'on' : ''}" data-dur="${n}">${n}</button>`).join('')}
      <input type="number" name="duration" min="1" max="600" value="${dur}" inputmode="numeric" required aria-label="משך בדקות"><span>דק׳</span>
    </div>
    <label>הערות<textarea name="notes" rows="2">${esc(m.notes)}</textarea></label>
    <label class="check"><input type="checkbox" name="paused" ${m.paused ? 'checked' : ''}> מושהית</label>
    ${isNew ? '' : `<button type="button" class="danger small" id="delMed">מחיקת התרופה</button>`}`,
    d => {
      const times = d.times.split(',').map(t => t.trim()).filter(Boolean).map(t => t.padStart(5, '0')).sort();
      store.add('meds', { ...m, name: d.name.trim(), dose: d.dose.trim(), times, start: d.start, end: d.end, notes: d.notes.trim(), paused: d.paused });
    });
  f.querySelector('#delMed')?.addEventListener('click', () => {
    if (confirmInline('למחוק את התרופה?')) { store.remove('meds', m.id); $('#dlg').close(); }
  });
}

function pickMe() {
  openDialog(`<h2>מי את/ה?</h2><p class="muted">כך נדע למי לשלוח תזכורות ומי רשם/ה מה.</p>
    <label><select name="me" required>${memberOptions(me(), 'בחרו')}</select></label>`,
    d => { localStorage.setItem('dog-me', d.me); render(); });
}

// ---------- views ----------
const PHOTOS = [
  { src: 'img/field.jpg', pos: '30% 35%' },
  { src: 'img/tree.jpg', pos: '50% 62%' },
  { src: 'img/walk1.jpg', pos: '60% 8%' }
];
function greeting() {
  const h = new Date().getHours(), n = esc(S.settings.dogName);
  const part = h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
  return `${part} מ${n}!`;
}
const emptyPic = msg => `<div class="empty"><img src="img/nessi.svg" alt=""><p>${msg}</p></div>`;
function viewToday() {
  const k = dayKey(), aw = activeWalk();
  const last = S.walks.filter(w => w.end).sort((a, b) => b.end - a.end)[0];
  const feeds = S.feeds.filter(f => f.day === k).sort((a, b) => b.at - a.at);
  const todays = walksOn(k).filter(w => w.end);
  const ph = PHOTOS[Math.floor(Date.now() / 864e5) % PHOTOS.length];
  return `
  <div class="photo" style="background-image:url(${ph.src});background-position:${ph.pos}">
    <div class="photo-cap"><img src="img/nessi.svg" alt="" class="avatar big">${greeting()}</div>
  </div>
  <section class="card hero">
    ${aw ? `
      <div class="big">🦮 בטיול עכשיו</div>
      <div class="muted">${esc(aw.by || '')} יצא/ה ב-${hm(new Date(aw.start))} · <span data-timer="${aw.start}">${mins(aw.start, Date.now())}</span> דק׳</div>
      <div class="row"><button class="primary grow" data-act="endWalk">חזרנו הביתה</button><button class="ghost" data-act="cancelWalk">ביטול</button></div>`
    : `
      <div class="big">${last ? `טיול אחרון ${ago(last.end)}` : 'עוד לא נרשמו טיולים'}</div>
      ${last ? `<div class="muted">${esc(last.by)} · ${last.duration} דק׳</div>` : ''}
      <button class="primary wide" data-act="startWalk">יוצאים לטיול עכשיו</button>`}
    <div class="stats"><span>היום: ${todays.length} טיולים · ${todays.reduce((s, w) => s + (w.duration || 0), 0)} דק׳</span>
    <span>🍖 ${feeds.length ? `${feeds.length} האכלות, אחרונה ${hm(new Date(feeds[0].at))}` : 'לא האכלנו היום'} <button class="link" data-act="feed">+ האכלה</button></span></div>
  </section>

  <h2>תורנות טיולים היום</h2>
  <section class="card list">
    ${S.settings.slots.map(s => {
      const who = assigneeFor(k, s.id), w = slotWalk(k, s.id);
      const late = !w && atTime(new Date(), s.time) < Date.now() - 30 * 60000;
      return `<div class="item ${w ? 'done' : late ? 'late' : ''}">
        <div class="when"><b>${esc(s.label)}</b><span>${s.time}</span></div>
        <div class="grow">
          <select data-assign="${s.id}" aria-label="אחראי/ת">${memberOptions(who)}</select>
          ${w ? `<div class="muted small">✔️ ${esc(w.by)} · ${w.end ? `${w.duration} דק׳` : 'בטיול עכשיו'}${w.notes ? ` · ${esc(w.notes)}` : ''}</div>`
            : late ? `<div class="warn small">עוד לא סומן</div>` : ''}
        </div>
        ${w ? (w.end ? `<button class="icon" data-editwalk="${w.id}" aria-label="עריכה">✏️</button>` : '')
          : `<div class="col">
              ${who !== me() && me() ? `<button class="small ghost" data-take="${s.id}">אני אוציא</button>` : ''}
              <button class="small" data-startslot="${s.id}">יוצאים</button>
              <button class="link small" data-doneslot="${s.id}">כבר יצאנו</button></div>`}
      </div>`;
    }).join('')}
  </section>

  ${medsToday(k)}`;
}

function medsToday(k) {
  const due = medsDue(k);
  if (!due.length) return '';
  return `<h2>תרופות היום</h2><section class="card list">
    ${due.map(({ med, time, log }) => `<div class="item ${log ? 'done' : atTime(new Date(), time) < Date.now() ? 'late' : ''}">
      <div class="when"><b>💊</b><span>${time}</span></div>
      <div class="grow"><b>${esc(med.name)}</b> <span class="muted">${esc(med.dose)}</span>
        ${log ? `<div class="muted small">✔️ ${esc(log.by)} נתן/ה ב-${hm(new Date(log.at))}</div>` : ''}</div>
      ${log ? `<button class="link small" data-undomed="${log.id}">ביטול</button>`
        : `<button class="small primary" data-givemed="${med.id}|${time}">ניתן</button>`}
    </div>`).join('')}
  </section>`;
}

function viewWalks() {
  const done = S.walks.filter(w => w.end).sort((a, b) => b.start - a.start);
  const weekAgo = Date.now() - 7 * 864e5;
  const week = done.filter(w => w.start > weekAgo);
  const per = {};
  week.forEach(w => { const p = per[w.by || '?'] ||= { n: 0, m: 0 }; p.n++; p.m += w.duration || 0; });
  const byDay = {};
  done.slice(0, 150).forEach(w => (byDay[w.day] ||= []).push(w));
  return `
  <div class="row between"><h2>טיולים</h2><button class="primary small" data-act="addWalk">+ הוספת טיול</button></div>
  <section class="card">
    <b>7 הימים האחרונים:</b> ${week.length} טיולים, ממוצע ${week.length ? Math.round(week.reduce((s, w) => s + w.duration, 0) / week.length) : 0} דק׳
    <div class="bars">${Object.entries(per).sort((a, b) => b[1].n - a[1].n).map(([who, p]) =>
      `<div class="bar"><span>${esc(who)}</span><i style="width:${Math.round(100 * p.n / week.length)}%"></i><span>${p.n} · ${p.m} דק׳</span></div>`).join('')}</div>
  </section>
  ${Object.entries(byDay).map(([day, ws]) => `
    <h3>${fmtDay(day)} <span class="muted small">${ws.length} טיולים · ${ws.reduce((s, w) => s + w.duration, 0)} דק׳</span></h3>
    <section class="card list">${ws.map(w => `
      <div class="item" data-editwalk="${w.id}">
        <div class="when"><b>${hm(new Date(w.start))}</b><span>${w.duration} דק׳</span></div>
        <div class="grow"><b>${esc(w.by) || '—'}</b> ${w.pee ? '💧' : ''}${w.poop ? '💩' : ''}
          ${w.notes ? `<div class="muted small">${esc(w.notes)}</div>` : ''}</div>
        <span class="muted">‹</span>
      </div>`).join('')}</section>`).join('') || emptyPic('עוד אין טיולים. לחצו "+ הוספת טיול" או "יוצאים לטיול" במסך הבית.')}`;
}

function viewMeds() {
  const log = [...S.medlog].sort((a, b) => b.at - a.at).slice(0, 30);
  const name = id => S.meds.find(m => m.id === id)?.name || 'תרופה שנמחקה';
  return `
  <div class="row between"><h2>תרופות</h2><button class="primary small" data-act="addMed">+ תרופה</button></div>
  <section class="card list">
    ${S.meds.map(m => `<div class="item ${m.paused || (m.end && m.end < dayKey()) ? 'dim' : ''}" data-editmed="${m.id}">
      <div class="when"><b>💊</b></div>
      <div class="grow"><b>${esc(m.name)}</b> <span class="muted">${esc(m.dose)}</span>
        <div class="muted small">${(m.times || []).join(' · ')}${m.end ? ` · עד ${m.end.split('-').reverse().join('/')}` : ''}${m.paused ? ' · מושהית' : ''}</div>
        ${m.notes ? `<div class="muted small">${esc(m.notes)}</div>` : ''}</div>
      <span class="muted">‹</span></div>`).join('') || emptyPic('אין תרופות. הוסיפו תרופה ונזכיר לתת אותה בזמן.')}
  </section>
  ${log.length ? `<h3>היסטוריית מתן</h3><section class="card list">${log.map(l => `
    <div class="item"><div class="when"><span>${fmtDay(l.day)}</span><span>${hm(new Date(l.at))}</span></div>
    <div class="grow">${esc(name(l.medId))} <span class="muted small">(מתוכנן ${l.time}) · ${esc(l.by)}</span></div></div>`).join('')}</section>` : ''}`;
}

function viewSettings() {
  const st = S.settings, fid = getFamilyId();
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  return `
  <h2>הגדרות</h2>
  <form class="card" id="setForm">
    <label>שם הכלבה<input name="dogName" value="${esc(st.dogName)}"></label>
    <label>בני המשפחה (מופרדים בפסיק)<input name="members" value="${esc(st.members.join(', '))}"></label>
    <label>תזכורת כמה דקות לפני הטיול<input type="number" name="remindBefore" min="0" max="120" value="${st.remindBefore}"></label>
    <h3>זמני טיול קבועים</h3>
    ${st.slots.map((s, i) => `<div class="row slot"><input name="sl_${i}" value="${esc(s.label)}" aria-label="שם"><input type="time" name="st_${i}" value="${s.time}" aria-label="שעה"><button type="button" class="icon" data-delslot="${i}" aria-label="מחיקה">🗑️</button></div>`).join('')}
    <button type="button" class="link" data-act="addSlot">+ זמן טיול</button>
    <button class="primary wide">שמירה</button>
  </form>

  <h2>תורנות קבועה לפי ימים</h2>
  <p class="muted small">ברירת המחדל לכל שבוע. אפשר תמיד לשנות טיול מסוים במסך "היום".</p>
  <section class="card rota"><table>
    <tr><th></th>${st.slots.map(s => `<th>${esc(s.label)}</th>`).join('')}</tr>
    ${WEEKDAYS.map((d, wd) => `<tr><th>${d}</th>${st.slots.map(s => `<td><select data-rota="${wd}|${s.id}">${memberOptions(st.rota?.[wd]?.[s.id], '—')}</select></td>`).join('')}</tr>`).join('')}
  </table></section>

  <h2>המכשיר הזה</h2>
  <section class="card">
    <div class="row between"><span>אני: <b>${esc(me()) || 'לא נבחר'}</b></span><button class="small ghost" data-act="pickMe">שינוי</button></div>
    <div class="row between"><span>התראות: <b>${{ granted: 'פעילות ✔️', denied: 'חסומות בהגדרות הדפדפן', default: 'כבויות', unsupported: 'לא נתמכות' }[perm]}</b></span>
      ${perm === 'default' ? '<button class="small primary" data-act="enableNotif">הפעלה</button>' : perm === 'granted' ? '<button class="small ghost" data-act="testNotif">בדיקה</button>' : ''}</div>
  </section>

  <h2>סנכרון משפחתי</h2>
  <section class="card">
    ${!cloudAvailable() ? `<p class="muted">הסנכרון עוד לא הוגדר (חסרות הגדרות Firebase). בינתיים הנתונים נשמרים רק במכשיר הזה.</p>`
    : store.mode === 'cloud' ? `
      <p>✔️ מחובר/ת למשפחה. כל שינוי מופיע אצל כולם.</p>
      <p>קוד המשפחה: <b class="code">${esc(fid)}</b></p>
      <div class="row"><button class="small primary" data-act="shareFamily">שליחת הזמנה</button><button class="small ghost" data-act="leaveFamily">התנתקות</button></div>`
    : `
      <p class="muted">${esc(store.error || 'כרגע הנתונים רק במכשיר הזה.')}</p>
      <button class="primary wide" data-act="createFamily">יצירת משפחה חדשה (הנתונים מכאן יעלו)</button>
      <div class="row"><input id="joinCode" placeholder="קוד משפחה שקיבלתם" autocomplete="off"><button class="small" data-act="joinFamily">הצטרפות</button></div>`}
  </section>
  <p class="muted small center">יומן הכלבה · גרסה 0.3</p>`;
}

const VIEWS = { today: viewToday, walks: viewWalks, meds: viewMeds, settings: viewSettings };

function render() {
  if (!S) return;
  const active = document.activeElement;
  if (tab === 'settings' && active && active.closest?.('#setForm')) return; // לא לדרוס עריכה
  document.title = `יומן ${S.settings.dogName}`;
  $('#title').innerHTML = `<img src="img/nessi.svg" alt="" class="avatar">${esc(S.settings.dogName)}`;
  $('#whoami').textContent = me() ? `👤 ${me()}` : '👤 מי את/ה?';
  $('#view').innerHTML = VIEWS[tab]();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
}

// ---------- events ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button, [data-editwalk], [data-editmed]');
  if (!t || t.closest('dialog')) return;
  const d = t.dataset;
  if (d.tab) { tab = d.tab; sessionStorage.setItem('dog-tab', tab); render(); scrollTo(0, 0); return; }
  if (d.act) {
    const a = d.act;
    if (actions[a]) return actions[a]();
    if (a === 'addWalk') return addWalkFlow();
    if (a === 'addMed') return editMed();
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
  if (d.take) return actions.takeSlot(dayKey(), d.take);
  if (d.startslot) return actions.startWalk(d.startslot);
  if (d.doneslot) return actions.doneSlot(d.doneslot);
  if (d.givemed) { const [id, time] = d.givemed.split('|'); return actions.giveMed(id, time); }
  if (d.undomed) return actions.undoMed(d.undomed);
  if (d.editwalk) return editWalk(S.walks.find(w => w.id === d.editwalk));
  if (d.editmed) return editMed(S.meds.find(m => m.id === d.editmed));
  if (t.id === 'whoami') return pickMe();
});

document.addEventListener('change', e => {
  const d = e.target.dataset;
  if (d.assign !== undefined) actions.assign(dayKey(), d.assign, e.target.value);
  if (d.rota) {
    const [wd, slot] = d.rota.split('|');
    const rota = structuredClone(S.settings.rota || {});
    (rota[wd] ||= {})[slot] = e.target.value;
    store.setSettings({ rota });
  }
});

document.addEventListener('submit', e => {
  if (e.target.id !== 'setForm') return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const members = d.members.split(',').map(s => s.trim()).filter(Boolean);
  const slots = S.settings.slots.map((s, i) => ({ ...s, label: d[`sl_${i}`] || s.label, time: d[`st_${i}`] || s.time })).sort((a, b) => a.time.localeCompare(b.time));
  document.activeElement?.blur();
  store.setSettings({ dogName: d.dogName.trim() || 'הכלבה', members: members.length ? members : S.settings.members, remindBefore: +d.remindBefore || 0, slots });
  toast('נשמר');
});

async function shareInvite() {
  const code = getFamilyId();
  const url = `${location.origin}${location.pathname}?join=${code}`;
  const text = `הצטרפו ליומן של ${S.settings.dogName}: ${url}`;
  if (navigator.share) { try { await navigator.share({ title: 'יומן הכלבה', text, url }); } catch { } }
  else { await navigator.clipboard?.writeText(text); toast('הקישור הועתק'); }
}

// ---------- reminders ----------
async function notify(title, body, tag) {
  if (!('Notification' in window) || Notification.permission !== 'granted') { toast(`🔔 ${body}`); return; }
  const reg = await navigator.serviceWorker?.getRegistration();
  const opts = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', lang: 'he', dir: 'rtl', vibrate: [200, 100, 200] };
  if (reg) reg.showNotification(title, opts); else new Notification(title, opts);
}
const once = (key, fn) => { const k = `dog-n-${key}`; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1'); fn(); };
let lastAssign = null;

function checkReminders() {
  if (!S) return;
  const k = dayKey(), now = Date.now(), dog = S.settings.dogName, iam = me();
  for (const s of S.settings.slots) {
    const at = atTime(new Date(), s.time).getTime(), who = assigneeFor(k, s.id), w = slotWalk(k, s.id);
    if (w) continue;
    if (who && who === iam && now >= at - S.settings.remindBefore * 60000 && now < at + 60 * 60000)
      once(`walk-${k}-${s.id}`, () => notify(`תורך להוציא את ${dog} 🦮`, `טיול ${s.label} בשעה ${s.time}`, `walk-${s.id}`));
    if (now >= at + 45 * 60000 && now < at + 3 * 3600000)
      once(`late-${k}-${s.id}`, () => notify(`הטיול של ${s.time} עוד לא סומן`, who ? `${who} אחראי/ת. מישהו הוציא את ${dog}?` : `אף אחד לא אחראי. מישהו יכול להוציא את ${dog}?`, `late-${s.id}`));
  }
  for (const { med, time, log } of medsDue(k)) {
    const at = atTime(new Date(), time).getTime();
    if (!log && now >= at && now < at + 4 * 3600000)
      once(`med-${k}-${med.id}-${time}`, () => notify(`הגיע זמן ${med.name} 💊`, `${med.dose || ''} (${time})`.trim(), `med-${med.id}`));
  }
  // עדכון: מישהו אחר העביר אליי טיול
  const mine = new Map(S.settings.slots.map(s => [s.id, assigneeFor(k, s.id)]));
  if (lastAssign && iam) for (const [slot, who] of mine) {
    const a = S.assign.find(x => x.id === `${k}_${slot}`);
    if (who === iam && lastAssign.get(slot) !== iam && a && a.by !== iam) {
      const s = S.settings.slots.find(x => x.id === slot);
      notify('עדכון תורנות', `${a.by || 'מישהו'} העביר/ה אלייך את טיול ה${s.label} (${s.time})`, `assign-${slot}`);
    }
  }
  lastAssign = mine;
}

// ---------- boot ----------
(async () => {
  const join = new URLSearchParams(location.search).get('join');
  if (join && cloudAvailable() && join !== getFamilyId()) { setFamilyId(join); history.replaceState(null, '', location.pathname); }
  store = await createStore();
  store.onError = () => toast('שגיאת סנכרון, נסו שוב');
  if (store.error) toast(store.error);
  store.on(state => { S = state; render(); checkReminders(); });
  if (!me()) pickMe();
  setInterval(() => {
    checkReminders();
    document.querySelectorAll('[data-timer]').forEach(el => el.textContent = mins(+el.dataset.timer, Date.now()));
  }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { render(); checkReminders(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
})();
