// 3D 가게 지도 — 모양(데이터 구조·상한·업종 기본 공간)만. 다른 엔진을 읽지 않아 store/schema.js가 바로 쓴다.
// 좌표: 미터. x = 입구 쪽에서 볼 때 왼쪽→오른쪽, y = 입구(0) → 안쪽 벽(depth). 물건의 x,y는 바닥에서 본 '가운데'.
// 지도에는 공간·설비·창고·테이블·동선만. 사람(직원)의 위치·이동·성과 필드는 없다.
export const ITEM_TYPES = ['table', 'fridge', 'freezer', 'counter', 'stove', 'sink', 'machine', 'storage', 'wall'];
export const FLOW_KINDS = ['serving', 'clearing', 'kitchen'];
// 기기별 기본 높이(m): 입체감의 기준
export const DEFAULT_H = { wall: 2.4, fridge: 2.0, freezer: 2.0, storage: 2.0, counter: 0.9, stove: 0.9, sink: 0.9, table: 0.75, machine: 0.6 };
// 처음 놓을 때의 바닥 크기(m)
export const DEFAULT_SIZE = { wall: [3, 0.15], fridge: [0.8, 0.75], freezer: [0.8, 0.75], storage: [1.2, 0.5], counter: [2, 0.7], stove: [1.2, 0.7], sink: [1, 0.6], table: [0.8, 0.8], machine: [0.7, 0.55] };
export const TYPE_KO = { table: '테이블', fridge: '냉장고', freezer: '냉동고', counter: '조리대', stove: '화구·오븐', sink: '싱크대', machine: '머신', storage: '창고·선반', wall: '벽' };
export const TYPE_DE = { table: 'Tisch', fridge: 'Kühlschrank', freezer: 'Tiefkühler', counter: 'Arbeitsfläche', stove: 'Herd · Ofen', sink: 'Spüle', machine: 'Maschine', storage: 'Lager · Regal', wall: 'Wand' };
export const FLOW_KO = { serving: '서빙', clearing: '퇴식', kitchen: '주방' };
export const LIMITS = { presets: 6, items: 60, flows: 8, points: 24, figures: 12, contents: 40, bytes: 30000, room: [3, 40], wallHeight: [2, 6], h: [0.05, 4], size: [0.1, 40], seats: 40 };
// 보관 위치: 이 블록 안에 있는 재료 (재료 id 목록). 냉장고·냉동고·창고·조리대에만
export const HOLDS = ['fridge', 'freezer', 'storage', 'counter'];
// 사람 모형: 구상·이미지 트레이닝용 '익명' 모형. 실제 직원과 연결하는 칸(이름·직원 id·시각)은 없다. 역할만.
export const FIGURE_ROLES = ['server', 'cook', 'guest', 'runner'];
export const FIGURE_KO = { server: '서빙', cook: '주방', guest: '손님', runner: '퇴식·러너' };
export const FIGURE_DE = { server: 'Service', cook: 'Küche', guest: 'Gast', runner: 'Abräumen' };
export const FIGURE_H = 1.75; // 사람 키 (m): 공간 크기를 실감하는 기준
export const DEFAULT_ROOM = { width: 12, depth: 9, wallHeight: 2.8 };

