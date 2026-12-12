// 시안 D 첫 화면의 계산부: 신호등 3줄 · 오늘의 바구니 · 기한 레일 · 자동 기록.
// 화면과 분리된 순수 함수라 테스트로 고정한다. 숫자는 모두 기존 엔진에서 온다.
import { breakEven } from '../core/breakeven.js';
import { menuEconomics, indexById, vatModeOf } from '../core/cost.js';
import { obligationPlan } from '../rules/engine.js';
import { upcomingEvents } from '../tax/loop.js';
import { sourceStats } from '../store/schema.js';
import { suggestedGross } from './insights.js';
import { formatEuro, formatPct } from '../core/money.js';

export const LEVEL = { ok: '정상', warn: '주의', bad: '위험' };
// 임박 기준: 14일. 세무사에게 자료를 넘기고 계좌를 확인하기까지 2주면 충분하다(2026-12-07 결정).
export const SOON_DAYS = 14;

const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
export const daysTo = (from, to) => Math.round((day(to) - day(from)) / 86400000);
export function addDaysIso(iso, n) {
  return new Date(day(iso) + n * 86400000).toISOString().slice(0, 10);
}
const short = (iso) => `${+iso.slice(5, 7)}.${+iso.slice(8, 10)}`;

// '나중에'로 미룬 카드인지 (미룬 날짜가 오늘보다 뒤면 숨김)
export function isSnoozed(state, key, today) {
  const until = (state.snooze || {})[key];
  return typeof until === 'string' && until > today;
}

// 원가율이 경고선을 넘은 메뉴 → 판매가 제안
export function priceProposals(state) {
  const vm = vatModeOf(state.profile);
  const byId = indexById(state.ingredients);
  const alert = state.settings.costAlertRatio;
  return state.menus
    .filter((m) => !m.hidden)
    .map((m) => ({ m, e: menuEconomics(m, byId, vm) }))
    .filter((x) => x.e.complete && x.e.costRatio !== null && x.e.costRatio > alert)
    .map((x) => ({ menu: x.m, costRatio: x.e.costRatio, fromCents: x.m.priceCents, toCents: suggestedGross(x.m, x.e.costCents, alert, vm) }))
    .filter((p) => p.toCents > p.fromCents)
    .sort((a, b) => b.costRatio - a.costRatio);
}

