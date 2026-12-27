// שירות התזכורות של נסי. רץ ב-Cloudflare כל 5 דקות, ושולח תזכורות גם כשהאפליקציה סגורה.
// סוד אחד: FAMILY_CODE. שאר המצב (מפתחות, מה כבר נשלח) נשמר ב-Durable Object, שגם נותן יותר זמן עיבוד מ-cron רגיל.
import { DurableObject } from 'cloudflare:workers';
import { firebaseConfig } from '../v3/firebase-config.js';
import { DEFAULTS, shift } from '../v3/schedule.js';
import { due, localTime } from './due.js';
import { Family } from './firestore.js';
import { newKeys, send } from './webpush.js';

const TZ = 'Asia/Jerusalem', SEEN_EVERY = 36e5, KEEP_SENT = 2 * 864e5;
const SUBJECT = 'https://github.com/alexaLa92/nessi-journal';

export class Reminders extends DurableObject {
  // הפעלה אחת בכל פעם, כדי ששתי בדיקות חופפות לא ישלחו פעמיים
  run() { return this.running ||= this.check().finally(() => { this.running = null; }); }
  async check() {
    let status;
    try { status = await this.work(); } catch (e) { console.error(e); status = { ok: false, text: `תקלה: ${e.message}` }; }
    await this.ctx.storage.put('status', { ...status, at: Date.now() });
    return status;
  }
  async work() {
    const { storage } = this.ctx, env = this.env, code = (env.FAMILY_CODE || '').trim().toLowerCase(), ms = Date.now();
    if (!code) return { ok: false, text: 'חסר FAMILY_CODE. מוסיפים אותו ב-Settings, תחת Variables and Secrets.' };
    const family = new Family({ config: env.PROJECT_ID ? { ...firebaseConfig, projectId: env.PROJECT_ID } : firebaseConfig, code, storage,
      authUrl: env.AUTH_URL || 'https://identitytoolkit.googleapis.com', tokenUrl: env.TOKEN_URL || 'https://securetoken.googleapis.com', dataUrl: env.DATA_URL || 'https://firestore.googleapis.com' });
    const saved = await family.settings();
    if (!saved) return { ok: false, text: 'קוד המשפחה ב-FAMILY_CODE לא נמצא. כדאי לבדוק שהועתק במלואו.' };
    let keys = await storage.get('keys'); if (!keys) await storage.put('keys', keys = await newKeys());
    const push = saved.push || {};
    if (push.key !== keys.pub || ms - (push.seen || 0) > SEEN_EVERY) await family.set({ 'push.key': keys.pub, 'push.seen': ms });
    const subs = Object.entries(push.subs || {}).filter(([, s]) => s?.endpoint && s.key === keys.pub && !s.failed);
    if (!subs.length) return { ok: true, text: 'פועל. עוד אין טלפונים רשומים.' };

    const settings = { ...DEFAULTS, ...saved }, t = localTime(ms, TZ), days = [t.day, shift(t.day, -1)];
    const [walks, meds, medlog, assign] = await Promise.all([family.byDay('walks', [t.day]), family.all('meds'), family.byDay('medlog', days), family.some('assign', settings.slots.map(s => `${t.day}_${s.id}`))]);
    const messages = due({ settings, walks, meds, medlog, assign }, t), jobs = [];
    for (const [id, sub] of subs) {
      jobs.push([id, sub, { key: `hello_${sub.endpoint.slice(-24)}`, tag: 'hello', title: 'התזכורות פעילות', body: 'מעכשיו הן יגיעו גם כשהאפליקציה סגורה.' }]);
      for (const m of messages) if (!m.to || m.to === sub.who) jobs.push([id, sub, m]);
    }
    const sent = await storage.get('sent') || {}, gone = new Set(); let failures = 0;
    // במסלול החינמי יש 50 בקשות לכל הפעלה. מה שלא נכנס יישלח בבדיקה הבאה
    const todo = jobs.filter(([id, , m]) => !sent[`${id}|${m.key}`]).slice(0, 35);
    await Promise.all(todo.map(async ([id, sub, { key, to, ...message }]) => {
      const status = await send(keys, sub, message, { subject: SUBJECT, ttl: 1800 }).catch(e => { console.error(e); return 0; });
      if (status >= 200 && status < 300) sent[`${id}|${key}`] = ms;
      else { failures++; console.error('push', status); if ([400, 401, 403, 404, 410].includes(status)) gone.add(id); }
    }));
    await storage.put('sent', Object.fromEntries(Object.entries(sent).filter(([k, at]) => k.includes('|hello_') || ms - at < KEEP_SENT)));
    // טלפון שהרישום שלו פג: מסמנים, והאפליקציה תירשם שוב בפתיחה הבאה
    if (gone.size) await family.set(Object.fromEntries([...gone].map(id => [`push.subs.${id}.failed`, true])));
    return { ok: !failures, text: failures ? `פועל, אבל ${failures} שליחות נכשלו.` : `פועל. טלפונים רשומים: ${subs.length}.` };
  }
  async status() { return this.ctx.storage.get('status'); }
}

const reminders = env => env.REMINDERS.get(env.REMINDERS.idFromName('nessi'));
const page = s => `<!DOCTYPE html><html lang="he" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>התזכורות של נסי</title><body style="font:20px/1.5 system-ui;padding:24px;max-width:520px;margin:auto"><h1 style="font-size:28px">התזכורות של נסי</h1><p>${s ? s.text.replace(/[<&]/g, '') : 'השירות הותקן. הבדיקה הראשונה תהיה תוך 5 דקות.'}</p>${s ? `<p style="opacity:.7">נבדק לאחרונה: ${new Date(s.at).toLocaleTimeString('he-IL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' })}</p>` : ''}</body></html>`;
export default {
  async scheduled(_, env) { await reminders(env).run(); },
  async fetch(_, env) { return new Response(page(await reminders(env).status()), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }); }
};
