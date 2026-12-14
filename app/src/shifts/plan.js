// 근무표 · 근무 바꾸기 (서버 없음, 가게 공유 저장소 하나에 담긴다)
// 규칙은 경고만 한다(막지 않는다). 법 판단이 아니라 '확인할 것' 표시다.
import { newId } from '../store/schema.js';
import { shopClock } from '../core/clock.js';

export const teamOf = (s) => [{ id: '', name: s.profile.ownerName || '사장님', role: 'owner' }, ...(s.team || [])];
export const DEFAULT_TPL = [
  { id: 't-open', label: '오픈', start: '10:00', end: '16:00' },
  { id: 't-close', label: '마감', start: '16:00', end: '22:00' },
];
// ── 독일 근로시간·미니잡 기준값 (연도별, 출처·확인 날짜) ──
// 앱이 법을 판단하지 않는다: 사장이 실수하지 않게 '이 사람에게 맡기면 기준을 넘어요'를 보여 줄 뿐이다.
// 가게마다 settings.labor 로 바꿀 수 있다 (예: 외식업 §5(2) 휴식 1시간 단축을 쓰는 가게 → restH 10, 시급이 다른 미니잡 → 사람마다 wageEur).
// 해가 바뀌면 years 에 한 줄 더한다. 그 해 값이 없으면 가장 가까운 지난해 값을 쓰고 '확인 필요'를 띄운다.
export const LAW = {
  checkedAt: '2026-12-14',
  years: {
    2026: { wageEur: 13.9, minijobEur: 603 },
    2027: { wageEur: 14.6, minijobEur: 633 },
  },
  restH: 11,   // ArbZG §5(1) 근무 끝 뒤 쉬는 시간 최소 11시간. §5(2): 음식점은 1시간 줄일 수 있으나 한 달(4주) 안에 다른 휴식을 12시간 이상으로 늘려 메워야 한다
  dayH: 8,     // ArbZG §3 하루 8시간
  dayMaxH: 10, // ArbZG §3 6개월(24주) 평균 8시간을 넘지 않을 때만 10시간까지
  sources: [
    { title: 'ArbZG § 5 Ruhezeit (gesetze-im-internet.de)', url: 'https://www.gesetze-im-internet.de/arbzg/__5.html' },
    { title: 'ArbZG § 3 Arbeitszeit der Arbeitnehmer (gesetze-im-internet.de)', url: 'https://www.gesetze-im-internet.de/arbzg/BJNR117100994.html' },
    { title: 'Deutsche Rentenversicherung — Minijob-Verdienstgrenze steigt 2027 (603 → 633 €, Mindestlohn 14,60 €)', url: 'https://www.deutsche-rentenversicherung.de/DRV/DE/Ueber-uns-und-Presse/Presse/Meldungen/2026/261209_minijob_grenze_erhoeht' },
  ],
};
export const LABOR_LIMITS = { restH: [9, 12], dayMaxH: [6, 12], wageEur: [10, 60], minijobEur: [300, 1500] };
// 그날에 맞는 기준값 (가게 설정이 있으면 그것)
export function laborRules(state, day) {
  const y = Number(String(day || '').slice(0, 4)) || new Date().getUTCFullYear();
  const known = Object.keys(LAW.years).map(Number).sort((a, b) => a - b);
  const useY = LAW.years[y] ? y : (known.filter((k) => k <= y).pop() || known[0]);
  const base = LAW.years[useY];
  const o = (state && state.settings && state.settings.labor) || {};
  const pick = (k, d) => (typeof o[k] === 'number' ? o[k] : d);
  return {
    year: y, lawYear: useY, stale: !LAW.years[y], checkedAt: LAW.checkedAt,
    wageEur: pick('wageEur', base.wageEur), minijobEur: pick('minijobEur', base.minijobEur),
    restH: pick('restH', LAW.restH), dayH: LAW.dayH, dayMaxH: pick('dayMaxH', LAW.dayMaxH),
    custom: Object.keys(o).filter((k) => typeof o[k] === 'number'),
  };
}
// 예전 이름 (화면 일부): 올해 기준
export const RULES = { restH: LAW.restH, dayMaxH: LAW.dayMaxH, minijobEur: LAW.years[2027].minijobEur, wageEur: LAW.years[2027].wageEur };
export const KIND = { swap: '바꾸기', give: '넘기기', sick: '결근' };
// 결근 사유는 사장에게만 보인다 (병가 여부도 건강 정보 — 동료에게 알리지 않는다)
export const REASON = { sick: '병가', personal: '개인 사정' };
export const STATUS = { asked: '요청함', accepted: '받음 · 승인 대기', approved: '승인됨', rejected: '거절됨', cancelled: '취소됨' };

