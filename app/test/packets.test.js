import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalize, emptyState } from '../src/store/schema.js';
import { PACKETS, packetValues, officeFor, onlineFor, mailFor, missingFields, SEED } from '../src/rules/packets.js';
import { RULES } from '../src/rules/registry.js';
import { morningBrief } from '../src/agents/agents.js';

const leipzig = (extra = {}) => normalize({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE', state: 'SN', city: 'leipzig', ownerName: 'Luke Kim', shopName: 'Mimi', category: 'asian', legalForm: 'einzel', foundedOn: '2027-02-01', alcohol: true, ...extra } });

test('모든 꾸러미는 실제 규칙에 붙어 있다', () => {
  for (const id of Object.keys(PACKETS)) assert.ok(RULES.find((r) => r.id === id), id);
});

test('라이프치히 영업 신고: 관청·온라인·메일 초안이 채워진다', () => {
  const s = leipzig({ biz: { street: 'Karl-Liebknecht-Str. 1', zip: '04107' } });
  const o = officeFor(s, 'de-gewerbe');
  assert.match(o.name, /Gewerbebehörde/);
  assert.equal(o.from, 'seed');
  const on = onlineFor(s, 'de-gewerbe', o);
  assert.match(on.url, /^https:\/\/amt24\.sachsen\.de/);
  assert.match(on.login, /BundID/);
  const m = mailFor(s, 'de-gewerbe', o, 'Leipzig');
  assert.equal(m.to, 'gewerbebehoerde@leipzig.de');
  assert.match(m.body, /Karl-Liebknecht-Str\. 1, 04107 Leipzig/);
  assert.match(m.body, /01\.02\.2027/);
  assert.match(m.body, /Einzelunternehmen/);
  assert.match(m.body, /asiatische\/koreanische Küche/);
  assert.match(m.href, /^mailto:gewerbebehoerde%40leipzig\.de\?subject=/);
});

test('모르는 값은 비워 두고 비어 있다고 알린다', () => {
  const s = leipzig();
  const miss = missingFields(s, 'de-gewerbe', 'Leipzig');
  assert.ok(miss.includes('street') && miss.includes('zip'));
  assert.equal(packetValues(s, 'Leipzig').street, '');
  assert.match(mailFor(s, 'de-gewerbe', officeFor(s, 'de-gewerbe'), 'Leipzig').body, /Anschrift der Betriebsstätte: —/);
});

test('에이전트가 쓴 관청 목록이 시작 값보다 우선', () => {
  const s = leipzig();
  const dir = { checkedAt: '2027-01-02', offices: { gewerbe: { name: 'Neue Gewerbebehörde', email: 'neu@leipzig.de', online: { url: 'https://example.org', label: 'x', login: '' } } } };
  const o = officeFor(s, 'de-gewerbe', dir);
  assert.equal(o.name, 'Neue Gewerbebehörde');
  assert.equal(o.from, 'agent');
  assert.equal(o.checkedAt, '2027-01-02');
  assert.equal(officeFor(s, 'de-lm-reg'), null, '모르는 관청은 지어내지 않음');
  assert.equal(officeFor(leipzig({ city: 'dresden' }), 'de-gewerbe'), null);
});

test('세무 일은 ELSTER로, 메일 초안 없음', () => {
  const s = leipzig();
  assert.match(onlineFor(s, 'de-fragebogen', null).url, /elster\.de/);
  assert.equal(mailFor(s, 'de-fragebogen', null, 'Leipzig'), null);
});

test('아침 브리핑: 14일 안 행정 일 → 서류 꾸러미 알림', () => {
  const s = leipzig({ foundedOn: '2026-12-30' });
  const r = morningBrief(s, '2026-12-08');
  assert.ok(r.findings.some((f) => /음식점 영업 신고.*서류 꾸러미 준비됨/.test(f.text)), JSON.stringify(r.findings.map((f) => f.text)));
});

test('저장 왕복: 가게 정보·준비물·접수 번호', () => {
  const s = normalize({ ...leipzig({ biz: { street: 'A 1', zip: '04107', email: 'a@b.de' } }), adminPrep: { 'de-gewerbe': [0, 2, 99] }, adminRefs: { 'de-gewerbe': { ref: 'GW-1', at: '2026-12-08T10:00:00Z', how: 'online' } } });
  assert.equal(s.profile.biz.zip, '04107');
  assert.deepEqual(s.adminPrep['de-gewerbe'], [0, 2]);
  assert.equal(s.adminRefs['de-gewerbe'].ref, 'GW-1');
  assert.ok(SEED['DE-SN-leipzig'].offices.gewerbe.sources.length);
});
