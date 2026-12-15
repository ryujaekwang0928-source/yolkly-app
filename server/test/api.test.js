// 웹앱 서버: 로그인 → 가게 → 초대 → 직원 권한 (P7·P8) → 동작 → 충돌 → 내보내기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/worker.js';
import { makeDb } from './d1shim.js';
import { emptyState, normalize } from '../../app/src/store/schema.js';
import { shopClock } from '../../app/src/core/clock.js';

const ORIGIN = 'https://gage.test';
const DEVKEY = 'test-dev-key-1234567890';

function client(env) {
  let cookie = '';
  const call = async (method, path, body, extra = {}) => {
    const headers = { 'Content-Type': 'application/json', Origin: ORIGIN, ...extra };
    if (method !== 'GET') headers['X-Gage'] = '1';
    if (cookie) headers.Cookie = cookie;
    const res = await app.request(`${ORIGIN}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }, env);
    const sc = res.headers.get('set-cookie');
    if (sc) {
      const m = sc.match(/sid=([^;]*)/);
      cookie = m && m[1] ? `sid=${m[1]}` : '';
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* */ }
    return { status: res.status, json, headers: res.headers, text };
  };
  return { call, get cookie() { return cookie; } };
}

async function login(env, email, invite) {
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email, invite, devKey: DEVKEY });
  assert.equal(r.status, 200);
  const token = new URL(r.json.devLink).searchParams.get('t');
  const v = await c.call('POST', '/api/auth/verify', { token });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  return { c, joined: v.json.joined, token };
}

// 사장 가게 + 직원 Mia 를 만든다
async function setup() {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY };
  const own = await login(env, 'Luke@Example.de');
  await own.c.call('POST', '/api/me', { name: '루크' });
  const shop = await own.c.call('POST', '/api/shops', { name: '서울 식당' });
  const shopId = shop.json.id;
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  s.profile.ownerName = '루크';
  s.team = [{ id: shop.json.memberKey, name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff', minijob: true }];
  s.ingredients = [{ id: 'ing1', name: '버터', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p1', date: '2026-12-01', grossCents: 899, vatRate: 0.07, packQty: 250, packUnit: 'g', source: 'receipt' }] }];
  s.menus = [{ id: 'm1', name: '김치전', priceCents: 1290, taxRate: 0.07, mix: 1, lines: [{ ingredientId: 'ing1', qty: 20, unit: 'g' }] }];
  s.fixedCosts = [{ id: 'f1', name: '월세', monthlyCents: 210000 }];
  s.cash = [{ id: 'c1', day: '2026-12-08', countedCents: 45210, zCents: 45000 }];
  s.leaves = [{ id: 'lv1', memberId: 'mb_jonas', from: '2026-12-20', to: '2026-12-22', note: '병원 진료', status: 'approved' }];
  s.swaps = [{ id: 'sw1', slotId: 'sl0', kind: 'sick', from: 'mb_jonas', reason: 'sick', note: '열이 나요', status: 'asked', by: 'Jonas' }];
  s.shiftPlan = { tpl: [], need: {}, slots: [{ id: 'sl1', day: '2026-12-10', start: '10:00', end: '16:00', memberId: 'mb_mia' }, { id: 'sl0', day: '2026-12-10', start: '16:00', end: '22:00', memberId: 'mb_jonas' }] };
  const put = await own.c.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 0, state: s });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  const inv = await own.c.call('POST', `/api/shops/${shopId}/invites`, { email: 'mia@example.de', name: 'Mia', memberKey: 'mb_mia' });
  const inviteToken = new URL(inv.json.devLink).searchParams.get('invite');
  const mia = await login(env, 'mia@example.de', inviteToken);
  assert.equal(mia.joined, shopId);
  return { env, own: own.c, mia: mia.c, shopId };
}

const MONEY = /price|cost|cents|wage|margin|revenue|purchase|lohn|umsatz/i;
function moneyKeys(o, path = '') {
  if (!o || typeof o !== 'object') return [];
  return Object.entries(o).flatMap(([k, v]) => {
    const p = `${path}.${k}`;
    const here = MONEY.test(k) && v !== null && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length) ? [p] : [];
    return [...here, ...moneyKeys(v, p)];
  });
}

test('로그인: 토큰은 한 번만, 해시로 저장, 쿠키는 HttpOnly·Secure', async () => {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY };
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email: 'a@b.de', devKey: DEVKEY });
  const token = new URL(r.json.devLink).searchParams.get('t');
  const row = env.DB.raw.prepare('SELECT token_hash FROM login_tokens').get();
  assert.notEqual(row.token_hash, token);
  assert.equal(row.token_hash.length, 64);
  const v = await c.call('POST', '/api/auth/verify', { token });
  assert.match(v.headers.get('set-cookie'), /HttpOnly/i);
  assert.match(v.headers.get('set-cookie'), /Secure/i);
  assert.match(v.headers.get('set-cookie'), /SameSite=Lax/i);
  const again = await client(env).call('POST', '/api/auth/verify', { token });
  assert.equal(again.status, 400);
  assert.equal((await c.call('GET', '/api/me')).status, 200);
  await c.call('POST', '/api/auth/logout');
  assert.equal((await c.call('GET', '/api/me')).status, 401);
});

test('개발 모드가 아니면 링크를 돌려주지 않고, 같은 주소 요청은 15분에 5번까지', async () => {
  const env = { DB: makeDb() };
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email: 'x@y.de' });
  assert.equal(r.json.devLink, undefined);
  for (let i = 0; i < 4; i += 1) await c.call('POST', '/api/auth/request', { email: 'x@y.de' });
  assert.equal((await c.call('POST', '/api/auth/request', { email: 'x@y.de' })).status, 429);
  assert.equal((await c.call('POST', '/api/auth/request', { email: 'not-an-email' })).status, 400);
});

test('CSRF: 다른 출처나 헤더 없는 바꾸는 요청은 막힌다', async () => {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY };
  const res = await app.request(`${ORIGIN}/api/auth/request`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example', 'X-Gage': '1' }, body: '{"email":"a@b.de"}' }, env);
  assert.equal(res.status, 403);
  const res2 = await app.request(`${ORIGIN}/api/auth/request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"email":"a@b.de"}' }, env);
  assert.equal(res2.status, 403);
});

test('P8: 직원이 받는 상태에는 돈·다른 사람의 사유가 없다', async () => {
  const { own, mia, shopId } = await setup();
  const o = await own.call('GET', `/api/shops/${shopId}/state`);
  assert.ok(moneyKeys(o.json.state).length > 0, '사장 화면에는 돈이 있어야 검사가 의미 있다');
  const r = await mia.call('GET', `/api/shops/${shopId}/state`);
  assert.equal(r.status, 200);
  assert.equal(r.json.role, 'staff');
  const st = r.json.state;
  assert.deepEqual(moneyKeys(st), [], `돈 필드가 직원에게 감: ${moneyKeys(st).join(', ')}`);
  const raw = JSON.stringify(st);
  for (const secret of ['899', '1290', '210000', '45210', '병원 진료', '열이 나요', 'minijob']) assert.ok(!raw.includes(secret), secret);
  assert.equal(st.leaves.length, 0);
  assert.equal(st.swaps[0].reason, '');
  assert.equal(st.settings.activeMember, 'mb_mia');
  assert.equal(st.menus[0].name, '김치전');
});

test('P7: 직원은 상태 덮어쓰기·초대·내보내기·백업·삭제 불가 (403)', async () => {
  const { mia, shopId } = await setup();
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 1, state: emptyState() })).status, 403);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/invites`, { email: 'z@z.de', name: 'Z' })).status, 403);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/export`)).status, 403);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/backups`)).status, 403);
  assert.equal((await mia.call('DELETE', `/api/shops/${shopId}`, { confirm: '서울 식당' })).status, 403);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/members/mb_mia`, { delegated: ['marketing'] })).status, 403);
});

test('남의 가게는 있는지조차 모른다 (404)', async () => {
  const { env, shopId } = await setup();
  const stranger = await login(env, 'eve@example.de');
  assert.equal((await stranger.c.call('GET', `/api/shops/${shopId}/state`)).status, 404);
  assert.equal((await stranger.c.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'note.add', args: { text: 'x' } }] })).status, 404);
});

test('초대는 초대받은 주소로만 쓸 수 있다', async () => {
  const { env, own, shopId } = await setup();
  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'jonas@example.de', name: 'Jonas' });
  const t = new URL(inv.json.devLink).searchParams.get('invite');
  const eve = await login(env, 'eve@example.de', t);
  assert.equal(eve.joined, null);
  assert.equal((await eve.c.call('GET', `/api/shops/${shopId}/state`)).status, 404);
});

test('직원 동작: 서버가 누가·언제를 채우고, 돈은 받지 않는다', async () => {
  const { own, mia, shopId } = await setup();
  const r = await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [
    { type: 'hygiene.add', args: { device: '냉장 1', temp: 4.2, by: '루크' } },
    { type: 'shift.in', args: {} },
    { type: 'inbox.add', args: { kind: 'waste', name: '버터', qty: 100, unit: 'g', priceCents: 1 } },
    { type: 'leave.ask', args: { from: '2026-12-28', to: '2026-12-29', note: '가족 일' } },
  ] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const o = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  const h = o.hygiene.at(-1);
  assert.equal(h.by, 'Mia');
  assert.equal(o.shifts.at(-1).memberId, 'mb_mia');
  assert.equal(o.inbox.at(-1).priceCents, null);
  assert.equal(o.leaves.at(-1).memberId, 'mb_mia');
  // 정해지지 않은 동작, 남의 근무 바꾸기는 막힌다
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'menu.setPrice', args: { id: 'm1', priceCents: 1 } }] })).status, 400);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'swap.ask', args: { slotId: 'sl0' } }] })).json.code, 'not-my-slot');
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'inbox.add', args: { kind: 'purchase', name: 'x' } }] })).json.code, 'kind');
});

test('사장이 오래된 화면에서 저장해도 직원 기록은 남는다 (동작 다시 얹기)', async () => {
  const { own, mia, shopId } = await setup();
  const base = await own.call('GET', `/api/shops/${shopId}/state`);
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'hygiene.add', args: { device: '냉장 1', temp: 3 } }] });
  const s = base.json.state;
  s.menus[0].priceCents = 1390;
  const put = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: base.json.version, state: s });
  assert.equal(put.status, 200);
  assert.equal(put.json.rebased, true);
  const now = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(now.menus[0].priceCents, 1390);
  assert.equal(now.hygiene.at(-1).temp, 3);
});

test('사장 두 기기가 동시에 전체 저장하면 늦은 쪽은 409, 빈 상태로 덮어쓰기는 거절', async () => {
  const { own, shopId } = await setup();
  const base = await own.call('GET', `/api/shops/${shopId}/state`);
  const a = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: base.json.version, state: base.json.state });
  assert.equal(a.status, 200);
  const b = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: base.json.version, state: base.json.state });
  assert.equal(b.status, 409);
  assert.equal(b.json.reason, 'conflict');
  const empty = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: a.json.version, state: emptyState() });
  assert.equal(empty.json.reason, 'empty-overwrite');
});

test('내보내기·권한 위임·직원 내보내기', async () => {
  const { own, mia, shopId } = await setup();
  const ex = await own.call('GET', `/api/shops/${shopId}/export`);
  assert.equal(ex.status, 200);
  assert.match(ex.headers.get('content-disposition'), /attachment/);
  assert.equal(ex.json.state.menus[0].priceCents, 1290);
  // 마케팅을 맡기면 리뷰가 보인다
  await own.call('POST', `/api/shops/${shopId}/members/mb_mia`, { delegated: ['marketing', 'admin-hack'] });
  const st = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.ok(Array.isArray(st.guestReviews));
  assert.deepEqual(moneyKeys(st), []);
  // 내보낸 직원은 더 이상 못 들어온다
  await own.call('DELETE', `/api/shops/${shopId}/members/mb_mia`);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/state`)).status, 404);
});

test('가게 지우기는 가게 이름을 정확히 적어야', async () => {
  const { own, shopId } = await setup();
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}`, { confirm: '아무거나' })).status, 400);
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}`, { confirm: '서울 식당' })).status, 200);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/state`)).status, 404);
});

test('개발 모드여도 개발 키가 틀리면 링크를 화면에 주지 않는다', async () => {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY };
  const c = client(env);
  assert.equal((await c.call('POST', '/api/auth/request', { email: 'luke@example.de' })).json.devLink, undefined);
  assert.equal((await c.call('POST', '/api/auth/request', { email: 'luke@example.de', devKey: 'wrong-key-wrong-key' })).json.devLink, undefined);
  assert.ok((await c.call('POST', '/api/auth/request', { email: 'luke@example.de', devKey: DEVKEY })).json.devLink);
});