const pad = (n) => String(n).padStart(2, '0');
const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const dow = (iso) => (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7; // 월=0
export const DOW_KO = ['월', '화', '수', '목', '금', '토', '일'];
export function weekDays(today, offset = 0) {
  const mon = addDays(today, -dow(today) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };
export function slotRange(s) { // 분 단위 절대 시각 (자정 넘는 근무 처리)
  const base = Date.UTC(+s.day.slice(0, 4), +s.day.slice(5, 7) - 1, +s.day.slice(8, 10)) / 60000;
  const a = toMin(s.start); let b = toMin(s.end); if (b <= a) b += 1440;
  return [base + a, base + b];
}
export const slotHours = (s) => { const [a, b] = slotRange(s); return (b - a) / 60; };
export const memberName = (state, id) => (teamOf(state).find((m) => m.id === id) || {}).name || '?';
export const slotsOf = (state, days) => (state.shiftPlan.slots || []).filter((s) => days.includes(s.day)).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));

// 규칙 경고: 이 근무를 이 사람이 하면?
export function checkSlot(state, slot, memberId = slot.memberId) {
  if (slot.open || memberId === null) return [];
  const RULES = laborRules(state, slot.day);
  const w = [];
  const mine = (state.shiftPlan.slots || []).filter((x) => x.id !== slot.id && !x.open && x.memberId === memberId);
  const [a, b] = slotRange(slot);
  for (const x of mine) {
    const [c, d] = slotRange(x);
    if (a < d && c < b) w.push({ rule: 'overlap', text: `같은 시간에 다른 근무 (${x.day.slice(5)} ${x.start}–${x.end})` });
    else {
      const gap = a >= d ? (a - d) / 60 : (c - b) / 60;
      if (gap > 0 && gap < RULES.restH) w.push({ rule: 'rest', text: `근무 사이 휴식 ${Math.round(gap * 10) / 10}시간 (기준 ${RULES.restH}시간)` });
    }
  }
  const day = mine.filter((x) => x.day === slot.day).reduce((h, x) => h + slotHours(x), slotHours(slot));
  if (day > RULES.dayMaxH) w.push({ rule: 'day', text: `이날 ${Math.round(day * 10) / 10}시간 (하루 최대 ${RULES.dayMaxH}시간)` });
  const m = teamOf(state).find((x) => x.id === memberId);
  if (m && m.minijob) {
    const month = slot.day.slice(0, 7);
    const h = mine.filter((x) => x.day.slice(0, 7) === month).reduce((s, x) => s + slotHours(x), slotHours(slot));
    const cap = RULES.minijobEur / (m.wageEur || RULES.wageEur);
    if (h > cap) w.push({ rule: 'minijob', text: `이달 ${Math.round(h)}시간 · 미니잡 한도 약 ${Math.floor(cap)}시간 (€${RULES.minijobEur} ÷ €${m.wageEur || RULES.wageEur})` });
  }
  const no = ((state.availability || {})[memberId] || {}).no || [];
  if (no.includes(dow(slot.day))) w.push({ rule: 'avail', text: `${DOW_KO[dow(slot.day)]}요일은 안 된다고 했어요` });
  const lv = leaveOn(state, memberId, slot.day, ['approved', 'asked']);
  if (lv) w.push({ rule: 'leave', text: lv.status === 'approved' ? '휴가 (승인됨)' : '휴가 신청 중인 날' });
  return w;
}

