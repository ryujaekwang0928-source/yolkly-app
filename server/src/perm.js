// 서버 권한 검사 (P7·P8)
//
// P8: 직원에게 보내는 가게 상태는 "허용 목록"으로 만든다. 목록에 없는 것은 아예 보내지 않는다.
//     매입가·판매가·마진·고정비·현금·세금·관청 서류·AI 참모·다른 사람의 휴가 메모와 결근 사유는 직원 휴대폰에 도착하지 않는다.
// P7: 직원은 상태 전체를 덮어쓸 수 없다. 정해진 동작(op)만 보낼 수 있고, 서버가 '누가'를 직접 채운다.
//
// 새 필드가 생겨도 이 파일에 적지 않으면 직원에게 가지 않는다 (기본은 막힘).

import { normalize } from '../../app/src/store/schema.js';
import { normalizeModules } from '../../app/src/core/modules.js';
import { createProposal, checkProposal, applyProposal, cleanPayload, DIRECT_INTENTS, INTENTS } from '../../app/src/core/proposals.js';
import { receiptCrossCheck } from '../../app/src/intake/receipt.js';
import { addHandover } from '../../app/src/advisor/baton.js';
import { newId, nowIso, cleanName } from './util.js';

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));

// member: { role, member_key, delegated: ['marketing', ...], name }
// 직원에게 가는 필드: 항목마다 이름을 적은 것만 (새 필드는 여기 적기 전까지 막힘)
export const STAFF_FIELDS = {
  profile: ['kind', 'category', 'shopName', 'country', 'state', 'city'],
  settings: ['openHour', 'closeHour', 'peak', 'mkOn', 'devices', 'placeSeen', 'holSeen', 'businessPreset'],
  block: ['id', 'label', 'startTime', 'endTime', 'mode', 'target'],
  blockItem: ['id', 'text', 'required', 'enabled', 'linkedAction'],
  settingsMarketing: ['insta', 'instaPro', 'mkPost'],
  device: ['id', 'name', 'kind'],
  team: ['id', 'name', 'role', 'marketing'],
  tpl: ['id', 'label', 'start', 'end'],
  slot: ['id', 'day', 'start', 'end', 'label', 'memberId', 'open'],
  availability: ['no', 'note'],
  // 다른 사람의 근무 바꾸기는 보이되, 사유(결근 사유 포함)와 메모는 본인 것만
  swap: ['id', 'slotId', 'kind', 'from', 'to', 'taker', 'status', 'at', 'by', 'decidedAt'],
  // 긴급 대타: 직원에게는 '나에게 물어본 것'만, 시간과 내 답만. 누가 빠졌는지·왜 빠졌는지·누가 뭐라 답했는지는 없다
  cover: ['id', 'day', 'start', 'end', 'status'],
  swapOwn: ['reason', 'note'],
  leave: ['id', 'memberId', 'from', 'to', 'note', 'status', 'at', 'decidedAt'],
  shift: ['id', 'memberId', 'name', 'role', 'start', 'end'],
  hygiene: ['id', 'at', 'by', 'device', 'kind', 'temp', 'ok', 'action', 'context'],
  ritual: ['done', 'by', 'at', 'steps'],
  note: ['id', 'at', 'by', 'role', 'text', 'done'],
  idea: ['id', 'at', 'by', 'role', 'anon', 'text', 'tag', 'status', 'reply', 'until', 'decidedBy', 'decidedAt'],
  inbox: ['id', 'kind', 'name', 'ingredientId', 'qty', 'unit', 'candidates', 'by', 'role', 'text', 'menuId', 'from', 'rating', 'platform', 'lang', 'themes', 'anon'],
  event: ['id', 'at', 'by', 'role', 'kind', 'text', 'name', 'qty', 'unit', 'status', 'summary'],
  stock: ['qty', 'unit', 'at', 'by'],
  ingredient: ['id', 'name', 'baseUnit'],
  menu: ['id', 'name', 'hidden'],
  photoPost: ['id', 'at', 'day', 'by', 'role', 'note', 'caption', 'lang', 'status', 'postedAt', 'ai', 'photo', 'subject', 'people', 'draft', 'mediaId'],
  review: ['id', 'at', 'by', 'rating', 'platform', 'lang', 'text', 'themes', 'reply', 'status', 'doneAt'],
  post: ['id', 'week', 'at', 'by', 'key', 'kind', 'caption', 'status'],
  // 본인이 보낸 제안의 진행 상태만 (내용은 본인 것이니 그대로, 판정 결과 포함)
  handoverNote: ['id', 'at', 'by', 'role', 'text', 'kind', 'source'],
  captureLog: ['id', 'at', 'actor', 'kind', 'transcript', 'lang', 'group', 'error'],
  // 3D 가게 지도: 공간·설비·테이블·동선만 (사람 위치 필드는 지도에 아예 없다). 직원은 보기·연습용 시뮬레이션만, 저장은 사장
  floorRoom: ['width', 'depth', 'wallHeight'],
  floorPreset: ['id', 'name'],
  floorItem: ['id', 'type', 'label', 'x', 'y', 'w', 'd', 'h', 'rotation', 'seats', 'linkedEntity', 'guide', 'contents'],
  floorFigure: ['id', 'role', 'x', 'y', 'rotation', 'flowId'],
  floorFlow: ['id', 'kind', 'label', 'points'],
  floorNotice: ['day', 'presetName'],
  proposal: ['id', 'clientReqId', 'source', 'actorRole', 'intentType', 'payload', 'engineCheck', 'evidenceId', 'status', 'auto', 'edited', 'group', 'at', 'decidedAt'],
};
const F = STAFF_FIELDS;
const mapObj = (o, fn) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, fn(v)]));

