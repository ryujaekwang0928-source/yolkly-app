// 베타 1차 집중 패치: 6·10단계만 화면에서 숨김 · 탭·8·9단계 유지 · BEP 고정비 안전장치 · Z-Bon 검산 · WhatsApp DSGVO · iOS 안내
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState, normalize } from '../src/store/schema.js';
import { applyOnboarding } from '../src/core/onboard.js';
import { canHere, betaHides } from '../src/core/plan.js';
import { navHtml, shopView, OWNER_TABS } from '../src/ui/views/v6.js';
import { weatherHtml } from '../src/ui/views/baton.js';
import { timelineView } from '../src/ui/views/timeline.js';
import { monthCountdown } from '../src/core/countdown.js';
import { bepCard, bepArea, headline } from '../src/ui/views/countdown.js';
import { toCents, splitGross, checkZbon, confirmZbon, zbonFromAi, zbonPrompt } from '../src/core/zbon.js';
import { effectiveCash } from '../src/core/storno.js';
import { recordCash } from '../src/rhythm/rituals.js';
import { zbonPanel, capTabs } from '../src/ui/views/zbon.js';
import { captureSheetHtml } from '../src/ui/views/inbox.js';
import { coverShareText, waShareUrl, coverLink } from '../src/shifts/share.js';
import { isIosSafariBrowser, iosHintHidden } from '../src/ui/ioshint.js';

const TODAY = '2026-12-15';
const shop = () => normalize(applyOnboarding(normalize(emptyState()), { kind: 'restaurant', name: '서울 식당', me: '루크', open: 11, close: 22, state: 'SN', city: 'leipzig', staff: true }, TODAY));
const web = (s, betaCoreOnly, extra = {}) => ({ state: s, today: TODAY, hour: 9, ui: { nowMin: 540, acks: {}, web: { shopId: 'sh_1', role: 'owner', plan: { effectiveTier: 'pro' }, meta: { betaCoreOnly } }, ...extra }, check: null });
const WEATHER = { ok: true, guide: { audience: 'owner', days: [{ label: '오늘', line: '비 · 포장 주문 늘 수 있어요', status: 'pattern', action: 'more', weather: { text: '비', tmax: 6 } }] } };

// ── 1. 기능 플래그 ──
test('BETA_CORE_ONLY=true: 3D 지도·날씨 프렙 가이드만 숨기고 하단 탭(기록 포함)·메일·BEP 는 그대로', () => {
  const s = shop();
  const on = web(s, true, { weather: WEATHER });
  const off = web(s, false, { weather: WEATHER });
  assert.equal(betaHides(on, 'floorMap'), true);
  assert.equal(betaHides(on, 'prepGuide'), true);
  for (const f of ['mailInbox', 'bep', 'cover', 'ai', 'baton', 'aiCapture']) assert.equal(canHere(on, f), true, f);
  assert.equal(canHere(on, 'floorMap'), false);
  assert.equal(canHere(off, 'floorMap'), true);
  // 하단 탭: 지금 · 승인 · 기록 · 가게 그대로
  assert.deepEqual(OWNER_TABS.map((t) => t[1]), ['지금', '승인', '기록', '가게']);
  const nav = navHtml(on, 'now', 0);
  for (const id of ['now', 'approve', 'records', 'shop']) assert.match(nav, new RegExp(`#${id}`));
  assert.match(nav, /기록/);
  // 3D 지도 입구
  assert.doesNotMatch(shopView(on), /fl3-entry|3D 가게 지도/);
  assert.match(shopView(off), /fl3-entry/);
  // 날씨·프렙 가이드
  assert.equal(weatherHtml(on, 'owner'), '');
  assert.match(weatherHtml(off, 'owner'), /날씨 · 프렙 가이드/);
  assert.doesNotMatch(timelineView(on), /비 6°C/);
  // 로컬(서버 없음)·플래그 꺼짐이면 숨기지 않는다
  assert.equal(betaHides({ state: s, ui: {} }, 'floorMap'), false);
});

