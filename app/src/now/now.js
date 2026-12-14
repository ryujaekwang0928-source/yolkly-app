// v6 '지금' 탭과 '이번 주 앱이 대신한 일'의 계산 (화면 없이 테스트 가능한 순수 함수)
// 설계기준 v6.0 §2-2(시간대가 화면을 정한다), §3-3(피크 조용함), §6(아낀 것이 보인다)

// 가게 종류별 기본 피크 (사장이 가게 탭에서 바꾼다)
export const PEAK_DEFAULT = {
  cafe: [[8, 10], [12, 14]], brunch: [[9, 13]], bakery: [[7, 9], [12, 13]],
  asian: [[12, 14], [18, 21]], restaurant: [[12, 14], [18, 21]], imbiss: [[12, 14], [18, 20]],
};
export const PEAK_CHOICES = [[7, 9], [8, 10], [9, 13], [11, 14], [12, 14], [17, 20], [18, 21]];
export const peaksOf = (state) => (Array.isArray(state.settings.peak) && state.settings.peak.length ? state.settings.peak : (PEAK_DEFAULT[state.profile.category] || PEAK_DEFAULT.restaurant));
export const inPeak = (state, hour) => peaksOf(state).some(([a, b]) => hour >= a && hour < b);
export const peakLabel = ([a, b]) => `${a}–${b}시`;

// 시간대: before(오픈 전·오전) · peak · mid(오후·교대) · close(마감) · after(마감 뒤·새벽)
export function bandOf(state, hour) {
  const open = Number.isInteger(state.settings.openHour) ? state.settings.openHour : 10;
  const close = Number.isInteger(state.settings.closeHour) ? state.settings.closeHour : 22;
  if (inPeak(state, hour)) return 'peak';
  if (hour < 5 || hour >= close + 1) return 'after';
  if (hour < open + 1) return 'before';
  if (hour >= close - 2) return 'close';
  return 'mid';
}

// 승인 항목 정렬: 기한이 가까운 것 → 금액이 큰 것 → 나머지 (설계 §2-4: 오래된 순이 아니라 기한·금액 순)
export function sortApprovals(items) {
  const d = (x) => (Number.isFinite(x.days) ? x.days : 9999);
  const a = (x) => (Number.isFinite(x.amountCents) ? x.amountCents : 0);
  return [...items].sort((x, y) => d(x) - d(y) || a(y) - a(x) || (x.order || 0) - (y.order || 0));
}

