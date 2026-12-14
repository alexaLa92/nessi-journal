// שכבת נתונים: מקומית (localStorage) או משותפת (Firebase Firestore).
import { firebaseConfig } from './firebase-config.js';

const COLS = ['walks', 'meds', 'medlog', 'assign', 'feeds'];
const DEFAULT_SETTINGS = {
  dogName: 'נסי',
  members: ['הילה', 'גילי', 'בראל', 'ענבר'],
  slots: [
    { id: 'morning', label: 'בוקר', time: '07:00' },
    { id: 'noon', label: 'צהריים', time: '13:00' },
    { id: 'evening', label: 'ערב', time: '19:00' },
    { id: 'night', label: 'לילה', time: '22:30' }
  ],
  remindBefore: 10,
  medNag: 30,
  walkGoal: 30
};

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const emptyState = () => ({ settings: { ...DEFAULT_SETTINGS }, ...Object.fromEntries(COLS.map(c => [c, []])) });

class LocalStore {
  constructor() {
    this.mode = 'local';
    this.listeners = new Set();
    this.state = JSON.parse(localStorage.getItem('dog-state') || 'null') || emptyState();
    this.state.settings = { ...DEFAULT_SETTINGS, ...this.state.settings };
    for (const c of COLS) this.state[c] ||= [];
  }
  async init() { this.emit(); }
  on(fn) { this.listeners.add(fn); fn(this.state); }
  emit() { localStorage.setItem('dog-state', JSON.stringify(this.state)); this.listeners.forEach(f => f(this.state)); }
  add(col, obj) { const id = obj.id || uid(); this.state[col] = [...this.state[col].filter(x => x.id !== id), { ...obj, id }]; this.emit(); return id; }
  update(col, id, patch) { this.state[col] = this.state[col].map(x => x.id === id ? { ...x, ...patch } : x); this.emit(); }
  remove(col, id) { this.state[col] = this.state[col].filter(x => x.id !== id); this.emit(); }
  setSettings(patch) { this.state.settings = { ...this.state.settings, ...patch }; this.emit(); }
}

class FirebaseStore {
  constructor(familyId) {
    this.mode = 'cloud';
    this.familyId = familyId;
    this.listeners = new Set();
    this.state = emptyState();
  }
  async init() {
    const fs = await import('./vendor/firebase.js'); // Firebase SDK 13.5.0, ארוז מקומית
    const appM = fs, authM = fs;
    this.fs = fs;
    const app = appM.initializeApp(firebaseConfig);
    const auth = authM.getAuth(app);
    if (firebaseConfig.emulatorHost) authM.connectAuthEmulator(auth, `http://${firebaseConfig.emulatorHost}:9099`, { disableWarnings: true });
    await auth.authStateReady();
    if (!auth.currentUser) await authM.signInAnonymously(auth);
    let db;
    try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() }); }
    catch { db = fs.getFirestore(app); }
    if (firebaseConfig.emulatorHost) fs.connectFirestoreEmulator(db, firebaseConfig.emulatorHost, 8080);
    this.db = db;
    this.root = fs.doc(db, 'families', this.familyId);
    if (localStorage.getItem('dog-family-ok') !== this.familyId) {
      const snap = await fs.getDoc(this.root);
      if (!snap.exists()) {
        if (localStorage.getItem('dog-family-new') !== this.familyId)
          throw Object.assign(new Error('family not found'), { code: 'no-family' });
        // משפחה חדשה: מעלים את מה שכבר נרשם במכשיר הזה
        const local = new LocalStore().state;
        await fs.setDoc(this.root, { settings: local.settings, created: Date.now() });
        for (const c of COLS) for (const item of local[c]) await fs.setDoc(fs.doc(db, 'families', this.familyId, c, item.id), item);
      }
      localStorage.setItem('dog-family-ok', this.familyId);
      localStorage.removeItem('dog-family-new');
    }
    fs.onSnapshot(this.root, s => { this.state.settings = { ...DEFAULT_SETTINGS, ...(s.data()?.settings || {}) }; this.emit(); });
    for (const c of COLS) {
      fs.onSnapshot(fs.collection(this.root, c), qs => {
        this.state[c] = qs.docs.map(d => ({ ...d.data(), id: d.id }));
        this.emit();
      });
    }
  }
  on(fn) { this.listeners.add(fn); fn(this.state); }
  emit() { this.listeners.forEach(f => f(this.state)); }
  col(c) { return this.fs.collection(this.root, c); }
  // לא מחכים לשרת: Firestore מעדכן מיד מקומית ומסנכרן כשיש רשת
  w(p) { p.catch(e => { console.error(e); this.onError?.(e); }); }
  add(col, obj) { const id = obj.id || uid(); this.w(this.fs.setDoc(this.fs.doc(this.col(col), id), { ...obj, id })); return id; }
  update(col, id, patch) { this.w(this.fs.updateDoc(this.fs.doc(this.col(col), id), patch)); }
  remove(col, id) { this.w(this.fs.deleteDoc(this.fs.doc(this.col(col), id))); }
  setSettings(patch) { this.w(this.fs.setDoc(this.root, { settings: { ...this.state.settings, ...patch } }, { merge: true })); }
}

export const cloudAvailable = () => !!firebaseConfig;
export const getFamilyId = () => localStorage.getItem('dog-family');
export const setFamilyId = id => id ? localStorage.setItem('dog-family', id) : localStorage.removeItem('dog-family');
export const newFamilyCode = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

export async function createStore() {
  const fid = getFamilyId();
  if (firebaseConfig && fid) {
    const s = new FirebaseStore(fid);
    try { await s.init(); return s; }
    catch (e) {
      console.error('Firebase failed, using local store', e);
      if (e.code === 'no-family') setFamilyId(null);
      const l = new LocalStore(); l.error = e.code === 'no-family' ? 'קוד המשפחה לא נמצא' : 'אין חיבור לסנכרון, עובדים מקומית'; await l.init(); return l;
    }
  }
  const s = new LocalStore(); await s.init(); return s;
}
