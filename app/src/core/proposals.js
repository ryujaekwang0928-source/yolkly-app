// 통합 제안(Proposal): 사진·음성·전자 인보이스·AI 에이전트(나중에 MCP)가 모두 같은 길로 들어온다.
//   들어온 것 → 엔진 검사(engineCheck) → 경로 결정(바로 반영 | 사장 승인 대기) → 반영
// 원칙
// - 숫자 판정은 이 파일의 엔진 코드만 한다 (AI가 낸 값도 여기서 다시 본다).
// - 돈·바깥으로 나가는 것·근무 변경(purchase·order_draft·review_reply·shift_change)은 누가 보냈든 사장 승인 대기.
// - 재고·위생(stock·hygiene)은 직원·사장이 보낸 것만, 엔진 검사에 오류가 없을 때 바로 반영. 에이전트가 보낸 것은 언제나 대기.
// - 화면(사장 승인)과 서버(perm.js)가 같은 함수를 쓴다. 서버가 최종 판정을 한다.
import { newId } from '../store/schema.js';
import { applyEvent } from '../inbox/apply.js';
import { tempOk } from '../rhythm/rituals.js';
import { activePurchases, unitCost, menuEconomics, indexById, vatModeOf } from './cost.js';
import { toBase, isStdUnit } from './units.js';

import { SOURCES, INTENTS, STATUSES, ACTOR_ROLES, REQ_ID, cleanPayload, normalizeProposal } from '../store/schema.js';
export { SOURCES, INTENTS, STATUSES, ACTOR_ROLES, REQ_ID, cleanPayload, normalizeProposal };
export const DIRECT_INTENTS = { stock: 'stock.set', hygiene: 'hygiene.add' };
// 언제나 사장 승인: 돈 · 바깥 발신 · 근무 변경
export const APPROVAL_INTENTS = new Set(['purchase', 'order_draft', 'review_reply', 'shift_change']);
export const INTENT_KO = { purchase: '구입', stock: '재고', order_draft: '발주 초안', review_reply: '리뷰 답글', shift_change: '근무 변경', hygiene: '위생 온도' };
export const SOURCE_KO = { photo: '사진', voice: '음성', einvoice: '전자 인보이스', agent: 'AI 에이전트', email: '이메일 자동 수신' };
const findIng = (s, p) => (p.ingredientId && s.ingredients.find((i) => i.id === p.ingredientId))
  || (p.name && s.ingredients.find((i) => i.name.trim().toLowerCase() === p.name.trim().toLowerCase())) || null;
const unitOk = (u, ing) => Boolean(u) && (isStdUnit(u) || u === 'pc' || Boolean(ing && ing.shopUnits && ing.shopUnits[u]));

// 말로 남긴 숫자 상식 검사: 평소 양(같은 단위로 산 양의 가운데 값, 없으면 지금 재고)의 10배를 넘으면 잘못 들었을 수 있다
export const IMPLAUSIBLE_X = 10;
export function typicalQty(s, ing, unit) {
  if (!ing) return null;
  const qs = activePurchases(ing).filter((x) => x.packUnit === unit && Number.isFinite(x.packQty) && x.packQty > 0).map((x) => x.packQty).sort((a, b) => a - b);
  if (qs.length) return qs[Math.floor((qs.length - 1) / 2)];
  const st = (s.stock || {})[ing.id];
  return st && st.unit === unit && Number.isFinite(st.qty) && st.qty > 0 ? st.qty : null;
}
const tooMuch = (s, ing, qty, unit) => { const t = typicalQty(s, ing, unit); return t !== null && Number.isFinite(qty) && qty > t * IMPLAUSIBLE_X; };

