// 살아있는 3D 가게 지도 — 데이터·상한·기본 공간·상태 연결 (화면 없이 돈다)
// 원칙
// - 지도에는 공간(벽·구역)·설비·창고·테이블·동선·설비 상태만. 사람(직원)의 위치·이동·성과는 어디에도 없다 (필드 자체가 없다).
// - 숫자 판정은 엔진: 온도 기준은 rhythm/rituals.js의 tempOk(냉장 ≤7°C, 냉동 ≤-18°C), 재고 부족은 advisor/order.js.
// - AI 키가 없어도 업종 기본 공간 + 손으로 옮기기만으로 다 된다.
// - 크기 상한: 지도 JSON ≤ 30KB (프리셋 6개 · 프리셋당 물건 60개 · 동선 8개 · 동선 점 24개). 넘치면 뒤쪽 프리셋·물건부터 덜어 낸다.
// 좌표: 미터. x = 입구 쪽에서 볼 때 왼쪽→오른쪽, y = 입구(0) → 안쪽 벽(depth). 물건의 x,y는 바닥에서 본 '가운데'.
import { tempOk } from '../rhythm/rituals.js';
import { lastBaton } from '../advisor/baton.js';
import { orderSuggestions } from '../advisor/order.js';
import { shopClock, shopDay } from '../core/clock.js';
import { TYPE_KO, LIMITS, HOLDS, normalizeRoom, normalizePreset, newFloorId, activePreset } from './shape.js';
import { addHandover } from '../advisor/baton.js';

export * from './shape.js';

// ── 신입용 1분 가이드 (가게가 따로 적지 않았을 때) ──
const GUIDE = {
  fridge: { summary: '냉장고는 7°C 이하. 오픈과 마감 때 온도를 읽고 기록해요.', steps: ['문 안쪽 온도계를 읽어요', '7°C 이하인지 봐요', '앱에서 온도를 기록해요', '넘으면 문·고무패킹을 확인하고 사장님께 알려요', '날짜 라벨이 지난 것은 빼 둬요'] },
  freezer: { summary: '냉동고는 -18°C 이하. 오픈과 마감 때 온도를 읽고 기록해요.', steps: ['온도계를 읽어요', '-18°C 이하인지 봐요', '앱에서 온도를 기록해요', '성에가 두꺼우면 사장님께 알려요'] },
  storage: { summary: '먼저 들어온 것을 먼저 써요. 떨어지거나 적으면 바로 남겨요.', steps: ['새 물건은 뒤로, 옛 물건은 앞으로', '바닥에 바로 두지 않아요', '다 떨어진 것은 "재고 남기기"로 남겨요'] },
  stove: { summary: '쓰기 전에 주변을 비우고, 끝나면 불이 꺼졌는지 확인해요.', steps: ['주변에 탈 것이 없는지 봐요', '환기 후드를 켜요', '마감 때 가스·전원이 꺼졌는지 확인해요'] },
  sink: { summary: '손 씻는 곳과 식재료 씻는 곳을 섞지 않아요.', steps: ['세제·소독제 자리를 지켜요', '배수구가 막히면 바로 알려요'] },
  counter: { summary: '조리 전후로 닦고, 생것과 익힌 것은 도마를 나눠 써요.', steps: ['시작 전에 닦아요', '색깔별 도마를 지켜요', '마감 때 비우고 소독해요'] },
  machine: { summary: '켜는 법·끄는 법·청소 순서를 지켜요. 이상한 소리가 나면 멈추고 알려요.', steps: ['예열·전원 순서를 지켜요', '마감 때 청소해요', '이상하면 바통 메모에 남겨요'] },
  table: { summary: '손님이 떠나면 바로 치우고 닦아요.', steps: ['그릇을 퇴식 동선으로 옮겨요', '테이블과 의자를 닦아요', '자리 수를 원래대로 맞춰요'] },
  wall: { summary: '벽·구역 표시예요.', steps: [] },
};
export const guideFor = (item) => (item.guide && (item.guide.summary || item.guide.steps.length) ? item.guide : GUIDE[item.type] || { summary: '', steps: [] });

// ── 엔진 데이터 → 3D 상태 ──
const lc = (t) => String(t || '').toLowerCase().replace(/\s+/g, '');
function deviceName(s, item) {
  const ref = item.linkedEntity && item.linkedEntity.refId;
  const dev = ref ? (s.settings.devices || []).find((d) => d.id === ref) : null;
  return dev ? dev.name : item.label;
}
// 오늘 이 설비의 마지막 온도 기록 (이름이 맞는 것, 없으면 같은 종류 설비가 지도에 하나뿐일 때 종류로)
function lastTemp(s, item, day, preset) {
  const today = (s.hygiene || []).filter((h) => shopDay(h.at) === day && typeof h.at === 'string');
  const name = lc(deviceName(s, item));
  let rows = today.filter((h) => lc(h.device) === name);
  if (!rows.length && preset && preset.items.filter((x) => x.type === item.type).length === 1) rows = today.filter((h) => h.kind === item.type);
  return rows.sort((a, b) => String(a.at).localeCompare(String(b.at))).at(-1) || null;
}

