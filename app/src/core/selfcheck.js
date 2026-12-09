// 자체 검사. 손으로 계산한 값과 엔진 결과를 비교한다.
// 같은 케이스를 node 테스트와 브라우저(검증 화면)가 함께 쓴다. 하나라도 틀리면 화면에 숫자를 띄우지 않는다.

import { parseEuro } from './money.js';
import { menuEconomics, indexById } from './cost.js';
import { breakEven } from './breakeven.js';
import { generateTaxLoop, thirdLastBankDay, shiftWeekend } from '../tax/loop.js';

// 손계산 기준 재료 (세금 포함 가격 → 7%·19%를 빼면 깔끔한 숫자가 되도록 골랐다)
const ING = [
  { id: 'rice', name: '쌀', baseUnit: 'g', shopUnits: {}, purchases: [{ date: '2026-11-01', grossCents: 2140, vatRate: 0.07, packQty: 10, packUnit: 'kg', source: 'receipt' }] }, // 순 20,00 € / 10.000 g = 0,2 c/g
  { id: 'beef', name: '소고기', baseUnit: 'g', shopUnits: {}, purchases: [{ date: '2026-11-01', grossCents: 2140, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] }, // 2 c/g
  { id: 'sauce', name: '양념', baseUnit: 'ml', shopUnits: { 국자: { amount: 50, unit: 'ml' } }, purchases: [{ date: '2026-11-01', grossCents: 595, vatRate: 0.19, packQty: 1, packUnit: 'l', source: 'receipt' }] }, // 순 5,00 € / 1000 ml = 0,5 c/ml
  { id: 'onion', name: '양파', baseUnit: 'g', shopUnits: {}, purchases: [{ date: '2026-11-01', grossCents: 214, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] }, // 0,2 c/g
];
const ING_BY = indexById(ING);
const close = (a, b, eps = 1e-6) => a !== null && Math.abs(a - b) < eps;

export const CASES = [
  {
    id: 'A', name: '기본 원가: 쌀 200 g + 소고기 150 g = 3,40 €',
    run() {
      const e = menuEconomics({ priceCents: 1391, taxRate: 0.07, lines: [
        { ingredientId: 'rice', qty: 200, unit: 'g', precision: 'exact' },
        { ingredientId: 'beef', qty: 150, unit: 'g', precision: 'exact' },
      ] }, ING_BY, 'regular');
      return close(e.costCents, 340) && close(e.netCents, 1300) && close(e.contributionCents, 960) && close(e.costRatio, 340 / 1300);
    },
  },
  {
    id: 'B', name: '가게 단위: 양념 1국자(50 ml) = 0,25 €, 추정으로 표시',
    run() {
      const e = menuEconomics({ priceCents: 1070, taxRate: 0.07, lines: [{ ingredientId: 'sauce', qty: 1, unit: '국자', precision: 'exact' }] }, ING_BY, 'regular');
      return close(e.costCents, 25) && e.hasEstimate === true;
    },
  },
  {
    id: 'C', name: '손질 손실: 양파 100 g, 수율 80 % = 0,25 €',
    run() {
      const e = menuEconomics({ priceCents: 1070, taxRate: 0.07, lines: [{ ingredientId: 'onion', qty: 100, unit: 'g', precision: 'exact', yieldPct: 80 }] }, ING_BY, 'regular');
      return close(e.costCents, 25);
    },
  },
  {
    id: 'D', name: '모르는 가게 단위는 0이 아니라 미완성',
    run() {
      const e = menuEconomics({ priceCents: 1070, taxRate: 0.07, lines: [{ ingredientId: 'rice', qty: 1, unit: '공기', precision: 'rough' }] }, ING_BY, 'regular');
      return e.costCents === null && e.complete === false && e.missing[0].reason === 'shop-unit-unknown';
    },
  },
  {
    id: 'E', name: '무게 재료를 ml로 넣으면 미완성',
    run() {
      const e = menuEconomics({ priceCents: 1070, taxRate: 0.07, lines: [{ ingredientId: 'rice', qty: 100, unit: 'ml', precision: 'exact' }] }, ING_BY, 'regular');
      return e.costCents === null && e.missing[0].reason === 'unit-mismatch';
    },
  },
  {
    id: 'F', name: '손익분기: 고정비 6.000 €, 평균 8,00 € 남음, 26일 → 하루 29그릇',
    run() {
      const r = breakEven({
        profile: { legalForm: 'einzel' },
        settings: { openDays: 26 },
        ingredients: ING,
        fixedCosts: [{ monthlyCents: 600000, source: 'receipt' }],
        menus: [
          { id: 'm1', priceCents: 1391, taxRate: 0.07, mix: 1, lines: [ // 남는 돈 9,60 €
            { ingredientId: 'rice', qty: 200, unit: 'g', precision: 'exact' },
            { ingredientId: 'beef', qty: 150, unit: 'g', precision: 'exact' }] },
          { id: 'm2', priceCents: 856, taxRate: 0.07, mix: 1, lines: [ // 순 8,00 € − 원가 1,60 € = 6,40 €
            { ingredientId: 'beef', qty: 80, unit: 'g', precision: 'exact' }] },
        ],
      });
      return r.status === 'ok' && close(r.avgContributionCents, 800) && close(r.platesPerMonth, 750) && r.platesPerDayRounded === 29;
    },
  },
  {
    id: 'G', name: '소규모사업자: 매입은 세금 포함값, 판매가는 그대로',
    run() {
      const e = menuEconomics({ priceCents: 1000, taxRate: 0.07, lines: [{ ingredientId: 'beef', qty: 100, unit: 'g', precision: 'exact' }] }, ING_BY, 'klein');
      return close(e.costCents, 214) && close(e.netCents, 1000);
    },
  },
  {
    id: 'H', name: '금액 읽기: "1.234,50" "12,5" "12.50" "abc"',
    run() {
      return parseEuro('1.234,50') === 123450 && parseEuro('12,5') === 1250 && parseEuro('12.50') === 1250 && parseEuro('abc') === null;
    },
  },
  {
    id: 'T1', name: '주말 미룸: 2027-01-10(일) → 01-11, 2026-02-15(일) → 02-16',
    run() {
      const a = shiftWeekend(2027, 1, 10);
      const b = shiftWeekend(2026, 2, 15);
      return a.m === 1 && a.d === 11 && b.m === 2 && b.d === 16;
    },
  },
  {
    id: 'T2', name: '사회보험료: 2026년 3월·8월은 27일',
    run() { return thirdLastBankDay(2026, 3) === 27 && thirdLastBankDay(2026, 8) === 27; },
  },
  {
    id: 'T3', name: '2027년 2월 창업한 유한회사: 부가세 매달, 그해 안에 10번',
    run() {
      const r = generateTaxLoop({ legalForm: 'gmbh', foundedOn: '2027-02-01', advisor: true }, 2027);
      const vat = r.events.filter((e) => e.group === 'vat');
      return r.vat.period === 'monthly' && vat.length === 10 && vat[0].date === '2027-03-10';
    },
  },
  {
    id: 'T4', name: '소규모사업자: 부가세 신고 없음',
    run() {
      const r = generateTaxLoop({ legalForm: 'klein', foundedOn: '2024-05-01' }, 2027);
      return r.events.filter((e) => e.group === 'vat').length === 0;
    },
  },
  {
    id: 'T5', name: '세무사 있음: 2025년분 연간 신고 2027-03-01(2/28이 일요일)',
    run() {
      const r = generateTaxLoop({ legalForm: 'einzel', foundedOn: '2020-01-01', advisor: true, priorYearVatCents: 500000 }, 2027);
      const a = r.events.find((e) => e.group === 'annual');
      return a && a.date === '2027-03-01' && a.title.startsWith('2025');
    },
  },
  {
    id: 'T6', name: '직접 신고: 2026년분 기한 2027-07-31(토) → 08-02',
    run() {
      const r = generateTaxLoop({ legalForm: 'einzel', foundedOn: '2020-01-01', advisor: false, priorYearVatCents: 500000 }, 2027);
      const a = r.events.find((e) => e.group === 'annual');
      return a && a.date === '2027-08-02';
    },
  },
  {
    id: 'T7', name: '분기 신고 + 기한 연장: 1분기분 5월 10일',
    run() {
      const r = generateTaxLoop({ legalForm: 'einzel', foundedOn: '2020-01-01', priorYearVatCents: 500000, dauerfrist: true }, 2027);
      const q1 = r.events.find((e) => e.id === 'vat-2027-q1');
      return r.vat.period === 'quarterly' && q1 && q1.date === '2027-05-10';
    },
  },
];

export function runSelfCheck() {
  const results = CASES.map((c) => {
    let pass = false;
    let error = null;
    try { pass = c.run() === true; } catch (e) { error = String(e && e.message); }
    return { id: c.id, name: c.name, pass, error };
  });
  return { results, allPass: results.every((r) => r.pass) };
}