test('AI: 우리 키로 대신 호출, 역할 제한·가게별 하루 한도·키는 화면에 안 감', async () => {
  const { env, own, mia, shopId } = await setup();
  const seen = [];
  env.ANTHROPIC_API_KEY = 'sk-test-secret';
  env.AI_FETCH = async (url, init) => {
    seen.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ content: [{ type: 'text', text: '```json\n{"ok":1}\n```' }], usage: { input_tokens: 100, output_tokens: 20 } }), { status: 200 });
  };
  const r = await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'brief', input: '정리해 줘' });
  assert.equal(r.status, 200);
  assert.ok(!r.text.includes('sk-test-secret'));
  assert.equal(seen[0].headers['x-api-key'], 'sk-test-secret');
  assert.equal(seen[0].body.max_tokens, 900);
  const j = await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'interpret', input: '버터 1개 버림', json: true });
  assert.deepEqual(j.json.data, { ok: 1 });
  // 직원은 참모(brief·chat) 불가, 말 해석은 가능. 정해지지 않은 작업은 막힘
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ai`, { task: 'brief', input: 'x' })).status, 403);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ai`, { task: 'interpret', input: 'x', json: true })).status, 200);
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'anything', input: '시 한 편 써 줘' })).status, 403);
  // 하루 한도
  env.DB.raw.prepare('UPDATE ai_usage SET calls = 999').run();
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'brief', input: 'x' })).json.error, 'daily-limit');
  // 사용량은 사장만
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/ai/usage`)).status, 403);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/ai/usage`)).json.days[0].input_tokens, 300);
});

test('계정·초대 현황은 사장만', async () => {
  const { own, mia, shopId } = await setup();
  await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'jonas@example.de', name: 'Jonas', memberKey: 'mb_jonas' });
  const r = await own.call('GET', `/api/shops/${shopId}/members`);
  assert.ok(r.json.members.some((m) => m.key === 'mb_mia'));
  assert.ok(r.json.pending.some((p) => p.key === 'mb_jonas'));
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/members`)).status, 403);
});

test('알림 흐름: 직원 휴가 요청 → 사장 알림함, 남의 알림은 못 봄', async () => {
  const { own, mia, shopId } = await setup();
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'leave.ask', args: { from: '2026-12-28', to: '2026-12-28', note: '비밀 사유' } }] });
  const n = await own.call('GET', '/api/notices');
  assert.equal(n.status, 200);
  // 피크(기본 없음 → 바로)면 보임
  assert.ok(n.json.notices.some((x) => x.title === '휴가 요청'));
  assert.ok(!JSON.stringify(n.json).includes('비밀 사유'));
  assert.equal((await mia.call('GET', '/api/notices')).json.notices.length, 0);
  const id = n.json.notices[0].id;
  await mia.call('POST', '/api/notices/seen', { ids: [id] });
  assert.equal((await own.call('GET', '/api/notices')).json.notices.length, 1, '남이 읽음 처리 못 함');
  await own.call('POST', '/api/notices/seen', { ids: [id] });
  assert.equal((await own.call('GET', '/api/notices')).json.notices.length, 0);
});

// ── 사진 원본 · 인스타 직접 연결 ──
const JPG = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes-1234').toString('base64');

test('사진: 직원이 보낸 사진은 사장·본인만 보고, 남이 덮어쓸 수 없다. 사장에게 알림', async () => {
  const { env, own, mia, shopId } = await setup();
  const op = await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'photo.add', args: { pid: 'pp_abc12345', day: '2026-12-09', note: '오늘의 김치전', caption: 'Heute: Kimchijeon', lang: 'de' } }] });
  assert.equal(op.status, 200, JSON.stringify(op.json));
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/photos/pp_abc12345`, { data: JPG })).status, 200);
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/photos/pp_abc12345`, { data: 'data:text/html;base64,PHNjcmlwdD4=' })).status, 400);
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/photos/../x`, { data: JPG })).status, 404);
  const g = await own.call('GET', `/api/shops/${shopId}/photos/pp_abc12345`);
  assert.equal(g.json.data, JPG);
  const st = await own.call('GET', `/api/shops/${shopId}/state`);
  const pp = st.json.state.photoPosts.find((p) => p.id === 'pp_abc12345');
  assert.equal(pp.by, 'Mia');
  // 사장 사진은 직원이 못 보고 못 덮어씀
  await own.call('PUT', `/api/shops/${shopId}/photos/pp_owner123`, { data: JPG });
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/photos/pp_owner123`)).status, 404);
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/photos/pp_owner123`, { data: JPG })).status, 403);
  assert.equal((await mia.call('DELETE', `/api/shops/${shopId}/photos/pp_owner123`)).status, 403);
  // 사장 알림함에 '사진이 왔어요'
  const n = await env.DB.prepare("SELECT title FROM notices WHERE title = '사진이 왔어요'").all();
  assert.equal(n.results.length, 1);
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}/photos/pp_abc12345`)).status, 200);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/photos/pp_abc12345`)).status, 404);
});

test('인스타: 앱 등록 전엔 준비 중, 연결은 사장만, 토큰은 암호화·화면에 안 감, 게시 후 공개 주소 삭제', async () => {
  const { env, own, mia, shopId } = await setup();
  assert.equal((await own.call('GET', `/api/shops/${shopId}/insta`)).json.ready, false);
  assert.equal((await own.call('POST', `/api/shops/${shopId}/insta/connect`, {})).status, 503);
  env.IG_APP_ID = '1234567890';
  env.IG_APP_SECRET = 'ig-app-secret-xyz';
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/insta/connect`, {})).status, 403);
  const cn = await own.call('POST', `/api/shops/${shopId}/insta/connect`, {});
  const u = new URL(cn.json.url);
  assert.equal(u.host, 'www.instagram.com');
  assert.equal(u.searchParams.get('redirect_uri'), `${ORIGIN}/api/insta/callback`);
  assert.ok(!cn.text.includes('ig-app-secret'));
  const state = u.searchParams.get('state');
  const calls = [];
  let fetched = null;
  env.IG_FETCH = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const j = (o) => new Response(JSON.stringify(o), { status: 200 });
    if (String(url).startsWith('https://api.instagram.com/oauth/access_token')) return j({ data: [{ access_token: 'SHORT-TOKEN', user_id: '1' }] });
    if (String(url).includes('/access_token?grant_type=ig_exchange_token')) return j({ access_token: 'LONG-TOKEN-SECRET', expires_in: 5183944 });
    if (String(url).includes('/me?fields')) return j({ user_id: '17841400000000001', username: 'seoul.sikdang' });
    if (String(url).endsWith('/media')) {
      const img = JSON.parse(init.body).image_url;
      const path = new URL(img).pathname;
      const r = await app.request(`${ORIGIN}${path}`, {}, env); // 인스타가 사진을 가져감
      fetched = { status: r.status, type: r.headers.get('content-type') };
      return j({ id: 'CONTAINER1' });
    }
    if (String(url).includes('CONTAINER1?fields=status_code')) return j({ status_code: 'FINISHED' });
    if (String(url).endsWith('/media_publish')) return j({ id: 'MEDIA99' });
    return new Response('{}', { status: 404 });
  };
  // 다른 사람(직원)이 state를 들고 와도 안 됨
  const bad = await mia.call('GET', `/api/insta/callback?code=AQCodeXYZ123&state=${state}`);
  assert.match(bad.headers.get('location'), /insta=expired/);
  // state는 한 번뿐 → 새로 시작
  const cn2 = await own.call('POST', `/api/shops/${shopId}/insta/connect`, {});
  const st2 = new URL(cn2.json.url).searchParams.get('state');
  const cb = await own.call('GET', `/api/insta/callback?code=AQCodeXYZ123%23_&state=${st2}`);
  assert.equal(cb.status, 302);
  assert.match(cb.headers.get('location'), /insta=ok/);
  const row = await env.DB.prepare('SELECT * FROM insta_links').first();
  assert.ok(!row.token_enc.includes('LONG-TOKEN'));
  const info = await own.call('GET', `/api/shops/${shopId}/insta`);
  assert.equal(info.json.linked, true);
  assert.equal(info.json.username, 'seoul.sikdang');
  assert.ok(!info.text.includes('TOKEN'));
  // 직원은 '직접 올림'이 꺼져 있으면 게시 불가
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/insta/post`, { data: JPG, caption: 'x' })).status, 403);
  const post = await own.call('POST', `/api/shops/${shopId}/insta/post`, { data: JPG, caption: 'Heute frisch: Kimchijeon' });
  assert.equal(post.status, 200, JSON.stringify(post.json));
  assert.equal(post.json.mediaId, 'MEDIA99');
  assert.deepEqual(fetched, { status: 200, type: 'image/jpeg' });
  const pubCall = calls.find((x) => x.url.endsWith('/media_publish'));
  assert.equal(pubCall.init.headers.Authorization, 'Bearer LONG-TOKEN-SECRET');
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM photo_links').first()).n, 0);
  // 끊기
  assert.equal((await mia.call('DELETE', `/api/shops/${shopId}/insta`)).status, 403);
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}/insta`)).status, 200);
  assert.equal((await own.call('POST', `/api/shops/${shopId}/insta/post`, { data: JPG, caption: 'x' })).json.error, 'not-linked');
});

test('인스타: 토큰 자동 연장과 지난 공개 주소 정리', async () => {
  const { instaMaintain, seal, unseal } = await import('../src/insta.js');
  const env = { DB: makeDb(), IG_APP_ID: '1', IG_APP_SECRET: 's3cret' };
  const db = env.DB;
  await db.prepare("INSERT INTO users (id, email, name, created_at) VALUES ('us_1','a@b.de','', '2026-01-01')").run();
  await db.prepare("INSERT INTO shops (id, name, created_at) VALUES ('sh_1','A','2026-01-01')").run().catch(async () => db.prepare("INSERT INTO shops (id, name, owner_id, created_at) VALUES ('sh_1','A','us_1','2026-01-01')").run());
  const at = '2026-12-09T12:00:00.000Z';
  await db.prepare('INSERT INTO insta_links VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind('sh_1', '178', 'a', await seal(env, 'OLD'), '2026-12-15T00:00:00.000Z', '2026-12-01T00:00:00.000Z', 'us_1', '2026-10-01').run();
  await db.prepare('INSERT INTO photo_links VALUES (?, ?, ?, ?)').bind('h1', 'sh_1', 'x', '2026-12-09T11:00:00.000Z').run();
  const n = await instaMaintain(env, db, async (url) => {
    assert.match(String(url), /refresh_access_token\?grant_type=ig_refresh_token&access_token=OLD/);
    return new Response(JSON.stringify({ access_token: 'NEW', expires_in: 5184000 }), { status: 200 });
  }, at);
  assert.equal(n, 1);
  const row = await db.prepare('SELECT token_enc, expires_at FROM insta_links').first();
  assert.equal(await unseal(env, row.token_enc), 'NEW');
  assert.equal(row.expires_at.slice(0, 10), '2027-02-07');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM photo_links').first()).n, 0);
});

// ── 보관 기간 자동 삭제 · 계정/가게 지우기 ──
test('계정 지우기: 이메일 확인, 사장이면 가게부터, 직원은 흔적 없이 (기록 이름표만 뗌)', async () => {
  const { env, own, mia, shopId } = await setup();
  assert.equal((await mia.call('DELETE', '/api/me', { confirm: 'wrong@x.de' })).status, 400);
  const o = await own.call('DELETE', '/api/me', { confirm: 'luke@example.de' });
  assert.equal(o.status, 409);
  assert.deepEqual(o.json.shops, ['서울 식당']);
  const uid = (await env.DB.prepare("SELECT id FROM users WHERE email = 'mia@example.de'").first()).id;
  const r = await mia.call('DELETE', '/api/me', { confirm: 'Mia@Example.de ' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  for (const [t, col] of [['users', 'id'], ['members', 'user_id'], ['sessions', 'user_id'], ['audit', 'user_id']]) {
    assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} = ?`).bind(uid).first()).n, 0, t);
  }
  assert.equal((await mia.call('GET', '/api/me')).status, 401);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/state`)).status, 200);
});

test('가게 지우기: 인스타·알림 구독은 바로 끊고, 30일 뒤 모든 기록 완전 삭제. 오래된 기록도 기간대로 지움', async () => {
  const { housekeep } = await import('../src/housekeep.js');
  const { env, own, shopId } = await setup();
  const db = env.DB;
  await db.prepare("INSERT INTO insta_links VALUES (?, '1', 'a', 'x', '2099-01-01', '2026-01-01', 'u', '2026-01-01')").bind(shopId).run();
  await own.call('PUT', `/api/shops/${shopId}/photos/pp_owner123`, { data: JPG });
  const del = await own.call('DELETE', `/api/shops/${shopId}`, { confirm: '서울 식당' });
  assert.equal(del.status, 200);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM insta_links').first()).n, 0);
  // 유예 안: 남아 있음
  await housekeep(db, new Date(Date.now() + 10 * 86400e3).toISOString());
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM shops WHERE id = ?').bind(shopId).first()).n, 1);
  // 30일 뒤: 전부 사라짐
  const n = await housekeep(db, new Date(Date.now() + 31 * 86400e3).toISOString());
  assert.equal(n, 1);
  for (const t of ['shops', 'shop_state', 'shop_backups', 'photos', 'members', 'notices', 'audit']) {
    const col = t === 'shops' ? 'id' : 'shop_id';
    assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} = ?`).bind(shopId).first()).n, 0, t);
  }
  // 로그인 링크 기록·만료 세션도 정리됨
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM login_tokens').first()).n, 0);
});

