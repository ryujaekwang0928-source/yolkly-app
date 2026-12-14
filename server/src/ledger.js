// 사건 장부 (운영 원장, system of record)
// - 가게 상태가 바뀔 때마다 "누가(가게 안 member key·역할) · 언제 · 무엇을 · 무엇에서 무엇으로"를 지워지지 않는 줄로 남긴다.
// - 사장의 전체 저장도, 직원의 동작도, 되살리기도 모두 같은 장부로 들어간다. 화면은 몰라도 된다.
// - 상태 쓰기와 같은 D1 묶음(batch)에서, '그 버전으로 실제로 저장됐을 때만' 들어간다 (충돌로 저장이 안 되면 장부도 없음).
// - 보관 등급별로 따로 사슬(hash chain)을 잇는다. 등급마다 가장 오래된 것부터만 지워서 사슬이 끊기지 않는다.
//   해시는 저장 순간이 아니라 cron이 한 줄로(경쟁 없이) 봉인한다. 봉인 뒤 고치면 검사에서 드러난다.
// - 사람의 계정 id는 남기지 않는다. 가게 안 별칭(member key)만. 계정을 지워도 장부는 그대로 맞다.
import { sha256, nowIso } from './util.js';
import { emptyState, normalize } from '../../app/src/store/schema.js';

// 무엇을 어느 등급으로 (보관 기간은 housekeep.js KEEP과 /datenschutz)
export const CLASS = {
  cash: 'tax', ingredients: 'tax', menus: 'tax', fixedCosts: 'tax', taxSteps: 'tax',
  shifts: 'work', swaps: 'work', leaves: 'work', shiftPlan: 'work', availability: 'work', team: 'work', coverRequests: 'work',
  hygiene: 'hygiene', waste: 'hygiene',
};
export const classOf = (entity) => CLASS[entity.split('.')[0]] || 'other';

// 장부에 넣지 않는 것: 화면 상태, AI 작업 기록, 우리 쪽 통계, 자동 생성 글
const SKIP = new Set(['log', 'aiLog', 'agentRuns', 'chat', 'advisor', 'updatedAt', 'sample', 'intake', 'inbox']);
const SKIP_FIELD = { settings: new Set(['activeMember']) };
// normalize가 오래된 것부터 잘라 내는 목록 (잘린 것은 '삭제'가 아니라 '보관함으로')
const CAP = { shifts: 1000, hygiene: 3000, cash: 800, waste: 500, notes: 200, ideas: 300, guestReviews: 300, swaps: 300, coverRequests: 100, leaves: 300, photoPosts: 60, posts: 200, events: 500 };
const MAX = 4000; // 한 값의 최대 길이 (넘으면 크기만)

const json = (v) => (v === undefined ? null : JSON.stringify(v));
const clip = (v) => { const j = json(v); return j && j.length > MAX ? JSON.stringify({ truncated: true, size: j.length }) : j; };
const same = (a, b) => json(a) === json(b);
const keyOf = (x, i) => (x && typeof x === 'object' ? x.id || x.key || x.week || (x.at ? `${x.at}|${x.device || x.day || x.by || ''}` : '') || (x.day ? `day:${x.day}` : '') : '') || `#${i}:${json(x).slice(0, 60)}`;

// 두 상태의 차이 → 사건 목록 [{ entity, key, action, before, after }]
export function diffStates(before, after) {
  const out = [];
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  for (const k of keys) {
    if (SKIP.has(k)) continue;
    const a = (before || {})[k];
    const b = (after || {})[k];
    if (same(a, b)) continue;
    if (Array.isArray(a) || Array.isArray(b)) out.push(...diffList(k, a || [], b || []));
    else if (a && b && typeof a === 'object' && typeof b === 'object') {
      for (const f of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (SKIP_FIELD[k] && SKIP_FIELD[k].has(f)) continue;
        if (same(a[f], b[f])) continue;
        out.push({ entity: k, key: f, action: a[f] === undefined ? 'add' : b[f] === undefined ? 'remove' : 'change', before: a[f], after: b[f] });
      }
    } else out.push({ entity: k, key: '', action: 'change', before: a, after: b });
  }
  return out;
}

function diffList(entity, a, b) {
  const out = [];
  const A = new Map(a.map((x, i) => [keyOf(x, i), x]));
  const B = new Map(b.map((x, i) => [keyOf(x, i), x]));
  const gone = [...A.keys()].filter((k) => !B.has(k));
  // 목록이 꽉 차서 가장 오래된 것이 밀려난 경우: 앞쪽부터 연속으로 빠졌으면 '보관(archive)'
  const cap = CAP[entity];
  const prefix = new Set(a.slice(0, gone.length).map((x, i) => keyOf(x, i)));
  const trimmed = cap && b.length >= cap - gone.length && gone.every((k) => prefix.has(k));
  for (const k of gone) out.push({ entity, key: k, action: trimmed ? 'archive' : 'remove', before: A.get(k), after: null });
  for (const [k, x] of B) {
    if (!A.has(k)) out.push({ entity, key: k, action: 'add', before: null, after: x });
    else if (!same(A.get(k), x)) out.push({ entity, key: k, action: 'change', before: A.get(k), after: x });
  }
  return out;
}

// 상태 쓰기와 같은 묶음에 넣을 INSERT 문들. newVersion으로 실제 저장됐을 때만 들어간다.
export function ledgerStatements(db, shopId, newVersion, meta, changes, max = 400) {
  const at = nowIso();
  return changes.slice(0, max).map((c) => db.prepare(`INSERT INTO ledger (shop_id, chain, at, version, actor, role, source, op, entity, ekey, action, before, after)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE (SELECT version FROM shop_state WHERE shop_id = ?) = ?`)
    .bind(shopId, classOf(c.entity), at, newVersion, meta.actor || '', meta.role || '', meta.source || 'save', meta.op || '', c.entity, String(c.key).slice(0, 120), c.action, clip(c.before), clip(c.after), shopId, newVersion));
}

