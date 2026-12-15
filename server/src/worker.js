// Cloudflare Worker: API + 정적 앱(PWA)
// 원칙: 비밀번호 없음(이메일 링크), 토큰은 해시만 저장, 쿠키는 HttpOnly·Secure·SameSite=Lax,
// 바꾸는 요청은 같은 출처 + X-Gage 헤더만, 직원은 허용 목록으로만 보고 정해진 동작으로만 쓴다(P7·P8).
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { nowIso, addMin, randomToken, newId, sha256, normEmail, isEmail, cleanName } from './util.js';
import { sendMail, loginMail } from './mail.js';
import { loadState, saveFull, saveOp, backups, Conflict } from './store.js';
import { staffProjection, resolveOp, can, OpError } from './perm.js';
import { batonNotices } from './notify.js';
import { runAi, dailyLimits } from './ai.js';
import { noticesFromOp, noticesFromSave, saveNotices, deliverDue, getVapid } from './notify.js';
import { housekeep, closeShop, purgeUser } from './housekeep.js';
import { sealLedger, verifyLedger, readLedger, baselineLedger, historyOf } from './ledger.js';
import { hygieneReport, hoursReport, monthReport, toCsv, toHtml, okMonth, lastDay } from './reports.js';
import { PHOTO_ID, okImage, putPhoto, getPhoto, delPhoto, dataBytes } from './photos.js';
import { EV_ID, checkEvidence, putEvidence, listEvidence, getEvidence } from './evidence.js';
import { captureCaps, checkCapture, processCapture } from './capture.js';
import { handleEmail, currentAlias, rotateAlias, mailLog, mailDomain } from './intake_mail.js';
import { weatherCron, weatherBrief } from './weather.js';
import { effectiveTier, canUseFeature, getMaxStaffLimit } from '../../app/src/core/plan.js';
import { billingEnabled, createCheckout, createPortal, cancelSubscriptionNow, verifyStripeSignature, handleStripeEvent } from './billing.js';
import { IgError, igReady, startLink, takeState, finishLink, saveLink, linkInfo, unlink, tempLink, readTempLink, publish, instaMaintain } from './insta.js';

const SESSION_DAYS = 30; // = KEEP.sessionDays (housekeep.js, /datenschutz)
// 응답을 먼저 보내고 뒤에서 마저 하기 (Workers 의 waitUntil, 테스트에서는 그냥 기다림)
const later = (c, p) => { try { c.executionCtx.waitUntil(p); } catch { return p; } return null; };

// 개발 모드: 메일 대신 화면에 링크. 공개 주소에서 아무나 남의 이메일로 들어오지 못하게 '개발 키'가 맞아야 한다.
// 키 원문은 저장소에 없다. DEV_KEY_HASH(sha256)만 설정에 둔다.
async function devOk(env, key) {
  if (env.DEV !== '1' || typeof key !== 'string' || key.length < 16) return false;
  const want = env.DEV_KEY_HASH || (env.DEV_KEY ? await sha256(env.DEV_KEY) : '');
  if (!want) return false;
  const got = await sha256(key);
  let diff = 0;
  for (let i = 0; i < Math.max(want.length, got.length); i += 1) diff |= (want.charCodeAt(i) || 0) ^ (got.charCodeAt(i) || 0);
  return diff === 0;
}
const LOGIN_MIN = 15;
const app = new Hono();

const audit = (db, shopId, userId, action) => db.prepare('INSERT INTO audit (shop_id, user_id, action, at) VALUES (?, ?, ?, ?)').bind(shopId, userId, action, nowIso()).run();

// ── 공통: 보안 헤더 ──
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'same-origin');
  c.header('X-Frame-Options', 'DENY');
  if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store');
});

// ── 바꾸는 요청은 같은 출처에서만 (CSRF) ──
app.use('/api/*', async (c, next) => {
  if (!['GET', 'HEAD'].includes(c.req.method) && c.req.path !== '/api/stripe/webhook') { // Stripe 웹훅은 출처 대신 서명으로 검사
    const origin = c.req.header('Origin');
    const self = new URL(c.req.url).origin;
    if (c.req.header('X-Gage') !== '1' || (origin && origin !== self)) return c.json({ error: 'bad-origin' }, 403);
  }
  await next();
});

