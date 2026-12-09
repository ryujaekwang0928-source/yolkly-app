// 사진 → 게시물 화면: 누구나 찍어 보내고, 사장이 다듬어 올린다.
import { T } from '../i18n.js';
import { esc, hhmm } from '../dom.js';
import { icon } from '../icons.js';
import { activeMember } from './inbox.js';
import { freshPhotoPosts, canMarketing, canPublish } from '../../advisor/photos.js';

// 사진 넣기: [찍기]는 카메라로 바로, [앨범에서]는 미리 찍어 둔 사진 고르기 (같은 흐름으로 이어진다)
const picker = (label, cam) => `<label class="btn small pp-cam-s">${icon(cam ? 'camera' : 'image')} ${label}<input type="file" class="pp-file" accept="image/*"${cam ? ' capture="environment"' : ''} hidden></label>`;
const camBtn = (ctx, label) => `<div class="pp-pick">${picker(label, true)}${picker(T('앨범에서', 'Aus Galerie'), false)}</div>`;

function newSheet(ctx) {
  const n = ctx.ui.ppNew;
  return `<div class="pp-new"><img class="pp-img" src="${esc(n.data)}" alt="${T('찍은 사진', 'Aufgenommenes Foto')}">
    <input class="in" id="pp-note" maxlength="120" value="${esc(n.note || '')}" placeholder="${T('무엇인가요? 예: 오늘의 김치찌개, 새로 구운 빵 (선택)', 'Was ist das? z. B. Tagesgericht, frisches Brot (optional)')}">
    <p class="muted small">${T('메모는 캡션에 그대로 쓰여요. 가격·할인은 사장님이 직접 넣어 주세요.', 'Deine Notiz landet im Text. Preise und Rabatte trägt die Leitung ein.')}</p>
    <div class="row-actions"><button class="btn primary" data-act="pp-save">${canMarketing(ctx.state, activeMember(ctx.state)) ? '게시물 초안 만들기' : T('사장님께 보내기', 'An die Leitung senden')}</button><button class="btn ghost" data-act="pp-cancel">${T('취소', 'Abbrechen')}</button></div></div>`;
}

// 인스타에 바로: 계정이 적혀 있고 올릴 권한이 있을 때. 두 번 눌러야 올라간다 (공개 게시라서)
function instaRow(ctx, p) {
  const s = ctx.state;
  const ig = ctx.ui.insta;
  const h = ctx.ui.web ? (ig && ig.linked ? ig.username : '') : s.settings.insta;
  if (!h) return '';
  const me = activeMember(s);
  if (!canPublish(s, me)) return `<p class="small muted">@${esc(h)} · 준비가 끝나면 사장님이 올려요.</p>`;
  const busy = (ctx.ui.ppBusy || {})[p.id];
  if (busy) return `<div class="pp-insta busy" role="status" aria-live="polite"><span class="spin" aria-hidden="true"></span> ${esc(busy)}</div>`;
  if (ctx.ui.ppConfirm === p.id) return `<div class="pp-insta confirm"><p class="small"><b>@${esc(h)}</b>에 지금 공개로 올라가요. 사진은 4:5로 맞춰요.</p><div class="row-actions"><button class="btn small primary" data-act="pp-insta" data-id="${esc(p.id)}" data-go="1">네, 올리기</button><button class="btn small ghost" data-act="pp-insta-no">취소</button></div></div>`;
  const err = (ctx.ui.ppErr || {})[p.id];
  return `<div class="pp-insta">${err ? `<p class="small"><span class="stag st-late">! ${esc(err)}</span></p>` : ''}<button class="btn primary" data-act="pp-insta" data-id="${esc(p.id)}">${icon('camera')} 인스타에 올리기 <span class="muted small">@${esc(h)}</span></button></div>`;
}

