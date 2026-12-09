// 분기 점검 결과: 예약 작업이 공유 저장소 'rules/updates' 에 쓴다. 앱은 읽기만 한다.
// 출처(https)가 없는 항목은 여기서 버린다. 규칙 본문을 몰래 바꾸지 않고 "바뀐 것" 알림과
// 해당 규칙의 '바뀜 — 확인 필요' 표시로만 보여준다. 코드 반영은 루크가 확인한 뒤에 한다.
import { RULE_BY_ID } from './registry.js';
import { inScope } from './engine.js';

const KINDS = new Set(['changed', 'new', 'watch', 'gone']);
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const isoOk = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function cleanSources(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((x) => x && typeof x.url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(x.url))
    .slice(0, 4)
    .map((x) => ({ title: str(x.title, 160) || x.url, url: x.url, official: x.official === true }));
}

export function cleanRuleUpdates(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .map((x) => ({
      ruleId: typeof x.ruleId === 'string' && RULE_BY_ID[x.ruleId] ? x.ruleId : null,
      kind: KINDS.has(x.kind) ? x.kind : 'changed',
      scope: typeof x.scope === 'string' && /^DE(-[A-Z]{2}(-[a-z]+)?)?$/.test(x.scope) ? x.scope : 'DE',
      title: str(x.title, 120),
      plain: str(x.plain, 600),
      effective: isoOk(x.effective) ? x.effective : '',
      sources: cleanSources(x.sources),
    }))
    .filter((x) => x.title && x.plain && x.sources.length);
  return {
    period: str(raw.period, 10),
    checkedAt: isoOk(raw.checkedAt) ? raw.checkedAt : '',
    items: items.slice(0, 40),
    dropped: (Array.isArray(raw.items) ? raw.items.length : 0) - items.length,
  };
}

// 이 가게 지역에 해당하는 것만
export function updatesFor(updates, key) {
  if (!updates || !key) return [];
  return updates.items.filter((x) => inScope(x.scope, key));
}

// 바뀐 규칙 id → 업데이트 항목
export function changedRuleIds(updates, key) {
  return new Set(updatesFor(updates, key).filter((x) => x.ruleId && x.kind !== 'new').map((x) => x.ruleId));
}