// ── 세션 ──
app.use('/api/*', async (c, next) => {
  const sid = getCookie(c, 'sid');
  if (sid) {
    const row = await c.env.DB.prepare('SELECT s.user_id, s.expires_at, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ?').bind(await sha256(sid)).first();
    if (row && row.expires_at > nowIso()) c.set('user', { id: row.user_id, email: row.email, name: row.name });
  }
  await next();
});
// ── 같은 요청 두 번 막기 (멱등성) ──
// 가게 안의 바꾸는 요청에 X-Client-Req-Id가 붙어 오면: 처음이면 처리하고 응답을 저장, 다시 오면 저장한 응답을 그대로.
// 키는 (가게, 로그인한 사람, 요청 id): 남의 응답을 돌려받을 수 없다. 처리 중에 또 오면 409 in-flight (발신함이 나중에 다시).
// 서버 오류(5xx)는 저장하지 않는다 → 다시 보내면 다시 처리.
const IDEM_ID = /^[A-Za-z0-9_-]{8,64}$/;
app.use('/api/shops/:shop/*', async (c, next) => {
  const rid = c.req.header('X-Client-Req-Id');
  if (['GET', 'HEAD'].includes(c.req.method) || !rid || !c.get('user')) return next();
  if (!IDEM_ID.test(rid)) return c.json({ error: 'req-id' }, 400);
  const db = c.env.DB;
  const shop = c.req.param('shop');
  const uid = c.get('user').id;
  const path = new URL(c.req.url).pathname;
  const ins = await db.prepare('INSERT OR IGNORE INTO idempotency (shop_id, user_id, req_id, method, path, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(shop, uid, rid, c.req.method, path, nowIso()).run();
  if (!ins.meta || ins.meta.changes !== 1) {
    const row = await db.prepare('SELECT method, path, status, body FROM idempotency WHERE shop_id = ? AND user_id = ? AND req_id = ?').bind(shop, uid, rid).first();
    if (!row) return c.json({ error: 'in-flight' }, 409);
    if (row.method !== c.req.method || row.path !== path) return c.json({ error: 'req-id-reused' }, 422);
    if (row.status === null) return c.json({ error: 'in-flight' }, 409);
    return new Response(row.body, { status: row.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Idempotent-Replay': '1' } });
  }
  try {
    await next();
  } catch (e) {
    await db.prepare('DELETE FROM idempotency WHERE shop_id = ? AND user_id = ? AND req_id = ?').bind(shop, uid, rid).run();
    throw e;
  }
  const res = c.res;
  if (res.status >= 500 || !(res.headers.get('Content-Type') || '').includes('json')) {
    await db.prepare('DELETE FROM idempotency WHERE shop_id = ? AND user_id = ? AND req_id = ?').bind(shop, uid, rid).run();
    return;
  }
  const body = await res.clone().text();
  await db.prepare('UPDATE idempotency SET status = ?, body = ?, done_at = ? WHERE shop_id = ? AND user_id = ? AND req_id = ?').bind(res.status, body, nowIso(), shop, uid, rid).run();
});
const needUser = async (c, next) => (c.get('user') ? next() : c.json({ error: 'login' }, 401));

// 가게 소속 확인 → c.get('member')
const needMember = async (c, next) => {
  const m = await c.env.DB.prepare('SELECT m.role, m.member_key, m.delegated, s.name AS shop_name, s.plan_status, s.plan_tier, s.plan_ends_at, s.stripe_customer_id, s.stripe_subscription_id FROM members m JOIN shops s ON s.id = m.shop_id WHERE m.shop_id = ? AND m.user_id = ? AND s.deleted_at IS NULL')
    .bind(c.req.param('shop'), c.get('user').id).first();
  if (!m) return c.json({ error: 'not-member' }, 404); // 남의 가게는 있는지조차 알리지 않는다
  const { plan_status, plan_tier, plan_ends_at, stripe_customer_id, stripe_subscription_id, ...rest } = m;
  c.set('member', { ...rest, delegated: JSON.parse(m.delegated || '[]'), name: c.get('user').name });
  const plan = { status: plan_status, tier: plan_tier, endsAt: plan_ends_at, customerId: stripe_customer_id, subscriptionId: stripe_subscription_id };
  plan.effective = effectiveTier(plan);
  c.set('plan', plan);
  // 해지된 가게: 읽기·문서·내보내기·지우기·다시 구독만. 새로 쓰는 요청(POST·PUT·PATCH)은 막는다 (지우기 DELETE 는 언제나)
  if (plan.effective === 'readonly' && ['POST', 'PUT', 'PATCH'].includes(c.req.method) && !/\/billing\/(checkout|portal)$/.test(c.req.path)) return c.json({ error: 'PLAN_READONLY' }, 403);
  return next();
};
// Pro 전용: Starter 가게가 부르면 403 + 무엇이 필요한지
const pro = (feature) => async (c, next) => (canUseFeature(c.get('plan'), feature) ? next() : c.json({ error: 'PLAN_UPGRADE_REQUIRED', requiredTier: 'pro', feature }, 403));
const planOf = (c) => c.get('plan');
const only = (action) => async (c, next) => (can(c.get('member'), action) ? next() : c.json({ error: 'owner-only' }, 403));

// ── 로그인: 이메일 링크 ──
app.post('/api/auth/request', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = normEmail(body.email);
  if (!isEmail(email)) return c.json({ error: 'email' }, 400);
  const db = c.env.DB;
  // 같은 주소로 15분에 5번까지
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?').bind(email, addMin(-15)).first();
  if (recent && recent.n >= 5) return c.json({ error: 'too-many' }, 429);
  const token = randomToken();
  const invite = typeof body.invite === 'string' ? await sha256(body.invite) : null;
  await db.prepare('INSERT INTO login_tokens (token_hash, email, invite_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), email, invite, addMin(LOGIN_MIN), nowIso()).run();
  const link = `${new URL(c.req.url).origin}/login?t=${token}`;
  const mail = await sendMail(c.env, { to: email, ...loginMail(link) });
  // 주소가 등록돼 있는지는 알려주지 않는다. 개발 모드 + 개발 키가 맞을 때만 링크를 화면에 돌려준다
  return c.json({ ok: true, sent: mail.sent, ...(await devOk(c.env, body.devKey) ? { devLink: link } : {}) });
});

app.post('/api/auth/verify', async (c) => {
  const { token } = await c.req.json().catch(() => ({}));
  if (typeof token !== 'string' || token.length < 20) return c.json({ error: 'token' }, 400);
  const db = c.env.DB;
  const th = await sha256(token);
  const row = await db.prepare('SELECT email, invite_hash, expires_at, used_at FROM login_tokens WHERE token_hash = ?').bind(th).first();
  if (!row || row.used_at || row.expires_at < nowIso()) return c.json({ error: 'expired' }, 400);
  const used = await db.prepare('UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').bind(nowIso(), th).run();
  if (!used.meta || used.meta.changes !== 1) return c.json({ error: 'expired' }, 400);
  let user = await db.prepare('SELECT id, name FROM users WHERE email = ?').bind(row.email).first();
  if (!user) {
    user = { id: newId('us'), name: '' };
    await db.prepare('INSERT INTO users (id, email, name, created_at) VALUES (?, ?, ?, ?)').bind(user.id, row.email, '', nowIso()).run();
  }
  // 초대 링크로 왔으면 그 가게에 직원으로 들어간다 (초대받은 주소와 같을 때만)
  let joined = null;
  if (row.invite_hash) {
    const inv = await db.prepare('SELECT shop_id, email, name, member_key, expires_at, used_at FROM invites WHERE token_hash = ?').bind(row.invite_hash).first();
    if (inv && !inv.used_at && inv.expires_at > nowIso() && inv.email === row.email) {
      await db.prepare('INSERT OR IGNORE INTO members (shop_id, user_id, role, member_key, delegated, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(inv.shop_id, user.id, 'staff', inv.member_key, '[]', nowIso()).run();
      await db.prepare('UPDATE invites SET used_at = ? WHERE token_hash = ?').bind(nowIso(), row.invite_hash).run();
      // 초대 전에 사장이 마케팅 담당으로 정해 두었으면 들어오는 순간 권한도 맞춘다
      const cur = await loadState(db, inv.shop_id).catch(() => null);
      if (cur && cur.state) await syncDelegation(db, inv.shop_id, null, cur.state);
      if (!user.name) await db.prepare('UPDATE users SET name = ? WHERE id = ?').bind(inv.name, user.id).run();
      await audit(db, inv.shop_id, user.id, 'invite.accept');
      joined = inv.shop_id;
    }
  }
  const sid = randomToken();
  await db.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').bind(await sha256(sid), user.id, addMin(SESSION_DAYS * 1440), nowIso()).run();
  setCookie(c, 'sid', sid, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: SESSION_DAYS * 86400 });
  return c.json({ ok: true, joined });
});

app.post('/api/auth/logout', async (c) => {
  const sid = getCookie(c, 'sid');
  if (sid) await c.env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(sid)).run();
  deleteCookie(c, 'sid', { path: '/' });
  return c.json({ ok: true });
});

// ── 나와 내 가게들 ──
// 베타 1차 집중 모드: 값이 없거나 'false' 가 아니면 켜짐. 화면에서 3D 지도·날씨 프렙 가이드만 숨긴다 (API·테스트는 그대로)
export const betaCoreOnly = (env = {}) => String(env.BETA_CORE_ONLY ?? 'true').trim().toLowerCase() !== 'false';

app.get('/api/me', needUser, async (c) => {
  const u = c.get('user');
  const { results } = await c.env.DB.prepare('SELECT s.id, s.name, m.role FROM members m JOIN shops s ON s.id = m.shop_id WHERE m.user_id = ? AND s.deleted_at IS NULL ORDER BY s.created_at').bind(u.id).all();
  return c.json({ user: { email: u.email, name: u.name }, shops: results || [] });
});

app.post('/api/me', needUser, async (c) => {
  const { name } = await c.req.json().catch(() => ({}));
  const n = cleanName(name);
  if (!n) return c.json({ error: 'name' }, 400);
  await c.env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(n, c.get('user').id).run();
  return c.json({ ok: true });
});

// 초대 링크를 연 사람에게 '어느 가게가 불렀는지'만 알려 준다 (이메일·이름은 주지 않음)
app.get('/api/invite', async (c) => {
  const tok = c.req.query('token');
  if (typeof tok !== 'string' || tok.length < 20) return c.json({ error: 'not-found' }, 404);
  const row = await c.env.DB.prepare('SELECT s.name, i.expires_at, i.used_at FROM invites i JOIN shops s ON s.id = i.shop_id WHERE i.token_hash = ? AND s.deleted_at IS NULL').bind(await sha256(tok)).first();
  if (!row || row.used_at || row.expires_at < nowIso()) return c.json({ error: 'not-found' }, 404);
  return c.json({ shop: row.name });
});

// 계정 지우기 (본인만, 이메일을 다시 적어야). 사장으로 있는 가게가 남아 있으면 먼저 가게를 지워야 한다.
app.delete('/api/me', needUser, async (c) => {
  const u = c.get('user');
  const { confirm } = await c.req.json().catch(() => ({}));
  if (String(confirm || '').trim().toLowerCase() !== u.email) return c.json({ error: 'confirm-email' }, 400);
  const own = await c.env.DB.prepare("SELECT s.name FROM members m JOIN shops s ON s.id = m.shop_id WHERE m.user_id = ? AND m.role = 'owner' AND s.deleted_at IS NULL").bind(u.id).all();
  if ((own.results || []).length) return c.json({ error: 'owns-shop', shops: own.results.map((r) => r.name) }, 409);
  await purgeUser(c.env.DB, u.id);
  setCookie(c, 'sid', '', { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: 0 });
  return c.json({ ok: true });
});

// 가게 만들기: 만든 사람이 사장
app.post('/api/shops', needUser, async (c) => {
  const { name } = await c.req.json().catch(() => ({}));
  const shopName = cleanName(name, 60);
  if (!shopName) return c.json({ error: 'name' }, 400);
  const db = c.env.DB;
  const u = c.get('user');
  const count = await db.prepare("SELECT COUNT(*) AS n FROM members WHERE user_id = ? AND role = 'owner'").bind(u.id).first();
  if (count && count.n >= 5) return c.json({ error: 'too-many-shops' }, 429);
  const id = newId('sh');
  const key = newId('mb');
  await db.prepare('INSERT INTO shops (id, name, created_at) VALUES (?, ?, ?)').bind(id, shopName, nowIso()).run();
  await db.prepare('INSERT INTO members (shop_id, user_id, role, member_key, delegated, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, u.id, 'owner', key, '[]', nowIso()).run();
  await audit(db, id, u.id, 'shop.create');
  return c.json({ ok: true, id, memberKey: key });
});

// ── 가게 상태 ──
app.get('/api/shops/:shop/state', needUser, needMember, async (c) => {
  const m = c.get('member');
  const { version, state } = await loadState(c.env.DB, c.req.param('shop'));
  const p = c.get('plan');
  // 화면용 플랜 정보: 직원에게는 등급 이름만 (구독 상태·만료일·결제 여부·Stripe 번호는 사장에게만)
  const plan = m.role === 'owner'
    ? { effectiveTier: p.effective, maxStaff: getMaxStaffLimit(p), status: p.status, tier: p.tier, endsAt: p.endsAt, billing: billingEnabled(c.env), hasCustomer: Boolean(p.customerId) }
    : { effectiveTier: p.effective };
  return c.json({ version, role: m.role, memberKey: m.member_key, plan, meta: { betaCoreOnly: betaCoreOnly(c.env) }, state: m.role === 'owner' ? state : staffProjection(state, m) });
});

// 권한 위임: 화면의 '마케팅 담당'(가게 상태 team[].marketing)을 서버 권한(members.delegated)에 맞춘다.
// 예전엔 화면만 바뀌고 서버 권한은 그대로라, 담당으로 정해도 직원 휴대폰에 리뷰·게시물이 가지 않았다.
// 바뀐 사람만, 직원 자리만 (사장 자리는 건드리지 않음). 지금 서버가 실제로 여는 위임은 마케팅 하나.
async function syncDelegation(db, shopId, before, after) {
  const want = new Map(((after && after.team) || []).filter((m) => m.role !== 'owner').map((m) => [m.id, m.marketing === true]));
  if (!want.size) return;
  // 서버에 있는 직원 자리와 비교해서 다른 것만 고친다 (초대 전에 담당으로 정해 둔 사람도 들어오면 맞춰짐)
  const { results } = await db.prepare("SELECT member_key, delegated FROM members WHERE shop_id = ? AND role = 'staff'").bind(shopId).all();
  for (const r of results || []) {
    if (!want.has(r.member_key)) continue;
    let cur = [];
    try { cur = JSON.parse(r.delegated || '[]'); } catch { cur = []; }
    const has = cur.includes('marketing');
    if (has === want.get(r.member_key)) continue;
    const next = want.get(r.member_key) ? [...cur.filter((x) => x !== 'marketing'), 'marketing'] : cur.filter((x) => x !== 'marketing');
    await db.prepare("UPDATE members SET delegated = ? WHERE shop_id = ? AND member_key = ? AND role = 'staff'").bind(JSON.stringify(next), shopId, r.member_key).run();
  }
}

app.put('/api/shops/:shop/state', needUser, needMember, only('state.put'), async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || !Number.isInteger(body.baseVersion) || !body.state || typeof body.state !== 'object') return c.json({ error: 'body' }, 400);
  // Starter: 3D 지도 저장·새 긴급 대타 요청은 Pro (이미 있는 기록은 그대로 둔다 — 지우거나 덮지 않음)
  if (!canUseFeature(planOf(c), 'floorMap') || !canUseFeature(planOf(c), 'cover')) {
    const cur = (await loadState(c.env.DB, c.req.param('shop'))).state;
    const nx = body.state;
    if (!canUseFeature(planOf(c), 'floorMap') && nx.floorMap !== undefined && JSON.stringify(nx.floorMap ?? null) !== JSON.stringify(cur.floorMap ?? null)) return c.json({ error: 'PLAN_UPGRADE_REQUIRED', requiredTier: 'pro', feature: 'floorMap' }, 403);
    const had = new Set((cur.coverRequests || []).map((x) => x.id));
    if (!canUseFeature(planOf(c), 'cover') && Array.isArray(nx.coverRequests) && nx.coverRequests.some((x) => x && !had.has(x.id))) return c.json({ error: 'PLAN_UPGRADE_REQUIRED', requiredTier: 'pro', feature: 'cover' }, 403);
  }
  try {
    const m = c.get('member');
    const source = ['restore', 'import'].includes(body.source) ? body.source : 'save';
    const r = await saveFull(c.env.DB, c.req.param('shop'), c.get('user').id, body.baseVersion, body.state, { actor: m.member_key, role: m.role, source });
    if (r.ok) {
      const n = await saveNotices(c.env.DB, c.req.param('shop'), r.after, noticesFromSave(r.before, r.after));
      if (n) later(c, deliverDue(c.env, c.env.DB));
      await syncDelegation(c.env.DB, c.req.param('shop'), r.before, r.after);
    }
    const { before, after, ...out } = r;
    return c.json(out, r.ok ? 200 : 409);
  } catch (e) {
    if (e instanceof Conflict) return c.json({ ok: false, reason: 'conflict', version: e.version }, 409);
    throw e;
  }
});

// ── 무타자 입력: 찍기·말하기 (선 접수, 후 처리) ──
// 무엇을 쓸 수 있는지: 화면은 이것을 보고 버튼을 숨긴다 (AI 키·음성 인식이 없으면 기존 수동 흐름 그대로)
app.get('/api/shops/:shop/captures/caps', needUser, needMember, (c) => c.json(canUseFeature(planOf(c), 'aiCapture') ? captureCaps(c.env) : { photo: false, voice: false, plan: 'starter' }));
app.post('/api/shops/:shop/captures', needUser, needMember, pro('aiCapture'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const checked = await checkCapture(c.env, body);
  if (!checked.ok) return c.json({ error: checked.error }, checked.status);
  const captureId = newId('cp');
  const job = processCapture(c.env, { shopId: c.req.param('shop'), member: c.get('member'), userId: c.get('user').id, userName: c.get('user').name || '', checked,
    clientReqId: c.req.header('X-Client-Req-Id') || '', fetcher: c.env.AI_FETCH || fetch });
  later(c, job);
  // 기다리지 않게 바로 '접수 완료'. 정리된 제안은 승인 탭(직원은 내 제안)에 올라온다
  return c.json({ accepted: true, captureId, kind: checked.kind }, 202);
});

// ── 통합 제안: 사진·음성·전자 인보이스·에이전트가 같은 길로 ──
// 경로(바로 반영 | 사장 승인 대기)와 actorRole은 서버가 세션으로 정한다. 입력의 actorRole·status·engineCheck는 무시한다.
app.post('/api/shops/:shop/proposals', needUser, needMember, async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object') return c.json({ error: 'body' }, 400);
  const m = c.get('member');
  const shop = c.req.param('shop');
  const clientReqId = c.req.header('X-Client-Req-Id') || (typeof body.clientReqId === 'string' ? body.clientReqId : '');
  const id = newId('pr');
  let last;
  try {
    const rop = resolveOp({ type: 'proposal.add', id, args: { source: body.source, intentType: body.intentType, payload: body.payload, evidenceId: body.evidenceId, clientReqId } }, m, c.get('user').name || '');
    last = await saveOp(c.env.DB, shop, c.get('user').id, rop, { actor: m.member_key, role: m.role });
  } catch (e) {
    // 사장만 하는 일을 직원이 동작으로 부르면 403 (시간표·업종 프리셋·3D 지도·대타·인건비 기준 등)
    if (e instanceof OpError) return c.json({ error: e.message === 'owner-only' ? 'owner-only' : 'op', code: e.message }, e.message === 'owner-only' ? 403 : 400);
    if (e instanceof Conflict) return c.json({ error: 'busy' }, 409);
    if (e && e.code === 'intent') return c.json({ error: 'intent' }, 400);
    throw e;
  }
  const p = last.state.proposals.find((x) => x.id === id) || last.state.proposals.find((x) => clientReqId && x.clientReqId === clientReqId && x.actor === m.member_key);
  if (!p) return c.json({ error: 'not-saved' }, 500);
  return c.json({ ok: true, version: last.version, proposal: p, mode: p.auto ? 'applied' : 'pending', state: m.role === 'owner' ? last.state : staffProjection(last.state, m) });
});