// 한 물건의 상태: ring(냉장·냉동 바닥 빛) · badge(창고 재고) · pins(어제 마감 바통 메모에 이름이 나온 것)
export { deviceName };
export function itemStatus(s, item, day, preset = null, cache = {}) {
  const out = { ring: null, temp: null, badge: null, stock: [], contents: null, pins: [], today: [], ritual: null };
  if (item.type === 'fridge' || item.type === 'freezer') {
    const h = lastTemp(s, item, day, preset);
    if (!h) out.ring = 'none';
    else {
      const ok = typeof h.ok === 'boolean' ? h.ok : tempOk(item.type, h.temp);
      out.ring = ok === false ? 'alert' : ok === true ? 'ok' : 'none';
      out.temp = { value: h.temp, at: h.at, by: h.by || '' };
    }
  }
  if (item.contents && item.contents.length) {
    // 보관 위치가 정해진 블록: 그 안의 재료만 (남은 양·떨어짐·적음)
    const sug = cache.orders || (cache.orders = orderSuggestions(s, day));
    out.contents = item.contents.map((id) => {
      const ing = (s.ingredients || []).find((i) => i.id === id);
      if (!ing) return null;
      const st = (s.stock || {})[id];
      const low = sug.find((x) => x.ingredientId === id && x.urgency === 'low');
      const level = st && st.qty === 0 ? 'out' : low ? 'low' : st ? 'ok' : 'unknown';
      return { id, name: ing.name, qty: st ? st.qty : null, unit: st ? st.unit : ing.baseUnit, at: st ? st.at : '', level };
    }).filter(Boolean);
    out.stock = out.contents.filter((c) => c.level === 'out' || c.level === 'low').map((c) => ({ name: c.name, level: c.level }));
    out.badge = out.stock.some((c) => c.level === 'out') ? 'out' : out.stock.length ? 'low' : null;
  } else if (item.type === 'storage' || (item.linkedEntity && item.linkedEntity.kind === 'stock')) {
    const sug = cache.orders || (cache.orders = orderSuggestions(s, day));
    const ref = item.linkedEntity && item.linkedEntity.refId;
    const outs = Object.entries(s.stock || {}).filter(([id, v]) => v && v.qty === 0 && (!ref || id === ref))
      .map(([id]) => ({ name: ((s.ingredients || []).find((i) => i.id === id) || {}).name || '재료', level: 'out' }));
    const lows = sug.filter((x) => x.urgency === 'low' && (!ref || x.ingredientId === ref)).map((x) => ({ name: x.name, level: 'low' }));
    out.stock = [...outs, ...lows.filter((l) => !outs.some((o) => o.name === l.name))];
    out.badge = outs.length ? 'out' : lows.length ? 'low' : null;
  }
  if (item.linkedEntity && item.linkedEntity.kind === 'rhythm') {
    const rid = item.linkedEntity.refId || 'open';
    const r = ((s.rhythm || {})[day] || {})[rid];
    out.ritual = { id: rid, done: Boolean(r && r.done) };
  }
  if (item.type !== 'wall' && item.type !== 'table') {
    const names = [...new Set([lc(item.label), lc(deviceName(s, item))])].filter((n) => n.length >= 2);
    const baton = cache.baton || (cache.baton = lastBaton(s, day));
    out.pins = baton.notes.filter((n) => names.some((nm) => lc(n.text).includes(nm))).map((n) => ({ text: n.text, by: n.by, kind: n.kind }));
    // 오늘 이 설비에 대해 남긴 메모 (내일 오픈 때 📌가 된다)
    out.today = (((s.handovers || {})[day] || {}).notes || []).filter((n) => names.some((nm) => lc(n.text).includes(nm))).map((n) => ({ text: n.text, by: n.by }));
  }
  return out;
}

export function floorStatus(s, day, presetId = null) {
  const fm = s.floorMap;
  const p = activePreset(fm, presetId);
  if (!p) return { items: {}, counts: { ok: 0, alert: 0, none: 0, stock: 0, pins: 0 } };
  const cache = {};
  const items = {};
  const counts = { ok: 0, alert: 0, none: 0, stock: 0, pins: 0 };
  for (const x of p.items) {
    const st = itemStatus(s, x, day, p, cache);
    items[x.id] = st;
    if (st.ring) counts[st.ring] += 1;
    if (st.badge) counts.stock += 1;
    if (st.pins.length) counts.pins += 1;
  }
  return { items, counts };
}

