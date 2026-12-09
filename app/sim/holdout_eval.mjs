import { parseText } from '/home/claude/gage/src/inbox/parse.js';
import { HOLDOUT as CORPUS } from './holdout.mjs';
import { normalize, emptyState } from '/home/claude/gage/src/store/schema.js';
import { sampleData } from '/home/claude/gage/src/store/sample.js';
const s = normalize(sampleData({ ...emptyState(), profile: { ...emptyState().profile, country: 'DE' } }));
const res = { clean: [], rough: [], de: [] };
const unitEq = (a, b) => (a || null) === (b || null) || (a === 'pc' && b === '개');
for (const [text, kind, name, qty, unit, set] of CORPUS) {
  const ev = parseText(text, s.ingredients, s.menus)[0];
  const ok = {
    kind: ev.kind === kind,
    name: name === null ? true : (ev.name || '').includes(name) || name.includes(ev.name || '@@'),
    qty: kind === 'note' || kind === 'menu' ? true : (qty === null ? ev.qty === null : Math.abs((ev.qty ?? -99) - qty) < 0.01),
    unit: kind === 'note' || kind === 'menu' || qty === 0 ? true : unitEq(ev.unit || null, unit),
  };
  const all = Object.values(ok).every(Boolean);
  // 고칠 탭 수 추정: 틀린 칸마다 1회 수정(종류=1탭, 이름=입력, 수량=±탭 평균 2, 단위=입력)
  const fixCost = (!ok.kind ? 1 : 0) + (!ok.name ? 1 : 0) + (!ok.qty ? 1 : 0) + (!ok.unit ? 1 : 0);
  const segs = parseText(text, s.ingredients, s.menus).length;
  res[set].push({ text, all, ok, fixCost, segs, got: `${ev.kind}|${ev.name}|${ev.qty}|${ev.unit}` });
}
const summary = {};
for (const [k, list] of Object.entries(res)) {
  const n = list.length, allOk = list.filter((x) => x.all).length;
  const f = (fld) => Math.round((list.filter((x) => x.ok[fld]).length / n) * 100);
  summary[k] = { n, allCorrect: Math.round((allOk / n) * 100), kind: f('kind'), name: f('name'), qty: f('qty'), unit: f('unit'), avgFix: +(list.reduce((a, x) => a + x.fixCost, 0) / n).toFixed(2) };
}
console.log(JSON.stringify(summary, null, 1));
console.log('--- 틀린 것 ---');
for (const [k, list] of Object.entries(res)) for (const x of list.filter((y) => !y.all)) console.log(k, '|', x.text, '→', x.got, x.segs > 1 ? `(조각 ${x.segs})` : '');