app.post('/api/shops/:shop/ops', needUser, needMember, async (c) => {
  const body = await c.req.json().catch(() => null);
  const ops = body && Array.isArray(body.ops) ? body.ops.slice(0, 20) : null;
  if (!ops || !ops.length) return c.json({ error: 'body' }, 400);
  const m = c.get('member');
  const shop = c.req.param('shop');
  let last = null;
  try {
    for (const op of ops) {
      // 보낸 사람은 세션으로 정한다. 입력에 든 by·who·at·id 는 무시
      const rop = resolveOp({ type: op && op.type, args: op && op.args }, m, c.get('user').name || '');
      last = await saveOp(c.env.DB, shop, c.get('user').id, rop, { actor: m.member_key, role: m.role });
      const n = await saveNotices(c.env.DB, shop, last.state, noticesFromOp(last.state, rop));
      if (n) later(c, deliverDue(c.env, c.env.DB));
    }
  } catch (e) {
    if (e instanceof OpError) return c.json({ error: e.message === 'owner-only' ? 'owner-only' : 'op', code: e.message }, e.message === 'owner-only' ? 403 : 400);
    if (e instanceof Conflict) return c.json({ error: 'busy' }, 409);
    throw e;
  }
  return c.json({ ok: true, version: last.version, state: m.role === 'owner' ? last.state : staffProjection(last.state, m) });
});

