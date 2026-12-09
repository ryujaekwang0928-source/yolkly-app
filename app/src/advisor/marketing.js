// 주간 게시물 15분: 현장 기록에서 이번 주 올릴 거리 1~2개를 고르고 캡션 초안을 만든다.
// 서버 없이 돈다. 인스타에 직접 올리지 않는다(사람이 사진 찍고 캡션을 복사해 올린다).
// 근거 없는 말(“최고”, “인기 1위”)은 쓰지 않는다. 숫자는 엔진이 낸 것만, 손님에게는 원가를 보이지 않는다.
import { vatModeOf, menuEconomics, indexById } from '../core/cost.js';
import { fence, UNTRUSTED_RULE } from '../guard/guard.js';

// 해시태그는 글자·숫자·밑줄만 (괄호 메모 '(체험)'·띄어쓰기·기호는 뺀다)
export const hashTag = (t) => String(t || '').replace(/\s*[(（][^)）]*[)）]/g, '').replace(/[^\p{L}\p{N}_]/gu, '');

export function weekKey(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  const day = (d.getUTCDay() + 6) % 7; // 월=0
  d.setUTCDate(d.getUTCDate() - day + 3); // 그 주 목요일
  const y = d.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const w = 1 + Math.round(((d - jan4) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(w).padStart(2, '0')}`;
}

const daysAgo = (today, iso) => (new Date(`${today}T00:00:00Z`) - new Date(iso)) / 86400000;

// 후보: 왜 이걸 올리는지(이유)를 늘 붙인다. 사장이 판단하게.
export function postCandidates(state, today) {
  const out = [];
  const byId = indexById(state.ingredients);
  const vm = vatModeOf(state.profile);
  const menus = state.menus.filter((m) => m.name);

  // 1) 많이 남은 재료로 만드는 메뉴 → "오늘의 추천" (버리기 전에 판다)
  const heavy = Object.entries(state.stock || {})
    .filter(([id, v]) => byId[id] && v.qty > 0 && daysAgo(today, v.at) <= 3)
    .map(([id]) => id);
  const wasted = new Set((state.waste || []).filter((w) => daysAgo(today, w.at) <= 30).map((w) => w.ingredientId));
  for (const m of menus) {
    const hit = (m.lines || []).map((l) => l.ingredientId).find((id) => heavy.includes(id) && wasted.has(id));
    if (hit) { out.push({ kind: 'use-up', key: `use-up:${m.id}`, menuId: m.id, title: m.name, why: `${byId[hit].name}: 재고가 있고 최근 30일에 버린 적이 있어요. 버리기 전에 파는 게시물.`, photo: `${m.name} 한 접시, 창가 자연광` }); break; }
  }

  // 2) 2주 시험 중인 아이디어 → "새로 해 보는 중"
  const trying = (state.ideas || []).filter((x) => x.status === 'try' && x.until && x.until >= today);
  if (trying.length) {
    const x = trying[trying.length - 1];
    out.push({ kind: 'trial', key: `trial:${x.id}`, ideaId: x.id, title: x.text.slice(0, 60), why: '팀이 2주 동안 시험 중인 아이디어예요. 손님 반응을 같이 볼 수 있어요.', photo: '새로 해 보는 것을 가까이서' });
  }

  // 3) 한 그릇 남는 돈이 가장 큰 메뉴 → "추천 메뉴" (원가는 손님에게 보이지 않는다)
  const best = menus
    .map((m) => ({ m, e: menuEconomics(m, byId, vm) }))
    .filter((x) => x.e.contributionCents !== null && x.e.costRatio !== null && x.e.costRatio <= (state.settings.costAlertRatio || 0.35))
    .sort((a, b) => b.e.contributionCents - a.e.contributionCents)[0];
  if (best) out.push({ kind: 'margin', key: `margin:${best.m.id}`, menuId: best.m.id, title: best.m.name, why: `원가율이 경고선 아래이고 한 그릇 남는 돈이 가장 커요. 많이 팔수록 좋은 메뉴.`, photo: `${best.m.name}, 만드는 손이 보이게` });

  // 4) 최근 좋은 리뷰(4~5점) → "손님 한마디" (이름·사진은 쓰지 않는다)
  const good = (state.guestReviews || []).filter((r) => r.rating !== null && r.rating >= 4 && daysAgo(today, r.at) <= 30 && r.text.length >= 15);
  if (good.length) {
    const r = good[good.length - 1];
    out.push({ kind: 'review', key: `review:${r.id}`, reviewId: r.id, title: r.text.slice(0, 80), why: '최근 좋은 리뷰예요. 손님 이름 없이 문장만 인용합니다.', photo: '리뷰에 나온 메뉴 또는 가게 안' });
  }

  // 지난 4주에 같은 걸 올렸으면 뺀다
  const recent = new Set((state.posts || []).filter((p) => daysAgo(today, p.at) <= 28).map((p) => p.key));
  return out.filter((c) => !recent.has(c.key)).slice(0, 2);
}

export function captionDraft(c, state, lang = 'de') {
  const c0 = state.profile.city ? String(state.profile.city).replace(/[\s-]+/g, '') : '';
  const city = c0 ? c0[0].toUpperCase() + c0.slice(1) : '';
  const shop = hashTag(state.profile.shopName);
  const tags = [shop && `#${shop}`, city && `#${city}`, city && `#${city}food`].filter(Boolean).join(' ');
  // 독일어 글에는 메뉴의 독일어 이름을 쓴다 (없으면 원래 이름)
  if (lang === 'de') { const m = (state.menus || []).find((x) => x.name === c.title); if (m && m.de) c = { ...c, title: m.de }; }
  const T = {
    de: {
      'use-up': `Heute frisch für euch: ${c.title}. Solange der Vorrat reicht!`,
      trial: `Wir probieren gerade etwas Neues aus: ${c.title}. Sagt uns, wie ihr es findet!`,
      margin: `Unser Tipp diese Woche: ${c.title}. Kommt vorbei und probiert es.`,
      review: `„${c.title}“ — danke für die lieben Worte! Wir freuen uns auf euch.`,
    },
    ko: {
      'use-up': `오늘 준비한 ${c.title}. 준비한 만큼만 팔아요!`,
      trial: `요즘 새로 해 보는 중: ${c.title}. 드셔 보시고 어떤지 알려 주세요!`,
      margin: `이번 주 추천: ${c.title}. 들러서 맛보세요.`,
      review: `“${c.title}” — 따뜻한 말씀 감사합니다! 또 뵐게요.`,
    },
  }[lang] || null;
  return `${(T || {})[c.kind] || c.title}${tags ? `\n\n${tags}` : ''}`;
}

export function postPrompt(c, ctxb, draft, lang = 'de') {
  // ctxb = contextFor('caption', state): 가게 이름·도시만
  return `You polish an Instagram caption for a small local restaurant/café.
Rules:
- Language: ${lang === 'ko' ? 'Korean' : 'German'}. 1-3 short sentences + max 5 hashtags. Max 2 emojis.
- Never invent facts: no prices, discounts, awards, "best in town", opening hours or ingredients that are not given below.
- Never mention costs or margins. Never quote a customer's name.
- Keep it honest and local, not salesy.
- ${UNTRUSTED_RULE}
Shop: ${ctxb.shopName || '-'} · City: ${ctxb.city || '-'}
Post type: ${c.kind}
Subject:
${fence('subject', c.title, 200)}
Draft (keep its intent):
${fence('draft', draft, 500)}
Return JSON: {"caption": "..."}`;
}

export const postedThisWeek = (state, today) => (state.posts || []).some((p) => p.week === weekKey(today));