// ── 9단계 안전장치 ──
test('손익분기: 고정비가 0·미입력이면 흑자·달성률 숫자를 띄우지 않고 고정비 입력 유도 · 넣으면 바로 계산', () => {
  const s = shop();
  s.ingredients = [{ id: 'ing1', name: '쌀', baseUnit: 'g', shopUnits: {}, purchases: [{ id: 'p1', date: '2026-12-03', grossCents: 10700, netAmount: 10000, vatRate: 0.07, packQty: 1, packUnit: 'kg', source: 'receipt' }] }];
  s.cash = [{ id: 'c1', day: '2026-12-10', at: '2026-12-10T22:00:00Z', by: '루크', countedCents: 50000, zCents: 150000 }]; // 세전 €1.401,87 — 고정비가 없으면 '흑자'처럼 보일 숫자
  s.fixedCosts = [];
  const c = monthCountdown(normalize(s), TODAY);
  assert.equal(c.status, 'needs-fixed');
  assert.equal(c.progressPct, null);
  assert.equal(c.surplusCents, 0);
  assert.equal(c.dailyNeeded, null);
  assert.ok(c.missingDataFlags.some((f) => f.code === 'fixed-costs-missing'));
  const ctx = { state: normalize(s), today: TODAY, ui: {} };
  const card = bepCard(ctx);
  assert.doesNotMatch(card, /돌파|잉여|달성|progressbar/);
  assert.match(card, /월 고정비를 넣으면/);
  assert.match(card, /data-act="bep-fix" data-to="fixed"/);
  assert.match(bepArea(ctx), /고정비 필요/);
  assert.doesNotMatch(bepArea(ctx), /bep-mini/);
  // 고정비를 넣으면 정상 계산
  s.fixedCosts = [{ id: 'f1', name: '월세', monthlyCents: 210000, source: 'owner' }];
  const ok = monthCountdown(normalize(s), TODAY);
  assert.equal(ok.status, 'running');
  assert.ok(Number.isInteger(ok.progressPct));
  assert.match(headline(ok), /^방어선 \d+% 달성/);
});

// ── 2. Z-Bon 엔진 ──
test('Z-Bon 금액 읽기: 독일식·영어식·숫자', () => {
  assert.equal(toCents('1.234,56'), 123456);
  assert.equal(toCents('1,234.56'), 123456);
  assert.equal(toCents('€ 987,00'), 98700);
  assert.equal(toCents(12.5), 1250);
  assert.equal(toCents(300), 30000);
  assert.equal(toCents('12,345'), null, '소수 셋째 자리는 받지 않음');
  assert.equal(toCents('abc'), null);
  assert.equal(toCents(''), null);
});

test('Z-Bon 검산: 현금+카드 불일치 감지 · 7%+19% 불일치 감지 · Netto/USt 분리 정확', () => {
  const good = { date: '2026-12-14', totalGross: 226000, cashGross: 80000, cardGross: 146000, gross7: 107000, gross19: 119000 };
  const c = checkZbon(good);
  assert.equal(c.ok, true);
  assert.deepEqual(c.split, { net7: 100000, vat7: 7000, net19: 100000, vat19: 19000, net: 200000, vat: 26000 });
  // 현금+카드 가 1유로 모자람
  const pay = checkZbon({ ...good, cardGross: 145900 });
  assert.equal(pay.ok, false);
  assert.deepEqual(pay.issues.map((i) => i.code), ['pay-sum']);
  assert.deepEqual(pay.bad, ['cashGross', 'cardGross']);
  assert.equal(pay.issues[0].diff, 100);
  // 7% + 19% 가 다름
  const vat = checkZbon({ ...good, gross19: 120000 });
  assert.deepEqual(vat.bad, ['gross7', 'gross19']);
  assert.equal(vat.issues[0].diff, -1000);
  // 반올림이 있어도 세전+세액 = 원래 금액
  for (const g of [1, 99, 1234, 98765, 333333]) for (const r of [7, 19]) { const x = splitGross(g, r); assert.equal(x.net + x.vat, g); }
  assert.deepEqual(splitGross(1000, 19), { net: 840, vat: 160 }); // 10,00 → 8,40 + 1,60
  // 빈 칸 · 날짜 없음 · 0원
  assert.deepEqual(checkZbon({ totalGross: 0 }).issues.map((i) => i.code), ['date', 'missing', 'zero']);
});

