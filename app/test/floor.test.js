// 6단계: 살아있는 3D 가게 지도 — 데이터 상한 · 사진 초안·폴백 · 상태 연결 · 배치 변경 브리핑 · 투영 계산
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import {
  normalizeFloorMap, defaultFloorMap, floorBytes, LIMITS, DEFAULT_H, ITEM_TYPES, TEMPLATE_KINDS, itemStatus, floorStatus,
  savePreset, removePreset, useAsActive, noticeDay, activePreset, newItem, guideFor,
} from '../src/floor/model.js';
import { floorPrompt, parseFloorDraft, photosToDraft, fallbackDraft, PHOTO_MAX } from '../src/floor/vision.js';
import { camera, project, unproject, buildScene, hitTest, chairsFor, baseOf } from '../src/floor/project.js';
import { openingBriefing } from '../src/advisor/baton.js';

const DAY = '2026-12-14';
const shop = (preset = 'restaurant') => { const s = emptyState(); s.settings.businessPreset = preset; return normalize(s); };

test('처음 열면 업종 기본 3D 공간 1개 (카페·식당·테이크아웃), 집 모드는 지도 없음', () => {
  for (const k of TEMPLATE_KINDS) {
    const s = shop(k);
    assert.equal(s.floorMap.presets.length, 1, k);
    assert.equal(s.floorMap.presets[0].name, '평소 배치');
    assert.deepEqual(s.floorMap.room, { width: 12, depth: 9, wallHeight: 2.8 });
    assert.ok(s.floorMap.presets[0].items.some((x) => x.type === 'fridge') && s.floorMap.presets[0].items.some((x) => x.type === 'table'), k);
    assert.ok(floorBytes(s.floorMap) < 6000, '기본 공간은 가볍게');
  }
  const home = emptyState(); home.profile.kind = 'home';
  assert.equal(normalize(home).floorMap, null);
  // 기기별 기본 높이로 진짜 입체감
  assert.deepEqual([DEFAULT_H.wall, DEFAULT_H.fridge, DEFAULT_H.storage, DEFAULT_H.counter, DEFAULT_H.sink, DEFAULT_H.table, DEFAULT_H.machine], [2.4, 2, 2, 0.9, 0.9, 0.75, 0.6]);
  const t = newItem('table', { width: 12, depth: 9 });
  assert.equal(t.h, 0.75); assert.equal(t.seats, 2);
});

test('normalize 상한: 좌표는 방 안, 높이·크기·회전·좌석 범위, 개수 상한, 지도 JSON ≤ 30KB', () => {
  const room = { width: 999, depth: -5, wallHeight: 50 };
  const huge = (i) => ({ id: `p${i}`, name: 'x'.repeat(80), items: Array.from({ length: 200 }, (_, j) => ({ id: `i${j}`, type: ITEM_TYPES[j % ITEM_TYPES.length], label: '가'.repeat(100), x: 1e9, y: -1e9, w: 999, d: 0, h: 99, rotation: -450, seats: 1000, guide: { summary: 's'.repeat(500), steps: Array(20).fill('단계'.repeat(60)) } })), flows: Array.from({ length: 30 }, (_, j) => ({ id: `f${j}`, kind: 'serving', points: Array.from({ length: 100 }, (__, k) => ({ x: k, y: -k })) })) });
  const fm = normalizeFloorMap({ room, activePresetId: 'p3', presets: Array.from({ length: 12 }, (_, i) => huge(i)) });
  assert.deepEqual(fm.room, { width: 40, depth: 3, wallHeight: 6 });
  assert.ok(fm.presets.length <= LIMITS.presets);
  assert.ok(floorBytes(fm) <= LIMITS.bytes, `${floorBytes(fm)} bytes`);
  assert.ok(fm.presets.some((p) => p.id === 'p3'), '지금 쓰는 배치는 남긴다');
  for (const p of fm.presets) {
    assert.ok(p.items.length <= LIMITS.items && p.flows.length <= LIMITS.flows);
    assert.ok(p.name.length <= 30);
    for (const it of p.items) {
      assert.ok(it.x >= 0 && it.x <= 40 && it.y >= 0 && it.y <= 3, '좌표는 방 안');
      assert.ok(it.h >= LIMITS.h[0] && it.h <= LIMITS.h[1]);
      assert.ok(it.w <= 40 && it.d >= LIMITS.size[0] && it.d <= 3);
      assert.ok(it.rotation >= 0 && it.rotation < 360);
      if (it.type === 'table') assert.ok(it.seats <= LIMITS.seats);
      assert.ok(it.label.length <= 30);
      if (it.guide) assert.ok(it.guide.steps.length <= 6 && it.guide.summary.length <= 160);
    }
    for (const f of p.flows) assert.ok(f.points.length <= LIMITS.points);
  }
  // 모르는 종류(사람 포함)·이상한 값은 버린다
  const odd = normalizeFloorMap({ presets: [{ id: 'a', items: [{ type: 'person', x: 1, y: 1 }, { type: 'staff' }, null, { type: 'fridge', x: 'a' }], flows: [{ kind: 'walk', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }, { kind: 'serving', points: [{ x: 1, y: 1 }] }] }] });
  assert.deepEqual(odd.presets[0].items.map((x) => x.type), ['fridge']);
  assert.equal(odd.presets[0].flows.length, 0);
  // 비어 있으면 기본 공간
  assert.equal(normalizeFloorMap({ presets: [] }, 'cafe').presets[0].id, 'fp_base');
});

