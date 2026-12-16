// 바통 터치: 마감 피드백 → (밤) → 오픈 브리핑. 하루가 끊기지 않게.
// 원칙
// - 숫자는 모두 엔진에서: 현금(effectiveCash)·원가율(menuEconomics)·온도 이탈(hygiene.ok)·대기 승인 수(이 파일의 pendingCount).
// - AI 키가 없어도 이 파일만으로 100% 돈다. AI는 사장 오픈 브리핑 문장을 다듬는 선택 기능일 뿐, 숫자를 만들지 않는다.
// - 기록을 평가에 쓰지 않는다: 직원용 결과에는 점수·지적·다른 사람 비교가 없다. "내 기록이 내일 오픈 조에게 전달됐다"는 확인만.
// - 직원용 결과는 직원 화면 상태(perm.js 허용 목록)만으로도 만들 수 있게, 돈·결근 사유를 읽지 않는다.
// 저장되는 것은 사람이 남긴 바통 메모(state.handovers)뿐. 피드백·브리핑은 볼 때마다 그때 기록으로 다시 만든다 (오래된 숫자가 남지 않게).
import { splitSegments } from '../inbox/parse.js';
import { shopDay } from '../core/clock.js';
import { effectiveCash } from '../core/storno.js';
import { menuEconomics, indexById, vatModeOf } from '../core/cost.js';
import { pendingAll } from '../core/proposals.js';
import { deadlines } from './basket.js';
import { orderSuggestions } from './order.js';
import { visibleBlock, toMin } from '../rhythm/blocks.js';

export const NOTE_KINDS = ['out', 'equip', 'note'];
const OUT = /품절|떨어|다 썼|없어요|없음|ausverkauft|alle\b|leer\b|aus\b|nachbestellen|out of/i;
const EQUIP = /고장|샘|새요|새는|안 ?돼|이상해|소리|냉장고|기계|머신|ofen|maschine|kaputt|undicht|tropft|defekt|leck|geht nicht|spült nicht/i;
export function classifyNote(text) {
  const t = String(text || '');
  if (EQUIP.test(t)) return 'equip';
  if (OUT.test(t)) return 'out';
  return 'note';
}
// 말 한 번 → 바통 메모 여러 줄 (짧은 조각은 버린다)
export function splitNotes(text) {
  return splitSegments(text).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 8).map((x) => ({ text: x.slice(0, 200), kind: classifyNote(x) }));
}

