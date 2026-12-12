// 전자 인보이스(E-Rechnung) 읽기: XRechnung·ZUGFeRD·Factur-X
// - AI를 쓰지 않는다. 거래처가 보낸 정형 데이터를 그대로 옮긴다 (사진 OCR보다 정확하고, 돈이 들지 않는다).
// - 두 문법을 읽는다: UN/CEFACT CII(ZUGFeRD·Factur-X·XRechnung CII)와 OASIS UBL(XRechnung UBL).
// - ZUGFeRD PDF는 안에 붙은 XML 파일을 꺼내 읽는다.
// - 문서 안의 합계끼리 맞는지 먼저 검산한다(줄 합 + 추가금 − 할인 = 과세표준, 과세표준 + 세금 = 총액).
// - 화면은 초안만 만든다. 재료 가격으로 저장되는 건 사람이 줄마다 확인한 뒤다 (receipt.js applyDraft).
import { newId } from '../store/schema.js';

export const MAX_EINVOICE_BYTES = 1400 * 1024; // 원본 보관 한도와 같다 (server/src/evidence.js)

// ── 작은 XML 읽기 (브라우저·서버·테스트에서 똑같이 돈다) ──
// 외부 개체(DTD·ENTITY)는 받지 않는다. 이름공간 접두어는 떼고 local name으로만 찾는다.
const ENT = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const decode = (s) => s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENT[e] ?? m;
});
const local = (n) => n.slice(n.indexOf(':') + 1);

