// 현장 아이디어: 내기는 쉽게(한마디), 답은 반드시(사장 세 버튼), 해 보면 2주 시험 카드.
// 참모가 '살을 붙이는' 숫자는 엔진에서만 온다: 말에 나온 메뉴의 원가율, 재료의 마지막 단가·이번 달 버린 양.
import { menuEconomics, indexById, vatModeOf, latestPurchase } from '../core/cost.js';
import { formatEuro, formatPct, formatNum } from '../core/money.js';

export const IDEA_STATUS = { new: '새 아이디어', try: '해 보는 중', later: '나중에', no: '이번엔 안 해요', worked: '잘 됐어요', meh: '별로였어요' };
export const IDEA_TAG = { menu: '메뉴', process: '일하는 방식', customer: '손님', cost: '돈·재료', other: '기타' };

export const IDEA_PREFIX = /^(아이디어|제안|건의|idee|vorschlag|idea)\s*[:：,]?\s*/i;
export const IDEA_PAT = /(면\s*(어때|어떨까|좋겠|좋을\s*것\s*같)|해\s*보면|해\s*보자|했으면|손님(이|들이|분들이).{0,20}(래요|대요|했어요|찾아요|물어|원해|좋아해)|wie\s+wäre|wir\s+könnten|vielleicht\s+sollten|what\s+if|we\s+could)/i;
export const isIdea = (text) => IDEA_PREFIX.test(text) || IDEA_PAT.test(text);
export const stripIdea = (text) => String(text || '').replace(IDEA_PREFIX, '').trim();

const TAGS = [
  ['menu', /(메뉴|신메뉴|맛|비건|채식|세트|디저트|음료|소스|레시피|menu|gericht|vegan|rezept)/i],
  ['customer', /(손님|고객|리뷰|단골|예약|gast|gäste|kunde|review)/i],
  ['cost', /(원가|가격|싸|비싸|버리|폐기|공급|납품|할인|preis|kosten|lieferant)/i],
  ['process', /(동선|정리|자리|순서|시간|빨리|줄이|옮기|옮겨|미리|준비|청소|걸어|걷|가까이|두면|ablauf|schneller|vorbereit|näher)/i],
];
export const tagIdea = (text) => (TAGS.find(([, re]) => re.test(text)) || ['other'])[0];

const tokens = (t) => new Set(String(t || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2 && !/^(하면|어때|좋겠|우리|그냥|이거|저거|있어요|해요|같아요|wir|und|die|der|das|the|and)$/.test(w)));

// 비슷한 아이디어 수 (같은 낱말 2개 이상 또는 겹침 30% 이상)
export function similarIdeas(ideas, idea) {
  const a = tokens(idea.text);
  return ideas.filter((x) => x.id !== idea.id && x.status !== 'no').filter((x) => {
    const b = tokens(x.text);
    let common = 0;
    for (const w of a) if ([...b].some((v) => v.includes(w) || w.includes(v))) common++;
    return common >= 2 || (a.size && common / a.size >= 0.3 && common >= 1 && a.size <= 3);
  });
}

// 참모가 붙이는 숫자 (엔진 계산만)
export function enrich(state, idea, today) {
  const out = [];
  const txt = idea.text;
  const vm = vatModeOf(state.profile);
  const byId = indexById(state.ingredients);
  for (const m of state.menus) {
    if (m.name && txt.includes(m.name)) {
      const e = menuEconomics(m, byId, vm);
      out.push(e.costRatio !== null ? `${m.name}: 원가율 ${formatPct(e.costRatio)}, 한 그릇 남는 돈 ${formatEuro(e.contributionCents)}` : `${m.name}: 원가가 아직 미완성`);
    }
  }
  const month = today.slice(0, 7);
  for (const i of state.ingredients) {
    if (!i.name || i.name.length < 2 || !txt.includes(i.name)) continue;
    const p = latestPurchase(i);
    const w = (state.waste || []).filter((x) => x.ingredientId === i.id && x.at.slice(0, 7) === month);
    const wc = w.reduce((a, x) => a + (x.lossCents || 0), 0);
    const parts = [];
    if (p && Number.isFinite(p.grossCents)) parts.push(`마지막 단가 ${formatEuro(p.grossCents)} / ${formatNum(p.packQty, 2)} ${p.packUnit}`);
    if (w.length) parts.push(`이번 달 버림 ${w.length}번${wc ? ` (약 ${formatEuro(wc)})` : ''}`);
    if (parts.length) out.push(`${i.name}: ${parts.join(' · ')}`);
  }
  return out.slice(0, 4);
}

// 사장의 답. '해 보자'는 2주 시험이 되고, 끝나면 결과를 묻는다.
export function decide(state, id, status, { reply = '', today, by }) {
  const add = (iso, n) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) + n * 86400000).toISOString().slice(0, 10);
  return {
    ...state,
    ideas: (state.ideas || []).map((x) => (x.id !== id ? x : {
      ...x, status, reply: reply ? String(reply).slice(0, 200) : x.reply, decidedBy: by, decidedAt: today,
      until: status === 'try' ? add(today, 14) : x.until,
    })),
  };
}

export const needsResult = (idea, today) => idea.status === 'try' && idea.until && idea.until <= today;
