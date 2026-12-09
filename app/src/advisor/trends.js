// 이달의 트렌드: 매달 1일 예약 작업(Claude)이 조사해 db 'trends/'에 쓴 문서를 읽기만 한다.
// 페이지는 바깥 사이트에 가지 않는다. 출처(https)·날짜 없는 항목은 버린다.
// 맞춤은 앱 안에서: 트렌드 글에 나온 재료 이름을 우리 가게 재료·메뉴와 잇는다 (엔진 숫자만).
import { vatModeOf, menuEconomics, indexById } from '../core/cost.js';
import { formatPct } from '../core/money.js';

export const CATS = { cafe: '카페', brunch: '브런치카페', bakery: '베이커리', asian: '한식·아시아 식당', restaurant: '일반 식당', imbiss: '임비스·배달' };
export const TR_KIND = { price: '가격', rule: '규칙', survey: '조사', season: '계절', consumer: '손님', delivery: '배달' };

const s = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const okUrl = (u) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u.trim());

export function cleanIssue(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items)) return null;
  const items = raw.items
    .filter((x) => x && typeof x === 'object' && okUrl(x.url) && s(x.title, 120) && s(x.source, 80))
    .slice(0, 8)
    .map((x) => ({
      kind: TR_KIND[x.kind] ? x.kind : 'survey',
      title: s(x.title, 120), what: s(x.what, 400), action: s(x.action, 160),
      source: s(x.source, 80), url: x.url.trim(), date: /^\d{4}-\d{2}(-\d{2})?$/.test(s(x.date, 10)) ? s(x.date, 10) : '',
    }));
  if (!items.length) return null;
  return {
    month: /^\d{4}-\d{2}$/.test(s(raw.month, 7)) ? s(raw.month, 7) : '',
    category: s(raw.category, 20), label: s(raw.label, 30), madeAt: s(raw.madeAt, 30),
    headline: s(raw.headline, 90), watch: s(raw.watch, 200), items,
  };
}

// 트렌드 글 ↔ 우리 가게: 재료 이름이 글에 나오면, 그 재료를 쓰는 메뉴와 원가율을 붙인다.
export function linkToShop(state, item) {
  const text = `${item.title} ${item.what}`;
  const byId = indexById(state.ingredients);
  const vm = vatModeOf(state.profile);
  const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 두 글자 이상은 포함이면 맞음. '쌀', '파' 같은 한 글자는 낱말 경계(값·가격·조사·쉼표)가 있을 때만 (예: '파트너' 오인 막기)
  const hit = (n) => (n.length >= 2 ? text.includes(n) : new RegExp(`(^|[\\s·,(/])${esc(n)}(?=[\\s값가격이은는도과와,·)/]|$)`).test(text));
  const hits = state.ingredients.filter((i) => i.name && i.name.trim() && hit(i.name.trim()));
  if (!hits.length) return null;
  const ids = new Set(hits.map((i) => i.id));
  const menus = state.menus.filter((m) => !m.hidden && (m.lines || []).some((l) => ids.has(l.ingredientId)));
  const parts = menus.slice(0, 3).map((m) => {
    const e = menuEconomics(m, byId, vm);
    return e.costRatio !== null ? `${m.name} 원가율 ${formatPct(e.costRatio)}` : `${m.name} (원가 미완성)`;
  });
  return { ingredients: hits.map((i) => i.name), text: `${hits.map((i) => i.name).join('·')} → ${menus.length ? `쓰는 메뉴 ${menus.length}개: ${parts.join(', ')}` : '이 재료를 쓰는 메뉴는 아직 없음'}` };
}

export const monthLabel = (m) => (m ? `${Number(m.slice(0, 4))}년 ${Number(m.slice(5, 7))}월호` : '');
export const sourceCount = (issues) => new Set(issues.filter(Boolean).flatMap((x) => x.items.map((i) => i.url))).size;
