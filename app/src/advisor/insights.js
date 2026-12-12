// AI 참모의 선제안 엔진. 숫자는 여기서 계산한다(AI가 만들지 않는다).
// 인사이트마다 근거 숫자(evidence), 갈 곳(actions), 이어서 물어볼 질문(ask)을 붙인다.
import { menuEconomics, indexById, vatModeOf, purchaseCostCents, activePurchases } from '../core/cost.js';
import { breakEven } from '../core/breakeven.js';
import { toBase, unitLabel } from '../core/units.js';
import { formatEuro, formatPct, formatNum } from '../core/money.js';
import { sourceStats } from '../store/schema.js';
import { obligationPlan, diffDays } from '../rules/engine.js';
import { upcomingEvents } from '../tax/loop.js';

function perBaseOf(p, ing, vatMode) {
  const cost = purchaseCostCents(p, vatMode);
  const pack = toBase(p.packQty, p.packUnit, ing);
  if (cost === null || pack.qty === null || pack.qty <= 0) return null;
  return cost / pack.qty;
}

// 재료 가격 변화와 메뉴별 영향
export function priceChanges(state, threshold = 0.05) {
  const vm = vatModeOf(state.profile);
  const out = [];
  for (const ing of state.ingredients) {
    const ps = activePurchases(ing).filter((p) => p.date).sort((a, b) => a.date.localeCompare(b.date));
    if (ps.length < 2) continue;
    const last = ps[ps.length - 1];
    const prev = [...ps].reverse().find((p) => p.date < last.date);
    if (!prev) continue;
    const a = perBaseOf(prev, ing, vm);
    const b = perBaseOf(last, ing, vm);
    if (a === null || b === null || a <= 0) continue;
    const change = (b - a) / a;
    if (Math.abs(change) < threshold) continue;
    const menus = [];
    for (const m of state.menus.filter((x) => !x.hidden)) {
      for (const l of m.lines.filter((x) => x.ingredientId === ing.id)) {
        const q = toBase(l.qty, l.unit, ing);
        if (q.qty === null) continue;
        const y = l.yieldPct > 0 ? l.yieldPct : 100;
        menus.push({ menu: m, deltaCents: ((b - a) * q.qty) / (y / 100) });
      }
    }
    menus.sort((x, y) => Math.abs(y.deltaCents) - Math.abs(x.deltaCents));
    out.push({ ingredient: ing, from: prev, to: last, change, menus });
  }
  return out.sort((x, y) => Math.abs(y.change) - Math.abs(x.change));
}

export function suggestedGross(m, costCents, ratio, vm) {
  const net = costCents / ratio;
  const gross = vm === 'klein' ? net : net * (1 + m.taxRate);
  return Math.ceil(gross / 10 - 1e-9) * 10;
}

