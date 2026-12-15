// 하루 리듬 (시안 A): 가게의 하루에 맞춘 짧은 루틴. 루틴 하나 = 3~6탭, 언제든 건너뛸 수 있다.
// 루틴 한 번이 여러 장부를 채운다: 근무 시간 · 위생(온도) · 현금 확인 · 재고/발주 · 아이디어.
// 위생·근무·현금 기록은 '초안·증빙 모음'이다. 법적 장부라고 말하지 않는다(설계기준 4절, 출시 전 전문가 확인).
import { newId } from '../store/schema.js';
import { correctCash, effectiveCash } from '../core/storno.js';
import { shopDay } from '../core/clock.js';

// step.type: who-in | who-out | temps | say | photo | cash | orders | idea | today
export const RITUALS = {
  // ----- 가게 -----
  open: { mode: 'shop', label: '오픈', de: 'Öffnen', when: [5, 11], icon: 'control', steps: [
    { id: 'in', type: 'who-in', label: '누가 시작하나요?', de: 'Wer fängt an?' },
    { id: 'temps', type: 'temps', label: '냉장·냉동 온도', de: 'Kühl- und Gefriertemperatur' },
    { id: 'today', type: 'today', label: '오늘 꼭 할 일', de: 'Heute unbedingt erledigen' },
  ] },
  delivery: { mode: 'shop', label: '납품 왔어요', de: 'Lieferung da', manual: true, icon: 'intake', steps: [
    { id: 'photo', type: 'photo', label: '납품서·영수증 사진', de: 'Foto von Lieferschein oder Beleg' },
    { id: 'chill', type: 'temps', label: '찬 물건 온도', de: 'Temperatur der Kühlware', only: 'delivery' },
    { id: 'say', type: 'say', label: '빠진 것·이상한 것 있나요?', de: 'Fehlt etwas oder stimmt etwas nicht?', hint: '예: 우유 2팩 덜 옴, 상추 상태 나쁨', hintDe: 'z. B. 2 Packungen Milch fehlen, Salat welk', optional: true },
  ] },
  shift: { mode: 'shop', label: '교대해요', de: 'Schichtwechsel', manual: true, icon: 'labor', steps: [
    { id: 'handover', type: 'say', label: '다음 사람에게 한마디', de: 'Kurz für die nächste Schicht', hint: '예: 커피머신 물 갈아야 함, 오트밀크 1팩 남음', hintDe: 'z. B. Kaffeemaschine Wasser wechseln, noch 1 Hafermilch', note: true },
    { id: 'idea', type: 'idea', label: '오늘 떠오른 것 있어요?', de: 'Ist dir heute etwas eingefallen?', optional: true },
    { id: 'out', type: 'who-out', label: '누가 끝내나요?', de: 'Wer hört auf?' },
    { id: 'in', type: 'who-in', label: '누가 이어서 하나요?', de: 'Wer macht weiter?' },
  ] },
  close: { mode: 'shop', label: '마감', de: 'Schließen', when: [19, 27], icon: 'tax', steps: [
    { id: 'cash', type: 'cash', label: '현금 세기', de: 'Kasse zählen' },
    { id: 'waste', type: 'say', label: '오늘 버린 것', de: 'Heute weggeworfen', hint: '예: 양파 한 망, 밥 2인분 · 없으면 "없음"', hintDe: 'z. B. ein Netz Zwiebeln, 2 Portionen Reis · sonst „nichts“', none: true },
    { id: 'orders', type: 'orders', label: '내일 발주', de: 'Bestellung für morgen' },
    { id: 'idea', type: 'idea', label: '오늘 떠오른 것 있어요?', de: 'Ist dir heute etwas eingefallen?', optional: true },
    { id: 'out', type: 'who-out', label: '누가 끝내나요?', de: 'Wer hört auf?' },
  ] },
  // ----- 집 부엌 (베타) -----
  shopped: { mode: 'home', label: '장 봤어요', manual: true, icon: 'intake', steps: [
    { id: 'photo', type: 'photo', label: '영수증 사진', optional: true },
    { id: 'say', type: 'say', label: '뭘 샀나요?', hint: '예: 우유 2팩, 계란 한 판 4,29유로', optional: true },
  ] },
  cooked: { mode: 'home', label: '요리 끝', manual: true, icon: 'cost', steps: [
    { id: 'used', type: 'say', label: '뭘 썼고, 뭐가 남았나요?', hint: '예: 양파 2개 씀, 두부 반 모 남음' },
    { id: 'idea', type: 'idea', label: '해 보고 싶은 것 있어요?', optional: true },
  ] },
  night: { mode: 'home', label: '자기 전 정리', when: [20, 26], icon: 'control', steps: [
    { id: 'waste', type: 'say', label: '오늘 버린 것', hint: '예: 상추 반 봉지 · 없으면 "없음"', none: true },
    { id: 'orders', type: 'orders', label: '내일 장보기 목록' },
    { id: 'idea', type: 'idea', label: '메모해 둘 생각', optional: true },
  ] },
};

// 온도 기준 (위생 자가점검): 냉장 ≤ 7°C, 냉동 ≤ −18°C. 기기 목록은 가게마다 바꿀 수 있다.
export const DEFAULT_DEVICES = [{ id: 'fr1', name: '냉장고', kind: 'fridge' }, { id: 'fz1', name: '냉동고', kind: 'freezer' }];
export const LIMIT = { fridge: 7, freezer: -18 };
export const tempOk = (kind, t) => (Number.isFinite(t) ? (kind === 'freezer' ? t <= LIMIT.freezer : t <= LIMIT.fridge) : null);