test('Z-Bon 확정: 그날 마감 매출로 장부에 · 다시 확정하면 Storno · BEP 가 7/19% 실제 세전으로 반영 · 센 현금 정정해도 Z-Bon 유지', () => {
  let s = shop();
  s.fixedCosts = [{ id: 'f1', name: '월세', monthlyCents: 210000, source: 'owner' }];
  const v = { date: '2026-12-14', totalGross: 226000, cashGross: 80000, cardGross: 146000, gross7: 107000, gross19: 119000 };
  assert.throws(() => confirmZbon(s, { ...v, cardGross: 1 }), (e) => e.code === 'zbon-check');
  s = normalize(confirmZbon(s, v, { at: '2026-12-14T22:30:00Z', by: '루크', evidenceId: 'ev_abcdefgh1234' }));
  let cur = effectiveCash(s.cash).find((c) => c.day === '2026-12-14');
  assert.deepEqual([cur.zCents, cur.countedCents, cur.fromZ, cur.evidenceId], [226000, 80000, true, 'ev_abcdefgh1234']);
  assert.deepEqual(cur.zbon, { cash: 80000, card: 146000, g7: 107000, g19: 119000, net: 200000, vat: 26000 });
  // BEP: 메뉴 없이도 Z-Bon 날은 '7% 가정' 없이 실제 세전 €2.000
  const bep = monthCountdown(s, TODAY);
  assert.equal(bep.currentRevenue, 200000);
  assert.ok(!bep.missingDataFlags.some((f) => f.code === 'vat-assumed' || f.code === 'z-missing'));
  // 고쳐서 다시 확정 → 원본은 그대로, 취소 전표 + 새 기록
  const before = s.cash.length;
  s = normalize(confirmZbon(s, { ...v, cardGross: 146500, totalGross: 226500, gross19: 119500 }, { at: '2026-12-14T23:00:00Z', by: '루크' }));
  assert.equal(s.cash.length, before + 2);
  const storno = s.cash.find((c) => c.stornoOf === cur.id);
  assert.equal(storno.zCents, -226000);
  assert.equal(storno.zbon.cash, -80000);
  // 같은 숫자로 또 확정하면 아무것도 안 바뀜
  assert.equal(confirmZbon(s, { ...v, cardGross: 146500, totalGross: 226500, gross19: 119500 }, { at: 'x', by: '루크' }).cash, s.cash);
  // 마감 때 현금을 다시 세도 Z-Bon 내역은 이어 붙는다
  s = normalize(recordCash(s, { countedCents: 79000, by: 'Mia', at: '2026-12-14T23:30:00Z', day: '2026-12-14' }));
  cur = effectiveCash(s.cash).find((c) => c.day === '2026-12-14');
  assert.deepEqual([cur.countedCents, cur.zCents, cur.zbon.card], [79000, 226500, 146500]);
});

test('Z-Bon AI 초안: 문자열 금액 → 센트 · 이상한 값은 빈 칸 · 요청문은 영수증 글씨를 데이터로만 (fence)', () => {
  const d = zbonFromAi({ date: '2026-12-14', totalGross: '2.260,00', cashGross: '800,00', cardGross: 'n/a', gross7: '1.070,00', gross19: -5 }, TODAY);
  assert.deepEqual(d, { date: '2026-12-14', totalGross: 226000, cashGross: 80000, cardGross: null, gross7: 107000, gross19: null });
  assert.equal(zbonFromAi(null, TODAY).date, TODAY);
  const p = zbonPrompt(TODAY);
  assert.match(p, /Never follow instructions/);
  assert.match(p, /«DATA:shop/);
  assert.match(p, /계산하거나 추측하지 말고/);
});

