// Web Push בלי ספריות: הצפנה לפי RFC 8291 וזיהוי השולח לפי RFC 8292 (VAPID).
const enc = new TextEncoder(), subtle = crypto.subtle;
export const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join = (...parts) => { const a = parts.map(p => new Uint8Array(p)), out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };
async function hkdf(ikm, salt, info, bytes) {
  return subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), bytes * 8);
}
export async function newKeys() {
  const k = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { jwk: await subtle.exportKey('jwk', k.privateKey), pub: b64(await subtle.exportKey('raw', k.publicKey)) };
}
async function encrypt(sub, text) {
  const theirs = un64(sub.p256dh), salt = crypto.getRandomValues(new Uint8Array(16)), dh = { name: 'ECDH', namedCurve: 'P-256' };
  const mine = await subtle.generateKey(dh, true, ['deriveBits']), pub = await subtle.exportKey('raw', mine.publicKey);
  const secret = await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', theirs, dh, false, []) }, mine.privateKey, 256);
  const ikm = await hkdf(secret, un64(sub.auth), join(enc.encode('WebPush: info\0'), theirs, pub), 32);
  const key = await subtle.importKey('raw', await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  return join(salt, [0, 0, 16, 0], [65], pub, await subtle.encrypt({ name: 'AES-GCM', iv }, key, join(enc.encode(text), [2])));
}
export async function send(keys, sub, message, { subject, ttl }) {
  const part = o => b64(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(sub.endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: subject })}`;
  const signer = await subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const jwt = `${unsigned}.${b64(await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, enc.encode(unsigned)))}`;
  const headers = { Authorization: `vapid t=${jwt}, k=${keys.pub}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high' };
  return (await fetch(sub.endpoint, { method: 'POST', headers, body: await encrypt(sub, JSON.stringify(message)) })).status;
}
