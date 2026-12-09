// ─────────────────────────────────────────────────────────────
// 원칙 테스트: 설계 기준의 약속을 '문서의 한 줄'이 아니라 '깨지면 빌드가 멈추는 검사'로 둔다.
// 하나라도 실패하면 node build.mjs 가 dist를 만들지 않는다.
//  P1 결근 사유는 사장만 본다        P4 가상 체험은 진짜 저장소에 쓰지 않는다
//  P2 기록을 직원 평가에 쓰지 않는다   P5 에이전트는 계약서 밖 칸을 바꾸지 않는다
//  P3 생년월일·신분증 번호 등 저장 금지 P6 출처 없는 값은 들이지 않는다
// ─────────────────────────────────────────────────────────────
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { demoStateAt, buildDemo, SCENES } from '../src/demo/demo.js';
import { emptyState, normalize } from '../src/store/schema.js';
import { demoSafe, memoryRepo, createSaver } from '../src/store/repo.js';
import { closingCheck, morningBrief, weeklyAdvisor, applyAgentRuns } from '../src/agents/agents.js';
import { withinContract } from '../src/guard/guard.js';
import { cleanIssue } from '../src/advisor/trends.js';
import { cleanAuthorities } from '../src/rules/packets.js';
import * as SH from '../src/shifts/plan.js';

const T = '2026-12-09';
const VIEWS = {};
for (const f of readdirSync(new URL('../src/ui/views/', import.meta.url))) {
  const m = await import(`../src/ui/views/${f}`);
  for (const [k, v] of Object.entries(m)) if (typeof v === 'function' && /(View|Tile)$/.test(k)) VIEWS[`${f}:${k}`] = v;
}
const as = (s, id) => ({ ...s, settings: { ...s.settings, activeMember: id } });
// 그 사람이 볼 수 있는 모든 화면을 글자로 (그릴 수 없는 화면은 건너뛰되, 몇 개를 그렸는지 센다)
function screens(s, ui = {}) {
  let out = ''; let n = 0;
  for (const v of Object.values(VIEWS)) {
    try { const h = v({ state: s, ui, today: T }); out += `\n${typeof h === 'string' ? h : (h && h.html) || ''}`; n++; } catch { /* 계산 모델이 필요한 화면 */ }
  }
  return { text: out.replace(/<[^>]+>/g, ' '), n };
}
const SICK = SCENES.findIndex((sc, i) => (demoStateAt(T, i).swaps || []).some((w) => w.kind === 'sick'));

// ── P1 ──
test('P1 결근 사유는 사장만 본다: 동료 화면 어디에도 병가·개인 사정이 없다', () => {
  assert.ok(SICK >= 0, '결근 장면이 있어야 검사가 의미 있다');
  for (let i = SICK; i < SCENES.length; i++) {
    const s = demoStateAt(T, i);
    const sick = (s.swaps || []).filter((w) => w.kind === 'sick');
    for (const m of s.team) {
      if (sick.some((w) => w.from === m.id)) continue; // 본인은 자기 사유를 본다
      const { text, n } = screens(as(s, m.id), { sickFor: null });
      assert.ok(n >= 12, `직원 화면을 충분히 그렸는가 (${n})`);
      assert.doesNotMatch(text, /병가|개인 사정|krank/i, `장면 ${i} · ${m.name} 화면에 결근 사유가 보임`);
    }
  }
  // 사장 화면에는 보여야 한다 (검사가 헛돌지 않는지)
  assert.match(screens(as(demoStateAt(T, SICK), '')).text, /병가/);
});

test('P1b 휴가 메모도 사장만 본다', () => {
  let s = buildDemo(T);
  const [a, b] = s.team;
  s = SH.requestLeave(s, { memberId: a.id, from: '2026-12-21', to: '2026-12-22', note: '비밀메모XYZ', at: 'x' });
  assert.doesNotMatch(screens(as(s, b.id)).text, /비밀메모XYZ/);
  assert.doesNotMatch(screens(as(s, a.id)).text, /비밀메모XYZ/, '본인 목록에도 메모를 다시 띄우지 않는다');
  assert.match(screens(as(s, '')).text, /비밀메모XYZ/);
});

