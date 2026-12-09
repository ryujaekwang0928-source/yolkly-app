// 사진 → 게시물: 가게에서 어차피 찍는 사진 한 장을 인스타·구글 게시물 초안으로.
// - 내용(사진·무엇인지)은 가게 것. AI는 글만 다듬고, 사진에 보이지 않거나 메모에 없는 사실은 쓰지 않는다.
// - 바깥으로 나가는 건 사장 버튼뿐 (자동 게시 없음).
// - 사진 원본은 장부(shop/main)에 넣지 않는다: 따로 photos/<id> 문서에, 14일 뒤 지운다.
import { newId } from '../store/schema.js';
import { fence, UNTRUSTED_RULE } from '../guard/guard.js';
import { weekKey } from './marketing.js';

export const PHOTO_DAYS = 14;   // 사진 원본 보관
export const FRESH_DAYS = 3;    // 사장 홈에 '올릴 사진'으로 보이는 기간
export const MAX_PHOTO_BYTES = 300 * 1024; // 압축한 사진(data URL) 최대 크기
export const PP_STATUS = { new: '올릴 사진', posted: '올렸음', skipped: '안 올림' };

const days = (a, b) => (Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86400000;

// 해시태그는 글자·숫자·밑줄만 (괄호 메모 '(체험)'·띄어쓰기·기호는 뺀다)
export const hashTag = (t) => String(t || '').replace(/\s*[(（][^)）]*[)）]/g, '').replace(/[^\p{L}\p{N}_]/gu, '');

export function addPhotoPost(state, { by, role, at, day, note = '', caption = '', lang = 'de' }) {
  const p = { id: newId('pp'), at, day, by, role, note: String(note).slice(0, 120), caption: String(caption).slice(0, 1000), draft: String(caption).slice(0, 1000), lang, status: 'new', postedAt: '', ai: false, photo: true };
  return { state: { ...state, photoPosts: [...(state.photoPosts || []), p].slice(-60) }, post: p };
}
export const patchPhotoPost = (state, id, patch) => ({ ...state, photoPosts: (state.photoPosts || []).map((p) => (p.id === id ? { ...p, ...patch } : p)) });

// 올렸음: 이번 주 게시물(state.posts)로도 남겨 '주간 게시물' 칸이 끝난 걸로 본다
export function markPhotoPosted(state, id, { at, by, caption, via = 'export', mediaId = '' }) {
  const p = (state.photoPosts || []).find((x) => x.id === id);
  if (!p || p.status !== 'new') return state;
  const cap = String(caption ?? p.caption).slice(0, 1000);
  const next = patchPhotoPost(state, id, { status: 'posted', postedAt: at, caption: cap, mediaId: String(mediaId).slice(0, 40), jr: journeyOf({ ...p, caption: cap }, { via, at }) });
  const day = at.slice(0, 10);
  return { ...next, posts: [...(next.posts || []), { id: newId('po'), week: weekKey(day), at, by, key: `photo:${id}`, kind: 'photo', caption: String(caption ?? p.caption).slice(0, 1000), status: 'posted' }].slice(-200) };
}
export const skipPhotoPost = (state, id) => patchPhotoPost(state, id, { status: 'skipped' });

export const freshPhotoPosts = (state, today) => (state.photoPosts || []).filter((p) => p.status === 'new' && p.photo && days(today, p.at) <= FRESH_DAYS).reverse();
// 원본을 지울 사진: 14일 지났거나, 올렸음·안 올림 뒤 3일
export const expiredPhotos = (state, today) => (state.photoPosts || []).filter((p) => p.photo && (days(today, p.at) > PHOTO_DAYS || (p.status !== 'new' && days(today, p.postedAt || p.at) > FRESH_DAYS)));
export const dropPhotos = (state, ids) => { const set = new Set(ids); return { ...state, photoPosts: (state.photoPosts || []).map((p) => (set.has(p.id) ? { ...p, photo: false } : p)) }; };

// AI 없이도 쓰는 초안: 메모에 있는 말만 쓴다
export function photoCaptionDraft(note, state, lang = 'de') {
  const c0 = state.profile.city ? String(state.profile.city).replace(/[\s-]+/g, '') : '';
  const city = c0 ? c0[0].toUpperCase() + c0.slice(1) : '';
  const shop = hashTag(state.profile.shopName);
  const tags = [shop && `#${shop}`, city && `#${city}`, city && `#${city}food`].filter(Boolean).join(' ');
  const n = String(note || '').trim();
  const line = lang === 'ko' ? (n ? `오늘 준비했어요: ${n}` : '오늘 가게 풍경이에요.') : (n ? `Heute bei uns: ${n}` : 'Ein Blick in unsere Küche heute.');
  return `${line}${tags ? `\n\n${tags}` : ''}`;
}