// 이 근무를 대신 맡을 수 있는 사람 (겹침·휴식·안 되는 요일 통과)
export function candidates(state, slot, exclude = slot.memberId) {
  return teamOf(state).filter((m) => m.id !== exclude).map((m) => ({ ...m, warn: checkSlot(state, { ...slot, open: false }, m.id) }))
    .filter((m) => !m.warn.some((x) => x.rule === 'overlap'))
    .sort((a, b) => a.warn.length - b.warn.length);
}

export function weekHours(state, days) {
  const h = {};
  for (const s of slotsOf(state, days)) if (!s.open) h[s.memberId] = (h[s.memberId] || 0) + slotHours(s);
  return h;
}

// ── 사장: 근무표 만들기 ──
export function addSlot(state, { day, start, end, label = '', memberId = '', open = false }) {
  const slot = { id: newId('sl'), day, start, end, label, memberId, open };
  return { ...state, shiftPlan: { ...state.shiftPlan, slots: [...state.shiftPlan.slots, slot] } };
}
export function setSlot(state, id, patch) {
  return { ...state, shiftPlan: { ...state.shiftPlan, slots: state.shiftPlan.slots.map((s) => (s.id === id ? { ...s, ...patch } : s)) } };
}
export function removeSlot(state, id) {
  return { ...state, shiftPlan: { ...state.shiftPlan, slots: state.shiftPlan.slots.filter((s) => s.id !== id) }, swaps: (state.swaps || []).map((w) => (w.slotId === id && ['asked', 'accepted'].includes(w.status) ? { ...w, status: 'cancelled' } : w)) };
}
// 지난주 그대로: 이번 주에 이미 있는 근무(같은 날·같은 시작)는 건너뛴다
export function copyWeek(state, fromDays, toDays) {
  const have = new Set(slotsOf(state, toDays).map((s) => `${s.day}|${s.start}|${s.memberId}`));
  let next = state; let n = 0;
  for (const s of slotsOf(state, fromDays)) {
    const day = toDays[fromDays.indexOf(s.day)];
    if (have.has(`${day}|${s.start}|${s.memberId}`)) continue;
    next = addSlot(next, { day, start: s.start, end: s.end, label: s.label, memberId: s.open ? '' : s.memberId, open: s.open }); n++;
  }
  return { state: next, n };
}

// ── 직원: 바꾸기 · 넘기기 · 결근 ──
export function openSwap(state, slotId) { return (state.swaps || []).find((w) => w.slotId === slotId && ['asked', 'accepted'].includes(w.status)); }
export function requestSwap(state, { slotId, kind = 'give', from, to = null, by, at, note = '', reason = '' }) {
  if (openSwap(state, slotId)) return state;
  const w = { id: newId('sw'), slotId, kind, from, to, status: 'asked', at, by, note, taker: null, decidedAt: '', reason: kind === 'sick' ? (REASON[reason] ? reason : 'personal') : '' };
  let next = { ...state, swaps: [...(state.swaps || []), w].slice(-300) };
  if (kind === 'sick') next = setSlot(next, slotId, { open: true }); // 결근이면 바로 빈 근무로 (누가 비웠는지는 요청에 남는다)
  return next;
}
// 동료가 받기/거절 (to가 정해진 요청이면 그 사람만, 아니면 누구나)
export function respondSwap(state, swapId, { memberId, accept, at }) {
  return { ...state, swaps: state.swaps.map((w) => {
    if (w.id !== swapId || w.status !== 'asked') return w;
    if (w.to !== null && w.to !== memberId) return w;
    return accept ? { ...w, status: 'accepted', taker: memberId, decidedAt: at } : (w.to !== null ? { ...w, status: 'rejected', decidedAt: at } : w);
  }) };
}
// 사장 승인: 근무를 받은 사람에게 넘긴다
export function decideSwap(state, swapId, { ok, at }) {
  const w = (state.swaps || []).find((x) => x.id === swapId);
  if (!w || w.status !== 'accepted') return state;
  let next = { ...state, swaps: state.swaps.map((x) => (x.id === swapId ? { ...x, status: ok ? 'approved' : 'rejected', decidedAt: at } : x)) };
  if (ok) next = setSlot(next, w.slotId, { memberId: w.taker, open: false });
  return next;
}
export function cancelSwap(state, swapId) {
  const w = (state.swaps || []).find((x) => x.id === swapId);
  if (!w) return state;
  let next = { ...state, swaps: state.swaps.map((x) => (x.id === swapId ? { ...x, status: 'cancelled' } : x)) };
  if (w.kind === 'sick') next = setSlot(next, w.slotId, { open: false }); // 결근 취소면 원래대로
  return next;
}
// 나에게 온 요청: 지정 요청이거나, 아무나 요청인데 내가 후보일 때
export function incomingFor(state, memberId) {
  return (state.swaps || []).filter((w) => w.status === 'asked' && w.from !== memberId).filter((w) => {
    if (w.to !== null) return w.to === memberId;
    const slot = state.shiftPlan.slots.find((s) => s.id === w.slotId);
    return slot && candidates(state, slot, w.from).some((m) => m.id === memberId);
  });
}
export const pendingApprovals = (state) => (state.swaps || []).filter((w) => w.status === 'accepted');