const r2 = (v) => Math.round(v * 100) / 100;
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const str = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, n) : '');
const ID = /^[A-Za-z0-9_-]{1,40}$/;
let seq = 0;
export const newFloorId = (p = 'fi') => `${p}_${Date.now().toString(36)}${(seq += 1).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function normalizeRoom(r) {
  const o = r && typeof r === 'object' ? r : {};
  return {
    width: r2(clamp(num(o.width, DEFAULT_ROOM.width), ...LIMITS.room)),
    depth: r2(clamp(num(o.depth, DEFAULT_ROOM.depth), ...LIMITS.room)),
    wallHeight: r2(clamp(num(o.wallHeight, DEFAULT_ROOM.wallHeight), ...LIMITS.wallHeight)),
  };
}

export function normalizeItem(it, room, i = 0) {
  if (!it || typeof it !== 'object' || !ITEM_TYPES.includes(it.type)) return null;
  const [dw, dd] = DEFAULT_SIZE[it.type];
  const w = r2(clamp(num(it.w, dw), LIMITS.size[0], room.width));
  const d = r2(clamp(num(it.d, dd), LIMITS.size[0], room.depth));
  const out = {
    id: ID.test(it.id || '') ? it.id : `fi_${i}`,
    type: it.type,
    label: str(it.label, 30) || TYPE_KO[it.type],
    x: r2(clamp(num(it.x, room.width / 2), 0, room.width)),
    y: r2(clamp(num(it.y, room.depth / 2), 0, room.depth)),
    w, d,
    h: r2(clamp(num(it.h, DEFAULT_H[it.type]), ...LIMITS.h)),
    rotation: ((Math.round(num(it.rotation, 0)) % 360) + 360) % 360,
  };
  if (it.type === 'table') out.seats = Math.round(clamp(num(it.seats, 2), 0, LIMITS.seats));
  const le = it.linkedEntity;
  if (le && typeof le === 'object' && ['hygiene', 'stock', 'rhythm'].includes(le.kind)) out.linkedEntity = { kind: le.kind, ...(str(le.refId, 40) ? { refId: str(le.refId, 40) } : {}) };
  if (HOLDS.includes(it.type) && Array.isArray(it.contents)) {
    const ids = [...new Set(it.contents.filter((x) => typeof x === 'string' && ID.test(x)))].slice(0, LIMITS.contents);
    if (ids.length) out.contents = ids;
  }
  const g = it.guide;
  if (g && typeof g === 'object' && (str(g.summary, 160) || (Array.isArray(g.steps) && g.steps.length))) {
    out.guide = { summary: str(g.summary, 160), steps: (Array.isArray(g.steps) ? g.steps : []).map((x) => str(x, 80)).filter(Boolean).slice(0, 6) };
  }
  return out;
}

function normalizeFlow(f, room, i = 0) {
  if (!f || typeof f !== 'object' || !FLOW_KINDS.includes(f.kind)) return null;
  const points = (Array.isArray(f.points) ? f.points : []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
    .slice(0, LIMITS.points).map((p) => ({ x: r2(clamp(p.x, 0, room.width)), y: r2(clamp(p.y, 0, room.depth)) }));
  if (points.length < 2) return null;
  return { id: ID.test(f.id || '') ? f.id : `fl_${i}`, kind: f.kind, label: str(f.label, 30) || FLOW_KO[f.kind], points };
}

export function normalizeFigure(f, room, i = 0) {
  if (!f || typeof f !== 'object' || !FIGURE_ROLES.includes(f.role)) return null;
  return {
    id: ID.test(f.id || '') ? f.id : `fg_${i}`,
    role: f.role,
    x: r2(clamp(num(f.x, room.width / 2), 0, room.width)),
    y: r2(clamp(num(f.y, room.depth / 2), 0, room.depth)),
    rotation: ((Math.round(num(f.rotation, 0)) % 360) + 360) % 360,
    ...(typeof f.flowId === 'string' && ID.test(f.flowId) ? { flowId: f.flowId } : {}),
  };
}

export function normalizePreset(p, room, i = 0) {
  if (!p || typeof p !== 'object') return null;
  const seen = new Set();
  const uniq = (x) => { if (!x || seen.has(x.id)) return null; seen.add(x.id); return x; };
  return {
    id: ID.test(p.id || '') ? p.id : `fp_${i}`,
    name: str(p.name, 30) || `배치 ${i + 1}`,
    items: (Array.isArray(p.items) ? p.items : []).slice(0, LIMITS.items).map((x, j) => uniq(normalizeItem(x, room, j))).filter(Boolean),
    flows: (Array.isArray(p.flows) ? p.flows : []).slice(0, LIMITS.flows).map((x, j) => uniq(normalizeFlow(x, room, j))).filter(Boolean),
    figures: (Array.isArray(p.figures) ? p.figures : []).slice(0, LIMITS.figures * 4).map((x, j) => uniq(normalizeFigure(x, room, j))).filter(Boolean).slice(0, LIMITS.figures),
  };
}

export const floorBytes = (fm) => new TextEncoder().encode(JSON.stringify(fm)).length;

// state.floorMap 정리. 비어 있으면 업종에 맞는 기본 공간 1개를 깐다 (집 모드는 지도 없음)
export function normalizeFloorMap(raw, businessPreset = 'restaurant', kind = 'shop') {
  if (kind === 'home') return null;
  const o = raw && typeof raw === 'object' ? raw : {};
  const room = normalizeRoom(o.room);
  const ids = new Set();
  let presets = (Array.isArray(o.presets) ? o.presets : []).slice(0, LIMITS.presets).map((p, i) => normalizePreset(p, room, i))
    .filter((p) => p && !ids.has(p.id) && ids.add(p.id));
  if (!presets.length) return defaultFloorMap(businessPreset);
  let active = presets.some((p) => p.id === o.activePresetId) ? o.activePresetId : presets[0].id;
  presets = presets.map((p) => ({ ...p, figures: p.figures.map((f) => (f.flowId && !p.flows.some((x) => x.id === f.flowId) ? (({ flowId, ...rest }) => rest)(f) : f)) }));
  const n = o.notice && typeof o.notice === 'object' ? o.notice : null;
  const notice = n && /^\d{4}-\d{2}-\d{2}$/.test(n.day || '') ? { day: n.day, presetName: str(n.presetName, 30), at: str(n.at, 30) } : null;
  let fm = { room, activePresetId: active, presets, notice };
  // 30KB 상한: 쓰지 않는 프리셋부터, 그래도 넘치면 뒤쪽 물건부터 덜어 낸다
  while (floorBytes(fm) > LIMITS.bytes) {
    const spare = [...presets].reverse().find((p) => p.id !== active);
    if (spare) presets = presets.filter((p) => p !== spare);
    else presets = presets.map((p) => (p.items.length ? { ...p, items: p.items.slice(0, -1) } : { ...p, flows: p.flows.slice(0, -1) }));
    active = presets.some((p) => p.id === active) ? active : presets[0].id;
    fm = { room, activePresetId: active, presets, notice };
  }
  return fm;
}

// ── 업종별 기본 공간 (12 × 9 m) ──
const it = (id, type, label, x, y, w, d, extra = {}) => ({ id, type, label, x, y, w, d, h: DEFAULT_H[type], rotation: 0, ...extra });
const tbl = (id, x, y, seats, w = 0.75, d = 0.75) => it(id, 'table', `테이블 ${id.replace(/\D/g, '')}`, x, y, w, d, { seats });
const fridge = (id, label, x, y) => it(id, 'fridge', label, x, y, 0.8, 0.75, { linkedEntity: { kind: 'hygiene' } });
const freezer = (id, label, x, y) => it(id, 'freezer', label, x, y, 0.8, 0.75, { linkedEntity: { kind: 'hygiene' } });
const storage = (id, x, y) => it(id, 'storage', '창고 선반', x, y, 1.4, 0.5, { linkedEntity: { kind: 'stock' } });
const TEMPLATES = {
  cafe: {
    items: [
      it('w1', 'wall', '주방 벽', 9.5, 5.6, 5, 0.15),
      it('c1', 'counter', '바 카운터', 4.2, 5.6, 3.6, 0.7, { h: 1.05 }),
      it('c2', 'counter', '뒤 작업대', 3.6, 7.2, 3.2, 0.6),
      it('m1', 'machine', '커피머신', 3, 7.2, 0.75, 0.55),
      it('m2', 'machine', '그라인더', 4.1, 7.2, 0.35, 0.4, { h: 0.5 }),
      fridge('f1', '냉장고', 0.6, 8.4),
      freezer('z1', '냉동고', 1.5, 8.4),
      it('k1', 'stove', '오븐', 8.4, 8.5, 1.2, 0.7),
      it('s1', 'sink', '싱크대', 6.6, 8.6, 1.2, 0.6),
      storage('r1', 11, 8.5),
      tbl('t1', 1.4, 1.4, 2), tbl('t2', 3.6, 1.4, 2), tbl('t3', 5.8, 1.4, 2), tbl('t4', 8, 1.4, 2),
      tbl('t5', 1.4, 3.6, 2), tbl('t6', 3.6, 3.6, 2), tbl('t7', 8.6, 3.6, 4, 1.2, 0.8), tbl('t8', 10.8, 2, 4, 0.8, 1.2),
    ],
    flows: [
      { id: 'fs1', kind: 'serving', label: '서빙', points: [{ x: 4.2, y: 4.9 }, { x: 4.6, y: 2.6 }, { x: 7.8, y: 2.6 }, { x: 8.6, y: 3 }] },
      { id: 'fc1', kind: 'clearing', label: '퇴식', points: [{ x: 8, y: 2.1 }, { x: 6.5, y: 4.4 }, { x: 6.5, y: 7.6 }, { x: 6.6, y: 8.1 }] },
    ],
  },
  restaurant: {
    items: [
      it('w1', 'wall', '주방 벽', 3.4, 5.8, 6.8, 0.15),
      it('w2', 'wall', '주방 벽', 10.6, 5.8, 2.8, 0.15),
      it('c1', 'counter', '패스(내보내는 곳)', 8, 5.8, 2.2, 0.6, { h: 1.05 }),
      it('k1', 'stove', '화구', 2.4, 8.5, 2.4, 0.8),
      it('k2', 'stove', '오븐', 4.4, 8.5, 1, 0.8),
      it('c2', 'counter', '조리대', 3.4, 7, 3.4, 0.7),
      fridge('f1', '냉장고', 0.5, 6.9),
      freezer('z1', '냉동고', 0.5, 7.9),
      it('s1', 'sink', '싱크대', 7.2, 8.6, 1.4, 0.6),
      it('m1', 'machine', '식기세척기', 8.6, 8.6, 0.7, 0.6, { h: 0.85 }),
      storage('r1', 11.2, 8.5),
      tbl('t1', 1.3, 1.4, 4, 1.2, 0.8), tbl('t2', 3.8, 1.4, 4, 1.2, 0.8), tbl('t3', 6.3, 1.4, 4, 1.2, 0.8), tbl('t4', 8.8, 1.4, 4, 1.2, 0.8),
      tbl('t5', 1.3, 3.8, 2), tbl('t6', 3.8, 3.8, 4, 1.2, 0.8), tbl('t7', 6.3, 3.8, 4, 1.2, 0.8), tbl('t8', 10.8, 3, 6, 0.9, 1.8),
    ],
    flows: [
      { id: 'fs1', kind: 'serving', label: '서빙', points: [{ x: 8, y: 5.2 }, { x: 7.6, y: 2.7 }, { x: 4.5, y: 2.7 }, { x: 3.8, y: 3.2 }] },
      { id: 'fc1', kind: 'clearing', label: '퇴식', points: [{ x: 6.3, y: 2.2 }, { x: 9.4, y: 4.6 }, { x: 9.4, y: 7.6 }, { x: 8.6, y: 8.1 }] },
      { id: 'fk1', kind: 'kitchen', label: '주방', points: [{ x: 0.9, y: 7.4 }, { x: 2.4, y: 7.8 }, { x: 6.4, y: 6.6 }, { x: 7.6, y: 6.2 }] },
    ],
  },
  takeaway: {
    items: [
      it('w1', 'wall', '주방 벽', 9, 5, 6, 0.15),
      it('c1', 'counter', '주문·픽업 카운터', 3.6, 4.4, 5, 0.7, { h: 1.05 }),
      it('m1', 'machine', '계산대', 2, 4.4, 0.5, 0.4, { h: 0.4 }),
      it('k1', 'stove', '화구', 3.2, 8.5, 2.4, 0.8),
      it('k2', 'stove', '튀김기', 5, 8.5, 0.8, 0.8),
      it('c2', 'counter', '포장대', 3.6, 6.4, 3.6, 0.7),
      fridge('f1', '냉장고', 0.5, 7.2),
      freezer('z1', '냉동고', 0.5, 8.3),
      it('s1', 'sink', '싱크대', 7.4, 8.6, 1.2, 0.6),
      storage('r1', 11, 8.5),
      tbl('t1', 9.5, 1.6, 2), tbl('t2', 11, 1.6, 2), tbl('t3', 10.2, 3.4, 4, 1.4, 0.7),
    ],
    flows: [
      { id: 'fk1', kind: 'kitchen', label: '주방 → 포장', points: [{ x: 3.2, y: 7.8 }, { x: 3.6, y: 7 }] },
      { id: 'fs1', kind: 'serving', label: '픽업', points: [{ x: 3.6, y: 5.8 }, { x: 4.8, y: 5.2 }, { x: 4.8, y: 3.7 }] },
    ],
  },
};
export const TEMPLATE_KINDS = Object.keys(TEMPLATES);

export function defaultPreset(businessPreset = 'restaurant') {
  const t = TEMPLATES[businessPreset] || TEMPLATES.restaurant;
  return normalizePreset({ id: 'fp_base', name: '평소 배치', items: t.items, flows: t.flows }, DEFAULT_ROOM, 0);
}
export function defaultFloorMap(businessPreset = 'restaurant') {
  return { room: { ...DEFAULT_ROOM }, activePresetId: 'fp_base', presets: [defaultPreset(businessPreset)], notice: null };
}

export const activePreset = (fm, id) => (fm ? fm.presets.find((p) => p.id === (id || fm.activePresetId)) || fm.presets[0] : null);

// 새 물건: 방 가운데쯤, 기본 크기·높이
export function newFigure(role, room, at = null) {
  return normalizeFigure({ id: newFloorId('fg'), role, x: at ? at.x : room.width / 2, y: at ? at.y : room.depth / 2 }, room);
}
// 실제 크기: 바닥 넓이(qm) = 가로 × 세로. qm로 넣으면 지금 가로·세로 비율을 지켜 맞춘다
export const areaQm = (room) => Math.round(room.width * room.depth * 10) / 10;
export function roomFromQm(room, qm) {
  const a = clamp(num(qm, areaQm(room)), LIMITS.room[0] ** 2, LIMITS.room[1] ** 2);
  const ratio = room.width / room.depth;
  return normalizeRoom({ ...room, width: Math.sqrt(a * ratio), depth: Math.sqrt(a / ratio) });
}

export function newItem(type, room, at = null) {
  const [w, d] = DEFAULT_SIZE[type];
  return normalizeItem({ id: newFloorId('fi'), type, label: TYPE_KO[type], x: at ? at.x : room.width / 2, y: at ? at.y : room.depth / 2, w, d, h: DEFAULT_H[type], seats: type === 'table' ? 2 : undefined, linkedEntity: type === 'fridge' || type === 'freezer' ? { kind: 'hygiene' } : type === 'storage' ? { kind: 'stock' } : undefined }, room);
}
export const snap = (v, step = 0.25) => r2(Math.round(v / step) * step);