test('지도에는 사람이 없다: 물건·동선·프리셋 어디에도 사람·위치 추적 필드가 없다', () => {
  const fm = shop().floorMap;
  const keys = new Set();
  const walk = (o) => { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { keys.add(k); walk(v); } };
  walk(fm);
  for (const bad of ['memberId', 'member', 'staff', 'person', 'actor', 'by', 'position', 'track', 'score']) assert.ok(!keys.has(bad), bad);
  assert.ok(!ITEM_TYPES.includes('person') && !ITEM_TYPES.includes('staff'));
});

test('사진 여러 장 → 3D 초안: 프롬프트는 fence로 가게 정보를 감싸고 사람을 빼라고 한다 · 답 파싱', () => {
  const s = shop('cafe');
  const pr = floorPrompt(s, 3);
  assert.match(pr, /«DATA:shop»/);
  assert.match(pr, /사진 수: 3/);
  assert.match(pr, /사람은 절대 넣지 않는다/);
  const raw = '```json\n{"room":{"width":10,"depth":7,"wallHeight":3},"items":[{"type":"fridge","label":"Kühlschrank","x":1,"y":6.5,"w":0.7,"d":0.7,"h":1.9},{"type":"table","x":3,"y":2,"seats":4,"rotation":90},{"type":"person","x":5,"y":5},{"type":"counter","x":"x"},{"type":"stove","x":4,"y":6.6,"rotation":45}]}\n```';
  const d = parseFloorDraft(raw);
  assert.deepEqual(d.room, { width: 10, depth: 7, wallHeight: 3 });
  assert.deepEqual(d.preset.items.map((x) => x.type), ['fridge', 'table', 'stove']);
  assert.equal(d.preset.items[0].h, 1.9);
  assert.deepEqual(d.preset.items[0].linkedEntity, { kind: 'hygiene' }); // 온도 상태와 연결
  assert.equal(d.preset.items[1].seats, 4);
  assert.equal(d.preset.items[1].rotation, 90);
  assert.equal(d.preset.items[2].rotation, 0); // 45° 같은 값은 0으로
  assert.equal(d.preset.items[2].h, DEFAULT_H.stove); // 높이가 없으면 기기 기본 높이
  assert.equal(d.source, 'photo');
  assert.throws(() => parseFloorDraft('사진이 흐려요'), (e) => e.code === 'bad-json');
  assert.throws(() => parseFloorDraft({ items: [{ type: 'person' }] }), (e) => e.code === 'empty');
});