export function staffProjection(state, member) {
  return projectForStaff(normalize(state), member);
}

// 이미 정리된 상태에서 직원 몫만 새로 만든다 (원본 객체를 펼치지 않는다: 필드는 모두 이름으로 고른다)
export function projectForStaff(s, member) {
  const me = member.member_key;
  const myName = (s.team.find((m) => m.id === me) || {}).name || member.name || '';
  const marketing = (member.delegated || []).includes('marketing');
  return {
    v: s.v,
    sample: s.sample,
    profile: pick(s.profile, F.profile),
    settings: {
      ...pick(s.settings, F.settings),
      devices: (s.settings.devices || []).map((d) => pick(d, F.device)),
      // 기능 켜기/끄기: 정해진 6개 켜짐/꺼짐만 새로 만들어 보낸다 (원본 객체를 넘기지 않음)
      enabledModules: normalizeModules(s.settings.enabledModules),
      // 시간표: 전체·직원 대상 블록의 켜진 항목만
      timeBlocks: (s.settings.timeBlocks || []).filter((b) => b.target !== 'owner').map((b) => ({ ...pick(b, F.block), items: b.items.filter((x) => x.enabled).map((x) => pick(x, F.blockItem)) })),
      activeMember: me,
      ...(marketing ? pick(s.settings, F.settingsMarketing) : {}),
    },
    team: [...s.team.map((m) => pick(m, F.team)), ...(s.team.some((m) => m.id === me) ? [] : [{ id: me, name: myName || '나', role: 'staff', marketing }])],
    shiftPlan: {
      tpl: s.shiftPlan.tpl.map((t) => pick(t, F.tpl)),
      need: mapObj(s.shiftPlan.need, (v) => [...v]),
      slots: s.shiftPlan.slots.map((x) => pick(x, F.slot)),
    },
    availability: s.availability[me] ? { [me]: pick(s.availability[me], F.availability) } : {},
    swaps: s.swaps.map((w) => {
      const own = w.from === me || w.by === myName;
      return { ...pick(w, F.swap), reason: own ? w.reason : '', note: own ? w.note : '' };
    }),
    leaves: s.leaves.filter((l) => l.memberId === me).map((l) => pick(l, F.leave)),
    shifts: s.shifts.filter((x) => x.memberId === me).map((x) => pick(x, F.shift)),
    hygiene: s.hygiene.map((x) => pick(x, F.hygiene)),
    // 단계 기록은 '단계 id → done|skip' 값만
    rhythm: mapObj(s.rhythm, (day) => mapObj(day, (r) => ({ ...pick(r, F.ritual), steps: Object.fromEntries(Object.entries(r.steps || {}).filter(([, v]) => v === 'done' || v === 'skip')) }))),
    notes: s.notes.map((n) => pick(n, F.note)),
    ideas: s.ideas.map((x) => ({ ...pick(x, F.idea), by: x.anon && x.by !== myName ? '' : x.by })),
    // 남기기는 본인 것만, 금액은 지운다
    inbox: s.inbox.filter((e) => e.by === myName).map((e) => ({ ...pick(e, F.inbox), unitDef: e.unitDef ? pick(e.unitDef, ['amount', 'unit']) : null, priceCents: null })),
    events: s.events.filter((e) => e.kind !== 'purchase').map((e) => ({ ...pick(e, F.event), priceCents: null })),
    stock: mapObj(s.stock, (v) => pick(v, F.stock)),
    ingredients: s.ingredients.map((i) => ({ ...pick(i, F.ingredient), shopUnits: {}, purchases: [] })),
    menus: s.menus.map((m) => ({ ...pick(m, F.menu), priceCents: null, taxRate: 0.07, mix: null, lines: [], history: [] })),
    photoPosts: (marketing ? s.photoPosts : s.photoPosts.filter((p) => p.by === myName)).map((p) => pick(p, F.photoPost)),
    guestReviews: marketing ? s.guestReviews.map((x) => pick(x, F.review)) : [],
    posts: marketing ? s.posts.map((x) => pick(x, F.post)) : [],
    // 바통 메모는 다음 조를 위해 남긴 것이라 직원 모두에게 (허용 필드만)
    handovers: Object.fromEntries(Object.entries(s.handovers || {}).filter(([d, v]) => isDay(d) && v && Array.isArray(v.notes)).map(([d, v]) => [d, { notes: v.notes.map((n) => pick(n, F.handoverNote)) }])),
    // 내가 찍고 말한 것의 결과만 (무엇으로 들렸는지 확인용)
    captureLog: (s.captureLog || []).filter((x) => x.actor === me).map((x) => ({ ...pick(x, F.captureLog), counts: { proposals: x.counts.proposals, inbox: x.counts.inbox, handover: x.counts.handover } })),
    floorMap: s.floorMap ? {
      room: pick(s.floorMap.room, F.floorRoom),
      activePresetId: s.floorMap.activePresetId,
      presets: s.floorMap.presets.map((p) => ({ ...pick(p, F.floorPreset),
        items: p.items.map((x) => ({ ...pick(x, F.floorItem), ...(x.linkedEntity ? { linkedEntity: pick(x.linkedEntity, ['kind', 'refId']) } : {}), ...(x.guide ? { guide: { summary: x.guide.summary, steps: [...x.guide.steps] } } : {}), ...(x.contents ? { contents: [...x.contents] } : {}) })),
        figures: (p.figures || []).map((f) => pick(f, F.floorFigure)),
        flows: p.flows.map((f) => ({ ...pick(f, F.floorFlow), points: f.points.map((pt) => ({ x: pt.x, y: pt.y })) })) })),
      notice: s.floorMap.notice ? pick(s.floorMap.notice, F.floorNotice) : null,
    } : null,
    coverRequests: (s.coverRequests || []).filter((c) => c.targetMemberKeys.includes(me) && (c.status === 'open' || c.approvedKey === me)).map((c) => ({
      ...pick(c, F.cover), slotId: '', swapId: '', targetMemberKeys: [me], responses: c.responses[me] ? { [me]: c.responses[me] } : {}, respondedAt: c.respondedAt[me] ? { [me]: c.respondedAt[me] } : {},
      approvedKey: c.approvedKey === me ? me : '', createdAt: c.createdAt, closedAt: c.closedAt, by: '', urgent: c.urgent })),
    proposals: s.proposals.filter((x) => x.actor === me).map((x) => ({ ...pick(x, F.proposal), payload: cleanPayload(x.intentType, x.payload), engineCheck: { status: x.engineCheck.status, flags: [...x.engineCheck.flags] } })),
  };
}

