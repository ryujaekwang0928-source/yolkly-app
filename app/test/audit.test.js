// 전체 연결 검사: 화면에 있는 버튼·링크가 실제로 이어지는가, 같은 숫자가 여러 곳에서 같은가
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { demoStateAt, SCENES } from '../src/demo/demo.js';
import * as V from '../src/ui/views/v6.js';
import { staffing } from '../src/shifts/plan.js';
import { rail } from '../src/advisor/basket.js';

const T = '2026-12-09';
const APP = readFileSync(new URL('../src/ui/app.js', import.meta.url), 'utf8');
const ctxOf = (s, ui = {}) => ({ state: s, ui, today: T, check: { allPass: true }, ai: true, aiImages: true, hour: 9 });
const as = (s, id) => ({ ...s, settings: { ...s.settings, activeMember: id } });
const VIEWS = {};
for (const f of readdirSync(new URL('../src/ui/views/', import.meta.url))) {
  const m = await import(`../src/ui/views/${f}`);
  for (const [k, v] of Object.entries(m)) if (typeof v === 'function' && /(View|Tile|Html)$/.test(k)) VIEWS[`${f}:${k}`] = v;
}
function allHtml() {
  const out = [];
  for (let i = 0; i < SCENES.length; i++) {
    const s = demoStateAt(T, i);
    for (const id of ['', ...s.team.slice(0, 2).map((m) => m.id)]) {
      for (const pill of [null, 'money', 'due', 'people']) {
        const c = ctxOf(as(s, id), { pill });
        for (const v of Object.values(VIEWS)) { try { const h = v(c); out.push(typeof h === 'string' ? h : (h && h.html) || ''); } catch { /* 인자가 다른 함수 */ } }
        out.push(V.navHtml(c, 'now', 3));
      }
    }
  }
  return out.join('\n');
}
const HTML = allHtml();

test('화면의 모든 버튼(data-act)에 처리기가 있다', () => {
  const acts = new Set([...HTML.matchAll(/data-act="([^"$]+)"/g)].map((m) => m[1]));
  const handled = new Set([...APP.matchAll(/case '([^']+)'/g)].map((m) => m[1]));
  const missing = [...acts].filter((a) => !handled.has(a));
  assert.deepEqual(missing, [], `처리기 없는 버튼: ${missing.join(', ')}`);
  assert.ok(acts.size > 40, `검사한 버튼 종류 ${acts.size}`);
});

test('화면의 모든 내부 링크(#…)가 실제 화면으로 간다', () => {
  const routes = new Set([...APP.matchAll(/r === '([a-z-]+)'/g)].map((m) => m[1]));
  ['now', 'approve', 'records', 'shop', 'me', 'duty', 'demo', 'home', 'today', 'map', 'ai'].forEach((r) => routes.add(r));
  const hrefs = new Set([...HTML.matchAll(/href="#([A-Za-z0-9_-]+)"/g)].map((m) => m[1]));
  const bad = [...hrefs].filter((h) => !routes.has(h));
  assert.deepEqual(bad, [], `갈 곳 없는 링크: ${bad.join(', ')}`);
});

test('같은 숫자는 어디서나 같다: 승인 배지 = 승인 카드 수, 사람 알약 = 기록 근무 = 근무 엔진', () => {
  for (let i = 0; i < SCENES.length; i++) {
    const s = as(demoStateAt(T, i), '');
    const c = ctxOf(s);
    const n = V.approvalCount(c);
    const cards = (V.approveView(c).match(/class="ap-card/g) || []).length;
    assert.equal(cards, n, `장면 ${i}: 배지 ${n} ≠ 카드 ${cards}`);
    const f = staffing(s, T);
    const now = V.nowView(c);
    const rec = V.recordsView(c);
    if (!f.closed && f.st === 'short') {
      assert.match(now, new RegExp(`${f.short}명 모자람`));
      assert.match(rec, new RegExp(`${f.short}명 모자람`));
    }
    const pp = V.nowView(ctxOf(s, { pill: 'people' }));
    for (const r of f.rows) assert.match(pp, new RegExp(`${r.filled}/${r.need}`));
    const due = V.nowView(ctxOf(s, { pill: 'due' }));
    const first = rail(s, T)[0];
    if (first) assert.ok(due.includes(first.title), `장면 ${i}: 기한 첫 줄 ${first.title}`);
  }
});

test('디자인 규칙: 상태 칩은 정해진 네 가지 + 회색만, 기록 영역마다 아이콘, 이모지 없음', () => {
  const st = new Set([...HTML.matchAll(/class="stag ([a-z-]+)/g)].map((m) => m[1]));
  const allowed = new Set(['st-done', 'st-doing', 'st-soon', 'st-late', 'st-idle']);
  assert.deepEqual([...st].filter((x) => !allowed.has(x)), []);
  const areas = (HTML.match(/class="area"/g) || []).length;
  const icons = (HTML.match(/class="ar-ic"/g) || []).length;
  assert.ok(icons >= areas, `영역 ${areas} · 아이콘 ${icons}`);
  const v6 = readFileSync(new URL('../src/ui/views/v6.js', import.meta.url), 'utf8');
  assert.doesNotMatch(v6, /[\u{1F300}-\u{1FAFF}]/u, 'v6 화면 코드에 이모지');
});
