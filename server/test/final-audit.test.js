// 베타 직전 최종 전수 점검 (1~10단계 통합) — 사고를 막는 회귀 테스트 모음
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { app } from '../src/worker.js';
import { makeDb } from './d1shim.js';
import { emptyState, normalize } from '../../app/src/store/schema.js';
import { buildDemo } from '../../app/src/demo/demo.js';
import { staffProjection } from '../src/perm.js';
import { weatherSlot } from '../src/weather.js';
import { monthCountdown } from '../../app/src/core/countdown.js';
import { stornoPurchase, correctCash, effectiveCash } from '../../app/src/core/storno.js';
import { menuEconomics, indexById } from '../../app/src/core/cost.js';
import { breakEven } from '../../app/src/core/breakeven.js';
import { actualFor } from '../../app/src/shifts/plan.js';
import { localDayOf } from '../../app/src/agents/agents.js';
import { todayIso } from '../../app/src/ui/dom.js';
import { pickAudioType } from '../../app/src/ui/capture.js';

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
    if (sc) { const m = sc.match(/sid=([^;]*)/); cookie = m && m[1] ? `sid=${m[1]}` : ''; }
    const bytes = new Uint8Array(await res.arrayBuffer()); // text()는 BOM을 지우므로 바이트로 받는다
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
    return { status: res.status, bytes, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  return { call };
}
async function login(env, email, invite) {
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email, invite, devKey: DEVKEY });
  await c.call('POST', '/api/auth/verify', { token: new URL(r.json.devLink).searchParams.get('t') });
  return c;
}
async function setup(extra = {}) {
  const env = { DB: makeDb(), DEV: '1', DEV_KEY: DEVKEY, ...extra };
  const own = await login(env, 'luke@example.de');
  await own.call('POST', '/api/me', { name: '루크' });
  const shop = await own.call('POST', '/api/shops', { name: 'Grüße Café' });
  const shopId = shop.json.id;
  const s = emptyState();
  s.profile.shopName = 'Grüße Café';
  s.profile.city = 'leipzig';
  s.team = [{ id: shop.json.memberKey, name: '루크', role: 'owner' }, { id: 'mb_mia', name: 'Mia Müller', role: 'staff', minijob: true, wageEur: 15 }];
  s.ingredients = [{ id: 'ing1', name: 'Möhren', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p1', date: '2026-12-01', grossCents: 1070, netAmount: 1000, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] }];
  s.menus = [{ id: 'm1', name: 'Möhrensuppe', priceCents: 1070, taxRate: 0.07, mix: 1, lines: [{ ingredientId: 'ing1', qty: 200, unit: 'g' }] }];
  s.fixedCosts = [{ id: 'f1', name: 'Miete', monthlyCents: 200000, source: 'owner' }];
  s.hygiene = [{ id: 'h1', at: '2026-12-02T08:00:00Z', by: 'Mia Müller', device: 'Kühlschrank Größe', kind: 'fridge', temp: 4, ok: true, action: '' }];
  s.shifts = [{ id: 'sh1', memberId: 'mb_mia', name: 'Mia Müller', role: 'staff', start: '2026-12-02T08:00:00Z', end: '2026-12-02T14:00:00Z' }];
  s.cash = [{ id: 'c1', day: '2026-12-02', at: '2026-12-02T21:00:00Z', by: '루크', countedCents: 45000, zCents: 98000 }];
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: 0, state: s })).status, 200);
  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'mia@example.de', name: 'Mia Müller', memberKey: 'mb_mia' });
  const mia = await login(env, 'mia@example.de', new URL(inv.json.devLink).searchParams.get('invite'));
  return { env, own, mia, shopId };
}

