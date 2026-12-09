// 손익분기. 한 달 고정비를 메뉴 한 그릇이 남기는 돈(공헌이익)으로 나눈다.
// 메뉴별 판매 비중(mix)이 없으면 같은 비중으로 가정하고, 그 사실을 결과에 표시한다.

import { menuEconomics, indexById, vatModeOf } from './cost.js';

export function breakEven(state) {
  const vatMode = vatModeOf(state.profile);
  const ingredientsById = indexById(state.ingredients);
  const menus = (state.menus || []).filter((m) => !m.hidden);
  const fixed = (state.fixedCosts || []).reduce(
    (s, f) => s + (Number.isFinite(f.monthlyCents) ? f.monthlyCents : 0),
    0,
  );
  const openDays = Number.isFinite(state.settings && state.settings.openDays) && state.settings.openDays > 0
    ? state.settings.openDays
    : 26;

  const used = [];
  const excluded = [];
  let hasEstimate = (state.fixedCosts || []).some((f) => f.source === 'estimate' || f.source === 'owner');
  let mixGiven = true;

  for (const m of menus) {
    const e = menuEconomics(m, ingredientsById, vatMode);
    if (e.contributionCents === null) {
      excluded.push({ menu: m, reason: e.empty ? 'empty' : 'incomplete' });
      continue;
    }
    if (!(Number.isFinite(m.mix) && m.mix > 0)) mixGiven = false;
    if (e.hasEstimate) hasEstimate = true;
    used.push({ menu: m, e });
  }

  const base = {
    fixedCents: fixed,
    openDays,
    used: used.length,
    excluded,
    hasEstimate,
    equalMixAssumed: !mixGiven,
    vatMode,
  };

  if (fixed <= 0) return { ...base, status: 'no-fixed-costs' };
  if (used.length === 0) return { ...base, status: 'no-menus' };

  const w = (m) => (mixGiven ? m.mix : 1);
  const wSum = used.reduce((s, u) => s + w(u.menu), 0);
  const avgContribution = used.reduce((s, u) => s + w(u.menu) * u.e.contributionCents, 0) / wSum;
  const avgNet = used.reduce((s, u) => s + w(u.menu) * u.e.netCents, 0) / wSum;
  const avgGross = used.reduce((s, u) => s + w(u.menu) * u.menu.priceCents, 0) / wSum;

  if (avgContribution <= 0) return { ...base, status: 'loss-per-plate', avgContributionCents: avgContribution };

  const platesMonth = fixed / avgContribution;
  const platesDay = platesMonth / openDays;
  return {
    ...base,
    status: 'ok',
    avgContributionCents: avgContribution,
    avgNetCents: avgNet,
    avgGrossCents: avgGross,
    contributionRatio: avgContribution / avgNet,
    platesPerMonth: platesMonth,
    platesPerDay: platesDay,
    platesPerDayRounded: Math.ceil(platesDay - 1e-9),
    revenueNetMonthCents: platesMonth * avgNet,
    revenueGrossDayCents: platesDay * avgGross,
  };
}
