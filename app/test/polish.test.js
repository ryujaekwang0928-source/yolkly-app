// 2026-12-09 휴대폰 실사용 점검에서 고친 것들이 다시 깨지지 않게
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { teamOf, activeMember } from '../src/ui/views/inbox.js';
import { obligationPlan } from '../src/rules/engine.js';
import { orderMessage, shopTitle, hasHangul } from '../src/advisor/order.js';
import { hashTag, captionDraft } from '../src/advisor/marketing.js';
import { windowOf, currentRitual } from '../src/rhythm/rituals.js';
import { setLang, T } from '../src/ui/i18n.js';
import { statusOf } from '../src/ui/views/tax.js';
import { readFileSync } from 'node:fs';

const shop = (over = {}) => normalize({ ...emptyState(), ...over });

test('웹앱 팀: 사장이 두 번 나오지 않고, 모르는 사람은 사장이 아니라 직원으로', () => {
  const s = shop({ team: [{ id: 'mb_own1', name: '박하나', role: 'owner' }, { id: 'mb_mia1', name: 'Mia', role: 'staff' }] });
  assert.equal(teamOf(s).filter((m) => m.role === 'owner').length, 1);
  const lost = { ...s, settings: { ...s.settings, activeMember: 'mb_unknown' } };
  assert.equal(activeMember(lost).role, 'staff');
  // 예전(이름 고르기) 가게: 자리표시 사장은 그대로
  const local = shop({ team: [{ id: 'mb_mia1', name: 'Mia', role: 'staff' }] });
  assert.equal(teamOf(local)[0].role, 'owner');
  assert.equal(activeMember(local).role, 'owner');
});

test('Yolkly 쓰기 전 기한은 "지남"이 아니라 확인할 일, 아직 안 했다고 하면 다시 지남', () => {
  const base = { country: 'DE', state: 'SN', city: 'leipzig', foundedOn: '2024-03-01' };
  const before = obligationPlan(shop({ profile: { ...emptyState().profile, ...base } }), '2026-12-09');
  assert.ok(before.some((x) => x.overdue), '쓰기 시작한 날이 없으면 예전처럼 지남');
  const s = shop({ profile: { ...emptyState().profile, ...base, joinedOn: '2026-12-01' } });
  const plan = obligationPlan(s, '2026-12-09');
  const pre = plan.filter((x) => x.task === 'prejoin');
  assert.ok(pre.length > 0);
  assert.ok(pre.every((x) => !x.overdue && !x.open));
  const id = pre[0].rule.id;
  const again = obligationPlan({ ...s, tasks: { ...s.tasks, [id]: 'notyet' } }, '2026-12-09').find((x) => x.rule.id === id);
  assert.equal(again.overdue, true);
  // 세금표: 쓰기 전 달은 회색
  assert.equal(statusOf(s, { date: '2026-11-10', id: 'x', group: 'payroll' }, '2026-12-09'), 'pre');
});

test('거래처 주문: 독일어 이름, 양을 모르면 물음표 대신 "Menge wie üblich", 가게 이름의 괄호 메모는 빼고', () => {
  const msg = orderMessage([{ name: '계란', de: 'Eier', qty: null, unit: 'pc', supplier: '' }, { name: '양파', de: 'Zwiebeln', qty: 5, unit: 'kg', supplier: '' }], 'de', '하나 키친 (체험)');
  assert.match(msg, /- Eier \(Menge wie üblich\)/);
  assert.match(msg, /- 5 kg Zwiebeln/);
  assert.doesNotMatch(msg, /\?|계란|체험/);
  assert.equal(shopTitle('하나 키친 (체험)'), '하나 키친');
  assert.ok(hasHangul('계란') && !hasHangul('Eier'));
});

test('캡션: 해시태그는 글자·숫자만, 독일어 글에는 메뉴의 독일어 이름', () => {
  assert.equal(hashTag('하나 키친 (체험)'), '하나키친');
  assert.equal(hashTag("Mama's Küche!"), 'MamasKüche');
  const s = shop({ profile: { ...emptyState().profile, shopName: '하나 키친 (체험)', city: 'leipzig' }, menus: [{ id: 'm1', name: '불고기 덮밥', de: 'Bulgogi-Reisschale', priceCents: 1290, taxRate: 0.07, lines: [] }] });
  const c = captionDraft({ kind: 'use-up', title: '불고기 덮밥', key: 'k' }, s, 'de');
  assert.match(c, /Bulgogi-Reisschale/);
  assert.match(c, /#하나키친 /);
  assert.doesNotMatch(c, /불고기|\(/);
});

test('루틴 시간 창은 영업시간을 따른다 (11시에 여는 가게는 9시부터 오픈)', () => {
  const s = shop({ settings: { ...emptyState().settings, openHour: 11, closeHour: 23 } });
  assert.deepEqual(windowOf(s, 'open'), [9, 12]);
  assert.equal(currentRitual(s, '2026-12-09', 6), null);
  assert.equal(currentRitual(s, '2026-12-09', 10), 'open');
});

test('직원 화면 독일어: 언어를 바꾸면 문장이 바뀌고, 사장 쪽 기본은 한국어', () => {
  setLang('de');
  assert.equal(T('출근하기', 'Dienst beginnen'), 'Dienst beginnen');
  setLang('ko');
  assert.equal(T('출근하기', 'Dienst beginnen'), '출근하기');
});

test('화면에 약속 문구를 남기지 않는다 (웹앱 경로)', () => {
  const v6 = readFileSync(new URL('../src/ui/views/v6.js', import.meta.url), 'utf8');
  const mk = readFileSync(new URL('../src/ui/views/marketing.js', import.meta.url), 'utf8');
  assert.doesNotMatch(v6, /독일어 화면은 자체 웹앱에서/);
  assert.doesNotMatch(v6, /'곧 열려요', '인보이스/);
  assert.doesNotMatch(mk, /st-idle">계획</);
});

test('로그인: 메일이 꺼져 있고 개발 키도 없으면 "보냈어요"가 아니라 개발 키 칸을 연다', async () => {
  const src = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  assert.match(src, /!r\.json\.sent && !r\.json\.devLink/);
  const auth = readFileSync(new URL('../src/ui/views/auth.js', import.meta.url), 'utf8');
  assert.match(auth, /a\.needDev \|\|/);
});