// 팀에서 빠진 사람: 오늘 이후 근무는 빈 근무로, 진행 중 요청은 취소
export function releaseMember(state, memberId, today) {
  const slots = state.shiftPlan.slots.map((s) => (s.memberId === memberId && !s.open && s.day >= today ? { ...s, open: true, memberId: '' } : s));
  const swaps = (state.swaps || []).map((w) => ((w.from === memberId || w.to === memberId || w.taker === memberId) && ['asked', 'accepted'].includes(w.status) ? { ...w, status: 'cancelled' } : w));
  const leaves = (state.leaves || []).map((l) => (l.memberId === memberId && l.status === 'asked' ? { ...l, status: 'cancelled' } : l));
  return { ...state, shiftPlan: { ...state.shiftPlan, slots }, swaps, leaves };
}
// 팀에 없는 사람에게 남은 근무 (예전 데이터)
export const orphanSlots = (state, today = '') => { const ids = new Set(teamOf(state).map((m) => m.id)); return state.shiftPlan.slots.filter((s) => !s.open && !ids.has(s.memberId) && s.day >= today); };
export const validTimes = (start, end) => start !== end;

export function whatsappText(state, w) {
  const s = state.shiftPlan.slots.find((x) => x.id === w.slotId);
  if (!s) return '';
  const when = `${s.day.slice(8)}.${s.day.slice(5, 7)}. (${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'][dow(s.day)]}) ${s.start}–${s.end}`;
  const who = memberName(state, w.from);
  const ask = w.kind === 'sick' ? `Für die Schicht ${when} wird Ersatz gesucht. Kann jemand übernehmen?` : w.to !== null ? `Hi ${memberName(state, w.to)}, kannst du meine Schicht ${when} übernehmen?` : `Kann jemand meine Schicht ${when} übernehmen?`;
  return `${ask} Bitte im Dashboard annehmen. Danke!${w.kind === 'sick' ? '' : ` – ${who}`}`;
}