// ── AI (우리 API 키, 가게별 하루 한도) ──
// 모든 가게가 함께 읽는 자료 (예약 작업이 공식 출처로 쓴 것): 가게 신문 · 법 변경 · 관청 정보. 로그인한 사람만, 정해진 경로만, 읽기만.
export const SHARED_PATH = /^(trends\/index|trends\/\d{4}-\d{2}-[a-z]{3,12}|rules\/updates|authorities\/DE-[A-Z]{2}-[a-z-]{2,40})$/;
app.get('/api/shared', needUser, async (c) => {
  const path = String(c.req.query('path') || '');
  if (!SHARED_PATH.test(path)) return c.json({ error: 'path' }, 400);
  const row = await c.env.DB.prepare('SELECT body, updated_at FROM shared_docs WHERE path = ?').bind(path).first();
  if (!row) return c.json({ error: 'not-found' }, 404);
  let doc = null;
  try { doc = JSON.parse(row.body); } catch { return c.json({ error: 'bad-doc' }, 500); }
  c.header('Cache-Control', 'private, max-age=300');
  return c.json({ doc, updatedAt: row.updated_at });
});
app.post('/api/shops/:shop/ai', needUser, needMember, pro('ai'), async (c) => {
  const body = await c.req.json().catch(() => null);
  const r = await runAi(c.env, c.env.DB, c.req.param('shop'), c.get('member'), body, c.env.AI_FETCH || fetch);
  return c.json(r.json, r.status);
});
app.get('/api/shops/:shop/ai/usage', needUser, needMember, only('backups'), async (c) => {
  // 날짜 줄만 (받아쓰기 'stt-날짜'·3D 지도 'floor-날짜' 같은 기능별 칸은 빼고)
  const { results } = await c.env.DB.prepare("SELECT day, calls, input_tokens, output_tokens FROM ai_usage WHERE shop_id = ? AND day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' ORDER BY day DESC LIMIT 31").bind(c.req.param('shop')).all();
  return c.json({ limit: dailyLimits(c.env), days: results || [] });
});

