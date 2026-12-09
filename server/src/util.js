// 작은 도구들: 시각, id, 토큰, 해시

export const nowIso = (t = Date.now()) => new Date(t).toISOString();
export const addMin = (min, t = Date.now()) => new Date(t + min * 60e3).toISOString();

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// 추측할 수 없는 토큰 (32바이트)
export function randomToken(n = 32) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return b64url(a);
}

export function newId(prefix) {
  const a = new Uint8Array(9);
  crypto.getRandomValues(a);
  return `${prefix}_${b64url(a)}`;
}

// 토큰은 해시만 저장한다. DB가 새어도 로그인 링크·세션을 쓸 수 없다.
export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
export const isEmail = (e) => /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[a-z]{2,}$/i.test(e);
export const cleanName = (s, n = 30) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n) : '');