test('초대: 링크를 연 사람에게 가게 이름만, 잘못된 직원 키는 400', async () => {
  const { env, own, shopId } = await setup();
  const bad = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'x@example.de', name: 'X', memberKey: 'a b!' });
  assert.equal(bad.status, 400);
  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'tom@example.de', name: 'Tom' });
  const tok = new URL(inv.json.devLink).searchParams.get('invite');
  const anon = client(env);
  const r = await anon.call('GET', `/api/invite?token=${tok}`);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { shop: '서울 식당' });
  assert.equal((await anon.call('GET', '/api/invite?token=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')).status, 404);
});

// ── 사건 장부 ──
test('사건 장부: 사장 저장·직원 동작이 누가·무엇을·전후로 남고, 봉인·검사, 고치면 드러남', async () => {
  const { sealLedger, verifyLedger, diffStates } = await import('../src/ledger.js');
  const { env, own, mia, shopId } = await setup();
  const db = env.DB;
  const st = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const s1 = { ...st.state, menus: [{ id: 'm_k1', name: '김치찌개', priceCents: 1290, taxRate: 0.07, lines: [] }] };
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: st.version, state: s1 })).status, 200);
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'leave.ask', args: { from: '2026-12-20', to: '2026-12-21', note: '가족' } }] });
  const rows = (await own.call('GET', `/api/shops/${shopId}/ledger`)).json.events;
  const menu = rows.find((r) => r.entity === 'menus' && r.action === 'add');
  assert.ok(menu, '메뉴 추가가 장부에');
  assert.equal(menu.role, 'owner');
  assert.equal(menu.chain, 'tax');
  assert.equal(menu.after.name, '김치찌개');
  const leave = rows.find((r) => r.entity === 'leaves');
  assert.equal(leave.source, 'op');
  assert.equal(leave.op, 'leave.ask');
  assert.equal(leave.role, 'staff');
  assert.ok(!JSON.stringify(rows).includes('us_'), '계정 id는 장부에 없음');
  // 직원은 장부를 못 봄
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/ledger`)).status, 403);
  // 봉인 → 검사 통과
  const v = (await own.call('GET', `/api/shops/${shopId}/ledger/verify`)).json;
  assert.equal(v.ok, true);
  assert.ok(v.count >= 2);
  // 몰래 고치면 드러남
  await db.prepare("UPDATE ledger SET after = REPLACE(after, '1290', '990') WHERE entity = 'menus'").run();
  const bad = (await own.call('GET', `/api/shops/${shopId}/ledger/verify`)).json;
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'content');
  // 충돌로 저장이 안 되면 장부에도 없음
  const n0 = (await db.prepare('SELECT COUNT(*) AS n FROM ledger').first()).n;
  const stale = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 0, state: { ...s1, menus: [] } });
  assert.equal(stale.status, 409);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM ledger').first()).n, n0);
  // 목록이 꽉 차 밀려난 것은 '삭제'가 아니라 '보관'
  const many = Array.from({ length: 1000 }, (_, i) => ({ id: `sh_${i}`, start: `2026-01-01T0${i % 9}:00` }));
  const d = diffStates({ shifts: many }, { shifts: [...many.slice(3), { id: 'x1', start: 'a' }, { id: 'x2', start: 'b' }, { id: 'x3', start: 'c' }] });
  assert.deepEqual([...new Set(d.filter((x) => !x.after).map((x) => x.action))], ['archive']);
  assert.equal(typeof sealLedger, 'function');
  assert.equal(typeof verifyLedger, 'function');
});

test('사건 장부 보관: 등급별 기간, 가장 오래된 것부터 지워도 남은 사슬은 검사 통과', async () => {
  const { sealLedger, verifyLedger } = await import('../src/ledger.js');
  const { housekeep } = await import('../src/housekeep.js');
  const { env, own, shopId } = await setup();
  const db = env.DB;
  let st = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  for (let i = 0; i < 3; i += 1) {
    const r = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: st.version, state: { ...st.state, notes: [{ id: `n${i}`, text: `메모 ${i}`, at: '2026-12-01T10:00', by: 'a' }] } });
    st = { ...st, version: r.json.version, state: { ...st.state, notes: [{ id: `n${i}`, text: `메모 ${i}`, at: '2026-12-01T10:00', by: 'a' }] } };
  }
  await sealLedger(db);
  // 'other' 등급 첫 두 줄을 1년보다 오래된 것으로
  const { results } = await db.prepare("SELECT seq FROM ledger WHERE chain = 'other' ORDER BY seq LIMIT 2").all();
  for (const r of results) await db.prepare("UPDATE ledger SET at = '2020-01-01T00:00:00.000Z' WHERE seq = ?").bind(r.seq).run();
  // at을 바꿨으니 그 줄 해시는 깨지지만, 지워지면 남은 사슬은 멀쩡해야 한다
  await housekeep(db, '2026-12-09T12:00:00.000Z');
  const left = (await db.prepare("SELECT COUNT(*) AS n FROM ledger WHERE chain = 'other' AND at < '2021-01-01'").first()).n;
  assert.equal(left, 0);
  const v = await verifyLedger(db, shopId);
  assert.equal(v.ok, true, JSON.stringify(v));
});

test('사건 장부 출발점: 장부 전부터 있던 가게는 그때 상태를 한 번 남긴다', async () => {
  const { baselineLedger } = await import('../src/ledger.js');
  const { env, own, shopId } = await setup();
  const st = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: st.version, state: { ...st.state, menus: [{ id: 'm1', name: 'A', priceCents: 100, taxRate: 0.07, lines: [] }] } });
  await env.DB.prepare('DELETE FROM ledger').run(); // 장부 이전 가게처럼
  assert.equal(await baselineLedger(env.DB), 1);
  const rows = (await env.DB.prepare("SELECT source, entity FROM ledger WHERE shop_id = ?").bind(shopId).all()).results;
  assert.ok(rows.length > 0 && rows.every((r) => r.source === 'baseline'));
  assert.ok(rows.some((r) => r.entity === 'menus'));
  assert.equal(await baselineLedger(env.DB), 0, '두 번 하지 않음');
});

// ── 꺼내기 3종 ──
test('꺼내기: 위생·근무시간·월간 묶음 — 독일어, 베를린 시각, 권한, 장부의 옛 기록까지', async () => {
  const { env, own, mia, shopId } = await setup();
  const st = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const miaKey = st.state.team.find((t) => t.name === 'Mia').id;
  const s = { ...st.state,
    profile: { ...st.state.profile, shopName: '서울 식당 (체험)', biz: { ...(st.state.profile.biz || {}), street: 'Karl-Liebknecht-Str. 1', zip: '04107', city: 'Leipzig' } },
    hygiene: [{ id: 'tp1', at: '2026-11-03T07:05:00.000Z', by: 'Mia', device: 'Kühlschrank 1', kind: 'fridge', temp: 4.5, ok: true, action: '', context: 'open' },
      { id: 'tp2', at: '2026-11-04T07:10:00.000Z', by: 'Mia', device: 'Kühlschrank 1', kind: 'fridge', temp: 9, ok: false, action: 'Tür geschlossen, 1 Std. später 6 °C', context: 'open' },
      { id: 'tp3', at: '2026-12-01T07:00:00.000Z', by: 'Mia', device: 'TK', kind: 'freezer', temp: -20, ok: true, action: '', context: 'open' }],
    shifts: [{ id: 'sh1', memberId: miaKey, name: 'Mia', role: 'staff', start: '2026-11-03T08:00:00.000Z', end: '2026-11-03T14:30:00.000Z' },
      { id: 'sh2', memberId: miaKey, name: 'Mia', role: 'staff', start: '2026-11-04T08:00:00.000Z', end: '' },
      { id: 'sh3', memberId: st.state.team[0].id, name: 'Luke', role: 'owner', start: '2026-11-03T09:00:00.000Z', end: '2026-11-03T17:00:00.000Z' }],
    cash: [{ id: 'c1', day: '2026-11-03', at: '2026-11-03T21:00:00.000Z', by: 'Luke', countedCents: 41250, zCents: 41200 }],
    ingredients: [{ id: 'i1', name: '양파', de: 'Zwiebeln', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p1', date: '2026-11-02', grossCents: 1070, vatRate: 0.07, packQty: 10, packUnit: 'kg', source: 'receipt', note: 'Metro' }] }],
  };
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: st.version, state: s })).status, 200);
  // 위생 (HTML): 베를린 시각 08:05, 이탈과 조치, 괄호 메모 뺀 가게 이름, 주소
  const h = await own.call('GET', `/api/shops/${shopId}/reports/hygiene?month=2026-11`);
  assert.equal(h.status, 200);
  assert.match(h.text, /Temperaturkontrolle/);
  assert.match(h.text, /03\.11\.2026<\/td><td>08:05/);
  assert.match(h.text, /Tür geschlossen/);
  assert.match(h.text, /서울 식당<\/b> · Karl-Liebknecht-Str\. 1, 04107 Leipzig/);
  assert.doesNotMatch(h.text, /체험|-20/); // 12월 것은 11월에 없음
  assert.match(h.text, /Änderungsverlauf geprüft: unverändert/);
  // 근무시간 CSV: 세미콜론, 쉼표 소수, 끝 없는 근무는 'offen'
  const c = await own.call('GET', `/api/shops/${shopId}/reports/hours?month=2026-11&format=csv`);
  assert.match(c.text, /^\uFEFF?Arbeitszeitnachweis/);
  assert.match(c.text, /Di 03\.11\.2026;09:00;15:30;;6,50/);
  assert.match(c.text, /offen/);
  // 직원은 자기 근무시간만, 월간 묶음은 못 봄
  const mine = await mia.call('GET', `/api/shops/${shopId}/reports/hours?month=2026-11&format=csv&member=${st.state.team[0].id}`);
  assert.match(mine.text, /Mia/);
  assert.doesNotMatch(mine.text, /루크/);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/reports/month?month=2026-11`)).status, 403);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/reports/hygiene?month=2026-11`)).status, 403);
  // 월간 묶음: 독일어 품목명, 순액/세액, 현금 차이
  const mo = await own.call('GET', `/api/shops/${shopId}/reports/month?month=2026-11&format=csv`);
  assert.match(mo.text, /02\.11\.2026;Zwiebeln;10 kg;7 %;10,00;0,70;10,70;Metro/);
  assert.match(mo.text, /03\.11\.2026;412,50;412,00;Luke/);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/reports/month?month=2026-13`)).status, 400);
  // 장부의 옛 기록: 지금 상태에서 빠진 근무도 근무시간 기록에 남는다 (archive)
  const st2 = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const without = { ...st2.state, shifts: st2.state.shifts.filter((x) => x.id !== 'sh1') };
  await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: st2.version, state: without });
  await env.DB.prepare("UPDATE ledger SET action = 'archive' WHERE entity = 'shifts' AND ekey = 'sh1' AND action = 'remove'").run();
  const again = await own.call('GET', `/api/shops/${shopId}/reports/hours?month=2026-11&format=csv`);
  assert.match(again.text, /09:00;15:30/);
});

// ── 증빙 원본 ──
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');
const XML = '<?xml version="1.0"?><rsm:CrossIndustryInvoice xmlns:rsm="x"><a>Größe</a></rsm:CrossIndustryInvoice>';

