// מה צריך להזכיר עכשיו. פונקציה טהורה: מקבלת את נתוני המשפחה ואת השעה המקומית, ומחזירה רשימת הודעות.
import { shift, medDue, whoseTurn } from '../v3/schedule.js';

const minutes = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const TURN_FOR = 60, LATE_FROM = 45, LATE_TO = 180, MED_FOR = 240, ASSIGN_FOR = 30;

// day: YYYY-MM-DD מקומי, now: דקות מחצות, ms: זמן אמיתי. to: שם, או ריק לכולם
export function due({ settings, walks, meds, medlog, assign }, { day, now, ms }) {
  const first = settings.dogs?.[0]?.id || 'nessi', dog = settings.dogs?.[0]?.name || settings.dogName, mine = x => !x.dogId || x.dogId === first;
  const nm = m => settings.aliases?.[m] || m, out = [], today = walks.filter(w => mine(w) && w.day === day), outside = today.some(w => !w.end);
  for (const s of settings.slots) {
    const past = now - minutes(s.time), who = whoseTurn(settings, assign, first, day, s.id);
    if (today.some(w => w.slot === s.id)) continue;
    if (who && past >= -(settings.remindBefore ?? 10) && past < TURN_FOR) out.push({ key: `turn_${day}_${s.id}_${who}`, to: who, tag: `walk-${s.id}`, title: `תורך להוציא את ${dog}`, body: `טיול ${s.label} בשעה ${s.time}` });
    else {
      const a = assign.find(x => x.id === `${day}_${s.id}`);
      if (a?.member && a.by !== a.member && ms - a.at < ASSIGN_FOR * 6e4 && past < 0) out.push({ key: `assign_${a.id}_${a.at}`, to: a.member, tag: `assign-${s.id}`, title: 'הטיול עבר אליך', body: `טיול ${s.label} בשעה ${s.time}${a.by ? `, מאת ${nm(a.by)}` : ''}` });
    }
    if (!outside && past >= LATE_FROM && past < LATE_TO) out.push({ key: `late_${day}_${s.id}`, to: '', tag: `late-${s.id}`, title: `טיול ${s.label} עוד לא נרשם`, body: who ? `התור של ${nm(who)}. מישהו יצא?` : 'עוד לא נקבע מי יוצא.' });
  }
  // גם תרופות מאתמול בערב, כדי שחצות לא יעצור תזכורת
  for (const [d, add] of [[day, 0], [shift(day, -1), 1440]]) for (const raw of meds.filter(mine)) {
    const m = { ...raw, start: raw.start || '2020-01-01' };
    if (medDue(m, d)) for (const time of m.times || []) {
      const past = now + add - minutes(time);
      if (past < 0 || past >= MED_FOR || medlog.some(l => l.medId === m.id && l.day === d && l.time === time)) continue;
      out.push({ key: `med_${d}_${m.id}_${time}_${Math.floor(past / Math.max(5, settings.medNag || 30))}`, to: '', tag: `med-${m.id}`, title: `הגיע הזמן לתת ${m.name}`, body: [dog, m.dose, time].filter(Boolean).join(', ') });
    }
  }
  return out;
}

export function localTime(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(ms).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, now: p.hour * 60 + +p.minute, ms };
}
