// 확인된 사건 → 장부. 순수 함수. 사람이 ✓를 누른 사건만 여기로 온다.
// 장부: 재료(단가 이력·가게 단위), 재고, 폐기, 메모, 메뉴. 모든 사건은 events에 남는다.
import { newId, upsertMenu } from '../store/schema.js';
import { isStdUnit, toBase, STD_UNITS } from '../core/units.js';
import { unitCost, vatModeOf } from '../core/cost.js';
import { formatEuro, formatNum } from '../core/money.js';
import { KINDS } from './parse.js';
import { tagIdea } from '../advisor/ideas.js';
import { themesOf, langOf } from '../advisor/reviews.js';

const COUNT_UNITS = ['pc', '병', '캔', '판', '포기', '덩이', '마리'];
export function guessBaseUnit(unit) {
  if (unit === 'g' || unit === 'kg') return 'g';
  if (unit === 'ml' || unit === 'l') return 'ml';
  if (COUNT_UNITS.includes(unit)) return 'pc';
  return 'g';
}

const day = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const daysBetween = (a, b) => Math.round((day(b) - day(a)) / 86400000);

// 이 사건에 가게 단위 정의가 필요한가 ("한 망은 몇 kg?")
export function needsUnitDef(state, ev, { ignoreDraft = false } = {}) {
  if (!ev.unit || isStdUnit(ev.unit) || ev.qty === 0 || !['waste', 'use', 'purchase'].includes(ev.kind)) return false; // 돈이 걸릴 때만 묻는다
  const ing = state.ingredients.find((i) => i.id === ev.ingredientId);
  if (!ignoreDraft && ev.unitDef && Number.isFinite(ev.unitDef.amount) && ev.unitDef.amount > 0) return false;
  return !(ing && ing.shopUnits && ing.shopUnits[ev.unit] && ing.shopUnits[ev.unit].amount > 0);
}

// 이 사건이 미칠 영향(미리보기). 숫자는 엔진이 계산한다.
export function preview(state, ev, today) {
  const ing = state.ingredients.find((i) => i.id === ev.ingredientId);
  const shadow = ing ? withUnitDef(ing, ev) : null;
  const out = { lines: [], warn: null, lossCents: null };
  if (ev.kind === 'waste' || ev.kind === 'use') {
    const uc = shadow ? unitCost(shadow, vatModeOf(state.profile)) : { perBase: null };
    const b = shadow && ev.qty !== null ? toBase(ev.qty, ev.unit || shadow.baseUnit, shadow) : { qty: null };
    if (uc.perBase !== null && b.qty !== null) {
      out.lossCents = Math.round(uc.perBase * b.qty);
      out.lines.push(`${ev.kind === 'waste' ? '예상 손실' : '쓴 재료 값'} 약 ${formatEuro(out.lossCents)}`);
    } else {
      out.lines.push(!ing ? '새 재료라 금액은 아직 모릅니다' : uc.perBase === null ? '산 가격이 없어 금액은 모릅니다' : `"${ev.unit}" 양을 몰라 금액은 모릅니다`);
    }
  }
  const st = ing ? (state.stock || {})[ing.id] : null;
  if (ev.kind === 'stock') {
    if (st && st.unit === ev.unit) out.lines.push(`재고 ${formatNum(st.qty, 2)} → ${formatNum(ev.qty ?? 0, 2)} ${ev.unit}`);
    // 어긋남: 최근 2일 안에 산 양보다 훨씬 적게 남았다고 함
    if (ing && Number.isFinite(ev.qty)) {
      const recent = (ing.purchases || []).filter((p) => p.date && daysBetween(p.date, today) <= 2 && daysBetween(p.date, today) >= 0 && p.packUnit === ev.unit);
      const got = recent.reduce((s, p) => s + (p.packQty || 0), 0);
      if (got > 0 && ev.qty <= got * 0.2) out.warn = `최근 2일 안에 ${formatNum(got, 2)} ${ev.unit} 들어왔는데 ${formatNum(ev.qty, 2)} ${ev.unit} 남았다고 합니다. 맞는지 한 번 확인해 주세요.`;
    }
  }
  if ((ev.kind === 'waste' || ev.kind === 'use') && st && st.unit === ev.unit && Number.isFinite(ev.qty) && ev.qty > st.qty) {
    out.warn = `기록된 재고(${formatNum(st.qty, 2)} ${st.unit})보다 많이 ${ev.kind === 'waste' ? '버렸다고' : '썼다고'} 합니다. 재고나 양을 확인해 주세요.`;
  }
  if (ev.kind === 'purchase') {
    if (ev.priceCents && ev.qty) out.lines.push(`가격 기록: ${formatNum(ev.qty, 2)} ${ev.unit} = ${formatEuro(ev.priceCents)} (사장님 말)`);
    else out.lines.push('금액이 없어 재고만 늘립니다. 영수증 사진이 있으면 가격도 들어갑니다.');
  }
  if (ev.kind === 'menu') {
    const m = state.menus.find((x) => x.id === ev.menuId);
    if (m) out.lines.push(`${m.name} 판매가 ${formatEuro(m.priceCents)} → ${formatEuro(ev.priceCents)}`);
  }
  return out;
}