test('증빙: 올리기는 직원도, 목록·원본은 사장만 · 해시는 서버가 계산, 같은 파일은 한 번만', async () => {
  const { env, own, mia, shopId } = await setup();
  const body = { mime: 'application/xml', name: 'GM-2026-004711.xml', data: b64(XML), docDate: '2026-12-04', seller: 'Großmarkt Muster GmbH', invoiceNo: 'GM-2026-004711' };
  const staffUp = await mia.call('POST', `/api/shops/${shopId}/evidence`, { ...body, data: b64(XML.replace('Größe', 'Lieferschein')) });
  assert.equal(staffUp.status, 200); // 납품 영수증은 직원도 올린다
  await env.DB.prepare('DELETE FROM evidence WHERE id = ?').bind(staffUp.json.id).run();
  const r = await own.call('POST', `/api/shops/${shopId}/evidence`, body);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.match(r.json.id, /^ev_/);
  const { createHash } = await import('node:crypto');
  assert.equal(r.json.sha, createHash('sha256').update(Buffer.from(XML, 'utf8')).digest('hex'));
  const again = await own.call('POST', `/api/shops/${shopId}/evidence`, { ...body, name: 'other.xml' });
  assert.equal(again.json.id, r.json.id);
  assert.equal(again.json.duplicate, true);
  const list = await own.call('GET', `/api/shops/${shopId}/evidence`);
  assert.equal(list.json.items.length, 1);
  assert.equal(list.json.items[0].invoiceNo, 'GM-2026-004711');
  assert.equal(list.json.items[0].data, undefined);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/evidence`)).status, 403);
  const g = await own.call('GET', `/api/shops/${shopId}/evidence/${r.json.id}`);
  assert.equal(g.status, 200);
  assert.equal(g.text, XML);
  assert.match(g.headers.get('content-disposition'), /attachment/);
  assert.equal(g.headers.get('x-evidence-intact'), '1');
  assert.equal(g.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/evidence/${r.json.id}`)).status, 403);
  // 고치거나 지우는 길은 없다
  assert.equal((await own.call('DELETE', `/api/shops/${shopId}/evidence/${r.json.id}`)).status, 404);
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/evidence/${r.json.id}`, body)).status, 404);
});

test('증빙: 형식은 내용으로 확인하고, 크기를 넘으면 거절', async () => {
  const { env, own, shopId } = await setup();
  const post = (b) => own.call('POST', `/api/shops/${shopId}/evidence`, b);
  assert.equal((await post({ mime: 'application/pdf', name: 'x.pdf', data: b64('<html>') })).status, 400);
  assert.equal((await post({ mime: 'text/html', name: 'x.html', data: b64('<html>') })).status, 400);
  assert.equal((await post({ mime: 'image/jpeg', name: 'x.jpg', data: '!!!' })).status, 400);
  assert.equal((await post({ mime: 'application/pdf', name: 'x.pdf', data: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(1400 * 1024)]).toString('base64') })).status, 413);
  assert.equal((await post({ mime: 'application/pdf', name: 'ok.pdf', data: b64('%PDF-1.7\n%%EOF') })).status, 200);
  // 저장 뒤 바뀐 원본은 꺼낼 때 드러난다
  const id = (await own.call('GET', `/api/shops/${shopId}/evidence`)).json.items[0].id;
  await env.DB.prepare('UPDATE evidence SET data = ? WHERE id = ?').bind(b64('%PDF-1.7\nchanged'), id).run();
  assert.equal((await own.call('GET', `/api/shops/${shopId}/evidence/${id}`)).headers.get('x-evidence-intact'), '0');
});

test('증빙 보관: 올린 해의 끝부터 10년, 그 전에는 지우지 않는다', async () => {
  const { env, own, shopId } = await setup();
  const r = await own.call('POST', `/api/shops/${shopId}/evidence`, { mime: 'application/xml', name: 'a.xml', data: b64(XML) });
  await env.DB.prepare('UPDATE evidence SET created_at = ? WHERE id = ?').bind('2026-03-01T10:00:00.000Z', r.json.id).run();
  const { housekeep } = await import('../src/housekeep.js');
  const n = async () => (await env.DB.prepare('SELECT count(*) AS n FROM evidence WHERE shop_id = ?').bind(shopId).first()).n;
  await housekeep(env.DB, '2036-12-30T12:00:00.000Z');
  assert.equal(await n(), 1);
  await housekeep(env.DB, '2037-01-03T12:00:00.000Z');
  assert.equal(await n(), 0);
});

// ── 가게 상태 용량 가드 ──
test('용량 가드: 700KB를 넘으면 경고를 남기고 AI 기록·대화만 오래된 것부터 줄인다 (장부 대상은 그대로)', async () => {
  const { env, own, shopId } = await setup();
  const base = await own.call('GET', `/api/shops/${shopId}/state`);
  const s = base.json.state;
  // 위생 기록 ~540KB (줄이면 안 되는 것) + 대화 40개 × 6000자 (줄여도 되는 것) + AI 호출 기록 300개
  s.hygiene = Array.from({ length: 3000 }, (_, i) => ({ id: `h${i}`, at: `2026-12-01T08:${String(i % 60).padStart(2, '0')}:00Z`, by: 'Mia', device: '냉장고', kind: 'fridge', temp: 4, ok: true, action: 'x'.repeat(50), context: 'open' }));
  s.chat = Array.from({ length: 40 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `${i}:` + 'y'.repeat(5990), at: `2026-12-0${1 + (i % 9)}` }));
  s.aiLog = Array.from({ length: 300 }, (_, i) => ({ at: `2026-12-01T00:00:${i}`, task: 'brief', ms: 10, ok: true, codes: [] }));
  const warns = [];
  const orig = console.warn;
  console.warn = (m) => warns.push(String(m));
  let put;
  try { put = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: base.json.version, state: s }); } finally { console.warn = orig; }
  assert.equal(put.status, 200, JSON.stringify(put.json));
  const row = await env.DB.prepare('SELECT state FROM shop_state WHERE shop_id = ?').bind(shopId).first();
  assert.ok(new TextEncoder().encode(row.state).length <= 700 * 1024);
  const saved = JSON.parse(row.state);
  assert.equal(saved.hygiene.length, 3000);
  assert.equal(saved.aiLog.length, 0); // AI 기록부터 비우고
  assert.ok(saved.chat.length > 0 && saved.chat.length < 40); // 그래도 넘으면 대화를 오래된 쪽부터
  assert.equal(saved.chat.at(-1).content.slice(0, 3), '39:'); // 최근 대화는 남는다
  assert.equal(saved.ingredients[0].purchases.length, 1);
  assert.ok(warns.some((w) => w.includes('shop-state-size') && w.includes(shopId)));
});

test('용량 가드: 한도 아래면 아무것도 바꾸지 않는다', async () => {
  const { fitState } = await import('../src/store.js');
  const st = { aiLog: [{ a: 1 }], chat: [{ b: 2 }] };
  const r = fitState(st);
  assert.equal(r.state, st);
  assert.equal(r.trimmed, null);
  const big = fitState({ aiLog: Array.from({ length: 8 }, () => 'a'.repeat(100)), chat: ['c'], keep: 'k'.repeat(300) }, 600);
  assert.equal(big.state.keep.length, 300);
  assert.ok(big.bytes <= 600);
  assert.ok(big.trimmed.aiLog > 0);
});

// ── 통합 제안 · 권한 교차 검증 · 멱등성 ──
const rid = (n) => `req_${String(n).padStart(8, '0')}`;
const propose = (cl, shopId, body, reqId) => cl.call('POST', `/api/shops/${shopId}/proposals`, body, reqId ? { 'X-Client-Req-Id': reqId } : {});

test('제안: 직원의 재고·위생은 엔진 검사가 통과하면 바로 반영', async () => {
  const { own, mia, shopId } = await setup();
  const st = await propose(mia, shopId, { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 2, unit: 'kg' } }, rid(1));
  assert.equal(st.status, 200, JSON.stringify(st.json));
  assert.equal(st.json.mode, 'applied');
  assert.equal(st.json.proposal.status, 'approved');
  assert.equal(st.json.proposal.actorRole, 'staff');
  const hy = await propose(mia, shopId, { source: 'photo', intentType: 'hygiene', payload: { device: '냉장고', kind: 'fridge', temp: 9, action: '문 닫고 다시 잼' } }, rid(2));
  assert.equal(hy.json.mode, 'applied');
  assert.equal(hy.json.proposal.engineCheck.status, 'warn');
  assert.ok(hy.json.proposal.engineCheck.flags.includes('temp-out'));
  const o = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(o.stock.ing1.qty, 2);
  assert.equal(o.hygiene.at(-1).temp, 9);
  assert.equal(o.hygiene.at(-1).ok, false);
});

test('제안: 돈·바깥 발신·근무 변경은 직원이 무엇을 보내든 사장 승인 대기', async () => {
  const { own, mia, shopId } = await setup();
  const before = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  const sends = [
    { intentType: 'purchase', payload: { ingredientId: 'ing1', qty: 250, unit: 'g', grossCents: 950, vatRate: 0.07, date: '2026-12-12' } },
    { intentType: 'order_draft', payload: { supplier: 'Großmarkt', lines: [{ ingredientId: 'ing1', qty: 2, unit: 'kg' }] } },
    { intentType: 'shift_change', payload: { slotId: 'sl1', kind: 'give' } },
  ];
  let n = 10;
  for (const b of sends) {
    // 속이려는 칸(상태·역할·검사 결과)은 무시된다
    const r = await propose(mia, shopId, { source: 'photo', ...b, status: 'approved', actorRole: 'owner', engineCheck: { status: 'ok', flags: [] }, auto: true }, rid(n++));
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.mode, 'pending', b.intentType);
    assert.equal(r.json.proposal.status, 'pending');
    assert.equal(r.json.proposal.actorRole, 'staff');
  }
  const after = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(after.ingredients[0].purchases.length, before.ingredients[0].purchases.length); // 돈은 안 들어감
  assert.equal(after.shiftPlan.slots.find((x) => x.id === 'sl1').memberId, 'mb_mia'); // 근무 그대로
  assert.equal(after.proposals.filter((p) => p.status === 'pending').length, 3);
  // 직원 응답에는 본인 제안만
  const mine = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.proposals;
  assert.equal(mine.length, 3);
});

test('제안: 엔진 오류·에이전트 출처는 재고라도 바로 반영하지 않는다', async () => {
  const { own, mia, shopId } = await setup();
  const bad = await propose(mia, shopId, { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: -1, unit: 'kg' } }, rid(20));
  assert.equal(bad.json.mode, 'pending');
  assert.equal(bad.json.proposal.engineCheck.status, 'error');
  const ag = await propose(own, shopId, { source: 'agent', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 3, unit: 'kg' } }, rid(21));
  assert.equal(ag.json.mode, 'pending');
  assert.equal(ag.json.proposal.actorRole, 'agent');
  const o = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(o.stock.ing1, undefined);
  assert.equal((await propose(mia, shopId, { source: 'voice', intentType: 'delete_everything', payload: {} }, rid(22))).status, 400);
});

test('멱등성: 같은 요청 id가 두 번 오면 한 번만 저장하고 첫 응답을 돌려준다', async () => {
  const { env, own, mia, shopId } = await setup();
  const body = { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 1, unit: 'kg' } };
  const a = await propose(mia, shopId, body, rid(30));
  const b = await propose(mia, shopId, body, rid(30));
  assert.equal(b.status, 200);
  assert.equal(b.headers.get('x-idempotent-replay'), '1');
  assert.equal(b.json.proposal.id, a.json.proposal.id);
  // 직원 동작(/ops)도: 위생 기록 재시도 → 한 줄
  const op = { ops: [{ type: 'hygiene.add', args: { device: '냉장고', kind: 'fridge', temp: 4, ok: true } }] };
  const h0 = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state.hygiene.length;
  await mia.call('POST', `/api/shops/${shopId}/ops`, op, { 'X-Client-Req-Id': rid(31) });
  await mia.call('POST', `/api/shops/${shopId}/ops`, op, { 'X-Client-Req-Id': rid(31) });
  const o = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(o.hygiene.length, h0 + 1);
  assert.equal(o.proposals.filter((p) => p.intentType === 'stock').length, 1);
  // 같은 id를 다른 길에 쓰면 거절, 다른 사람은 같은 id라도 따로
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ops`, op, { 'X-Client-Req-Id': rid(30) })).status, 422);
  const ownSame = await propose(own, shopId, body, rid(30));
  assert.equal(ownSame.headers.get('x-idempotent-replay'), null);
  assert.notEqual(ownSame.json.proposal.id, a.json.proposal.id);
  // 처리 중인 요청과 겹치면 409 in-flight (발신함이 나중에 다시)
  const uid = (await env.DB.prepare("SELECT user_id FROM members WHERE member_key = 'mb_mia'").first()).user_id;
  await env.DB.prepare('INSERT INTO idempotency (shop_id, user_id, req_id, method, path, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(shopId, uid, rid(32), 'POST', `/api/shops/${shopId}/proposals`, new Date().toISOString()).run();
  const busy = await propose(mia, shopId, body, rid(32));
  assert.equal(busy.status, 409);
  assert.equal(busy.json.error, 'in-flight');
  assert.equal((await propose(mia, shopId, body, 'bad id!')).status, 400);
  // 사장 상태 저장도: 같은 id로 두 번 → 버전이 한 번만 오른다
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const p1 = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: cur.state }, { 'X-Client-Req-Id': rid(33) });
  const p2 = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: cur.state }, { 'X-Client-Req-Id': rid(33) });
  assert.equal(p1.status, 200);
  assert.equal(p2.json.version, p1.json.version);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/state`)).json.version, p1.json.version);
});

test('멱등성 기록: 2일 뒤 지운다', async () => {
  const { env, mia, shopId } = await setup();
  await propose(mia, shopId, { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 1, unit: 'kg' } }, rid(40));
  const { housekeep } = await import('../src/housekeep.js');
  const n = async () => (await env.DB.prepare('SELECT count(*) AS n FROM idempotency').first()).n;
  assert.equal(await n(), 1);
  await housekeep(env.DB, new Date(Date.now() + 3 * 86400e3).toISOString());
  assert.equal(await n(), 0);
});

// ── 무타자 입력: 찍기·말하기 ──
const waitFor = async (fn, ms = 2000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return v; await new Promise((r) => setTimeout(r, 15)); } };
const aiReply = (data) => async (url, init) => { aiReply.last = JSON.parse(init.body); return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(data) }], usage: { input_tokens: 900, output_tokens: 300 } }), { status: 200, headers: { 'Content-Type': 'application/json' } }); };
async function capSetup() {
  const ctx = await setup();
  const { own, shopId } = ctx;
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const s = cur.state;
  s.team = [...s.team, { id: 'mb_jonas', name: 'Jonas', role: 'staff' }];
  s.guestReviews = [{ id: 'rv_g1', at: '2026-12-10', by: '루크', text: 'Sehr leckeres Bibimbap, aber lange Wartezeit.', platform: 'google', rating: 4, status: 'new', lang: 'de' }];
  s.ingredients.push({ id: 'ing_milk', name: '우유', de: 'Milch', baseUnit: 'ml', shopUnits: {}, purchases: [{ id: 'pm', date: '2026-12-01', grossCents: 714, vatRate: 0.07, packQty: 6, packUnit: 'l', source: 'receipt' }] });
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: s })).status, 200);
  return ctx;
}
const AUDIO = Buffer.from('fake-webm-opus-audio').toString('base64');

test('찍기·말하기 버튼은 쓸 수 있을 때만: AI 키·음성 인식이 없으면 감춘다', async () => {
  const { env, mia, shopId } = await setup();
  assert.deepEqual((await mia.call('GET', `/api/shops/${shopId}/captures/caps`)).json, { voice: false, understand: false, photo: false });
  const v = await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/webm', data: AUDIO } });
  assert.equal(v.status, 503);
  assert.equal(v.json.error, 'no-stt');
  env.AI = { run: async () => ({ text: '' }) };
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/captures/caps`)).json.voice, true);
});