// 사진을 보고 캡션을 쓰게 하는 프롬프트 (사진 + 가게 이름·도시 + 찍은 사람 메모만)
export function photoCaptionPrompt(ctxb, note, lang = 'de') {
  return `You write an Instagram caption for a photo taken today in a small local restaurant/café.
Rules:
- Language: ${lang === 'ko' ? 'Korean' : 'German'}. 1-3 short sentences + max 5 hashtags. Max 2 emojis.
- Describe only what is visible in the photo or written in the note. If unsure what the food is, stay general ("heute frisch aus unserer Küche").
- Never invent: no prices, discounts, awards, "best in town", opening hours, ingredients or claims (vegan, bio, hausgemacht) unless the note says so.
- Never mention costs, staff names or customers.
- If the photo shows people's faces, receipts, screens or documents, set "people": true and keep the caption about the food/place only.
- ${UNTRUSTED_RULE}
Shop: ${ctxb.shopName || '-'} · City: ${ctxb.city || '-'}
Note from the person who took the photo:
${fence('note', note || '(none)', 200)}
Return JSON: {"caption": "...", "subject": "<2-5 words: what the photo shows>", "people": false}`;
}

// AI 답을 들일 때: 메모에 없는 숫자(가격 등)는 위험 → 숫자가 메모에 없으면 버린다
export function acceptPhotoCaption(out, note) {
  if (!out || typeof out !== 'object' || typeof out.caption !== 'string') return null;
  const cap = out.caption.trim().slice(0, 1000);
  if (!cap) return null;
  const nums = (cap.replace(/#\S+/g, '').match(/\d+(?:[.,]\d+)?/g) || []);
  const allowed = new Set((String(note || '').match(/\d+(?:[.,]\d+)?/g) || []));
  if (nums.some((n) => !allowed.has(n))) return null;
  return { caption: cap, subject: typeof out.subject === 'string' ? out.subject.slice(0, 60) : '', people: out.people === true };
}

// ── 마케팅 권한 ──
// 사장은 늘 · 직원은 사장이 '마케팅 담당'을 켠 사람만 (캡션·리뷰 답글 고치기, 올렸음 처리)
export const canMarketing = (state, member) => Boolean(member && (member.role === 'owner' || (state.team || []).some((m) => m.id === member.id && m.marketing)));
// 인스타·구글에 실제로 올리는 버튼: 사장, 또는 사장이 '담당이 직접 올림'을 켰을 때의 담당
export const canPublish = (state, member) => Boolean(member && (member.role === 'owner' || (state.settings.mkPost === 'delegate' && canMarketing(state, member))));
export const marketingLeads = (state) => (state.team || []).filter((m) => m.marketing);

// ── 인스타 바로 올리기 (Windsor로 게시 · Cloudinary는 몇 초짜리 공개 주소) ──
export const INSTA = { server: 'Windsor.ai for Social Media', relay: 'Cloudinary', minRatio: 0.8, maxRatio: 1.91 };
// 인스타 피드가 받는 비율(세로 4:5 ~ 가로 1.91:1)로 가운데를 잘라낼 영역
export function instaCrop(w, h) {
  const r = w / h;
  if (r < INSTA.minRatio) { const nh = Math.round(w / INSTA.minRatio); return { x: 0, y: Math.round((h - nh) / 2), w, h: nh }; }
  if (r > INSTA.maxRatio) { const nw = Math.round(h * INSTA.maxRatio); return { x: Math.round((w - nw) / 2), y: 0, w: nw, h }; }
  return { x: 0, y: 0, w, h };
}
// Windsor 연결 목록에서 가게 계정 고르기: 설정의 계정 이름과 같은 것, 하나뿐이면 그것
export function pickInstaAccount(connectors, handle) {
  const ig = (Array.isArray(connectors) ? connectors : []).find((c) => c && c.id === 'instagram');
  const accts = (ig && Array.isArray(ig.accounts)) ? ig.accounts : [];
  const h = String(handle || '').toLowerCase();
  return accts.find((a) => String(a.name || '').toLowerCase() === h) || (accts.length === 1 && !h ? accts[0] : null);
}
// 캡션을 얼마나 고쳤나 (0 = 그대로, 1 = 완전히 새로): AI 초안이 쓸 만한지 보는 지표
export function editRatio(draft, final) {
  const w = (t) => new Set(String(t || '').toLowerCase().split(/\s+/).filter(Boolean));
  const a = w(draft); const b = w(final);
  if (!a.size && !b.size) return 0;
  let same = 0; for (const x of a) if (b.has(x)) same++;
  return Math.round((1 - same / new Set([...a, ...b]).size) * 100) / 100;
}
// 마케팅 여정 기록 (내용 없이 숫자만): 게시 방식·걸린 시간·고친 정도·실패 단계
export function journeyOf(p, { via, at }) {
  const ms = Math.max(0, Date.parse(at) - Date.parse(p.at));
  return { via, min: Math.round(ms / 60000), edit: editRatio(p.draft || '', p.caption || '') };
}
export function noteFail(state, id, step, code) {
  return patchPhotoPost(state, id, { fails: [...((state.photoPosts || []).find((p) => p.id === id)?.fails || []), { step, code: String(code || '').slice(0, 30) }].slice(-5) });
}
export function journeyStats(state) {
  const done = (state.photoPosts || []).filter((p) => p.status === 'posted' && p.jr);
  if (!done.length) return null;
  const n = done.length; const direct = done.filter((p) => p.jr.via === 'insta').length;
  const med = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  return { n, direct, minutes: med(done.map((p) => p.jr.min)), edit: med(done.map((p) => p.jr.edit)), fails: (state.photoPosts || []).reduce((a, p) => a + (p.fails || []).length, 0) };
}
