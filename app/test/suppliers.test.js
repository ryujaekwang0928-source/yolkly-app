// 거래처별 발주: 알리기 → 자동 분류 → 자동 작성 → 사장 1탭 보내기 (자동 발송 없음)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyState, normalize } from '../src/store/schema.js';
import { applyOnboarding } from '../src/core/onboard.js';
import { orderSuggestions, supplierMessage } from '../src/advisor/order.js';
import * as SUP from '../src/core/suppliers.js';
import { orderBlock } from '../src/ui/views/inbox.js';
import { shopView } from '../src/ui/views/v6.js';
import { timelineView } from '../src/ui/views/timeline.js';
import { orderGroupsHtml, deadlineLines } from '../src/ui/views/suppliers.js';
import { projectForStaff } from '../../server/src/perm.js';

const TODAY = '2026-12-16'; // 수요일
const pur = (id, date, note, extra = {}) => ({ id, date, grossCents: 1200, grossAmount: 1200, vatRate: 0.07, entryType: 'purchase', packQty: 6, packUnit: '팩', source: 'receipt', note, ...extra });
function shop(extra = {}) {
  const base = normalize(applyOnboarding(normalize(emptyState()), { kind: 'cafe', name: '서울 카페', me: '루크', open: 7, close: 18, state: 'SN', city: 'leipzig' }, TODAY));
  return normalize({
    ...base,
    ingredients: [
      { id: 'i_milk', name: '우유', de: 'Vollmilch', baseUnit: 'ml', purchases: [
        pur('p1', '2026-12-01', 'METRO Deutschland GmbH · H-Milch 3,5% 1L'),
        pur('p2', '2026-12-05', 'Metro · H-Milch 1L'),
        pur('p3', '2026-12-09', 'Bio-Hof Müller · Milch', { grossCents: 1500, grossAmount: 1500 }),
        pur('p4', '2026-12-12', 'METRO · H-Milch 1L'),
      ] },
      { id: 'i_onion', name: '양파', de: 'Zwiebeln', baseUnit: 'g', purchases: [pur('p5', '2026-12-10', 'Bio-Hof Müller · Zwiebeln', { packQty: 2, packUnit: '망' })] },
      { id: 'i_cup', name: '컵', de: 'Becher', baseUnit: 'pc', purchases: [pur('p6', '2026-12-08', '음성', { source: 'owner', packQty: 100, packUnit: 'pc' })] },
    ],
    stock: {
      i_milk: { qty: 0, unit: '팩', at: `${TODAY}T07:00:00Z`, by: '민수' },
      i_onion: { qty: 0, unit: '망', at: `${TODAY}T07:00:00Z`, by: '민수' },
      i_cup: { qty: 0, unit: 'pc', at: `${TODAY}T07:00:00Z`, by: '민수' },
    },
    ...extra,
  });
}
const ctxOf = (s, extra = {}) => ({ state: s, today: TODAY, hour: 9, ui: { nowMin: 9 * 60, acks: {}, web: { shopId: 'sh_1', role: 'owner', plan: { effectiveTier: 'pro' }, meta: { betaCoreOnly: true } }, ...extra }, check: null });

test('판매처 이름 → 열쇠: 회사 형태를 떼고, 짧은 이름은 긴 이름의 앞 낱말과 같으면 같은 곳', () => {
  assert.equal(SUP.supplierKey('METRO Deutschland GmbH'), 'metro');
  assert.equal(SUP.supplierKey('Bio-Hof Müller'), 'bio hof müller');
  assert.ok(SUP.sameSupplier('metro', 'metro cash carry'));
  assert.ok(!SUP.sameSupplier('bio', 'metro'));
  assert.ok(!SUP.sameSupplier('ab', 'ab mart'), '너무 짧으면 합치지 않음');
  assert.equal(SUP.supplierId('metro'), SUP.supplierId('metro'));
});

test('매입 한 건의 판매처: "판매처 · 품목"일 때만 (출처 표시·한 칸짜리·취소 전표는 아님)', () => {
  assert.equal(SUP.purchaseSupplier({ note: 'METRO · Reis 10kg' }), 'METRO');
  assert.equal(SUP.purchaseSupplier({ note: 'Reis 10kg' }), '', '판매처 없는 영수증 줄');
  assert.equal(SUP.purchaseSupplier({ note: '음성' }), '');
  assert.equal(SUP.purchaseSupplier({ note: '사진 · 메모' }), '');
  assert.equal(SUP.purchaseSupplier({ note: 'Metro · x', stornoOf: 'p0' }), '');
});

test('거래처 카드는 매입 기록에서 저절로 생긴다 (사장 입력 없음)', () => {
  const s = shop();
  const cards = SUP.suppliersOf(s);
  assert.deepEqual(cards.map((c) => c.key), ['metro', 'bio hof müller']);
  assert.equal(cards[0].count, 3, 'METRO Deutschland GmbH · Metro · METRO 는 한 곳');
  assert.ok(cards.every((c) => c.mode === null && !c.saved));
});