export function deadlines(state, today, horizon) {
  const out = [];
  for (const x of obligationPlan(state, today)) {
    if (!x.open || !x.due) continue;
    const d = daysTo(today, x.due);
    if (x.overdue || d <= horizon) out.push({ key: `admin:${x.rule.id}`, ruleId: x.rule.id, kind: 'admin', date: x.due, days: d, late: Boolean(x.overdue), title: x.rule.title, sub: x.where || '' });
  }
  if (state.profile.legalForm) {
    for (const e of upcomingEvents(state.profile, today)) {
      const d = daysTo(today, e.date);
      if (d > horizon) break;
      if ((state.tasks || {})[`tax:${e.id}`] === 'done') continue;
      out.push({ key: `tax:${e.id}`, taxId: e.id, kind: 'tax', date: e.date, days: d, late: false, title: e.title, sub: e.who === 'owner' ? '사장님이 직접' : '세무사가 신고, 돈은 사장님 계좌에서' });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// 신호등 3줄: 무엇이 문제인지. 색만이 아니라 라벨(정상/주의/위험)을 함께 준다.
export function signals(state, today, { checkPass = true } = {}) {
  const be = breakEven(state);
  const props = priceProposals(state);
  const money = !state.menus.length
    ? { level: 'warn', text: '메뉴 원가가 아직 없습니다', short: '메뉴 넣기 전' }
    : be.status === 'loss-per-plate'
      ? { level: 'bad', text: '팔수록 손해인 상태입니다', short: '팔수록 손해' }
      : props.length
        ? { level: 'warn', text: `${props[0].menu.name} 원가율 ${formatPct(props[0].costRatio)} · 경고선 넘은 메뉴 ${props.length}개`, short: `경고선 넘은 메뉴 ${props.length}개` }
        : be.status === 'ok'
          ? { level: 'ok', text: `본전까지 하루 ${be.platesPerDayRounded}그릇 · 하루 매출 ${formatEuro(be.revenueGrossDayCents)}`, short: `본전 하루 ${be.platesPerDayRounded}그릇` }
          : { level: 'warn', text: be.status === 'no-fixed-costs' ? '고정비를 넣으면 본전이 보입니다' : '원가가 완성된 메뉴가 없습니다', short: be.status === 'no-fixed-costs' ? '고정비 넣기 전' : '원가 채우는 중' };

  const dl = deadlines(state, today, 45);
  const late = dl.filter((x) => x.late);
  const soon = dl.filter((x) => !x.late && x.days <= SOON_DAYS);
  const due = late.length
    ? { level: 'bad', text: `기한 지난 일 ${late.length}건 · ${late[0].title}`, short: `지난 일 ${late.length}건` }
    : soon.length
      ? { level: 'warn', text: `${SOON_DAYS}일 안 ${soon.length}건 · ${short(soon[0].date)} ${soon[0].title}`, short: `${SOON_DAYS}일 안 ${soon.length}건` }
      : dl.length
        ? { level: 'ok', text: `다음 기한 ${short(dl[0].date)} ${dl[0].title}`, short: `다음 ${short(dl[0].date)}` }
        : { level: 'ok', text: '45일 안에 기한 있는 일이 없습니다', short: '45일 안 없음' };

  const st = sourceStats(state);
  const q = state.intake.queue.length;
  const trust = !checkPass
    ? { level: 'bad', text: '계산 검사 실패 · 원가 숫자를 숨겼습니다' }
    : st.estimateRatio !== null && st.estimateRatio > 0.3
      ? { level: 'warn', text: `추정으로 넣은 숫자 ${formatPct(st.estimateRatio)} (목표 30% 이하)` }
      : q
        ? { level: 'warn', text: `확인 안 한 영수증 ${q}장` }
        : { level: 'ok', text: st.total ? `숫자 ${st.total}개 · 추정 ${formatPct(st.estimateRatio || 0)}` : '아직 숫자가 없습니다' };

  return [
    { id: 'money', name: '돈 · 원가', href: '#cost', ...money },
    { id: 'due', name: '기한 · 관청·세금', href: '#admin', ...due },
    { id: 'trust', name: '숫자 믿음', href: '#verify', ...trust },
  ];
}

// 오늘의 바구니: 지금 무엇을 누를지. 한 장씩, '나중에'로 미룰 수 있다.
export function basket(state, today) {
  const cards = [];
  for (const x of deadlines(state, today, 21)) {
    if (x.kind === 'tax' && x.days > 14) continue;
    cards.push({
      ...x,
      rank: x.late ? 0 : 1,
      when: x.late ? `기한 ${-x.days}일 지남` : x.days === 0 ? '오늘까지' : `${short(x.date)} · ${x.days}일 남음`,
      approve: x.kind === 'admin' ? { label: '끝냈어요', op: 'task-done', id: x.ruleId } : { label: '챙겼어요', op: 'tax-done', id: x.taxId },
      link: x.kind === 'admin' ? '#admin' : '#tax',
    });
  }
  for (const p of priceProposals(state)) {
    cards.push({
      key: `price:${p.menu.id}:${p.toCents}`, kind: 'price', rank: 2, date: '9998', late: false,
      title: `${p.menu.name} 판매가 ${formatEuro(p.fromCents)} → ${formatEuro(p.toCents)}`,
      sub: `원가율 ${formatPct(p.costRatio)} · 경고선 ${formatPct(state.settings.costAlertRatio)}에 맞추는 가격입니다.`,
      when: '가격 제안',
      approve: { label: '이 가격으로', op: 'price', id: p.menu.id, cents: p.toCents },
      link: '#cost',
    });
  }
  const q = state.intake.queue.length;
  if (q) cards.push({ key: `intake:${q}`, kind: 'intake', rank: 2, date: '9999', late: false, title: `확인할 영수증 ${q}장`, sub: '확인해야 재료 가격에 들어갑니다.', when: '', approve: null, link: '#intake' });
  return cards.filter((c) => !isSnoozed(state, c.key, today)).sort((a, b) => a.rank - b.rank || a.date.localeCompare(b.date));
}

// 기한 레일: 내일과 이번 달. 바구니보다 멀리(45일) 본다.
export function rail(state, today) {
  return deadlines(state, today, 45).slice(0, 8).map((x) => ({ ...x, label: short(x.date) }));
}

// 자동 기록: 누가·언제·무엇을. 사용자는 아무것도 입력하지 않는다.
export function withLog(state, what, { by, role = 'owner', at = new Date().toISOString(), kind = 'act' } = {}) {
  const who = by || state.profile.ownerName || '사장님';
  return { ...state, log: [...(state.log || []), { at, by: who, role, what: String(what).slice(0, 200), kind }].slice(-300) };
}
