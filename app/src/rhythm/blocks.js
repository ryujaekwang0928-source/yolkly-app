// 시간대별 운영 시간표 (timeBlocks): 업종 프리셋 하나로 하루가 다 깔리고, 사장은 켜기/끄기·시간·문구·대상만 다듬는다.
// '지금' 화면은 지금 시각이 속한 블록을 맨 위에 띄우고, 피크(peak)에는 찍기·말하기와 급한 경고만 남긴다.
// 이 파일은 순수 함수만 둔다 (schema.js가 불러 쓰므로 schema를 불러오지 않는다).
import { shopDay } from '../core/clock.js';
import { itemShown } from '../core/modules.js';
// 체크는 rhythm[날짜][블록 id].steps[항목 id] = 'done'으로 남고 (직원 동작 rhythm.set), 사건 장부에 기록된다.
// 연결된 일(온도·현금·납품·재고)은 실제 기록이 있으면 엔진이 '끝남'으로 본다 — 체크만 하고 기록을 안 하는 일이 없게.

export const PRESET_KINDS = ['cafe', 'restaurant', 'takeaway'];
export const PRESET_LABEL = { cafe: '카페·베이커리', restaurant: '일반 음식점', takeaway: '배달·포장' };
export const BLOCK_MODES = ['routine', 'peak', 'closing'];
export const BLOCK_TARGETS = ['all', 'owner', 'staff'];
export const LINKED = ['temp', 'cash', 'delivery', 'stock'];
// 프리셋 기본 영업시간 (가게가 정한 시간이 있으면 그것을 따른다)
export const DEFAULT_HOURS = { cafe: [7, 18], restaurant: [11, 22], takeaway: [11, 23] };

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const toMin = (hm) => (HM.test(hm || '') ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3)) : null);
export const toHm = (m) => { const v = Math.max(0, Math.min(23 * 60 + 59, Math.round(m))); return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`; };

// 업종 → 기본 프리셋 (가게 업종 칸에서 고른다)
export function presetFor(profile) {
  const c = profile && profile.category;
  if (['cafe', 'brunch', 'bakery'].includes(c)) return 'cafe';
  if (c === 'imbiss') return 'takeaway';
  return 'restaurant';
}

const it = (id, text, extra = {}) => ({ id, text, required: false, enabled: true, ...extra });

// 프리셋 만들기: 시각은 영업시간에 맞춘다. id는 늘 같다 (같은 프리셋을 다시 깔아도 기록이 이어진다)
export function buildPreset(kind, { openHour = null, closeHour = null } = {}) {
  const k = PRESET_KINDS.includes(kind) ? kind : 'restaurant';
  const O = (Number.isInteger(openHour) ? openHour : DEFAULT_HOURS[k][0]) * 60;
  const C = Math.min((Number.isInteger(closeHour) ? closeHour : DEFAULT_HOURS[k][1]) * 60, 23 * 60 + 59);
  const clampOrder = (pts) => pts.map((p, i) => Math.max(p, i ? pts[i - 1] : 0)); // 짧은 영업에도 순서가 꼬이지 않게
  if (k === 'cafe') {
    const [a, b, c, d, e] = clampOrder([O - 60, O + 60, Math.min(14 * 60, C - 180), C - 60, C + 60]);
    return [
      { id: 'c-open', label: '오픈', startTime: toHm(a), endTime: toHm(b), mode: 'routine', target: 'all', items: [
        it('c-open-temp', '냉장·냉동 온도 기록', { required: true, linkedAction: 'temp' }),
        it('c-open-stock', '우유·원두 재고 확인', { linkedAction: 'stock' }),
        it('c-open-esp', '에스프레소 머신 점검 (예열·첫 샷 맛·스팀)'),
      ] },
      { id: 'c-peak', label: '오전·점심 피크', startTime: toHm(b), endTime: toHm(c), mode: 'peak', target: 'all', items: [
        it('c-peak-out', '품절·고장은 바로 말하기로 남기기'),
      ] },
      { id: 'c-shift', label: '오후 교대', startTime: toHm(c), endTime: toHm(d), mode: 'routine', target: 'all', items: [
        it('c-shift-hand', '다음 사람에게 인수인계'),
        it('c-shift-dess', '디저트·빵 품절 확인', { linkedAction: 'stock' }),
      ] },
      { id: 'c-close', label: '마감', startTime: toHm(d), endTime: toHm(e), mode: 'closing', target: 'all', items: [
        it('c-close-cash', '현금 세기 · Z-Bon 기록', { required: true, linkedAction: 'cash' }),
        it('c-close-clean', '머신 세척 (그룹헤드·스팀 노즐·드립 트레이)', { required: true }),
        it('c-close-order', '내일 발주 확인 (우유·원두·컵)'),
      ] },
    ];
  }
  if (k === 'takeaway') {
    const [a, b, c, d] = clampOrder([O - 60, O, C - 60, C + 60]);
    return [
      { id: 't-open', label: '오픈', startTime: toHm(a), endTime: toHm(b), mode: 'routine', target: 'all', items: [
        it('t-open-temp', '냉장·온장고 온도 기록', { required: true, linkedAction: 'temp' }),
        it('t-open-pack', '포장 용기·봉투 재고 확인', { linkedAction: 'stock' }),
      ] },
      { id: 't-peak', label: '피크', startTime: toHm(b), endTime: toHm(c), mode: 'peak', target: 'all', items: [
        it('t-peak-out', '품절·배달 문제는 바로 말하기로 남기기'),
      ] },
      { id: 't-close', label: '마감', startTime: toHm(c), endTime: toHm(d), mode: 'closing', target: 'all', items: [
        it('t-close-cash', '현금 세기 · Z-Bon · 배달 건수 확인', { required: true, linkedAction: 'cash' }),
        it('t-close-fry', '튀김기·조리대 위생 마감', { required: true }),
        it('t-close-order', '포장재·재료 발주 확인'),
      ] },
    ];
  }
  // 일반 음식점: 점심·저녁 두 번의 피크
  const lunchEnd = Math.max(O + 150, Math.min(14 * 60 + 30, C - 240));
  const dinnerStart = Math.max(lunchEnd + 60, Math.min(17 * 60 + 30, C - 180));
  const [a, b, c, d, e, f] = clampOrder([O - 120, O, lunchEnd, dinnerStart, C - 60, C + 60]);
  return [
    { id: 'r-open', label: '오픈', startTime: toHm(a), endTime: toHm(b), mode: 'routine', target: 'all', items: [
      it('r-open-temp', '냉장·냉동 온도 기록', { required: true, linkedAction: 'temp' }),
      it('r-open-deliv', '납품 검수 (양·온도·상태)', { linkedAction: 'delivery' }),
      it('r-open-prep', '식자재 프렙 확인 (밥·육수·채소)'),
    ] },
    { id: 'r-lunch', label: '점심 피크', startTime: toHm(b), endTime: toHm(c), mode: 'peak', target: 'all', items: [
      it('r-lunch-out', '품절·사고는 바로 말하기로 남기기'),
    ] },
    { id: 'r-break', label: '브레이크·교대', startTime: toHm(c), endTime: toHm(d), mode: 'routine', target: 'all', items: [
      it('r-break-hand', '다음 사람에게 인수인계'),
      it('r-break-short', '부족한 재료 확인', { linkedAction: 'stock' }),
    ] },
    { id: 'r-dinner', label: '저녁 피크', startTime: toHm(d), endTime: toHm(e), mode: 'peak', target: 'all', items: [
      it('r-dinner-out', '품절·사고는 바로 말하기로 남기기'),
    ] },
    { id: 'r-close', label: '마감', startTime: toHm(e), endTime: toHm(f), mode: 'closing', target: 'all', items: [
      it('r-close-cash', '현금 세기 · Z-Bon 기록', { required: true, linkedAction: 'cash' }),
      it('r-close-waste', '폐기 기록', { linkedAction: 'stock' }),
      it('r-close-hyg', '주방 위생 마감 (조리대·바닥·후드)', { required: true }),
    ] },
  ];
}

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const oneOf = (v, list, d) => (list.includes(v) ? v : d);
const idOk = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(v); // rhythm 기록 키 한도(20자)와 같다

export function normalizeBlocks(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 12).filter((b) => b && idOk(b.id) && !seen.has(b.id) && seen.add(b.id)).map((b) => {
    const iseen = new Set();
    return {
      id: b.id,
      label: str(b.label, 30).trim() || '시간대',
      startTime: HM.test(b.startTime || '') ? b.startTime : '09:00',
      endTime: HM.test(b.endTime || '') ? b.endTime : '10:00',
      mode: oneOf(b.mode, BLOCK_MODES, 'routine'),
      target: oneOf(b.target, BLOCK_TARGETS, 'all'),
      items: (Array.isArray(b.items) ? b.items : []).slice(0, 12).filter((x) => x && idOk(x.id) && !iseen.has(x.id) && iseen.add(x.id)).map((x) => ({
        id: x.id, text: str(x.text, 80).trim() || '할 일', required: x.required === true, enabled: x.enabled !== false,
        ...(LINKED.includes(x.linkedAction) ? { linkedAction: x.linkedAction } : {}),
      })),
    };
  });
}

// 지금 시각(분)이 속한 블록. 겹치면 늦게 시작한 것. 자정을 넘는 블록(끝 < 시작)도 다룬다.
export function matchBlock(blocks, minutes) {
  const hit = (blocks || []).filter((b) => {
    const s = toMin(b.startTime); const e = toMin(b.endTime);
    if (s === null || e === null || s === e) return false;
    return s < e ? minutes >= s && minutes < e : minutes >= s || minutes < e;
  });
  return hit.sort((a, b) => toMin(b.startTime) - toMin(a.startTime))[0] || null;
}
export const nextBlock = (blocks, minutes) => [...(blocks || [])].filter((b) => toMin(b.startTime) > minutes).sort((a, b) => toMin(a.startTime) - toMin(b.startTime))[0] || null;
export const isPeak = (block) => Boolean(block && block.mode === 'peak');

// 누가 보는가: 블록 대상 + 켜진 항목만 + 꺼진 기능(enabledModules)의 항목은 빼고
export function visibleBlock(block, role, mods = null) {
  if (!block) return null;
  if (block.target !== 'all' && block.target !== (role === 'owner' ? 'owner' : 'staff')) return null;
  return { ...block, items: block.items.filter((x) => x.enabled && itemShown(x, mods)) };
}
export const blocksFor = (blocks, role, mods = null) => (blocks || []).map((b) => visibleBlock(b, role, mods)).filter(Boolean);

const dayRec = (s, day, id) => (((s.rhythm || {})[day] || {})[id]) || null;
// 가게(베를린) 날짜로 같은 날의 기록이면 인정 (UTC 날짜로 자르면 자정 무렵 하루가 어긋난다)
const inWindow = (iso, day) => typeof iso === 'string' && Boolean(iso) && shopDay(iso) === day;
// 항목이 끝났나: 직접 체크했거나, 연결된 일이 실제로 기록됐으면
export function itemDone(s, day, block, item) {
  const r = dayRec(s, day, block.id);
  if (r && r.steps && r.steps[item.id] === 'done') return { done: true, how: 'check', by: r.by, at: r.at };
  if (item.linkedAction === 'temp') { const h = (s.hygiene || []).filter((x) => inWindow(x.at, day, block)).at(-1); if (h) return { done: true, how: 'temp', by: h.by, at: h.at }; }
  if (item.linkedAction === 'cash') { const c = (s.cash || []).filter((x) => x.day === day && !x.stornoOf).at(-1); if (c) return { done: true, how: 'cash', by: c.by, at: c.at }; }
  if (item.linkedAction === 'delivery') { const d = dayRec(s, day, 'delivery'); if (d && d.done) return { done: true, how: 'delivery', by: d.by, at: d.at }; }
  if (item.linkedAction === 'stock') { const k = Object.values(s.stock || {}).filter((v) => inWindow(v.at, day, block)).at(-1) || (s.waste || []).filter((w) => inWindow(w.at, day, block)).at(-1); if (k) return { done: true, how: 'stock', by: k.by, at: k.at }; }
  return { done: false };
}
// 오늘 하루 진행 (홈 상단 진행 바): 이 사람에게 보이는 블록의 필수 항목 기준. 필수가 없으면 전체 항목
export function dayProgress(s, day, role) {
  const blocks = blocksFor((s.settings || {}).timeBlocks, role, (s.settings || {}).enabledModules)
    .filter((b) => toMin(b.startTime) !== null && toMin(b.endTime) !== null && b.startTime !== b.endTime);
  const all = blocks.flatMap((b) => b.items.map((x) => ({ b, x })));
  const req = all.filter((r) => r.x.required);
  const list = req.length ? req : all;
  const done = list.filter((r) => itemDone(s, day, r.b, r.x).done).length;
  return { done, total: list.length, requiredOnly: req.length > 0, allDone: list.length > 0 && done === list.length };
}
export function blockProgress(s, day, block) {
  const items = block.items.filter((x) => x.enabled);
  const done = items.filter((x) => itemDone(s, day, block, x).done).length;
  const missingRequired = items.filter((x) => x.required && !itemDone(s, day, block, x).done).length;
  return { done, total: items.length, missingRequired };
}

// 체크 남기기 (직원 동작 rhythm.set과 같은 모양: 단계 'done'만 더한다)
export function checkItem(s, day, blockId, itemId, { by, at }) {
  const block = (s.settings.timeBlocks || []).find((b) => b.id === blockId);
  if (!block || !block.items.some((x) => x.id === itemId && x.enabled)) return s;
  const rhythm = { ...(s.rhythm || {}) };
  const d = { ...(rhythm[day] || {}) };
  const cur = d[blockId] || { done: false, by: '', at: '', steps: {} };
  const steps = { ...cur.steps, [itemId]: 'done' };
  const allDone = block.items.filter((x) => x.enabled).every((x) => steps[x.id] === 'done' || itemDone({ ...s, rhythm: { ...rhythm, [day]: { ...d, [blockId]: { ...cur, steps } } } }, day, block, x).done);
  d[blockId] = { done: allDone, by, at, steps };
  rhythm[day] = d;
  return { ...s, rhythm };
}