// ── 계획 vs 실제 (사장만 본다) ──
// '지각' 같은 판정 말은 쓰지 않는다. 계획 시각과 기록 시각을 나란히 보여 줄 뿐이다.
const lday = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const lhm = (iso) => { const d = new Date(iso); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const mins = (a, b) => { let d = toMin(a) - toMin(b); if (d > 720) d -= 1440; if (d < -720) d += 1440; return d; };
export const GAP_MIN = 30; // 이만큼 다르면 마감 점검에 '확인' 한 줄
export function actualFor(state, slot) {
  if (slot.open) return null;
  const recs = (state.shifts || []).filter((r) => r.memberId === slot.memberId && r.start && lday(r.start) === slot.day);
  if (!recs.length) return null;
  const r = recs.map((x) => ({ x, d: Math.abs(mins(lhm(x.start), slot.start)) })).sort((a, b) => a.d - b.d)[0].x;
  const inn = lhm(r.start); const out = r.end ? lhm(r.end) : '';
  return { in: inn, out, dIn: mins(inn, slot.start), dOut: out ? mins(out, slot.end) : null };
}
export const gapOf = (a) => !!a && (Math.abs(a.dIn) >= GAP_MIN || (a.dOut !== null && Math.abs(a.dOut) >= GAP_MIN));
export function planVsActual(state, day) {
  return slotsOf(state, [day]).filter((x) => !x.open).map((x) => ({ slot: x, act: actualFor(state, x) })).filter((p) => gapOf(p.act));
}

// ── 휴가 신청 (승인 카드) ──
const spanDays = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
export const LEAVE_STATUS = { asked: '승인 대기', approved: '승인됨', rejected: '거절됨', cancelled: '취소됨' };
export const leaveDays = (lv) => spanDays(lv.from, lv.to);
export function requestLeave(state, { memberId, from, to, note = '', at }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to || from)) return state;
  const end = to || from;
  if (end < from || spanDays(from, end) > 31) return state;
  const lv = { id: newId('lv'), memberId, from, to: end, note: String(note).slice(0, 120), status: 'asked', at, decidedAt: '' };
  return { ...state, leaves: [...(state.leaves || []), lv].slice(-300) };
}
export const leaveOn = (state, memberId, day, statuses = ['approved']) => (state.leaves || []).find((l) => l.memberId === memberId && statuses.includes(l.status) && l.from <= day && day <= l.to);
export const leaveSlots = (state, lv) => (state.shiftPlan.slots || []).filter((s) => !s.open && s.memberId === lv.memberId && s.day >= lv.from && s.day <= lv.to);
export const pendingLeaves = (state) => (state.leaves || []).filter((l) => l.status === 'asked');
// 승인하면 그 기간 근무는 빈 근무가 된다 (동료가 받을 수 있게)
export function decideLeave(state, id, { ok, at }) {
  const lv = (state.leaves || []).find((l) => l.id === id);
  if (!lv || lv.status !== 'asked') return state;
  let next = { ...state, leaves: state.leaves.map((l) => (l.id === id ? { ...l, status: ok ? 'approved' : 'rejected', decidedAt: at } : l)) };
  if (ok) {
    const ids = new Set(leaveSlots(state, lv).map((s) => s.id));
    next = { ...next, shiftPlan: { ...next.shiftPlan, slots: next.shiftPlan.slots.map((s) => (ids.has(s.id) ? { ...s, open: true, memberId: '' } : s)) } };
  }
  return next;
}
export function cancelLeave(state, id) {
  return { ...state, leaves: (state.leaves || []).map((l) => (l.id === id && l.status === 'asked' ? { ...l, status: 'cancelled' } : l)) };
}
export const leaveUsed = (state, memberId, year) => (state.leaves || []).filter((l) => l.memberId === memberId && l.status === 'approved' && l.from.slice(0, 4) === year).reduce((a, l) => a + leaveDays(l), 0);

