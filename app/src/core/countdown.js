// 이번 달 손익분기 방어선 — 월말 출금(고정비·급여·세금) 전에 "지금 어디쯤인가"를 장부 숫자만으로.
// 순수 계산: 장부에 확정된 fixedCosts · purchases · shifts · cash · settings 만 쓴다. AI·추정 매출 없음.
//
//   monthlyTarget  = 월 고정비 + 이번 달 누적 매입(세전, Pfand 제외, Storno 반영) + 이번 달 누적 추정 인건비
//   currentRevenue = 이번 달 마감 매출 (Z-Bon, 없으면 센 현금) — 비교를 위해 세전으로 바꾼 값
//   dailyNeeded    = 남은 영업일 동안 방어선을 넘으려면 필요한 하루 평균 매출(세금 포함, 손님이 내는 금액)
//
// 모든 결과는 "장부 입력 기준 추정치"다. 최종 정산은 세무사가 한다. 빠진 입력은 숨기지 않고 missingDataFlags 로.
import { effectiveCash } from './storno.js';
import { vatModeOf } from './cost.js';
import { laborRules } from '../shifts/plan.js';
import { shopDay } from './clock.js';

export const COUNTDOWN_DISCLAIMER = '장부 입력 기준 추정치 (최종 정산은 세무사 확인)';
const LABOR_WORDS = /인건비|급여|월급|임금|알바|lohn|gehalt|personal|minijob|wage|salary/i;

const daysIn = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const fin = (x) => typeof x === 'number' && Number.isFinite(x);

// 이번 달 매입 원가 (일반과세: 세전 / 소규모사업자: 총액). 보증금(Pfand)은 원가가 아니라 돌려받는 돈이라 뺀다.
// 취소 전표(Storno)는 원본을 뒤집은 마이너스 기록이라 그대로 더하면 반영된다. 크레딧 노트도 마이너스로 더한다.
export function monthPurchasesCents(state, ym) {
  const klein = vatModeOf(state.profile) === 'klein';
  let sum = 0;
  let count = 0;
  for (const ing of state.ingredients || []) {
    for (const p of ing.purchases || []) {
      if (!p.date || p.date.slice(0, 7) !== ym) continue;
      if (p.entryType === 'pfand') continue;
      const gross = fin(p.grossAmount) ? p.grossAmount : fin(p.grossCents) ? p.grossCents : null;
      if (gross === null) continue;
      const rate = [0, 0.07, 0.19].includes(p.vatRate) ? p.vatRate : 0.07;
      const net = fin(p.netAmount) ? p.netAmount : Math.round(gross / (1 + rate));
      sum += klein ? gross : net;
      count += 1;
    }
  }
  return { cents: Math.round(sum), count };
}

// 이번 달 확정 근무 (끝난 근무만, 사장 본인 근무는 인건비가 아니다)
export function monthLabor(state, ym, today) {
  const R = laborRules(state, today);
  const ownWage = fin(state.settings.labor && state.settings.labor.wageEur);
  const factor = fin(state.settings.labor && state.settings.labor.costFactor) ? state.settings.labor.costFactor : 1;
  const team = new Map((state.team || []).map((m) => [m.id, m]));
  let cents = 0;
  let hours = 0;
  let open = 0;
  const noWage = new Map();
  for (const sh of state.shifts || []) {
    if (sh.role === 'owner') continue;
    const m = team.get(sh.memberId);
    if (m && m.role === 'owner') continue;
    if (shopDay(sh.start).slice(0, 7) !== ym) continue;
    if (!sh.end) { open += 1; continue; }
    const h = (Date.parse(sh.end) - Date.parse(sh.start)) / 3600000;
    if (!Number.isFinite(h) || h <= 0 || h > 16) continue; // 깨진 기록은 세지 않는다
    const wage = m && fin(m.wageEur) ? m.wageEur : R.wageEur;
    if (!(m && fin(m.wageEur)) && !ownWage) noWage.set(sh.memberId || sh.name, (m && m.name) || sh.name || '?');
    hours += h;
    cents += h * wage * 100 * factor;
  }
  return { cents: Math.round(cents), hours: Math.round(hours * 100) / 100, factor, factorSet: fin(state.settings.labor && state.settings.labor.costFactor), open, noWage: [...noWage.values()], defaultWage: R.wageEur };
}

// 매출 부가세 비율: 메뉴 판매 비중으로 가중 (메뉴가 없으면 7% 가정 → 플래그)
function salesVat(state) {
  const menus = (state.menus || []).filter((m) => !m.hidden && fin(m.priceCents) && m.priceCents > 0);
  if (!menus.length) return { rate: 0.07, assumed: true };
  const w = (m) => (fin(m.mix) && m.mix > 0 ? m.mix : 1);
  const tot = menus.reduce((s, m) => s + w(m) * m.priceCents, 0);
  const rate = menus.reduce((s, m) => s + w(m) * m.priceCents * (m.taxRate === 0.19 ? 0.19 : 0.07), 0) / tot;
  return { rate, assumed: false };
}

// 남은 영업일: 오늘을 아직 마감하지 않았으면 오늘 포함. 한 달 영업일 수(settings.openDays)로 비례.
export function remainingOpenDays(ym, today, openDays, closedToday) {
  const dim = daysIn(ym);
  const d = Number(today.slice(8, 10));
  const cal = Math.max(0, dim - d + (closedToday ? 0 : 1));
  if (cal === 0) return 0;
  return Math.min(cal, Math.max(1, Math.round((cal * openDays) / dim)));
}

