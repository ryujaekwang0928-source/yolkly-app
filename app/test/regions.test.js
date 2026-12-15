// 주·도시별 규칙, 공휴일, 분기 점검 결과 정리 (2026-12-09)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyState } from '../src/store/schema.js';
import { obligationPlan, applicableRules, nextQuestion, watchList, regionSummary } from '../src/rules/engine.js';
import { easterSunday, holidaysFor, shiftDeadline, isHoliday, partialHolidays } from '../src/rules/holidays.js';
import { CITY_DATA, hebesatz, onlyCity } from '../src/rules/places.js';
import { cleanRuleUpdates, updatesFor, changedRuleIds } from '../src/rules/updates.js';
import { generateTaxLoop } from '../src/tax/loop.js';

const TODAY = '2026-12-09';
const shop = (extra = {}, settings = {}) => {
  const s = emptyState();
  s.profile = { ...s.profile, country: 'DE', state: 'SN', city: 'leipzig', foundedOn: '2027-03-01', ...extra };
  s.settings = { ...s.settings, ...settings };
  return s;
};
const ids = (s) => obligationPlan(s, TODAY).map((x) => x.rule.id);

test('부활절 (손계산 표와 대조)', () => {
  assert.deepEqual(easterSunday(2026), { y: 2026, m: 4, d: 5 });
  assert.deepEqual(easterSunday(2027), { y: 2027, m: 3, d: 28 });
  assert.deepEqual(easterSunday(2028), { y: 2028, m: 4, d: 16 });
});

test('주별 공휴일: 작센 참회 기도일, 바이에른 주현절, 베를린 여성의 날', () => {
  assert.ok(isHoliday('2027-11-17', 'SN'));
  assert.ok(!isHoliday('2027-11-17', 'BY'));
  assert.ok(isHoliday('2027-01-06', 'BY'));
  assert.ok(!isHoliday('2027-01-06', 'SN'));
  assert.ok(isHoliday('2027-03-08', 'BE'));
  assert.ok(isHoliday('2027-03-08', 'MV'));
  assert.ok(isHoliday('2027-09-20', 'TH'));
  // 성체 축일: 작센은 일부 동네만 → 넣지 않고 안내만
  assert.ok(!isHoliday('2027-05-27', 'SN'));
  assert.ok(isHoliday('2027-05-27', 'NW'));
  assert.ok(partialHolidays(2027, 'SN').some((h) => h.id === 'fronleichnam'));
  // 아우크스부르크만 쉬는 날
  assert.ok(isHoliday('2027-08-09', 'BY', 'augsburg') === false); // 8/8 하루뿐
  assert.ok(isHoliday('2028-08-08', 'BY', 'augsburg'));
  assert.ok(!isHoliday('2028-08-08', 'BY', 'muenchen'));
  assert.equal(holidaysFor(2027, 'SN').length, 11);
  assert.equal(holidaysFor(2027, 'BE').length, 10);
});

test('기한이 공휴일이면 다음 평일 (§ 108 Abs. 3 AO)', () => {
  // 2028-10-31(화) 종교개혁일: 작센은 쉬고 바이에른은 아님
  assert.deepEqual([shiftDeadline(2028, 10, 31, 'SN').m, shiftDeadline(2028, 10, 31, 'SN').d], [11, 1]);
  assert.equal(shiftDeadline(2028, 10, 31, 'BY').shifted, false);
  // 바이에른 2028-11-01(수) 모든 성인의 날 → 11-02
  assert.equal(shiftDeadline(2028, 11, 1, 'BY').d, 2);
  // 성탄절 토·일·월이 이어지면 화요일까지 (2027: 25 토, 26 일)
  const x = shiftDeadline(2027, 12, 25, 'SN');
  assert.deepEqual([x.m, x.d], [12, 27]);
});

test('세금 일정이 주 공휴일을 반영한다', () => {
  const base = { legalForm: 'einzel', foundedOn: '2025-01-01', advisor: true, vatPeriod: 'monthly', employees: false, prepay: { income: 'no', trade: 'no' } };
  // 2028년 1월 6일(목)은 바이에른 공휴일 → 1월 10일 기한과 무관. 대신 부가세 11월 10일 등으로 확인
  const sn = generateTaxLoop({ ...base, state: 'SN' }, 2027).events;
  const none = generateTaxLoop({ ...base, state: null }, 2027).events;
  assert.equal(sn.length, none.length);
  for (const e of sn) assert.ok(!isHoliday(e.date, 'SN'), `${e.title} ${e.date}`);
  const loop = generateTaxLoop({ ...base, state: 'SN' }, 2027);
  assert.ok(loop.warnings.some((w) => w.fact === 'HOLIDAYS' && /공휴일/.test(w.text)));
});

test('음식점 허가·신고: 주마다 다른 규칙 하나만', () => {
  const gast = (st, extra) => ids(shop({ state: st, city: null, alcohol: true, ...extra })).filter((i) => /gast-(anzeige|erlaubnis)/.test(i));
  assert.deepEqual(gast('SN'), ['sn-gast-anzeige']);
  assert.deepEqual(gast('BY'), ['gast-erlaubnis']);
  assert.deepEqual(gast('NW'), ['gast-erlaubnis']);
  assert.deepEqual(gast('HE'), ['gast-anzeige-land']);
  assert.deepEqual(gast('BW'), ['bw-gast-anzeige']);
  // 연방법 주라도 술을 안 팔면 허가 없음
  assert.deepEqual(gast('BY', { alcohol: false }), []);
});

