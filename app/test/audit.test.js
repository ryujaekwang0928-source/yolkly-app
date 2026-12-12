// 베타 전 점검: 가게 시계(서머타임) · 7%+19%+보증금 복합 영수증 전 과정 · 사진 열기 폴백 · iPhone 녹음 형식
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shopClock, shopDay } from '../src/core/clock.js';
import { normalize, emptyState } from '../src/store/schema.js';
import { readEInvoice, draftFromEInvoice } from '../src/intake/einvoice.js';
import { applyDraft, suggestIngredient } from '../src/intake/receipt.js';
import { unitCost, menuEconomics, indexById, activePurchases } from '../src/core/cost.js';
import { breakEven } from '../src/core/breakeven.js';
import { stornoPurchase } from '../src/core/storno.js';
import { monthReport } from '../../server/src/reports.js';
import { pickAudioType, AUDIO_CANDIDATES, loadImage } from '../src/ui/capture.js';
import { readFileSync } from 'node:fs';

test('가게 시계: 휴대폰 시간대와 무관하게 베를린, 서머타임 자동 · 자정 무렵 날짜', () => {
  assert.deepEqual(shopClock(new Date('2026-12-12T07:35:00Z')), { day: '2026-12-12', hour: 8, minute: 35 }); // CET
  assert.deepEqual(shopClock(new Date('2027-07-01T06:35:00Z')), { day: '2027-07-01', hour: 8, minute: 35 }); // CEST
  assert.deepEqual(shopClock(new Date('2027-03-28T01:30:00Z')), { day: '2027-03-28', hour: 3, minute: 30 }); // 바뀌는 날 02:00 → 03:00
  assert.deepEqual(shopClock(new Date('2027-10-31T00:30:00Z')), { day: '2027-10-31', hour: 2, minute: 30 }); // 돌아오는 날
  assert.equal(shopDay('2026-12-12T23:30:00Z'), '2026-12-13'); // UTC로 자르면 12일, 가게는 13일 00:30
  assert.equal(shopDay('2026-12-12'), '2026-12-12');
});

test('복합 영수증(음식 7% + 음료 19% + 보증금): 원가는 세전, 보증금은 원가 밖·월간 묶음 별도, Storno는 정확히 상쇄', () => {
  const s0 = emptyState();
  s0.profile.legalForm = 'gmbh';
  s0.ingredients = [{ id: 'ing_rice', name: '쌀', de: 'Reis', baseUnit: 'g', shopUnits: {}, purchases: [] }, { id: 'ing_milk', name: '우유', de: 'Milch', baseUnit: 'ml', shopUnits: {}, purchases: [] }];
  s0.menus = [{ id: 'm1', name: '밥', priceCents: 428, taxRate: 0.07, mix: 1, lines: [{ ingredientId: 'ing_rice', qty: 200, unit: 'g' }] }];
  s0.fixedCosts = [{ id: 'f', name: '월세', monthlyCents: 100000, source: 'receipt' }];
  let s = normalize(s0);
  const xml = readFileSync(new URL('./fixtures/einvoice/cii-grossmarkt.xml', import.meta.url), 'utf8');
  const d = draftFromEInvoice(readEInvoice(xml), s.ingredients, s.intake.articles, suggestIngredient, '2026-12-09');
  d.lines[0].ingredientId = 'ing_rice'; // Basmati 20 kg 7%
  d.lines[1].ingredientId = 'ing_milk'; // Milch 7%
  d.lines[2].include = false;
  d.lines[3].newName = '세제'; // Spülmittel 19%
  d.lines[4].include = true; d.lines[4].ingredientId = 'ing_milk'; // Pfand 19%
  s = normalize(applyDraft({ ...s, intake: { ...s.intake, queue: [d] } }, d));
  const rice = s.ingredients.find((i) => i.id === 'ing_rice');
  assert.equal(rice.purchases[0].netAmount, 3980);
  assert.equal(unitCost(rice, 'regular').perBase, 3980 / 20000); // 세전 ÷ 20 kg
  const milk = s.ingredients.find((i) => i.id === 'ing_milk');
  assert.deepEqual(activePurchases(milk).map((p) => p.entryType), ['purchase']); // 보증금은 단가에서 빠진다
  assert.equal(unitCost(milk, 'regular').perBase, 714 / 6000);
  const e = menuEconomics(s.menus[0], indexById(s.ingredients), 'regular');
  assert.equal(e.netCents, 400); // 4,28 € / 1,07
  assert.ok(Math.abs(e.costCents - 39.8) < 1e-9); // 200 g × 0,199 c/g (세전)
  assert.ok(breakEven(s).status);
  const r = monthReport(s, '2026-12', { shifts: [], cash: [] });
  const dep = r.sections.find((x) => x.heading.startsWith('Pfand'));
  assert.equal(dep.foot[6], '3,57');
  const buy = r.sections.find((x) => x.heading.startsWith('Einkäufe'));
  assert.ok(!buy.rows.some((row) => /Pfand/.test(row[1])));
  // 잘못 넣은 쌀을 취소: 원본 + 취소 = 0, 원가 계산에서 빠짐
  s = normalize(stornoPurchase(s, 'ing_rice', rice.purchases[0].id, { at: '2026-12-10T10:00:00Z' }));
  const ps = s.ingredients.find((i) => i.id === 'ing_rice').purchases;
  assert.equal(ps.reduce((a, p) => a + p.grossAmount, 0), 0);
  assert.equal(ps.reduce((a, p) => a + p.netAmount, 0), 0);
  assert.equal(ps.reduce((a, p) => a + p.vatAmount, 0), 0);
  assert.equal(unitCost(s.ingredients.find((i) => i.id === 'ing_rice'), 'regular').perBase, null);
  const r2 = monthReport(s, '2026-12', { shifts: [], cash: [] }).sections.find((x) => x.heading.startsWith('Einkäufe'));
  assert.ok(r2.rows.some((row) => row[6] === '-42,59' && /Storno/.test(row[7])));
});