// 엔진 검사: error = 반영하면 안 됨 · warn = 사람이 한 번 볼 것 · ok
export function checkProposal(state, intent, payload) {
  const s = state;
  const err = [];
  const warn = [];
  const p = cleanPayload(intent, payload);
  if (!INTENTS.includes(intent)) return { status: 'error', flags: ['unknown-intent'] };
  if (intent === 'purchase' || intent === 'stock') {
    const ing = findIng(s, p);
    if (!ing && !p.name.trim()) err.push('missing:ingredient');
    if (!ing && p.name.trim()) warn.push('new-ingredient');
    if (p.qty === null || p.qty < 0 || (intent === 'purchase' && p.qty === 0)) err.push('bad:qty');
    if (!unitOk(p.unit, ing)) err.push('bad:unit');
    if (ing && tooMuch(s, ing, p.qty, p.unit)) warn.push('qty-implausible');
    if (intent === 'purchase') {
      if (p.grossCents === null || p.grossCents <= 0) err.push('bad:amount');
      if (p.vatRate === null) err.push('missing:vat-rate');
      if (!p.date) err.push('missing:date');
      if (p.netCents !== null && p.grossCents !== null && (p.netCents <= 0 || p.netCents > p.grossCents)) err.push('bad:net');
      // 지난 구입보다 단가가 30% 넘게 다르면 한 번 보게 한다 (세전 기준)
      if (ing && !err.length && activePurchases(ing).length) {
        const before = unitCost(ing, 'regular').perBase;
        const base = toBase(p.qty, p.unit, ing).qty;
        const net = p.netCents ?? Math.round(p.grossCents / (1 + p.vatRate));
        if (before && base) {
          const ratio = net / base / before;
          if (ratio > 1.3 || ratio < 0.7) warn.push('price-jump');
        }
      }
      // 이 값으로 바뀌면 원가율 경고선을 넘는 메뉴가 생기는가 (세전 기준, 엔진 계산)
      if (ing && !err.length && costRatioOver(s, ing, p)) warn.push('cost-ratio-high');
    }
    if (intent === 'stock' && ing && !err.length) {
      if (p.qty === 0) warn.push('stock-out');
      else {
        const last = activePurchases(ing).filter((x) => x.packUnit === p.unit).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
        if (last && Number.isFinite(last.packQty) && p.qty <= last.packQty * 0.25) warn.push('stock-low');
      }
    }
  } else if (intent === 'hygiene') {
    if (p.temp === null || p.temp < -40 || p.temp > 30) err.push('bad:temp');
    else if (tempOk(p.kind, p.temp) === false) warn.push(p.action.trim() ? 'temp-out' : 'temp-out-no-action');
    if (!p.device.trim()) warn.push('missing:device');
  } else if (intent === 'order_draft') {
    const lines = p.lines.filter((l) => (l.ingredientId || l.name) && l.qty !== null && l.qty > 0);
    if (!lines.length) err.push('empty:lines');
    if (lines.length < p.lines.length) warn.push('dropped:lines');
    if (lines.some((l) => tooMuch(s, findIng(s, l), l.qty, l.unit))) warn.push('qty-implausible');
  } else if (intent === 'review_reply') {
    const rv = (s.guestReviews || []).find((r) => r.id === p.reviewId);
    if (!rv) err.push('missing:review');
    if (!p.text.trim()) err.push('empty:text');
    if (rv && rv.status === 'replied') warn.push('already-replied');
  } else if (intent === 'shift_change') {
    const slot = s.shiftPlan.slots.find((x) => x.id === p.slotId);
    if (!slot) err.push('missing:slot');
    if (p.to && !s.team.some((m) => m.id === p.to)) err.push('missing:member');
    if (slot && (s.swaps || []).some((w) => w.slotId === slot.id && ['asked', 'accepted'].includes(w.status))) warn.push('open-swap');
  }
  return { status: err.length ? 'error' : warn.length ? 'warn' : 'ok', flags: [...err, ...warn] };
}

function costRatioOver(s, ing, p) {
  const limit = Number.isFinite(s.settings && s.settings.costAlertRatio) ? s.settings.costAlertRatio : 0.35;
  const vm = vatModeOf(s.profile);
  const net = p.netCents ?? Math.round(p.grossCents / (1 + p.vatRate));
  const trial = { ...ing, purchases: [...ing.purchases, { id: '__trial', date: '9999-12-31', grossCents: p.grossCents, grossAmount: p.grossCents, netAmount: net, vatAmount: p.grossCents - net, vatRate: p.vatRate, entryType: 'purchase', packQty: p.qty, packUnit: p.unit, source: 'receipt' }] };
  const byId = indexById(s.ingredients.map((i) => (i.id === ing.id ? trial : i)));
  return (s.menus || []).some((m) => !m.hidden && (m.lines || []).some((l) => l.ingredientId === ing.id) && (menuEconomics(m, byId, vm).costRatio ?? 0) > limit);
}