test('조건: 소규모사업자·인스타·포장·직원', () => {
  assert.ok(ids(shop({ legalForm: 'einzel' })).includes('de-ust-gastro'));
  assert.ok(!ids(shop({ legalForm: 'klein' })).includes('de-ust-gastro'));
  // 인스타가 연결돼 있으면 묻지 않고 Impressum
  assert.ok(ids(shop({}, { insta: { accountId: 'x' } })).includes('de-impressum'));
  assert.ok(!ids(shop()).includes('de-impressum'));
  assert.ok(ids(shop({ takeaway: true })).includes('de-lucid'));
  assert.ok(!ids(shop({ takeaway: false })).includes('de-mehrweg'));
  const staff = ids(shop({ employees: true }));
  for (const id of ['de-sofortmeldung', 'de-arbeitszeit', 'de-ausweis', 'de-minijob', 'de-gefaehrdung']) assert.ok(staff.includes(id), id);
  assert.ok(!ids(shop({ employees: false })).includes('de-sofortmeldung'));
});

test('질문은 하나씩, 의무 먼저', () => {
  const q = nextQuestion(shop(), TODAY);
  assert.ok(q && q.rule.kind === 'obligation' && q.rule.ask);
  const all = shop({ takeaway: false, b2b: false, online: false, algI: false, pos: false }); // 계산대 질문도 (11단계: 온보딩 스위치와 같은 칸)
  assert.equal(nextQuestion(all, TODAY), null);
});

test('정부안(확정 전)은 할 일로 세지 않고 따로', () => {
  const s = shop();
  assert.ok(!ids(s).includes('watch-kassenpflicht'));
  assert.ok(watchList(s, TODAY).some((x) => x.rule.id === 'watch-kassenpflicht'));
  const r = regionSummary(s, TODAY);
  assert.ok(r.total > 10 && r.local >= 1 && r.watch >= 1);
});

test('도시 영업세율: 모든 도시에 값, 범위 안, 도시국가는 자동 선택', () => {
  for (const [st, list] of Object.entries(CITY_DATA)) {
    for (const [c, [name, rate]] of Object.entries(list)) {
      assert.ok(name && Number.isInteger(rate) && rate >= 200 && rate <= 600, `${st} ${c}`);
      assert.match(c, /^[a-z-]{2,30}$/);
    }
  }
  assert.equal(hebesatz({ state: 'SN', city: 'leipzig' }).rate, 460);
  assert.equal(hebesatz({ state: 'BW', city: 'stuttgart' }).rate, 430);
  assert.equal(onlyCity('BE'), 'berlin');
  assert.equal(onlyCity('SN'), null);
});

test('분기 점검 결과: 출처 없는 항목·http 링크는 버린다', () => {
  const raw = {
    period: '2027-Q1', checkedAt: '2027-01-02',
    items: [
      { ruleId: 'de-minijob', kind: 'changed', scope: 'DE', title: '미니잡 한도', plain: '바뀜', sources: [{ title: 'x', url: 'https://www.minijob-zentrale.de/a' }] },
      { kind: 'new', scope: 'DE-SN', title: '작센 새 의무', plain: '내용', sources: [] },
      { kind: 'new', scope: 'DE-BY', title: '바이에른', plain: '내용', sources: [{ url: 'http://unsafe.example' }] },
      { kind: 'watch', scope: 'DE-BY', title: '바이에른 예고', plain: '내용', sources: [{ url: 'https://www.stmi.bayern.de/x' }] },
      { kind: 'new', scope: 'DE-SN', title: '<script>', plain: 'x', sources: [{ url: 'https://a.de/"onload=' }] },
    ],
  };
  const c = cleanRuleUpdates(raw);
  assert.equal(c.items.length, 2);
  assert.equal(c.dropped, 3);
  assert.equal(updatesFor(c, 'DE-SN-leipzig').length, 1);
  assert.equal(updatesFor(c, 'DE-BY-muenchen').length, 2);
  assert.ok(changedRuleIds(c, 'DE-SN-leipzig').has('de-minijob'));
  assert.equal(cleanRuleUpdates(null), null);
});

test('연방법 주에서는 술 질문을 먼저 묻는다', () => {
  const s = shop({ state: 'BY', city: 'muenchen' });
  assert.equal(nextQuestion(s, TODAY).rule.ask.field, 'alcohol');
});

test('다가오는 공휴일: 2주 안, 해 넘김 포함', async () => {
  const { upcomingHolidays } = await import('../src/rules/holidays.js');
  assert.deepEqual(upcomingHolidays('2026-12-15', 'SN', null, 14).map((h) => h.date), ['2026-12-25', '2026-12-26']);
  assert.deepEqual(upcomingHolidays('2026-12-28', 'BY', null, 14).map((h) => h.date), ['2027-01-01', '2027-01-06']);
  assert.deepEqual(upcomingHolidays('2026-12-28', 'SN', null, 14).map((h) => h.date), ['2027-01-01']);
  assert.deepEqual(upcomingHolidays('2026-12-15', null, null, 14), []);
});
