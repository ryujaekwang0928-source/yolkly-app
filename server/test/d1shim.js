// 테스트용 D1 흉내 (node:sqlite). prepare().bind().first()/all()/run() 만 쓴다.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export function makeDb() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON;');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) raw.exec(readFileSync(new URL(f, dir), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => { const r = raw.prepare(sql).get(...args); return r ? { ...r } : null; },
    all: async () => ({ results: raw.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    run: async () => { const r = raw.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  const batch = async (list) => {
    raw.exec('BEGIN');
    try { const out = []; for (const st of list) out.push(await st.run()); raw.exec('COMMIT'); return out; } catch (e) { raw.exec('ROLLBACK'); throw e; }
  };
  return { prepare: (sql) => stmt(sql), batch, raw };
}