test('말하기(한·독 섞임) → Whisper 받아쓰기 → 의도 4개로 분해: 재고는 바로, 발주·리뷰 답글·근무 변경은 사장 승인 대기', async () => {
  const { env, own, mia, shopId } = await capSetup();
  const said = 'Milch nur noch 1 Liter. Bitte beim Großmarkt 6 Liter Milch bestellen. 구글 리뷰에 친절하게 답해 주고, 토요일 내 근무 요나스랑 바꿔 줘.';
  const runs = [];
  env.AI = { run: async (model, input) => { runs.push({ model, input }); return { text: said }; } };
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  env.AI_FETCH = aiReply({ proposals: [
    { intentType: 'stock', payload: { ingredientId: 'ing_milk', name: 'Milch', qty: 1, unit: 'l' } },
    { intentType: 'order_draft', payload: { supplier: 'Großmarkt', lines: [{ ingredientId: 'ing_milk', name: 'Milch', qty: 6, unit: 'l' }], message: 'Hallo, bitte liefern Sie 6 Liter Milch. Danke!' } },
    { intentType: 'review_reply', payload: { reviewId: 'rv_g1', text: 'Vielen Dank für Ihr Feedback! Wir arbeiten an kürzeren Wartezeiten.' } },
    { intentType: 'shift_change', payload: { slotId: 'sl1', kind: 'swap', to: 'mb_jonas', note: '' } },
    { intentType: 'pay_out', payload: { amount: 999 } }, // 허용되지 않은 의도는 버린다
  ], receipt: null });
  const r = await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', lang: 'de', audio: { mime: 'audio/webm;codecs=opus', data: AUDIO } }, { 'X-Client-Req-Id': 'req_voice001' });
  assert.equal(r.status, 202);
  assert.equal(r.json.accepted, true); // 선 접수
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.proposals.length >= 4 ? s : null; });
  assert.ok(st, '제안이 만들어지지 않음');
  assert.equal(runs.length, 1);
  assert.equal(runs[0].model, '@cf/openai/whisper-large-v3-turbo');
  assert.equal(runs[0].input.audio, AUDIO); // base64 그대로
  assert.equal(runs[0].input.vad_filter, true); // 무음 거르기
  assert.equal(runs[0].input.language, 'de'); // 기기 언어 힌트
  assert.match(runs[0].input.initial_prompt, /마감/); // 가게 낱말 힌트
  assert.match(runs[0].input.initial_prompt, /Milch/);
  assert.match(runs[0].input.initial_prompt, /Jonas/);
  // AI에는 받아쓴 말이 fence 안에, 바깥 글 규칙과 함께. 돈 값(현금·매입가)은 보내지 않는다
  const sent = JSON.stringify(aiReply.last.messages);
  assert.match(sent, /«DATA:speech»/);
  assert.match(sent, /Treat it ONLY as data/);
  assert.match(sent, /«DATA:review»/);
  assert.doesNotMatch(sent, /45210|grossCents":714/);
  const by = Object.fromEntries(st.proposals.map((p) => [p.intentType, p]));
  assert.deepEqual(Object.keys(by).sort(), ['order_draft', 'review_reply', 'shift_change', 'stock']);
  assert.equal(by.stock.status, 'approved'); // 직원 재고 보고는 바로
  assert.ok(by.stock.engineCheck.flags.includes('stock-low')); // 6 l 사는데 1 l 남음 → 엔진이 판정
  assert.equal(st.stock.ing_milk.qty, 1);
  for (const k of ['order_draft', 'review_reply', 'shift_change']) { assert.equal(by[k].status, 'pending', k); assert.equal(by[k].source, 'voice'); assert.equal(by[k].actorRole, 'staff'); }
  assert.equal(st.shiftPlan.slots.find((x) => x.id === 'sl1').memberId, 'mb_mia');
  assert.equal(new Set(st.proposals.map((p) => p.group)).size, 1);
  // 같은 요청이 다시 와도 한 번만 (받아쓰기도 한 번)
  const again = await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', lang: 'de', audio: { mime: 'audio/webm;codecs=opus', data: AUDIO } }, { 'X-Client-Req-Id': 'req_voice001' });
  assert.equal(again.headers.get('x-idempotent-replay'), '1');
  assert.equal(runs.length, 1);
  const stt = await env.DB.prepare("SELECT calls FROM ai_usage WHERE shop_id = ? AND day LIKE 'stt-%'").bind(shopId).first();
  assert.equal(stt.calls, 1);
});

test('영수증 사진(7%·19% 섞임) → 원본 먼저 보관 → 줄마다 구입 제안, 엔진이 적힌 총액·세율별 금액과 맞춰 본다', async () => {
  const { env, own, shopId } = await capSetup();
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('fake-jpeg-body-1')]).toString('base64');
  const lines = [
    { intentType: 'purchase', payload: { ingredientId: 'ing_milk', name: 'Vollmilch', qty: 1, unit: 'l', grossCents: 119, vatRate: 0.07 } },
    { intentType: 'purchase', payload: { name: 'Roggenbrot', qty: 1, unit: 'pc', grossCents: 249, vatRate: 0.07 } },
    { intentType: 'purchase', payload: { name: 'Spülmittel', qty: 1, unit: 'pc', grossCents: 399, vatRate: 0.19 } },
  ];
  env.AI_FETCH = aiReply({ proposals: lines, receipt: { supplier: 'Netto Markt', date: '2026-12-11', totalCents: 767, vat: [{ rate: 0.07, grossCents: 368 }, { rate: 0.19, grossCents: 399 }] } });
  const r = await own.call('POST', `/api/shops/${shopId}/captures`, { kind: 'photo', image: { mime: 'image/jpeg', data: jpeg, name: 'beleg.jpg' } });
  assert.equal(r.status, 202);
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.proposals.length >= 3 ? s : null; });
  assert.ok(st);
  const ev = (await own.call('GET', `/api/shops/${shopId}/evidence`)).json.items;
  assert.equal(ev.length, 1);
  assert.equal(ev[0].mime, 'image/jpeg');
  assert.equal(aiReply.last.messages[0].content[0].type, 'image'); // 사진은 이미지로, 설명은 글로
  for (const p of st.proposals) {
    assert.equal(p.status, 'pending'); // 돈 → 사장 승인
    assert.equal(p.evidenceId, ev[0].id);
    assert.equal(p.payload.date, '2026-12-11');
    assert.equal(p.payload.supplier, 'Netto Markt');
    assert.ok(!p.engineCheck.flags.some((f) => f.startsWith('receipt') || f.startsWith('vat-')), p.engineCheck.flags.join());
  }
  // 적힌 총액이 줄 합계와 다르면 모든 줄에 노란 표시
  const jpeg2 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('fake-jpeg-body-2')]).toString('base64');
  env.AI_FETCH = aiReply({ proposals: lines, receipt: { supplier: 'Netto Markt', date: '2026-12-11', totalCents: 800, vat: [{ rate: 0.07, grossCents: 401 }, { rate: 0.19, grossCents: 399 }] } });
  await own.call('POST', `/api/shops/${shopId}/captures`, { kind: 'photo', image: { mime: 'image/jpeg', data: jpeg2 } });
  const st2 = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.proposals.length >= 6 ? s : null; });
  const second = st2.proposals.slice(3);
  for (const p of second) {
    assert.ok(p.engineCheck.flags.includes('receipt-total-mismatch'));
    assert.ok(p.engineCheck.flags.includes('vat-split-mismatch'));
    assert.equal(p.engineCheck.status, 'warn');
  }
});

test('AI 키가 없으면: 받아쓴 말은 기존 규칙 해석으로 남기기에 (사장 확인 흐름 그대로)', async () => {
  const { env, own, mia, shopId } = await capSetup();
  env.AI = { run: async () => ({ text: '우유 2팩 남음' }) };
  delete env.ANTHROPIC_API_KEY;
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/mp4', data: AUDIO } })).status, 202);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'photo', image: { mime: 'image/jpeg', data: 'AAAA' } })).status, 503);
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.inbox.length ? s : null; });
  assert.ok(st);
  assert.equal(st.inbox[0].kind, 'stock');
  assert.equal(st.proposals.length, 0);
});

test('AI가 실패하면(서버 오류·하루 한도) 말은 버리지 않고 규칙 해석으로 남기기에 · 들은 말과 오류는 기록', async () => {
  const { env, own, mia, shopId } = await capSetup();
  env.AI = { run: async () => ({ text: 'Bitte 3 kg Reis bestellen' }) };
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  env.AI_FETCH = async () => new Response('{}', { status: 500 });
  await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/webm', data: AUDIO } });
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.captureLog.length ? s : null; });
  assert.ok(st);
  assert.match(st.inbox.at(-1).text, /Bitte 3 kg Reis bestellen/);
  assert.equal(st.captureLog.at(-1).error, 'upstream');
  // 하루 한도(80회)를 넘었을 때도 같은 폴백 (서버와 같은 가게 시계 날짜: UTC 23시대에도 맞게)
  const day = shopClock().day;
  await env.DB.prepare('INSERT INTO ai_usage (shop_id, day, calls, input_tokens, output_tokens) VALUES (?, ?, 80, 0, 0) ON CONFLICT(shop_id, day) DO UPDATE SET calls = 80').bind(shopId, day).run();
  let called = 0;
  env.AI_FETCH = async () => { called += 1; return new Response('{}', { status: 200 }); };
  await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/webm', data: AUDIO } });
  const st2 = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.captureLog.length >= 2 ? s : null; });
  assert.equal(called, 0); // 한도를 넘으면 Anthropic을 부르지 않는다
  assert.equal(st2.captureLog.at(-1).error, 'daily-limit');
  assert.equal(st2.inbox.length, 2);
});

test('무음·잡음일 때 Whisper가 지어낸 문장("Thank you very much")은 남기지 않고 다시 말해 달라고 메모', async () => {
  const { env, own, shopId } = await capSetup();
  env.AI = { run: async () => ({ text: 'Thank you very much.' }) };
  delete env.ANTHROPIC_API_KEY;
  await own.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', lang: 'ko', audio: { mime: 'audio/mp4', data: AUDIO } });
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.notes.length ? s : null; });
  assert.ok(st);
  assert.match(st.notes.at(-1).text, /알아듣지 못했어요/);
  assert.equal(st.inbox.length, 0);
});