test('iPhone 녹음 형식: webm이 없으면 mp4(AAC) → aac 순, 묻다가 실패해도 다음으로', () => {
  assert.equal(pickAudioType((t) => t.startsWith('audio/mp4')), 'audio/mp4;codecs=mp4a.40.2');
  assert.equal(pickAudioType((t) => t === 'audio/aac'), 'audio/aac');
  assert.equal(pickAudioType((t) => { if (t.includes('webm')) throw new Error('x'); return t === 'audio/mp4'; }), 'audio/mp4');
  assert.ok(AUDIO_CANDIDATES.indexOf('audio/webm;codecs=opus') < AUDIO_CANDIDATES.indexOf('audio/mp4'));
});

test('사진 열기 폴백: 방향 옵션 실패 → 옵션 없이 → 그래도 안 되면 photo 오류(멈추지 않음)', async () => {
  const calls = [];
  globalThis.createImageBitmap = async (f, opts) => { calls.push(opts ? 'opts' : 'plain'); if (opts) throw new TypeError('unsupported option'); return { width: 4032, height: 3024, close() {} }; };
  try {
    const b = await loadImage({});
    assert.equal(b.width, 4032);
    assert.deepEqual(calls, ['opts', 'plain']);
    globalThis.createImageBitmap = async () => { throw new Error('decode'); };
    await assert.rejects(loadImage({}), (e) => e.code === 'photo'); // Image가 없는 환경: 오류로 끝난다
  } finally { delete globalThis.createImageBitmap; }
});

test('막다른 화면 없음: 앱 안 링크는 새 창·날 CSV로 내보내지 않고, 법률 문서엔 앱으로 돌아가는 줄이 있다', async () => {
  const src = ['views/v6.js', 'views/auth.js', 'app.js'].map((f) => readFileSync(new URL(`../src/ui/${f}`, import.meta.url), 'utf8')).join('\n');
  assert.ok(!/reports\/[^"]*"[^>]*target="_blank"/.test(src) && !/repLink\([^)]*\)}" target="_blank"/.test(src), '보고서를 새 창으로 열지 않는다');
  assert.ok(!/format=csv'\)}" download/.test(src), 'CSV를 날 화면으로 열지 않는다');
  assert.ok(!/href="\/(datenschutz|impressum)" target="_blank"/.test(src));
  assert.match(src, /a\[data-csv\]/);
  for (const f of ['datenschutz', 'impressum']) {
    const h = readFileSync(new URL(`../public/${f}.html`, import.meta.url), 'utf8');
    assert.match(h, /<nav class="backbar"><a href="\/"[^\n]*">← Yolkly · 앱으로 돌아가기<\/a><\/nav>/, f);
  }
});
