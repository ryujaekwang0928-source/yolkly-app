import { canMarketing } from '../../advisor/photos.js';
// 손님 쪽 두 타일: 리뷰 답글 · 이번 주 게시물 15분.
// 둘 다 '초안 → 복사 → 사람이 플랫폼에 붙임'. 직접 올리지 않는다(서버·계정 연동 없음).
import { esc, koDate, localDay } from '../dom.js';
import { PLATFORMS, THEMES, draftReply, reviewStats } from '../../advisor/reviews.js';
import { postCandidates, captionDraft, postedThisWeek, weekKey } from '../../advisor/marketing.js';
import { activeMember } from './inbox.js';

const stars = (n) => (n ? `<span class="rv-st" aria-label="${n}점">${'★'.repeat(n)}<i>${'★'.repeat(5 - n)}</i></span>` : '<span class="muted small">별점 모름</span>');

// 인박스 초안 카드 안쪽 (kind = review)
export function reviewDraftBody(ev) {
  const rates = [1, 2, 3, 4, 5].map((n) => `<button type="button" data-ib-rate="${n}" data-ev="${ev.id}" aria-pressed="${ev.rating === n}">${n}</button>`).join('');
  const plats = Object.entries(PLATFORMS).map(([k, v]) => `<option value="${k}"${ev.platform === k ? ' selected' : ''}>${esc(v)}</option>`).join('');
  return `<textarea class="in" id="ib-${ev.id}-text" data-ib="text" data-ev="${ev.id}" rows="4" aria-label="리뷰 글">${esc(ev.text)}</textarea>
    <div class="ib-row"><div class="seg rv-rate" role="group" aria-label="별점">${rates}</div>
    <select class="in" data-ib="platform" data-ev="${ev.id}" aria-label="어디 리뷰">${plats}</select></div>
    <p class="muted small">확인하면 홈의 '손님 리뷰'에 답글 초안이 생깁니다.</p>`;
}

export function reviewsTile(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return null;
  const me = activeMember(s);
  if (!canMarketing(s, me)) return null;
  const st = reviewStats(s, ctx.today);
  const open = (s.guestReviews || []).filter((x) => x.status === 'new')
    .sort((a, b) => (a.rating ?? 3) - (b.rating ?? 3)).slice(0, 3);
  const stat = st.n ? `<p class="muted small">최근 30일 ${st.n}건${st.avg !== null ? ` · 평균 ${st.avg.toFixed(1)}점` : ''}${st.complaints.length ? ` · 낮은 점수에 자주 나온 말: <b>${st.complaints.map((c) => `${esc(c.label)} ${c.n}번`).join(', ')}</b>` : ''}</p>` : '';
  const toIdea = st.complaints.length ? `<button type="button" class="link-btn" data-act="rv-idea" data-theme="${esc(st.complaints[0].theme)}">'${esc(st.complaints[0].label)}' 팀 아이디어로 묻기</button>` : '';
  if (!open.length) {
    if (!st.n) return { id: 'reviews', size: 'm', urgency: 20, html: `<h2 class="tb-h">손님 리뷰</h2><p class="muted small">구글·배달앱 리뷰를 복사해서 [남기기]에 <b>리뷰:</b> 로 붙여 넣으면 답글 초안을 만들어 드려요.</p>` };
    return { id: 'reviews', size: 'm', urgency: 25, html: `<h2 class="tb-h">손님 리뷰</h2><p class="small">답할 리뷰 없음 ✓</p>${stat}${toIdea}` };
  }
  const card = (r) => {
    const typed = (ctx.ui.rvReply || {})[r.id];
    const draft = typed !== undefined ? typed : r.reply || draftReply(r, s.profile);
    return `<li class="rvc${r.rating !== null && r.rating <= 2 ? ' low' : ''}">
      <p class="small">${stars(r.rating)} · ${esc(PLATFORMS[r.platform] || '')} · ${esc(koDate(localDay(r.at), false))}${(r.themes || []).length ? ` · ${r.themes.map((t) => `<span class="tag">${esc(THEMES[t] ? THEMES[t].label : t)}</span>`).join(' ')}` : ''}</p>
      <p class="rv-txt">“${esc(r.text.length > 220 ? `${r.text.slice(0, 220)}…` : r.text)}”</p>
      <label class="field"><span>답글 초안 <span class="muted">고쳐서 쓰세요</span></span>
      <textarea class="in" id="rvr-${r.id}" data-rv-reply="${r.id}" rows="4">${esc(draft)}</textarea></label>
      ${((ctx.ui.rvWarn || {})[r.id] || []).length ? `<p class="small">${ctx.ui.rvWarn[r.id].map((i) => `<span class="stag st-soon">! ${esc(i.msg)}</span>`).join(' ')}</p>` : ''}
      <div class="row-actions">
        ${ctx.ai ? `<button class="btn small ghost" data-act="rv-ai" data-id="${r.id}">AI로 다듬기</button>` : ''}
        <button class="btn small" data-act="rv-copy" data-id="${r.id}">복사</button>
        <button class="btn small primary" data-act="rv-done" data-id="${r.id}">답글 달았음</button>
        <button class="btn small ghost" data-act="rv-skip" data-id="${r.id}">안 달기</button>
      </div></li>`;
  };
  return {
    id: 'reviews', size: 'wide', urgency: st.openLow ? 80 : 55,
    html: `<div class="sec-head"><h2>손님 리뷰</h2><span class="car-count">${st.open}건 답 기다림</span></div>
      ${st.openLow ? `<p class="small"><span class="stag st-late">! 낮은 점수 ${st.openLow}건</span> 먼저 답하면 좋아요.</p>` : ''}
      <ul class="idl">${open.map(card).join('')}</ul>${stat}${toIdea}
      <p class="muted small">복사해서 구글·배달앱 리뷰 화면에 붙여 넣으세요. 보상·환불은 초안에 넣지 않습니다.</p>`,
  };
}

