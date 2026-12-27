// שכבת הנתונים של v3. אותו מסד ואותו מבנה כמו v2, ולכן שתי הגרסאות רואות את אותם רישומים.
import { firebaseConfig } from './firebase-config.js';

export const COLS = ['walks', 'meds', 'medlog', 'assign', 'feeds'];
const DEFAULTS = {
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
const empty = () => ({ settings: {}, ...Object.fromEntries(COLS.map(c => [c, []])) });
const LOCAL = 'dog-state', FAMILY = 'dog-family', FAMILY_OK = 'dog-family-ok', FAMILY_NEW = 'dog-family-new';
const readLocal = () => ({ ...empty(), ...JSON.parse(localStorage.getItem(LOCAL) || 'null') });

// העדכון מופיע מיד במסך, ורק אחר כך נשלח
class Store {
  constructor(state) { this.raw = state; this.listeners = new Set(); }
  get state() { return { ...this.raw, settings: { ...DEFAULTS, ...this.raw.settings } }; }
  on(fn) { this.listeners.add(fn); fn(this.state); }
  emit() { this.listeners.forEach(f => f(this.state)); }
  put(col, x) { this.raw[col] = [...this.raw[col].filter(y => y.id !== x.id), x]; this.send('put', col, x); this.emit(); }
  drop(col, id) { this.raw[col] = this.raw[col].filter(y => y.id !== id); this.send('drop', col, id); this.emit(); }
  patch(p) { this.raw.settings = { ...this.raw.settings, ...p }; this.send('patch', p); this.emit(); }
}

class LocalStore extends Store {
  constructor() { super(readLocal()); this.cloud = false; }
  send() { localStorage.setItem(LOCAL, JSON.stringify(this.raw)); }
}

class CloudStore extends Store {
  constructor(id) { super(empty()); this.cloud = true; this.id = id; }
  async init() {
    const fs = this.fs = await import('./vendor/firebase.js');
    const app = fs.initializeApp(firebaseConfig), auth = fs.getAuth(app), emu = firebaseConfig.emulatorHost;
    if (emu) fs.connectAuthEmulator(auth, `http://${emu}:9099`, { disableWarnings: true });
    await auth.authStateReady();
    if (!auth.currentUser) await fs.signInAnonymously(auth);
    const db = this.db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache(), ignoreUndefinedProperties: true });
    if (emu) fs.connectFirestoreEmulator(db, emu, 8080);
    this.root = fs.doc(db, 'families', this.id);
    if (localStorage.getItem(FAMILY_OK) !== this.id) {
      const snap = await fs.getDoc(this.root);
      if (!snap.exists()) {
        if (localStorage.getItem(FAMILY_NEW) !== this.id) throw Object.assign(new Error('family not found'), { code: 'no-family' });
        // משפחה חדשה: מעלים את מה שכבר נרשם במכשיר הזה
        const local = readLocal();
        await fs.setDoc(this.root, { settings: { ...DEFAULTS, ...local.settings }, created: Date.now() });
        for (const c of COLS) for (const x of local[c]) await fs.setDoc(this.ref(c, x.id), x);
      }
      localStorage.setItem(FAMILY_OK, this.id); localStorage.removeItem(FAMILY_NEW);
    }
    // מחכים לכל הנתונים לפני שמציגים, כדי לא לכתוב על בסיס מצב ריק
    const listen = (ref, apply) => new Promise((ok, no) => fs.onSnapshot(ref, s => { apply(s); ok(); this.emit(); }, e => { no(e); this.fail(e); }));
    await Promise.all([
      listen(this.root, s => { this.raw.settings = s.data()?.settings || {}; }),
      ...COLS.map(c => listen(fs.collection(this.root, c), q => { this.raw[c] = q.docs.map(d => ({ ...d.data(), id: d.id })); }))
    ]);
  }
  ref(col, id) { return this.fs.doc(this.fs.collection(this.root, col), id); }
  fail(e) { console.error(e); this.onError?.(e); }
  // לא מחכים לשרת: Firestore שומר במכשיר ושולח כשיש רשת
  send(op, a, b) {
    const { fs } = this;
    (op === 'put' ? fs.setDoc(this.ref(a, b.id), b) : op === 'drop' ? fs.deleteDoc(this.ref(a, b))
      : fs.updateDoc(this.root, Object.fromEntries(Object.entries(a).map(([k, v]) => [`settings.${k}`, v])))).catch(e => this.fail(e));
  }
}

export const familyId = () => localStorage.getItem(FAMILY);
export const joinFamily = id => localStorage.setItem(FAMILY, id);
export const leaveFamily = () => { localStorage.removeItem(FAMILY); localStorage.removeItem(FAMILY_OK); };
export function newFamily() {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  localStorage.setItem(FAMILY_NEW, id); joinFamily(id);
}
// אם יש משפחה ואין חיבור זורקים שגיאה, ולא עוברים בשקט לרישום מקומי שאף אחד אחר לא יראה
export async function openStore() {
  if (!familyId()) return new LocalStore();
  const s = new CloudStore(familyId()); await s.init(); return s;
}
