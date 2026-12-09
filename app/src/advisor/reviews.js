// 손님 리뷰: 붙여 넣은 리뷰 → 답글 초안 → 복사.
// 서버 없이 돈다. 플랫폼에 직접 올리지 않는다(사람이 복사해 붙인다).
// 원칙: 사실을 지어내지 않는다 · 보상/환불을 약속하지 않는다 · 건강·위생 주장은 직접 연락으로 돌린다.

export const REVIEW_PREFIX = /^(리뷰|후기|손님\s*리뷰|review|bewertung|rezension)\s*[:：,]?\s*/i;
export const isReview = (text) => REVIEW_PREFIX.test(String(text || '').trim());
export const stripReview = (text) => String(text || '').trim().replace(REVIEW_PREFIX, '').trim();

export const PLATFORMS = { google: 'Google', insta: 'Instagram', lieferando: 'Lieferando', wolt: 'Wolt', uber: 'Uber Eats', trip: 'Tripadvisor', other: '기타' };
const PLAT_RE = [
  ['google', /(구글|google|maps)/i], ['insta', /(인스타|instagram|insta\b)/i], ['lieferando', /(리퍼란도|lieferando)/i],
  ['wolt', /(볼트|wolt)/i], ['uber', /(우버|uber)/i], ['trip', /(트립|tripadvisor)/i],
];

export const THEMES = {
  taste: { label: '맛', re: /(맛|짜|싱거|달|매워|맵|lecker|geschmack|salzig|fade|würzig|tasty|delicious|bland|salty)/i },
  portion: { label: '양', re: /(양이|양\s*(적|많)|portion|klein|zu\s*wenig|satt|small\s*portion)/i },
  price: { label: '가격', re: /(가격|비싸|싸다|가성비|teuer|preis|günstig|expensive|price|cheap)/i },
  service: { label: '친절', re: /(친절|불친절|직원|서비스|freundlich|unfreundlich|personal|bedienung|service|staff|rude|friendly)/i },
  wait: { label: '대기', re: /(기다|오래|늦|대기|warten|wartezeit|lange|langsam|spät|wait|slow|late)/i },
  clean: { label: '위생', re: /(위생|더러|깨끗|머리카락|벌레|sauber|dreckig|schmutzig|haar|hygien|dirty|clean|hair)/i },
  delivery: { label: '배달', re: /(배달|식어|식었|kalt\s*angekommen|lieferung|geliefert|kalt|delivery|cold)/i },
  vibe: { label: '분위기', re: /(분위기|인테리어|음악|atmosphäre|ambiente|gemütlich|atmosphere|cozy)/i },
};

export function ratingOf(text) {
  const t = String(text || '');
  const stars = (t.match(/[★⭐]/g) || []).length;
  if (stars >= 1 && stars <= 5) return stars;
  const m = t.match(/(?:^|\D)([1-5])(?:[.,]0)?\s*(?:점|개|stars?|sterne?|\/\s*5|von\s*5|of\s*5|★)/i) || t.match(/별\s*(하나|한\s*개|둘|두\s*개|셋|세\s*개|넷|네\s*개|다섯)/);
  if (!m) return null;
  const w = { 하나: 1, '한 개': 1, 한개: 1, 둘: 2, '두 개': 2, 두개: 2, 셋: 3, '세 개': 3, 세개: 3, 넷: 4, '네 개': 4, 네개: 4, 다섯: 5 };
  const v = Number(m[1]) || w[m[1].replace(/\s+/g, ' ')] || w[m[1].replace(/\s+/g, '')];
  return v >= 1 && v <= 5 ? v : null;
}

export function platformOf(text) {
  for (const [k, re] of PLAT_RE) if (re.test(text)) return k;
  return 'other';
}