// ════ 1. 베를린 시간 (서머타임) · cron 중복 방지 ════
test('점검1 시간: 서머타임 경계·새해 자정·기기 시간대와 무관하게 베를린 기준', () => {
  // 날씨 창: 겨울 UTC 12:59 = 베를린 13:59 (오전 창) · 여름 UTC 12:30 = 베를린 14:30 (오후 창)
  assert.equal(weatherSlot(new Date('2026-12-14T12:59:00Z')).slot, 'am');
  assert.equal(weatherSlot(new Date('2027-07-01T12:30:00Z')).slot, 'pm');
  assert.equal(weatherSlot(new Date('2027-07-01T11:30:00Z')).slot, 'am');
  // 서머타임 시작(2027-03-28 02:00→03:00), 끝(2026-10-25 03:00→02:00)
  assert.equal(weatherSlot(new Date('2027-03-28T01:30:00Z')).hour, 3);
  assert.equal(weatherSlot(new Date('2026-10-25T01:30:00Z')).hour, 2);
  // 9단계: UTC 12월 31일 23:30 = 베를린 1월 1일 → 새 달, 남은 영업일도 새 달 기준
  const today = todayIso(new Date('2026-12-31T23:30:00Z'));
  assert.equal(today, '2027-01-01');
  assert.equal(monthCountdown(normalize(emptyState()), today).month, '2027-01');
  // 계획 vs 실제: 여름 UTC 06:00 = 베를린 08:00 (기기가 어느 시간대든)
  const st = normalize({ ...emptyState(), shifts: [{ id: 'x', memberId: 'mb', name: 'A', role: 'staff', start: '2027-07-01T06:00:00Z', end: '2027-07-01T14:00:00Z' }] });
  assert.deepEqual(actualFor(st, { day: '2027-07-01', memberId: 'mb', start: '08:00', end: '16:00' }), { in: '08:00', out: '16:00', dIn: 0, dOut: 0 });
  // 에이전트의 '영업일': 새벽 4시 전은 전날 (베를린 02:30 여름 = UTC 00:30)
  assert.equal(localDayOf('2027-07-02T00:30:00Z'), '2027-07-01');
  assert.equal(localDayOf('2027-07-02T02:30:00Z'), '2027-07-02');
});

test('점검1 cron 10분 2회 연속: 날씨는 창마다 1번, 알림은 같은 날 같은 키로 1번', async () => {
  let fetches = 0;
  const { env, shopId } = await setup({ WEATHER_FETCH: async () => { fetches += 1; return new Response(JSON.stringify({ daily: { time: [todayIso()], temperature_2m_max: [8], temperature_2m_min: [2], precipitation_sum: [0], weather_code: [3] } }), { status: 200 }); } });
  const run = async () => { const jobs = []; await worker.scheduled({}, env, { waitUntil: (p) => jobs.push(p) }); await Promise.all(jobs); };
  await run();
  const n1 = (await env.DB.prepare('SELECT COUNT(*) AS n FROM notices WHERE shop_id = ?').bind(shopId).first()).n;
  await run();
  const n2 = (await env.DB.prepare('SELECT COUNT(*) AS n FROM notices WHERE shop_id = ?').bind(shopId).first()).n;
  assert.equal(fetches, 1);
  assert.equal(n2, n1);
  const { batonNotices } = await import('../src/notify.js');
  const ids = (await env.DB.prepare("SELECT id FROM notices WHERE id LIKE 'bt:%'").all()).results.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(typeof batonNotices, 'function');
});

// ════ 2. 직원 허용 목록 (8·9·10단계 포함) · 403 ════
test('점검2 직원 응답: 8단계 메일 초안·9단계 시급/계수/고정비·10단계 좌표·3D 지도 사람 필드가 없다', () => {
  const s = normalize(buildDemo('2026-12-12'));
  const staff = s.team.filter((m) => m.role === 'staff');
  const me = staff[0];
  s.team = s.team.map((m) => (m.role === 'staff' ? { ...m, wageEur: 17.35 } : m));
  s.settings.labor = { costFactor: 1.23, wageEur: 16.45 };
  s.settings.coords = { lat: 51.34, lon: 12.37 };
  s.fixedCosts = [{ id: 'f1', name: 'SECRET_MIETE', monthlyCents: 287654, source: 'owner' }];
  s.intake = { ...s.intake, queue: [{ id: 'rcpt_m1', createdAt: '2026-12-12', source: 'manual', supplier: 'SECRET_SUPPLIER_MAIL', date: '2026-12-12', total: '92,12', lines: [], ai: null, mail: { from: 'secret@lieferant.de', subject: 'SECRET_SUBJECT', at: '2026-12-12', manual: true } }] };
  s.proposals = [{ id: 'pr_mail00001', intentType: 'purchase', source: 'email', sender: 'secret@lieferant.de', actor: 'owner', actorRole: 'owner', payload: { name: 'Butter', qty: 1, unit: 'kg', grossCents: 4321, vatRate: 0.07, date: '2026-12-12' }, engineCheck: { status: 'warn', flags: ['price-jump'] }, status: 'pending' }];
  const p0 = s.floorMap.presets[0];
  p0.figures = [{ id: 'fg1', role: 'cook', x: 1, y: 1, memberId: me.id, name: me.name, score: 9, speed: 3, track: [[1, 2]] }];
  const n = normalize(s);
  const out = staffProjection(n, { role: 'staff', member_key: me.id, name: me.name, delegated: [] });
  const json = JSON.stringify(out);
  for (const bad of ['SECRET_MIETE', '287654', '17.35', '16.45', '1.23', 'costFactor', 'wageEur', 'coords', '51.34', 'secret@lieferant.de', 'SECRET_SUBJECT', 'SECRET_SUPPLIER_MAIL', '4321', 'price-jump', 'monthlyTarget', 'salesDeltaPct', '"score"', '"speed"', '"track"']) assert.ok(!json.includes(bad), `직원 응답에 ${bad}`);
  for (const fg of out.floorMap.presets.flatMap((p) => p.figures || [])) assert.deepEqual(Object.keys(fg).filter((k) => /member|name|score|speed|track|perf/i.test(k)), []);
});

