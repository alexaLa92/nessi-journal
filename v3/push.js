// רישום המכשיר לתזכורות שמגיעות גם כשהאפליקציה סגורה.
// שירות התזכורות (push/) מפרסם ב-settings.push מפתח ציבורי וזמן פעילות אחרון, וכל מכשיר רושם שם את עצמו.
import { uid } from './schedule.js';
const STALE = 2.5 * 36e5;
const deviceId = () => { let id = localStorage.getItem('dog-device'); if (!id) localStorage.setItem('dog-device', id = 'd' + uid()); return id; };
const supported = () => 'PushManager' in window && 'Notification' in window && Notification.permission === 'granted';
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const alive = p => !!p?.key && Date.now() - (p.seen || 0) < STALE;

// on: השירות פעיל והמכשיר רשום. wait: השירות פעיל והמכשיר עוד לא. off: אין שירות, האפליקציה מזכירה בעצמה
export function pushState(store, settings) {
  const p = settings.push;
  if (!store?.cloud || !supported() || !alive(p)) return 'off';
  const mine = p.subs?.[deviceId()];
  return mine && mine.key === p.key && !mine.failed ? 'on' : 'wait';
}
let busy = false, tried = '';
export async function syncPush(store, settings, who) {
  const p = settings.push, mine = p?.subs?.[deviceId()];
  if (busy || !store?.cloud || !supported() || !alive(p)) return;
  if (mine && mine.key === p.key && !mine.failed && mine.who === who && mine.checked > Date.now() - 864e5) return;
  const attempt = `${who}|${p.key}|${Math.floor(Date.now() / 6e5)}`; // ניסיון אחד לכל 10 דקות
  if (attempt === tried) return;
  busy = true; tried = attempt;
  try {
    const pm = (await navigator.serviceWorker.ready).pushManager;
    let sub = await pm.getSubscription();
    if (sub && (mine?.key !== p.key || mine?.failed)) { await sub.unsubscribe(); sub = null; }
    sub ||= await pm.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(p.key) });
    const { endpoint, keys } = sub.toJSON();
    await store.setPath(`push.subs.${deviceId()}`, { endpoint, p256dh: keys.p256dh, auth: keys.auth, key: p.key, who, checked: Date.now() });
  } catch (e) { console.error(e); } finally { busy = false; }
}
export async function stopPush(store) {
  try {
    if (store?.cloud) await Promise.race([store.setPath(`push.subs.${deviceId()}`), new Promise(r => setTimeout(r, 3000))]);
    await (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.unsubscribe();
  } catch (e) { console.error(e); }
}
