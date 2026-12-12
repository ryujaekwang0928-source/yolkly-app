// AI 참모 에이전트 3개: 마감 점검 · 아침 브리핑 · 주간 참모.
// 규칙: 숫자는 엔진이 만든다(여기 코드). 에이전트는 '찾고, 묶고, 제안'만 한다. 실행은 사람이 버튼으로.
// 지금은 앱을 열 때 돈다(서버 없음). 나중에 같은 함수를 예약 작업이 돌리면 '정해진 시간'에 깨어난다.
import { tempOk, isDone, shiftHours } from '../rhythm/rituals.js';
import { effectiveCash } from '../core/storno.js';
import { orderSuggestions } from '../advisor/order.js';
import { priceProposals, addDaysIso, withLog } from '../advisor/basket.js';
import { needsResult } from '../advisor/ideas.js';
import { reviewStats } from '../advisor/reviews.js';
import { formatEuro, formatPct } from '../core/money.js';
import { slotsOf, staffing, pendingApprovals, pendingLeaves, planVsActual, memberName, GAP_MIN } from '../shifts/plan.js';
import { obligationPlan } from '../rules/engine.js';
import { PACKETS } from '../rules/packets.js';

export const AGENTS = {
  close: { name: '마감 점검', when: '마감 뒤 · 다음 날 아침 AI 참모', icon: 'verify' },
  brief: { name: '아침 브리핑', when: '매일 아침 지금 탭 맨 위', icon: 'control' },
  weekly: { name: '주간 참모', when: '월요일 승인 탭 AI 제안', icon: 'ai' },
};
const LV = { bad: 0, warn: 1, ok: 2, info: 3 };
const sortF = (a, b) => LV[a.level] - LV[b.level];
const onDay = (iso, day) => typeof iso === 'string' && localDayOf(iso) === day;
// 기록 시각(UTC)을 가게 날짜로: 새벽 4시 전은 전날 영업일
export function localDayOf(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const x = new Date(d.getTime() - 4 * 3600000);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
// 받침에 맞는 조사: 양파를 / 김치를 / 쌀을
export function josa(word, pair) {
  const w = String(word || '');
  const c = w.charCodeAt(w.length - 1);
  const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : false;
  const [a, b] = pair.split('/'); // '을/를', '이/가', '은/는'
  return w + (has ? a : b);
}
const nameOf = (state, id) => (state.ingredients.find((i) => i.id === id) || {}).name || '재료';
const isHome = (s) => s.profile.kind === 'home';

// ───────── 1. 마감 점검: 그날 빠진 것 ─────────
export function closingCheck(state, day) {
  const f = [];
  const home = isHome(state);
  if (!home) {
    if (!isDone(state, day, 'open')) f.push({ level: 'warn', text: '오픈 루틴을 안 했어요', link: '#now', why: `${day} 하루 리듬 기록에 오픈 완료가 없음` });
    if (!isDone(state, day, 'close')) f.push({ level: 'warn', text: '마감 루틴을 안 했어요', link: '#now', why: `${day} 하루 리듬 기록에 마감 완료가 없음` });
    const temps = (state.hygiene || []).filter((h) => onDay(h.at, day));
    if (!temps.length) f.push({ level: 'bad', text: '온도 기록이 없어요 (위생 자가점검은 하루 1번 이상)', link: '#stock', why: `${day} 위생 기록 0건 · 기준: 하루 1번 이상 (HACCP 자가점검)` });
    else {
      const over = temps.filter((h) => tempOk(h.kind, h.temp) === false);
      const noAct = over.filter((h) => !h.action);
      if (noAct.length) f.push({ level: 'bad', text: `기준 넘은 온도 ${noAct.length}건에 조치 기록이 없어요 (${noAct.map((h) => `${h.device || h.kind} ${h.temp}°C`).join(', ')})`, link: '#stock', why: '냉장 7°C 이하, 냉동 −18°C 이하 기준을 넘었는데 조치 칸이 비어 있음' });
      else f.push({ level: 'ok', text: `온도 ${temps.length}건 기록${over.length ? ` · 기준 넘은 ${over.length}건은 조치 기록 있음` : ' · 모두 기준 안'}` });
    }
    const open = (state.shifts || []).filter((x) => onDay(x.start, day) && !x.end);
    if (open.length) f.push({ level: 'warn', text: `퇴근 기록이 없어요: ${open.map((x) => x.name || '이름 없음').join(', ')}`, link: '#stock', why: '출근 기록은 있는데 끝 시각이 비어 있음 (근무 기록 초안 · MiLoG 7일 안)' });
    const done = (state.shifts || []).filter((x) => onDay(x.start, day) && x.end);
    if (done.length) {
      const h = done.reduce((a, x) => a + (shiftHours(x) || 0), 0);
      const long = done.filter((x) => x.role === 'staff' && (shiftHours(x) || 0) > 10); // 근로시간법은 직원에게 (사장 본인 제외)
      f.push({ level: long.length ? 'warn' : 'ok', text: `근무 ${done.length}명 · 합계 ${Math.round(h * 10) / 10}시간${long.length ? ` · 10시간 넘은 근무 ${long.map((x) => x.name).join(', ')} (근로시간법 확인)` : ''}` });
    }
    const planned = state.shiftPlan ? slotsOf(state, [day]) : [];
    const came = new Set((state.shifts || []).filter((x) => onDay(x.start, day)).map((x) => x.memberId));
    const noShow = planned.filter((x) => !x.open && !came.has(x.memberId) && x.memberId !== '');
    if (noShow.length) f.push({ level: 'warn', text: `근무표에 있는데 출근 기록이 없어요: ${noShow.map((x) => `${memberName(state, x.memberId)} ${x.start}`).join(', ')}`, link: '#shifts', why: '근무표의 사람과 그날 출근 기록을 비교함' });
    // 계획과 기록이 크게 다른 근무: 판정하지 않고 나란히 보여 준다 (기록을 깜빡했을 수도 있다)
    const gaps = planVsActual(state, day);
    if (gaps.length) f.push({ level: 'info', text: `계획과 기록이 ${GAP_MIN}분 넘게 다른 근무 ${gaps.length}개: ${gaps.map((p) => `${memberName(state, p.slot.memberId)} 계획 ${p.slot.start}–${p.slot.end} · 기록 ${p.act.in}–${p.act.out || '?'}`).join(', ')}`, link: '#shifts', why: `근무표 시각과 출퇴근 버튼 시각을 비교함 · 기록을 늦게 눌렀을 수도 있어요. 시간 정산(MiLoG 기록) 전에 한 번 확인` });
    // 빈 근무: 누가 받아서 승인만 남았으면 '승인 대기', 아무도 없으면 '채우지 못함'
    const pend = new Map((state.swaps || []).filter((w) => w.status === 'accepted').map((w) => [w.slotId, w]));
    const waiting = planned.filter((x) => x.open && pend.has(x.id));
    const empty = planned.filter((x) => x.open && !pend.has(x.id));
    if (waiting.length) f.push({ level: 'warn', text: `승인 안 한 근무 바꾸기 ${waiting.length}건: ${waiting.map((x) => `${x.start} ${memberName(state, pend.get(x.id).taker)}`).join(', ')}`, link: '#shifts', why: '동료가 받았지만 사장님 승인이 남아 근무표에는 아직 빈 근무' });
    if (empty.length) f.push({ level: 'bad', text: `채우지 못한 빈 근무 ${empty.length}개 (${empty.map((x) => x.start).join(', ')})`, link: '#shifts', why: '근무표에 빈 근무로 남아 있고 받은 사람이 없음' });
    const cash = effectiveCash(state.cash).filter((c) => c.day === day).pop();
    if (!cash) f.push({ level: 'warn', text: '현금 세기 기록이 없어요', link: '#now', why: `${day} 현금 기록 0건 · 현금출납 초안은 매일` });
    else f.push({ level: 'ok', text: `현금 ${formatEuro(cash.countedCents)}${cash.zCents !== null ? ` · Z 합계 ${formatEuro(cash.zCents)}` : ' · Z 합계 없음'}` });
  }
  const waste = (state.waste || []).filter((w) => onDay(w.at, day));
  if (waste.length) {
    const known = waste.filter((w) => Number.isFinite(w.lossCents));
    const cents = known.reduce((a, w) => a + w.lossCents, 0);
    f.push({ level: 'info', text: `오늘 버린 것 ${waste.length}건 · ${known.length ? formatEuro(cents) : '금액 모름'}${known.length < waste.length && known.length ? ` (+금액 모름 ${waste.length - known.length}건)` : ''}`, link: '#stock' });
  }
  const drafts = (state.inbox || []).length;
  if (drafts) f.push({ level: 'warn', text: `확인 안 한 기록 ${drafts}건이 남아 있어요`, link: '#now', why: '[남기기]로 남기고 ✓ 안 누른 카드가 남아 있음' });
  const orders = orderSuggestions(state, day);
  if (orders.length) f.push({ level: 'warn', text: `${home ? '장보기' : '내일 발주'} ${orders.length}개: ${orders.slice(0, 4).map((o) => o.name).join(', ')}`, link: '#stock', why: '재고 보고와 구매 간격(중앙값)으로 계산, 배송 2일 가정' });
  if (!home) {
    const rv = reviewStats(state, day);
    if (rv.openLow) f.push({ level: 'warn', text: `답 안 한 낮은 점수 리뷰 ${rv.openLow}건`, link: '#marketing', why: '붙여 넣은 리뷰 중 별 1~2개이고 답글 상태가 \'새로\'인 것' });
  }
  f.sort(sortF);
  const miss = f.filter((x) => x.level === 'bad' || x.level === 'warn').length;
  return { agent: 'close', key: `close:${day}`, day, title: miss ? `빠진 것 ${miss}개` : '빠진 것 없어요', findings: f, meta: { reads: (state.events || []).filter((e) => onDay(e.at, day)).length + (state.hygiene || []).filter((h) => onDay(h.at, day)).length, days: 1 } };
}

// ───────── 2. 아침 브리핑: 어제 3줄 + 오늘 확인할 것 ─────────
export function morningBrief(state, today) {
  const y = addDaysIso(today, -1);
  const lines = [];
  const ev = (state.events || []).filter((e) => e.status !== 'undone' && onDay(e.at, y));
  const staffN = ev.filter((e) => e.role === 'staff').length;
  lines.push(ev.length ? `어제 기록 ${ev.length}건${!isHome(state) ? ` (직원 ${staffN} · 사장 ${ev.length - staffN})` : ''}` : '어제 남긴 기록이 없어요');
  const close = hasAnyRecord(state, y) ? closingCheck(state, y) : { findings: [] };
  const waste = close.findings.find((x) => x.text.startsWith('오늘 버린 것'));
  if (waste) lines.push(waste.text.replace('오늘', '어제'));
  const cash = close.findings.find((x) => x.text.startsWith('현금 '));
  if (cash) lines.push(`어제 ${cash.text}`);

  const todo = [];
  for (const x of close.findings.filter((x) => x.level === 'bad')) todo.push({ ...x, text: `어제: ${x.text}` });
  if (!isHome(state) && state.shiftPlan) {
    const ap = pendingApprovals(state).length;
    if (ap) todo.push({ level: 'warn', text: `승인할 근무 바꾸기 ${ap}건`, link: '#shifts', why: '동료가 받은 근무 바꾸기·결근 대체가 승인을 기다림' });
    const lv = pendingLeaves(state);
    if (lv.length) todo.push({ level: 'warn', text: `승인할 휴가 신청 ${lv.length}건 · ${lv.map((l) => `${memberName(state, l.memberId)} ${l.from.slice(5)}${l.to !== l.from ? `–${l.to.slice(5)}` : ''}`).join(', ')}`, link: '#shifts', why: '직원이 올린 휴가 신청이 승인을 기다림' });
    const td = slotsOf(state, [today]);
    const sf = td.length || state.shiftPlan.slots.length ? staffing(state, today) : null;
    if (sf && sf.st !== 'ok') todo.push({ level: sf.st === 'short' ? 'bad' : 'warn', text: `오늘 인원 ${sf.st === 'short' ? '부족' : '승인만 남음'}: ${sf.rows.filter((r) => r.st !== 'ok').map((r) => `${r.tpl.label} ${r.filled}/${r.need}${r.open ? ` (빈 근무 ${r.open})` : ''}`).join(' · ')}`, link: '#shifts', why: '근무 틀별 필요 인원과 오늘 근무표에 사람이 있는 근무 수를 비교함' });
    if (td.length) lines.push(`오늘 근무: ${td.filter((x) => !x.open).map((x) => `${memberName(state, x.memberId)} ${x.start}–${x.end}`).join(' · ') || '없음'}`);
  }
  if (!isHome(state) && state.profile.country) {
    // 행정: 14일 안이거나 지난 일 중 서류 꾸러미가 있는 것
    for (const x of obligationPlan(state, today).filter((x) => x.open && x.due && x.daysLeft !== null && x.daysLeft <= 14 && PACKETS[x.rule.id]).slice(0, 2)) {
      todo.push({ level: x.overdue ? 'bad' : 'warn', text: `${x.rule.title} ${x.overdue ? `기한 ${-x.daysLeft}일 지남` : `D-${x.daysLeft}`} · 서류 꾸러미 준비됨`, link: '#admin', why: `기한 ${x.due} · 규칙: ${x.rule.de}` });
    }
  }
  const inbox = (state.inbox || []).length;
  if (inbox) todo.push({ level: 'warn', text: `확인할 기록 ${inbox}건`, link: '#now', why: '[남기기]로 남기고 ✓ 안 누른 카드' });
  const newIdeas = (state.ideas || []).filter((x) => x.status === 'new').length;
  if (newIdeas) todo.push({ level: 'info', text: `답 기다리는 팀 아이디어 ${newIdeas}개`, link: '#approve' });
  const results = (state.ideas || []).filter((x) => needsResult(x, today)).length;
  if (results) todo.push({ level: 'warn', text: `2주 시험 끝난 아이디어 ${results}개 · 결과를 정해 주세요`, link: '#approve', why: '시험 기간(2주)이 지났는데 결과가 없음' });
  const orders = orderSuggestions(state, today);
  if (orders.length) todo.push({ level: 'warn', text: `${isHome(state) ? '장보기' : '발주'} ${orders.length}개: ${orders.slice(0, 3).map((o) => o.name).join(', ')}`, link: '#stock', why: '재고 보고와 구매 간격(중앙값)으로 계산, 배송 2일 가정' });
  if (!isHome(state)) {
    const rv = reviewStats(state, today);
    if (rv.open) todo.push({ level: rv.openLow ? 'warn' : 'info', text: `답할 리뷰 ${rv.open}건${rv.openLow ? ` (낮은 점수 ${rv.openLow})` : ''}`, link: '#marketing' });
  }
  const price = priceProposals(state)[0];
  if (price) todo.push({ level: 'info', text: `${price.menu.name} 원가율 ${formatPct(price.costRatio)} · 가격 제안 있음`, link: '#cost' });
  todo.sort(sortF);
  const n = todo.filter((x) => x.level !== 'info').length;
  return { agent: 'brief', key: `brief:${today}`, day: today, title: n ? `오늘 확인할 것 ${n}개` : '괜찮아요 · 급한 것 없음', lines: lines.slice(0, 4), findings: todo, meta: { reads: ev.length, days: 1 } };
}

// ───────── 3. 주간 참모: 지난 2주 패턴 → 시험해 볼 아이디어 1~3개 ─────────
// 카드 형식(설계 4-6): 본 것 · 아이디어 · 기대 효과 · 시험하는 법
export function weeklyAdvisor(state, today) {
  const from14 = addDaysIso(today, -14);
  const from7 = addDaysIso(today, -7);
  const ev7 = (state.events || []).filter((e) => e.status !== 'undone' && localDayOf(e.at) >= from7 && localDayOf(e.at) < today);
  const cards = [];
  // a) 같은 재료를 2주에 2번 이상 버림
  const byIng = {};
  for (const w of state.waste || []) {
    const d = localDayOf(w.at);
    if (d < from14 || d >= today) continue;
    (byIng[w.ingredientId] = byIng[w.ingredientId] || []).push(w);
  }
  for (const [id, ws] of Object.entries(byIng).filter(([, ws]) => ws.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 2)) {
    const known = ws.filter((w) => Number.isFinite(w.lossCents));
    const cents = known.reduce((a, w) => a + w.lossCents, 0);
    cards.push({ key: `waste:${id}`, kind: 'cost',
      seen: `지난 2주 ${josa(nameOf(state, id), '을/를')} ${ws.length}번 버림 · ${known.length ? formatEuro(cents) : '금액 모름'}`,
      idea: `${josa(nameOf(state, id), '은/는')} 한 번에 사는 양을 절반으로 줄여 보기`,
      effect: known.length ? `2주에 최대 ${formatEuro(cents)} (지난 2주 버린 금액이 상한)` : '버린 횟수가 줄어드는지로 봅니다',
      test: '2주 동안만 · 떨어지면 바로 원래대로' });
  }
  // b) 자주 떨어지는 재료 (재고 0 보고가 2주에 2번 이상)
  const outs = {};
  for (const e of state.events || []) {
    if (e.status === 'undone' || e.kind !== 'stock' || e.qty !== 0) continue;
    const d = localDayOf(e.at);
    if (d < from14 || d >= today) continue;
    outs[e.name] = (outs[e.name] || 0) + 1;
  }
  for (const [name, n] of Object.entries(outs).filter(([, n]) => n >= 2).slice(0, 1)) {
    cards.push({ key: `out:${name}`, kind: 'ops', seen: `지난 2주 ${josa(name, '이/가')} ${n}번 다 떨어짐`, idea: `${name} 발주를 하루 앞당기기`, effect: '떨어져서 메뉴를 못 파는 일과 급한 장보기가 줄어듦', test: '2주 동안 · 남는지 버리는지 같이 봅니다' });
  }
  // c) 원가율 경고선 넘은 메뉴
  const p = priceProposals(state)[0];
  if (p) cards.push({ key: `price:${p.menu.id}`, kind: 'cost', seen: `${p.menu.name} 원가율 ${formatPct(p.costRatio)} (경고선 ${formatPct(state.settings.costAlertRatio)})`, idea: `가격 ${formatEuro(p.fromCents)} → ${formatEuro(p.toCents)}, 또는 양·재료 바꾸기 중 하나 고르기`, effect: '원가율을 경고선까지 낮춤 (엔진 계산)', test: '가격은 2주 뒤 판매 수로 확인 · 양은 손님 반응으로', link: '#cost' });
  // d) 리뷰에서 반복된 불만
  if (!isHome(state)) {
    const c = reviewStats(state, today).complaints[0];
    if (c) cards.push({ key: `review:${c.theme}`, kind: 'guest', seen: `최근 30일 낮은 점수 리뷰에 '${c.label}' ${c.n}번`, idea: `'${c.label}' 한 가지만 2주 동안 바꿔 보기 (팀에게 방법을 묻기)`, effect: '같은 불만 리뷰가 줄어드는지로 봅니다', test: '팀 아이디어로 묻고, 하나 골라 2주' });
  }
  // 설계 4-6: 데이터가 모자라면 아이디어를 억지로 내지 않는다
  const thin = ev7.length < 20;
  return { agent: 'weekly', key: `weekly:${isoWeek(today)}`, day: today, title: cards.length ? `이번 주 시험해 볼 것 ${Math.min(cards.length, 3)}개` : '이번 주는 제안 없음',
    lines: [`지난 7일 기록 ${ev7.length}건${thin ? ' · 20건이 넘으면 더 정확해져요' : ''}`],
    cards: cards.slice(0, 3), findings: [], meta: { reads: ev7.length, days: 7 } };
}

export function isoWeek(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const y = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

// 지금 돌아야 할 에이전트: 이미 같은 key 보고가 있으면 건너뛴다
export function dueAgents(state, today, hour) {
  const have = new Set((state.agentRuns || []).map((r) => r.key));
  const out = [];
  const y = addDaysIso(today, -1);
  // 마감 점검: 오늘 마감을 끝냈으면 바로, 아니면 다음 날 아침에 어제 것
  if (isDone(state, today, isHome(state) ? 'night' : 'close') && !have.has(`close:${today}`)) out.push(closingCheck(state, today));
  else if (hour >= 4 && !have.has(`close:${y}`) && hasAnyRecord(state, y)) out.push(closingCheck(state, y));
  if (hour >= 4 && hour < 15 && !have.has(`brief:${today}`)) out.push(morningBrief(state, today));
  const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
  if (dow <= 2 && !have.has(`weekly:${isoWeek(today)}`)) out.push(weeklyAdvisor(state, today));
  return out;
}
const hasAnyRecord = (state, day) => (state.events || []).some((e) => onDay(e.at, day)) || Object.keys((state.rhythm || {})[day] || {}).length > 0;

// 에이전트 결과를 장부에 붙이는 유일한 길: agentRuns와 log만 바뀐다 (계약서 close/brief/weekly)
export function applyAgentRuns(state, runs, at) {
  let next = { ...state, agentRuns: [...(state.agentRuns || []), ...runs.map((r) => ({ ...r, at, acted: {} }))].slice(-40) };
  for (const r of runs) next = withLog(next, `AI 참모 · ${r.title} (${r.key})`, { by: 'AI 참모', role: 'ai', at, kind: 'agent' });
  return next;
}