// ── P2 ──
const JUDGE = /지각|감점|불성실|근태\s*불량|게으|성실도|출근율|직원\s*(순위|점수|등급)|근무\s*태도/;
test('P2 기록을 직원 평가에 쓰지 않는다: 어느 장면·어느 사람 화면에도 판정하는 말이 없다', () => {
  for (let i = 0; i < SCENES.length; i++) {
    const s = demoStateAt(T, i);
    for (const id of ['', ...s.team.map((m) => m.id)]) {
      const { text } = screens(as(s, id));
      const m = text.match(JUDGE);
      assert.equal(m, null, `장면 ${i} · ${id || '사장'}: "${m && text.slice(Math.max(0, m.index - 30), m.index + 20).trim()}"`);
    }
  }
  // 에이전트 문장도
  const s = demoStateAt(T, SCENES.length - 1);
  const said = JSON.stringify([closingCheck(s, T), morningBrief(s, T), weeklyAdvisor(s, T)]);
  assert.doesNotMatch(said, JUDGE);
});

// ── P3 ──
const PII = /birth|geburt|dob|ssn|social.?sec|sozialvers|svnr|rvnr|steuer.?id|tax.?id|taxid|idnr|passport|reisepass|ausweis|personalausweis|id.?card|iban|bic|kontonummer|card.?number|생년|주민|여권|신분증|계좌/i;
function keys(o, path = '', out = []) {
  if (Array.isArray(o)) { o.slice(0, 3).forEach((x) => keys(x, path, out)); return out; }
  if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { out.push(`${path}.${k}`); keys(v, `${path}.${k}`, out); }
  return out;
}
test('P3 저장 구조에 생년월일·신분증·계좌 칸이 없다', () => {
  for (const s of [emptyState(), normalize(buildDemo(T)), normalize(demoStateAt(T, SCENES.length - 1))]) {
    const bad = keys(s).filter((k) => PII.test(k.split('.').pop()));
    assert.deepEqual(bad, [], `금지된 칸: ${bad.join(', ')}`);
  }
});
test('P3b 누가 그런 칸을 넣어 보내도 저장할 때 떨어진다', () => {
  const raw = buildDemo(T);
  raw.team[0] = { ...raw.team[0], birthday: '1999-01-01', steuerId: '12345678901', iban: 'DE00', passport: 'X' };
  raw.profile = { ...raw.profile, ownerBirthdate: '1980-01-01', taxId: '1' };
  raw.birthdate = '1';
  const bad = keys(normalize(raw)).filter((k) => PII.test(k.split('.').pop()));
  assert.deepEqual(bad, [], `저장되는 금지 칸: ${bad.join(', ')}`);
});