// ── 이번 주 앱이 대신한 일 ──
export function weekStart(day) {
  const d = new Date(`${day}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 월=0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
const inWeek = (iso, from, to) => typeof iso === 'string' && iso.slice(0, 10) >= from && iso.slice(0, 10) <= to;
// 아낀 시간 추정의 계산식: 항목마다 '예전 방식으로 했다면 걸렸을 분'. 화면에 그대로 보여 준다.
export const SAVED_MIN = { temps: 1, shifts: 0.5, handovers: 2, records: 1, swaps: 10, posts: 15, catches: 5 };
export const SAVED_LABEL = { temps: '온도 기록', shifts: '출퇴근 기록', handovers: '인수인계·메모', records: '말·사진으로 남긴 기록', swaps: '버튼으로 끝난 근무 바꾸기·휴가', posts: '올린 게시물', catches: 'AI가 미리 잡은 문제' };
// 카드 아래 한 줄 설명 (뜻이 바로 안 보이는 것만)
export const SAVED_WHAT = { catches: 'AI 점검이 먼저 찾아낸 빠진 온도 기록, 근무표와 다른 출퇴근, 갑자기 오른 원가 같은 것', swaps: '메시지로 주고받던 걸 버튼 한 번으로 끝낸 것' };
export function weeklyReceipt(state, today) {
  const from = weekStart(today);
  const to = today;
  const c = {
    temps: (state.hygiene || []).filter((h) => inWeek(h.at, from, to)).length,
    shifts: (state.shifts || []).filter((s) => inWeek(s.start, from, to)).length,
    handovers: (state.notes || []).filter((n) => inWeek(n.at, from, to)).length,
    records: (state.events || []).filter((e) => inWeek(e.at, from, to)).length,
    swaps: (state.swaps || []).filter((w) => ['approved', 'done', 'declined'].includes(w.status) && inWeek(w.decidedAt || w.at, from, to)).length
      + (state.leaves || []).filter((l) => ['approved', 'rejected'].includes(l.status) && inWeek(l.decidedAt, from, to)).length,
    posts: (state.photoPosts || []).filter((p) => p.status === 'posted' && inWeek(p.postedAt, from, to)).length + (state.posts || []).filter((p) => p.kind !== 'photo' && inWeek(p.at, from, to)).length,
    catches: (state.agentRuns || []).filter((r) => inWeek(r.at, from, to)).reduce((n, r) => n + (r.findings || []).filter((f) => f.level === 'bad' || f.level === 'warn').length, 0),
  };
  const estMinutes = Math.round(Object.entries(c).reduce((m, [k, n]) => m + n * SAVED_MIN[k], 0));
  const answers = state.settings.receipt || {};
  return { weekOf: from, counts: c, estMinutes, total: Object.values(c).reduce((a, b) => a + b, 0), answer: Number.isFinite(answers[from]) ? answers[from] : null };
}
export const ANSWER_CHOICES = [0, 15, 30, 60, 120, 240];

// ── 이번 주 아낀 시간 (가게 탭 · 지금 탭 머리말) ──
// 이번 주(월요일~오늘) 앱 안에서 실제로 끝낸 일만 센다. 일마다 "앱 없이 직접 했다면 걸렸을 시간"의 낮은 쪽 값(분)을 곱한다.
// 사장에게 묻지 않는다: 앱이 한 일을 앱이 센다. 근거(일 수 × 분)는 늘 같이 보여 준다.
export const SAVE_TABLE = [
  { key: 'temps', label: '온도 기록', min: 1, basis: '종이 기록지에 적고 월말에 모으기' },
  { key: 'clock', label: '근무시간 기록', min: 1, basis: '출퇴근 시간을 손으로 적고 월말에 합산' },
  { key: 'handovers', label: '인수인계·메모', min: 2, basis: '단톡·전화로 다시 설명하기' },
  { key: 'records', label: '말·사진으로 남긴 재고·폐기', min: 1, basis: '노트나 엑셀에 옮겨 적기' },
  { key: 'buys', label: '영수증·인보이스 장부 반영', min: 2, basis: '줄마다 엑셀에 옮겨 적기' },
  { key: 'swaps', label: '근무 바꾸기·휴가 처리', min: 10, basis: '메시지 주고받고 근무표 고치기' },
  { key: 'cover', label: '대타 찾기', min: 20, basis: '한 명씩 연락해 가능한 사람 찾기' },
  { key: 'orders', label: '발주 메시지', min: 5, basis: '재고 보고 주문서 쓰기' },
  { key: 'posts', label: '게시물 올리기', min: 15, basis: '사진 고르고 글 쓰고 올리기' },
  { key: 'catches', label: '먼저 잡아낸 문제', min: 5, basis: '빠진 온도·어긋난 출퇴근·오른 원가를 직접 찾기' },
];
export function timeSaved(state, today) {
  const from = weekStart(today);
  const to = today;
  const n = {
    temps: (state.hygiene || []).filter((h) => inWeek(h.at, from, to)).length,
    clock: (state.shifts || []).filter((s) => s.end && inWeek(s.start, from, to)).length,
    handovers: (state.notes || []).filter((x) => inWeek(x.at, from, to)).length
      + Object.entries(state.handovers || {}).filter(([d]) => d >= from && d <= to).reduce((a, [, v]) => a + ((v && v.notes) || []).length, 0),
    records: (state.events || []).filter((e) => e.status !== 'undone' && ['waste', 'stock', 'use', 'note'].includes(e.kind) && inWeek(e.at, from, to)).length,
    buys: (state.ingredients || []).reduce((a, i) => a + (i.purchases || []).filter((p) => !p.stornoOf && p.source === 'receipt' && p.date >= from && p.date <= to).length, 0),
    swaps: (state.swaps || []).filter((w) => ['approved', 'done', 'declined'].includes(w.status) && inWeek(w.decidedAt || w.at, from, to)).length
      + (state.leaves || []).filter((l) => ['approved', 'rejected'].includes(l.status) && inWeek(l.decidedAt, from, to)).length,
    cover: (state.coverRequests || []).filter((c) => c.status === 'approved' && inWeek(c.closedAt || c.createdAt, from, to)).length,
    orders: Object.values(state.orders || {}).filter((d) => d >= from && d <= to).length,
    posts: (state.photoPosts || []).filter((p) => p.status === 'posted' && inWeek(p.postedAt, from, to)).length + (state.posts || []).filter((p) => p.kind !== 'photo' && inWeek(p.at, from, to)).length,
    catches: (state.agentRuns || []).filter((r) => inWeek(r.at, from, to)).reduce((a, r) => a + (r.findings || []).filter((f) => f.level === 'bad' || f.level === 'warn').length, 0),
  };
  const items = SAVE_TABLE.map((t) => ({ ...t, count: n[t.key], minutes: n[t.key] * t.min })).filter((x) => x.count > 0).sort((a, b) => b.minutes - a.minutes);
  return { weekOf: from, items, minutes: items.reduce((a, x) => a + x.minutes, 0), tasks: items.reduce((a, x) => a + x.count, 0) };
}
export const hoursMin = (m) => (m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`);