export function marketingTile(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return null;
  if (!canMarketing(s, activeMember(s))) return null;
  if (postedThisWeek(s, ctx.today)) {
    const p = (s.posts || []).filter((x) => x.week === weekKey(ctx.today)).pop();
    return { id: 'post', size: 'm', urgency: 10, html: `<h2 class="tb-h">이번 주 게시물</h2><p class="small">${p.status === 'skipped' ? '이번 주는 건너뜀' : '올림 ✓'} <span class="muted">· 다음 주 월요일에 다시 골라 드려요</span></p>` };
  }
  const cands = postCandidates(s, ctx.today);
  const lang = ctx.ui.postLang || 'de';
  const dow = (new Date(`${ctx.today}T00:00:00Z`).getUTCDay() + 6) % 7;
  if (!cands.length) {
    return { id: 'post', size: 'm', urgency: 15, html: `<h2 class="tb-h">이번 주 게시물 · 15분</h2><p class="muted small">올릴 거리를 아직 못 찾았어요. 메뉴 원가, 재고, 아이디어, 리뷰가 쌓이면 여기서 골라 드려요.</p><button class="btn small ghost" data-act="post-skip">이번 주 건너뛰기</button>` };
  }
  const card = (c) => {
    const k = `pc-${c.key.replace(/[^a-z0-9-]/gi, '_')}`;
    const cap = (ctx.ui.postCap || {})[c.key] || captionDraft(c, s, lang);
    return `<li class="poc">
      <p class="poc-t"><b>${esc(c.title)}</b></p>
      <p class="muted small">왜: ${esc(c.why)}</p>
      <p class="small">📷 ${esc(c.photo)}</p>
      <textarea class="in" id="${k}" data-post-cap="${esc(c.key)}" rows="4" aria-label="캡션">${esc(cap)}</textarea>
      ${((ctx.ui.postWarn || {})[c.key] || []).length ? `<p class="small">${ctx.ui.postWarn[c.key].map((i) => `<span class="stag st-soon">! ${esc(i.msg)}</span>`).join(' ')}</p>` : ''}
      <div class="row-actions">
        ${ctx.ai ? `<button class="btn small ghost" data-act="post-ai" data-key="${esc(c.key)}">AI로 다듬기</button>` : ''}
        <button class="btn small" data-act="post-copy" data-key="${esc(c.key)}">캡션 복사</button>
        <button class="btn small primary" data-act="post-done" data-key="${esc(c.key)}">올렸음</button>
      </div></li>`;
  };
  return {
    id: 'post', size: 'wide', urgency: dow >= 3 ? 62 : 42,
    html: `<div class="sec-head"><h2>이번 주 게시물 · 15분</h2><div class="seg mini" role="group" aria-label="언어"><button type="button" data-act="post-lang" data-v="de" aria-pressed="${lang === 'de'}">DE</button><button type="button" data-act="post-lang" data-v="ko" aria-pressed="${lang === 'ko'}">KO</button></div></div>
      <p class="muted small">가게 기록에서 골랐어요. 사진 한 장 찍고, 캡션 복사해서 올리면 끝.</p>
      <ul class="idl">${cands.map(card).join('')}</ul>
      <button class="btn small ghost" data-act="post-skip">이번 주 건너뛰기</button>`,
  };
}