export function parseXml(text) {
  let s = String(text || '').replace(/^﻿/, '');
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw xmlError('doctype');
  s = s.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const root = { name: '#root', attrs: {}, kids: [], text: '' };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)|(<)/g;
  let m;
  while ((m = re.exec(s))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[6] !== undefined) { top.text += decode(m[6]); continue; }
    if (m[7] !== undefined) throw xmlError('broken');
    const name = local(m[3]);
    if (m[2]) {
      if (stack.length < 2 || top.name !== name) throw xmlError('broken');
      stack.pop();
      continue;
    }
    const attrs = {};
    for (const a of m[4].matchAll(/([\w.:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[local(a[1])] = decode(a[2] ?? a[3]);
    const node = { name, attrs, kids: [], text: '' };
    top.kids.push(node);
    if (!m[5]) stack.push(node);
    if (stack.length > 64) throw xmlError('deep');
  }
  if (stack.length !== 1 || !root.kids.length) throw xmlError('broken');
  return root.kids[0];
}
function xmlError(code) { const e = new Error(`xml-${code}`); e.code = 'not-einvoice'; e.why = code; return e; }

const kids = (n, name) => (n ? n.kids.filter((k) => k.name === name) : []);
// 'a/b/c' 경로의 첫 노드
function at(n, path) {
  let cur = n;
  for (const p of path.split('/')) { cur = kids(cur, p)[0]; if (!cur) return null; }
  return cur;
}
const txt = (n, path) => { const x = path ? at(n, path) : n; return x ? x.text.trim() : ''; };
function all(n, path) {
  const parts = path.split('/');
  let cur = [n];
  for (const p of parts) cur = cur.flatMap((c) => kids(c, p));
  return cur;
}

// 금액 문자열 → 센트 (소수 문자열로 계산해서 0.145 같은 값이 틀어지지 않게)
export function toCents(v) {
  const s = String(v ?? '').trim();
  const m = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const f = (m[3] || '').padEnd(3, '0');
  let c = Number(m[2]) * 100 + Number(f.slice(0, 2));
  if (Number(f[2]) >= 5) c += 1;
  return m[1] === '-' ? -c : c;
}
const toNum = (v) => { const s = String(v ?? '').trim(); return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null; };
const pct = (v) => { const n = toNum(v); return n === null ? null : Math.round(n * 100) / 10000; };

// UN/ECE 권고 20 단위 코드 → 앱 단위. 모르는 코드는 개수로 두고 확인 칸을 켠다.
const UNIT = { KGM: 'kg', GRM: 'g', LTR: 'l', MLT: 'ml', H87: 'pc', C62: 'pc', PCE: 'pc', EA: 'pc', XPP: 'pc', XPC: 'pc', XBX: 'pc', XCT: 'pc', XBO: 'pc', XCA: 'pc', XBG: 'pc', XSA: 'pc', XTN: 'pc', XPK: 'pc' };
const PIECE_LIKE = new Set(['H87', 'C62', 'PCE', 'EA', 'XPP']);

// 이름에 적힌 포장량: "Reis 10kg", "Milch 6x1l", "Sahne 12 x 200 ml"
export function packFromName(name) {
  const s = String(name || '').toLowerCase().replace(/,/g, '.');
  const multi = /(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|l|ml)\b/.exec(s);
  if (multi) return { amount: Number(multi[1]) * Number(multi[2]), unit: multi[3] };
  const one = /(\d+(?:\.\d+)?)\s*(kg|g|l|ml)\b/.exec(s);
  if (one) return { amount: Number(one[1]), unit: one[2] };
  return null;
}

// 보증금(Pfand) 줄: 재료 원가가 아니라 돌려받을 돈. 켜서 저장하면 entryType 'pfand'가 된다.
export const DEPOSIT = /pfand|leergut|deposit|mehrweg/i;

// ── 두 문법 → 같은 모양 ──
// { format, typeCode, credit, invoiceNo, date, currency, seller, vatId, lines:[{articleId,name,qty,unitCode,netCents,vatRate}],
//   extras:[{charge, reason, netCents, vatRate}], totals:{lines, charges, allowances, basis, tax, grand, due}, taxes:[{rate,base,tax}] }
function fromCii(doc) {
  const tx = at(doc, 'SupplyChainTradeTransaction');
  const set = at(tx, 'ApplicableHeaderTradeSettlement');
  const sum = at(set, 'SpecifiedTradeSettlementHeaderMonetarySummation');
  const seller = at(tx, 'ApplicableHeaderTradeAgreement/SellerTradeParty');
  const vat = kids(seller, 'SpecifiedTaxRegistration').map((r) => at(r, 'ID')).find((x) => x && x.attrs.schemeID === 'VA');
  const d = txt(doc, 'ExchangedDocument/IssueDateTime/DateTimeString');
  const typeCode = txt(doc, 'ExchangedDocument/TypeCode');
  return {
    format: 'CII',
    typeCode,
    invoiceNo: txt(doc, 'ExchangedDocument/ID'),
    date: /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : '',
    currency: txt(set, 'InvoiceCurrencyCode'),
    seller: txt(seller, 'Name'),
    vatId: vat ? vat.text.trim() : '',
    lines: kids(tx, 'IncludedSupplyChainTradeLineItem').map((li) => {
      const q = at(li, 'SpecifiedLineTradeDelivery/BilledQuantity');
      return {
        articleId: txt(li, 'SpecifiedTradeProduct/SellerAssignedID') || txt(li, 'SpecifiedTradeProduct/GlobalID'),
        name: txt(li, 'SpecifiedTradeProduct/Name'),
        qty: q ? toNum(q.text) : null,
        unitCode: q ? (q.attrs.unitCode || '') : '',
        netCents: toCents(txt(li, 'SpecifiedLineTradeSettlement/SpecifiedTradeSettlementLineMonetarySummation/LineTotalAmount')),
        vatRate: pct(txt(li, 'SpecifiedLineTradeSettlement/ApplicableTradeTax/RateApplicablePercent')),
      };
    }),
    extras: kids(set, 'SpecifiedTradeAllowanceCharge').map((ac) => ({
      charge: txt(ac, 'ChargeIndicator/Indicator') === 'true',
      reason: txt(ac, 'Reason'),
      netCents: toCents(txt(ac, 'ActualAmount')),
      vatRate: pct(txt(ac, 'CategoryTradeTax/RateApplicablePercent')),
    })),
    totals: {
      lines: toCents(txt(sum, 'LineTotalAmount')),
      charges: toCents(txt(sum, 'ChargeTotalAmount')) ?? 0,
      allowances: toCents(txt(sum, 'AllowanceTotalAmount')) ?? 0,
      basis: toCents(txt(sum, 'TaxBasisTotalAmount')),
      tax: kids(sum, 'TaxTotalAmount').map((n) => toCents(n.text)).find((x) => x !== null) ?? null,
      grand: toCents(txt(sum, 'GrandTotalAmount')),
      due: toCents(txt(sum, 'DuePayableAmount')),
    },
    taxes: kids(set, 'ApplicableTradeTax').map((t) => ({ rate: pct(txt(t, 'RateApplicablePercent')), base: toCents(txt(t, 'BasisAmount')), tax: toCents(txt(t, 'CalculatedAmount')) })),
  };
}

function fromUbl(doc) {
  const credit = doc.name === 'CreditNote';
  const party = at(doc, 'AccountingSupplierParty/Party');
  const sum = at(doc, 'LegalMonetaryTotal');
  const taxTotal = kids(doc, 'TaxTotal')[0];
  const vat = kids(party, 'PartyTaxScheme').map((p) => ({ id: txt(p, 'CompanyID'), scheme: txt(p, 'TaxScheme/ID') })).find((p) => p.scheme === 'VAT');
  return {
    format: 'UBL',
    typeCode: credit ? '381' : (txt(doc, 'InvoiceTypeCode') || '380'),
    invoiceNo: txt(doc, 'ID'),
    date: /^\d{4}-\d{2}-\d{2}$/.test(txt(doc, 'IssueDate')) ? txt(doc, 'IssueDate') : '',
    currency: txt(doc, 'DocumentCurrencyCode'),
    seller: txt(party, 'PartyLegalEntity/RegistrationName') || txt(party, 'PartyName/Name'),
    vatId: vat ? vat.id : '',
    lines: kids(doc, credit ? 'CreditNoteLine' : 'InvoiceLine').map((li) => {
      const q = at(li, credit ? 'CreditedQuantity' : 'InvoicedQuantity');
      return {
        articleId: txt(li, 'Item/SellersItemIdentification/ID') || txt(li, 'Item/StandardItemIdentification/ID'),
        name: txt(li, 'Item/Name'),
        qty: q ? toNum(q.text) : null,
        unitCode: q ? (q.attrs.unitCode || '') : '',
        netCents: toCents(txt(li, 'LineExtensionAmount')),
        vatRate: pct(txt(li, 'Item/ClassifiedTaxCategory/Percent')),
      };
    }),
    extras: kids(doc, 'AllowanceCharge').map((ac) => ({
      charge: txt(ac, 'ChargeIndicator') === 'true',
      reason: txt(ac, 'AllowanceChargeReason'),
      netCents: toCents(txt(ac, 'Amount')),
      vatRate: pct(txt(ac, 'TaxCategory/Percent')),
    })),
    totals: {
      lines: toCents(txt(sum, 'LineExtensionAmount')),
      charges: toCents(txt(sum, 'ChargeTotalAmount')) ?? 0,
      allowances: toCents(txt(sum, 'AllowanceTotalAmount')) ?? 0,
      basis: toCents(txt(sum, 'TaxExclusiveAmount')),
      tax: taxTotal ? toCents(txt(taxTotal, 'TaxAmount')) : null,
      grand: toCents(txt(sum, 'TaxInclusiveAmount')),
      due: toCents(txt(sum, 'PayableAmount')),
    },
    taxes: (taxTotal ? kids(taxTotal, 'TaxSubtotal') : []).map((t) => ({ rate: pct(txt(t, 'TaxCategory/Percent')), base: toCents(txt(t, 'TaxableAmount')), tax: toCents(txt(t, 'TaxAmount')) })),
  };
}

export function readEInvoice(xmlText) {
  const doc = parseXml(xmlText);
  let inv;
  if (doc.name === 'CrossIndustryInvoice') inv = fromCii(doc);
  else if (doc.name === 'Invoice' || doc.name === 'CreditNote') inv = fromUbl(doc);
  else throw xmlError('kind');
  inv.credit = inv.typeCode === '381'; // 크레딧 노트(반품·정정): 재료 가격으로 저장하지 않는다
  inv.check = checkTotals(inv);
  return inv;
}

// 문서 안의 숫자끼리 맞는지 (우리 계산이 아니라 거래처 문서의 정합성)
export function checkTotals(inv) {
  const t = inv.totals;
  const problems = [];
  const lineSum = inv.lines.reduce((a, l) => a + (l.netCents ?? 0), 0);
  if (inv.lines.some((l) => l.netCents === null)) problems.push('금액이 없는 줄이 있어요');
  if (t.lines !== null && lineSum !== t.lines) problems.push('줄 금액의 합이 문서의 줄 합계와 달라요');
  if (t.lines !== null && t.basis !== null && t.lines + t.charges - t.allowances !== t.basis) problems.push('줄 합계·추가금·할인이 과세표준과 맞지 않아요');
  if (t.basis !== null && t.tax !== null && t.grand !== null && t.basis + t.tax !== t.grand) problems.push('과세표준 + 세금이 총액과 맞지 않아요');
  for (const x of inv.taxes) {
    if (x.base === null || x.tax === null || x.rate === null) continue;
    if (Math.abs(Math.round(x.base * x.rate) - x.tax) > 1) problems.push(`${Math.round(x.rate * 100)}% 세금 계산이 맞지 않아요`);
  }
  if (inv.currency && inv.currency !== 'EUR') problems.push(`통화가 ${inv.currency}예요 (유로만 저장해요)`);
  if (t.grand === null) problems.push('총액이 없어요');
  return { ok: !problems.length, problems };
}

// ── ZUGFeRD·Factur-X PDF 안의 XML 꺼내기 ──
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}
const latin1 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode.apply(null, u8.subarray(i, i + 8192)); return s; };
const looksInvoice = (x) => /CrossIndustryInvoice|urn:oasis:names:specification:ubl:schema:xsd:(Invoice|CreditNote)-2/.test(x);

