// 마케팅: 사진 → 게시물 · 이번 주 게시물 · 손님 리뷰 · 채널(인스타·메신저)
// 바깥으로 나가는 건 모두 사장 버튼으로만. 채널 연결은 정직하게 '준비 중'을 보인다.
import { esc } from '../dom.js';
import { icon } from '../icons.js';
import { activeMember } from './inbox.js';
import { photoTile } from './photos.js';
import { reviewsTile, marketingTile } from './guest.js';
import { freshPhotoPosts, canMarketing, marketingLeads, journeyStats } from '../../advisor/photos.js';
import { reviewStats } from '../../advisor/reviews.js';
import { postedThisWeek } from '../../advisor/marketing.js';

const sec = (t) => (t ? `<section class="band mk-sec">${t.html}</section>` : '');

function delegation(ctx) {
  const s = ctx.state;
  const leads = marketingLeads(s);
  const owner = activeMember(s).role === 'owner';
  const mode = s.settings.mkPost;
  return `<div class="mk-ch"><p><b>맡기기</b> ${leads.length ? `<span class="muted">담당: ${leads.map((m) => esc(m.name)).join(', ')}</span>` : '<span class="muted">담당 없음 · 설정 → 함께 일하는 사람에서 지정</span>'}</p>
    ${owner ? `<div class="seg" role="group" aria-label="올리는 사람"><button type="button" data-act="mk-mode" data-v="owner" aria-pressed="${mode === 'owner'}">담당이 준비 · 사장이 올림</button><button type="button" data-act="mk-mode" data-v="delegate" aria-pressed="${mode === 'delegate'}" ${leads.length ? '' : 'disabled'}>담당이 직접 올림</button></div>` : `<p class="small">${mode === 'delegate' ? '담당이 직접 올려요.' : '담당이 준비하고 사장님이 올려요.'}</p>`}
    <p class="muted small">${mode === 'delegate' ? '담당 직원이 자기 계정에 가게 인스타를 연결하면 직접 올릴 수 있어요. 누가 언제 올렸는지는 기록에 남아요. 담당을 빼면 인스타 쪽 연결도 꼭 끊어 주세요.' : '담당 직원이 캡션·리뷰 답글을 다 만들어 두면, 사장님은 확인하고 올리기만 하면 돼요.'}</p></div>`;
}

function journeyLine(ctx) {
  const j = journeyStats(ctx.state);
  if (!j || activeMember(ctx.state).role !== 'owner') return '';
  return `<p class="small muted">기록: 올린 게시물 ${j.n}개 · 바로 올림 ${j.direct} · 사진부터 게시까지 보통 ${j.minutes}분 · 캡션 고친 정도 ${Math.round(j.edit * 100)}%${j.fails ? ` · 실패 ${j.fails}번` : ''}</p>`;
}

// 웹앱: 가게 인스타 계정을 우리 서버에 직접 연결 (Windsor·Cloudinary 없이)
function igLink(ctx, owner) {
  const ig = ctx.ui.insta || {};
  if (!ig.ready) return '<p class="small"><span class="stag st-idle">준비 중</span> 인스타 앱 등록(Meta)이 끝나면 여기서 [인스타 연결하기]가 켜져요.</p>';
  if (ig.linked) {
    const until = String(ig.expiresAt || '').slice(0, 10);
    const off = !owner ? '' : ctx.ui.igUnlink
      ? `<div class="row-actions"><span class="small">정말 끊을까요? 바로 올리기가 멈춰요.</span><button class="btn small" data-act="insta-unlink" data-go="1">끊기</button><button class="btn small ghost" data-act="insta-unlink-no">취소</button></div>`
      : '<button class="btn small ghost" data-act="insta-unlink">연결 끊기</button>';
    return `<p class="small"><span class="stag st-done">연결됨</span> <b>@${esc(ig.username)}</b> · 사진 카드의 [인스타에 올리기]로 바로 게시${until ? ` <span class="muted">· 연결 유지 ${esc(until)}까지 (자동 연장)</span>` : ''}</p>${off}`;
  }
  if (!owner) return '<p class="small"><span class="stag st-idle">대기</span> 사장님이 인스타 계정을 연결하면 바로 올릴 수 있어요.</p>';
  return `<p class="small">가게 인스타(비즈니스·크리에이터 계정)를 한 번 연결하면, 사진 카드에서 두 번 눌러 바로 올라가요. 비밀번호는 인스타 화면에만 넣고, 우리는 보지 않아요.</p>
    <button class="btn primary" data-act="insta-connect">인스타 연결하기</button>`;
}

