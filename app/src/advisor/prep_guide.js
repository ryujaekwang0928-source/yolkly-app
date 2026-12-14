// 날씨·요일 연동 프렙 & 발주 가이드 — 결정론적 엔진 (AI 호출 0회)
// 과거 마감일(가게가 연 날)마다 요일과 날씨 등급(rain|cold|mild|hot)을 붙이고,
// 오늘·내일 예보와 "같은 요일 + 같은 날씨 등급"이었던 날이 3일 이상일 때만 패턴을 말한다.
// 3일 미만이면 숫자를 만들지 않는다: "데이터 누적 중(오늘 날씨 요약만 표시)".
// 사장: 날씨 + 비슷한 날 매출 증감(%) + 폐기·품절 Top 3 → 프렙/발주 조정 제안
// 직원: 날씨 + 주의할 프렙/품절 재료 이름만 (매출 숫자 없음)
import { effectiveCash } from '../core/storno.js';
import { shopDay } from '../core/clock.js';

export const MIN_SIMILAR = 3;
const WD_KO = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const WD_DE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
export const GRADE_KO = { rain: '비', cold: '추움', mild: '선선', hot: '더움' };
const fin = (x) => typeof x === 'number' && Number.isFinite(x);

export const weekdayOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();

// WMO 날씨 코드 → 한국어 짧은 말
export function codeKo(code) {
  if (!fin(code)) return '날씨';
  if (code === 0) return '맑음';
  if (code <= 2) return '구름 조금';
  if (code === 3) return '흐림';
  if (code === 45 || code === 48) return '안개';
  if (code >= 51 && code <= 57) return '이슬비';
  if (code >= 61 && code <= 67) return '비';
  if (code >= 71 && code <= 77) return '눈';
  if (code >= 80 && code <= 82) return '소나기';
  if (code >= 85 && code <= 86) return '눈 소나기';
  if (code >= 95) return '뇌우';
  return '날씨';
}
const wetCode = (c) => fin(c) && ((c >= 51 && c <= 67) || (c >= 71 && c <= 86) || c >= 95);

// 날씨 등급: 비(강수 2mm 이상, 또는 비·눈 코드에 1mm 이상) → 그다음 최고기온 10°C 미만 추움 · 25°C 이상 더움 · 그 사이 선선
export function gradeOf(w) {
  if (!w || !fin(w.tmax)) return null;
  const p = fin(w.precip) ? w.precip : 0;
  if (p >= 2 || (wetCode(w.code) && p >= 1)) return 'rain';
  if (w.tmax < 10) return 'cold';
  if (w.tmax >= 25) return 'hot';
  return 'mild';
}

export const weatherLine = (w) => `${codeKo(w.code)}(${Math.round(w.tmax)}°C)`;

// 과거 마감일 매출 (그날 마지막 유효 기록: Z-Bon, 없으면 센 현금)
function revenueByDay(state, before) {
  const m = new Map();
  for (const c of effectiveCash(state.cash)) if (c.day < before) m.set(c.day, fin(c.zCents) ? c.zCents : c.countedCents);
  return m;
}
// 가게가 연 날: 마감 기록·폐기·재고 보고가 있는 날
function openDaysBefore(state, before) {
  const d = new Set();
  for (const c of effectiveCash(state.cash)) if (c.day < before) d.add(c.day);
  for (const w of state.waste || []) { const x = shopDay(w.at); if (x && x < before) d.add(x); }
  for (const e of state.events || []) { const x = shopDay(e.at); if (e.kind === 'stock' && e.status !== 'undone' && x && x < before) d.add(x); }
  return d;
}

// 과거 기록에 요일·날씨 등급 태그 (날씨 기록이 있는 날만)
export function tagHistory(state, weatherDays, before) {
  const rev = revenueByDay(state, before);
  return [...openDaysBefore(state, before)].sort().map((day) => {
    const w = weatherDays[day];
    const grade = gradeOf(w);
    return grade ? { day, weekday: weekdayOf(day), grade, revenue: rev.has(day) ? rev.get(day) : null } : null;
  }).filter(Boolean);
}

// 비슷한 날들의 폐기·품절 재료 (2번 이상 나온 것) Top 3
function topIngredients(state, days, kind) {
  const set = new Set(days);
  const count = new Map();
  const bump = (id, name) => { const k = id || name; if (!k) return; const cur = count.get(k) || { id, name, n: 0, days: new Set() }; count.set(k, cur); return cur; };
  if (kind === 'waste') {
    for (const w of state.waste || []) { const d = shopDay(w.at); if (set.has(d)) { const c = bump(w.ingredientId, ''); if (c) c.days.add(d); } }
  } else {
    for (const e of state.events || []) {
      const d = shopDay(e.at);
      if (e.kind === 'stock' && e.status !== 'undone' && e.qty === 0 && set.has(d)) { const id = ((state.ingredients || []).find((i) => i.name === e.name) || {}).id || ''; const c = bump(id, e.name); if (c) c.days.add(d); }
    }
  }
  const nameOf = (x) => ((state.ingredients || []).find((i) => i.id === x.id) || {}).name || x.name || '';
  return [...count.values()].map((x) => ({ ingredientId: x.id || '', name: nameOf(x), days: x.days.size })).filter((x) => x.name && x.days >= 2)
    .sort((a, b) => b.days - a.days || a.name.localeCompare(b.name)).slice(0, 3);
}