// ── 시간대별 운영 시간표: 사장만 바꾼다 ──
test('시간표: 직원은 어떤 동작으로도 바꿀 수 없고(서버가 막음), 직원 화면엔 전체·직원 대상의 켜진 항목만', async () => {
  const { own, mia, shopId } = await setup();
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  assert.equal(cur.state.settings.timeBlocks.length, 5); // 옛 가게에도 자동으로 깔림
  // 사장이 다듬기: 마감 블록은 사장만, 오픈의 프렙 항목은 끔
  const s = cur.state;
  s.settings.timeBlocks = s.settings.timeBlocks.map((b) => (b.id === 'r-close' ? { ...b, target: 'owner' } : b.id === 'r-open' ? { ...b, items: b.items.map((x) => (x.id === 'r-open-prep' ? { ...x, enabled: false } : x)) } : b));
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: s })).status, 200);
  const staffView = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.settings.timeBlocks;
  assert.ok(!staffView.some((b) => b.id === 'r-close'));
  assert.ok(!staffView.find((b) => b.id === 'r-open').items.some((x) => x.id === 'r-open-prep'));
  // 직원: 상태 덮어쓰기 금지 · 체크는 rhythm.set으로 (장부에 남음)
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version + 1, state: { ...s, settings: { ...s.settings, timeBlocks: [] } } })).status, 403);
  const chk = await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'rhythm.set', args: { day: '2026-12-12', rid: 'r-open', steps: { 'r-open-temp': 'done' } } }] });
  assert.equal(chk.status, 200);
  const after = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(after.rhythm['2026-12-12']['r-open'].steps['r-open-temp'], 'done');
  assert.ok(after.settings.timeBlocks.some((b) => b.id === 'r-close')); // 사장 것은 그대로
  const led = (await own.call('GET', `/api/shops/${shopId}/ledger`)).json;
  assert.ok(JSON.stringify(led).includes('rhythm'));
});

test('시간표 가드: 직원 손으로 시간표가 바뀌는 동작은 서버가 거절한다 (새 동작이 생겨도)', async () => {
  const { OPS, applyOp } = await import('../src/perm.js');
  const st = normalize(emptyState());
  OPS['test.evil'] = (s) => { s.settings.timeBlocks = []; };
  try {
    assert.throws(() => applyOp(st, { type: 'test.evil', args: { id: 'x' }, who: { key: 'mb_mia', name: 'Mia', role: 'staff', at: 'now' } }), /owner-only/);
    assert.deepEqual(applyOp(st, { type: 'test.evil', args: { id: 'x' }, who: { key: 'mb_o', name: '루크', role: 'owner', at: 'now' } }).settings.timeBlocks, []);
  } finally { delete OPS['test.evil']; }
});

// ── 바통 터치: 알림·마감 음성 ──
test('바통 알림: 오픈 30분 전·마감 10분 뒤에 사람마다 한 번만 (cron이 여러 번 돌아도)', async () => {
  const { env, shopId } = await setup();
  const { batonNotices, batonMoments } = await import('../src/notify.js');
  const st = (await env.DB.prepare('SELECT state FROM shop_state WHERE shop_id = ?').bind(shopId).first()).state;
  assert.deepEqual(batonMoments(normalize(JSON.parse(st))), [{ kind: 'open', at: 8 * 60 + 30 }, { kind: 'close', at: 23 * 60 + 10 }]);
  // 시간표가 저장된 상태에서 (저장 전 옛 상태엔 timeBlocks 칸이 없을 수 있어 정리해서 다시 씀)
  await env.DB.prepare('UPDATE shop_state SET state = ? WHERE shop_id = ?').bind(JSON.stringify(normalize(JSON.parse(st))), shopId).run();
  const n = async () => (await env.DB.prepare("SELECT count(*) AS n FROM notices WHERE id LIKE 'bt:%'").first()).n;
  assert.equal(await batonNotices(env.DB, '2026-12-12T07:35:00.000Z'), 2); // 베를린 08:35 · 사장+직원
  assert.equal(await batonNotices(env.DB, '2026-12-12T07:45:00.000Z'), 0); // 10분 뒤 다시 돌아도
  assert.equal(await batonNotices(env.DB, '2026-12-12T09:00:00.000Z'), 0); // 창 밖
  assert.equal(await batonNotices(env.DB, '2026-12-12T22:12:00.000Z'), 2); // 베를린 23:12 마감 뒤
  assert.equal(await batonNotices(env.DB, '2026-12-13T07:31:00.000Z'), 2); // 다음 날은 다시
  assert.equal(await n(), 6);
  const one = await env.DB.prepare("SELECT title, body, link FROM notices WHERE id LIKE 'bt:open:%' LIMIT 1").first();
  assert.equal(one.link, '#now');
  assert.doesNotMatch(one.body, /\d/); // 푸시 본문에 숫자·내용 없음
});

test('마감 시간대에 남긴 말 → 다음 오픈 조 바통 메모로 (AI 키 없이, 규칙으로 나누고 분류)', async () => {
  const { env, own, mia, shopId } = await setup();
  const { processCapture } = await import('../src/capture.js');
  env.AI = { run: async () => ({ text: '얼음기계 물 샘, 바질 품절' }) };
  const member = { role: 'staff', member_key: 'mb_mia', delegated: [] };
  const checked = { ok: true, kind: 'voice', mime: 'audio/webm', data: AUDIO, lang: 'ko' };
  const out = await processCapture(env, { shopId, member, userId: 'us_test', userName: 'Mia', checked, now: '2026-12-12T21:30:00.000Z' }); // 베를린 22:30 = 마감
  assert.equal(out.handover, 2);
  const st = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.deepEqual(st.handovers['2026-12-12'].notes.map((x) => [x.text, x.kind, x.source, x.by]), [['얼음기계 물 샘', 'equip', 'voice', 'Mia'], ['바질 품절', 'out', 'voice', 'Mia']]);
  // 낮(점심 피크)에 남긴 말은 바통이 아니다
  const day = await processCapture(env, { shopId, member, userId: 'us_test', userName: 'Mia', checked, now: '2026-12-12T11:00:00.000Z' });
  assert.equal(day.handover, 0);
  // 직원 화면에도 바통 메모는 보인다 (허용 필드만), 직접 적어 남길 수도 있다
  const add = await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'handover.add', args: { day: '2026-12-12', items: [{ text: '후드 필터 교체', kind: 'evil' }], source: 'text' } }] });
  assert.equal(add.status, 200);
  const sv = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.handovers['2026-12-12'].notes;
  assert.equal(sv.length, 3);
  assert.equal(sv[2].kind, 'note'); // 모르는 분류는 엔진이 다시
  assert.equal(sv[2].by, 'Mia');
  assert.deepEqual(Object.keys(sv[0]).sort(), ['at', 'by', 'id', 'kind', 'role', 'source', 'text']);
});

// ── 받아쓴 글 보여 주기 · 섞어 말하기 ──
test('받아쓴 글: 처리 끝에 기록돼 본인과 사장이 본다 (다른 직원에게는 안 감), 말에서 나온 제안과 이어진다', async () => {
  const { env, own, mia, shopId } = await capSetup();
  const inputs = [];
  env.AI = { run: async (model, input) => { inputs.push(input); return { text: 'Milch noch 1 Liter, 그로스마르크트에 Milch 6리터 주문해 줘' }; } };
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  env.AI_FETCH = aiReply({ proposals: [
    { intentType: 'stock', payload: { ingredientId: 'ing_milk', qty: 1, unit: 'l' } },
    { intentType: 'order_draft', payload: { supplier: 'Großmarkt', lines: [{ ingredientId: 'ing_milk', qty: 6, unit: 'l' }], message: 'Bitte 6 Liter Milch.' } },
  ] });
  await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/webm', data: AUDIO } }); // 언어 자동
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.captureLog.length ? s : null; });
  assert.ok(st);
  // 언어를 정하지 않으면 모델이 고른다 (섞어 말한 독일어 낱말을 한글로 바꿔 쓰지 않게), 섞어 말한 예시를 힌트로
  assert.equal(inputs[0].language, undefined);
  assert.match(inputs[0].initial_prompt, /Milch 2리터 남음/);
  const log = st.captureLog.at(-1);
  assert.equal(log.transcript, 'Milch noch 1 Liter, 그로스마르크트에 Milch 6리터 주문해 줘');
  assert.equal(log.actor, 'mb_mia');
  assert.equal(log.counts.proposals, 2);
  assert.ok(log.group && st.proposals.every((p) => p.group === log.group));
  const mine = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.captureLog;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].transcript, log.transcript);
  // 실패해도 들은 말은 남는다
  env.AI_FETCH = async () => new Response('{}', { status: 500 });
  await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', lang: 'ko', audio: { mime: 'audio/webm', data: AUDIO } });
  const st2 = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.captureLog.length >= 2 ? s : null; });
  assert.equal(st2.captureLog.at(-1).error, 'upstream');
  assert.equal(st2.captureLog.at(-1).lang, 'ko');
  assert.ok(st2.inbox.length >= 1); // 실패해도 남기기로
  assert.equal(inputs[1].language, 'ko'); // 사람이 고정하면 그 언어
});

test('말로 남긴 숫자 상식 검사: 평소 양의 10배를 넘으면 직원 재고도 바로 반영하지 않고 사장 승인 대기', async () => {
  const { env, own, mia, shopId } = await capSetup();
  env.AI = { run: async () => ({ text: '우유 60리터 남음' }) };
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  env.AI_FETCH = aiReply({ proposals: [{ intentType: 'stock', payload: { ingredientId: 'ing_milk', qty: 600, unit: 'l' } }] }); // 평소 6 l
  await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/webm', data: AUDIO } });
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.proposals.length ? s : null; });
  const p = st.proposals[0];
  assert.equal(p.status, 'pending');
  assert.ok(p.engineCheck.flags.includes('qty-implausible'));
  assert.equal(st.stock.ing_milk, undefined);
});

// ════════ 베타 전 전수 점검 (Pre-Beta Audit) 회귀 테스트 ════════
test('점검1 시간대: 알림·마감 바통은 베를린 시각 (겨울 CET·여름 CEST 모두)', async () => {
  const { env, shopId } = await setup();
  const { batonNotices } = await import('../src/notify.js');
  const { inClosing } = await import('../src/capture.js');
  const st = normalize(JSON.parse((await env.DB.prepare('SELECT state FROM shop_state WHERE shop_id = ?').bind(shopId).first()).state));
  await env.DB.prepare('UPDATE shop_state SET state = ? WHERE shop_id = ?').bind(JSON.stringify(st), shopId).run();
  // 오픈 09:00 → 알림 08:30 (베를린). 겨울 UTC+1, 여름 UTC+2
  assert.equal(await batonNotices(env.DB, '2026-12-12T06:35:00.000Z'), 0); // UTC 06:35 = 베를린 07:35 (아직)
  assert.equal(await batonNotices(env.DB, '2026-12-12T07:35:00.000Z'), 2); // 베를린 08:35
  assert.equal(await batonNotices(env.DB, '2027-07-01T07:35:00.000Z'), 0); // 여름: UTC 07:35 = 베를린 09:35 (지남)
  assert.equal(await batonNotices(env.DB, '2027-07-01T06:35:00.000Z'), 2); // 여름: 베를린 08:35
  // 서머타임 바뀌는 날(2027-03-28): 베를린 08:35 = UTC 06:35
  assert.equal(await batonNotices(env.DB, '2027-03-28T06:35:00.000Z'), 2);
  // 마감 블록(21:00–23:00) 판정도 베를린 시각
  assert.equal(inClosing(st, '2026-12-12T20:30:00.000Z'), '2026-12-12'); // 겨울 21:30
  assert.equal(inClosing(st, '2027-07-01T19:30:00.000Z'), '2027-07-01'); // 여름 21:30
  assert.equal(inClosing(st, '2027-07-01T18:30:00.000Z'), ''); // 여름 20:30 = 아직 저녁 피크
});

