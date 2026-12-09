// 서버 권한 검사 (P7·P8)
//
// P8: 직원에게 보내는 가게 상태는 "허용 목록"으로 만든다. 목록에 없는 것은 아예 보내지 않는다.
//     매입가·판매가·마진·고정비·현금·세금·관청 서류·AI 참모·다른 사람의 휴가 메모와 결근 사유는 직원 휴대폰에 도착하지 않는다.
// P7: 직원은 상태 전체를 덮어쓸 수 없다. 정해진 동작(op)만 보낼 수 있고, 서버가 '누가'를 직접 채운다.
//
// 새 필드가 생겨도 이 파일에 적지 않으면 직원에게 가지 않는다 (기본은 막힘).

import { normalize } from '../../app/src/store/schema.js';
import { newId, nowIso, cleanName } from './util.js';

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && o[k] !== undefined).map((k) => [k, o[k]]));

// member: { role, member_key, delegated: ['marketing', ...], name }
export function staffProjection(state, member) {
  const s = normalize(state);
  const me = member.member_key;
  const myName = (s.team.find((m) => m.id === me) || {}).name || member.name || '';
  const marketing = (member.delegated || []).includes('marketing');
  const out = {
    v: s.v,
    sample: s.sample,
    profile: pick(s.profile, ['kind', 'category', 'shopName', 'country', 'state', 'city']),
    settings: {
      ...pick(s.settings, ['openHour', 'closeHour', 'peak', 'mkOn', 'devices', 'placeSeen', 'holSeen']),
      activeMember: me,
      ...(marketing ? pick(s.settings, ['insta', 'instaPro', 'mkPost']) : {}),
    },
    team: [...s.team.map((m) => pick(m, ['id', 'name', 'role', 'marketing'])), ...(s.team.some((m) => m.id === me) ? [] : [{ id: me, name: myName || '나', role: 'staff', marketing }])],
    shiftPlan: s.shiftPlan,
    availability: s.availability[me] ? { [me]: s.availability[me] } : {},
    // 다른 사람의 근무 바꾸기는 보이되, 사유와 메모는 본인 것만
    swaps: s.swaps.map((w) => (w.from === me || w.by === myName ? w : { ...w, reason: '', note: '' })),
    leaves: s.leaves.filter((l) => l.memberId === me),
    shifts: s.shifts.filter((x) => x.memberId === me),
    hygiene: s.hygiene,
    rhythm: s.rhythm,
    notes: s.notes,
    ideas: s.ideas.map((x) => (x.anon && x.by !== myName ? { ...x, by: '' } : x)),
    inbox: s.inbox.filter((e) => e.by === myName).map((e) => ({ ...e, priceCents: null })),
    events: s.events.filter((e) => e.kind !== 'purchase').map((e) => ({ ...e, priceCents: null })),
    stock: s.stock,
    ingredients: s.ingredients.map((i) => ({ id: i.id, name: i.name, baseUnit: i.baseUnit, shopUnits: {}, purchases: [] })),
    menus: s.menus.map((m) => ({ id: m.id, name: m.name, hidden: m.hidden, priceCents: null, taxRate: 0.07, mix: null, lines: [], history: [] })),
    photoPosts: marketing ? s.photoPosts : s.photoPosts.filter((p) => p.by === myName),
    guestReviews: marketing ? s.guestReviews : [],
    posts: marketing ? s.posts : [],
  };
  return out;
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
  OPS[rop.type](s, { ...rop.args, id: rop.args.id }, rop.who);
  return normalize(s);
}

// 사장만 하는 일 (직원이 부르면 403)
export const OWNER_ONLY = new Set(['state.put', 'invite', 'member.update', 'member.remove', 'export', 'shop.delete', 'backups', 'insta.link', 'ledger', 'reports.owner', 'evidence']);
export const can = (member, action) => Boolean(member) && (member.role === 'owner' || !OWNER_ONLY.has(action));