// ── 필요 인원: 근무 틀(오픈·마감…)마다 요일별 몇 명이 있어야 하는지 ──
// need[틀 id] = [월..일] 7개 숫자. 정하지 않았으면 1명.
export const tplOf = (state) => (state.shiftPlan.tpl && state.shiftPlan.tpl.length ? state.shiftPlan.tpl : DEFAULT_TPL);
export const needFor = (state, tplId, day) => { const a = (state.shiftPlan.need || {})[tplId]; return Array.isArray(a) && Number.isInteger(a[dow(day)]) ? a[dow(day)] : 1; };
export function setNeed(state, tplId, d, n, all = false) {
  const cur = [...((state.shiftPlan.need || {})[tplId] || [1, 1, 1, 1, 1, 1, 1])];
  const v = Math.max(0, Math.min(20, n));
  if (all) cur.fill(v); else cur[d] = v;
  return { ...state, shiftPlan: { ...state.shiftPlan, need: { ...(state.shiftPlan.need || {}), [tplId]: cur } } };
}
const matchTpl = (tpl, x) => tpl.find((t) => x.label && t.label === x.label) || tpl.find((t) => t.start === x.start);
// 그날 인원: 틀마다 필요 · 채움 · 빈 근무 · 승인만 남은 것 → 상태
// ok: 다 참 · wait: 받은 사람이 있어 승인만 하면 참 · short: 모자람(펑크 포함)
export function staffing(state, day) {
  const tpl = tplOf(state);
  const slots = slotsOf(state, [day]);
  const pend = new Set((state.swaps || []).filter((w) => w.status === 'accepted').map((w) => w.slotId));
  const rows = tpl.map((t) => {
    const mine = slots.filter((x) => matchTpl(tpl, x) === t);
    const filled = mine.filter((x) => !x.open);
    const open = mine.filter((x) => x.open);
    const waiting = open.filter((x) => pend.has(x.id)).length;
    const need = needFor(state, t.id, day);
    const short = Math.max(0, need - filled.length);
    const st = short === 0 ? 'ok' : short <= waiting ? 'wait' : 'short';
    return { tpl: t, need, filled: filled.length, who: filled.map((x) => x.memberId), open: open.length, waiting, short, extra: Math.max(0, filled.length - need), st };
  }).filter((r) => r.need > 0 || r.filled > 0 || r.open > 0);
  const st = rows.some((r) => r.st === 'short') ? 'short' : rows.some((r) => r.st === 'wait') ? 'wait' : 'ok';
  return { day, rows, st, short: rows.reduce((a, r) => a + r.short, 0), closed: !rows.length };
}