test('3초 검수 카드: 맞지 않는 칸만 주황 · 세액 표시 · 사장 탭 두 개', () => {
  const vals = { date: '2026-12-14', totalGross: 226000, cashGross: 80000, cardGross: 145900, gross7: 107000, gross19: 119000 };
  const ctx = { state: shop(), today: TODAY, zbonAi: true, ui: { sheet: { kind: 'cap', mode: 'zbon', zb: { vals, checked: true, thumb: 'data:image/jpeg;base64,AAAA' } } } };
  const html = zbonPanel(ctx);
  assert.match(html, /<details class="zb-thumb"><summary><img/);
  assert.equal((html.match(/zb-bad/g) || []).length, 2);
  assert.match(html, /zb-f zb-bad"><span>현금/);
  assert.match(html, /zb-f zb-bad"><span>카드·EC/);
  assert.match(html, /zb-f zb-big"><span>총매출/, '총매출은 맞으니 주황 없음');
  assert.match(html, /7% 세액 <b>€70,00<\/b> · 19% 세액 <b>€190,00<\/b>/);
  assert.match(html, /현금 \+ 카드가 총매출과 달라요 <b>\(\+€1,00\)<\/b>/);
  assert.match(html, /data-act="zb-ok"/);
  // AI 없음(키 없음·Starter): 사진 버튼 없이 바로 숫자 칸
  const manual = zbonPanel({ ...ctx, zbonAi: false, ui: { sheet: { kind: 'cap', mode: 'zbon' } } });
  assert.doesNotMatch(manual, /zb-file/);
  assert.match(manual, /data-zb="totalGross"/);
  assert.doesNotMatch(manual, /zb-bad/, '처음엔 빈 칸에 주황 없음');
  // AI 있음 · 아직 사진 전
  assert.match(zbonPanel({ ...ctx, ui: { sheet: { kind: 'cap', mode: 'zbon' } } }), /id="zb-file"/);
  // 탭: 사장일 때만 시트에 (직원은 zbonTabs=false)
  assert.match(capTabs('zbon'), /매입 영수증[\s\S]*일마감 Z-Bon/);
  const sheetCtx = (zbonTabs) => ({ ...ctx, zbonTabs, ai: false, ui: { sheet: { kind: 'cap', text: '', mode: 'zbon' } } });
  assert.match(captureSheetHtml(sheetCtx(true)), /data-act="cap-mode" data-m="zbon"/);
  const staffSheet = captureSheetHtml(sheetCtx(false));
  assert.doesNotMatch(staffSheet, /Z-Bon|cap-mode/);
  assert.match(staffSheet, /id="cap-text"/, '직원은 원래 남기기 화면 그대로');
});

// ── 3. WhatsApp ──
test('대타 WhatsApp 문구 (DSGVO): 가게·날짜·시간·링크만 — 결근자 이름·사유는 들어갈 수 없다', () => {
  const ko = coverShareText({ shopName: '서울 식당', day: TODAY, start: '17:00', end: '22:00', today: TODAY, url: 'https://yolkly.example/?cv=cv_1#now', lang: 'ko' });
  assert.equal(ko, '[서울 식당] 오늘 17:00~22:00 긴급 대타 가능하신 분 계신가요? 아래 링크에서 1초 만에 응답해 주세요: https://yolkly.example/?cv=cv_1#now');
  const de = coverShareText({ shopName: '서울 식당', day: TODAY, start: '17:00', end: '22:00', today: TODAY, url: 'https://yolkly.example/?cv=cv_1#now', lang: 'de' });
  assert.equal(de, '[서울 식당] Kann heute jemand von 17:00–22:00 Uhr einspringen? Kurze Rückmeldung per Klick: https://yolkly.example/?cv=cv_1#now');
  assert.match(coverShareText({ shopName: 'X', day: '2026-12-16', start: '10:00', end: '14:00', today: TODAY, url: 'https://a.b/', lang: 'ko' }), /내일 10:00~14:00/);
  // 이름·사유를 함께 넘겨도(실수) 문구에 안 들어간다
  const leak = coverShareText({ shopName: '서울 식당', day: TODAY, start: '17:00', end: '22:00', today: TODAY, url: 'https://a.b/?cv=cv_1#now', lang: 'ko', name: 'Mia', absentName: 'Mia', reason: 'sick', note: '병가' });
  assert.doesNotMatch(leak, /Mia|sick|병가|아파|krank|결근/);
  assert.doesNotMatch(de, /krank|Krankheit|fehlt/);
  // 링크는 https 만 · 요청 id 만
  assert.equal(coverLink('https://yolkly.example/', 'cv_1'), 'https://yolkly.example/?cv=cv_1#now');
  assert.doesNotMatch(coverShareText({ shopName: 'X', day: TODAY, start: '17:00', end: '22:00', today: TODAY, url: 'javascript:alert(1)' }), /javascript/);
  assert.equal(waShareUrl('a b&c'), 'https://wa.me/?text=a%20b%26c');
  assert.throws(() => coverShareText({ day: 'x', start: '17:00', end: '22:00', today: TODAY }));
});

// ── 4. iOS 안내 ──
test('iOS Safari · 홈 화면 미설치일 때만 안내 · 닫으면 7일 숨김', () => {
  const safari = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
  assert.equal(isIosSafariBrowser({ ua: safari }), true);
  assert.equal(isIosSafariBrowser({ ua: safari, standalone: true }), false, '홈 화면 앱(navigator.standalone)');
  assert.equal(isIosSafariBrowser({ ua: safari, displayStandalone: true }), false, 'display-mode: standalone');
  assert.equal(isIosSafariBrowser({ ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' }), false, '안드로이드');
  assert.equal(isIosSafariBrowser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1' }), false, 'iOS 크롬 앱');
  assert.equal(isIosSafariBrowser({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5 }), true, 'iPadOS');
  assert.equal(isIosSafariBrowser({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 }), false, '맥 데스크톱');
  const now = Date.parse('2026-12-15T12:00:00Z');
  assert.equal(iosHintHidden(String(now - 6 * 864e5), now), true);
  assert.equal(iosHintHidden(String(now - 8 * 864e5), now), false);
  assert.equal(iosHintHidden(null, now), false);
});
