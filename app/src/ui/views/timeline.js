// '지금' 탭 = 오늘 한 장 (하루 타임라인) — 시안 A
// 하루가 위에서 아래로 흐른다: 지난 시간대는 회색 한 줄로 접히고, 지금 시간대만 크게 열리고, 다음은 점선 한 줄, 그 뒤는 글자 한 줄.
// 기능마다 자기 시각에 붙는다: 오픈 = 바통·날씨·프렙 / 지금 = 할 것 1개·체크리스트 / 마감 = 바통·손익분기·내일 날씨.
// 피크에는 다른 칸이 모두 접히고 [남기기]만 커진다. 계산은 모두 기존 엔진 그대로, 이 파일은 자리만 정한다.
import { esc, koDate } from '../dom.js';
import { timeSaved, hoursMin } from '../../now/now.js';
import { T } from '../i18n.js';
import { blocksFor, matchBlock, blockProgress, itemDone, toMin } from '../../rhythm/blocks.js';
import { blockNow, nowMinutes } from './blocks.js';
import { batonCards } from './baton.js';
import { bepCard } from './countdown.js';
import { coverStaffHtml } from './cover.js';
import { activeMember } from './inbox.js';
import { isOwner, pills, nowOne, nextDecisions, approvalItems, briefCard, answerCard, placeOnboard, holidayNotice, trendsCard, receiptCard, nowView } from './v6.js';

const isOwnerHere = (ctx) => (ctx.ui.web ? ctx.ui.web.role === 'owner' : isOwner(ctx.state));
const endOf = (b) => { const s = toMin(b.startTime); const e = toMin(b.endTime); return e <= s ? e + 1440 : e; };

// 시간대마다 상태: past | now | next | later  (자정을 넘는 마감 블록도 한 줄로)
export function timelineRows(s, role, minutes) {
  const blocks = blocksFor(s.settings.timeBlocks, role).filter((b) => toMin(b.startTime) !== null && toMin(b.endTime) !== null && b.startTime !== b.endTime)
    .sort((a, b) => toMin(a.startTime) - toMin(b.startTime));
  const cur = matchBlock(blocks, minutes);
  // 자정 넘어 마감 중(예: 00:30)이면 오늘의 다른 블록은 모두 지난 것
  const m = cur && minutes < toMin(cur.startTime) ? minutes + 1440 : minutes;
  let nextSet = false;
  return blocks.map((b) => {
    let st;
    if (cur && b.id === cur.id) st = 'now';
    else if (endOf(b) <= m || (cur && toMin(b.startTime) < toMin(cur.startTime))) st = 'past';
    else if (!nextSet) { st = 'next'; nextSet = true; } else st = 'later';
    return { block: b, st };
  });
}

const weekdayKo = (day) => ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'][new Date(`${day}T12:00:00Z`).getUTCDay()];
function weatherShort(ctx) {
  const w = ctx.ui.weather;
  if (!w || w.ok !== true || !w.guide || !Array.isArray(w.guide.days)) return '';
  return w.guide.days.map((d) => `${d.label} ${d.weather.text} ${Math.round(d.weather.tmax)}°C`).join(' · ');
}

function hintOf(b, owner) {
  if (b.mode === 'closing') return owner ? T('현금 · 폐기 · 발주 · 이번 달 방어선 · 내일 날씨', '') : T('마감 체크 · 내일 오픈 조에게 바통', 'Abschluss · Übergabe für morgen');
  if (b.mode === 'peak') return T('화면이 조용해져요 · [남기기]만', 'Die App ist still · nur [Notieren]');
  const n = b.items.length;
  return n ? T(`할 일 ${n}개${b.items[0] ? ` · ${b.items[0].text}` : ''}`, `${n} Aufgaben`) : '';
}

function pastRow(ctx, b) {
  const pg = blockProgress(ctx.state, ctx.today, b);
  const missed = b.items.filter((x) => !itemDone(ctx.state, ctx.today, b, x).done);
  const open = ctx.ui.tlOpen === b.id;
  const line = !pg.total ? T('끝', 'Fertig') : missed.length ? T(`체크 ${pg.done}/${pg.total}`, `${pg.done}/${pg.total} erledigt`) : T(`끝 · 체크 ${pg.done}/${pg.total}`, `Fertig · ${pg.done}/${pg.total}`);
  return `<li class="day past"><span class="day-t">${esc(b.startTime)}</span><div class="day-b">
    <p class="day-l"><b>${esc(b.label)}</b> · ${esc(line)}${missed.length ? ` <button type="button" class="day-miss-btn" data-act="tl-open" data-b="${esc(b.id)}" aria-expanded="${open}">${T(`빠진 것 ${missed.length}개`, `${missed.length} offen`)}</button>` : ''}</p>
    ${open ? `<ul class="day-miss">${missed.map((x) => `<li><span>${esc(x.text)}</span><button type="button" class="btn small" data-act="tb-check" data-b="${esc(b.id)}" data-i="${esc(x.id)}">${T('지금 했어요', 'Jetzt erledigt')}</button></li>`).join('')}</ul>` : ''}
  </div></li>`;
}