export async function xmlFromPdf(u8) {
  const s = latin1(u8);
  if (!s.startsWith('%PDF')) throw xmlError('kind');
  const re = /\d+\s+\d+\s+obj\b/g;
  let m;
  const starts = [];
  while ((m = re.exec(s))) starts.push(m.index);
  for (let i = 0; i < starts.length; i += 1) {
    const end = s.indexOf('endobj', starts[i]);
    const obj = s.slice(starts[i], end < 0 ? s.length : end);
    if (!obj.includes('/EmbeddedFile')) continue;
    const st = /stream\r?\n/.exec(obj);
    if (!st) continue;
    const head = obj.slice(0, st.index);
    let a = starts[i] + st.index + st[0].length;
    let b = starts[i] + obj.lastIndexOf('endstream');
    if (b <= a) continue;
    while (b > a && (u8[b - 1] === 0x0a || u8[b - 1] === 0x0d)) b -= 1;
    let data = u8.subarray(a, b);
    try {
      if (/\/FlateDecode/.test(head)) data = await inflate(data);
      else if (/\/Filter/.test(head)) continue; // 다른 압축은 읽지 않는다
    } catch { continue; }
    const x = new TextDecoder('utf-8').decode(data);
    if (looksInvoice(x)) return x;
  }
  const e = new Error('no-xml'); e.code = 'no-xml'; throw e;
}

