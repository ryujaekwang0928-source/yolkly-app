// 메뉴 원가 엔진. 화면과 분리된 순수 함수만 둔다.
// 원칙: 모르는 값은 0으로 바꾸지 않는다. 하나라도 빠지면 원가는 null(미완성)이다.

import { toBase } from './units.js';

export const SOURCE_KINDS = {
  receipt: '영수증',
  quote: '견적',
  estimate: '추정',
  owner: '사장님 말',
};

// 부가세 처리 방식: 일반과세면 매입·매출 모두 세금 뺀 값(netto), 소규모사업자면 매입은 세금 포함값 그대로.
export function vatModeOf(profile) {
  return profile && profile.legalForm === 'klein' ? 'klein' : 'regular';
}

// 원가 계산에 쓰는 금액: 일반과세는 세전(netAmount), 소규모사업자는 매입세를 돌려받지 못하므로 총액.
export function purchaseCostCents(purchase, vatMode) {
  const gross = Number.isFinite(purchase.grossAmount) ? purchase.grossAmount : purchase.grossCents;
  if (!Number.isFinite(gross) || gross < 0) return null;
  if (vatMode === 'klein') return gross;
  if (Number.isFinite(purchase.netAmount) && purchase.netAmount >= 0) return purchase.netAmount;
  const rate = Number.isFinite(purchase.vatRate) ? purchase.vatRate : 0;
  return gross / (1 + rate);
}

// 재료 값을 정하는 구입만: 보증금·크레딧 노트·취소 전표·취소된 원본은 뺀다
export function activePurchases(ingredient) {
  const list = (ingredient && ingredient.purchases) || [];
  const cancelled = new Set(list.filter((p) => p.stornoOf).map((p) => p.stornoOf));
  return list.filter((p) => (p.entryType || 'purchase') === 'purchase' && !p.stornoOf && !cancelled.has(p.id));
}

export function latestPurchase(ingredient) {
  const list = activePurchases(ingredient);
  if (list.length === 0) return null;
  return [...list].sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
}

// 기본단위 1단위당 원가(센트). { perBase, purchase } 또는 { perBase: null, reason }
export function unitCost(ingredient, vatMode) {
  const p = latestPurchase(ingredient);
  if (!p) return { perBase: null, reason: 'no-price' };
  const cost = purchaseCostCents(p, vatMode);
  const pack = toBase(p.packQty, p.packUnit, ingredient);
  if (cost === null || pack.qty === null || pack.qty <= 0) return { perBase: null, reason: 'pack-invalid' };
  return { perBase: cost / pack.qty, purchase: p };
}

export function isEstimateSource(source) {
  return source === 'estimate' || source === 'owner';
}

export function menuCost(menu, ingredientsById, vatMode) {
  const lines = [];
  const missing = [];
  let sum = 0;
  let hasEstimate = false;

  for (const line of menu.lines || []) {
    const ing = ingredientsById[line.ingredientId];
    const base = toBase(line.qty, line.unit, ing);
    const uc = ing ? unitCost(ing, vatMode) : { perBase: null, reason: 'ingredient-missing' };
    const yieldPct = Number.isFinite(line.yieldPct) && line.yieldPct > 0 ? line.yieldPct : 100;
    const rough = line.precision === 'rough';

    if (base.qty === null || uc.perBase === null) {
      const reason = base.qty === null ? base.reason : uc.reason;
      missing.push({ ingredientId: line.ingredientId, name: ing ? ing.name : '?', reason });
      lines.push({ line, ingredient: ing, cost: null, reason });
      continue;
    }

    const cost = (uc.perBase * base.qty) / (yieldPct / 100);
    const est = rough || base.viaShopUnit === true || isEstimateSource(uc.purchase.source);
    if (est) hasEstimate = true;
    sum += cost;
    lines.push({
      line,
      ingredient: ing,
      baseQty: base.qty,
      perBase: uc.perBase,
      purchase: uc.purchase,
      yieldPct,
      cost,
      estimate: est,
    });
  }

  const complete = (menu.lines || []).length > 0 && missing.length === 0;
  return {
    costCents: complete ? sum : null,
    partialCents: sum,
    complete,
    empty: (menu.lines || []).length === 0,
    missing,
    hasEstimate,
    lines,
  };
}

export function netPriceCents(menu, vatMode) {
  if (!Number.isFinite(menu.priceCents)) return null;
  if (vatMode === 'klein') return menu.priceCents;
  const rate = Number.isFinite(menu.taxRate) ? menu.taxRate : 0;
  return menu.priceCents / (1 + rate);
}

export function menuEconomics(menu, ingredientsById, vatMode) {
  const c = menuCost(menu, ingredientsById, vatMode);
  const net = netPriceCents(menu, vatMode);
  const ok = c.complete && net !== null && net > 0;
  return {
    ...c,
    netCents: net,
    costRatio: ok ? c.costCents / net : null,
    contributionCents: ok ? net - c.costCents : null,
    contributionRatio: ok ? (net - c.costCents) / net : null,
  };
}

export function indexById(list) {
  const out = {};
  for (const x of list || []) out[x.id] = x;
  return out;
}
