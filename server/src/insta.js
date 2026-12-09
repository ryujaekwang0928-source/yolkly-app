// 인스타그램 직접 연결 (Instagram API with Instagram Login)
// - 가게 사장이 한 번 '연결'하면, 그 뒤로는 우리 서버가 게시한다. Windsor·Cloudinary 없이.
// - 앱 비밀값(IG_APP_SECRET)은 Cloudflare 비밀값으로만 둔다. 저장소·화면·브라우저에는 없다.
// - 계정 토큰은 그 비밀값으로 만든 열쇠로 암호화해 D1에 둔다. 60일짜리라 서버가 미리 늘린다.
// - 사진은 몇 분짜리 공개 주소(/api/p/<토큰>)로 인스타가 가져가고, 게시가 끝나면 바로 지운다.
import { nowIso, addMin, randomToken, sha256 } from './util.js';

const GRAPH = 'https://graph.instagram.com';
const VER = 'v25.0';
const SCOPE = 'instagram_business_basic,instagram_business_content_publish';
const DAY = 86400e3;

export const igReady = (env) => Boolean(env.IG_APP_ID && env.IG_APP_SECRET);
export const redirectUri = (origin) => `${origin}/api/insta/callback`;

export class IgError extends Error {
  constructor(code, detail = '') { super(code); this.code = code; this.detail = String(detail).slice(0, 200); }
}

// ── 토큰 암호화 (AES-GCM, 열쇠 = SHA-256('yolkly-insta:' + 앱 비밀값)) ──
const b64 = (u) => btoa(String.fromCharCode(...u));
const unb64 = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
async function key(env) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`yolkly-insta:${env.IG_APP_SECRET}`));
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function seal(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(env), new TextEncoder().encode(text)));
  return `${b64(iv)}.${b64(ct)}`;
}
export async function unseal(env, s) {
  const [iv, ct] = String(s).split('.');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await key(env), unb64(ct));
  return new TextDecoder().decode(pt);
}

// ── 연결 시작: 한 번짜리 state를 만들고 인스타 로그인 주소를 돌려준다 ──
export async function startLink(env, db, origin, shopId, userId) {
  if (!igReady(env)) throw new IgError('not-configured');
  const state = randomToken(24);
  await db.prepare('INSERT INTO oauth_states (state_hash, shop_id, user_id, created_at) VALUES (?, ?, ?, ?)').bind(await sha256(state), shopId, userId, nowIso()).run();
  const q = new URLSearchParams({ client_id: env.IG_APP_ID, redirect_uri: redirectUri(origin), response_type: 'code', scope: SCOPE, state });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

// state 확인 (10분, 한 번만, 같은 사람)
export async function takeState(db, state, userId) {
  if (typeof state !== 'string' || state.length < 20) return null;
  const h = await sha256(state);
  const row = await db.prepare('SELECT shop_id, user_id, created_at FROM oauth_states WHERE state_hash = ?').bind(h).first();
  await db.prepare('DELETE FROM oauth_states WHERE state_hash = ?').bind(h).run();
  if (!row || row.user_id !== userId || row.created_at < addMin(-10)) return null;
  return row.shop_id;
}

async function igJson(res) {
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error || j.error_type) {
    const e = j.error || j;
    const msg = e.error_message || e.message || '';
    const expired = e.code === 190 || /expired|session has been invalidated/i.test(msg);
    throw new IgError(expired ? 'token-expired' : 'ig-error', `${res.status} ${e.code || ''} ${msg}`);
  }
  return j;
}

