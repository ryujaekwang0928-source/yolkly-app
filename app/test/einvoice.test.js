// 전자 인보이스 읽기: 두 문법(CII·UBL), ZUGFeRD PDF, 문서 합계 검산, 포장량, 품번 기억, 저장
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { readEInvoice, readEInvoiceFile, draftFromEInvoice, toCents, packFromName, parseXml, xmlFromPdf } from '../src/intake/einvoice.js';
import { suggestIngredient, applyDraft, reconcile, lineProblems } from '../src/intake/receipt.js';
import { normalize, emptyState } from '../src/store/schema.js';

const fx = (n) => readFileSync(new URL(`./fixtures/einvoice/${n}`, import.meta.url), 'utf8');
const CII = fx('cii-grossmarkt.xml');
const UBL = fx('ubl-feinkost.xml');

function pdfWith(xml, name = 'factur-x.xml') {
  const z = deflateSync(Buffer.from(xml, 'utf8'));
  const parts = [
    Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<< /Type /Catalog /Names << /EmbeddedFiles << /Names [(' + name + ') 3 0 R] >> >> >>\nendobj\n', 'latin1'),
    Buffer.from('2 0 obj\n<< /Length 12 /Filter /FlateDecode >>\nstream\n', 'latin1'), deflateSync(Buffer.from('not invoice')), Buffer.from('\nendstream\nendobj\n', 'latin1'),
    Buffer.from(`4 0 obj\n<< /Type /EmbeddedFile /Subtype /text#2Fxml /Params << /Size ${xml.length} >> /Length ${z.length} /Filter /FlateDecode >>\nstream\r\n`, 'latin1'), z, Buffer.from('\r\nendstream\nendobj\n', 'latin1'),
    Buffer.from('3 0 obj\n<< /Type /Filespec /F (' + name + ') /EF << /F 4 0 R >> >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n', 'latin1'),
  ];
  return new Uint8Array(Buffer.concat(parts));
}

test('금액은 소수 문자열로 계산 (0.145 → 15센트)', () => {
  assert.equal(toCents('0.145'), 15);
  assert.equal(toCents('22.475'), 2248);
  assert.equal(toCents('-3.00'), -300);
  assert.equal(toCents('7'), 700);
  assert.equal(toCents('abc'), null);
});

test('이름의 포장량', () => {
  assert.deepEqual(packFromName('Basmati Reis 10kg'), { amount: 10, unit: 'kg' });
  assert.deepEqual(packFromName('Vollmilch 3,5% 6x1l'), { amount: 6, unit: 'l' });
  assert.deepEqual(packFromName('Sahne 12 x 200 ml'), { amount: 2400, unit: 'ml' });
  assert.equal(packFromName('Hähnchenbrustfilet frisch'), null);
});

test('XML 읽기: 외부 개체는 거절, 깨진 문서는 거절', () => {
  assert.throws(() => parseXml('<!DOCTYPE x [<!ENTITY a "b">]><a>&a;</a>'), /doctype/);
  assert.throws(() => parseXml('<a><b></a>'), /broken/);
  assert.equal(parseXml('<x:a xmlns:x="u"><x:b k="1">A &amp; B</x:b></x:a>').kids[0].text, 'A & B');
});

test('CII(ZUGFeRD·Factur-X): 머리·줄·합계·검산', () => {
  const inv = readEInvoice(CII);
  assert.equal(inv.format, 'CII');
  assert.equal(inv.invoiceNo, 'GM-2026-004711');
  assert.equal(inv.date, '2026-12-04');
  assert.equal(inv.seller, 'Großmarkt Muster GmbH');
  assert.equal(inv.vatId, 'DE123456789');
  assert.equal(inv.lines.length, 5);
  assert.deepEqual(inv.lines[2], { articleId: '300050', name: 'Hähnchenbrustfilet frisch', qty: 2.5, unitCode: 'KGM', netCents: 2248, vatRate: 0.07 });
  assert.equal(inv.totals.grand, 9212);
  assert.equal(inv.extras.length, 1);
  assert.ok(inv.check.ok, inv.check.problems.join());
  assert.equal(inv.credit, false);
});

