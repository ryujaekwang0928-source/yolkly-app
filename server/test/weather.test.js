// 10단계: Open-Meteo 날씨 — 파싱 · 3초 제한/오류 폐기 · 하루 2번만 · 사장/직원 가이드
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/worker.js';
import { makeDb } from './d1shim.js';
import { emptyState } from '../../app/src/store/schema.js';
import { shopClock } from '../../app/src/core/clock.js';
import { parseOpenMeteo, fetchWeather, ensureWeather, weatherCron, coordsOf, locKey, WEATHER_TIMEOUT_MS, LEIPZIG } from '../src/weather.js';

const ORIGIN = 'https://gage.test';
const DEVKEY = 'test-dev-key-1234567890';
const dayOff = (n) => new Date(Date.parse(`${shopClock().day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// 오늘 기준 지난 35일 + 오늘·내일. 오늘·내일과 같은 요일의 지난 날은 모두 비
function meteo() {
  const time = [];
  for (let i = -35; i <= 1; i += 1) time.push(dayOff(i));
  const wdT = new Date(`${dayOff(0)}T12:00:00Z`).getUTCDay();
  const wdM = new Date(`${dayOff(1)}T12:00:00Z`).getUTCDay();
  const rainy = (d) => [wdT, wdM].includes(new Date(`${d}T12:00:00Z`).getUTCDay());
  return { latitude: 51.34, longitude: 12.37, daily: {
    time,
    temperature_2m_max: time.map((d) => (rainy(d) ? 12 : 16)),
    temperature_2m_min: time.map(() => 5),
    precipitation_sum: time.map((d) => (rainy(d) ? 7 : 0)),
    weather_code: time.map((d) => (rainy(d) ? 63 : 2)),
  } };
}
const ok = (body) => async () => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

function client(env) {
  let cookie = '';
  const call = async (method, path, body) => {
    const headers = { 'Content-Type': 'application/json', Origin: ORIGIN };
    if (method !== 'GET') headers['X-Gage'] = '1';
    if (cookie) headers.Cookie = cookie;
    const res = await app.request(`${ORIGIN}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }, env);
    const sc = res.headers.get('set-cookie');
    if (sc) { const m = sc.match(/sid=([^;]*)/); cookie = m && m[1] ? `sid=${m[1]}` : ''; }
    const text = await res.text();
    return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  return { call };
}
async function login(env, email, invite) {
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email, invite, devKey: DEVKEY });
  await c.call('POST', '/api/auth/verify', { token: new URL(r.json.devLink).searchParams.get('t') });
  return c;
}
async function setup(env) {
  const own = await login(env, 'luke@example.de');
  await own.call('POST', '/api/me', { name: '루크' });
  const shop = await own.call('POST', '/api/shops', { name: '서울 식당' });
  const shopId = shop.json.id;
  const s = emptyState();
  s.profile.shopName = '서울 식당';
  s.profile.city = 'leipzig';
  s.team = [{ id: shop.json.memberKey, name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia', role: 'staff' }];
  s.ingredients = [{ id: 'ing_milk', name: '우유', baseUnit: 'ml', shopUnits: {}, purchases: [] }];
  // 지난 5주: 오늘·내일과 같은 요일(비)은 매출 높고 우유 품절, 다른 날은 평소
  const wdT = new Date(`${dayOff(0)}T12:00:00Z`).getUTCDay();
  const wdM = new Date(`${dayOff(1)}T12:00:00Z`).getUTCDay();
  s.cash = [];
  s.events = [];
  for (let i = -35; i <= -1; i += 1) {
    const d = dayOff(i);
    const wd = new Date(`${d}T12:00:00Z`).getUTCDay();
    const same = wd === wdT || wd === wdM;
    s.cash.push({ id: `c${i}`, day: d, at: `${d}T20:00:00Z`, by: '루크', countedCents: 30000, zCents: same ? 131313 : 97979 });
    if (same) s.events.push({ id: `e${i}`, at: `${d}T18:00:00Z`, by: 'Mia', role: 'staff', kind: 'stock', name: '우유', qty: 0, unit: 'l', status: 'confirmed' });
  }
  await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 0, state: s });
  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'mia@example.de', name: 'Mia', memberKey: 'mb_mia' });
  const mia = await login(env, 'mia@example.de', new URL(inv.json.devLink).searchParams.get('invite'));
  return { own, mia, shopId };
}

test('Open-Meteo 응답 파싱: 빈 값·이상한 값·모양 틀림은 버린다', () => {
  const rows = parseOpenMeteo({ daily: { time: ['2026-12-14', '2026-12-15', 'bad'], temperature_2m_max: [6.1, null, 3], temperature_2m_min: [1.2, 2, 1], precipitation_sum: [0.4, 1, 0], weather_code: [3, 61, 0] } });
  assert.deepEqual(rows, [{ day: '2026-12-14', tmax: 6.1, tmin: 1.2, precip: 0.4, code: 3 }]);
  assert.deepEqual(parseOpenMeteo({ error: true, reason: 'x' }), []);
  assert.deepEqual(parseOpenMeteo(null), []);
  assert.deepEqual(coordsOf(null, 'nowhere'), LEIPZIG);
  assert.equal(locKey(coordsOf(null, 'berlin')), '52.52,13.40');
  assert.deepEqual(coordsOf({ lat: 51.3, lon: 12.4 }, 'berlin'), { lat: 51.3, lon: 12.4 });
});