function laterRow(b, st, owner) {
  const hint = hintOf(b, owner);
  return `<li class="day ${st}"><span class="day-t">${esc(b.startTime)}</span><div class="day-b"><p class="day-l">${st === 'next' ? `<span class="day-next">${T('다음', 'Als Nächstes')}</span> ` : ''}<b>${esc(b.label)}</b></p>${hint ? `<p class="day-h">${esc(hint)}</p>` : ''}</div></li>`;
}

// 지금 칸의 내용 (사장/직원)
function nowContent(ctx, b, { peak, owner, minutes }) {
  const me = activeMember(ctx.state);
  if (peak) return `${owner ? '' : coverStaffHtml(ctx, me.id)}${blockNow(ctx, { peakCollapsed: true })}`;
  if (!owner) return `${coverStaffHtml(ctx, me.id)}${batonCards(ctx, minutes)}${blockNow(ctx)}${nowView(ctx, { inTimeline: true })}`;
  const items = approvalItems(ctx);
  // 마감: 실제 마감 순서대로 (체크리스트 → 이번 달 방어선 → 내일 조에게 바통 → 남은 결정)
  if (b && b.mode === 'closing') return `${blockNow(ctx)}${bepCard(ctx)}${batonCards(ctx, minutes)}<section class="band">${nowOne(ctx, items, { skipRitual: true, blockPeak: true })}</section>${nextDecisions(items)}`;
  return `<section class="band">${nowOne(ctx, items, { skipRitual: true, blockPeak: true })}</section>${batonCards(ctx, minutes)}${b ? blockNow(ctx) : ''}${nextDecisions(items)}${briefCard(ctx)}`;
}

// 이번 주 아낀 시간 (사장): 앱에서 일을 끝낼 때마다 +n분이 잠깐 보인다
function savedChip(ctx) {
  const m = timeSaved(ctx.state, ctx.today).minutes;
  if (!m) return '';
  const bump = ctx.ui.savedBump || 0;
  return `<a class="sv-chip${bump ? ' bump' : ''}" href="#shop" aria-label="${T(`이번 주 아낀 시간 ${hoursMin(m)}`, '')}">${T('이번 주', 'Woche')} <b>${esc(hoursMin(m))}</b> ${T('아낌', 'gespart')}${bump ? ` <i>+${bump}분</i>` : ''}</a>`;
}

export function timelineView(ctx, { minutes = ctx.ui.nowMin ?? nowMinutes() } = {}) {
  const s = ctx.state;
  const owner = isOwnerHere(ctx);
  const rows = timelineRows(s, owner ? 'owner' : 'staff', minutes);
  const cur = rows.find((r) => r.st === 'now');
  const peak = Boolean(cur && cur.block.mode === 'peak' && ctx.ui.peakOpen !== cur.block.id);
  const wx = weatherShort(ctx);
  const busy = ctx.ui.ibBusy ? `<div class="ib-busy" role="status"><span class="spin" aria-hidden="true"></span>${esc(ctx.ui.ibBusy.text)}<button class="btn small ghost" data-act="ib-stop">${T('그만', 'Stopp')}</button></div>` : '';
  const head = `<header class="day-head"><div class="day-date"><h2>${esc(koDate(ctx.today, false))} ${esc(weekdayKo(ctx.today))}</h2>${owner ? savedChip(ctx) : ''}</div>
    ${owner ? pills(ctx) : ''}${wx ? `<p class="day-wx">${esc(wx)}</p>` : ''}</header>`;
  // 직원 안내(휴일·작업 중 표시)는 지금 칸 안의 직원 화면이 이미 그린다
  // 지금 바로 할 안내만 위에, 며칠 뒤 공휴일 안내는 타임라인 아래에
  const notices = owner ? `${placeOnboard(ctx)}${peak ? '' : answerCard(ctx)}` : '';
  // 영업 시간 밖: 시작 전이면 맨 위, 끝난 뒤면 맨 아래에 '지금' 칸
  const outside = !cur && rows.length;
  const before = outside && rows.every((r) => r.st !== 'past');
  const nowBox = (b, title) => `<li class="day now${peak ? ' peak' : ''}"><span class="day-t">${T('지금', 'Jetzt')}</span><div class="day-b">${title ? `<p class="day-l"><b>${esc(title)}</b></p>` : ''}${nowContent(ctx, b, { peak, owner, minutes })}</div></li>`;
  const list = rows.map((r) => {
    if (r.st === 'now') return nowBox(r.block, '');
    if (r.st === 'past') return pastRow(ctx, r.block);
    return peak ? `<li class="day later"><span class="day-t">${esc(r.block.startTime)}</span><div class="day-b"><p class="day-l">${esc(r.block.label)}</p></div></li>` : laterRow(r.block, r.st, owner);
  });
  if (outside && before) list.unshift(nowBox(null, T('영업 전', 'Vor dem Öffnen')));
  if (outside && !before) list.push(`${nowBox(null, T('오늘 영업 끝', 'Feierabend'))}${owner ? `<li class="day now-extra"><span class="day-t"></span><div class="day-b">${bepCard(ctx)}</div></li>` : ''}`);
  if (!rows.length) list.push(nowBox(null, ''));
  const extra = peak ? '' : owner ? `${holidayNotice(ctx)}${trendsCard(ctx)}${receiptCard(ctx)}` : holidayNotice(ctx);
  return `${busy}${head}${notices}<ol class="day-list" aria-label="${T('오늘 하루', 'Heute')}">${list.join('')}</ol>${extra}`;
}