// ── 배치 변경 알림: 사장이 저장할 때 체크하면 다음 오픈 브리핑에 한 줄 ──
// 새벽 5시 전에 저장하면 그날 오픈이 '내일 오픈'이다
export function noticeDay(at = new Date()) {
  const c = shopClock(at);
  if (c.hour < 5) return c.day;
  return new Date(Date.parse(`${c.day}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
}
// 저장: 바꾼 프리셋을 넣고(새것이면 더하고) 지금 쓰는 배치로. 알림을 고르면 다음 오픈 날짜로.
export function savePreset(s, draft, { room, asNew = false, name = '', notify = false, at = new Date() } = {}) {
  const fm = s.floorMap;
  const rm = normalizeRoom(room || fm.room);
  const id = asNew ? newFloorId('fp') : draft.id;
  const p = normalizePreset({ ...draft, id, name: asNew ? (name || `${draft.name} 사본`) : (name || draft.name) }, rm);
  const exists = fm.presets.some((x) => x.id === id);
  if (!exists && fm.presets.length >= LIMITS.presets) throw Object.assign(new Error('presets'), { code: 'presets' });
  const presets = exists ? fm.presets.map((x) => (x.id === id ? p : x)) : [...fm.presets, p];
  const notice = notify ? { day: noticeDay(at), presetName: p.name, at: at.toISOString() } : fm.notice;
  return { ...s, floorMap: { room: rm, activePresetId: id, presets, notice } };
}
export function removePreset(s, id) {
  const fm = s.floorMap;
  if (fm.presets.length <= 1) return s;
  const presets = fm.presets.filter((p) => p.id !== id);
  return { ...s, floorMap: { ...fm, presets, activePresetId: presets.some((p) => p.id === fm.activePresetId) ? fm.activePresetId : presets[0].id } };
}
export const useAsActive = (s, id) => (s.floorMap.presets.some((p) => p.id === id) ? { ...s, floorMap: { ...s.floorMap, activePresetId: id } } : s);

// ── 보기 ↔ 시뮬레이션 전환 (화면 상태만, 순수 함수) ──
// - 시뮬레이션으로 가면: 고치던 초안이 있으면 그대로 이어서, 없으면 지금 보는 배치를 복사해 새 초안.
// - 보기로 가면: 바꾼 것이 없는 초안은 버리고, 바꾼 초안은 남겨 둔다 (보기 화면은 저장된 배치를 보여 준다).
export function switchMode(st, mode, freshDraft) {
  const out = { ...st, sel: '', drawing: null, sheetId: '' };
  if (mode === 'sim') {
    out.mode = 'sim';
    if (!out.draft) out.draft = freshDraft();
    return out;
  }
  out.mode = 'view';
  if (out.draft && !out.draft.changed) out.draft = null;
  return out;
}

// ── 블록에서 바로 하기 (다른 기능과 같은 기록으로 들어간다) ──
// 온도: 위생 기록(HACCP)에 그대로. 정상 판정은 엔진 기준(tempOk). 직원 화면에서는 hygiene.add 동작으로 보내진다.
export function recordTemp(s, item, temp, who, at = new Date().toISOString()) {
  const t = Math.round(Number(temp) * 10) / 10;
  if (!Number.isFinite(t) || t < -40 || t > 30 || !['fridge', 'freezer'].includes(item.type)) throw Object.assign(new Error('temp'), { code: 'temp' });
  const row = { id: `hy_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, at, by: who.name || '', device: deviceName(s, item), kind: item.type, temp: t, ok: tempOk(item.type, t), action: '', context: 'map' };
  return { ...s, hygiene: [...(s.hygiene || []), row].slice(-3000) };
}
// 최근 며칠의 하루 마지막 온도
export function tempHistory(s, item, day, days = 7) {
  const name = lc(deviceName(s, item));
  const out = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(Date.parse(`${day}T12:00:00Z`) - i * 864e5).toISOString().slice(0, 10);
    const rows = (s.hygiene || []).filter((h) => shopDay(h.at) === d && lc(h.device) === name).sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const last = rows.at(-1);
    out.push({ day: d, temp: last ? last.temp : null, ok: last ? (typeof last.ok === 'boolean' ? last.ok : tempOk(item.type, last.temp)) : null });
  }
  return out;
}
// 설비 메모: 오늘 바통 메모로 (이름을 앞에 붙여 다음 오픈 때 이 블록에 📌)
export function equipNote(s, item, text, day, who) {
  const t = String(text || '').trim().slice(0, 160);
  if (!t) return s;
  return addHandover(s, day, [{ text: `${item.label}: ${t}`, kind: 'equip' }], { name: who.name || '', role: who.role || 'staff', at: new Date().toISOString() }, 'text');
}
// 보관 위치 정하기 (사장 저장): 한 재료는 한 곳에만
export function setContents(s, presetId, itemId, ids) {
  const fm = s.floorMap;
  const want = [...new Set((ids || []).filter((x) => (s.ingredients || []).some((i) => i.id === x)))].slice(0, LIMITS.contents);
  const presets = fm.presets.map((p) => (p.id !== presetId ? p : { ...p, items: p.items.map((x) => {
    if (x.id === itemId) return HOLDS.includes(x.type) ? { ...x, contents: want } : x;
    if (!x.contents) return x;
    const rest = x.contents.filter((c) => !want.includes(c));
    return { ...x, contents: rest };
  }) }));
  return { ...s, floorMap: { ...fm, presets } };
}
// 재료 → 어디에 있나 (지금 쓰는 배치 기준)
export function whereIs(s, ingredientId) {
  const p = activePreset(s.floorMap);
  const it = p ? p.items.find((x) => (x.contents || []).includes(ingredientId)) : null;
  return it ? { id: it.id, label: it.label, type: it.type } : null;
}