function channels(ctx) {
  const st = ctx.state.settings;
  const owner = activeMember(ctx.state).role === 'owner';
  return `<section class="band mk-sec"><h2 class="tb-h">채널 · 맡기기</h2>${delegation(ctx)}
    <div class="mk-ch"><p><b>인스타그램</b> ${st.insta ? `<span class="muted">@${esc(st.insta)}</span>` : ''}</p>
      ${owner ? `<label class="field"><span>가게 계정 이름</span><input class="in" data-mk="insta" value="${esc(st.insta)}" placeholder="예: hana.kitchen.leipzig" maxlength="31" autocomplete="off"></label>
      <label class="chk"><input type="checkbox" data-mk="instaPro" ${st.instaPro ? 'checked' : ''}> 비즈니스(프로페셔널) 계정으로 바꿨어요 <span class="muted small">· 인스타 설정 → 계정 유형, 무료</span></label>` : ''}
      ${ctx.ui.web ? igLink(ctx, owner) : `<p class="small"><span class="stag st-doing">시험 중</span> [인스타에 올리기] 한 번으로 바로 게시. claude.ai에 <b>Windsor.ai for Social Media</b>(게시)와 <b>Cloudinary</b>(사진을 몇 초만 공개 주소로)가 연결돼 있어야 해요.</p>`}
      <p class="small"><span class="stag st-idle">대신</span> 연결이 없으면 [내보내기] → 캡션 복사 + 사진 저장 → 인스타에서 붙여 넣기</p>
      ${journeyLine(ctx)}</div>
    <div class="mk-ch"><p><b>구글 리뷰 · 배달앱 리뷰</b></p>
      <p class="small"><span class="stag st-doing">지금</span> 리뷰를 복사해 기록창에 <b>리뷰:</b> 로 붙여 넣으면 답글 초안이 생겨요.</p></div>
    <div class="mk-ch"><p><b>메신저 (WhatsApp · 인스타 DM)</b></p>
      <p class="small"><span class="stag st-idle">계획</span> 예약·문의 메시지 답장 초안. 손님 개인 정보가 오가서 인스타 연결 뒤에 설계합니다.</p></div>
  </section>`;
}

export function marketingView(ctx) {
  const s = ctx.state;
  const me = activeMember(s);
  const head = `<header class="page-h"><h1>${icon('marketing')} 마케팅</h1></header>`;
  if (!canMarketing(s, me)) return `${head}${sec(photoTile(ctx))}<p class="muted small">리뷰 답글과 게시는 사장님${marketingLeads(s).length ? '이나 마케팅 담당' : ''}이 해요. 사진은 언제든 보내 주세요.</p>`;
  return `${head}${sec(photoTile(ctx))}${sec(marketingTile(ctx))}${sec(reviewsTile(ctx))}${channels(ctx)}`;
}

// 홈: 사장에게는 마케팅 한 칸으로 모아서 (찍는 중이거나 올릴 사진이 있으면 사진 칸을 그대로)
export function marketingHomeTile(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return null;
  const me = activeMember(s);
  if (!canMarketing(s, me) || ctx.ui.ppNew) return photoTile(ctx);
  const fresh = freshPhotoPosts(s, ctx.today).length;
  const rv = reviewStats(s, ctx.today);
  const posted = postedThisWeek(s, ctx.today);
  const bits = [fresh ? `<b>올릴 사진 ${fresh}</b>` : '', rv.open ? `<b>답할 리뷰 ${rv.open}</b>${rv.openLow ? ' <span class="stag st-late">! 낮은 점수</span>' : ''}` : '', posted ? '이번 주 게시물 ✓' : '이번 주 게시물 아직'].filter(Boolean);
  return { id: 'marketing', size: fresh || rv.openLow ? 'wide' : 'm', urgency: rv.openLow ? 80 : fresh ? 72 : rv.open ? 55 : 22,
    html: `<a class="tile-link" href="#marketing"><h2 class="tb-h">${icon('marketing')} 마케팅</h2><p class="small">${bits.join(' · ')}</p><p class="muted small">사진 게시물 · 리뷰 · 인스타 ›</p></a>
      <div class="pp-pick"><label class="btn small pp-cam-s">${icon('camera')} 사진 찍기<input type="file" class="pp-file" accept="image/*" capture="environment" hidden></label><label class="btn small pp-cam-s">${icon('image')} 앨범에서<input type="file" class="pp-file" accept="image/*" hidden></label></div>` };
}