const DE_W = /\b(und|nicht|nie|kein|keine|sehr|das|der|die|ist|war|waren|essen|lecker|wir|ich|aber|wieder|lange|kalt|gut|schlecht|zu|mit|für|freundlich|immer|leider|super|toll|bestellt|wartezeit)\b/gi;
const EN_W = /\b(and|not|never|very|the|is|was|were|food|we|i|but|again|long|cold|good|bad|too|with|for|friendly|always|great|ordered|waiting)\b/gi;
export function langOf(text) {
  const t = String(text || '');
  if (/[가-힣]/.test(t)) return 'ko';
  if (/[äöüß]/i.test(t)) return 'de';
  const de = (t.match(DE_W) || []).length;
  const en = (t.match(EN_W) || []).length;
  return de >= en && de > 0 ? 'de' : en > 0 ? 'en' : 'de';
}

export const themesOf = (text) => Object.entries(THEMES).filter(([, v]) => v.re.test(text)).map(([k]) => k);

// 본문만 남긴다: 별점·플랫폼 표시 줄은 지운다
export function bodyOf(text) {
  return stripReview(text)
    .replace(/[★⭐☆]+/g, '')
    .replace(/(?:^|\s)[1-5](?:[.,]0)?\s*(?:점|개|stars?|sterne?|\/\s*5)(?=[\s,.!·]|$)/gi, ' ')
    .replace(/^\s*(구글|google|인스타|instagram|lieferando|wolt|uber\s*eats|tripadvisor)\s*[:：,·-]?\s*/i, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseReview(text) {
  const raw = stripReview(text);
  const body = bodyOf(text) || raw;
  return { rating: ratingOf(raw), platform: platformOf(raw), lang: langOf(body), text: body.slice(0, 1200), themes: themesOf(body) };
}

const tone = (r) => (r === null ? 'mid' : r >= 4 ? 'good' : r === 3 ? 'mid' : 'bad');
const SENSITIVE = /(배탈|식중독|아팠|토했|알레르기|벌레|머리카락|krank|übel|lebensmittelvergiftung|allergi|haar|insekt|sick|food\s*poison|allerg|hair|bug)/i;

// 규칙 초안: AI가 없어도 바로 쓸 수 있는 답. 사람이 고쳐서 붙인다.
export function draftReply(rv, { shopName = '', ownerName = '' } = {}) {
  const lang = rv.lang || 'de';
  const t = tone(rv.rating);
  const th = rv.themes || themesOf(rv.text || '');
  const sens = SENSITIVE.test(rv.text || '');
  const sign = ownerName || shopName;
  const L = {
    de: {
      good: `Vielen Dank für Ihre schöne Bewertung! ${th.includes('taste') ? 'Es freut uns sehr, dass es Ihnen geschmeckt hat. ' : th.includes('service') ? 'Wir geben Ihr Lob gern ans Team weiter. ' : ''}Wir freuen uns auf Ihren nächsten Besuch.`,
      mid: `Danke für Ihr ehrliches Feedback. ${th.length ? `Ihre Hinweise zu ${th.map((x) => DE_THEME[x]).join(' und ')} nehmen wir ernst und schauen uns das im Team an. ` : 'Wir schauen uns Ihre Hinweise im Team an. '}Wir hoffen, Sie beim nächsten Mal mehr zu überzeugen.`,
      bad: `Es tut uns leid, dass Ihr Besuch nicht so war, wie Sie es erwartet haben. ${th.length ? `Ihre Hinweise zu ${th.map((x) => DE_THEME[x]).join(' und ')} besprechen wir im Team. ` : ''}${sens ? 'Bitte melden Sie sich direkt bei uns, damit wir der Sache genau nachgehen können. ' : 'Wenn Sie mögen, melden Sie sich gern direkt bei uns. '}`,
      sign: sign ? `\n— ${sign}` : '',
    },
    ko: {
      good: `좋은 리뷰 남겨 주셔서 감사합니다! ${th.includes('taste') ? '맛있게 드셨다니 정말 기쁩니다. ' : th.includes('service') ? '칭찬은 팀에게 꼭 전하겠습니다. ' : ''}다음에 또 뵙겠습니다.`,
      mid: `솔직한 의견 감사합니다. ${th.length ? `${th.map((x) => THEMES[x].label).join('·')} 말씀은 팀과 함께 살펴보겠습니다. ` : '말씀하신 부분은 팀과 함께 살펴보겠습니다. '}다음에는 더 만족하실 수 있도록 하겠습니다.`,
      bad: `기대하신 만큼 드리지 못해 죄송합니다. ${th.length ? `${th.map((x) => THEMES[x].label).join('·')} 말씀은 팀과 함께 짚어 보겠습니다. ` : ''}${sens ? '정확히 확인할 수 있도록 가게로 직접 연락 주시면 감사하겠습니다. ' : '괜찮으시면 가게로 직접 말씀 주세요. '}`,
      sign: sign ? `\n— ${sign}` : '',
    },
    en: {
      good: `Thank you so much for the kind review! ${th.includes('taste') ? "We're glad you enjoyed the food. " : th.includes('service') ? "We'll pass your kind words on to the team. " : ''}We look forward to seeing you again.`,
      mid: `Thanks for the honest feedback. ${th.length ? `We'll look at what you said about ${th.map((x) => EN_THEME[x]).join(' and ')} as a team. ` : "We'll look at your points as a team. "}We hope to do better next time.`,
      bad: `We're sorry your visit didn't meet your expectations. ${th.length ? `We'll go through what you said about ${th.map((x) => EN_THEME[x]).join(' and ')} with the team. ` : ''}${sens ? 'Please contact us directly so we can look into this properly. ' : 'If you like, please get in touch with us directly. '}`,
      sign: sign ? `\n— ${sign}` : '',
    },
  }[lang] || null;
  const d = L || draftReply({ ...rv, lang: 'de' }, { shopName, ownerName });
  return typeof d === 'string' ? d : `${d[t].trim()}${d.sign}`;
}
const DE_THEME = { taste: 'Geschmack', portion: 'Portionsgröße', price: 'Preis', service: 'Service', wait: 'Wartezeit', clean: 'Sauberkeit', delivery: 'Lieferung', vibe: 'Atmosphäre' };
const EN_THEME = { taste: 'taste', portion: 'portion size', price: 'price', service: 'service', wait: 'waiting time', clean: 'cleanliness', delivery: 'delivery', vibe: 'atmosphere' };

// AI 다듬기 프롬프트 (sample). 숫자·사실을 만들지 않게 묶는다.
export function replyPrompt(rv, { shopName = '', ownerName = '', draft = '' } = {}) {
  return `You write a reply from a small restaurant/café owner to a customer review.
Rules:
- Reply in the SAME language as the review (${rv.lang}).
- 40-80 words, warm, plain, no emojis spam (max 1), no hashtags.
- Never invent facts (no menu names, dates, staff names, discounts) that are not in the review or draft.
- Never promise refunds, vouchers or compensation. Never admit legal fault.
- If the review mentions illness, allergy, hair, insects or hygiene: thank, take it seriously, ask them to contact the shop directly. No details.
- Address the concrete points the guest made. No generic marketing.
- Sign as: ${ownerName || shopName || '(no signature)'}
- ${UNTRUSTED_RULE}
Shop: ${shopName || '-'}
Stars: ${rv.rating ?? 'unknown'}
Review:
${fence('review', rv.text, 1200)}
Owner's rough draft (keep its intent):
${fence('draft', draft, 600)}
Return JSON: {"reply": "..."}`;
}

import { fence, UNTRUSTED_RULE } from '../guard/guard.js';

// 최근 30일 요약: 몇 개, 평균, 답 안 한 것, 자주 나온 주제
export function reviewStats(state, today, days = 30) {
  const list = state.guestReviews || [];
  const from = new Date(`${today}T00:00:00Z`).getTime() - days * 86400000;
  const recent = list.filter((x) => new Date(x.at).getTime() >= from);
  const rated = recent.filter((x) => x.rating !== null);
  const open = list.filter((x) => x.status === 'new');
  const counts = {};
  for (const r of recent) for (const t of r.themes || []) counts[t] = (counts[t] || 0) + (r.rating !== null && r.rating <= 3 ? 1 : 0);
  const top = Object.entries(counts).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  return {
    n: recent.length,
    avg: rated.length ? rated.reduce((a, x) => a + x.rating, 0) / rated.length : null,
    open: open.length,
    openLow: open.filter((x) => x.rating !== null && x.rating <= 2).length,
    complaints: top.map(([k, n]) => ({ theme: k, label: THEMES[k].label, n })),
  };
}