test('재료마다 주로 사는 곳: 최근 5건 중 많이 산 곳 · 사장이 고르면 그곳 · 다른 곳은 마지막 값과 함께', () => {
  const s = shop();
  const milk = s.ingredients.find((i) => i.id === 'i_milk');
  const o = SUP.supplierOptions(s, milk);
  assert.equal(o.main.key, 'metro');
  assert.equal(o.picked, false);
  assert.equal(o.others[0].card.key, 'bio hof müller');
  assert.equal(o.others[0].last.grossCents, 1500);
  const bio = SUP.suppliersOf(s).find((c) => c.key === 'bio hof müller');
  const picked = normalize({ ...s, ingredients: s.ingredients.map((i) => (i.id === 'i_milk' ? { ...i, supplierId: bio.id } : i)) });
  assert.equal(SUP.supplierOptions(picked, picked.ingredients.find((i) => i.id === 'i_milk')).main.key, 'bio hof müller');
});

test('발주 제안을 거래처별로 나눈다 · 판매처를 모르는 재료는 "거래처 미정"', () => {
  const s = shop();
  const plan = SUP.orderPlan(s, TODAY, orderSuggestions(s, TODAY), { minutes: 540 });
  const by = Object.fromEntries(plan.map((g) => [g.card ? g.card.key : '', g.items.map((it) => it.ingredientId)]));
  assert.deepEqual(by.metro, ['i_milk']);
  assert.deepEqual(by['bio hof müller'], ['i_onion']);
  assert.deepEqual(by[''], ['i_cup']);
  assert.equal(plan.at(-1).card, null, '미정은 맨 뒤');
});

test('주문 방식·요일·마감: 오늘 주문일인지, 마감까지 남은 시간, 지난 마감', () => {
  const bio = SUP.supplierId('bio hof müller');
  const s = shop({ suppliers: [{ id: bio, name: 'Bio-Hof Müller', mode: 'send', channel: 'whatsapp', phone: '0170 1234567', cutoff: '11:00', days: [1, 3, 5] },
    { name: 'METRO', mode: 'send', channel: 'email', email: 'bestellung@metro.example', cutoff: '14:00', days: [2] }] });
  const plan = SUP.orderPlan(s, TODAY, orderSuggestions(s, TODAY), { minutes: 540 });
  const g = plan.find((x) => x.card && x.card.key === 'bio hof müller');
  assert.equal(g.dayOk, true);
  assert.equal(g.minutesLeft, 120);
  assert.equal(g.late, false);
  const m = plan.find((x) => x.card && x.card.key === 'metro');
  assert.equal(m.dayOk, false, '수요일은 METRO 주문일 아님');
  assert.equal(m.nextDay, 2);
  const late = SUP.orderPlan(s, TODAY, orderSuggestions(s, TODAY), { minutes: 700 }).find((x) => x.card && x.card.key === 'bio hof müller');
  assert.equal(late.late, true);
  // 홈 마감 줄: 오늘·마감 전·보내는 곳만, 피크엔 60분 안만
  assert.deepEqual(SUP.orderDeadlines(plan).map((l) => [l.name, l.cutoff, l.soon]), [['Bio-Hof Müller', '11:00', true]]);
  assert.equal(SUP.orderDeadlines(plan, { peak: true }).length, 0);
});

test('보낼 글: 보내는 곳 = 독일어 주문 · 정해진 날 = 다음 배달에 더하기 · 가서 사는 곳 = 한국어 장보기 목록', () => {
  const items = [{ ingredientId: 'i', name: '우유', de: 'Vollmilch', qty: 6, unit: '팩' }];
  const card = { name: 'Bio-Hof Müller' };
  assert.match(supplierMessage({ card, mode: 'send', items }, 'de', '서울 카페 (체험)'), /Hallo Bio-Hof Müller,\nwir möchten bitte bestellen:\n- 6 Packung Vollmilch/);
  assert.match(supplierMessage({ card, mode: 'standing', items }, 'de'), /bei der nächsten Lieferung zusätzlich/);
  assert.match(supplierMessage({ card, mode: 'pickup', items }, 'de'), /\[Bio-Hof Müller\] 장보기 목록\n- 우유 \(Vollmilch\) 6팩/);
});

