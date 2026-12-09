// 둘러보기용 예시 가게. 가격은 지어낸 예시이며 화면에 '예시'로 표시한다.
const P = (date, gross, vat, qty, unit, source) => ({ date, grossCents: gross, vatRate: vat, packQty: qty, packUnit: unit, source });

export function sampleData(base) {
  const d = '2026-11-20';
  const ing = [
    { id: 's_rice', name: '쌀', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 2490, 0.07, 10, 'kg', 'receipt')] },
    { id: 's_beef', name: '소고기(불고기용)', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 1890, 0.07, 1, 'kg', 'receipt')] },
    { id: 's_pork', name: '돼지고기 앞다리', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 949, 0.07, 1, 'kg', 'receipt')] },
    { id: 's_kimchi', name: '김치', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 699, 0.07, 1, 'kg', 'quote')] },
    { id: 's_gochujang', name: '고추장', baseUnit: 'g', shopUnits: { 숟가락: { amount: 20, unit: 'g' } }, purchases: [P(d, 349, 0.07, 500, 'g', 'receipt')] },
    { id: 's_tofu', name: '두부', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 179, 0.07, 400, 'g', 'receipt')] },
    { id: 's_egg', name: '계란', baseUnit: 'pc', shopUnits: {}, purchases: [P(d, 299, 0.07, 10, 'pc', 'receipt')] },
    { id: 's_onion', name: '양파', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 149, 0.07, 1, 'kg', 'estimate')] },
    { id: 's_sprout', name: '콩나물', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 199, 0.07, 500, 'g', 'owner')] },
    { id: 's_tteok', name: '떡볶이떡', baseUnit: 'g', shopUnits: {}, purchases: [P(d, 299, 0.07, 500, 'g', 'receipt')] },
    { id: 's_sesame', name: '참기름', baseUnit: 'ml', shopUnits: { 숟가락: { amount: 10, unit: 'ml' } }, purchases: [P(d, 799, 0.07, 500, 'ml', 'receipt')] },
    { id: 's_cola', name: '콜라 0,33 L', baseUnit: 'pc', shopUnits: {}, purchases: [P(d, 1399, 0.19, 24, 'pc', 'quote')] },
    { id: 's_glass', name: '당면', baseUnit: 'g', shopUnits: {}, purchases: [] },
  ];
  const L = (ingredientId, qty, unit, precision = 'exact', yieldPct = 100) => ({ ingredientId, qty, unit, precision, yieldPct });
  const menus = [
    { id: 's_m1', name: '불고기 덮밥', priceCents: 1490, taxRate: 0.07, lines: [L('s_rice', 180, 'g'), L('s_beef', 150, 'g'), L('s_onion', 50, 'g', 'exact', 90), L('s_sesame', 1, '숟가락', 'rough')] },
    { id: 's_m2', name: '비빔밥', priceCents: 1350, taxRate: 0.07, lines: [L('s_rice', 180, 'g'), L('s_beef', 50, 'g'), L('s_sprout', 60, 'g', 'rough'), L('s_egg', 1, 'pc'), L('s_gochujang', 1, '숟가락', 'rough'), L('s_sesame', 1, '숟가락', 'rough')] },
    { id: 's_m3', name: '김치찌개', priceCents: 1290, taxRate: 0.07, lines: [L('s_kimchi', 200, 'g'), L('s_pork', 100, 'g'), L('s_tofu', 150, 'g'), L('s_onion', 50, 'g', 'exact', 90), L('s_rice', 180, 'g')] },
    { id: 's_m4', name: '떡볶이', priceCents: 950, taxRate: 0.07, lines: [L('s_tteok', 250, 'g'), L('s_gochujang', 2, '숟가락', 'rough'), L('s_onion', 30, 'g'), L('s_egg', 1, 'pc')] },
    { id: 's_m5', name: '콜라', priceCents: 350, taxRate: 0.19, lines: [L('s_cola', 1, 'pc')] },
    { id: 's_m6', name: '잡채', priceCents: 1190, taxRate: 0.07, lines: [L('s_glass', 100, 'g', 'rough'), L('s_beef', 40, 'g'), L('s_onion', 40, 'g'), L('s_sesame', 1, '국자', 'rough')] },
  ].map((m) => ({ ...m, mix: null, hidden: false, history: [], updatedAt: d }));
  const fixedCosts = [
    { id: 's_f1', name: '임대료', monthlyCents: 280000, source: 'receipt' },
    { id: 's_f2', name: '인건비', monthlyCents: 420000, source: 'estimate' },
    { id: 's_f3', name: '전기·가스', monthlyCents: 65000, source: 'estimate' },
    { id: 's_f4', name: '보험', monthlyCents: 12000, source: 'quote' },
    { id: 's_f5', name: '세무사', monthlyCents: 25000, source: 'quote' },
    { id: 's_f6', name: '기타', monthlyCents: 30000, source: 'estimate' },
  ];
  return {
    ...base,
    sample: true,
    profile: {
      ...base.profile,
      shopName: base.profile.shopName || '예시 한식당',
      legalForm: base.profile.legalForm || 'einzel',
      foundedOn: base.profile.foundedOn || '2027-01-15',
      employees: base.profile.legalForm ? base.profile.employees : true,
    },
    ingredients: ing,
    menus,
    fixedCosts,
  };
}