test('사진 초안 폴백: AI 없음·실패·장수 초과 → 업종 기본 배치로 (멈추지 않음), 사진은 4장까지 보낸다', async () => {
  const s = shop('takeaway');
  const seen = [];
  const ok = { json: async (input, opts) => { seen.push(opts); return { room: { width: 8, depth: 6 }, items: [{ type: 'counter', x: 4, y: 3 }] }; } };
  const imgs = ['data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,BBB', 'data:image/jpeg;base64,CCC'];
  const d = await photosToDraft(s, imgs, ok);
  assert.equal(d.source, 'photo');
  assert.equal(seen[0].task, 'floor');
  assert.equal(seen[0].images.length, 3);
  assert.equal((await photosToDraft(s, imgs, null)).source, 'template');
  const boom = { json: async () => { throw Object.assign(new Error('ai'), { code: 'no-ai-key' }); } };
  const f = await photosToDraft(s, imgs, boom);
  assert.equal(f.source, 'template'); assert.equal(f.error, 'no-ai-key');
  assert.ok(f.preset.items.length > 0);
  const bad = { json: async () => ({ text: '모르겠어요' }) };
  assert.equal((await photosToDraft(s, imgs, bad)).error, 'bad-json');
  assert.equal((await photosToDraft(s, Array(PHOTO_MAX + 1).fill(imgs[0]), ok)).error, 'count');
  assert.equal(fallbackDraft(s).preset.name, '기본 배치에서 시작');
});

test('엔진 데이터 → 3D 상태: 냉장 ≤7°C·냉동 ≤-18°C 정상(초록)·이탈(빨강)·미기록(회색), 재고 품절(노랑), 어제 마감 메모 핀', () => {
  let s = shop('restaurant');
  const p = activePreset(s.floorMap);
  const fridge = p.items.find((x) => x.type === 'fridge');
  const freezer = p.items.find((x) => x.type === 'freezer');
  const store = p.items.find((x) => x.type === 'storage');
  const st0 = floorStatus(s, DAY);
  assert.equal(st0.items[fridge.id].ring, 'none');
  assert.equal(st0.items[freezer.id].ring, 'none');
  assert.equal(st0.items[store.id].badge, null);
  s = normalize({ ...s,
    hygiene: [
      { id: 'h1', at: '2026-12-14T07:10:00Z', by: 'Mia', device: '냉장고', kind: 'fridge', temp: 5 },
      { id: 'h2', at: '2026-12-14T07:11:00Z', by: 'Mia', device: '냉동고', kind: 'freezer', temp: -15 },
      { id: 'h3', at: '2026-12-13T07:11:00Z', by: 'Mia', device: '냉장고', kind: 'fridge', temp: 12 }, // 어제 것은 안 본다
    ],
    ingredients: [{ id: 'ing1', name: '바질', baseUnit: 'g', shopUnits: {}, purchases: [] }],
    stock: { ing1: { qty: 0, unit: 'g', at: '2026-12-13T21:00:00Z', by: 'Mia' } },
    handovers: { '2026-12-13': { notes: [{ id: 'n1', at: '2026-12-13T21:30:00Z', by: 'Jonas', role: 'staff', text: '냉동고 문이 잘 안 닫혀요', kind: 'equip' }, { id: 'n2', at: '2026-12-13T21:31:00Z', by: 'Jonas', text: '바질 품절', kind: 'out' }] } },
  });
  const st = floorStatus(s, DAY);
  assert.equal(st.items[fridge.id].ring, 'ok');
  assert.equal(st.items[fridge.id].temp.value, 5);
  assert.equal(st.items[freezer.id].ring, 'alert'); // -15 > -18
  assert.equal(st.items[store.id].badge, 'out');
  assert.deepEqual(st.items[store.id].stock, [{ name: '바질', level: 'out' }]);
  assert.deepEqual(st.items[freezer.id].pins.map((x) => x.text), ['냉동고 문이 잘 안 닫혀요']);
  assert.deepEqual(st.items[fridge.id].pins, []);
  assert.deepEqual(st.counts, { ok: 1, alert: 1, none: 0, stock: 1, pins: 1 });
  // 7.0°C는 정상 (경계 포함), 7.5°C는 이탈 — 같은 엔진 기준(tempOk)
  const edge = (t) => itemStatus(normalize({ ...s, hygiene: [{ id: 'e', at: '2026-12-14T08:00:00Z', device: '냉장고', kind: 'fridge', temp: t }] }), fridge, DAY, p).ring;
  assert.equal(edge(7), 'ok'); assert.equal(edge(7.5), 'alert');
  // 1분 가이드: 따로 적지 않으면 종류별 기본
  assert.match(guideFor(fridge).summary, /7°C/);
});