test('보내기 링크: 사람이 마지막에 보낸다 (WhatsApp 대화창 · 메일 앱 · 전화 · 웹샵), 연락처 없으면 묻기', () => {
  const wa = SUP.normalizeSupplier({ name: 'Bio-Hof', mode: 'send', channel: 'whatsapp', phone: '0170 123 4567' });
  assert.equal(wa.phone, '+491701234567');
  assert.match(SUP.sendLink(wa, 'Hallo'), /^https:\/\/wa\.me\/491701234567\?text=Hallo$/);
  const em = SUP.normalizeSupplier({ name: 'Metro', mode: 'send', channel: 'email', email: 'bestellung@metro.example' });
  assert.match(SUP.sendLink(em, 'a b', '서울 카페'), /^mailto:bestellung@metro\.example\?subject=Bestellung/);
  assert.equal(SUP.sendLink(SUP.normalizeSupplier({ name: 'X', mode: 'send', channel: 'phone', phone: '+49 341 1234567' }), 'x'), 'tel:+493411234567');
  assert.equal(SUP.normalizeSupplier({ name: 'X', mode: 'send', channel: 'web', url: 'javascript:alert(1)' }).url, '');
  assert.equal(SUP.normalizeSupplier({ name: 'X', email: 'not-mail' }).email, '');
  assert.equal(SUP.needsContact(SUP.normalizeSupplier({ name: 'X', mode: 'send', channel: 'whatsapp' })), true);
  assert.deepEqual(SUP.normalizeSupplier({ name: 'X', days: [1, 1, 9, 'x', 3], cutoff: '25:00' }).days, [1, 3]);
  assert.equal(SUP.normalizeSupplier({ name: 'X', cutoff: '25:00' }).cutoff, '');
});

test('저장 모양: 옛 상태는 거래처 []· 이상한 재료 supplierId 는 버림', () => {
  assert.deepEqual(normalize(emptyState()).suppliers, []);
  const s = normalize({ ...emptyState(), ingredients: [{ id: 'a', name: 'x', supplierId: '<script>' }, { id: 'b', name: 'y', supplierId: 'sx_abc' }] });
  assert.equal(s.ingredients[0].supplierId, undefined);
  assert.equal(s.ingredients[1].supplierId, 'sx_abc');
});

test('화면: 처음 보는 거래처는 주문 방식을 한 번 묻고, 저장 뒤에는 WhatsApp 보내기 1탭 · 자동 발송 버튼 없음', () => {
  const first = orderBlock(ctxOf(shop()));
  assert.match(first.html, /METRO Deutschland GmbH에는 어떻게 주문하세요\?|METRO에는 어떻게 주문하세요\?|Metro에는 어떻게 주문하세요\?/);
  assert.match(first.html, /data-act="sup-mode"/);
  assert.match(first.html, /거래처 미정/);
  const bio = SUP.supplierId('bio hof müller');
  const s = shop({ suppliers: [{ id: bio, name: 'Bio-Hof Müller', mode: 'send', channel: 'whatsapp', phone: '0170 1234567', cutoff: '11:00' }] });
  const html = orderGroupsHtml(ctxOf(s)).html;
  assert.match(html, /href="https:\/\/wa\.me\/491701234567\?text=Hallo%20Bio-Hof%20M%C3%BCller/);
  assert.match(html, /data-act="sup-send"/);
  assert.match(html, /마감 11:00 · 2시간 남음/);
  assert.doesNotMatch(html, /자동 발주|자동으로 보냄|auto-send/i);
  // 나중에 고르기를 누르면 이번엔 복사로
  assert.match(orderGroupsHtml(ctxOf(shop(), { supLater: { [SUP.supplierId('metro')]: true } })).html, /data-act="sup-copy" data-id="sx_/);
});

test('홈: 다가오는 주문 마감 줄 · 가게 탭: 거래처 목록', () => {
  const bio = SUP.supplierId('bio hof müller');
  const s = shop({ suppliers: [{ id: bio, name: 'Bio-Hof Müller', mode: 'send', channel: 'whatsapp', phone: '0170 1234567', cutoff: '11:00' }] });
  assert.match(deadlineLines(ctxOf(s)), /Bio-Hof Müller 주문 마감 11:00 · 1개/);
  assert.match(timelineView(ctxOf(s, { nowMin: 7 * 60 + 30 })), /day-orders/, '오픈 시간엔 보임');
  assert.doesNotMatch(timelineView(ctxOf(s)), /day-orders/, '9시 피크에는 60분 안 마감만');
  const shopHtml = shopView(ctxOf(s));
  assert.match(shopHtml, /거래처/);
  assert.match(shopHtml, /주문 방식 미정 1곳/);
});

test('직원 응답에는 거래처(연락처·마감)가 없다', () => {
  const bio = SUP.supplierId('bio hof müller');
  const s = shop({ suppliers: [{ id: bio, name: 'Bio-Hof Müller', mode: 'send', channel: 'whatsapp', phone: '0170 1234567', email: 'a@b.de', cutoff: '11:00' }] });
  const out = projectForStaff(s, { role: 'staff', member_key: 'mb_x', delegated: [], name: '민수' });
  const json = JSON.stringify(out);
  assert.equal(out.suppliers, undefined);
  assert.ok(!json.includes('491701234567') && !json.includes('a@b.de'));
});

test('개인정보 처리방침에 거래처 항목 (독·한)', () => {
  const ds = readFileSync(new URL('../public/datenschutz.html', import.meta.url), 'utf8');
  assert.match(ds, /<td>Lieferanten<\/td>/);
  assert.match(ds, /거래처:/);
});
