// 규칙 엔진: 우리 가게에 해당하는 규칙만 고르고, 기한을 계산하고, 다음에 할 일 3개를 뽑는다.
import { RULES } from './registry.js';
import { placeKey } from './places.js';

const DAY = 864e5;
const pad = (n) => String(n).padStart(2, '0');
function addDays(isoStr, n) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d) + n * DAY);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
function diffDays(a, b) {
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / DAY);
}

export function inScope(scope, key) {
  if (Array.isArray(scope)) return scope.some((x) => inScope(x, key));
  return key === scope || key.startsWith(`${scope}-`);
}

// 규칙 판단에 쓰는 가게 정보: 저장된 답 + 이미 아는 사실에서 바로 나오는 값
export function profileView(state) {
  const p = state.profile || {};
  const st = state.settings || {};
  const v = { ...p, legalFormKlein: p.legalForm ? p.legalForm === 'klein' : null };
  if (v.online === null || v.online === undefined) v.online = st.insta ? true : null;
  return v;
}

export function effectiveStatus(rule, reviews) {
  const r = reviews && reviews[rule.id];
  return r && r.status === 'human' ? 'human' : rule.status;
}

// 조건 판정: 'yes' | 'no' | 'ask'(아직 모름, 물어볼 수 있음)
export function conditionState(rule, profile, today) {
  const c = rule.if || {};
  for (const [k, want] of Object.entries(c)) {
    if (k === 'beforeOpening') {
      if (profile.foundedOn && profile.foundedOn <= today) return 'no';
      continue;
    }
    const v = profile[k];
    if (v === null || v === undefined) {
      if (rule.ask && rule.ask.field === k) return 'ask';
      return want === true ? 'no' : 'yes';
    }
    if (v !== want) return 'no';
  }
  return 'yes';
}

// 가장 구체적인 지역의 설명을 고른다 (라이프치히 > 작센 > 독일)
export function localWhere(rule, key) {
  if (!rule.where) return '';
  let best = '';
  let bestLen = -1;
  for (const [scope, text] of Object.entries(rule.where)) {
    if (inScope(scope, key) && scope.length > bestLen) {
      best = text;
      bestLen = scope.length;
    }
  }
  return best;
}

export function applicableRules(state, today, { includeUnverified = false } = {}) {
  const key = placeKey(state.profile);
  if (!key) return [];
  const prof = profileView(state);
  return RULES.filter((r) => inScope(r.scope, key))
    .map((r) => ({ rule: r, cond: conditionState(r, prof, today), status: effectiveStatus(r, state.reviews) }))
    .filter((x) => x.cond !== 'no' && (includeUnverified || x.status !== 'unverified'));
}

function dueOf(rule, profile, today) {
  const w = rule.when || {};
  if (w.anchor === 'ongoing') return null;
  if (w.anchor === 'date') return w.on || null;
  const base = w.anchor === 'pos' ? profile.posOn || profile.foundedOn : profile.foundedOn;
  if (!base) return null;
  let due = addDays(base, w.offsetDays || 0);
  if (w.repeatDays) while (due < today) due = addDays(due, w.repeatDays);
  return due;
}

export function phaseOf(rule) {
  const w = rule.when || {};
  if (w.anchor === 'ongoing' || w.repeatDays) return 'ongoing';
  if (w.anchor === 'date') return 'dated';
  return (w.offsetDays || 0) <= 0 ? 'before' : 'after';
}

// 의무 목록 + 기한 + 진행 상태
export function obligationPlan(state, today) {
  const key = placeKey(state.profile);
  const tasks = state.tasks || {};
  const joined = state.profile.joinedOn || null;
  return applicableRules(state, today)
    .filter((x) => x.rule.kind === 'obligation' && x.cond === 'yes')
    .map(({ rule, status }) => {
      const due = dueOf(rule, state.profile, today);
      let task = tasks[rule.id] || 'todo';
      if (task === 'todo' && rule.coveredBy && tasks[rule.coveredBy] === 'done') task = 'covered';
      if (task === 'notyet') task = 'todo'; // 사장님이 '아직 안 했어요'라고 한 쓰기 전 일
      // 쓰기 시작한 날보다 앞선 한 번짜리 기한: 이미 하셨을 가능성이 크다 → 묻기만 하고 '지남'으로 몰지 않는다
      else if (task === 'todo' && due && joined && due < joined && phaseOf(rule) !== 'ongoing') task = 'prejoin';
      const open = task === 'todo' || task === 'doing';
      return {
        rule,
        status,
        due,
        daysLeft: due ? diffDays(today, due) : null,
        overdue: Boolean(due && open && due < today),
        task,
        open,
        phase: phaseOf(rule),
        where: localWhere(rule, key),
      };
    })
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
}

// 다음에 할 일: 기한이 있고 아직 안 끝난 것 중 가장 가까운 n개
export function nextUp(plan, n = 3) {
  return plan.filter((x) => x.open && x.due).slice(0, n);
}

// 혜택: 해당되는 것, 그리고 물어볼 질문(한 번에 하나만)
export function benefits(state, today) {
  const list = applicableRules(state, today).filter((x) => x.rule.kind === 'benefit');
  const eligible = list.filter((x) => x.cond === 'yes').map((x) => ({ ...x, due: dueOf(x.rule, state.profile, today) }));
  const question = list.find((x) => x.cond === 'ask') || null;
  return { eligible, question };
}

// 정부가 바꾸려는 법 (확정 전). 알림만, 할 일로 세지 않는다
export function watchList(state, today) {
  return applicableRules(state, today).filter((x) => x.rule.kind === 'watch');
}

// 다음에 물어볼 질문 하나 (의무 먼저, 그다음 혜택). 같은 질문은 한 번만
export function nextQuestion(state, today) {
  const list = applicableRules(state, today).filter((x) => x.cond === 'ask' && x.rule.ask);
  // 이 주·도시만의 의무를 먼저 묻는다 (허가처럼 오래 걸리는 일이 많다)
  const ob = list.find((x) => x.rule.kind === 'obligation' && x.rule.scope !== 'DE') || list.find((x) => x.rule.kind === 'obligation');
  return ob || list.find((x) => x.rule.kind === 'benefit') || null;
}

// 이 지역에 해당하는 규칙 수 (온보딩 요약용)
export function regionSummary(state, today) {
  const all = applicableRules(state, today);
  const local = all.filter((x) => x.rule.scope !== 'DE');
  return {
    total: all.filter((x) => x.rule.kind === 'obligation' && x.cond === 'yes').length,
    local: local.filter((x) => x.rule.kind === 'obligation').length,
    asks: new Set(all.filter((x) => x.cond === 'ask' && x.rule.ask).map((x) => x.rule.ask.field)).size,
    watch: all.filter((x) => x.rule.kind === 'watch').length,
  };
}

// 사실 확인 대기열(검증 화면)
export function reviewQueue(state) {
  return RULES.map((r) => ({ rule: r, status: effectiveStatus(r, state.reviews), review: (state.reviews || {})[r.id] || null }));
}

export { addDays, diffDays };