test('점검2 403: 직원이 업종 프리셋·시간표·3D 지도·대타 요청을 저장하거나 사장 전용 동작·수신 주소 재발급을 부르면 모두 403', async () => {
  const { own, mia, shopId } = await setup({ INVOICE_EMAIL_DOMAIN: 'belege.yolkly.test' });
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  const s = cur.state;
  const puts = [
    { ...s, settings: { ...s.settings, businessPreset: 'bar' } },
    { ...s, settings: { ...s.settings, timeBlocks: [] } },
    { ...s, floorMap: { ...s.floorMap, presets: [] } },
    { ...s, coverRequests: [{ id: 'cv1', slotId: 'x', status: 'open', targets: ['mb_mia'], responses: {}, respondedAt: {} }] },
    { ...s, settings: { ...s.settings, labor: { costFactor: 1.0 } } },
  ];
  for (const st of puts) assert.equal((await mia.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: st })).status, 403);
  const draft = { id: 'rcpt_x', createdAt: '2026-12-12', source: 'manual', supplier: 'x', date: '2026-12-12', total: '', lines: [], ai: null };
  const op = await mia.call('POST', `/api/shops/${shopId}/ops`, { ops: [{ type: 'intake.mail', args: { draft } }] });
  assert.equal(op.status, 403);
  assert.equal(op.json.error, 'owner-only');
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/mail/rotate`)).status, 403);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/mail`)).status, 403);
  const after = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  assert.equal(after.version, cur.version); // 아무것도 바뀌지 않음
});

// ════ 3. 아이폰 · 멱등성 ════
test('점검3 아이폰: webm 못 쓰면 mp4(AAC)→aac 순서 · 같은 요청 id 3번 보내도 1건만', async () => {
  const iphone = (t) => t.startsWith('audio/mp4') || t === 'audio/aac';
  assert.equal(pickAudioType(iphone), 'audio/mp4;codecs=mp4a.40.2');
  assert.equal(pickAudioType((t) => t === 'audio/aac'), 'audio/aac');
  assert.equal(pickAudioType(() => { throw new Error('old safari'); }), '');
  const { own, mia, shopId } = await setup();
  const body = { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 2, unit: 'kg' } };
  const codes = [];
  for (let i = 0; i < 3; i += 1) codes.push((await mia.call('POST', `/api/shops/${shopId}/proposals`, body, { 'X-Client-Req-Id': 'req_iphone01' })).status);
  assert.ok(codes.every((c) => c === 200), codes.join());
  const st = (await own.call('GET', `/api/shops/${shopId}/state`)).json.state;
  assert.equal(st.proposals.length, 1);
});