export function buildInsights(state, today) {
  const vm = vatModeOf(state.profile);
  const byId = indexById(state.ingredients);
  const alert = state.settings.costAlertRatio;
  const ecos = state.menus.filter((m) => !m.hidden).map((m) => ({ m, e: menuEconomics(m, byId, vm) }));
  const out = [];

  // 1) 기한 지났거나 2주 안인 관청 일
  const plan = obligationPlan(state, today).filter((x) => x.open && x.due);
  const urgent = plan.filter((x) => x.overdue || diffDays(today, x.due) <= 14);
  if (urgent.length) {
    const x = urgent[0];
    out.push({
      id: 'admin-urgent', priority: 1, tone: 'bad',
      title: x.overdue ? `기한이 지난 관청 일: ${x.rule.title}` : `2주 안에 할 관청 일 ${urgent.length}건`,
      summary: x.overdue ? `${x.due} 기한이 지났습니다. 가장 먼저 처리해야 합니다.` : `가장 가까운 일은 "${x.rule.title}"이고 ${diffDays(today, x.due)}일 남았습니다.`,
      evidence: urgent.slice(0, 3).map((u) => ({ label: u.rule.title, value: `${u.due} (${u.overdue ? '지남' : `${diffDays(today, u.due)}일 남음`})` })),
      actions: [{ label: '행정·일정 보기', href: '#admin' }],
      ask: `"${x.rule.title}"을(를) 준비할 때 사장님이 직접 챙겨야 할 서류와 순서를 알려 주세요.`,
    });
  }

  // 2) 재료 가격 변화 → 메뉴 마진 영향 (원가 경보)
  const pc = priceChanges(state);
  if (pc.length) {
    const c = pc[0];
    const up = c.change > 0;
    const top = c.menus[0];
    out.push({
      id: `price-${c.ingredient.id}`, priority: 1, tone: up ? 'bad' : 'good',
      title: `${c.ingredient.name} 가격 ${up ? '+' : ''}${formatPct(c.change)}`,
      summary: top
        ? `${top.menu.name} 한 그릇에 남는 돈이 ${formatEuro(Math.abs(top.deltaCents))} ${up ? '줄었습니다' : '늘었습니다'}. 이 재료를 쓰는 메뉴는 ${c.menus.length}개입니다.`
        : '이 재료를 쓰는 메뉴는 아직 없습니다.',
      evidence: [
        { label: '이전 가격', value: `${c.from.date} · ${formatNum(c.from.packQty, 2)} ${unitLabel(c.from.packUnit)} = ${formatEuro(c.from.grossCents)}` },
        { label: '최근 가격', value: `${c.to.date} · ${formatNum(c.to.packQty, 2)} ${unitLabel(c.to.packUnit)} = ${formatEuro(c.to.grossCents)}` },
        ...c.menus.slice(0, 3).map((x) => ({ label: `${x.menu.name} 한 그릇`, value: `${x.deltaCents > 0 ? '−' : '+'}${formatEuro(Math.abs(x.deltaCents))}` })),
      ],
      actions: [{ label: '메뉴원가 보기', href: '#cost' }],
      ask: `${c.ingredient.name} 가격이 ${up ? '올랐는데' : '내렸는데'}, 판매가를 바꿀지 다른 공급처를 찾을지 판단 기준을 정리해 주세요.`,
    });
  }

  // 3) 원가율 경고선 넘은 메뉴
  const hot = ecos.filter((x) => x.e.costRatio !== null && x.e.costRatio > alert).sort((a, b) => b.e.costRatio - a.e.costRatio);
  if (hot.length) {
    const h = hot[0];
    out.push({
      id: 'hot-menus', priority: 2, tone: 'warn',
      title: `원가율이 경고선(${formatPct(alert)})을 넘은 메뉴 ${hot.length}개`,
      summary: `가장 높은 것은 ${h.m.name} ${formatPct(h.e.costRatio)}입니다. 판매가만 바꾼다면 ${formatEuro(suggestedGross(h.m, h.e.costCents, alert, vm))}가 되어야 경고선에 맞습니다.`,
      evidence: hot.slice(0, 4).map((x) => ({ label: x.m.name, value: `원가율 ${formatPct(x.e.costRatio)} · 원가 ${formatEuro(x.e.costCents)} · 판매가 ${formatEuro(x.m.priceCents)}` })),
      actions: [{ label: '메뉴원가 보기', href: '#cost' }],
      ask: `${h.m.name}의 원가율을 낮추려면 가격, 양, 재료 중 무엇부터 바꾸는 게 손님에게 덜 티가 날까요?`,
    });
  }

  // 4) 손익분기
  const be = breakEven(state);
  if (be.status === 'ok') {
    const fixedTop = [...state.fixedCosts].filter((f) => f.monthlyCents > 0).sort((a, b) => b.monthlyCents - a.monthlyCents)[0];
    out.push({
      id: 'breakeven', priority: 2, tone: 'info',
      title: `본전까지 하루 ${be.platesPerDayRounded}그릇`,
      summary: `한 그릇 평균 ${formatEuro(be.avgContributionCents)}가 남고, 한 달 고정비는 ${formatEuro(be.fixedCents)}입니다.${fixedTop ? ` 고정비 중 가장 큰 것은 ${fixedTop.name} ${formatEuro(fixedTop.monthlyCents)}(${formatPct(fixedTop.monthlyCents / be.fixedCents)})입니다.` : ''}`,
      evidence: [
        { label: '한 달 고정비', value: formatEuro(be.fixedCents) },
        { label: '한 그릇 평균 남는 돈', value: formatEuro(be.avgContributionCents) },
        { label: '하루 필요한 매출(세금 포함)', value: formatEuro(be.revenueGrossDayCents) },
        ...(be.equalMixAssumed && be.used > 1 ? [{ label: '가정', value: '모든 메뉴가 똑같이 팔린다고 봄' }] : []),
      ],
      actions: [{ label: '메뉴원가 보기', href: '#cost' }],
      ask: `하루 ${be.platesPerDayRounded}그릇이 우리 가게 좌석과 영업시간으로 현실적인 숫자인지 따져 보는 방법을 알려 주세요.`,
    });
  } else if (be.status === 'no-fixed-costs') {
    out.push({ id: 'need-fixed', priority: 3, tone: 'info', title: '고정비가 없어 본전을 계산할 수 없습니다', summary: '임대료·인건비·보험 같은 한 달 고정비를 넣으면 하루 몇 그릇이 본전인지 나옵니다.', evidence: [], actions: [{ label: '고정비 넣기', href: '#cost' }], ask: '' });
  } else if (be.status === 'loss-per-plate') {
    out.push({ id: 'loss', priority: 1, tone: 'bad', title: '팔수록 손해입니다', summary: `한 그릇 평균 ${formatEuro(-be.avgContributionCents)}를 잃습니다.`, evidence: [], actions: [{ label: '메뉴원가 보기', href: '#cost' }], ask: '판매가가 재료비보다 낮은 메뉴를 어떻게 정리해야 할까요?' });
  }

  // 5) 원가 미완성 메뉴
  const inc = ecos.filter((x) => !x.e.complete);
  if (inc.length) {
    out.push({
      id: 'incomplete', priority: 3, tone: 'info',
      title: `원가가 빠진 메뉴 ${inc.length}개`,
      summary: '이 메뉴들은 손익분기 계산에서 빠져 있습니다.',
      evidence: inc.slice(0, 4).map((x) => ({ label: x.m.name, value: x.e.empty ? '재료 없음' : `${x.e.missing[0].name}: 빠진 정보 있음` })),
      actions: [{ label: '메뉴원가 보기', href: '#cost' }],
      ask: '',
    });
  }

  // 6) 숫자 신뢰도
  const st = sourceStats(state);
  if (st.estimateRatio !== null && st.estimateRatio > 0.3) {
    out.push({
      id: 'trust', priority: 3, tone: 'warn',
      title: `추정 숫자가 ${formatPct(st.estimateRatio)}입니다`,
      summary: '목표는 30% 이하입니다. 위의 제안은 추정 숫자가 섞인 결과라 그만큼 조심해서 읽어야 합니다.',
      evidence: [{ label: '추정·사장님 말', value: `${st.counts.estimate + st.counts.owner}개` }, { label: '영수증·견적', value: `${st.counts.receipt + st.counts.quote}개` }],
      actions: [{ label: '검증 보기', href: '#verify' }, { label: '영수증 올리기', href: '#intake' }],
      ask: '지금 숫자 중 가장 믿기 어려운 것은 무엇이고, 무엇부터 확인해야 하나요?',
    });
  }

  // 7) 다가오는 세금 일정 (30일 안)
  const tax = upcomingEvents(state.profile, today).filter((e) => diffDays(today, e.date) <= 30);
  if (tax.length) {
    out.push({
      id: 'tax-soon', priority: 2, tone: 'info',
      title: `30일 안의 세금 일정 ${tax.length}건`,
      summary: `가장 가까운 것은 ${tax[0].date} "${tax[0].title}"입니다. 금액은 세무사·세무서 통지를 따릅니다.`,
      evidence: tax.slice(0, 3).map((e) => ({ label: e.title, value: e.date })),
      actions: [{ label: '세금 루프 보기', href: '#tax' }],
      ask: '이번 달 세금 납부에 대비해 통장에 얼마를 따로 떼어 두는 습관을 만들면 좋을까요?',
    });
  }

  return out.sort((a, b) => a.priority - b.priority).slice(0, 6);
}
