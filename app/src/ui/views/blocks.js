// 시간대별 운영: '지금' 맨 위 블록 카드 + 사장용 '시간대별 운영 설정' 화면
import { esc, hhmm, shopClock } from '../dom.js';
import { shopDay } from '../../core/clock.js';
import { icon } from '../icons.js';
import { T } from '../i18n.js';
import { matchBlock, nextBlock, visibleBlock, itemDone, blockProgress, toMin, PRESET_KINDS, PRESET_LABEL, BLOCK_MODES, BLOCK_TARGETS } from '../../rhythm/blocks.js';
import { staffing } from '../../shifts/plan.js';

const MODE_KO = { routine: '루틴', peak: '피크', closing: '마감' };
const TARGET_KO = { all: '전체', owner: '사장', staff: '직원' };
const LINK_KO = { get temp() { return T('온도 적기', 'Temperatur'); }, get cash() { return T('현금 세기', 'Kasse zählen'); }, get delivery() { return T('납품 받기', 'Lieferung'); }, get stock() { return T('재고 남기기', 'Bestand'); } };
const isOwnerView = (ctx) => (ctx.ui.web ? ctx.ui.web.role === 'owner' : true);
// 가게(베를린) 시각의 분 — 휴대폰 시간대와 무관
export const nowMinutes = (date = new Date()) => { const c = shopClock(date); return c.hour * 60 + c.minute; };

// 지금 블록 (보는 사람 기준으로 거른 것)
export function currentBlock(ctx, minutes = ctx.ui.nowMin ?? nowMinutes()) {
  const s = ctx.state;
  const role = isOwnerView(ctx) ? 'owner' : 'staff';
  const mods = s.settings.enabledModules;
  const b = matchBlock((s.settings.timeBlocks || []).filter((x) => visibleBlock(x, role, mods)), minutes);
  return b ? visibleBlock(b, role, mods) : null;
}

// 피크에 남기는 급한 경고: 엔진이 기록에서 계산한 것만
export function urgentAlerts(ctx) {
  const s = ctx.state; const day = ctx.today;
  const out = [];
  if ((s.team || []).length) {
    const f = staffing(s, day);
    if (f && !f.closed && f.st === 'short') out.push(T(`오늘 인원 모자람: ${f.rows.filter((r) => r.st === 'short').map((r) => `${r.tpl.label} ${r.short}명`).join(' · ')}`, 'Heute zu wenig Personal'));
  }
  const badTemp = (s.hygiene || []).filter((h) => shopDay(h.at) === day && h.ok === false && !h.action);
  if (badTemp.length) out.push(T(`온도 기준 벗어남 ${badTemp.length}건 · 조치를 적어 주세요`, `Temperatur außerhalb: ${badTemp.length}`));
  const outN = Object.values(s.stock || {}).filter((v) => v.qty === 0).length;
  if (outN) out.push(T(`다 떨어진 재료 ${outN}개`, `${outN} Artikel leer`));
  return out;
}

export function blockNow(ctx, { peakCollapsed = false } = {}) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return '';
  const b = currentBlock(ctx);
  const min = ctx.ui.nowMin ?? nowMinutes();
  if (!b) {
    const nx = nextBlock((s.settings.timeBlocks || []).filter((x) => visibleBlock(x, isOwnerView(ctx) ? 'owner' : 'staff', s.settings.enabledModules)), min);
    return nx ? `<section class="band tb-now idle"><p class="ap-k">${T('지금은 영업 시간 밖', 'Außerhalb der Öffnungszeit')}</p><p class="small muted">${T('다음', 'Nächster Block')}: <b>${esc(nx.label)}</b> ${esc(nx.startTime)}</p></section>` : '';
  }
  const pg = blockProgress(s, ctx.today, b);
  const alerts = b.mode === 'peak' ? urgentAlerts(ctx) : [];
  const rows = b.items.map((x) => {
    const d = itemDone(s, ctx.today, b, x);
    const right = d.done
      ? `<span class="tb-done">✓ ${esc(d.by || '')}${d.at ? ` · ${esc(hhmm(d.at))}` : ''}</span>`
      : `${x.linkedAction ? `<button type="button" class="btn small" data-act="tb-link" data-link="${x.linkedAction}">${esc(LINK_KO[x.linkedAction])}</button>` : ''}<button type="button" class="btn small ${x.linkedAction ? 'ghost' : 'primary'}" data-act="tb-check" data-b="${esc(b.id)}" data-i="${esc(x.id)}">${T('완료', 'Erledigt')}</button>`;
    return `<li class="${d.done ? 'done' : ''}"><span class="tb-txt">${esc(x.text)}${x.required ? ` <span class="stag st-soon">${T('필수', 'Pflicht')}</span>` : ''}</span><span class="tb-act">${right}</span></li>`;
  }).join('');
  return `<section class="band tb-now ${b.mode}">
    <div class="sec-head"><p class="ap-k">${esc(MODE_KO[b.mode] && T(MODE_KO[b.mode], b.mode === 'peak' ? 'Stoßzeit' : b.mode === 'closing' ? 'Schließen' : 'Routine'))} · ${esc(b.startTime)}–${esc(b.endTime)}</p>${b.items.length ? `<span class="car-count">${pg.done}/${pg.total}</span>` : ''}</div>
    <h2 class="tb-title">${esc(b.label)}</h2>
    ${alerts.length ? `<ul class="tb-alerts">${alerts.map((a) => `<li>${icon('alert')}<span>${esc(a)}</span></li>`).join('')}</ul>` : ''}
    ${b.items.length ? `<ul class="tb-items">${rows}</ul>` : ''}
    ${peakCollapsed ? `<button type="button" class="link-btn" data-act="peak-open">${T('더 보기', 'Mehr')}</button>` : ''}
  </section>`;
}