// ════ 4. 세전 · Pfand · Storno ════
test('점검4 음식 7% + 음료 19% + Pfand 혼합: 원가·손익분기는 세전, Pfand는 원가 밖·세무사 묶음에 따로, Storno는 정확히 상쇄', () => {
  const s = emptyState();
  s.ingredients = [
    { id: 'beef', name: 'Rind', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'b1', date: '2026-12-03', grossCents: 2140, netAmount: 2000, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] },
    { id: 'cola', name: 'Cola', baseUnit: 'pc', shopUnits: {}, purchases: [
      { id: 'k1', date: '2026-12-03', grossCents: 1190, netAmount: 1000, vatRate: 0.19, packQty: 10, packUnit: 'pc', source: 'receipt' },
      { id: 'k2', date: '2026-12-04', grossCents: 300, vatRate: 0.19, entryType: 'pfand', packQty: 10, packUnit: 'pc', source: 'receipt' },
    ] },
  ];
  s.menus = [{ id: 'm1', name: 'Bulgogi', priceCents: 1605, taxRate: 0.07, mix: 1, lines: [{ ingredientId: 'beef', qty: 200, unit: 'g' }] },
    { id: 'm2', name: 'Cola', priceCents: 357, taxRate: 0.19, mix: 1, lines: [{ ingredientId: 'cola', qty: 1, unit: 'pc' }] }];
  s.fixedCosts = [{ id: 'f', name: 'Miete', monthlyCents: 100000, source: 'owner' }];
  let n = normalize(s);
  const byId = indexById(n.ingredients);
  const e1 = menuEconomics(n.menus[0], byId, 'regular');
  const e2 = menuEconomics(n.menus[1], byId, 'regular');
  assert.equal(e1.netCents, 1500); // 16,05 / 1,07
  assert.equal(e1.costCents, 400); // 200g × (20,00 € netto / kg)
  assert.equal(e2.netCents, 300); // 3,57 / 1,19
  assert.equal(e2.costCents, 100); // Pfand 3,00 € 는 원가에 없음
  const be = breakEven(n);
  assert.equal(be.status, 'ok');
  assert.equal(Math.round(be.avgContributionCents), Math.round(((1500 - 400) + (300 - 100)) / 2));
  // Storno: 원본 + 취소 = 0, 원가는 그대로 다른 기록에서
  n = normalize(stornoPurchase(n, 'beef', 'b1', { at: '2026-12-05T09:00:00Z', by: '루크' }));
  const beef = n.ingredients[0].purchases;
  assert.equal(beef.length, 2);
  assert.equal(beef.reduce((a, p) => a + p.grossAmount, 0), 0);
  assert.equal(beef.reduce((a, p) => a + p.netAmount, 0), 0);
  assert.equal(beef[0].grossAmount, 2140); // 원본은 덮어쓰지 않음
  const cash = correctCash(correctCash([], { id: 'c1', day: '2026-12-03', at: 't1', by: 'A', countedCents: 1000, zCents: 2000 }), { id: 'c2', day: '2026-12-03', at: 't2', by: 'A', countedCents: 1100, zCents: 2000 });
  assert.equal(cash.length, 3);
  assert.equal(cash.reduce((a, c) => a + c.countedCents, 0), 1100);
  assert.deepEqual(effectiveCash(cash).map((c) => c.id), ['c2']);
});

test('점검4 세무사 월간 묶음: Pfand는 별도 칸, Storno는 마이너스 줄', async () => {
  const { monthReport } = await import('../src/reports.js');
  const s = normalize({ ...emptyState(), ingredients: [{ id: 'cola', name: 'Cola', baseUnit: 'pc', shopUnits: {}, purchases: [
    { id: 'k1', date: '2026-12-03', grossCents: 1190, netAmount: 1000, vatRate: 0.19, packQty: 10, packUnit: 'pc', source: 'receipt' },
    { id: 'k2', date: '2026-12-04', grossCents: 300, vatRate: 0.19, entryType: 'pfand', packQty: 10, packUnit: 'pc', source: 'receipt' }] }] });
  const st = normalize(stornoPurchase(s, 'cola', 'k1', { at: '2026-12-05T09:00:00Z' }));
  const rep = monthReport(st, '2026-12');
  const buys = rep.sections.find((x) => x.heading.startsWith('Einkäufe'));
  const dep = rep.sections.find((x) => x.heading.startsWith('Pfand'));
  assert.equal(buys.rows.length, 2);
  assert.ok(buys.rows.some((r) => r[6].startsWith('-') && /Storno/.test(r[7])));
  assert.equal(dep.rows.length, 1);
  assert.ok(!buys.rows.some((r) => r[6] === dep.rows[0][6] && r[1] === dep.rows[0][1] && r[0] === dep.rows[0][0]));
});