test('배치 저장 → 다음 오픈 브리핑에 "가게 배치/동선이 변경되었습니다(프리셋명)" (사장·직원 모두, 그날만)', () => {
  const s0 = shop('cafe');
  const draft = JSON.parse(JSON.stringify(activePreset(s0.floorMap)));
  draft.items.find((x) => x.type === 'table').x = 6;
  const at = new Date('2026-12-13T20:00:00Z'); // 베를린 21:00 → 내일(14일) 오픈
  const s1 = normalize(savePreset(s0, draft, { asNew: true, name: '12명 단체석', notify: true, at }));
  assert.equal(s1.floorMap.presets.length, 2);
  assert.equal(activePreset(s1.floorMap).name, '12명 단체석');
  assert.deepEqual(s1.floorMap.notice, { day: '2026-12-14', presetName: '12명 단체석', at: at.toISOString() });
  const text = '가게 배치/동선이 변경되었습니다(12명 단체석). 3D 지도를 확인하세요.';
  assert.equal(openingBriefing(s1, '2026-12-14', { role: 'owner' }).layout.text, text);
  assert.equal(openingBriefing(s1, '2026-12-14', { role: 'staff', name: 'Mia' }).layout.text, text);
  assert.equal(openingBriefing(s1, '2026-12-15', { role: 'owner' }).layout, null);
  // 알림을 고르지 않으면 브리핑에 없음
  const s2 = normalize(savePreset(s0, draft, { notify: false, at }));
  assert.equal(openingBriefing(s2, '2026-12-14', { role: 'owner' }).layout, null);
  // 새벽 5시 전 저장은 그날 오픈
  assert.equal(noticeDay(new Date('2026-12-14T02:30:00Z')), '2026-12-14');
  assert.equal(noticeDay(new Date('2027-07-01T20:00:00Z')), '2027-07-02');
  // 프리셋 전환·지우기 (마지막 하나는 못 지운다)
  const s3 = normalize(useAsActive(s1, 'fp_base'));
  assert.equal(s3.floorMap.activePresetId, 'fp_base');
  assert.equal(normalize(removePreset(s0, 'fp_base')).floorMap.presets.length, 1);
  // 프리셋 6개 상한
  let s4 = s0;
  for (let i = 0; i < 5; i += 1) s4 = normalize(savePreset(s4, draft, { asNew: true, name: `p${i}` }));
  assert.throws(() => savePreset(s4, draft, { asNew: true, name: 'x' }), (e) => e.code === 'presets');
});

test('3D 투영: 바닥 역투영은 투영의 역 (어느 각도든) · 누른 블록 판정 · 의자 · 조리대 위 머신', () => {
  const room = { width: 12, depth: 9 };
  for (const [yaw, pitch, zoom] of [[-28, 52, 1], [140, 25, 2], [0, 88, 0.7], [270, 40, 3]]) {
    const cam = camera({ yaw, pitch, zoom, w: 390, h: 480, room });
    for (const pt of [[0.5, 0.5], [6, 4.5], [11.5, 8.5]]) {
      const s = project(cam, [...pt, 0]);
      const back = unproject(cam, s.x, s.y);
      assert.ok(Math.abs(back.x - pt[0]) < 1e-6 && Math.abs(back.y - pt[1]) < 1e-6, `${yaw}/${pitch}`);
    }
  }
  // 줌은 실제로 크게 보인다
  const span = (z) => { const c = camera({ zoom: z, w: 390, h: 480, room }); const a = project(c, [0, 0, 0]); const b = project(c, [12, 0, 0]); return Math.hypot(a.x - b.x, a.y - b.y); };
  assert.ok(span(2) > span(1) * 1.5);
  const items = [
    { id: 't', type: 'table', x: 3, y: 2, w: 1.2, d: 0.8, h: 0.75, rotation: 0, seats: 4 },
    { id: 'c', type: 'counter', x: 8, y: 7, w: 2, d: 0.7, h: 0.9, rotation: 0 },
    { id: 'm', type: 'machine', x: 8, y: 7, w: 0.6, d: 0.5, h: 0.6, rotation: 0 },
  ];
  assert.equal(chairsFor(items[0]).length, 4);
  assert.equal(chairsFor({ ...items[0], seats: 0 }).length, 0);
  assert.equal(baseOf(items[2], items), 0.9);
  const cam = camera({ w: 390, h: 480, room });
  const scene = buildScene(cam, items);
  const top = scene.find((b) => b.it.id === 't').faces.find((f) => f.kind === 'top');
  const cx = top.pts.reduce((a, q) => a + q.x, 0) / 4; const cy = top.pts.reduce((a, q) => a + q.y, 0) / 4;
  assert.equal(hitTest(scene, cx, cy), 't');
  assert.equal(hitTest(scene, 2, 2), null);
  // 먼 것부터 그린다
  for (let i = 1; i < scene.length; i += 1) assert.ok(scene[i - 1].depth >= scene[i].depth);
});