test('3초 제한: 응답이 늦거나 네트워크가 끊기거나 500이면 null (던지지 않음)', async () => {
  assert.equal(WEATHER_TIMEOUT_MS, 3000);
  let url = '';
  const rows = await fetchWeather(LEIPZIG, async (u) => { url = u; return ok(meteo())(); });
  assert.ok(rows.length > 30);
  assert.match(url, /^https:\/\/api\.open-meteo\.com\/v1\/dwd-icon\?latitude=51\.34&longitude=12\.37&/); // 좌표만, 소수 둘째 자리
  assert.match(url, /timezone=Europe%2FBerlin/);
  const t0 = Date.now();
  const hang = (u, init) => new Promise((_, rej) => { init.signal.addEventListener('abort', () => rej(new Error('aborted'))); });
  assert.equal(await fetchWeather(LEIPZIG, hang, 60), null);
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(await fetchWeather(LEIPZIG, async () => { throw new TypeError('fetch failed'); }), null);
  assert.equal(await fetchWeather(LEIPZIG, async () => new Response('oops', { status: 500 })), null);
  assert.equal(await fetchWeather(LEIPZIG, async () => new Response('not json', { status: 200 })), null);
});

test('하루 2번만: 같은 창(오전/오후)에서는 다시 안 가져오고, 실패는 창마다 3번까지만', async () => {
  const env = { DB: makeDb() };
  let n = 0;
  const f = async () => { n += 1; return ok(meteo())(); };
  const am = new Date(`${dayOff(0)}T07:00:00Z`); // 베를린 08시
  const am2 = new Date(`${dayOff(0)}T09:50:00Z`);
  const pm = new Date(`${dayOff(0)}T15:00:00Z`); // 베를린 16시
  assert.equal((await ensureWeather(env, LEIPZIG, { now: am, fetcher: f })).fetched, true);
  assert.equal((await ensureWeather(env, LEIPZIG, { now: am2, fetcher: f })).fetched, false);
  assert.equal((await ensureWeather(env, LEIPZIG, { now: pm, fetcher: f })).fetched, true);
  assert.equal(n, 2);
  assert.equal((await env.DB.prepare('SELECT COUNT(*) AS n FROM weather_day').first()).n, 37); // 37일 모두 (한 묶음으로 저장)
  // 저장은 D1 batch 한 번 — 날마다 따로 쿼리하지 않는다 (Worker 요청 수 한도)
  let calls = 0;
  const counting = { ...env.DB, prepare: (q) => { if (/weather_day/.test(q)) calls += 1; return env.DB.prepare(q); }, batch: async (l) => { calls -= l.length - 1; return env.DB.batch(l); } };
  await ensureWeather({ DB: counting }, LEIPZIG, { now: new Date(`${dayOff(2)}T07:00:00Z`), fetcher: f });
  assert.equal(calls, 1);
  // 내일 오전 창: API가 죽어 있으면 3번 시도 후 멈춤
  let bad = 0;
  const down = async () => { bad += 1; throw new Error('down'); };
  const next = new Date(`${dayOff(1)}T06:00:00Z`);
  for (let i = 0; i < 6; i += 1) await ensureWeather(env, LEIPZIG, { now: new Date(next.getTime() + i * 600000), fetcher: down });
  assert.equal(bad, 3);
});

test('브리핑 API: 사장은 매출 증감·품절 재료, 직원은 날씨·재료 이름만 · API가 죽으면 날씨만 조용히 없음', async () => {
  // 1) 날씨 API 장애 → { ok:false }, 브리핑 화면은 날씨 섹션만 생략
  const down = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY, WEATHER_FETCH: async () => { throw new Error('down'); } };
  const d = await setup(down);
  const r0 = await d.own.call('GET', `/api/shops/${d.shopId}/weather`);
  assert.equal(r0.status, 200);
  assert.deepEqual(r0.json, { ok: false });
  assert.equal((await d.own.call('GET', `/api/shops/${d.shopId}/state`)).status, 200);

  // 2) 정상: cron 이 먼저 가져와 쌓아 둔다
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY, WEATHER_FETCH: ok(meteo()) };
  const { own, mia, shopId } = await setup(env);
  assert.equal(await weatherCron(env), 1); // 위치 1곳
  assert.equal(await weatherCron(env), 0); // 같은 창에서는 다시 안 감
  const r = await own.call('GET', `/api/shops/${shopId}/weather`);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.guide.audience, 'owner');
  const [today, tomorrow] = r.json.guide.days;
  assert.equal(today.status, 'pattern');
  assert.equal(today.grade, 'rain');
  assert.ok(today.similarDays >= 3);
  assert.equal(today.salesDeltaPct, Math.round((131313 / ((131313 * 10 + 97979 * 25) / 35) - 1) * 100));
  assert.deepEqual(today.outs.map((x) => x.name), ['우유']);
  assert.match(tomorrow.line, /^내일 비\(12°C\) · .요일: 비슷한 날 평균 대비 매출 \+\d+%, \[우유\] 품절 이력 있음 → 프렙\/발주 여유 권장$/);

  const s = await mia.call('GET', `/api/shops/${shopId}/weather`);
  assert.equal(s.json.ok, true);
  assert.equal(s.json.guide.audience, 'staff');
  for (const bad of ['salesDeltaPct', 'revenue', '%', '매출', '131313', '97979', '1313', 'historyDays', 'similarDays', 'action']) assert.ok(!s.text.includes(bad), `직원 응답에 ${bad}`);
  assert.deepEqual(s.json.guide.days[0].watch, [{ name: '우유', kind: 'out' }]);
  assert.match(s.json.guide.days[0].line, /\[우유\] 자주 떨어짐/);
});