// ════ 9. CSV BOM · 장부 검사 ════
test('점검9 CSV 3종(위생·근무시간·세무사 묶음): 맨 앞 UTF-8 BOM, ä ö ü ß € 그대로 · 모든 변경 뒤 장부 위조 검사 통과', async () => {
  const { own, mia, shopId } = await setup();
  // 여러 단계의 변경: Storno·현금 정정·직원 동작·대타 응답
  const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
  let st = normalize(stornoPurchase(cur.state, 'ing1', 'p1', { at: '2026-12-05T09:00:00Z', by: '루크' }));
  st.cash = correctCash(st.cash, { id: 'c9', day: '2026-12-02', at: '2026-12-03T08:00:00Z', by: '루크', countedCents: 46000, zCents: 98000 });
  assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: st })).status, 200);
  assert.equal((await mia.call('POST', `/api/shops/${shopId}/proposals`, { source: 'voice', intentType: 'stock', payload: { ingredientId: 'ing1', qty: 3, unit: 'kg' } }, { 'X-Client-Req-Id': 'req_audit009' })).status, 200);
  for (const kind of ['hygiene', 'hours', 'month']) {
    const r = await own.call('GET', `/api/shops/${shopId}/reports/${kind}?month=2026-12&format=csv`);
    assert.equal(r.status, 200, kind);
    assert.deepEqual([...r.bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], `${kind}: UTF-8 BOM`);
    assert.match(r.text, /Grüße Café/, `${kind}: 가게 이름 움라우트`);
  }
  const month = (await own.call('GET', `/api/shops/${shopId}/reports/month?month=2026-12&format=csv`)).text;
  assert.match(month, /Möhren/);
  assert.match(month, /Einkäufe/);
  const hyg = (await own.call('GET', `/api/shops/${shopId}/reports/hygiene?month=2026-12&format=csv`)).text;
  assert.match(hyg, /Kühlschrank Größe/);
  const v = (await own.call('GET', `/api/shops/${shopId}/ledger/verify`)).json;
  assert.equal(v.ok, true, JSON.stringify(v));
  assert.ok(v.count >= 3);
});

// ════ 10. 개발 모드 잠금 ════
test('점검10 개발 모드가 꺼지면 로그인·초대 어디에도 화면 링크가 없다', async () => {
  const { env, own, shopId } = await setup();
  env.DEV = undefined;
  const inv = await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'tom@example.de', name: 'Tom', memberKey: 'mb_tom' });
  assert.equal(inv.json.devLink, undefined);
  const c = client(env);
  const r = await c.call('POST', '/api/auth/request', { email: 'luke@example.de', devKey: DEVKEY });
  assert.equal(r.json.devLink, undefined);
  env.DEV = '0';
  assert.equal((await own.call('POST', `/api/shops/${shopId}/invites`, { email: 'ann@example.de', name: 'Ann', memberKey: 'mb_ann' })).json.devLink, undefined);
});

test('권한 위임: 화면에서 마케팅 담당을 켜면 서버 권한도 바뀐다 (리뷰가 직원 휴대폰에 감) · 끄면 다시 막힘', async () => {
  const { env, own, mia, shopId } = await setup();
  const put = async (marketing) => {
    const cur = (await own.call('GET', `/api/shops/${shopId}/state`)).json;
    const st = { ...cur.state, team: cur.state.team.map((m) => (m.id === 'mb_mia' ? { ...m, marketing } : m)), guestReviews: [{ id: 'gr1', at: '2026-12-10T10:00:00Z', source: 'google', rating: 2, text: 'Suppe war kalt', author: 'Gast', status: 'new' }] };
    assert.equal((await own.call('PUT', `/api/shops/${shopId}/state`, { baseVersion: cur.version, state: st })).status, 200);
  };
  const delegated = async () => JSON.parse((await env.DB.prepare("SELECT delegated FROM members WHERE shop_id = ? AND member_key = 'mb_mia'").bind(shopId).first()).delegated);
  await put(false);
  assert.deepEqual(await delegated(), []);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.guestReviews.length, 0);
  await put(true);
  assert.deepEqual(await delegated(), ['marketing']);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.guestReviews.length, 1);
  await put(false);
  assert.deepEqual(await delegated(), []);
  assert.equal((await mia.call('GET', `/api/shops/${shopId}/state`)).json.state.guestReviews.length, 0);
});
