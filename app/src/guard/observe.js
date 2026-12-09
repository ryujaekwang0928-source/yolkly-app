// 최소 관측성: 에이전트가 무엇을 했고, 사장님이 어떻게 받아들였나. 내용 없이 숫자만.
import { CONTRACTS } from './guard.js';

const addDays = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function aiJournal(state, today, days = 14) {
  const from = addDays(today, -days);
  const runs = (state.agentRuns || []).filter((r) => r.day >= from);
  const byAgent = {};
  for (const r of runs) {
    const a = (byAgent[r.agent] = byAgent[r.agent] || { name: (CONTRACTS[r.agent] || {}).name || r.agent, runs: 0, findings: 0, helpful: 0, wrong: 0, cards: 0, tried: 0, declined: 0, ms: 0 });
    a.runs++; a.findings += r.findings.length; a.ms += (r.meta && r.meta.ms) || 0;
    if (r.fb && r.fb.helpful === true) a.helpful++;
    a.wrong += (r.fb && r.fb.wrong ? r.fb.wrong.length : 0);
    a.cards += (r.cards || []).length;
    for (const v of Object.values(r.acted || {})) { if (v === 'try') a.tried++; if (v === 'no') a.declined++; }
  }
  const calls = (state.aiLog || []).filter((x) => x.at.slice(0, 10) >= from);
  const byTask = {};
  for (const c of calls) {
    const t = (byTask[c.task] = byTask[c.task] || { n: 0, ok: 0, failed: 0, blocked: 0, ms: 0 });
    t.n++; t.ms += c.ms;
    if (c.task.endsWith('-check')) t.blocked++; else if (c.ok) t.ok++; else t.failed++;
  }
  const findings = runs.reduce((a, r) => a + r.findings.length, 0);
  const wrong = runs.reduce((a, r) => a + (r.fb && r.fb.wrong ? r.fb.wrong.length : 0), 0);
  return {
    days, runs: runs.length, findings, wrong,
    wrongRate: findings ? wrong / findings : null,
    helpfulRate: runs.length ? runs.filter((r) => r.fb && r.fb.helpful === true).length / runs.length : null,
    byAgent, byTask,
    blocked: Object.entries(byTask).filter(([k]) => k.endsWith('-check')).reduce((a, [, v]) => a + v.n, 0),
  };
}