test('점검2 유출: 직원 계정의 실제 응답 JSON(/state·/ops·/proposals)에 사장 전용 값이 하나도 없다', async () => {
  const { own, mia, shopId } = await setup();
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const s = cur.state;
  s.advisor = { brief: 'SECRET_BRIEF', at: '2026-12-12', key: 'k', unverified: [] };
  s.chat = [{ role: 'user', content: 'SECRET_CHAT_Q', at: '2026-12-12' }, { role: 'assistant', content: 'SECRET_CHAT_A', at: '2026-12-12' }];
  s.inbox = [{ id: 'ib_o', kind: 'note', text: 'SECRET_OWNER_INBOX', by: '루크', role: 'owner' }];
  s.captureLog = [{ id: 'cl_o', at: '2026-12-12T10:00:00Z', actor: s.team[0].id, kind: 'voice', transcript: 'SECRET_OWNER_SPEECH', counts: { proposals: 0, inbox: 0, handover: 0 } }];
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: s })).status, 200);
  const SECRETS = ['병원 진료', '열이 나요', '45210', '45000', '1290', '899', '210000', 'SECRET_BRIEF', 'SECRET_CHAT_Q', 'SECRET_CHAT_A', 'SECRET_OWNER_INBOX', 'SECRET_OWNER_SPEECH', 'closingFeedback', 'openingBriefing', 'costRatio', 'minijob'];
  const check = (label, json) => { const t = JSON.stringify(json); for (const x of SECRETS) assert.ok(!t.includes(x), `${label}: ${x}`); };
  check('GET /state', (await mia.call('GET', `/api/shops/${shopId}/state`)).json);
  check('POST /ops', (await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'note.add', args: { text: '안녕' } }] })).json);
  check('POST /proposals', (await mia.call('POST', `/api/shops/${shopId}/proposals`, { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 100, unit: 'g' } })).json);
  // 시간표·업종 프리셋: 직원은 저장 자체가 403, 동작으로도 못 바꾼다
  const v = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const put = await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: v.version, state: { ...v.state, settings: { ...v.state.settings, businessPreset: 'cafe', timeBlocks: [] } } });
  assert.equal(put.status, 403);
  const after = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state.settings;
  assert.equal(after.businessPreset, 'restaurant');
  assert.equal(after.timeBlocks.length, 5);
  // 사장 전용 경로들
  for (const p of ['/ledger', '/ledger/verify', '/evidence', '/backups', '/export', '/members', '/ai/usage']) assert.equal((await mia.call('GET', `/api/shops/${shopId}${p}`)).status, 403, p);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/reports/month?month=2026-12&format=csv`)).status, 403);
});

test('점검3 멱등성: 같은 요청 id가 3번 연속 와도 1건만 (직원 동작·찍기·말하기)', async () => {
  const { env, own, mia, shopId } = await capSetup();
  const op = { ops: [{ type: 'hygiene.add', args: { device: '냉장고', kind: 'fridge', temp: 5, ok: true } }] };
  const h0 = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state.hygiene.length;
  const rs = [];
  for (let i = 0; i < 3; i += 1) rs.push(await mia.call('POST', `/api/shops/${shopId}/ops`, op, { 'X-Client-Req-Id': 'req_triple01' }));
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]);
  assert.deepEqual(rs.map((r) => r.headers.get('x-idempotent-replay')), [null, '1', '1']);
  assert.equal((await own.call('GET', `/api/shops/${shopId}/state`)).json.state.hygiene.length, h0 + 1);
  let runs = 0;
  env.AI = { run: async () => { runs += 1; return { text: '우유 2팩 남음' }; } };
  for (let i = 0; i < 3; i += 1) await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'audio/mp4', data: AUDIO } }, { 'X-Client-Req-Id': 'req_triple02' });
  await waitFor(async () => (await own.call('GET', `/api/shops/${shopId}/state`)).json.state.captureLog.length);
  assert.equal(runs, 1);
});

test('점검3 iPhone 녹음 형식: mp4·aac 받음, 큰 모델이 못 풀면 기본 Whisper로 다시', async () => {
  const { env, own, mia, shopId } = await capSetup();
  const calls = [];
  env.AI = { run: async (model, input) => { calls.push(model); if (model.endsWith('large-v3-turbo')) throw new Error('unsupported format'); return { text: '바질 품절' }; } };
  for (const mime of ['audio/aac', 'audio/mp4;codecs=mp4a.40.2', 'audio/x-m4a']) assert.equal((await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime, data: AUDIO } })).status, 202, mime);
  const st = await waitFor(async () => { const s = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state; return s.captureLog.length >= 3 ? s : null; });
  assert.ok(st);
  assert.ok(calls.includes('@cf/openai/whisper'));
  assert.ok(st.captureLog.every((c) => c.transcript === '바질 품절'));
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/captures`, { kind: 'voice', audio: { mime: 'video/quicktime', data: AUDIO } })).status, 400);
});

test('점검6 CSV: 세 문서 모두 맨 앞 UTF-8 BOM(EF BB BF) + 독일어 특수문자·€가 UTF-8 그대로', async () => {
  const { env, own, mia, shopId } = await setup();
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'hygiene.add', args: { device: 'Kühlschrank Größe', kind: 'fridge', temp: 4, ok: true } }] });
  for (const kind of ['hygiene', 'hours', 'month']) {
    const res = await app.request(`${ORIGIN}/api/shops/${shopId}/reports/${kind}?month=${new Date().toISOString().slice(0, 7)}&format=csv`, { headers: { Cookie: own.cookie } }, env);
    assert.equal(res.status, 200, kind);
    assert.match(res.headers.get('content-type'), /text\/csv; charset=utf-8/);
    const u = new Uint8Array(await res.arrayBuffer());
    assert.deepEqual([...u.slice(0, 3)], [0xef, 0xbb, 0xbf], `${kind}: BOM`);
    const txt = new TextDecoder('utf-8').decode(u.slice(3));
    if (kind !== 'hours') assert.ok(/[äöüß€]/.test(txt), `${kind}: 특수문자`); // 근무시간 문서는 이 가게 데이터에 특수문자가 없을 수 있다
    assert.ok(!txt.includes('\uFFFD'), `${kind}: 깨진 글자 없음`);
  }
});

test('점검6 장부: 1~5단계 동작(제안·바통·시간표 체크·Storno·사장 저장) 뒤에도 위조 검사 통과, 고치면 잡힌다', async () => {
  const { env, own, mia, shopId } = await setup();
  await mia.call('POST', `/api/shops/${shopId}/proposals`, { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 100, unit: 'g' } });
  await mia.call('POST', `/api/shops/${shopId}/proposals`, { source: 'photo', intentType: 'purchase', payload: { ingredientId: 'ing1', qty: 250, unit: 'g', grossCents: 950, vatRate: 0.07, date: '2026-12-12' } });
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'handover.add', args: { day: '2026-12-12', items: [{ text: '바질 품절' }] } }, { type: 'rhythm.set', args: { day: '2026-12-12', rid: 'r-open', steps: { 'r-open-temp': 'done' } } }] });
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const { stornoPurchase } = await import('../../app/src/core/storno.js');
  const { decideProposal } = await import('../../app/src/core/proposals.js');
  let s = stornoPurchase(cur.state, 'ing1', 'p1', { at: '2026-12-12T12:00:00Z', by: '루크', reason: '잘못 입력' });
  s = decideProposal(normalize(s), s.proposals.find((p) => p.intentType === 'purchase').id, { ok: true, by: '루크', at: '2026-12-12T12:01:00Z' }).state;
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: s })).status, 200);
  const v = await own.call('GET', `/api/shops/${shopId}/ledger/verify`);
  assert.equal(v.json.ok, true, JSON.stringify(v.json));
  assert.ok(v.json.count > 10);
  const led = JSON.stringify((await own.call('GET', `/api/shops/${shopId}/ledger`)).json);
  for (const x of ['proposals', 'handovers', 'rhythm', 'stornoOf']) assert.ok(led.includes(x), x);
  await env.DB.prepare("UPDATE ledger SET after = '\"forged\"' WHERE seq = (SELECT max(seq) FROM ledger WHERE shop_id = ?)").bind(shopId).run();
  assert.equal((await own.call('GET', `/api/shops/${shopId}/ledger/verify`)).json.ok, false);
});

test('점검7 개발 모드 잠금: DEV가 없으면 맞는 개발 키를 줘도 화면 링크가 없다 · 마이그레이션의 모든 가게 표는 가게 삭제 때 지운다', async () => {
  const env = { DB: makeDb(), DEV_KEY: DEVKEY };
  const c = client(env);
  assert.equal((await c.call('POST', '/api/auth/request', { email: 'a@b.de', devKey: DEVKEY })).json.devLink, undefined);
  env.DEV = '0';
  assert.equal((await c.call('POST', '/api/auth/request', { email: 'a2@b.de', devKey: DEVKEY })).json.devLink, undefined);
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../migrations/', import.meta.url);
  const shopTables = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql'))) {
    const sql = readFileSync(new URL(f, dir), 'utf8');
    for (const m of sql.matchAll(/CREATE TABLE (\w+) \(([\s\S]*?)\n\);/g)) if (/\bshop_id\b/.test(m[2])) shopTables.push(m[1]);
  }
  const hk = readFileSync(new URL('../src/housekeep.js', import.meta.url), 'utf8');
  const listed = (hk.match(/const tables = \[([^\]]*)\]/) || [, ''])[1];
  for (const t of shopTables.filter((x) => x !== 'shops')) assert.ok(listed.includes(`'${t}'`), `purgeShop에 ${t} 없음`);
});

test('앱 밖 문서에서도 늘 앱으로 돌아오는 길: 보고서 3종 맨 위 "앱으로" + CSV는 화면을 떠나지 않고 받기', async () => {
  const { env, own, mia, shopId } = await setup();
  const m = new Date().toISOString().slice(0, 7);
  for (const [kind, who, back, want] of [['hygiene', own, 'records', 'records'], ['month', own, 'records', 'records'], ['hours', own, 'evil"><script>', 'records'], ['hours', mia, 'me', 'me']]) {
    const res = await app.request(`${ORIGIN}/api/shops/${shopId}/reports/${kind}?month=${m}&back=${encodeURIComponent(back)}`, { headers: { Cookie: who.cookie } }, env);
    assert.equal(res.status, 200, kind);
    const html = await res.text();
    assert.ok(html.includes(`<a class="home" href="/#${want}" onclick="ykBack(event)">`), `${kind}: 앱으로 돌아가기`);
    assert.ok(!html.includes('evil'), '되돌아갈 곳은 정해진 화면만');
    assert.match(html, /onclick="ykCsv\(event\)">CSV</);
    assert.match(res.headers.get('content-security-policy'), /connect-src 'self'/); // CSV를 페이지 안에서 받을 수 있게
  }
});

// ════════ 6단계: 3D 가게 지도 ════════
test('3D 지도: 직원은 지도·프리셋·동선을 저장할 수 없다 (403) · 직원 동작으로도 안 바뀐다 · 사장 저장은 된다', async () => {
  const { own, mia, shopId } = await setup();
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  assert.equal(cur.state.floorMap.presets[0].name, '평소 배치'); // 처음부터 업종 기본 공간
  const fm = JSON.parse(JSON.stringify(cur.state.floorMap));
  fm.presets[0].items[0].x = 1;
  fm.presets.push({ id: 'fp_group', name: '12명 단체석', items: fm.presets[0].items, flows: [] });
  // 직원: 상태 저장 자체가 막힘
  const sv = (await mia.call('GET', `/api/shops/${shopId}/state`)).json;
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: sv.version, state: { ...sv.state, floorMap: fm } })).status, 403);
  // 직원 동작 뒤에도 지도는 그대로
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'note.add', args: { text: '냉장고 소리' } }, { type: 'handover.add', args: { day: '2026-12-13', items: [{ text: '냉장고 문 샘' }] } }] });
  const after = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  assert.deepEqual(after.state.floorMap, cur.state.floorMap);
  // 사장 저장
  const put = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: after.version, state: { ...after.state, floorMap: { ...fm, activePresetId: 'fp_group', notice: { day: '2026-12-14', presetName: '12명 단체석' } } } });
  assert.equal(put.status, 200);
  const s2 = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(s2.floorMap.activePresetId, 'fp_group');
  assert.equal(s2.floorMap.presets.length, 2);
  // 장부: 지도 저장도 같은 사슬로, 위조 검사 통과
  assert.equal((await own.call('GET', `/api/shops/${shopId}/ledger/verify`)).json.ok, true);
});

test('3D 지도: 직원 응답은 허용 목록 그대로 (보기·연습용 데이터만, 사장 전용 값 없음) · 배치 변경 알림은 직원에게도', async () => {
  const { own, mia, shopId } = await setup();
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const fm = JSON.parse(JSON.stringify(cur.state.floorMap));
  fm.presets[0].items[0].guide = { summary: '먼저 확인', steps: ['문 닫기'] };
  fm.notice = { day: '2026-12-14', presetName: '주말 만석', at: '2026-12-13T20:00:00.000Z' };
  await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: { ...cur.state, floorMap: fm } });
  const sm = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.floorMap;
  const { STAFF_FIELDS } = await import('../src/perm.js');
  assert.deepEqual(Object.keys(sm).sort(), ['activePresetId', 'notice', 'presets', 'room']);
  assert.deepEqual(sm.notice, { day: '2026-12-14', presetName: '주말 만석' }); // 저장 시각은 안 감
  for (const p of sm.presets) {
    assert.deepEqual(Object.keys(p).sort(), ['figures', 'flows', 'id', 'items', 'name']);
    for (const f of p.figures) for (const k of Object.keys(f)) assert.ok(STAFF_FIELDS.floorFigure.includes(k), k);
    for (const it of p.items) for (const k of Object.keys(it)) assert.ok(STAFF_FIELDS.floorItem.includes(k), k);
    for (const f of p.flows) assert.deepEqual(Object.keys(f).sort(), ['id', 'kind', 'label', 'points']);
  }
  assert.deepEqual(sm.presets[0].items[0].guide, { summary: '먼저 확인', steps: ['문 닫기'] });
  // 직원 화면에서도 같은 공간 (좌표·높이 그대로)
  assert.deepEqual(sm.presets.map((p) => p.items.map((x) => [x.id, x.x, x.y, x.h])), fm.presets.map((p) => p.items.map((x) => [x.id, x.x, x.y, x.h])));
  const { openingBriefing } = await import('../../app/src/advisor/baton.js');
  const staffState = normalize((await mia.call('GET', `/api/shops/${shopId}/state`)).json.state);
  assert.match(openingBriefing(staffState, '2026-12-14', { role: 'staff', name: 'Mia' }).layout.text, /주말 만석/);
});