// 코드 → 짧은 토큰 → 60일 토큰 → 계정 이름
export async function finishLink(env, origin, code, fetcher = fetch) {
  if (typeof code !== 'string' || code.length < 10) throw new IgError('bad-code');
  const form = new URLSearchParams({ client_id: env.IG_APP_ID, client_secret: env.IG_APP_SECRET, grant_type: 'authorization_code', redirect_uri: redirectUri(origin), code: code.replace(/#_$/, '') });
  const short = await igJson(await fetcher('https://api.instagram.com/oauth/access_token', { method: 'POST', body: form }));
  const s0 = Array.isArray(short.data) ? short.data[0] || {} : short;
  if (!s0.access_token) throw new IgError('ig-error', 'no short token');
  const long = await igJson(await fetcher(`${GRAPH}/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: env.IG_APP_SECRET, access_token: s0.access_token })}`));
  const me = await igJson(await fetcher(`${GRAPH}/${VER}/me?fields=user_id,username`, { headers: { Authorization: `Bearer ${long.access_token}` } }));
  const igId = String(me.user_id || me.id || '');
  if (!igId || !me.username) throw new IgError('ig-error', 'no account');
  return { igId, username: String(me.username).slice(0, 40), token: long.access_token, expiresAt: new Date(Date.now() + (Number(long.expires_in) || 60 * 86400) * 1000).toISOString() };
}

export async function saveLink(env, db, shopId, userId, l) {
  await db.prepare(`INSERT INTO insta_links (shop_id, ig_user_id, username, token_enc, expires_at, refreshed_at, linked_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(shop_id) DO UPDATE SET ig_user_id = excluded.ig_user_id, username = excluded.username, token_enc = excluded.token_enc, expires_at = excluded.expires_at, refreshed_at = excluded.refreshed_at, linked_by = excluded.linked_by`)
    .bind(shopId, l.igId, l.username, await seal(env, l.token), l.expiresAt, nowIso(), userId, nowIso()).run();
}

export async function linkInfo(env, db, shopId) {
  const row = await db.prepare('SELECT username, expires_at FROM insta_links WHERE shop_id = ?').bind(shopId).first();
  return { ready: igReady(env), linked: Boolean(row) && row.expires_at > nowIso(), username: row ? row.username : '', expiresAt: row ? row.expires_at : '' };
}

export const unlink = (db, shopId) => db.prepare('DELETE FROM insta_links WHERE shop_id = ?').bind(shopId).run();

// 몇 분짜리 공개 주소
export async function tempLink(db, origin, shopId, data, minutes = 15) {
  const t = randomToken(24);
  await db.prepare('INSERT INTO photo_links (token_hash, shop_id, data, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(t), shopId, data, addMin(minutes)).run();
  return { url: `${origin}/api/p/${t}.jpg`, drop: async () => db.prepare('DELETE FROM photo_links WHERE token_hash = ?').bind(await sha256(t)).run() };
}
export async function readTempLink(db, token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const row = await db.prepare('SELECT data, expires_at FROM photo_links WHERE token_hash = ?').bind(await sha256(token)).first();
  return row && row.expires_at > nowIso() ? row.data : null;
}

// 게시: 컨테이너 만들기 → 준비될 때까지 잠깐 기다림 → 게시. 애매한 실패는 다시 보내지 않는다(같은 글 두 번 방지).
export async function publish(env, db, shopId, imageUrl, caption, { fetcher = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const row = await db.prepare('SELECT ig_user_id, token_enc, expires_at FROM insta_links WHERE shop_id = ?').bind(shopId).first();
  if (!row) throw new IgError('not-linked');
  if (row.expires_at <= nowIso()) throw new IgError('token-expired');
  const token = await unseal(env, row.token_enc);
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const box = await igJson(await fetcher(`${GRAPH}/${VER}/${row.ig_user_id}/media`, { method: 'POST', headers: auth, body: JSON.stringify({ image_url: imageUrl, caption }) }));
  if (!box.id) throw new IgError('ig-error', 'no container');
  for (let i = 0; i < 8; i += 1) {
    const st = await igJson(await fetcher(`${GRAPH}/${VER}/${box.id}?fields=status_code`, { headers: auth }));
    if (st.status_code === 'FINISHED') break;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new IgError('ig-error', `container ${st.status_code}`);
    if (i === 7) throw new IgError('ig-slow');
    await sleep(1500);
  }
  const pub = await igJson(await fetcher(`${GRAPH}/${VER}/${row.ig_user_id}/media_publish`, { method: 'POST', headers: auth, body: JSON.stringify({ creation_id: box.id }) }));
  return String(pub.id || '');
}

// 매 10분 (cron): 15일 안에 끝나는 토큰은 늘리고(하루 한 번까지), 끝난 공개 주소·state는 지운다
export async function instaMaintain(env, db, fetcher = fetch, at = nowIso()) {
  await db.prepare('DELETE FROM photo_links WHERE expires_at <= ?').bind(at).run();
  await db.prepare('DELETE FROM oauth_states WHERE created_at <= ?').bind(new Date(Date.parse(at) - 600e3).toISOString()).run();
  if (!igReady(env)) return 0;
  const soon = new Date(Date.parse(at) + 15 * DAY).toISOString();
  const dayAgo = new Date(Date.parse(at) - DAY).toISOString();
  const { results } = await db.prepare('SELECT shop_id, token_enc FROM insta_links WHERE expires_at < ? AND expires_at > ? AND refreshed_at < ? LIMIT 20').bind(soon, at, dayAgo).all();
  let n = 0;
  for (const r of results || []) {
    try {
      const j = await igJson(await fetcher(`${GRAPH}/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: await unseal(env, r.token_enc) })}`));
      await db.prepare('UPDATE insta_links SET token_enc = ?, expires_at = ?, refreshed_at = ? WHERE shop_id = ?')
        .bind(await seal(env, j.access_token), new Date(Date.parse(at) + (Number(j.expires_in) || 60 * 86400) * 1000).toISOString(), at, r.shop_id).run();
      n += 1;
    } catch {
      await db.prepare('UPDATE insta_links SET refreshed_at = ? WHERE shop_id = ?').bind(at, r.shop_id).run(); // 내일 다시
    }
  }
  return n;
}