// ── 직원 초대·권한 위임 (사장만) ──
app.post('/api/shops/:shop/invites', needUser, needMember, only('invite'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const email = normEmail(body.email);
  const name = cleanName(body.name);
  if (!isEmail(email) || !name) return c.json({ error: 'body' }, 400);
  const db = c.env.DB;
  const shop = c.req.param('shop');
  const token = randomToken();
  if (body.memberKey !== undefined && !(typeof body.memberKey === 'string' && /^[A-Za-z0-9_-]{2,40}$/.test(body.memberKey))) return c.json({ error: 'member-key' }, 400);
  const key = body.memberKey || newId('mb');
  // 직원 수 상한: 들어온 직원 + 아직 안 쓴 초대 (같은 자리 다시 초대는 한 번만 센다)
  const max = getMaxStaffLimit(planOf(c));
  const n = await db.prepare("SELECT (SELECT COUNT(*) FROM members WHERE shop_id = ?1 AND role = 'staff') + (SELECT COUNT(DISTINCT member_key) FROM invites WHERE shop_id = ?1 AND used_at IS NULL AND expires_at > ?2 AND member_key != ?3 AND member_key NOT IN (SELECT member_key FROM members WHERE shop_id = ?1)) AS n").bind(shop, nowIso(), key).first();
  const already = await db.prepare('SELECT 1 FROM members WHERE shop_id = ? AND member_key = ?').bind(shop, key).first();
  if (!already && n && n.n >= max) return c.json(planOf(c).effective === 'starter' ? { error: 'PLAN_UPGRADE_REQUIRED', requiredTier: 'pro', feature: 'staff', maxStaff: max } : { error: 'STAFF_LIMIT', maxStaff: max }, 403);
  await db.prepare('INSERT INTO invites (token_hash, shop_id, email, name, member_key, invited_by, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(await sha256(token), shop, email, name, key, c.get('user').id, addMin(7 * 1440)).run();
  const link = `${new URL(c.req.url).origin}/login?invite=${token}`;
  const mail = await sendMail(c.env, { to: email, subject: `${c.get('member').shop_name}에서 초대했어요`, text: `${name} 님, 아래 링크로 들어와 이메일을 적으면 바로 함께 쓸 수 있어요 (7일 안).\n\n${link}` });
  await audit(db, shop, c.get('user').id, 'invite');
  return c.json({ ok: true, sent: mail.sent, memberKey: key, ...(c.env.DEV === '1' ? { devLink: link } : {}) }); // 초대 링크는 사장 본인에게만 돌아간다
});

// 계정이 있는 사람 목록 (사장만): 팀 이름 칩 중 누가 아직 초대 전인지 알기 위해
app.get('/api/shops/:shop/members', needUser, needMember, only('invite'), async (c) => {
  const { results } = await c.env.DB.prepare('SELECT m.member_key, m.role, m.delegated, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.shop_id = ?').bind(c.req.param('shop')).all();
  const inv = await c.env.DB.prepare('SELECT member_key, email FROM invites WHERE shop_id = ? AND used_at IS NULL AND expires_at > ?').bind(c.req.param('shop'), nowIso()).all();
  return c.json({ members: (results || []).map((r) => ({ key: r.member_key, role: r.role, email: r.email, delegated: JSON.parse(r.delegated || '[]') })), pending: (inv.results || []).map((r) => ({ key: r.member_key, email: r.email })) });
});

app.post('/api/shops/:shop/members/:key', needUser, needMember, only('member.update'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const allowed = ['marketing', 'orders', 'shifts'];
  const delegated = (Array.isArray(body.delegated) ? body.delegated : []).filter((x) => allowed.includes(x));
  const r = await c.env.DB.prepare("UPDATE members SET delegated = ? WHERE shop_id = ? AND member_key = ? AND role = 'staff'").bind(JSON.stringify(delegated), c.req.param('shop'), c.req.param('key')).run();
  await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'member.update');
  return c.json({ ok: r.meta.changes === 1 });
});

