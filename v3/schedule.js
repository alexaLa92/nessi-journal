// לוח הזמנים. משותף לאפליקציה ולשירות התזכורות (push/worker.js), כדי ששניהם יחליטו אותו דבר.
// הימים הם מחרוזות YYYY-MM-DD, ולכן אין כאן תלות באזור הזמן של מי שמריץ.
export const DEFAULTS = {
  dogName: 'נסי',
  members: ['הילה', 'גילי', 'בראל', 'אמבר'],
  // שם לתצוגה בלבד: הרישומים הישנים נשארים כמו שהם, ו-v2 ממשיכה לעבוד
  aliases: { 'ענבר': 'אמבר' },
  slots: [
    { id: 'morning', label: 'בוקר', time: '07:00' }, { id: 'noon', label: 'צהריים', time: '13:00' },
    { id: 'evening', label: 'ערב', time: '19:00' }, { id: 'night', label: 'לילה', time: '22:30' }
  ],
  remindBefore: 10, medNag: 30
};
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const pad = n => String(n).padStart(2, '0');
const utc = day => new Date(`${day}T12:00Z`);
export const shift = (day, n) => { const d = utc(day); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekday = day => utc(day).getUTCDay();
const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);

export const whoseTurn = (settings, assign, dogId, day, slot) =>
  (assign.find(a => a.id === `${day}_${slot}`) || {}).member || (settings.rotas?.[dogId] || settings.rota || {})[weekday(day)]?.[slot] || '';

export function medDue(m, day) {
  if (m.paused || day < m.start || (m.end && day > m.end)) return false;
  const n = daysBetween(m.start, day), [y, mo, d] = day.split('-').map(Number);
  return { weekly: n % 7 === 0, interval: n % (+m.every || 1) === 0, once: n === 0,
    monthly: d === Math.min(+m.start.slice(8), new Date(Date.UTC(y, mo, 0)).getUTCDate()) }[m.repeat] ?? true;
}