export function monthCountdown(state, today) {
  const ym = today.slice(0, 7);
  const klein = vatModeOf(state.profile) === 'klein';
  const flags = [];

  // 1) 고정비
  const fixedList = state.fixedCosts || [];
  const fixedBlank = fixedList.filter((f) => !(fin(f.monthlyCents) && f.monthlyCents > 0));
  const fixedCents = fixedList.reduce((s, f) => s + (fin(f.monthlyCents) && f.monthlyCents > 0 ? f.monthlyCents : 0), 0);
  if (!fixedList.length || fixedCents <= 0) flags.push({ code: 'fixed-costs-missing', text: '월 고정비 미입력', to: 'fixed' });
  else if (fixedBlank.length) flags.push({ code: 'fixed-cost-blank', text: `금액 없는 고정비 ${fixedBlank.length}개`, count: fixedBlank.length, to: 'fixed' });

  // 2) 매입
  const pur = monthPurchasesCents(state, ym);

  // 3) 인건비
  const lab = monthLabor(state, ym, today);
  if (lab.noWage.length) flags.push({ code: 'wage-missing', text: `시급 미입력 ${lab.noWage.length}명 (법정 최저 €${String(lab.defaultWage).replace('.', ',')}로 계산)`, names: lab.noWage, count: lab.noWage.length, to: 'labor' });
  if (lab.hours > 0 && !lab.factorSet) flags.push({ code: 'labor-factor-unset', text: '인건비 계수 미입력 (사장 부담 사회보험 미포함)', to: 'labor' });
  if (lab.open) flags.push({ code: 'open-shift', text: `끝 시각 없는 근무 ${lab.open}건 (계산에서 빠짐)`, count: lab.open, to: 'shifts' });
  if (lab.cents > 0 && fixedList.some((f) => LABOR_WORDS.test(f.name || '') && fin(f.monthlyCents) && f.monthlyCents > 0)) flags.push({ code: 'labor-in-fixed', text: '고정비에 인건비 항목이 있어요 (근무 기록 인건비와 겹칠 수 있음)', to: 'fixed' });

  // 4) 매출: 이번 달 마감 기록 (취소된 기록 제외). Z-Bon(카드 포함 총매출)이 없으면 센 현금으로 — 카드 매출이 빠질 수 있다.
  const cash = effectiveCash(state.cash).filter((c) => c.day.slice(0, 7) === ym && c.day <= today);
  const byDay = new Map();
  for (const c of cash) byDay.set(c.day, c); // 같은 날 여러 번이면 마지막 기록
  let gross = 0;
  let noZ = 0;
  let zNet = 0; // Z-Bon 으로 확정한 날: 7%·19% 를 엔진이 나눈 실제 세전 매출
  let otherGross = 0;
  for (const c of byDay.values()) {
    if (fin(c.zCents)) gross += c.zCents; else { gross += c.countedCents; noZ += 1; }
    if (c.zbon && fin(c.zCents)) zNet += c.zbon.net; else otherGross += fin(c.zCents) ? c.zCents : c.countedCents;
  }
  if (noZ) flags.push({ code: 'z-missing', text: `Z-Bon 없는 마감 ${noZ}일 (센 현금만 반영, 카드 매출 빠질 수 있음)`, count: noZ, to: 'closing' });
  const vat = klein ? { rate: 0, assumed: false } : salesVat(state);
  if (vat.assumed && otherGross > 0) flags.push({ code: 'vat-assumed', text: '메뉴가 없어 매출 부가세를 7%로 가정', to: 'menus' });
  const revenueNet = klein ? gross : zNet + Math.round(otherGross / (1 + vat.rate));

  // 5) 방어선
  const target = fixedCents + pur.cents + lab.cents;
  const openDays = fin(state.settings.openDays) && state.settings.openDays > 0 ? state.settings.openDays : 26;
  const closedToday = byDay.has(today);
  const remainingDays = remainingOpenDays(ym, today, openDays, closedToday);
  const gapNet = target - revenueNet; // > 0 이면 아직 모자람
  const noFixed = fixedCents <= 0;
  const crossed = !noFixed && target > 0 && gapNet <= 0;
  // 하루 필요 매출은 손님이 내는 금액(세금 포함)으로 보여 준다: 마감 때 보는 Z-Bon 과 같은 기준
  const dailyNeeded = crossed || target <= 0 ? 0 : noFixed ? null : remainingDays > 0 ? Math.ceil((gapNet * (1 + vat.rate)) / remainingDays) : null;

  return {
    month: ym,
    today,
    vatMode: klein ? 'klein' : 'regular',
    // 고정비가 0·미입력이면 방어선이 실제보다 낮게 잡혀 가짜 흑자가 나온다 → 숫자 대신 '고정비 입력 필요'
    status: target <= 0 ? 'no-target' : noFixed ? 'needs-fixed' : crossed ? 'crossed' : remainingDays === 0 ? 'month-over' : 'running',
    monthlyTarget: target,
    parts: { fixedCents, purchasesCents: pur.cents, purchaseCount: pur.count, laborCents: lab.cents, laborHours: lab.hours, laborFactor: lab.factor },
    currentRevenue: revenueNet,
    currentRevenueGross: gross,
    closedDays: byDay.size,
    salesVatRate: Math.round(vat.rate * 10000) / 10000,
    progressPct: target > 0 && !noFixed ? Math.floor((revenueNet / target) * 100) : null,
    remainingDays,
    openDays,
    dailyNeeded,
    shortfallCents: gapNet > 0 && !noFixed ? gapNet : 0,
    surplusCents: crossed ? -gapNet : 0,
    missingDataFlags: flags,
    disclaimer: COUNTDOWN_DISCLAIMER,
  };
}