function card(ctx, p) {
  const lang = p.lang || 'de';
  const cap = (ctx.ui.ppCap || {})[p.id] ?? p.caption;
  const warn = (ctx.ui.ppWarn || {})[p.id] || [];
  return `<li class="pp-card">
    <img class="pp-img" data-pp-img="${esc(p.id)}" alt="${esc(p.subject || p.note || '가게 사진')}">
    <p class="small"><b>${esc(p.by || '')}</b> · ${esc(p.at ? hhmm(p.at) : '')}${p.note ? ` · ${esc(p.note)}` : ''}${p.ai ? ' <span class="stag st-doing">AI 초안</span>' : ''}</p>
    ${p.people ? '<p class="small"><span class="stag st-soon">! 사람이나 글씨가 보일 수 있어요. 올리기 전에 확인하세요</span></p>' : ''}
    <div class="seg mini" role="group" aria-label="언어"><button type="button" data-act="pp-lang" data-id="${esc(p.id)}" data-v="de" aria-pressed="${lang === 'de'}">DE</button><button type="button" data-act="pp-lang" data-id="${esc(p.id)}" data-v="ko" aria-pressed="${lang === 'ko'}">KO</button></div>
    <textarea class="in" rows="4" data-pp-cap="${esc(p.id)}" aria-label="캡션">${esc(cap)}</textarea>
    ${warn.length ? `<p class="small">${warn.map((i) => `<span class="stag st-soon">! ${esc(i.msg)}</span>`).join(' ')}</p>` : ''}
    ${instaRow(ctx, p)}
    <div class="row-actions">
      <button class="btn small ${(ctx.ui.web ? ctx.ui.insta && ctx.ui.insta.linked : ctx.state.settings.insta) ? 'ghost' : 'primary'}" data-act="pp-share" data-id="${esc(p.id)}">사진·캡션 내보내기</button>
      ${ctx.ai && ctx.aiImages ? `<button class="btn small ghost" data-act="pp-ai" data-id="${esc(p.id)}">AI로 다시 쓰기</button>` : ''}
    </div>
    <div class="row-actions"><button class="btn small" data-act="pp-done" data-id="${esc(p.id)}">올렸음</button><button class="btn small ghost" data-act="pp-skip" data-id="${esc(p.id)}">안 올림</button></div>
  </li>`;
}

export function photoTile(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return null;
  const me = activeMember(s);
  if (ctx.ui.ppNew) return { id: 'photo', size: 'wide', urgency: 99, html: `<h2 class="tb-h">사진 → 게시물</h2>${newSheet(ctx)}` };
  if (!canMarketing(s, me)) {
    const mine = (s.photoPosts || []).filter((p) => p.by === me.name && p.day === ctx.today);
    return { id: 'photo', size: 'm', urgency: 25,
      html: `<h2 class="tb-h">${T('오늘 사진 한 장', 'Ein Foto für heute')}</h2><p class="muted small">${T('오늘의 메뉴나 갓 만든 것을 찍어 보내 주세요. 사장님이 다듬어 올려요.', 'Fotografiere das Tagesgericht oder etwas frisch Gemachtes. Die Leitung macht daraus einen Post.')}</p>${camBtn(ctx, T('사진 찍어 보내기', 'Foto senden'))}${mine.length ? `<p class="small">${T(`오늘 보낸 사진 ${mine.length}장 ✓`, `Heute gesendet: ${mine.length} ✓`)}</p>` : ''}` };
  }
  const fresh = freshPhotoPosts(s, ctx.today);
  if (!fresh.length) return { id: 'photo', size: 'm', urgency: 20, html: `<h2 class="tb-h">사진 → 게시물</h2><p class="muted small">사진 한 장이면 캡션 초안까지 바로 만들어요. 직원이 보낸 사진도 여기로 와요.</p>${camBtn(ctx, '사진 찍기')}` };
  return { id: 'photo', size: 'wide', urgency: 72,
    html: `<div class="sec-head"><h2>올릴 사진 ${fresh.length}장</h2>${camBtn(ctx, '찍기')}</div>
      <p class="muted small">캡션을 고친 뒤 '내보내기'를 누르면 캡션은 복사되고 사진은 공유 창(또는 저장)으로 가요. 인스타에서 붙여 넣으면 끝.</p>
      <ul class="pp-list">${fresh.map((p) => card(ctx, p)).join('')}</ul>` };
}