export const ritualsFor = (state) => Object.entries(RITUALS).filter(([, r]) => r.mode === (state.profile.kind === 'home' ? 'home' : 'shop'));

// 루틴 시간 창은 가게 영업시간에 맞춘다: 오픈 = 여는 시각 2시간 전 ~ 1시간 뒤, 마감 = 닫기 1시간 전 ~ 5시간 뒤(새벽)
export function windowOf(state, id) {
  const r = RITUALS[id];
  if (!r || !r.when) return null;
  const st = state.settings || {};
  // 영업시간을 안 정했으면 화면에 보이는 기본값(10–22시)과 같게
  const shop = r.mode === 'shop';
  const o = Number.isInteger(st.openHour) ? st.openHour : shop ? 10 : null;
  const c = Number.isInteger(st.closeHour) ? st.closeHour : shop ? 22 : null;
  if (id === 'open' && o !== null) return [Math.max(0, o - 2), o + 1];
  if (id === 'close' && c !== null) return [Math.max(o !== null ? o + 1 : 0, c - 1), c + 5]; // 새벽 마감까지
  return r.when;
}

const dayRec = (state, day) => ((state.rhythm || {})[day] || {});
export const isDone = (state, day, id) => Boolean(dayRec(state, day)[id] && dayRec(state, day)[id].done);

// 지금 띄울 루틴: 시간 창 안에 있고 오늘 아직 안 한 것. 자정 넘긴 마감(24~27시)은 전날로 친다.
export function currentRitual(state, today, hour) {
  for (const [id, r] of ritualsFor(state)) {
    if (!r.when) continue;
    const [a, b] = windowOf(state, id);
    const h = hour < a && b > 24 && hour + 24 < b ? hour + 24 : hour;
    if (h >= a && h < b && !isDone(state, today, id)) return id;
  }
  return null;
}

// 놓친 루틴: 시간 창이 지났는데 오늘 안 한 것 (벌주지 않고 한 줄로만 알린다)
export function missedRituals(state, today, hour) {
  return ritualsFor(state).filter(([id, r]) => { const w = r.when && windowOf(state, id); return w && hour >= w[1] && w[1] <= 24 && !isDone(state, today, id); }).map(([id, r]) => ({ id, label: r.label }));
}

// 근무 기록 (최저임금법상 시작·끝·길이 기록의 '초안')
export function openShift(state, member) {
  return (state.shifts || []).find((s) => s.memberId === member.id && s.name === member.name && !s.end) || null;
}
export function clockIn(state, member, at) {
  if (openShift(state, member)) return state;
  return { ...state, shifts: [...(state.shifts || []), { id: newId('sh'), memberId: member.id, name: member.name, role: member.role, start: at, end: '' }].slice(-1000) };
}
export function clockOut(state, member, at) {
  const sh = openShift(state, member);
  if (!sh) return state;
  return { ...state, shifts: state.shifts.map((s) => (s.id === sh.id ? { ...s, end: at } : s)) };
}
export const shiftHours = (s) => (s.end ? Math.max(0, (new Date(s.end) - new Date(s.start)) / 3600000) : null);

export function recordTemps(state, readings, { by, at, context = 'open' }) {
  const rows = readings.filter((r) => Number.isFinite(r.temp)).map((r) => ({ id: newId('tp'), at, by, device: r.name, kind: r.kind, temp: r.temp, ok: tempOk(r.kind, r.temp), action: r.action || '', context }));
  return { ...state, hygiene: [...(state.hygiene || []), ...rows].slice(-3000) };
}

export function recordCash(state, { countedCents, zCents = null, by, at, day }) {
  if (!Number.isFinite(countedCents)) return state;
  // 같은 날 다시 세면 덮어쓰지 않는다: 앞 기록의 취소 전표 + 새 기록 (core/storno.js)
  // 이미 확정한 일마감 영수증(Z-Bon)이 있고 이번에 Z 합계를 안 적었으면 그 내역은 이어 붙인다 (센 현금만 고친다)
  const cur = effectiveCash(state.cash).find((c) => c.day === day);
  const keepZ = cur && cur.zbon && !Number.isFinite(zCents) ? { zCents: cur.zCents, zbon: cur.zbon, ...(cur.evidenceId ? { evidenceId: cur.evidenceId } : {}) } : { zCents: Number.isFinite(zCents) ? zCents : null };
  return { ...state, cash: correctCash(state.cash, { id: newId('cs'), day, at, by, countedCents, ...keepZ }).slice(-800) };
}

export function markStep(state, day, ritualId, stepId, how = 'done') {
  const d = { ...dayRec(state, day) };
  const r = { done: false, steps: {}, ...(d[ritualId] || {}) };
  r.steps = { ...r.steps, [stepId]: how };
  d[ritualId] = r;
  return { ...state, rhythm: { ...(state.rhythm || {}), [day]: d } };
}
export function finishRitual(state, day, ritualId, { by, at }) {
  const d = { ...dayRec(state, day) };
  d[ritualId] = { steps: {}, ...(d[ritualId] || {}), done: true, by, at };
  // 오래된 날은 90일만 남긴다
  const rhythm = { ...(state.rhythm || {}), [day]: d };
  const keys = Object.keys(rhythm).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 90))) delete rhythm[k];
  return { ...state, rhythm };
}

// 오늘 기록이 얼마나 채워졌나 (점검 대비의 '빈칸'을 보여 주는 용도)
export function todayCoverage(state, today) {
  const temps = (state.hygiene || []).filter((h) => shopDay(h.at) === today && h.context === 'open').length;
  const cash = effectiveCash(state.cash).some((c) => c.day === today);
  const shiftsOpen = (state.shifts || []).filter((s) => !s.end).length;
  return { temps, cash, shiftsOpen };
}
