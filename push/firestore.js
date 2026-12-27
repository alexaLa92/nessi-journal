// גישה לנתוני המשפחה דרך REST, בדיוק עם אותן הרשאות של טלפון במשפחה: כניסה אנונימית וקוד המשפחה.
const dec = v => 'mapValue' in v ? decAll(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec)
  : 'integerValue' in v ? +v.integerValue : 'nullValue' in v ? null : Object.values(v)[0];
const decAll = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, dec(v)]));
const encode = v => typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }) : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: String(v) };
const idOf = name => name.split('/').pop();

export class Family {
  constructor({ config, code, storage, authUrl, tokenUrl, dataUrl }) {
    Object.assign(this, { config, storage, authUrl, tokenUrl });
    this.docs = `projects/${config.projectId}/databases/(default)/documents`; this.base = `${dataUrl}/v1/${this.docs}`; this.path = `families/${code}`;
  }
  async json(url, opts) {
    const r = await fetch(url, opts), body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`${r.status} ${(body.error?.status || body[0]?.error?.status || body.error?.message || '')}`), { status: r.status });
    return body;
  }
  // משתמש אנונימי אחד לתמיד, ולא אחד חדש בכל בדיקה
  async token() {
    const t = await this.storage.get('token'); if (t && t.exp > Date.now() + 6e4) return t.id;
    let n;
    if (t?.refresh) try {
      const r = await this.json(`${this.tokenUrl}/v1/token?key=${this.config.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh }) });
      n = { id: r.id_token, refresh: r.refresh_token, exp: Date.now() + r.expires_in * 1e3 };
    } catch (e) { if (e.status !== 400) throw e; }
    if (!n) { const r = await this.json(`${this.authUrl}/v1/accounts:signUp?key=${this.config.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' }); n = { id: r.idToken, refresh: r.refreshToken, exp: Date.now() + r.expiresIn * 1e3 }; }
    await this.storage.put('token', n); return n.id;
  }
  async call(url, method, body) { return this.json(url, { method, headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }); }
  async settings() {
    try { return decAll((await this.call(`${this.base}/${this.path}`, 'GET')).fields).settings || {}; }
    catch (e) { if (e.status === 404) return null; throw e; }
  }
  async byDay(col, days) {
    const where = { fieldFilter: { field: { fieldPath: 'day' }, op: 'IN', value: { arrayValue: { values: days.map(encode) } } } };
    return (await this.call(`${this.base}/${this.path}:runQuery`, 'POST', { structuredQuery: { from: [{ collectionId: col }], where } })).filter(r => r.document).map(r => ({ ...decAll(r.document.fields), id: idOf(r.document.name) }));
  }
  async all(col) { return ((await this.call(`${this.base}/${this.path}/${col}?pageSize=300`, 'GET')).documents || []).map(d => ({ ...decAll(d.fields), id: idOf(d.name) })); }
  async some(col, ids) {
    const r = await this.call(`${this.base}:batchGet`, 'POST', { documents: ids.map(id => `${this.docs}/${this.path}/${col}/${id}`) });
    return r.filter(x => x.found).map(x => ({ ...decAll(x.found.fields), id: idOf(x.found.name) }));
  }
  // שינוי שדות בודדים בהגדרות. ערך undefined מוחק את השדה
  async set(paths) {
    const fields = {}, mask = Object.keys(paths).map(p => `updateMask.fieldPaths=${encodeURIComponent(`settings.${p}`)}`).join('&');
    for (const [p, v] of Object.entries(paths)) if (v !== undefined) {
      const keys = `settings.${p}`.split('.'), last = keys.pop();
      keys.reduce((f, k) => ((f[k] ||= { mapValue: { fields: {} } }).mapValue.fields), fields)[last] = encode(v);
    }
    await this.call(`${this.base}/${this.path}?${mask}&currentDocument.exists=true`, 'PATCH', { fields });
  }
}