// 한 날(오늘 또는 내일)의 가이드
export function dayGuide(state, weatherDays, day, label, history) {
  const w = weatherDays[day];
  const grade = gradeOf(w);
  if (!grade) return null;
  const wd = weekdayOf(day);
  const similar = history.filter((h) => h.weekday === wd && h.grade === grade);
  const base = { day, label, weekday: wd, weekdayKo: WD_KO[wd], weekdayDe: WD_DE[wd], grade, weather: { code: w.code, tmax: w.tmax, tmin: w.tmin, precip: w.precip, text: codeKo(w.code) }, similarDays: similar.length };
  if (similar.length < MIN_SIMILAR) return { ...base, status: 'collecting' };
  const revAll = history.filter((h) => fin(h.revenue));
  const revSim = similar.filter((h) => fin(h.revenue));
  const avg = (l) => l.reduce((s, h) => s + h.revenue, 0) / l.length;
  const salesDeltaPct = revSim.length >= MIN_SIMILAR && revAll.length >= MIN_SIMILAR && avg(revAll) > 0 ? Math.round((avg(revSim) / avg(revAll) - 1) * 100) : null;
  const days = similar.map((h) => h.day);
  const outs = topIngredients(state, days, 'out');
  const wastes = topIngredients(state, days, 'waste').filter((x) => !outs.some((o) => o.name === x.name));
  let action = 'keep';
  if (outs.length || (salesDeltaPct !== null && salesDeltaPct >= 10)) action = 'more';
  if (!outs.length && (wastes.length || (salesDeltaPct !== null && salesDeltaPct <= -10))) action = 'less';
  return { ...base, status: 'pattern', salesDeltaPct, outs, wastes, action };
}

const ACTION_KO = { more: '프렙/발주 여유 권장', less: '프렙 축소 권장', keep: '평소대로' };
const ACTION_STAFF = { more: '프렙 넉넉히·품절 재료 먼저 확인', less: '프렙 조금 적게·폐기 주의', keep: '평소대로' };
const names = (l) => `[${l.map((x) => x.name).join('·')}]`;

// 사장용 한 줄 (엔진 숫자만)
export function ownerLine(g) {
  const head = `${g.label} ${weatherLine(g.weather)} · ${g.weekdayKo}`;
  if (g.status === 'collecting') return `${head}: 데이터 누적 중(오늘 날씨 요약만 표시) · 비슷한 날 ${g.similarDays}/${MIN_SIMILAR}일`;
  const parts = [];
  if (g.salesDeltaPct !== null) parts.push(`비슷한 날 평균 대비 매출 ${g.salesDeltaPct >= 0 ? '+' : ''}${g.salesDeltaPct}%`);
  if (g.outs.length) parts.push(`${names(g.outs)} 품절 이력 있음`);
  if (g.wastes.length) parts.push(`${names(g.wastes)} 폐기 잦음`);
  return `${head}: ${parts.length ? parts.join(', ') : `비슷한 날 ${g.similarDays}일, 특이점 없음`} → ${ACTION_KO[g.action]}`;
}
// 직원용 한 줄: 매출 숫자 없음
export function staffLine(g) {
  const head = `${g.label} ${weatherLine(g.weather)} · ${g.weekdayKo}`;
  if (g.status === 'collecting') return `${head}: 데이터 누적 중(오늘 날씨 요약만 표시)`;
  const parts = [];
  if (g.outs.length) parts.push(`${names(g.outs)} 자주 떨어짐`);
  if (g.wastes.length) parts.push(`${names(g.wastes)} 자주 버려짐`);
  return `${head}: ${parts.length ? `${parts.join(', ')} → ${ACTION_STAFF[g.action]}` : '평소대로'}`;
}

// 오늘·내일 가이드 (최대 2줄) — audience 에 따라 내보낼 필드를 고른다
export function prepGuide(state, weatherDays, today, { audience = 'owner' } = {}) {
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const history = tagHistory(state, weatherDays || {}, today);
  const days = [dayGuide(state, weatherDays || {}, today, '오늘', history), dayGuide(state, weatherDays || {}, tomorrow, '내일', history)].filter(Boolean);
  if (!days.length) return null;
  if (audience !== 'owner') {
    return { audience: 'staff', days: days.map((g) => ({ label: g.label, weekdayKo: g.weekdayKo, weather: { text: g.weather.text, tmax: g.weather.tmax, tmin: g.weather.tmin, precip: g.weather.precip }, status: g.status, watch: g.status === 'pattern' ? [...g.outs.map((x) => ({ name: x.name, kind: 'out' })), ...g.wastes.map((x) => ({ name: x.name, kind: 'waste' }))] : [], line: staffLine(g) })) };
  }
  return { audience: 'owner', historyDays: history.length, days: days.map((g) => ({ ...g, line: ownerLine(g) })) };
}