test('UBL(XRechnung): 머리·줄·검산', () => {
  const inv = readEInvoice(UBL);
  assert.equal(inv.format, 'UBL');
  assert.equal(inv.seller, 'Feinkost Beispiel OHG');
  assert.equal(inv.vatId, 'DE987654321');
  assert.equal(inv.date, '2026-12-02');
  assert.equal(inv.lines[1].name, 'Olivenöl Extra Vergine 5 l');
  assert.equal(inv.totals.grand, 8496);
  assert.ok(inv.check.ok, inv.check.problems.join());
});

test('검산: 거래처 문서의 숫자가 서로 안 맞으면 알려 준다', () => {
  const bad = CII.replace('<ram:GrandTotalAmount>92.12', '<ram:GrandTotalAmount>99.12');
  const inv = readEInvoice(bad);
  assert.equal(inv.check.ok, false);
  assert.ok(inv.check.problems.some((p) => p.includes('총액')));
  const usd = readEInvoice(UBL.replace('<cbc:DocumentCurrencyCode>EUR', '<cbc:DocumentCurrencyCode>USD'));
  assert.ok(usd.check.problems.some((p) => p.includes('USD')));
});

test('ZUGFeRD PDF 안의 XML을 꺼낸다 (다른 스트림은 건너뜀)', async () => {
  const xml = await xmlFromPdf(pdfWith(CII));
  assert.ok(xml.includes('GM-2026-004711'));
  const inv = await readEInvoiceFile(pdfWith(UBL, 'xrechnung.xml'));
  assert.equal(inv.invoiceNo, 'FK-88123');
});