// ── P4 ──
test('P4 체험 중에는 진짜 저장소에 쓰지 않는다', async () => {
  let wrote = 0;
  const real = { kind: 'db', async load() { return emptyState(); }, async save() { wrote++; return true; }, backups() { return 'ok'; } };
  let demo = true;
  const saver = createSaver(demoSafe(real, () => demo), { delay: 0 });
  saver.queue(buildDemo(T)); await saver.flushNow();
  assert.equal(wrote, 0);
  demo = false; saver.queue(buildDemo(T)); await saver.flushNow();
  assert.equal(wrote, 1, '체험이 아니면 정상 저장');
  assert.equal(demoSafe(real, () => true).backups(), 'ok', '덮개가 다른 기능을 막지 않는다');
  // 체험 저장소(메모리)는 덮개와 상관없이 쓴다
  assert.equal(await demoSafe(memoryRepo(), () => true).save(buildDemo(T)), true, '체험 저장소(메모리)에는 쓴다');
});
test('P4b 앱의 모든 저장 창구가 덮개를 거친다 (lint)', () => {
  const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  const raw = [...app.matchAll(/createSaver\(/g)].length;
  assert.equal(raw, 1, 'createSaver는 makeSaver 안에서 한 번만 불러야 한다');
  assert.match(app, /function makeSaver\(r, opts = \{\}\) \{ return createSaver\(demoSafe\(r,/);
  assert.doesNotMatch(app, /\.save\(state\)|repo\.save\(/, '저장소에 직접 쓰지 않는다');
  assert.doesNotMatch(app, /\.doc\([^)]*\)\.(set|update|delete)\(/, '문서에 직접 쓰지 않는다 (사진은 photoStore를 거친다)');
  assert.match(app, /photoStore\(\(\) => dbh, \(\) => Boolean\(ui\.demo\)\)/, '사진 저장소도 체험 덮개를 받는다');
});

// ── P5 ──
const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
test('P5 에이전트는 장부를 건드리지 않고, 결과는 계약서 칸(agentRuns·log)에만 붙는다', () => {
  for (const i of [0, SICK, SCENES.length - 1]) {
    const s = freeze(structuredClone(demoStateAt(T, i))); // 얼려 두면 몰래 고치는 순간 에러
    const runs = { close: closingCheck(s, T), brief: morningBrief(s, T), weekly: weeklyAdvisor(s, T) };
    for (const [kind, r] of Object.entries(runs)) {
      const after = applyAgentRuns(s, [r], '2026-12-09T20:00:00Z');
      const c = withinContract(kind, s, after);
      assert.ok(c.ok, `${kind}가 계약 밖 칸을 바꿈: ${c.bad.join(', ')}`);
      assert.equal(r.agent, kind);
    }
  }
});
test('P5b 에이전트 코드에는 돈·바깥 연락 경로가 없다 (lint)', () => {
  const src = readFileSync(new URL('../src/agents/agents.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /fetch\(|mailto:|wa\.me|navigator\.|sample\(|\.commit\(|ledger\s*=|cash\s*=\s*\[/);
});

// ── P6 ──
test('P6 출처(https) 없는 트렌드 기사·관청 값은 들이지 않는다', () => {
  const issue = cleanIssue({ month: '2026-12', items: [
    { title: '출처 있음', source: 'DEHOGA', url: 'https://www.dehoga.de/x', what: 'a' },
    { title: '출처 없음', source: 'DEHOGA', url: '', what: 'b' },
    { title: 'http만', source: 'X', url: 'http://x.de', what: 'c' },
    { title: '스크립트', source: 'X', url: 'javascript:alert(1)', what: 'd' },
  ] });
  assert.deepEqual(issue.items.map((x) => x.title), ['출처 있음']);
  assert.equal(cleanIssue({ items: [{ title: 't', source: 's', url: '' }] }), null);
  const dir = cleanAuthorities({ checkedAt: '2026-10-02', offices: {
    gewerbe: { name: 'Gewerbeamt', email: 'a@b.de', sources: [{ title: 'leipzig.de', url: 'https://www.leipzig.de/x' }] },
    gesund: { name: 'Gesundheitsamt', email: 'guess@leipzig.de', sources: [] },
    finanz: { name: 'Finanzamt', email: 'x', sources: [{ url: 'http://x' }], online: { url: 'javascript:1' } },
  } });
  assert.deepEqual(Object.keys(dir.offices), ['gewerbe']);
});

test('P7 마케팅 권한: 담당이 아닌 직원 화면에는 리뷰 본문·캡션 편집이 없다', () => {
  const s = buildDemo(T);
  const lead = s.team[0]; const other = s.team[1];
  const withLead = { ...s, team: s.team.map((m) => (m.id === lead.id ? { ...m, marketing: true } : m)) };
  const review = (withLead.guestReviews || []).find((r) => r.status === 'new');
  assert.ok(review, '검사할 리뷰가 있어야 한다');
  const snip = review.text.slice(0, 20);
  assert.ok(screens(as(withLead, lead.id)).text.includes(snip), '담당은 본다');
  assert.ok(!screens(as(withLead, other.id)).text.includes(snip), '일반 직원은 못 본다');
  const app = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
  assert.match(app, /!PP\.canMarketing\(state, activeMember\(state\)\)\) \{ toast\('마케팅 담당만/, '행동 단계에서도 막는다');
});

// ── 서버 이전 후 채울 원칙 (잊지 않게 테스트 목록에 남긴다) ──
// P7·P8 은 서버 테스트가 맡는다: server/test/api.test.js ('P7: …403', 'P8: …돈·다른 사람의 사유가 없다')
test('P7·P8 서버 테스트가 저장소에 있다', async () => {
  const { readFileSync } = await import('node:fs');
  const t = readFileSync(new URL('../../server/test/api.test.js', import.meta.url), 'utf8');
  assert.match(t, /test\('P7:/);
  assert.match(t, /test\('P8:/);
});
test('P10 피크 시간엔 급함이 아닌 알림이 대기열로만 간다', { todo: '웹 푸시 알림 공사 후' });
