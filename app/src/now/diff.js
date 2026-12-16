// '오늘 평소와 다른 점' (홈 맨 위 1~2줄). 새 데이터 없이 이미 있는 장부만 조합한다.
// 우선순위: ① 오늘 빈 근무 ② 오늘 바뀐 근무·휴가 ③ 3일 안 관청·세금 기한 ④ 어제 남긴 인수인계 메모.
// 직원에게는 본인 근무 변경과 메모 수만 (기한·남의 근무·결근 사유는 절대 없음). 사유·메모 본문은 어떤 줄에도 넣지 않는다.
// 해당하는 것이 없으면 빈 배열 → 화면은 아무것도 그리지 않는다.
import { obligationPlan } from '../rules/engine.js';
import { upcomingEvents } from '../tax/loop.js';
import { moduleOn } from '../core/modules.js';

const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysLeft = (today, day) => Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
const dTag = (n) => (n < 0 ? { ko: '기한 지남', de: 'überfällig' } : n === 0 ? { ko: '오늘', de: 'heute' } : { ko: `D-${n}`, de: `in ${n} T.` });
// 세금 일정이 끝났나 (tax.js의 단계 수와 같은 규칙)
const taxSteps = (ev) => (ev.kind === 'pay' && ev.who !== 'both' ? 3 : 4);
const taxDone = (s, ev) => (s.tasks || {})[`tax:${ev.id}`] === 'done' || ((s.taxSteps || {})[ev.id] || 0) >= taxSteps(ev);

export const DIFF_SOON = 3;

export function todayDiff(s, today, { role = 'owner', memberId = '', peak = false } = {}) {
  const owner = role === 'owner';
  const out = [];
  const slots = ((s.shiftPlan || {}).slots || []).filter((x) => x.day === today);
  const byId = Object.fromEntries(slots.map((x) => [x.id, x]));
  const team = new Set((s.team || []).map((m) => m.id));

  // ① 오늘 빈 근무 (결근·넘기기로 비었거나, 팀에서 빠진 사람의 칸) — 사장만
  if (owner && moduleOn(s, 'shifts')) {
    const empty = slots.filter((x) => x.open || (x.memberId && !team.has(x.memberId))).sort((a, b) => String(a.start).localeCompare(String(b.start)));
    if (empty.length) {
      out.push({ id: 'empty', level: 'bad', go: '#shifts',
        ko: empty.length === 1 ? `오늘 ${empty[0].start} 근무가 비어 있어요` : `오늘 근무 ${empty.length}칸이 비어 있어요`,
        de: empty.length === 1 ? `Heute ${empty[0].start}: Schicht unbesetzt` : `Heute ${empty.length} Schichten unbesetzt` });
    }
  }
  if (peak) return out.slice(0, 1);

  // ② 오늘 바뀐 근무(승인된 바꾸기·넘기기)와 오늘 휴가 — 사장은 전체 수, 직원은 본인 칸만
  if (moduleOn(s, 'shifts')) {
    const changed = (s.swaps || []).filter((w) => w.status === 'approved' && byId[w.slotId]);
    if (owner) {
      const leave = (s.leaves || []).filter((l) => l.status === 'approved' && l.from <= today && today <= l.to).length;
      const parts = [];
      const partsDe = [];
      if (changed.length) { parts.push(`근무 변경 ${changed.length}건`); partsDe.push(`${changed.length} Schichtwechsel`); }
      if (leave) { parts.push(`휴가 ${leave}명`); partsDe.push(`${leave} im Urlaub`); }
      if (parts.length) out.push({ id: 'changed', level: 'info', go: '#shifts', ko: `오늘 ${parts.join(' · ')}`, de: `Heute ${partsDe.join(' · ')}` });
    } else {
      const mine = changed.filter((w) => w.taker === memberId || w.from === memberId).map((w) => byId[w.slotId]).filter((x) => x.memberId === memberId);
      if (mine.length) out.push({ id: 'changed', level: 'info', go: '#shifts', ko: `오늘 내 근무가 바뀌었어요 · ${mine[0].start}–${mine[0].end}`, de: `Deine Schicht heute ist neu · ${mine[0].start}–${mine[0].end}` });
    }
  }

  // ③ 3일 안(또는 지난) 관청 의무·세금 일정 — 사장만, 가장 가까운 것 하나
  if (owner) {
    const ob = obligationPlan(s, today).filter((x) => x.open && x.due && (x.overdue || daysLeft(today, x.due) <= DIFF_SOON))
      .map((x) => ({ title: x.rule.title, n: daysLeft(today, x.due), go: '#admin' }));
    const tx = upcomingEvents(s.profile, today).filter((e) => !taxDone(s, e) && daysLeft(today, e.date) <= DIFF_SOON)
      .map((e) => ({ title: e.title, n: daysLeft(today, e.date), go: '#tax' }));
    const near = [...ob, ...tx].sort((a, b) => a.n - b.n)[0];
    if (near) { const t = dTag(near.n); out.push({ id: 'due', level: near.n < 0 ? 'bad' : 'soon', go: near.go, ko: `${near.title} ${t.ko}`, de: `${near.title} · ${t.de}` }); }
  }

  // ④ 어제 남긴 인수인계 메모 수 (본문은 바통 카드에서) — 모두
  if (moduleOn(s, 'handover')) {
    const n = ((((s.handovers || {})[addDays(today, -1)]) || {}).notes || []).length;
    if (n) out.push({ id: 'notes', level: 'info', go: '#now', ko: `어제 남긴 메모 ${n}건`, de: `${n} Notiz${n > 1 ? 'en' : ''} von gestern` });
  }
  return out.slice(0, 2);
}