// ── 긴급 대타: 후보 거르기 · 요청 · 응답 · 승인 ──
// 숫자는 여기(엔진)에서만 센다. 화면은 결과만 보여 준다.
// 결근 사유는 요청에 담지 않는다 (사유는 swaps 에만, 사장만 본다). 거절·응답 기록은 평가에 쓰지 않는다.
const localMin = (iso) => { const c = shopClock(new Date(iso)); return Date.UTC(+c.day.slice(0, 4), +c.day.slice(5, 7) - 1, +c.day.slice(8, 10)) / 60000 + c.hour * 60 + c.minute; };
const fmtH = (h) => String(Math.round(h * 10) / 10).replace('.', ',');
const fmtEur = (v) => `€${(Math.round(v * 100) / 100).toFixed(2).replace('.', ',')}`;
const hhmmOf = (min) => `${pad(Math.floor((((min % 1440) + 1440) % 1440) / 60))}:${pad((((min % 1440) + 1440) % 1440) % 60)}`;
// 이 사람이 일하는(일할) 시간: 근무표의 근무 + 실제 출퇴근 기록 (가게 시각, 분)
export function busyRanges(state, memberId, { exceptSlot = '', now = new Date().toISOString() } = {}) {
  const out = (state.shiftPlan.slots || []).filter((x) => !x.open && x.memberId === memberId && x.id !== exceptSlot).map((x) => ({ range: slotRange(x), what: `${x.day.slice(5).replace('-', '.')} ${x.start}–${x.end}`, slot: x }));
  for (const x of state.shifts || []) {
    if (x.memberId !== memberId || !x.start) continue;
    const a = localMin(x.start); const b = x.end ? localMin(x.end) : Math.max(a, localMin(now));
    out.push({ range: [a, b], what: `출근 기록 ${hhmmOf(a)}–${x.end ? hhmmOf(b) : '근무 중'}` });
  }
  return out;
}
export const COVER_RULE = { leave: '휴가', avail: '안 되는 요일', busy: '이미 근무', rest: '휴식시간', day: '하루 근무시간', minijob: '미니잡 상한' };
// 이 근무를 대신 맡을 수 있는 사람: 막히는 사람(blocks)과 조심할 점(warns)을 엔진이 센다
export function coverCandidates(state, slot, { now = new Date().toISOString(), exclude = [] } = {}) {
  const R = laborRules(state, slot.day);
  const [a, b] = slotRange(slot);
  const hours = slotHours(slot);
  const absent = (state.swaps || []).filter((w) => w.slotId === slot.id && w.kind === 'sick' && w.status !== 'cancelled').map((w) => w.from);
  const skip = new Set([...exclude, ...absent, slot.open ? '' : slot.memberId].filter(Boolean));
  return (state.team || []).filter((m) => m.role !== 'owner' && !skip.has(m.id)).map((m) => {
    const blocks = []; const warns = [];
    const lv = leaveOn(state, m.id, slot.day, ['approved', 'asked']);
    if (lv) blocks.push({ rule: 'leave', text: lv.status === 'approved' ? '휴가 (승인됨)' : '휴가 신청 중' });
    const no = ((state.availability || {})[m.id] || {}).no || [];
    if (no.includes(dow(slot.day))) blocks.push({ rule: 'avail', text: `${DOW_KO[dow(slot.day)]}요일은 안 된다고 했어요` });
    const busy = busyRanges(state, m.id, { exceptSlot: slot.id, now });
    let restMin = Infinity; let restWhat = '';
    for (const x of busy) {
      const [c, d] = x.range;
      if (a < d && c < b) { blocks.push({ rule: 'busy', text: `같은 시간에 근무 (${x.what})` }); continue; }
      const gap = a >= d ? (a - d) / 60 : (c - b) / 60;
      if (gap < restMin) { restMin = gap; restWhat = x.what; }
    }
    if (restMin < R.restH && !blocks.some((x) => x.rule === 'busy')) blocks.push({ rule: 'rest', hours: Math.round(restMin * 10) / 10, text: `휴식 ${fmtH(restMin)}시간 (기준 ${fmtH(R.restH)}시간 · ${restWhat})` });
    const sameDay = busy.filter((x) => x.slot && x.slot.day === slot.day).reduce((h, x) => h + (x.range[1] - x.range[0]) / 60, 0) + hours;
    if (sameDay > R.dayMaxH) blocks.push({ rule: 'day', hours: sameDay, text: `이날 ${fmtH(sameDay)}시간 (최대 ${fmtH(R.dayMaxH)}시간)` });
    else if (sameDay > R.dayH) warns.push({ rule: 'day8', hours: sameDay, text: `이날 ${fmtH(sameDay)}시간 · 8시간 넘음 (평균 8시간 안에서만 10시간까지)` });
    let month = null;
    if (m.minijob) {
      const ym = slot.day.slice(0, 7);
      const planned = (state.shiftPlan.slots || []).filter((x) => !x.open && x.memberId === m.id && x.id !== slot.id && x.day.slice(0, 7) === ym).reduce((h, x) => h + slotHours(x), 0);
      const wage = m.wageEur || R.wageEur;
      const total = planned + hours;
      const pay = total * wage;
      month = { planned, total, wage, pay, cap: R.minijobEur, capH: R.minijobEur / wage };
      if (pay > R.minijobEur) blocks.push({ rule: 'minijob', text: `이달 ${fmtH(planned)}+${fmtH(hours)}시간 × ${fmtEur(wage)} = ${fmtEur(pay)} > 상한 ${fmtEur(R.minijobEur)}` });
      else if (pay > R.minijobEur * 0.9) warns.push({ rule: 'minijob-near', text: `이달 ${fmtEur(pay)} · 상한 ${fmtEur(R.minijobEur)}에 가까움` });
    }
    return { id: m.id, name: m.name, minijob: m.minijob, ok: blocks.length === 0, blocks, warns, month };
  }).sort((x, y) => Number(y.ok) - Number(x.ok) || x.warns.length - y.warns.length || x.name.localeCompare(y.name));
}