const canon = (r) => JSON.stringify([r.shop_id, r.chain, r.seq, r.at, r.version, r.actor, r.role, r.source, r.op, r.entity, r.ekey, r.action, r.before, r.after]);

// 봉인: 아직 해시가 없는 줄을 순서대로 잇는다 (cron 한 곳에서만)
export async function sealLedger(db, limit = 500) {
  const { results } = await db.prepare('SELECT * FROM ledger WHERE hash IS NULL ORDER BY seq LIMIT ?').bind(limit).all();
  const last = new Map();
  let n = 0;
  for (const r of results || []) {
    const k = `${r.shop_id}|${r.chain}`;
    if (!last.has(k)) {
      const p = await db.prepare('SELECT hash FROM ledger WHERE shop_id = ? AND chain = ? AND hash IS NOT NULL AND seq < ? ORDER BY seq DESC LIMIT 1').bind(r.shop_id, r.chain, r.seq).first();
      last.set(k, p ? p.hash : 'genesis');
    }
    const prev = last.get(k);
    const hash = await sha256(prev + canon(r));
    await db.prepare('UPDATE ledger SET prev_hash = ?, hash = ? WHERE seq = ? AND hash IS NULL').bind(prev, hash, r.seq).run();
    last.set(k, hash);
    n += 1;
  }
  return n;
}

// 검사: 등급별로 사슬이 이어지고, 각 줄의 해시가 내용과 맞는지
export async function verifyLedger(db, shopId) {
  const { results } = await db.prepare('SELECT * FROM ledger WHERE shop_id = ? AND hash IS NOT NULL ORDER BY chain, seq').bind(shopId).all();
  const last = new Map();
  for (const r of results || []) {
    if (last.has(r.chain) && r.prev_hash !== last.get(r.chain)) return { ok: false, count: results.length, brokeAt: r.seq, reason: 'chain' };
    if (await sha256(r.prev_hash + canon(r)) !== r.hash) return { ok: false, count: results.length, brokeAt: r.seq, reason: 'content' };
    last.set(r.chain, r.hash);
  }
  const pending = await db.prepare('SELECT COUNT(*) AS n FROM ledger WHERE shop_id = ? AND hash IS NULL').bind(shopId).first();
  return { ok: true, count: (results || []).length, pending: pending ? pending.n : 0 };
}

export async function readLedger(db, shopId, { entity = '', since = '', before = 0, limit = 100 } = {}) {
  const lim = Math.min(Math.max(Number(limit) || 100, 1), 500);
  const where = ['shop_id = ?']; const args = [shopId];
  if (entity) { where.push('entity = ?'); args.push(entity); }
  if (since) { where.push('at >= ?'); args.push(since); }
  if (before) { where.push('seq < ?'); args.push(Number(before)); }
  const { results } = await db.prepare(`SELECT seq, chain, at, version, actor, role, source, op, entity, ekey, action, before, after, hash FROM ledger WHERE ${where.join(' AND ')} ORDER BY seq DESC LIMIT ?`).bind(...args, lim).all();
  return (results || []).map((r) => ({ ...r, before: r.before ? JSON.parse(r.before) : null, after: r.after ? JSON.parse(r.after) : null, sealed: Boolean(r.hash) }));
}

// 지금 상태에서 밀려났어도 장부에 남은 항목까지 합친 목록 (근무·위생·현금처럼 오래 보관해야 하는 것)
export async function historyOf(db, shopId, entity, current, { from = '', to = '' } = {}) {
  const items = new Map((current || []).map((x, i) => [keyOf(x, i), x]));
  const { results } = await db.prepare("SELECT ekey, action, before, after FROM ledger WHERE shop_id = ? AND entity = ? AND at >= ? ORDER BY seq").bind(shopId, entity, from ? new Date(Date.parse(from) - 40 * 86400e3).toISOString() : '').all();
  for (const r of results || []) {
    if (items.has(r.ekey) && r.action !== 'remove') continue; // 지금 것이 더 새것
    if (r.action === 'remove') { items.delete(r.ekey); continue; }
    if ((r.action === 'add' || r.action === 'change') && r.after) items.set(r.ekey, JSON.parse(r.after));
    else if (r.action === 'archive' && r.before && !items.has(r.ekey)) items.set(r.ekey, JSON.parse(r.before)); // 목록에서 밀려났지만 기록은 살아 있음
  }
  const inRange = (x) => { const d = String(x.day || x.at || x.start || '').slice(0, 10); return (!from || d >= from) && (!to || d <= to); };
  return [...items.values()].filter(inRange);
}

// 장부가 생기기 전부터 있던 가게: 그때 상태를 '출발점(baseline)'으로 한 번 남긴다 (cron, 한 번에 몇 곳씩)
export async function baselineLedger(db, limitShops = 3) {
  const { results } = await db.prepare('SELECT s.shop_id, s.version, s.state FROM shop_state s WHERE NOT EXISTS (SELECT 1 FROM ledger l WHERE l.shop_id = s.shop_id) LIMIT ?').bind(limitShops).all();
  for (const r of results || []) {
    const changes = diffStates(emptyState(), normalize(JSON.parse(r.state)));
    const stmts = ledgerStatements(db, r.shop_id, r.version, { actor: '', role: 'system', source: 'baseline' }, changes, 1500);
    for (let i = 0; i < stmts.length; i += 100) await db.batch(stmts.slice(i, i + 100));
  }
  return (results || []).length;
}
