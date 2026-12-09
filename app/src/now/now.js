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