test('XML이 없는 PDF·인보이스가 아닌 XML은 거절', async () => {
  const plain = new Uint8Array(Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF', 'latin1'));
  await assert.rejects(readEInvoiceFile(plain), (e) => e.code === 'no-xml');
  await assert.rejects(readEInvoiceFile(new Uint8Array(Buffer.from('<rss><x/></rss>'))), (e) => e.code === 'not-einvoice');
});

function shop() {
  const s = normalize(emptyState());
  s.ingredients = [{ id: 'ing_rice', name: '쌀', de: 'Reis', baseUnit: 'g', shopUnits: {}, purchases: [] }, { id: 'ing_milk', name: '우유', de: 'Milch', baseUnit: 'ml', shopUnits: {}, purchases: [] }];
  return normalize(s);
}

test('초안: 포장량 계산·세율·보증금 끄기·추가금 줄', () => {
  const s = shop();
  const d = draftFromEInvoice(readEInvoice(CII), s.ingredients, s.intake.articles, suggestIngredient, '2026-12-09');
  assert.equal(d.source, 'einvoice');
  assert.equal(d.supplier, 'Großmarkt Muster GmbH');
  assert.equal(d.total, '92,12');
  const [rice, milk, chicken, soap, pfand, ship] = d.lines;
  assert.equal(rice.amount, '20'); assert.equal(rice.unit, 'kg'); assert.ok(rice.uncertain.includes('amount'));
  assert.equal(rice.gross, '42,59');
  assert.equal(milk.amount, '6'); assert.equal(milk.unit, 'l');
  assert.equal(chicken.amount, '2,5'); assert.equal(chicken.unit, 'kg'); assert.deepEqual(chicken.uncertain, []);
  assert.equal(soap.vatRate, 0.19);
  assert.equal(pfand.include, false);
  assert.equal(ship.extra, true); assert.equal(ship.include, false); assert.equal(ship.gross, '5,95');
  // 모든 줄을 켜면 줄 합계 = 문서 총액
  const allOn = { ...d, lines: d.lines.map((l) => ({ ...l, include: true })) };
  assert.equal(reconcile(allOn).sumCents, 9212);
  assert.ok(reconcile(allOn).match);
});

test('저장: 증빙·문서 번호가 구입 기록에 붙고, 품번을 기억해 다음엔 자동으로 맞춘다', () => {
  let s = shop();
  const d = draftFromEInvoice(readEInvoice(CII), s.ingredients, s.intake.articles, suggestIngredient, '2026-12-09');
  d.evidence = { id: 'ev_abcdef12', sha: 'a'.repeat(64), name: 'GM.xml' };
  d.lines[0].ingredientId = 'ing_rice';
  d.lines[1].ingredientId = 'ing_milk';
  d.lines[2].newName = '닭가슴살';
  d.lines[3].include = false;
  d.lines[4].include = true; d.lines[4].ingredientId = 'ing_milk'; // 보증금 줄을 켜면 보증금으로 저장
  for (const l of d.lines) assert.deepEqual(lineProblems(l), []);
  s = normalize(applyDraft({ ...s, intake: { ...s.intake, queue: [d] } }, d));
  const rice = s.ingredients.find((i) => i.id === 'ing_rice').purchases[0];
  assert.equal(rice.grossCents, 4259);
  assert.equal(rice.packQty, 20);
  assert.equal(rice.doc, 'ev_abcdef12');
  assert.equal(rice.docSha, 'a'.repeat(64));
  assert.equal(rice.inv, 'GM-2026-004711');
  assert.equal(rice.netAmount, 3980); // 파일의 세전 금액 그대로
  assert.equal(rice.vatAmount, 279);
  assert.equal(rice.entryType, 'purchase');
  const milkPs = s.ingredients.find((i) => i.id === 'ing_milk').purchases;
  assert.equal(milkPs.find((p) => p.entryType === 'pfand').grossAmount, 357);
  const chickenId = s.ingredients.find((i) => i.name === '닭가슴살').id;
  assert.equal(s.intake.articles['DE123456789|300050'], chickenId);
  assert.equal(s.intake.queue.length, 0);
  // 다음 인보이스: 이름이 달라도 품번으로 맞춘다
  const next = draftFromEInvoice(readEInvoice(CII.replace('Hähnchenbrustfilet frisch', 'Haehnchenbrust Filet').replace('H&#228;hnchenbrustfilet frisch', 'Haehnchenbrust Filet')), s.ingredients, s.intake.articles, suggestIngredient, '2026-12-16');
  assert.equal(next.lines[2].ingredientId, chickenId);
  assert.equal(next.lines[2].remembered, true);
});

test('대기열 초안은 저장·불러오기를 거쳐도 문서 정보가 남는다', () => {
  const s = shop();
  const d = draftFromEInvoice(readEInvoice(UBL), s.ingredients, s.intake.articles, suggestIngredient, '2026-12-09');
  d.evidence = { id: 'ev_zzzzzz99', sha: 'b'.repeat(64), name: 'FK.xml' };
  const back = normalize(JSON.parse(JSON.stringify({ ...s, intake: { ...s.intake, queue: [d] } }))).intake.queue[0];
  assert.equal(back.source, 'einvoice');
  assert.equal(back.doc.invoiceNo, 'FK-88123');
  assert.equal(back.doc.ok, true);
  assert.equal(back.evidence.id, 'ev_zzzzzz99');
  assert.equal(back.lines[0].articleId, 'MZ-1');
});

test('화면: 인보이스 올리기·문서 검산·원본 지문·보관 목록, 미구현 안내 문구 없음', async () => {
  const { intakeView } = await import('../src/ui/views/intake.js');
  const s = shop();
  const d = draftFromEInvoice(readEInvoice(CII), s.ingredients, s.intake.articles, suggestIngredient, '2026-12-09');
  d.evidence = { id: 'ev_abcdef12', sha: 'c'.repeat(64), name: 'GM.xml' };
  const st = normalize({ ...s, intake: { ...s.intake, queue: [d] } });
  const html = intakeView({ state: st, today: '2026-12-09', aiImages: false, ui: { web: { role: 'owner', shopId: 'sh_1' }, evidence: { items: [{ id: 'ev_abcdef12', sha: 'c'.repeat(64), mime: 'application/xml', name: 'GM.xml', bytes: 5300, createdAt: '2026-12-09T10:00:00Z', docDate: '2026-12-04', seller: 'Großmarkt Muster GmbH', invoiceNo: 'GM-2026-004711' }] } } });
  assert.ok(html.includes('id="ei-file"'));
  assert.ok(html.includes('합계가 서로 맞아요'));
  assert.ok(html.includes('cccccccccccc'));
  assert.ok(html.includes('/api/shops/sh_1/evidence/ev_abcdef12'));
  assert.ok(html.includes('품번 100234'));
  assert.ok(!/아티팩트|곧 |준비 중/.test(html));
  assert.ok(!html.includes('id="rc-file"')); // AI가 없으면 사진 버튼을 숨긴다
  const staff = intakeView({ state: st, today: '2026-12-09', aiImages: false, ui: { web: { role: 'staff', shopId: 'sh_1' } } });
  assert.ok(!staff.includes('id="ei-file"') && !staff.includes('보관한 원본'));
});
