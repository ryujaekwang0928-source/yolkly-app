// 가게 상태 저장소 (D1). 가게마다 상태 문서 하나 + 동작 기록 + 요일별 백업.
import { normalize, emptyState } from '../../app/src/store/schema.js';
import { hasContent } from '../../app/src/store/repo.js';
import { applyOp } from './perm.js';
import { nowIso } from './util.js';
import { diffStates, ledgerStatements } from './ledger.js';

export class Conflict extends Error {
  constructor(version) { super('conflict'); this.version = version; }
}

export async function loadState(db, shopId) {
  const row = await db.prepare('SELECT version, state, full_version FROM shop_state WHERE shop_id = ?').bind(shopId).first();
  if (!row) return { version: 0, fullVersion: 0, state: emptyState() };
  return { version: row.version, fullVersion: row.full_version, state: normalize(JSON.parse(row.state)) };
}

// 상태 쓰기 + 사건 장부를 한 묶음으로. 장부 줄은 '이 버전으로 실제 저장됐을 때만' 들어간다.
async function write(db, shopId, version, state, userId, fullVersion, prevVersion, before, meta) {
  const at = nowIso();
  const json = JSON.stringify(state);
  const head = prevVersion === 0
    ? db.prepare('INSERT INTO shop_state (shop_id, version, state, saved_at, saved_by, full_version) VALUES (?, ?, ?, ?, ?, ?)').bind(shopId, version, json, at, userId, fullVersion)
    // 다른 저장이 끼어들었으면 0줄이 바뀐다 → 충돌
    : db.prepare('UPDATE shop_state SET version = ?, state = ?, saved_at = ?, saved_by = ?, full_version = ? WHERE shop_id = ? AND version = ?').bind(version, json, at, userId, fullVersion, shopId, prevVersion);
  const changes = meta ? diffStates(before, state) : [];
  const res = await db.batch([head, ...ledgerStatements(db, shopId, version, meta || {}, changes)]);
  if (prevVersion !== 0 && (!res[0].meta || res[0].meta.changes !== 1)) throw new Conflict(prevVersion);
  // 요일별 백업: 하루 한 칸씩 돈다
  if (hasContent(state)) {
    const slot = new Date().getUTCDay();
    await db.prepare('INSERT INTO shop_backups (shop_id, slot, state, saved_at) VALUES (?, ?, ?, ?) ON CONFLICT(shop_id, slot) DO UPDATE SET state = excluded.state, saved_at = excluded.saved_at WHERE substr(shop_backups.saved_at, 1, 10) <> substr(excluded.saved_at, 1, 10)')
      .bind(shopId, slot, json, at).run();
  }
}

// 사장의 전체 저장. baseVersion = 화면이 마지막으로 받은 버전.
//  - 그 사이 다른 '전체 저장'이 있었으면 충돌(409): 화면을 새로 받아야 한다.
//  - 그 사이 동작(op)만 있었으면 그 동작들을 새 상태 위에 다시 얹는다 (직원 기록이 사라지지 않게).
//  - 기록이 있던 가게를 빈 상태로 덮지 않는다 ('모두 지우기' wipe 만 예외).
export async function saveFull(db, shopId, userId, baseVersion, incoming, meta = { source: 'save' }) {
  const cur = await loadState(db, shopId);
  if (baseVersion < cur.fullVersion) throw new Conflict(cur.version);
  let next = normalize(incoming);
  if (hasContent(cur.state) && !hasContent(next) && !incoming.wipe) return { ok: false, reason: 'empty-overwrite', version: cur.version };
  if (baseVersion < cur.version) {
    const { results } = await db.prepare('SELECT op FROM shop_ops WHERE shop_id = ? AND version > ? ORDER BY version').bind(shopId, baseVersion).all();
    for (const r of results || []) {
      try { next = applyOp(next, JSON.parse(r.op)); } catch { /* 사장이 지운 것과 겹치면 건너뜀 */ }
    }
  }
  const version = cur.version + 1;
  await write(db, shopId, version, next, userId, version, cur.version, cur.state, meta);
  return { ok: true, version, rebased: baseVersion < cur.version, before: cur.state, after: next };
}

// 동작 하나 저장 (직원·사장 모두). 충돌하면 한 번 다시 읽고 재시도
export async function saveOp(db, shopId, userId, rop, meta = {}) {
  for (let i = 0; i < 3; i += 1) {
    const cur = await loadState(db, shopId);
    const next = applyOp(cur.state, rop); // 실패하면 OpError
    const version = cur.version + 1;
    try {
      await write(db, shopId, version, next, userId, cur.fullVersion, cur.version, cur.state, { ...meta, source: 'op', op: rop.type });
      await db.prepare('INSERT INTO shop_ops (shop_id, version, op, at) VALUES (?, ?, ?, ?)').bind(shopId, version, JSON.stringify(rop), nowIso()).run();
      return { version, state: next };
    } catch (e) {
      if (!(e instanceof Conflict)) throw e;
    }
  }
  throw new Conflict(-1);
}

export async function backups(db, shopId) {
  const { results } = await db.prepare('SELECT slot, saved_at, state FROM shop_backups WHERE shop_id = ? ORDER BY saved_at DESC').bind(shopId).all();
  return (results || []).map((r) => ({ slot: r.slot, savedAt: r.saved_at, state: normalize(JSON.parse(r.state)) }));
}