app.delete('/api/shops/:shop/members/:key', needUser, needMember, only('member.remove'), async (c) => {
  const db = c.env.DB;
  const shop = c.req.param('shop');
  const row = await db.prepare("SELECT user_id FROM members WHERE shop_id = ? AND member_key = ? AND role = 'staff'").bind(shop, c.req.param('key')).first();
  if (!row) return c.json({ ok: false }, 404);
  await db.prepare('DELETE FROM members WHERE shop_id = ? AND user_id = ?').bind(shop, row.user_id).run();
  await audit(db, shop, c.get('user').id, 'member.remove');
  return c.json({ ok: true });
});

// ── 쌓이는 락인: 내보내기·지우기는 언제나 (사장) ──
app.get('/api/shops/:shop/export', needUser, needMember, only('export'), async (c) => {
  const { version, state } = await loadState(c.env.DB, c.req.param('shop'));
  await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'export');
  c.header('Content-Disposition', `attachment; filename="shop-${new Date().toISOString().slice(0, 10)}.json"`);
  return c.json({ exportedAt: nowIso(), version, state });
});

// 사건 장부: 사장만. 봉인·검사는 누구나 다시 계산해 볼 수 있게 그대로 보여 준다
app.get('/api/shops/:shop/ledger', needUser, needMember, only('ledger'), async (c) => c.json({ events: await readLedger(c.env.DB, c.req.param('shop'), { entity: c.req.query('entity') || '', since: c.req.query('since') || '', before: Number(c.req.query('before')) || 0, limit: Number(c.req.query('limit')) || 100 }) }));
app.get('/api/shops/:shop/ledger/verify', needUser, needMember, only('ledger'), async (c) => {
  await sealLedger(c.env.DB, 2000);
  return c.json(await verifyLedger(c.env.DB, c.req.param('shop')));
});