// 경로: 'apply' = 바로 반영 · 'pending' = 사장 승인 대기 (서버가 최종 판정)
export function routeProposal({ actorRole, source, intentType, engineCheck }, allowed = () => true) {
  if (APPROVAL_INTENTS.has(intentType)) return 'pending';
  if (!DIRECT_INTENTS[intentType] || !allowed(DIRECT_INTENTS[intentType])) return 'pending';
  if (source === 'agent' || actorRole === 'agent') return 'pending';
  if (!engineCheck || engineCheck.status === 'error') return 'pending';
  // 잘못 들었을 수 있는 숫자는 바로 반영하지 않고 사장이 한 번 본다
  if (engineCheck.flags.includes('qty-implausible')) return 'pending';
  return actorRole === 'staff' || actorRole === 'owner' ? 'apply' : 'pending';
}

// 제안을 가게 상태에 반영한다 (승인했거나 바로 반영일 때). who = { name, key, at }
export function applyProposal(state, proposal, who) {
  const p = proposal.payload;
  const at = who.at;
  const today = at.slice(0, 10);
  let s = structuredClone(state);
  switch (proposal.intentType) {
    case 'stock': {
      s = applyEvent(s, { id: newId('ev'), kind: 'stock', ingredientId: p.ingredientId, name: p.name, qty: p.qty, unit: p.unit, text: '' }, { by: who.name, role: proposal.actorRole === 'owner' ? 'owner' : 'staff', at, today }).state;
      break;
    }
    case 'hygiene':
      s.hygiene.push({ id: newId('hy'), at, by: who.name, device: p.device, kind: p.kind, temp: p.temp, ok: tempOk(p.kind, p.temp), action: p.action, context: 'proposal' });
      break;
    case 'purchase': {
      let ing = findIng(s, p);
      if (!ing) {
        ing = { id: newId('ing'), name: p.name.trim(), baseUnit: isStdUnit(p.unit) ? ({ kg: 'g', g: 'g', l: 'ml', ml: 'ml' }[p.unit] || 'g') : 'g', shopUnits: {}, purchases: [] };
        s.ingredients.push(ing);
      }
      ing.purchases.push({
        id: newId('pur'), date: p.date, grossCents: p.grossCents, grossAmount: p.grossCents,
        ...(p.netCents !== null ? { netAmount: p.netCents, vatAmount: p.grossCents - p.netCents } : {}),
        vatRate: p.vatRate, entryType: 'purchase', packQty: p.qty, packUnit: p.unit,
        source: proposal.evidenceId || proposal.source === 'einvoice' ? 'receipt' : 'owner',
        note: [p.supplier, SOURCE_KO[proposal.source]].filter(Boolean).join(' · ').slice(0, 200),
        ...(proposal.evidenceId ? { doc: proposal.evidenceId } : {}),
      });
      break;
    }
    case 'review_reply': {
      const rv = s.guestReviews.find((r) => r.id === p.reviewId);
      if (rv) rv.reply = p.text; // 답글은 사장이 플랫폼에 직접 올린다 (여기서는 확정된 문장만)
      break;
    }
    case 'shift_change': {
      const slot = s.shiftPlan.slots.find((x) => x.id === p.slotId);
      if (slot) {
        s.swaps.push({ id: newId('sw'), slotId: slot.id, kind: p.kind, from: proposal.actor || slot.memberId, to: p.to, taker: p.to, status: 'approved', reason: p.kind === 'sick' ? (p.reason || 'personal') : '', at: proposal.at || at, by: proposal.actorName, note: p.note, decidedAt: at });
        if (p.to) { slot.memberId = p.to; slot.open = false; } else slot.open = true;
      }
      break;
    }
    default: break; // order_draft: 승인 = 보낼 문장 확정. 보내기는 사장이 직접
  }
  return s;
}