// ── 직원·사장이 보낼 수 있는 동작 ──
// 각 동작은 (상태, 입력, 보낸 사람) → 새 상태. 입력은 믿지 않고 다시 다듬는다.
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

export const OPS = {
  'hygiene.add'(s, a, who) {
    if (!Number.isFinite(a.temp)) throw opError('temp');
    s.hygiene.push({ id: a.id, at: who.at, by: who.name, device: str(a.device, 40), kind: a.kind === 'freezer' ? 'freezer' : 'fridge', temp: a.temp, ok: typeof a.ok === 'boolean' ? a.ok : null, action: str(a.action, 200), context: str(a.context, 20) });
  },
  'shift.in'(s, a, who) {
    if (s.shifts.some((x) => x.memberId === who.key && !x.end)) throw opError('already-in');
    s.shifts.push({ id: a.id, memberId: who.key, name: who.name, role: who.role, start: who.at, end: '' });
  },
  'shift.out'(s, a, who) {
    const open = [...s.shifts].reverse().find((x) => x.memberId === who.key && !x.end);
    if (!open) throw opError('not-in');
    open.end = who.at;
  },
  'rhythm.set'(s, a, who) {
    if (!isDay(a.day) || typeof a.rid !== 'string' || a.rid.length > 20) throw opError('rhythm');
    const day = (s.rhythm[a.day] = s.rhythm[a.day] || {});
    const cur = day[a.rid] || { done: false, by: '', at: '', steps: {} };
    const steps = { ...cur.steps };
    for (const [k, v] of Object.entries(a.steps || {})) if (k.length <= 20 && ['done', 'skip'].includes(v)) steps[k] = v;
    day[a.rid] = { done: a.done === true || cur.done, by: who.name, at: who.at, steps };
  },
  'note.add'(s, a, who) {
    const text = str(a.text, 300).trim();
    if (!text) throw opError('empty');
    s.notes.push({ id: a.id, at: who.at, by: who.name, role: who.role, text, done: false });
  },
  'note.done'(s, a) {
    const n = s.notes.find((x) => x.id === a.ref);
    if (!n) throw opError('no-note');
    n.done = true;
  },
  'idea.add'(s, a, who) {
    const text = str(a.text, 300).trim();
    if (!text) throw opError('empty');
    s.ideas.push({ id: a.id, at: who.at, by: who.name, role: who.role, anon: a.anon === true, text, tag: ['menu', 'process', 'customer', 'cost', 'other'].includes(a.tag) ? a.tag : 'other', status: 'new', reply: '', until: '', decidedBy: '', decidedAt: '' });
  },
  'inbox.add'(s, a, who) {
    // 직원이 남긴 말·사진 초안. 가격은 받지 않는다 (사장이 확인할 때 넣는다)
    const kinds = who.role === 'owner' ? ['waste', 'stock', 'use', 'purchase', 'note', 'menu', 'idea', 'review'] : ['waste', 'stock', 'use', 'note', 'idea', 'review'];
    if (!kinds.includes(a.kind)) throw opError('kind');
    s.inbox.push({ id: a.id, kind: a.kind, name: str(a.name, 60), ingredientId: str(a.ingredientId, 40), qty: Number.isFinite(a.qty) ? a.qty : null, unit: str(a.unit, 12), by: who.name, role: who.role, text: str(a.text, 1200), anon: a.anon === true, priceCents: who.role === 'owner' && Number.isFinite(a.priceCents) ? a.priceCents : null });
  },
  'leave.ask'(s, a, who) {
    if (!isDay(a.from) || !isDay(a.to) || a.from > a.to) throw opError('dates');
    s.leaves.push({ id: a.id, memberId: who.key, from: a.from, to: a.to, note: str(a.note, 120), status: 'asked', at: who.at, decidedAt: '' });
  },
  'leave.cancel'(s, a, who) {
    const l = s.leaves.find((x) => x.id === a.ref && x.memberId === who.key);
    if (!l || !['asked', 'approved'].includes(l.status)) throw opError('no-leave');
    l.status = 'cancelled';
  },
  'availability.set'(s, a, who) {
    const no = (Array.isArray(a.no) ? a.no : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    s.availability[who.key] = { no, note: str(a.note, 120) };
  },
  'swap.ask'(s, a, who) {
    const slot = s.shiftPlan.slots.find((x) => x.id === a.slotId);
    if (!slot || slot.memberId !== who.key) throw opError('not-my-slot');
    s.swaps.push({ id: a.id, slotId: slot.id, kind: ['swap', 'give', 'sick'].includes(a.kind) ? a.kind : 'give', from: who.key, to: typeof a.to === 'string' ? a.to.slice(0, 40) : null, taker: null, status: 'asked', reason: ['', 'sick', 'personal'].includes(a.reason) ? a.reason : '', at: who.at, by: who.name, note: str(a.note, 200), decidedAt: '' });
  },
  'photo.add'(s, a, who) {
    // 직원이 찍어 보낸 사진 → 사장(마케팅 담당) 화면의 '올릴 사진'. 사진 원본은 /photos/<id>로 따로 올린다
    if (typeof a.pid !== 'string' || !/^[a-z]{2}_[A-Za-z0-9_-]{6,40}$/.test(a.pid) || s.photoPosts.some((p) => p.id === a.pid)) throw opError('photo');
    if (!isDay(a.day)) throw opError('dates');
    const cap = str(a.caption, 1000);
    s.photoPosts.push({ id: a.pid, at: who.at, day: a.day, by: who.name, role: who.role, note: str(a.note, 120), caption: cap, draft: cap, lang: a.lang === 'ko' ? 'ko' : 'de', status: 'new', postedAt: '', ai: false, photo: true });
  },
  // 재고 보고: 엔진 검사에 오류가 없을 때만 바로 반영 (직원 권한으로 허용된 즉시 반영 항목)
  'stock.set'(s, a, who) {
    const payload = cleanPayload('stock', a);
    if (checkProposal(s, 'stock', payload).status === 'error') throw opError('stock');
    Object.assign(s, applyProposal(s, { intentType: 'stock', payload, actorRole: who.role, source: 'photo' }, { name: who.name, key: who.key, at: who.at }));
  },
  // 통합 제안: 사진·음성·전자 인보이스·에이전트. 경로(바로 반영 | 사장 승인 대기)는 서버가 정한다.
  // 바로 반영은 그 의도에 짝인 직원 동작(DIRECT_INTENTS → 이 OPS)이 있을 때만. 돈·바깥 발신·근무 변경은 언제나 대기.
  'proposal.add'(s, a, who) {
    if (!INTENTS.includes(a.intentType)) throw opError('intent');
    if (typeof a.clientReqId === 'string' && a.clientReqId && s.proposals.some((x) => x.clientReqId === a.clientReqId && x.actor === who.key)) return; // 같은 요청이 또 오면 그대로
    const r = createProposal(s, { id: a.id, clientReqId: a.clientReqId, source: a.source, intentType: a.intentType, payload: a.payload, evidenceId: a.evidenceId },
      { key: who.key, name: who.name, role: who.role, at: who.at }, { allowed: (op) => Boolean(OPS[op]) && Object.values(DIRECT_INTENTS).includes(op) });
    Object.assign(s, r.state);
  },
  // 한 입력(말 한 번·사진 한 장)에서 나온 여러 제안을 한 번에. 영수증이면 엔진이 줄 합계·세율별 금액을 적힌 값과 맞춰 본다.
  // 표시(receipt-*·vat-*)는 여기서 엔진이 만든다 (입력으로 받은 표시는 쓰지 않는다).
  'proposals.batch'(s, a, who) {
    const items = (Array.isArray(a.items) ? a.items : []).slice(0, 12).filter((x) => x && INTENTS.includes(x.intentType));
    if (!items.length) throw opError('empty');
    const base = typeof a.clientReqId === 'string' ? a.clientReqId.slice(0, 50) : '';
    if (base && s.proposals.some((x) => x.actor === who.key && x.clientReqId.startsWith(`${base}-`))) return; // 같은 입력이 또 오면 그대로
    const buys = items.filter((x) => x.intentType === 'purchase').map((x) => cleanPayload('purchase', x.payload));
    const printed = a.receipt && typeof a.receipt === 'object' ? { totalCents: Number.isInteger(a.receipt.totalCents) ? a.receipt.totalCents : null, vat: (Array.isArray(a.receipt.vat) ? a.receipt.vat : []).filter((v) => v && [0, 0.07, 0.19].includes(v.rate) && Number.isInteger(v.grossCents)) } : null;
    const receiptFlags = buys.length && printed ? receiptCrossCheck(buys, printed).flags : [];
    const allowed = (op) => Boolean(OPS[op]) && Object.values(DIRECT_INTENTS).includes(op);
    let cur = s;
    items.forEach((x, i) => {
      const r = createProposal(cur, { id: `${a.id}_${i}`.slice(0, 40), clientReqId: base ? `${base}-${i}` : '', source: a.source === 'email' && who.role !== 'owner' ? 'photo' : a.source, intentType: x.intentType, payload: x.payload, evidenceId: a.evidenceId, sender: a.source === 'email' ? a.sender : '', group: a.id },
        { key: who.key, name: who.name, role: who.role, at: who.at }, { allowed, extraFlags: x.intentType === 'purchase' ? receiptFlags : [] });
      cur = r.state;
    });
    Object.assign(s, cur);
  },
  // 바통 터치 메모 (마감 조 → 다음 오픈 조). 누가 남겼는지는 서버가 세션으로 채운다
  'handover.add'(s, a, who) {
    if (!isDay(a.day)) throw opError('dates');
    const items = (Array.isArray(a.items) ? a.items : []).slice(0, 8);
    if (!items.some((x) => x && typeof x.text === 'string' && x.text.trim())) throw opError('empty');
    Object.assign(s, addHandover(s, a.day, items, { name: who.name, role: who.role, at: who.at, idBase: a.id }, ['voice', 'text', 'ritual'].includes(a.source) ? a.source : 'text'));
  },
  // 찍기·말하기 결과 기록 (서버가 처리 끝에 남긴다): 받아쓴 글을 본인이 확인할 수 있게
  'capture.log'(s, a, who) {
    const c = a.counts && typeof a.counts === 'object' ? a.counts : {};
    s.captureLog = [...(s.captureLog || []), { id: a.id, at: who.at, actor: who.key, by: who.name, kind: ['voice', 'photo', 'text'].includes(a.kind) ? a.kind : 'voice',
      transcript: str(a.transcript, 500), lang: ['ko', 'de'].includes(a.lang) ? a.lang : '', group: str(a.group, 40), error: str(a.error, 40),
      counts: { proposals: Number.isInteger(c.proposals) ? c.proposals : 0, inbox: Number.isInteger(c.inbox) ? c.inbox : 0, handover: Number.isInteger(c.handover) ? c.handover : 0 } }].slice(-30);
  },
  // 긴급 대타 1탭 응답: 물어본 사람만, 열린 요청에만. 내 답 칸 하나만 바뀐다
  'cover.respond'(s, a, who) {
    const c = (s.coverRequests || []).find((x) => x.id === a.ref);
    if (!c || c.status !== 'open' || !c.targetMemberKeys.includes(who.key)) throw opError('cover');
    if (!['available', 'declined'].includes(a.answer)) throw opError('cover');
    c.responses = { ...c.responses, [who.key]: a.answer };
    c.respondedAt = { ...c.respondedAt, [who.key]: who.at };
  },
  // 증빙 이메일 자동 수신 → 구입 증빙 확인 대기열 (서버 메일 처리기가 사장 권한으로만 부른다)
  'intake.mail'(s, a, who) {
    if (who.role !== 'owner') throw opError('owner-only');
    if (!a.draft || typeof a.draft !== 'object') throw opError('empty');
    if ((s.intake.queue || []).length >= 20) throw opError('queue-full'); // 확인 안 한 초안을 밀어내지 않는다
    s.intake = { ...s.intake, queue: [...(s.intake.queue || []), a.draft] };
  },
  'swap.take'(s, a, who) {
    const w = s.swaps.find((x) => x.id === a.ref);
    if (!w || w.status !== 'asked' || w.from === who.key || (w.to && w.to !== who.key)) throw opError('cannot-take');
    w.taker = who.key;
    w.status = 'accepted';
  },
};

export class OpError extends Error {}
function opError(code) { return new OpError(code); }

// 동작 하나 적용. id·시각·누가는 서버가 정한다 (이미 정해진 op를 다시 적용할 때는 그대로 쓴다)
export function resolveOp(op, member, name) {
  if (!op || typeof op.type !== 'string' || !OPS[op.type]) throw opError('unknown-op');
  return {
    type: op.type,
    args: { ...(op.args && typeof op.args === 'object' ? op.args : {}), id: op.id || newId('op') },
    who: { key: member.member_key, name: cleanName(name, 40), role: member.role, at: op.at || nowIso() },
  };
}

export function applyOp(state, rop) {
  const s = normalize(JSON.parse(JSON.stringify(state)));
  const coverShape = (x) => (x.coverRequests || []).map((c) => ({ ...c, responses: Object.fromEntries(Object.entries(c.responses).filter(([k]) => k !== rop.who.key)), respondedAt: Object.fromEntries(Object.entries(c.respondedAt).filter(([k]) => k !== rop.who.key)) }));
  const guarded = (x) => JSON.stringify([x.settings.businessPreset, x.settings.timeBlocks, x.floorMap, x.settings.labor, coverShape(x)]);
  const before = guarded(s);
  OPS[rop.type](s, { ...rop.args, id: rop.args.id }, rop.who);
  const out = normalize(s);
  // 시간표·3D 지도는 사장만: 어떤 동작도 직원 손으로 시간표·지도·배치 프리셋·동선을 바꾸지 못한다 (기본은 막힘)
  if (rop.who.role !== 'owner' && guarded(out) !== before) throw opError('owner-only');
  return out;
}

// 사장만 하는 일 (직원이 부르면 403)
// settings.timeBlocks: 시간대별 운영 시간표(프리셋 바꾸기·블록 고치기·켜고 끄기·더하기·지우기)는 사장만 — 사장 저장(state.put)으로만 바뀌고, 직원 동작은 applyOp에서 막는다
// floorMap: 3D 지도·배치 프리셋·동선 저장은 사장만 (사장 저장 state.put으로만, 직원 동작은 applyOp에서 막는다)
// coverRequests 만들기·승인·닫기, settings.labor(근로시간·미니잡 기준) 는 사장만
// mail: 증빙 이메일 수신 주소 보기·재발급·이력
export const OWNER_ONLY = new Set(['billing', 'mail', 'settings.timeBlocks', 'floorMap', 'coverRequests', 'settings.labor', 'state.put', 'invite', 'member.update', 'member.remove', 'export', 'shop.delete', 'backups', 'insta.link', 'ledger', 'reports.owner', 'evidence']);
export const can = (member, action) => Boolean(member) && (member.role === 'owner' || !OWNER_ONLY.has(action));