// 바깥으로 꺼내는 기록 3종: 인쇄용(→PDF)·CSV. 위생=사장·위생 담당, 근무시간=사장(전체)·직원(자기 것만), 월간 묶음=사장
app.get('/api/shops/:shop/reports/:kind', needUser, needMember, async (c) => {
  const shopId = c.req.param('shop'); const kind = c.req.param('kind'); const m = c.get('member');
  const month = c.req.query('month'); const format = c.req.query('format') === 'csv' ? 'csv' : 'html';
  if (!okMonth(month)) return c.json({ error: 'month' }, 400);
  const owner = m.role === 'owner'; const deleg = m.delegated || [];
  if (kind === 'month' && !owner) return c.json({ error: 'owner-only' }, 403);
  if (kind === 'hygiene' && !owner && !deleg.includes('hygiene')) return c.json({ error: 'owner-only' }, 403);
  if (!['hygiene', 'hours', 'month'].includes(kind)) return c.json({ error: 'not-found' }, 404);
  const { state } = await loadState(c.env.DB, shopId);
  const range = { from: `${month}-01`, to: lastDay(month) };
  const hist = async (e) => historyOf(c.env.DB, shopId, e, state[e], range);
  let rep;
  if (kind === 'hygiene') rep = hygieneReport(state, month, await hist('hygiene'));
  else if (kind === 'hours') {
    const who = owner ? (c.req.query('member') || null) : m.member_key; // 직원은 자기 기록만
    rep = hoursReport(state, month, await hist('shifts'), who);
    rep.member = owner ? who : null;
  } else rep = monthReport(state, month, { shifts: await hist('shifts'), cash: await hist('cash') });
  rep.monthKey = month;
  await audit(c.env.DB, shopId, c.get('user').id, `report.${kind}`);
  const file = `yolkly-${kind}-${month}`;
  if (format === 'csv') {
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="${file}.csv"`);
    return c.body(toCsv(rep));
  }
  await sealLedger(c.env.DB, 500);
  const v = await verifyLedger(c.env.DB, shopId);
  c.header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; connect-src 'self'");
  return c.html(toHtml(rep, { ledgerOk: v.ok, back: c.req.query('back') }));
});

app.get('/api/shops/:shop/backups', needUser, needMember, only('backups'), async (c) => c.json({ backups: await backups(c.env.DB, c.req.param('shop')) }));

app.delete('/api/shops/:shop', needUser, needMember, only('shop.delete'), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (body.confirm !== c.get('member').shop_name) return c.json({ error: 'confirm-name' }, 400);
  await c.env.DB.prepare('UPDATE shops SET deleted_at = ? WHERE id = ?').bind(nowIso(), c.req.param('shop')).run();
  // 지운 가게에 돈이 계속 나가지 않게: 살아 있는 구독은 바로 끝낸다 (실패해도 지우기는 막지 않고 기록만)
  const plan = planOf(c);
  if (plan.subscriptionId && plan.status !== 'canceled') {
    try { await cancelSubscriptionNow(c.env, plan.subscriptionId); await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'billing.cancel-on-delete'); } catch { await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'billing.cancel-failed'); }
  }
  await closeShop(c.env.DB, c.req.param('shop')); // 바깥 연결·알림·초대는 바로 끊고, 기록은 30일 뒤 완전 삭제
  await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'shop.delete');
  return c.json({ ok: true });
});

// ── 구독 (Stripe): 사장만. 결제 키가 없으면 404 — 화면에는 버튼 자체가 없다 ──
app.post('/api/shops/:shop/billing/checkout', needUser, needMember, only('billing'), async (c) => {
  if (!billingEnabled(c.env)) return c.json({ error: 'not-configured' }, 404);
  const { tier } = await c.req.json().catch(() => ({}));
  if (!['starter', 'pro'].includes(tier)) return c.json({ error: 'tier' }, 400);
  const p = planOf(c);
  try {
    const r = await createCheckout(c.env, { shop: { id: c.req.param('shop'), stripe_customer_id: p.customerId }, tier, email: c.get('user').email, origin: new URL(c.req.url).origin });
    await audit(c.env.DB, c.req.param('shop'), c.get('user').id, `billing.checkout-start:${tier}`);
    return c.json({ url: r.url });
  } catch (e) { return c.json({ error: 'stripe', code: e.message }, e.status === 400 ? 400 : 502); }
});
app.post('/api/shops/:shop/billing/portal', needUser, needMember, only('billing'), async (c) => {
  if (!billingEnabled(c.env)) return c.json({ error: 'not-configured' }, 404);
  try {
    const r = await createPortal(c.env, { shop: { stripe_customer_id: planOf(c).customerId }, origin: new URL(c.req.url).origin });
    return c.json({ url: r.url });
  } catch (e) { return c.json({ error: e.message === 'no-customer' ? 'no-customer' : 'stripe' }, e.status === 409 ? 409 : 502); }
});
// Stripe → 우리: 서명(STRIPE_WEBHOOK_SECRET) 확인 후 플랜 상태를 맞춘다. 로그인·출처 검사 대신 서명
app.post('/api/stripe/webhook', async (c) => {
  if (!c.env.STRIPE_WEBHOOK_SECRET) return c.json({ error: 'not-configured' }, 404);
  const raw = await c.req.text();
  if (raw.length > 512 * 1024) return c.json({ error: 'size' }, 413);
  if (!(await verifyStripeSignature(c.env.STRIPE_WEBHOOK_SECRET, raw, c.req.header('Stripe-Signature')))) return c.json({ error: 'signature' }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return c.json({ error: 'json' }, 400); }
  const r = await handleStripeEvent(c.env, event);
  return c.json({ received: true, ...('shopId' in r ? { status: r.status } : {}) });
});

// ── 알림 (P10) ──
app.get('/api/push/key', async (c) => { const v = await getVapid(c.env, c.env.DB); return c.json({ key: v.pub, on: true }); });
app.post('/api/shops/:shop/push', needUser, needMember, async (c) => {
  const { endpoint } = await c.req.json().catch(() => ({}));
  if (typeof endpoint !== 'string' || !/^https:\/\/[^\s]{10,600}$/.test(endpoint)) return c.json({ error: 'endpoint' }, 400);
  await c.env.DB.prepare('INSERT INTO push_subs (id, user_id, shop_id, endpoint, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, shop_id = excluded.shop_id')
    .bind(newId('ps'), c.get('user').id, c.req.param('shop'), endpoint, nowIso()).run();
  return c.json({ ok: true });
});
app.delete('/api/shops/:shop/push', needUser, needMember, async (c) => {
  const { endpoint } = await c.req.json().catch(() => ({}));
  await c.env.DB.prepare('DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?').bind(String(endpoint || ''), c.get('user').id).run();
  return c.json({ ok: true });
});
// 휴대폰이 깨어나면 읽는 곳: 나에게 온, 보낼 때가 된, 아직 안 본 알림
app.get('/api/notices', needUser, async (c) => {
  const { results } = await c.env.DB.prepare('SELECT n.id, n.title, n.body, n.link, n.urgent, n.created_at, s.name AS shop FROM notices n JOIN members m ON m.shop_id = n.shop_id AND m.member_key = n.member_key JOIN shops s ON s.id = n.shop_id WHERE m.user_id = ? AND n.seen_at IS NULL AND n.deliver_after <= ? ORDER BY n.created_at DESC LIMIT 20')
    .bind(c.get('user').id, nowIso()).all();
  return c.json({ notices: results || [] });
});
app.post('/api/notices/seen', needUser, async (c) => {
  const { ids } = await c.req.json().catch(() => ({}));
  for (const id of (Array.isArray(ids) ? ids : []).slice(0, 50)) {
    await c.env.DB.prepare('UPDATE notices SET seen_at = ? WHERE id = ? AND seen_at IS NULL AND EXISTS (SELECT 1 FROM members m WHERE m.shop_id = notices.shop_id AND m.member_key = notices.member_key AND m.user_id = ?)').bind(nowIso(), String(id), c.get('user').id).run();
  }
  return c.json({ ok: true });
});

// ── 사진 원본 (가게 안에서만) ──
app.put('/api/shops/:shop/photos/:id', needUser, needMember, async (c) => {
  const id = c.req.param('id');
  const { data } = await c.req.json().catch(() => ({}));
  if (!PHOTO_ID.test(id)) return c.json({ error: 'id' }, 400);
  if (!okImage(data)) return c.json({ error: 'image' }, 400);
  const r = await putPhoto(c.env.DB, c.req.param('shop'), c.get('member'), id, data);
  return r === 'ok' ? c.json({ ok: true }) : c.json({ error: 'forbidden' }, 403);
});
app.get('/api/shops/:shop/photos/:id', needUser, needMember, async (c) => {
  const d = PHOTO_ID.test(c.req.param('id')) ? await getPhoto(c.env.DB, c.req.param('shop'), c.get('member'), c.req.param('id')) : null;
  return d ? c.json({ data: d }) : c.json({ error: 'not-found' }, 404);
});
app.delete('/api/shops/:shop/photos/:id', needUser, needMember, async (c) => {
  if (!PHOTO_ID.test(c.req.param('id'))) return c.json({ error: 'id' }, 400);
  const r = await delPhoto(c.env.DB, c.req.param('shop'), c.get('member'), c.req.param('id'));
  return r === 'ok' ? c.json({ ok: true }) : c.json({ error: 'forbidden' }, 403);
});

// ── 증빙 원본 (사장만, 10년, 고치지 않음) ──
// 올리기는 직원도 (납품 영수증), 목록·원본 보기는 사장만
app.post('/api/shops/:shop/evidence', needUser, needMember, async (c) => {
  const ev = await checkEvidence(await c.req.json().catch(() => ({})));
  if (!ev.ok) return c.json({ error: ev.error }, ev.error === 'size' ? 413 : 400);
  return c.json(await putEvidence(c.env.DB, c.req.param('shop'), c.get('member'), ev));
});
// 날씨·요일 프렙 가이드 (오픈 브리핑용). 사장: 매출 증감 포함 · 직원: 날씨 + 주의 재료 이름만. 실패하면 { ok:false } — 화면은 날씨만 생략
app.get('/api/shops/:shop/weather', needUser, needMember, async (c) => c.json(canUseFeature(planOf(c), 'prepGuide') ? await weatherBrief(c.env, c.req.param('shop'), c.get('member').role) : { ok: false }));
// 가게 전용 증빙 이메일 수신함 (사장만). INVOICE_EMAIL_DOMAIN 이 없으면 주소를 만들지도 보여 주지도 않는다
app.get('/api/shops/:shop/mail', needUser, needMember, only('mail'), async (c) => {
  if (!mailDomain(c.env) || !canUseFeature(planOf(c), 'mailInbox')) return c.json({ enabled: false }); // Starter: 주소를 만들지도 보여 주지도 않음
  const shopId = c.req.param('shop');
  return c.json({ enabled: true, ...(await currentAlias(c.env, c.env.DB, shopId)), log: await mailLog(c.env.DB, shopId, 20) });
});
app.post('/api/shops/:shop/mail/rotate', needUser, needMember, only('mail'), pro('mailInbox'), async (c) => {
  if (!mailDomain(c.env)) return c.json({ enabled: false }, 404);
  const a = await rotateAlias(c.env, c.env.DB, c.req.param('shop'));
  await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'mail.rotate');
  return c.json({ enabled: true, ...a });
});
app.get('/api/shops/:shop/evidence', needUser, needMember, only('evidence'), async (c) => c.json({ items: await listEvidence(c.env.DB, c.req.param('shop'), { limit: Number(c.req.query('limit')) || 200 }) }));
app.get('/api/shops/:shop/evidence/:id', needUser, needMember, only('evidence'), async (c) => {
  const id = c.req.param('id');
  const r = EV_ID.test(id) ? await getEvidence(c.env.DB, c.req.param('shop'), id) : null;
  if (!r) return c.json({ error: 'not-found' }, 404);
  const ascii = r.name.replace(/[^\w.-]+/g, '_').slice(0, 80) || 'beleg';
  return new Response(r.bytes, { headers: {
    'Content-Type': r.mime === 'application/xml' ? 'application/xml; charset=utf-8' : r.mime,
    'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(r.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': 'private, no-store',
    'X-Evidence-Sha256': r.sha,
    'X-Evidence-Intact': r.same ? '1' : '0',
  } });
});

// ── 인스타 직접 연결 ──
const igMsg = (e) => (e instanceof IgError ? e.code : 'server');
app.get('/api/shops/:shop/insta', needUser, needMember, async (c) => c.json(await linkInfo(c.env, c.env.DB, c.req.param('shop'))));
app.post('/api/shops/:shop/insta/connect', needUser, needMember, only('insta.link'), async (c) => {
  if (!igReady(c.env)) return c.json({ error: 'not-configured' }, 503);
  return c.json({ url: await startLink(c.env, c.env.DB, new URL(c.req.url).origin, c.req.param('shop'), c.get('user').id) });
});
app.delete('/api/shops/:shop/insta', needUser, needMember, only('insta.link'), async (c) => {
  await unlink(c.env.DB, c.req.param('shop'));
  await audit(c.env.DB, c.req.param('shop'), c.get('user').id, 'insta.unlink');
  return c.json({ ok: true });
});
// 인스타 로그인에서 돌아오는 곳 (브라우저가 직접 여는 GET, 같은 사람의 세션 쿠키가 있어야 한다)
app.get('/api/insta/callback', async (c) => {
  const back = (r) => c.redirect(`/?insta=${r}#marketing`, 302);
  const user = c.get('user');
  if (!user) return back('login');
  if (c.req.query('error')) return back('denied');
  const shopId = await takeState(c.env.DB, c.req.query('state'), user.id);
  if (!shopId) return back('expired');
  const m = await c.env.DB.prepare('SELECT role FROM members WHERE shop_id = ? AND user_id = ?').bind(shopId, user.id).first();
  if (!m || m.role !== 'owner') return back('owner');
  try {
    const l = await finishLink(c.env, new URL(c.req.url).origin, c.req.query('code'), c.env.IG_FETCH || fetch);
    await saveLink(c.env, c.env.DB, shopId, user.id, l);
    await audit(c.env.DB, shopId, user.id, 'insta.link');
    return back('ok');
  } catch (e) {
    console.error('insta link', e.code, e.detail);
    return back('fail');
  }
});
// 게시: 사장, 또는 사장이 '담당이 직접 올림'을 켠 마케팅 담당. 화면에서 두 번 눌러야 여기로 온다.
app.post('/api/shops/:shop/insta/post', needUser, needMember, async (c) => {
  const shopId = c.req.param('shop');
  const member = c.get('member');
  const { data, caption } = await c.req.json().catch(() => ({}));
  if (member.role !== 'owner') {
    const { state } = await loadState(c.env.DB, shopId);
    const mine = (state.team || []).find((t) => t.id === member.member_key);
    if (!(state.settings.mkPost === 'delegate' && (member.delegated || []).includes('marketing') && mine && mine.marketing)) return c.json({ error: 'owner-only' }, 403);
  }
  if (!okImage(data) || !data.startsWith('data:image/jpeg')) return c.json({ error: 'image' }, 400);
  if (typeof caption !== 'string' || caption.length > 2200) return c.json({ error: 'caption' }, 400);
  const link = await tempLink(c.env.DB, new URL(c.req.url).origin, shopId, data);
  try {
    const mediaId = await publish(c.env, c.env.DB, shopId, link.url, caption, c.env.IG_FETCH ? { fetcher: c.env.IG_FETCH, sleep: async () => {} } : {});
    await audit(c.env.DB, shopId, c.get('user').id, 'insta.post');
    return c.json({ ok: true, mediaId });
  } catch (e) {
    console.error('insta post', e.code, e.detail);
    return c.json({ error: igMsg(e) }, e instanceof IgError && ['not-linked', 'token-expired'].includes(e.code) ? 409 : 502);
  } finally {
    await link.drop();
  }
});
// 인스타가 사진을 가져가는 몇 분짜리 공개 주소 (로그인 없이, 추측할 수 없는 토큰)
app.get('/api/p/:file', async (c) => {
  const d = await readTempLink(c.env.DB, c.req.param('file').replace(/\.jpg$/, ''));
  if (!d) return c.text('gone', 404);
  const { type, bytes } = dataBytes(d);
  return new Response(bytes, { headers: { 'Content-Type': type, 'Content-Length': String(bytes.length), 'Cache-Control': 'no-store' } });
});

app.all('/api/*', (c) => c.json({ error: 'not-found' }, 404));

// 나머지는 정적 앱 (Workers Assets)
app.all('*', (c) => (c.env.ASSETS ? c.env.ASSETS.fetch(c.req.raw) : c.text('not found', 404)));

app.onError((e, c) => {
  console.error(e);
  return c.json({ error: 'server' }, 500);
});

export { app };
export default {
  fetch: app.fetch,
  // 증빙 이메일 수신 (Cloudflare Email Routing → 이 Worker)
  async email(message, env, ctx) { await handleEmail(message, env, ctx); },
  // 10분마다: 피크가 끝나 보낼 때가 된 알림을 깨운다
  async scheduled(event, env, ctx) { ctx.waitUntil(Promise.allSettled([(async () => { await batonNotices(env.DB).catch(() => 0); await deliverDue(env, env.DB); })(), instaMaintain(env, env.DB), weatherCron(env).catch(() => 0), (async () => { await baselineLedger(env.DB); await sealLedger(env.DB); await housekeep(env.DB); })()])); },
};