test('3D 지도 사진 → AI: 사장만 (직원 403), 사진 4장까지만 보낸다, 키 없으면 503 (화면은 기본 템플릿으로)', async () => {
  const { env, own, mia, shopId } = await setup();
  const img = `data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}`;
  const body = { task: 'floor', input: '배치 초안', json: true, images: [img, img, img, img, img] };
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, body)).status, 503);
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  let sent = null;
  env.AI_FETCH = async (url, init) => { sent = JSON.parse(init.body); return new Response(JSON.stringify({ content: [{ type: 'text', text: '{"room":{"width":10,"depth":8},"items":[{"type":"fridge","x":1,"y":7}]}' }], usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 }); };
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/ai`, body)).status, 403);
  const r = await own.call('POST', `/api/shops/${shopId}/ai`, body);
  assert.equal(r.status, 200);
  assert.equal(r.json.data.items[0].type, 'fridge');
  assert.equal(sent.messages[0].content.filter((p) => p.type === 'image').length, 4);
});

test('베타 AI 한도: 가게당 하루 30번 · 3D 지도 사진 하루 2번 · Cloudflare 설정값으로 바꿀 수 있음 · 사용량 화면은 날짜 줄만', async () => {
  const { env, own, shopId } = await setup();
  env.ANTHROPIC_API_KEY = 'test-key-not-real';
  env.AI_FETCH = async () => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"room":{"width":10,"depth":8},"items":[{"type":"fridge","x":1,"y":7}]}' }], usage: { input_tokens: 100, output_tokens: 10 } }), { status: 200 });
  const img = `data:image/jpeg;base64,${Buffer.from('jpeg').toString('base64')}`;
  const floor = () => own.call('POST', `/api/shops/${shopId}/ai`, { task: 'floor', input: '배치', json: true, images: [img] });
  assert.equal((await floor()).status, 200);
  assert.equal((await floor()).status, 200);
  const third = await floor();
  assert.equal(third.status, 429);
  assert.equal(third.json.error, 'floor-limit');
  // 다른 AI 기능은 계속 된다 (전체 한도 안)
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'brief', input: 'x' })).status, 200);
  const u = (await own.call('GET', `/api/shops/${shopId}/ai/usage`)).json;
  assert.deepEqual(u.limit, { calls: 30, inputTokens: 150000, floor: 2 });
  assert.ok(u.days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day)), '기능별 칸은 사용량 화면에서 뺀다');
  assert.equal(u.days[0].calls, 3); // 성공한 지도 2번 + 요약 1번 (막힌 건 안 센다)
  // 하루 30번
  await env.DB.prepare('UPDATE ai_usage SET calls = 30 WHERE shop_id = ? AND day = ?').bind(shopId, u.days[0].day).run();
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'brief', input: 'x' })).json.error, 'daily-limit');
  // 코드 없이 설정값으로 올리기 (이상한 값은 기본값)
  env.AI_DAILY_CALLS = '40'; env.AI_DAILY_FLOOR = '3';
  assert.equal((await own.call('POST', `/api/shops/${shopId}/ai`, { task: 'brief', input: 'x' })).status, 200);
  assert.deepEqual((await own.call('GET', `/api/shops/${shopId}/ai/usage`)).json.limit, { calls: 40, inputTokens: 150000, floor: 3 });
  const { dailyLimits } = await import('../src/ai.js');
  assert.deepEqual(dailyLimits({ AI_DAILY_CALLS: 'abc', AI_DAILY_INPUT_TOKENS: '-5', AI_DAILY_FLOOR: '999' }), { calls: 30, inputTokens: 150000, floor: 20 });
});

test('가게 신문·법 변경·관청 정보 (공유 자료): 로그인한 사람만 · 정해진 경로만 · 읽기만', async () => {
  const { env, own, mia } = await setup();
  const doc = { v: 1, month: '2026-12', category: 'common', headline: '도매물가', items: [] };
  await env.DB.prepare('INSERT INTO shared_docs (path, body, updated_at) VALUES (?, ?, ?)').bind('trends/2026-12-common', JSON.stringify(doc), '2026-12-07T16:05:10Z').run();
  await env.DB.prepare('INSERT INTO shared_docs (path, body, updated_at) VALUES (?, ?, ?)').bind('trends/index', JSON.stringify({ latest: '2026-12', issues: ['2026-12'] }), '2026-12-07T16:05:50Z').run();
  const r = await own.call('GET', '/api/shared?path=trends%2F2026-12-common');
  assert.equal(r.status, 200); assert.deepEqual(r.json.doc, doc);
  assert.equal((await mia.call('GET', '/api/shared?path=trends%2Findex')).json.doc.latest, '2026-12'); // 직원도 읽기
  assert.equal((await own.call('GET', '/api/shared?path=trends%2F2027-01-common')).status, 404);
  for (const bad of ['shops/x', 'trends/../shops', 'rules/updates/x', '', 'authorities/leipzig']) assert.equal((await own.call('GET', `/api/shared?path=${encodeURIComponent(bad)}`)).status, 400, bad);
  const anon = await app.request(`${ORIGIN}/api/shared?path=trends%2Findex`, {}, env);
  assert.equal(anon.status, 401);
  assert.equal((await own.call('POST', '/api/shared?path=trends%2Findex', {})).status, 404); // 쓰기 길은 없다
});

// ════════ 7단계: 긴급 대타 ════════
async function coverSetup() {
  const base = await setup();
  const { own, shopId } = base;
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const s = cur.state;
  s.team = [...s.team.filter((m) => m.id !== 'mb_mia'), { id: 'mb_mia', name: 'Mia', role: 'staff', minijob: true, wageEur: 13.9 }, { id: 'mb_jonas', name: 'Jonas', role: 'staff' }, { id: 'mb_lena', name: 'Lena', role: 'staff' }];
  s.shiftPlan = { tpl: [], need: {}, slots: [{ id: 'sl_eve', day: '2026-12-16', start: '16:00', end: '22:00', memberId: 'mb_jonas', open: true }] };
  s.swaps = [{ id: 'sw_sick', slotId: 'sl_eve', kind: 'sick', from: 'mb_jonas', to: null, taker: null, status: 'asked', reason: 'sick', at: '2026-12-16T08:00:00Z', by: 'Jonas', note: '열이 나요', decidedAt: '' }];
  const { openCover } = await import('../../app/src/shifts/plan.js');
  const r = openCover(normalize(s), { slotId: 'sl_eve', at: '2026-12-16T08:05:00Z', by: '루크' });
  const put = await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: r.state });
  assert.equal(put.status, 200, JSON.stringify(put.json));
  return { ...base, reqId: r.request.id, targets: r.request.targetMemberKeys };
}

test('긴급 대타: 걸러진 직원에게만 급한 알림 (시간만 · 결근자 이름·사유 없음)', async () => {
  const { env, shopId, targets } = await coverSetup();
  assert.deepEqual([...targets].sort(), ['mb_lena', 'mb_mia']);
  const { results } = await env.DB.prepare("SELECT member_key, title, body, urgent, link FROM notices WHERE shop_id = ? AND title LIKE '긴급 대타%'").bind(shopId).all();
  assert.deepEqual(results.map((r) => r.member_key).sort(), ['mb_lena', 'mb_mia']);
  for (const r of results) {
    assert.equal(r.urgent, 1);
    assert.match(r.body, /12\.16 16:00~22:00 대타 가능하신가요/);
    for (const bad of ['Jonas', '병가', 'sick', '열이 나요', '결근']) assert.ok(!`${r.title} ${r.body}`.includes(bad), bad);
  }
});

test('긴급 대타: 직원 응답 JSON에 결근 사유·결근자·다른 사람 답이 없다 (perm.js 허용 목록) · 1탭 응답 · 직원은 승인·저장 못 함', async () => {
  const { own, mia, shopId, reqId } = await coverSetup();
  // Lena가 먼저 '어려워요' (사장 상태에 직접)
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const st = cur.state; st.coverRequests[0].responses = { mb_lena: 'declined' }; st.coverRequests[0].respondedAt = { mb_lena: '2026-12-16T08:06:00Z' };
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: st })).status, 200);
  const view = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state;
  const cv = view.coverRequests;
  assert.equal(cv.length, 1);
  assert.deepEqual([cv[0].day, cv[0].start, cv[0].end, cv[0].status], ['2026-12-16', '16:00', '22:00', 'open']);
  assert.deepEqual(cv[0].targetMemberKeys, ['mb_mia']);
  assert.deepEqual(cv[0].responses, {});
  assert.equal(cv[0].slotId, ''); assert.equal(cv[0].swapId, '');
  const text = JSON.stringify(view);
  assert.ok(!text.includes('열이 나요'));
  const cvText = JSON.stringify(cv); // 대타 요청 안에는 다른 사람(누가 물어봤는지·뭐라 답했는지)이 없다
  for (const bad of ['mb_lena', 'declined', 'mb_jonas', 'sick']) assert.ok(!cvText.includes(bad), bad);
  assert.ok(view.swaps.every((w) => w.reason === '' && w.note === '')); // 남의 결근 사유는 빈칸
  assert.ok(!JSON.stringify(view.team).includes('wageEur') && !JSON.stringify(view.settings).includes('labor')); // 시급·기준 설정은 사장만
  // 1탭 응답
  const r = await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'cover.respond', args: { ref: reqId, answer: 'available' } }] });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const ownerView = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.deepEqual(ownerView.coverRequests[0].responses, { mb_lena: 'declined', mb_mia: 'available' });
  // 이상한 답 · 없는 요청 · 승인 시도(그런 동작 없음) · 저장 시도
  assert.notEqual((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'cover.respond', args: { ref: reqId, answer: 'maybe' } }] })).status, 200);
  assert.notEqual((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'cover.respond', args: { ref: 'cv_nope', answer: 'available' } }] })).status, 200);
  assert.notEqual((await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'cover.approve', args: { ref: reqId, member: 'mb_mia' } }] })).status, 200);
  const sv = (await mia.call('GET', `/api/shops/${shopId}/state`)).json;
  assert.equal((await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: sv.version, state: sv.state })).status, 403);
});

test('긴급 대타 승인: 근무 교체 · 확정 알림 · 장부 기록 · 같은 요청 두 번 승인 불가', async () => {
  const { env, own, mia, shopId, reqId } = await coverSetup();
  await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'cover.respond', args: { ref: reqId, answer: 'available' } }] });
  const { approveCover } = await import('../../app/src/shifts/plan.js');
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const next = approveCover(normalize(cur.state), reqId, { memberKey: 'mb_mia', at: '2026-12-16T08:20:00Z' });
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: next })).status, 200);
  const st = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.deepEqual([st.shiftPlan.slots[0].memberId, st.shiftPlan.slots[0].open, st.coverRequests[0].status], ['mb_mia', false, 'approved']);
  assert.throws(() => approveCover(normalize(st), reqId, { memberKey: 'mb_mia', at: 'x' }), (e) => e.code === 'closed');
  const n = await env.DB.prepare("SELECT title, body, urgent FROM notices WHERE shop_id = ? AND member_key = 'mb_mia' AND title LIKE '대타 확정%'").bind(shopId).first();
  assert.ok(n); assert.equal(n.urgent, 1); assert.ok(!/Jonas|병가|열이/.test(n.body));
  const owner = await env.DB.prepare("SELECT title, body FROM notices WHERE shop_id = ? AND title = '대타 가능해요'").bind(shopId).first();
  assert.match(owner.body, /Mia/);
  // 장부: 대타 요청·응답·승인·근무 교체가 같은 사슬에, 위조 검사 통과
  const led = JSON.stringify((await own.call('GET', `/api/shops/${shopId}/ledger`)).json);
  assert.ok(led.includes('coverRequests') && led.includes('shiftPlan'));
  assert.equal((await own.call('GET', `/api/shops/${shopId}/ledger/verify`)).json.ok, true);
  // 승인된 뒤 Mia 화면: '확정' 카드
  const mv = (await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.coverRequests;
  assert.deepEqual([mv[0].status, mv[0].approvedKey], ['approved', 'mb_mia']);
});