test('핀치 줌은 지도 안에서만: 캔버스·무대 touch-action:none + iPhone gesture 이벤트 막기', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.fl3-cv\{[^}]*touch-action:none/);
  assert.match(css, /\.fl3-stage\{touch-action:none;overscroll-behavior:contain\}/);
  const js = readFileSync(new URL('../src/ui/views/floor.js', import.meta.url), 'utf8');
  assert.match(js, /<canvas class="fl3-cv" style="touch-action:none"/);
  assert.match(js, /'gesturestart', 'gesturechange', 'gestureend'/);
  assert.match(js, /addEventListener\('touchmove', stopTouch, \{ passive: false \}\)/);
});

test('보기 ↔ 시뮬레이션 전환: 바꾼 뒤 보기로 갔다가 다시 시뮬레이션을 눌러도 들어간다 (고치던 초안 그대로), 안 바꾼 초안은 버린다', async () => {
  const { switchMode } = await import('../src/floor/model.js');
  let made = 0;
  const fresh = () => { made += 1; return { preset: { id: 'fp_base', items: [], flows: [] }, room: {}, changed: false }; };
  let st = { mode: 'view', draft: null, sel: '', drawing: null, sheetId: '' };
  st = switchMode(st, 'sim', fresh); assert.equal(st.mode, 'sim'); assert.equal(made, 1);
  st = switchMode(st, 'view', fresh); assert.equal(st.mode, 'view'); assert.equal(st.draft, null); // 안 바꿈 → 버림
  st = switchMode(st, 'sim', fresh); assert.equal(st.mode, 'sim'); assert.equal(made, 2);
  st.draft.changed = true; st.draft.preset.items.push({ id: 'x' }); st.sel = 'x'; st.drawing = { kind: 'serving', points: [] };
  for (let i = 0; i < 5; i += 1) {
    st = switchMode(st, 'view', fresh); assert.equal(st.mode, 'view'); assert.ok(st.draft.changed);
    assert.equal(st.sel, ''); assert.equal(st.drawing, null);
    st = switchMode(st, 'sim', fresh); assert.equal(st.mode, 'sim', `${i}번째 다시 시뮬레이션`);
    assert.equal(st.draft.preset.items.length, 1); // 고치던 것 그대로
  }
  assert.equal(made, 2); // 초안을 새로 만들어 덮지 않는다
});

test('3D 지도 사진 하루 한도에 걸리면: 멈추지 않고 기본 배치 초안 + 이유 코드', async () => {
  const s = shop('cafe');
  const limited = { json: async () => { throw Object.assign(new Error('ai'), { code: 'floor-limit' }); } };
  const d = await photosToDraft(s, ['data:image/jpeg;base64,AAA'], limited);
  assert.equal(d.source, 'template');
  assert.equal(d.error, 'floor-limit');
  assert.ok(d.preset.items.length > 0);
});

