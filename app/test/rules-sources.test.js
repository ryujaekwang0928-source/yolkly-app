// 빌드 관문: 출처 없는 규칙은 배포되지 않는다 ("규칙 한 줄 대신 자동 검사로 막는다")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RULES } from '../src/rules/registry.js';
import { HOLIDAYS, HOLIDAY_SOURCES } from '../src/rules/holidays.js';
import { HEBESATZ_SOURCE, CITY_DATA, DE_STATES } from '../src/rules/places.js';
import { FACTS } from '../src/tax/facts.js';

const HTTPS = /^https:\/\/[^\s"'<>]+$/;
const STATUS = new Set(['official', 'secondary', 'unverified']);
const KINDS = new Set(['obligation', 'benefit', 'watch']);
const SCOPE = /^DE(-[A-Z]{2}(-[a-z]+)?)?$/;

test('모든 규칙: 출처 https, 상태·종류·범위가 정해진 값', () => {
  const seen = new Set();
  for (const r of RULES) {
    assert.ok(!seen.has(r.id), `중복 id ${r.id}`);
    seen.add(r.id);
    assert.ok(KINDS.has(r.kind), `${r.id} kind`);
    assert.ok(STATUS.has(r.status), `${r.id} status`);
    for (const sc of [].concat(r.scope)) {
      assert.match(sc, SCOPE, `${r.id} scope`);
      if (sc.length >= 5) assert.ok(DE_STATES[sc.slice(3, 5)], `${r.id} 없는 주 ${sc}`);
    }
    assert.ok(r.title && r.plain && r.de, `${r.id} 글`);
    assert.ok(Array.isArray(r.sources) && r.sources.length >= 1, `${r.id} 출처 없음`);
    for (const s of r.sources) assert.match(s.url, HTTPS, `${r.id} ${s.url}`);
    if (r.status === 'official') assert.ok(r.sources.some((s) => s.official), `${r.id}: official인데 공식 출처가 없음`);
    if (r.checked) assert.match(r.checked, /^\d{4}-\d{2}-\d{2}$/);
    if (r.fine && r.fine.sources) for (const s of r.fine.sources) assert.match(s.url, HTTPS);
    if (r.ask) assert.ok(r.ask.field && r.ask.question && r.ask.why, `${r.id} ask`);
    const w = r.when || {};
    assert.ok(['open', 'pos', 'ongoing', 'date'].includes(w.anchor), `${r.id} when`);
    if (w.anchor === 'date') assert.match(w.on, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test('정부안(watch)은 "확정 전"이라고 말한다', () => {
  for (const r of RULES.filter((x) => x.kind === 'watch')) {
    assert.match(r.title, /확정 전|예정/, r.id);
    assert.match(r.plain, /아직|바뀔 수/, r.id);
  }
});

test('공휴일·영업세율·세금 사실도 출처가 있다', () => {
  assert.ok(HOLIDAY_SOURCES.length >= 3);
  for (const s of HOLIDAY_SOURCES) assert.match(s.url, HTTPS);
  for (const h of HOLIDAYS) for (const st of h.states || []) assert.ok(DE_STATES[st], `${h.id} ${st}`);
  assert.match(HEBESATZ_SOURCE.url, HTTPS);
  assert.match(HEBESATZ_SOURCE.asOf, /^\d{4}-\d{2}-\d{2}$/);
  for (const st of Object.keys(CITY_DATA)) assert.ok(DE_STATES[st.slice(3)], st);
  for (const [k, f] of Object.entries(FACTS)) assert.ok(f.url === null ? /한계/.test(f.source) : HTTPS.test(f.url), k);
});

test('16개 주 모두 도시 목록이 있다', () => {
  for (const st of Object.keys(DE_STATES)) assert.ok(CITY_DATA[`DE-${st}`], st);
});