// ── 사장: 시간대별 운영 설정 ──
export function blocksView(ctx) {
  const s = ctx.state;
  if (!isOwnerView(ctx)) return `<section class="band"><p class="muted">${T('시간표는 사장님만 바꿀 수 있어요.', 'Nur die Leitung kann den Ablauf ändern.')}</p></section>`;
  const blocks = [...(s.settings.timeBlocks || [])].sort((a, b) => (toMin(a.startTime) ?? 0) - (toMin(b.startTime) ?? 0));
  const preset = s.settings.businessPreset;
  const sel = (attrs, list, labels, v) => `<select class="in" ${attrs}>${list.map((x) => `<option value="${x}"${x === v ? ' selected' : ''}>${esc(labels[x])}</option>`).join('')}</select>`;
  const card = (b) => `<li class="tb-edit" data-block="${esc(b.id)}">
    <div class="tb-row"><input class="in tb-label" data-tb="${esc(b.id)}" data-f="label" value="${esc(b.label)}" maxlength="30" aria-label="시간대 이름">
      <input class="in tb-time" type="time" data-tb="${esc(b.id)}" data-f="startTime" value="${esc(b.startTime)}" aria-label="시작"><span aria-hidden="true">–</span><input class="in tb-time" type="time" data-tb="${esc(b.id)}" data-f="endTime" value="${esc(b.endTime)}" aria-label="끝"></div>
    <div class="tb-row">${sel(`data-tb="${esc(b.id)}" data-f="mode" aria-label="방식"`, BLOCK_MODES, MODE_KO, b.mode)}${sel(`data-tb="${esc(b.id)}" data-f="target" aria-label="보는 사람"`, BLOCK_TARGETS, TARGET_KO, b.target)}</div>
    <ul class="tb-eitems">${b.items.map((x) => `<li><label class="sw"><input type="checkbox" data-ti="${esc(x.id)}" data-tb-of="${esc(b.id)}" data-f="enabled"${x.enabled ? ' checked' : ''} aria-label="켜기"><span></span></label>
      <input class="in" data-ti="${esc(x.id)}" data-tb-of="${esc(b.id)}" data-f="text" value="${esc(x.text)}" maxlength="80">${x.linkedAction ? `<span class="tag">${esc(LINK_KO[x.linkedAction])} 연결</span>` : ''}
      <button type="button" class="icon-btn" data-act="tb-del-item" data-b="${esc(b.id)}" data-i="${esc(x.id)}" aria-label="항목 지우기">${icon('x')}</button></li>`).join('')}</ul>
    <div class="row-actions"><button type="button" class="btn small ghost" data-act="tb-add-item" data-b="${esc(b.id)}">${icon('plus')} 항목 추가</button><button type="button" class="btn small ghost" data-act="tb-del-block" data-b="${esc(b.id)}">시간대 삭제</button></div></li>`;
  return `<section class="band"><h2 class="tb-h">업종 프리셋</h2><p class="muted small">하나만 누르면 하루 시간표가 영업시간(${s.settings.openHour ?? '기본'}시–${s.settings.closeHour ?? '기본'}시)에 맞춰 다시 깔려요. 다듬은 내용은 바뀌니, 눌러도 6초 안에 되돌릴 수 있어요.</p>
      <div class="tb-presets">${PRESET_KINDS.map((k) => `<button type="button" class="btn${k === preset ? ' primary' : ''}" data-act="tb-preset" data-v="${k}" aria-pressed="${k === preset}">${esc(PRESET_LABEL[k])}</button>`).join('')}</div></section>
    <section class="band"><h2 class="tb-h">시간대 <span class="muted small">${blocks.length}개 · 고치면 바로 저장되고 직원 화면에도 반영돼요</span></h2>
      ${blocks.length ? `<ol class="tb-elist">${blocks.map(card).join('')}</ol>` : '<p class="note">시간대가 없어요. 위에서 프리셋을 고르거나 하나 더하세요.</p>'}
      <button type="button" class="btn small" data-act="tb-add-block">${icon('plus')} 시간대 추가</button></section>`;
}