export const notesOf = (s, day) => (((s.handovers || {})[day] || {}).notes) || [];
const prevDay = (day, n = 1) => new Date(Date.parse(`${day}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
// 오늘 아침에 읽을 바통: 어제(없으면 사흘 안의 가장 최근) 마감 메모
export function lastBaton(s, day) {
  for (let i = 1; i <= 3; i += 1) { const d = prevDay(day, i); const n = notesOf(s, d); if (n.length) return { day: d, notes: n }; }
  return { day: prevDay(day), notes: [] };
}

// 바통 메모 더하기 (서버 직원 동작 handover.add와 같은 규칙)
export function addHandover(s, day, items, who, source = 'text') {
  const list = (Array.isArray(items) ? items : []).map((x) => ({ text: String((x && x.text) || '').trim().slice(0, 200), kind: NOTE_KINDS.includes(x && x.kind) ? x.kind : classifyNote(x && x.text) })).filter((x) => x.text);
  if (!list.length) return s;
  const h = { ...(s.handovers || {}) };
  const cur = h[day] || { notes: [] };
  const notes = [...cur.notes, ...list.map((x, i) => ({ id: `${who.idBase || 'ho'}_${cur.notes.length + i}`.slice(0, 40), at: who.at, by: who.name, role: who.role === 'owner' ? 'owner' : 'staff', text: x.text, kind: x.kind, source }))].slice(-30);
  h[day] = { ...cur, notes };
  return { ...s, handovers: h };
}

// 사장이 결정할 것의 수 (승인 탭과 같은 출처: 제안·영수증 초안·남기기·휴가·근무 바꾸기·아이디어)
export function pendingCount(s) {
  return pendingAll(s).length + (s.inbox || []).length
    + (s.leaves || []).filter((l) => l.status === 'asked').length
    + (s.swaps || []).filter((w) => w.status === 'accepted').length
    + (s.ideas || []).filter((i) => i.status === 'new').length;
}

const sameDay = (iso, day) => shopDay(iso) === day; // 가게(베를린) 날짜

// ── 마감 피드백 ──
export function closingFeedback(s, day, viewer) {
  if (viewer.role === 'owner') {
    const cash = effectiveCash(s.cash).filter((c) => c.day === day).at(-1) || null;
    const vm = vatModeOf(s.profile);
    const byId = indexById(s.ingredients);
    const limit = Number.isFinite(s.settings.costAlertRatio) ? s.settings.costAlertRatio : 0.35;
    const costWarnings = (s.menus || []).filter((m) => !m.hidden).map((m) => ({ name: m.name, ratio: menuEconomics(m, byId, vm).costRatio })).filter((x) => x.ratio !== null && x.ratio > limit).sort((a, b) => b.ratio - a.ratio);
    const tempOut = (s.hygiene || []).filter((h) => sameDay(h.at, day) && h.ok === false).length;
    const pending = pendingCount(s);
    return { audience: 'owner', day, cash: cash ? { countedCents: cash.countedCents, zCents: cash.zCents, by: cash.by } : null, costWarnings, costLimit: limit, tempOut, pending, notes: notesOf(s, day) };
  }
  // 직원: 오늘 내가 남긴 것이 내일 오픈 조에게 가는 목록에 들어갔다는 확인 (돈·다른 사람 사유는 읽지 않는다)
  const me = viewer.name;
  const notes = notesOf(s, day).filter((n) => n.by === me);
  const stock = Object.entries(s.stock || {}).filter(([, v]) => v.by === me && sameDay(v.at, day)).map(([id, v]) => ({ name: ((s.ingredients || []).find((i) => i.id === id) || {}).name || '재료', qty: v.qty, unit: v.unit }));
  return { audience: 'staff', day, notes, stock, delivered: notes.length + stock.length };
}

// ── 오픈 브리핑 ──
export function openingBlock(s, role) {
  const blocks = (s.settings.timeBlocks || []).map((b) => visibleBlock(b, role, s.settings.enabledModules)).filter(Boolean).sort((a, b) => toMin(a.startTime) - toMin(b.startTime));
  return blocks.find((b) => b.mode !== 'peak') || null;
}
export function openingBriefing(s, day, viewer) {
  const baton = lastBaton(s, day);
  const role = viewer.role === 'owner' ? 'owner' : 'staff';
  const ob = openingBlock(s, role);
  const checklist = ob ? ob.items.filter((x) => x.required).map((x) => ({ text: x.text, linkedAction: x.linkedAction || '' })) : [];
  // 사장이 배치·동선을 바꾸며 '내일 오픈 브리핑에 알리기'를 골랐으면 한 줄 (3D 지도)
  const n = s.floorMap && s.floorMap.notice;
  const layout = n && n.day === day ? { presetName: n.presetName, text: `가게 배치/동선이 변경되었습니다(${n.presetName}). 3D 지도를 확인하세요.` } : null;
  if (role !== 'owner') return { audience: 'staff', day, baton, block: ob ? { label: ob.label, startTime: ob.startTime } : null, checklist, layout };
  const due = deadlines(s, day, 0).map((x) => ({ title: x.title, late: x.late, kind: x.kind }));
  const orders = orderSuggestions(s, day).map((o) => o.name).filter(Boolean);
  const slotsToday = (s.shiftPlan.slots || []).filter((x) => x.day === day);
  const ids = new Set(slotsToday.map((x) => x.id));
  const nameOf = (id) => ((s.team || []).find((m) => m.id === id) || {}).name || '?';
  const shift = [
    ...(s.swaps || []).filter((w) => ids.has(w.slotId) && ['asked', 'accepted', 'approved'].includes(w.status) && shopDay(w.decidedAt || w.at || '') >= prevDay(day, 2))
      .map((w) => ({ kind: w.kind, status: w.status, from: nameOf(w.from), to: w.taker ? nameOf(w.taker) : w.to ? nameOf(w.to) : '' })),
    ...(s.leaves || []).filter((l) => l.status === 'approved' && l.from <= day && l.to >= day).map((l) => ({ kind: 'leave', status: 'approved', from: nameOf(l.memberId), to: '' })),
  ];
  const openSlots = slotsToday.filter((x) => x.open).length;
  return { audience: 'owner', day, baton, block: ob ? { label: ob.label, startTime: ob.startTime } : null, checklist, due, orders, shift, openSlots, layout };
}

// AI로 다듬을 때 넘기는 사실 (엔진 숫자만, 직원 메모는 데이터 칸에)
export function briefingFacts(b) {
  if (b.audience !== 'owner') return '';
  return [
    `오늘 기한: ${b.due.length ? b.due.map((x) => `${x.title}${x.late ? '(지남)' : ''}`).join(', ') : '없음'}`,
    `발주 제안: ${b.orders.length ? b.orders.slice(0, 6).join(', ') : '없음'}`,
    `근무 변동: ${b.shift.length ? b.shift.map((x) => `${x.from}${x.kind === 'leave' ? ' 휴가' : x.kind === 'sick' ? ' 결근' : ` → ${x.to || '?'}`}`).join(', ') : '없음'}${b.openSlots ? ` · 빈 근무 ${b.openSlots}개` : ''}`,
    `어제 마감 메모 ${b.baton.notes.length}개`,
    ...(b.layout ? [`배치 변경: ${b.layout.presetName}`] : []),
  ].join('\n');
}