test('최대 화면 옆 패널: 지도 가운데를 가려지지 않는 구간으로 옮기고, 그 구간 안에서 역투영도 맞다', () => {
  const room = { width: 12, depth: 9 };
  const full = camera({ w: 1180, h: 820, room });
  const side = camera({ w: 1180, h: 820, room, right: 720 });
  assert.equal(full.cx, 590); assert.equal(side.cx, 360);
  const mid = project(side, [6, 4.5, 0]);
  assert.ok(mid.x < 720 && Math.abs(mid.x - 360) < 40, `${mid.x}`);
  for (const c of [[0, 0], [12, 0], [12, 9], [0, 9]]) assert.ok(project(side, [...c, 0]).x < 740, '방 전체가 패널 왼쪽에');
  const back = unproject(side, mid.x, mid.y);
  assert.ok(Math.abs(back.x - 6) < 1e-6 && Math.abs(back.y - 4.5) < 1e-6);
});

test('최대 화면: 버튼·문서 전체 전체화면(다시 그려도 안 풀림)·ESC·화면 이동 시 끝내기·아이폰 대체', async () => {
  const { readFileSync } = await import('node:fs');
  const js = readFileSync(new URL('../src/ui/views/floor.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/ui/styles.css', import.meta.url), 'utf8');
  assert.match(js, /data-fl="full"/);
  assert.match(js, /const el = document\.documentElement;/); // 지도 요소가 아니라 문서 전체
  assert.match(js, /el\.requestFullscreen \|\| el\.webkitRequestFullscreen/);
  assert.match(js, /'fullscreenchange', onFsChange/);
  assert.match(js, /e\.key === 'Escape'/);
  assert.match(js, /startsWith\('#floor'\) && st\.full\) exitFull\(\)/);
  assert.match(css, /\.fl3--full\{position:fixed;inset:0;z-index:45/); // 브라우저 전체화면이 없어도 (아이폰) 화면을 가득
  assert.match(css, /height:100dvh/);
  assert.match(css, /@media \(min-width:760px\)\{\.fl3--full \.fl3-panel/);
});

// ════════ 지도 연동 · 실제 크기 · 사람 모형 ════════
test('보관 위치: 냉장고를 누르면 그 안의 재료와 남은 양·떨어짐·적음 · 배지는 그 칸 재료 기준 · 한 재료는 한 곳에만', async () => {
  const { setContents, whereIs } = await import('../src/floor/model.js');
  let s = shop('restaurant');
  s = normalize({ ...s,
    ingredients: [{ id: 'ing_milk', name: '우유', baseUnit: 'ml', shopUnits: {}, purchases: [] }, { id: 'ing_basil', name: '바질', baseUnit: 'g', shopUnits: {}, purchases: [] }, { id: 'ing_rice', name: '쌀', baseUnit: 'g', shopUnits: {}, purchases: [] }],
    stock: { ing_milk: { qty: 2000, unit: 'ml', at: '2026-12-14T08:00:00Z', by: 'Mia' }, ing_basil: { qty: 0, unit: 'g', at: '2026-12-14T08:00:00Z', by: 'Mia' } } });
  const p = activePreset(s.floorMap);
  const fridge = p.items.find((x) => x.type === 'fridge');
  const store = p.items.find((x) => x.type === 'storage');
  s = normalize(setContents(s, p.id, fridge.id, ['ing_milk', 'ing_basil', 'nope']));
  s = normalize(setContents(s, p.id, store.id, ['ing_rice', 'ing_basil'])); // 바질을 창고로 옮김
  const p2 = activePreset(s.floorMap);
  assert.deepEqual(p2.items.find((x) => x.id === fridge.id).contents, ['ing_milk']);
  assert.deepEqual(p2.items.find((x) => x.id === store.id).contents, ['ing_rice', 'ing_basil']);
  assert.equal(whereIs(s, 'ing_basil').label, '창고 선반');
  const st = floorStatus(s, DAY);
  assert.deepEqual(st.items[fridge.id].contents.map((c) => [c.name, c.qty, c.level]), [['우유', 2000, 'ok']]);
  assert.equal(st.items[fridge.id].badge, null); // 냉장고 안 재료는 괜찮음
  assert.deepEqual(st.items[store.id].contents.map((c) => [c.name, c.level]), [['쌀', 'unknown'], ['바질', 'out']]);
  assert.equal(st.items[store.id].badge, 'out');
  // 테이블·벽에는 재료를 둘 수 없다
  const t = p2.items.find((x) => x.type === 'table');
  assert.equal(activePreset(normalize(setContents(s, p.id, t.id, ['ing_milk'])).floorMap).items.find((x) => x.id === t.id).contents, undefined);
});

test('블록에서 바로 온도 기록: 위생 기록에 그대로 (엔진 기준 판정) · 7일 기록 · 직원은 hygiene.add 동작으로', async () => {
  const { recordTemp, tempHistory } = await import('../src/floor/model.js');
  const { diffToOps } = await import('../src/store/api.js');
  const s0 = shop('cafe');
  const fridge = activePreset(s0.floorMap).items.find((x) => x.type === 'fridge');
  const freezer = activePreset(s0.floorMap).items.find((x) => x.type === 'freezer');
  const s1 = recordTemp(s0, fridge, '6.5', { name: 'Mia' }, '2026-12-14T07:00:00.000Z');
  const row = s1.hygiene.at(-1);
  assert.deepEqual([row.device, row.kind, row.temp, row.ok, row.by, row.context], ['냉장고', 'fridge', 6.5, true, 'Mia', 'map']);
  const s2 = recordTemp(s1, freezer, -12, { name: 'Mia' }, '2026-12-14T07:01:00.000Z');
  assert.equal(s2.hygiene.at(-1).ok, false);
  assert.throws(() => recordTemp(s0, fridge, 'abc', {}), (e) => e.code === 'temp');
  assert.throws(() => recordTemp(s0, fridge, 99, {}), (e) => e.code === 'temp');
  assert.throws(() => recordTemp(s0, activePreset(s0.floorMap).items.find((x) => x.type === 'table'), 4, {}), (e) => e.code === 'temp');
  const st = floorStatus(normalize(s2), DAY);
  assert.equal(st.items[fridge.id].ring, 'ok'); assert.equal(st.items[freezer.id].ring, 'alert');
  const h = tempHistory(normalize(s2), fridge, DAY, 7);
  assert.equal(h.length, 7); assert.equal(h.at(-1).temp, 6.5); assert.equal(h[0].temp, null);
  const { ops } = diffToOps(s0, s2, 'mb_mia');
  assert.deepEqual(ops.map((o) => o.type), ['hygiene.add', 'hygiene.add']);
  assert.equal(ops[1].args.kind, 'freezer');
});

test('블록에서 바로 설비 메모: 오늘 바통 메모로 (이름이 앞에) → 오늘 남김 표시, 다음 날 📌 · 직원은 handover.add 동작', async () => {
  const { equipNote } = await import('../src/floor/model.js');
  const { diffToOps } = await import('../src/store/api.js');
  const s0 = shop('cafe');
  const m = activePreset(s0.floorMap).items.find((x) => x.label === '커피머신');
  const s1 = normalize(equipNote(s0, m, '고장·이상', DAY, { name: 'Mia', role: 'staff' }));
  const n = s1.handovers[DAY].notes.at(-1);
  assert.equal(n.text, '커피머신: 고장·이상'); assert.equal(n.kind, 'equip');
  assert.deepEqual(floorStatus(s1, DAY).items[m.id].today.map((x) => x.text), ['커피머신: 고장·이상']);
  assert.deepEqual(floorStatus(s1, '2026-12-15').items[m.id].pins.map((x) => x.text), ['커피머신: 고장·이상']);
  assert.equal(equipNote(s0, m, '   ', DAY, {}), s0); // 빈 글은 아무것도 안 남김
  assert.deepEqual(diffToOps(s0, s1, 'mb_mia').ops.map((o) => o.type), ['handover.add']);
});

test('실제 크기: qm·가로·세로·Raumhöhe · qm로 넣으면 비율을 지켜 맞춘다 · 상한', async () => {
  const { areaQm, roomFromQm, normalizeRoom } = await import('../src/floor/model.js');
  assert.equal(areaQm({ width: 12, depth: 9 }), 108);
  const r = roomFromQm({ width: 12, depth: 9, wallHeight: 3.2 }, 150);
  assert.ok(Math.abs(r.width * r.depth - 150) < 0.2, `${r.width * r.depth}`);
  assert.ok(Math.abs(r.width / r.depth - 12 / 9) < 0.01);
  assert.equal(r.wallHeight, 3.2);
  assert.deepEqual(roomFromQm({ width: 4, depth: 4, wallHeight: 3 }, 1e9), { width: 40, depth: 40, wallHeight: 3 });
  assert.deepEqual(normalizeRoom({ width: 7.35, depth: 5.2, wallHeight: 3.45 }), { width: 7.35, depth: 5.2, wallHeight: 3.45 });
});

test('사람 모형: 익명 역할만 (이름·직원 연결 칸 없음) · 12명까지 · 없는 동선은 떼어 냄 · 동선 따라 걷는 위치', async () => {
  const { normalizeFloorMap, FIGURE_ROLES, newFigure } = await import('../src/floor/model.js');
  const { posOnFlow } = await import('../src/floor/project.js');
  const fm = normalizeFloorMap({ presets: [{ id: 'p', items: [{ type: 'table', x: 2, y: 2 }], flows: [{ id: 'f1', kind: 'serving', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }] }],
    figures: [
      { id: 'a', role: 'server', x: 1, y: 1, flowId: 'f1', name: 'Mia', memberId: 'mb_mia', at: '2026-12-14T10:00:00Z' },
      { id: 'b', role: 'cook', x: 99, y: -3, flowId: 'gone' },
      { id: 'c', role: 'manager', x: 1, y: 1 },
      ...Array.from({ length: 20 }, (_, i) => ({ id: `z${i}`, role: 'guest', x: 1, y: 1 })),
    ] }] });
  const figs = fm.presets[0].figures;
  assert.equal(figs.length, 12);
  assert.deepEqual(figs[0], { id: 'a', role: 'server', x: 1, y: 1, rotation: 0, flowId: 'f1' }); // 이름·직원 id·시각은 버림
  assert.deepEqual([figs[1].x, figs[1].y, figs[1].flowId], [12, 0, undefined]);
  assert.ok(figs.every((f) => FIGURE_ROLES.includes(f.role)));
  for (const f of figs) for (const k of Object.keys(f)) assert.ok(['id', 'role', 'x', 'y', 'rotation', 'flowId'].includes(k), k);
  assert.equal(newFigure('cook', { width: 12, depth: 9 }).role, 'cook');
  const flow = fm.presets[0].flows[0];
  assert.deepEqual(posOnFlow(flow, 0), { x: 0, y: 0, rotation: 90 });
  const mid = posOnFlow(flow, 1000 * 2 / 1.1); // 2 m 지점
  assert.ok(Math.abs(mid.x - 2) < 1e-9);
  const back = posOnFlow(flow, 1000 * 6 / 1.1); // 4 m 끝에서 돌아와 2 m
  assert.ok(Math.abs(back.x - 2) < 1e-9); assert.equal(back.rotation, 270);
  // 지도 30KB 상한 안 (모형·재료 포함 꽉 채워도)
  assert.ok(floorBytes(fm) <= LIMITS.bytes);
});

test('가게 신문 홈 카드: 우리 업종 헤드라인과 기사 수 (업종 + 공통)', async () => {
  const { readFileSync } = await import('node:fs');
  const js = readFileSync(new URL('../src/ui/views/v6.js', import.meta.url), 'utf8');
  assert.match(js, /\(t\.cats \|\| \{\}\)\[ctx\.state\.profile\.category\]/);
  assert.ok(!/\(t\.items \|\| \[\]\)/.test(js), '없는 t.items를 읽지 않는다');
  const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  assert.match(app, /\/api\/shared\?path=/); // 웹앱도 공유 자료를 읽는다
  assert.match(app, /loadTrends\(shared\);\n  loadAuthorities\(shared\);\n  loadRuleUpdates\(shared\);/);
});