// 파일(바이트) → 인보이스. XML이든 PDF든.
export async function readEInvoiceFile(u8) {
  if (u8.length > MAX_EINVOICE_BYTES) { const e = new Error('too-big'); e.code = 'too-big'; throw e; }
  const head = latin1(u8.subarray(0, 5));
  const xml = head === '%PDF-' ? await xmlFromPdf(u8) : new TextDecoder('utf-8').decode(u8);
  if (!looksInvoice(xml)) throw xmlError('kind');
  return readEInvoice(xml);
}

// ── 인보이스 → 확인 대기열 초안 ──
export const sellerKey = (inv) => (inv.vatId || inv.seller || '').replace(/\s+/g, '').toUpperCase().slice(0, 40);
const euro = (c) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','));
const grossOf = (net, rate) => (net === null || rate === null ? null : Math.round(net * (1 + rate)));

export function draftFromEInvoice(inv, ingredients, articles, suggest, todayIso) {
  const sk = sellerKey(inv);
  const lines = inv.lines.slice(0, 80).map((l) => {
    const uncertain = [];
    let amount = l.qty;
    let unit = UNIT[l.unitCode] || null;
    const pack = packFromName(l.name);
    if (pack && (!unit || PIECE_LIKE.has(l.unitCode)) && amount !== null) {
      amount = Math.round(amount * pack.amount * 1000) / 1000;
      unit = pack.unit;
      uncertain.push('amount'); // 이름의 포장량으로 계산했으니 한 번 보세요
    }
    if (!unit) { unit = 'pc'; uncertain.push('unit'); }
    const rate = l.vatRate === 0.07 || l.vatRate === 0.19 ? l.vatRate : null;
    if (rate === null) uncertain.push('vatRate');
    const remembered = l.articleId && articles[`${sk}|${l.articleId}`];
    const known = remembered && ingredients.some((i) => i.id === remembered) ? remembered : null;
    return {
      id: newId('rl'),
      include: !DEPOSIT.test(l.name),
      pfand: DEPOSIT.test(l.name),
      name: l.name.slice(0, 80),
      amount: amount === null ? '' : String(amount).replace('.', ','),
      unit,
      gross: euro(grossOf(l.netCents, rate ?? l.vatRate)),
      vatRate: rate ?? 0.07,
      ingredientId: known || suggest(l.name, ingredients) || '',
      newName: '',
      uncertain,
      articleId: String(l.articleId || '').slice(0, 40),
      netCents: l.netCents,
      remembered: !!known,
    };
  });
  // 문서 전체의 추가금·할인(배송비 등)은 재료가 아니라서 기본은 저장하지 않는다. 합계 검산에는 보인다.
  for (const x of inv.extras.slice(0, 10)) {
    const net = x.netCents === null ? null : (x.charge ? x.netCents : -x.netCents);
    lines.push({
      id: newId('rl'), include: false, name: `${x.charge ? '추가금' : '할인'}: ${x.reason || '사유 없음'}`.slice(0, 80),
      amount: '1', unit: 'pc', gross: euro(grossOf(net, x.vatRate)), vatRate: x.vatRate === 0.19 ? 0.19 : 0.07,
      ingredientId: '', newName: '', uncertain: [], articleId: '', netCents: net, remembered: false, extra: true,
    });
  }
  return {
    id: newId('rcpt'),
    createdAt: todayIso,
    source: 'einvoice',
    supplier: inv.seller.slice(0, 60),
    date: inv.date || todayIso,
    total: euro(inv.totals.grand),
    lines,
    ai: null,
    doc: {
      format: inv.format,
      invoiceNo: inv.invoiceNo.slice(0, 40),
      vatId: inv.vatId.slice(0, 20),
      seller: sk,
      credit: inv.credit,
      netCents: inv.totals.basis,
      taxCents: inv.totals.tax,
      grossCents: inv.totals.grand,
      taxes: inv.taxes.slice(0, 6),
      ok: inv.check.ok,
      problems: inv.check.problems.slice(0, 6),
    },
  };
}