export const COVER_STATUS = ['open', 'approved', 'closed'];
export const COVER_ANSWERS = ['available', 'declined'];
export const openCoverFor = (state, slotId) => (state.coverRequests || []).find((c) => c.slotId === slotId && c.status === 'open');
const coverErr = (code) => Object.assign(new Error(code), { code });
// 사장: [긴급 대타 찾기] → 걸러진 사람에게만 묻는다
export function openCover(state, { slotId, at, by = '', now = at }) {
  const slot = (state.shiftPlan.slots || []).find((x) => x.id === slotId);
  if (!slot) throw coverErr('missing:slot');
  if (!slot.open) throw coverErr('not-open');
  const have = openCoverFor(state, slotId);
  if (have) return { state, request: have, existed: true };
  const cand = coverCandidates(state, slot, { now });
  const targets = cand.filter((c) => c.ok).map((c) => c.id);
  if (!targets.length) throw coverErr('no-candidates');
  const sw = (state.swaps || []).find((w) => w.slotId === slotId && w.kind === 'sick' && ['asked', 'accepted'].includes(w.status));
  const request = { id: newId('cv'), slotId, swapId: sw ? sw.id : '', day: slot.day, start: slot.start, end: slot.end, targetMemberKeys: targets, responses: {}, respondedAt: {}, status: 'open', approvedKey: '', createdAt: at, closedAt: '', by, urgent: true };
  return { state: { ...state, coverRequests: [...(state.coverRequests || []), request].slice(-100) }, request, existed: false };
}
// 직원: [가능해요] / [어려워요] — 물어본 사람만, 열린 요청에만
export function respondCover(state, id, { memberKey, answer, at }) {
  const c = (state.coverRequests || []).find((x) => x.id === id);
  if (!c) throw coverErr('missing:cover');
  if (c.status !== 'open') throw coverErr('closed');
  if (!c.targetMemberKeys.includes(memberKey)) throw coverErr('not-asked');
  if (!COVER_ANSWERS.includes(answer)) throw coverErr('answer');
  return { ...state, coverRequests: state.coverRequests.map((x) => (x.id !== id ? x : { ...x, responses: { ...x.responses, [memberKey]: answer }, respondedAt: { ...x.respondedAt, [memberKey]: at } })) };
}
// 사장: [승인] → 근무 교체, 이 근무의 다른 대타 요청은 닫힘, 결근 요청은 '승인됨'. 두 번 승인하면 막힌다
export function approveCover(state, id, { memberKey, at, now = at }) {
  const c = (state.coverRequests || []).find((x) => x.id === id);
  if (!c) throw coverErr('missing:cover');
  if (c.status !== 'open') throw coverErr('closed');
  if (c.responses[memberKey] !== 'available') throw coverErr('not-available');
  const slot = (state.shiftPlan.slots || []).find((x) => x.id === c.slotId);
  if (!slot || !slot.open) throw coverErr('slot-taken');
  // 응답 뒤에 근무표가 바뀌었을 수 있다: 승인하는 순간 다시 센다
  const again = coverCandidates(state, slot, { now }).find((x) => x.id === memberKey);
  if (!again || !again.ok) throw Object.assign(coverErr('blocked'), { blocks: again ? again.blocks : [] });
  let next = setSlot(state, slot.id, { memberId: memberKey, open: false });
  next = { ...next,
    coverRequests: next.coverRequests.map((x) => (x.id === id ? { ...x, status: 'approved', approvedKey: memberKey, closedAt: at } : x.slotId === c.slotId && x.status === 'open' ? { ...x, status: 'closed', closedAt: at } : x)),
    swaps: (next.swaps || []).map((w) => (w.slotId === c.slotId && w.kind === 'sick' && ['asked', 'accepted'].includes(w.status) ? { ...w, status: 'approved', taker: memberKey, decidedAt: at } : w)) };
  return next;
}
export function closeCover(state, id, { at }) {
  return { ...state, coverRequests: (state.coverRequests || []).map((x) => (x.id === id && x.status === 'open' ? { ...x, status: 'closed', closedAt: at } : x)) };
}
// 직원 화면: 나에게 물어본 대타 (열린 것 + 나로 확정된 최근 것)
export const coverForMe = (state, me, today = '') => (state.coverRequests || []).filter((c) => (c.targetMemberKeys || []).includes(me) && c.day >= today && (c.status === 'open' || c.approvedKey === me));
export function coverTally(c) {
  const v = Object.values(c.responses || {});
  return { available: v.filter((x) => x === 'available').length, declined: v.filter((x) => x === 'declined').length, waiting: (c.targetMemberKeys || []).length - v.length };
}