function withUnitDef(ing, ev) {
  if (!ev.unitDef || !ev.unit || isStdUnit(ev.unit)) return ing;
  return { ...ing, shopUnits: { ...ing.shopUnits, [ev.unit]: { amount: ev.unitDef.amount, unit: ev.unitDef.unit } } };
}

// 사건 확정 → 새 상태. who: { by, role }
export function applyEvent(state, ev, { by, role = 'owner', at = new Date().toISOString(), today }) {
  const s = structuredClone(state);
  s.stock = s.stock || {};
  s.waste = s.waste || [];
  s.notes = s.notes || [];
  s.events = s.events || [];
  let ing = null;
  if (['waste', 'stock', 'use', 'purchase'].includes(ev.kind)) {
    ing = s.ingredients.find((i) => i.id === ev.ingredientId);
    if (!ing && ev.name) {
      ing = s.ingredients.find((i) => i.name.trim() === ev.name.trim());
      if (!ing) {
        ing = { id: newId('ing'), name: ev.name.trim().slice(0, 60), baseUnit: guessBaseUnit(ev.unit), shopUnits: {}, purchases: [] };
        s.ingredients.push(ing);
      }
    }
    if (ing && ev.unitDef && ev.unit && !isStdUnit(ev.unit) && ev.unitDef.amount > 0 && STD_UNITS[ev.unitDef.unit]) {
      ing.shopUnits[ev.unit] = { amount: ev.unitDef.amount, unit: ev.unitDef.unit };
    }
  }
  const pv = preview(s, { ...ev, ingredientId: ing ? ing.id : ev.ingredientId }, today);
  const cur = ing ? s.stock[ing.id] : null;
  const setStock = (qty) => { s.stock[ing.id] = { qty: Math.max(0, Math.round(qty * 1000) / 1000), unit: ev.unit || (cur && cur.unit) || '', at, by }; };
  let summary = '';
  if (ev.kind === 'stock' && ing) {
    setStock(ev.qty ?? 0);
    summary = `${ing.name} ${ev.qty === 0 ? '다 떨어짐' : `${formatNum(ev.qty, 2)} ${ev.unit} 남음`}`;
  } else if ((ev.kind === 'waste' || ev.kind === 'use') && ing) {
    if (ev.kind === 'waste') s.waste.push({ id: newId('ws'), at, by, ingredientId: ing.id, qty: ev.qty, unit: ev.unit, lossCents: pv.lossCents });
    if (cur && cur.unit === ev.unit && Number.isFinite(ev.qty)) setStock(cur.qty - ev.qty);
    summary = `${ing.name} ${ev.qty !== null ? `${formatNum(ev.qty, 2)} ${ev.unit} ` : ''}${KINDS[ev.kind].verb}${pv.lossCents !== null ? ` (약 ${formatEuro(pv.lossCents)})` : ''}`;
  } else if (ev.kind === 'purchase' && ing) {
    if (ev.priceCents && Number.isFinite(ev.qty) && ev.qty > 0 && ev.unit) {
      ing.purchases.push({ id: newId('pur'), date: today, grossCents: ev.priceCents, vatRate: 0.07, packQty: ev.qty, packUnit: ev.unit, source: 'owner', note: '인박스' });
    }
    if (cur && cur.unit === ev.unit && Number.isFinite(ev.qty)) setStock(cur.qty + ev.qty);
    else if (!cur && Number.isFinite(ev.qty)) setStock(ev.qty);
    summary = `${ing.name} ${ev.qty !== null ? `${formatNum(ev.qty, 2)} ${ev.unit} ` : ''}삼${ev.priceCents ? ` ${formatEuro(ev.priceCents)}` : ''}`;
  } else if (ev.kind === 'menu') {
    const m = s.menus.find((x) => x.id === ev.menuId);
    if (m && ev.priceCents) {
      const next = upsertMenu(s, { ...m, priceCents: ev.priceCents }, at);
      Object.assign(s, next);
      summary = `${m.name} 판매가 ${formatEuro(m.priceCents)} → ${formatEuro(ev.priceCents)}`;
    }
  } else if (ev.kind === 'review') {
    s.guestReviews = s.guestReviews || [];
    const text = String(ev.text || '').slice(0, 1200);
    s.guestReviews.push({ id: newId('rv'), at, by, rating: Number.isInteger(ev.rating) ? ev.rating : null, platform: ev.platform || 'other', lang: ev.lang || langOf(text), text, themes: themesOf(text), reply: '', status: 'new', doneAt: '' });
    s.guestReviews = s.guestReviews.slice(-300);
    summary = `리뷰${ev.rating ? ` ${'★'.repeat(ev.rating)}` : ''}: ${text.slice(0, 50)}`;
  } else if (ev.kind === 'idea') {
    s.ideas = s.ideas || [];
    const text = (ev.text || ev.name).slice(0, 300);
    s.ideas.push({ id: newId('id'), at, by: ev.anon ? '' : by, role, anon: Boolean(ev.anon), text, tag: tagIdea(text), status: 'new', reply: '', until: '', decidedBy: '', decidedAt: '' });
    s.ideas = s.ideas.slice(-300);
    summary = `아이디어: ${text.slice(0, 60)}`;
  } else {
    s.notes.push({ id: newId('nt'), at, by, role, text: (ev.text || ev.name).slice(0, 300), done: false });
    summary = `메모: ${(ev.text || ev.name).slice(0, 60)}`;
  }
  s.events.push({ id: ev.id, at, by: ev.kind === 'idea' && ev.anon ? '(이름 없이)' : by, role, kind: ev.kind, text: (ev.text || '').slice(0, 300), name: ing ? ing.name : ev.name, qty: ev.qty, unit: ev.unit, priceCents: ev.priceCents, status: 'confirmed', summary });
  s.events = s.events.slice(-500);
  s.inbox = (s.inbox || []).filter((x) => x.id !== ev.id);
  return { state: s, summary: summary || KINDS[ev.kind].label };
}

// 이번 달 폐기 합계 (모르는 금액은 따로 센다)
export function wasteSummary(state, monthIso) {
  const list = (state.waste || []).filter((w) => w.at.slice(0, 7) === monthIso);
  const known = list.filter((w) => Number.isFinite(w.lossCents));
  return { count: list.length, cents: known.reduce((s, w) => s + w.lossCents, 0), unknown: list.length - known.length };
}

// 이번 달 매입 합계 (재료 가격 기록 기준)
export function purchaseSummary(state, monthIso) {
  let cents = 0, n = 0;
  for (const i of state.ingredients) for (const p of i.purchases || []) if (String(p.date).slice(0, 7) === monthIso && Number.isFinite(p.grossCents)) { cents += p.grossCents; n++; }
  return { count: n, cents };
}
