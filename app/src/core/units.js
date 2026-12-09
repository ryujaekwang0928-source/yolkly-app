// 단위 환산. 재료마다 기본단위(g·ml·개) 하나를 정하고 모든 양을 그 단위로 바꾼다.
// 무게와 부피는 서로 바꾸지 않는다(밀도를 모르므로). 바꿀 수 없으면 null을 돌려준다. 0으로 바꾸지 않는다.

export const STD_UNITS = {
  g: { base: 'g', factor: 1, label: 'g' },
  kg: { base: 'g', factor: 1000, label: 'kg' },
  ml: { base: 'ml', factor: 1, label: 'ml' },
  l: { base: 'ml', factor: 1000, label: 'L' },
  pc: { base: 'pc', factor: 1, label: '개' },
};

export const BASE_LABEL = { g: 'g', ml: 'ml', pc: '개' };

export const SUGGESTED_SHOP_UNITS = ['숟가락', '국자', '줌', '컵', '봉지', '팩', '단'];

export function isStdUnit(unit) {
  return Object.prototype.hasOwnProperty.call(STD_UNITS, unit);
}

export function unitLabel(unit) {
  return isStdUnit(unit) ? STD_UNITS[unit].label : unit;
}

// 결과: { qty } 또는 { qty: null, reason }
export function toBase(qty, unit, ingredient) {
  if (!Number.isFinite(qty) || qty < 0) return { qty: null, reason: 'qty-invalid' };
  if (!ingredient || !ingredient.baseUnit) return { qty: null, reason: 'ingredient-missing' };

  if (isStdUnit(unit)) {
    const u = STD_UNITS[unit];
    if (u.base !== ingredient.baseUnit) return { qty: null, reason: 'unit-mismatch' };
    return { qty: qty * u.factor };
  }

  const su = ingredient.shopUnits && ingredient.shopUnits[unit];
  if (!su || !Number.isFinite(su.amount) || su.amount <= 0) {
    return { qty: null, reason: 'shop-unit-unknown' };
  }
  const inner = STD_UNITS[su.unit];
  if (!inner || inner.base !== ingredient.baseUnit) return { qty: null, reason: 'unit-mismatch' };
  return { qty: qty * su.amount * inner.factor, viaShopUnit: true };
}

export const REASON_TEXT = {
  'qty-invalid': '양이 비어 있거나 숫자가 아닙니다',
  'ingredient-missing': '재료 정보가 없습니다',
  'unit-mismatch': '무게(g)와 부피(ml)는 서로 바꿀 수 없습니다',
  'shop-unit-unknown': '가게 단위가 몇 g(ml)인지 아직 모릅니다',
  'no-price': '이 재료의 구입 가격이 아직 없습니다',
  'pack-invalid': '구입 포장의 양을 환산할 수 없습니다',
};
