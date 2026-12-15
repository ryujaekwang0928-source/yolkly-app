// 취소 전표(Storno): 확정된 매입·현금 기록은 덮어쓰거나 지우지 않는다.
// 고칠 때는 원본을 그대로 두고, 원본을 가리키는(stornoOf) 마이너스 기록을 더한 뒤 필요하면 새 기록을 단다.
// 그래서 합계는 맞고(원본 + 취소 = 0), 누가 언제 무엇을 바로잡았는지가 기록과 사건 장부에 남는다 (GoBD: 변경 이력).
import { newId } from '../store/schema.js';

export class StornoError extends Error {
  constructor(code) { super(code); this.code = code; }
}

const neg = (x) => (Number.isFinite(x) ? -x : x);
const today = (at) => String(at || new Date().toISOString()).slice(0, 10);

// 이미 취소된 원본인지, 그 자체가 취소 전표인지
export const isCancelled = (list, id) => list.some((x) => x.stornoOf === id);

function findPurchase(state, ingredientId, purchaseId) {
  const ing = state.ingredients.find((i) => i.id === ingredientId);
  if (!ing) throw new StornoError('ingredient-missing');
  const p = ing.purchases.find((x) => x.id === purchaseId);
  if (!p) throw new StornoError('purchase-missing');
  if (p.stornoOf) throw new StornoError('is-storno');
  if (isCancelled(ing.purchases, p.id)) throw new StornoError('already-cancelled');
  return { ing, p };
}

// 원본의 금액을 모두 뒤집은 전표. 날짜는 취소한 날 (원본 날짜는 원본에 남는다).
export function stornoEntry(p, { at, by = '', reason = '' } = {}) {
  return {
    id: newId('pur'),
    date: today(at),
    grossCents: neg(p.grossAmount ?? p.grossCents),
    grossAmount: neg(p.grossAmount ?? p.grossCents),
    netAmount: neg(p.netAmount),
    vatAmount: neg(p.vatAmount),
    vatRate: p.vatRate,
    entryType: p.entryType || 'purchase',
    packQty: neg(p.packQty),
    packUnit: p.packUnit,
    source: p.source,
    note: `Storno${reason ? `: ${reason}` : ''}${by ? ` · ${by}` : ''}`.slice(0, 200),
    stornoOf: p.id,
    ...(p.doc ? { doc: p.doc, docSha: p.docSha || '' } : {}),
    ...(p.inv ? { inv: p.inv } : {}),
  };
}

// 매입 취소: 상태를 복사해 취소 전표만 더한다
export function stornoPurchase(state, ingredientId, purchaseId, meta = {}) {
  const s = structuredClone(state);
  const { ing, p } = findPurchase(s, ingredientId, purchaseId);
  ing.purchases.push(stornoEntry(p, meta));
  return s;
}

// 매입 정정: 취소 전표 + 바로잡은 새 기록 (새 기록은 원본 값을 바탕으로 바꾼 칸만 덮는다)
export function correctPurchase(state, ingredientId, purchaseId, patch, meta = {}) {
  const s = stornoPurchase(state, ingredientId, purchaseId, meta);
  const ing = s.ingredients.find((i) => i.id === ingredientId);
  const orig = ing.purchases.find((x) => x.id === purchaseId);
  const fixed = { ...orig, ...patch, id: newId('pur'), date: patch.date || orig.date };
  delete fixed.stornoOf;
  // 총액을 바꾸면 세전·세금은 다시 계산되게 비운다 (patch에 세전이 있으면 그것을 쓴다)
  if ('grossAmount' in patch || 'grossCents' in patch || 'vatRate' in patch) {
    const g = patch.grossAmount ?? patch.grossCents ?? orig.grossAmount;
    fixed.grossAmount = g; fixed.grossCents = g;
    if (!('netAmount' in patch)) { delete fixed.netAmount; delete fixed.vatAmount; }
  }
  ing.purchases.push(fixed);
  return s;
}

// 현금 기록: 그날 이미 센 기록이 있으면 취소 전표 + 새 기록. 같은 값이면 아무것도 바꾸지 않는다.
export function effectiveCash(cash) {
  const list = cash || [];
  const cancelled = new Set(list.filter((c) => c.stornoOf).map((c) => c.stornoOf));
  return list.filter((c) => !c.stornoOf && !cancelled.has(c.id));
}

export function correctCash(cash, entry) {
  const list = cash || [];
  const cur = effectiveCash(list).find((c) => c.day === entry.day);
  if (!cur) return [...list, entry];
  if (cur.countedCents === entry.countedCents && cur.zCents === entry.zCents && JSON.stringify(cur.zbon || null) === JSON.stringify(entry.zbon || null) && (cur.evidenceId || '') === (entry.evidenceId || '')) return list;
  const storno = { id: newId('cs'), day: cur.day, at: entry.at, by: entry.by, countedCents: -cur.countedCents, zCents: Number.isFinite(cur.zCents) ? -cur.zCents : null, ...(cur.zbon ? { zbon: Object.fromEntries(Object.entries(cur.zbon).map(([k, v]) => [k, -v])) } : {}), stornoOf: cur.id };
  return [...list, storno, entry];
}