// 새 제안 만들기 (서버 perm.js와 테스트가 쓴다): 검사 → 경로 → 필요하면 반영
export function createProposal(state, input, who, { allowed, extraFlags = [] } = {}) {
  const intentType = INTENTS.includes(input.intentType) ? input.intentType : null;
  if (!intentType) { const e = new Error('intent'); e.code = 'intent'; throw e; }
  const payload = cleanPayload(intentType, input.payload);
  const engineCheck = mergeFlags(checkProposal(state, intentType, payload), extraFlags);
  const actorRole = input.source === 'agent' ? 'agent' : (who.role === 'owner' ? 'owner' : 'staff');
  const base = normalizeProposal({
    id: input.id, clientReqId: input.clientReqId, source: input.source, actorRole, actor: who.key, actorName: who.name,
    intentType, payload, engineCheck, evidenceId: input.evidenceId, sender: input.sender, status: 'pending', at: who.at, group: input.group,
  });
  const mode = routeProposal(base, allowed);
  let s = state;
  const proposal = mode === 'apply' ? { ...base, status: 'approved', auto: true, decidedAt: who.at, decidedBy: 'auto' } : base;
  if (mode === 'apply') s = applyProposal(s, proposal, who);
  s = { ...s, proposals: [...(s.proposals || []), proposal].slice(-300) };
  return { state: s, proposal, mode };
}

// 엔진이 묶음 단위로 찾은 표시(영수증 합계 불일치 등)를 더한다. 오류는 'missing:'·'bad:'·'empty:'로 시작하는 것뿐
export function mergeFlags(check, extra = []) {
  const flags = [...new Set([...check.flags, ...extra])];
  const isErr = (f) => /^(missing|bad|empty|unknown):/.test(f) || f === 'unknown-intent';
  return { status: flags.some(isErr) ? 'error' : flags.length ? 'warn' : 'ok', flags };
}

// 사장이 [수정]: 고친 칸으로 다시 검사한다 (승인은 따로 한 번 더 누른다)
export function editProposal(state, id, patch) {
  const p = (state.proposals || []).find((x) => x.id === id);
  if (!p || p.status !== 'pending') return { state, changed: false };
  const payload = cleanPayload(p.intentType, { ...p.payload, ...patch });
  const next = { ...p, payload, engineCheck: checkProposal(state, p.intentType, payload), edited: true };
  return { state: { ...state, proposals: state.proposals.map((x) => (x.id === id ? next : x)) }, changed: true, proposal: next };
}

// 사장 결정. 엔진 오류가 있는 제안은 승인할 수 없다.
export function decideProposal(state, id, { ok, by, at }) {
  const p = (state.proposals || []).find((x) => x.id === id);
  if (!p || p.status !== 'pending') return { state, changed: false, reason: 'not-pending' };
  if (ok && p.engineCheck.status === 'error') return { state, changed: false, reason: 'engine-error' };
  // 지금 상태로 다시 검사한다 (그 사이에 재료·근무가 바뀌었을 수 있다)
  const recheck = mergeFlags(checkProposal(state, p.intentType, p.payload), p.edited ? [] : p.engineCheck.flags.filter((f) => /^(receipt|vat)-/.test(f)));
  if (ok && recheck.status === 'error') return { state, changed: false, reason: 'engine-error', engineCheck: recheck };
  const decided = { ...p, status: ok ? 'approved' : 'rejected', decidedAt: at, decidedBy: by, engineCheck: recheck };
  let s = ok ? applyProposal(state, decided, { name: p.actorName || by, key: p.actor, at }) : state;
  s = { ...s, proposals: (s.proposals || state.proposals).map((x) => (x.id === id ? decided : x)) };
  return { state: s, changed: true };
}

// 승인 탭에서 한 줄로 보이는 대기열: 제안 + 확인할 영수증 초안 + 남기기 (같은 모양으로)
export function pendingAll(state) {
  const out = (state.proposals || []).filter((p) => p.status === 'pending').map((p) => ({ kind: 'proposal', id: p.id, source: p.source, intentType: p.intentType, at: p.at, engineCheck: p.engineCheck }));
  for (const d of state.intake.queue || []) out.push({ kind: 'draft', id: d.id, source: d.source === 'einvoice' ? 'einvoice' : 'photo', intentType: 'purchase', at: d.createdAt, engineCheck: { status: 'warn', flags: ['needs-review'] } });
  return out;
}
