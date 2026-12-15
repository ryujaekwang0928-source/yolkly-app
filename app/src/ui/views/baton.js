// 바통 터치 카드: '지금' 맨 위에 [어제 마감 바통 터치](아침) · [오늘 마감 요약](마감 블록부터). 확인을 누르면 접힌다.
// 숫자는 모두 advisor/baton.js(엔진)에서. 직원 카드에는 점수·지적·돈·다른 사람 사유가 없다.
import { esc } from '../dom.js';
import { icon } from '../icons.js';
import { T } from '../i18n.js';
import { formatEuro, formatPct } from '../../core/money.js';
import { closingFeedback, openingBriefing, openingBlock } from '../../advisor/baton.js';
import { toMin } from '../../rhythm/blocks.js';
import { nowMinutes } from './blocks.js';
import { canHere, betaHides } from '../../core/plan.js';

// 날씨·프렙 가이드 (서버가 사장/직원에 맞춰 만든 줄만 그린다). 날씨를 못 받았으면 아무것도 그리지 않는다.
export function weatherHtml(ctx, role, { only = '' } = {}) {
  const w = ctx.ui.weather;
  if (!canHere(ctx, 'prepGuide')) return '';
  if (!w || w.ok !== true || !w.guide || !Array.isArray(w.guide.days)) return '';
  const days = w.guide.days.filter((d) => !only || d.label === only);
  if (!days.length) return '';
  const owner = role === 'owner' && w.guide.audience === 'owner';
  const order = owner && days.some((d) => d.status === 'pattern' && d.action === 'more') ? ' <a class="link-btn" href="#approve">발주 제안 보기</a>' : '';
  const watch = !owner ? days.flatMap((d) => d.watch || []) : [];
  return `<div class="bt-wx"><p class="ap-k">${icon('alert')} ${T('날씨 · 프렙 가이드', 'Wetter · Vorbereitung')}</p><ul class="bt-facts">${days.map((d) => `<li class="${d.status === 'pattern' && d.action !== 'keep' ? 'warn' : ''}"><span>${esc(d.line)}</span></li>`).join('')}</ul>
    ${watch.length ? `<p class="small">${T('오늘 주의할 재료', 'Heute im Blick')}: ${watch.map((x) => `<span class="stag ${x.kind === 'out' ? 'st-soon' : 'st-idle'}">${esc(x.name)} ${x.kind === 'out' ? T('품절 주의', 'wird knapp') : T('폐기 주의', 'oft Abfall')}</span>`).join(' ')}</p>` : ''}
    <p class="small muted">${esc(w.source || 'Open-Meteo')} · ${owner ? '같은 요일·같은 날씨였던 날을 엔진이 비교 (AI 미사용) · 발주는 사장이 확인 후 직접 보내요' : T('같은 요일·날씨였던 날 기록으로 계산', 'aus früheren Tagen mit gleichem Wetter')}${order}</p></div>`;
}

const KIND_IC = { out: '⛔', equip: '🔧', note: '•' };
const noteList = (notes) => `<ul class="bt-notes">${notes.map((n) => `<li class="bt-${n.kind}"><span aria-hidden="true">${KIND_IC[n.kind] || '•'}</span><span>${esc(n.text)}</span><span class="muted small">${esc(n.by)}</span></li>`).join('')}</ul>`;
const viewerOf = (ctx) => {
  const s = ctx.state;
  const role = ctx.ui.web ? ctx.ui.web.role : ((s.team || []).find((m) => m.id === s.settings.activeMember) || {}).role || 'owner';
  const me = (s.team || []).find((m) => m.id === s.settings.activeMember) || {};
  return { role: role === 'owner' ? 'owner' : 'staff', name: me.name || '' };
};

export function batonWindows(ctx, minutes) {
  const s = ctx.state;
  const v = viewerOf(ctx);
  const ob = openingBlock(s, v.role);
  const closing = (s.settings.timeBlocks || []).filter((b) => b.mode === 'closing' && (b.target === 'all' || b.target === v.role)).sort((a, b) => toMin(b.startTime) - toMin(a.startTime))[0];
  const morning = ob ? minutes < toMin(ob.endTime) && minutes >= toMin(ob.startTime) - 180 : minutes < 12 * 60;
  const evening = closing ? minutes >= toMin(closing.startTime) : minutes >= 20 * 60;
  return { morning, evening, viewer: v };
}

function openingCard(ctx, b, v, acked) {
  const head = `<p class="ap-k">${T('어제 마감 바통 터치', 'Übergabe von gestern')}${b.baton.notes.length ? ` · ${b.baton.notes.length}` : ''}</p>`;
  if (acked) return `<section class="band bt-card folded">${head}<button type="button" class="link-btn" data-act="bt-reopen" data-card="open">${T('다시 보기', 'Nochmal ansehen')}</button></section>`;
  const notes = b.baton.notes.length ? noteList(b.baton.notes) : `<p class="small muted">${T('어제 마감 조가 남긴 메모가 없어요.', 'Gestern wurde nichts hinterlassen.')}</p>`;
  const list = b.checklist.length ? `<p class="small"><b>${esc(b.block ? `${b.block.label} ${b.block.startTime}` : T('오픈', 'Öffnen'))}</b> ${T('꼭 할 일', 'Pflicht')}</p><ul class="bt-check">${b.checklist.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>` : '';
  let owner = '';
  if (v.role === 'owner') {
    const due = b.due.length ? `<li>${icon('tax')}<span>${T('오늘 기한', '')}: ${b.due.map((x) => esc(`${x.title}${x.late ? ' (지남)' : ''}`)).join(', ')}</span></li>` : '';
    const ord = b.orders.length ? `<li>${icon('order')}<span>발주 제안 ${b.orders.length}개: ${esc(b.orders.slice(0, 4).join(', '))}</span></li>` : '';
    const sh = b.shift.length || b.openSlots ? `<li>${icon('shifts')}<span>근무 변동: ${esc(b.shift.map((x) => (x.kind === 'leave' ? `${x.from} 휴가` : x.kind === 'sick' ? `${x.from} 결근` : `${x.from} → ${x.to || '?'}${x.status === 'approved' ? '' : ' (결정 전)'}`)).join(', '))}${b.openSlots ? `${b.shift.length ? ' · ' : ''}빈 근무 ${b.openSlots}개` : ''}</span></li>` : '';
    const lines = due + ord + sh;
    const ai = ctx.ui.obAi;
    owner = `${lines ? `<ul class="bt-facts">${lines}</ul>` : '<p class="small muted">오늘 기한·발주 제안·근무 변동이 없어요.</p>'}
      ${ai ? `<p class="bt-ai">${esc(ai.text)}</p>${ai.unverified && ai.unverified.length ? `<p class="small"><span class="stag st-soon">! 가게 숫자에 없는 값: ${esc(ai.unverified.join(', '))}</span></p>` : ''}` : ''}`;
  }
  const layout = b.layout && !betaHides(ctx, 'floorMap') ? `<p class="bt-layout">${icon('h_floor')}<span>${esc(T(b.layout.text, `Einrichtung / Laufwege geändert (${b.layout.presetName}). Bitte die 3D-Karte ansehen.`))} <a href="#floor">${T('3D 지도 열기', '3D-Karte öffnen')}</a></span></p>` : '';
  return `<section class="band bt-card">${head}${layout}${weatherHtml(ctx, v.role)}${owner}${notes}${list}
    <div class="row-actions"><button type="button" class="btn primary" data-act="bt-ack" data-card="open">${T('확인했어요', 'Gelesen')}</button>${v.role === 'owner' && ctx.ai && !ctx.ui.obAi ? '<button type="button" class="btn ghost" data-act="ob-ai">AI로 한 문단 요약</button>' : ''}</div></section>`;
}

function closingCard(ctx, f, v, acked) {
  const head = `<p class="ap-k">${T('오늘 마감 요약 · 바통 터치', 'Heute zum Schluss · Übergabe')}</p>`;
  if (acked) return `<section class="band bt-card folded">${head}<button type="button" class="link-btn" data-act="bt-reopen" data-card="close">${T('다시 보기', 'Nochmal ansehen')}</button></section>`;
  const input = `<label class="field"><span>${T('내일 오픈 조에게 한마디', 'Für die Frühschicht morgen')}</span><textarea class="in" id="ho-text" rows="2" maxlength="400" placeholder="${T('예: 얼음기계 물 샘, 바질 품절', 'z. B. Eismaschine tropft, Basilikum aus')}"></textarea></label><button type="button" class="btn small" data-act="ho-add">${T('바통 남기기', 'Übergabe speichern')}</button>`;
  if (f.audience === 'staff') {
    const mine = [...f.notes.map((n) => ({ text: n.text, kind: n.kind })), ...f.stock.map((x) => ({ text: `${x.name} ${x.qty === 0 ? T('다 떨어짐', 'leer') : `${String(x.qty).replace('.', ',')} ${x.unit}`}`, kind: x.qty === 0 ? 'out' : 'note' }))];
    return `<section class="band bt-card">${head}
      <p class="bt-ok">${mine.length ? T(`오늘 남긴 ${mine.length}개가 내일 오픈 조에게 잘 전달됐어요. 수고 많았어요!`, `${mine.length} Einträge gehen an die Frühschicht. Danke für heute!`) : T('오늘도 수고 많았어요. 내일 오픈 조에게 남길 말이 있으면 적어 주세요.', 'Danke für heute! Gibt es etwas für die Frühschicht?')}</p>
      ${mine.length ? noteList(mine.map((x) => ({ ...x, by: '' }))) : ''}${input}
      <div class="row-actions"><button type="button" class="btn ghost" data-act="bt-ack" data-card="close">${T('확인했어요', 'Gelesen')}</button></div></section>`;
  }
  const cash = f.cash ? `현금 ${formatEuro(f.cash.countedCents)}${f.cash.zCents !== null ? ` · Z-Bon ${formatEuro(f.cash.zCents)}` : ''}` : '아직 현금 기록 없음';
  const warn = [
    f.costWarnings.length ? `원가율 경고선(${formatPct(f.costLimit)}) 넘은 메뉴 ${f.costWarnings.length}개: ${f.costWarnings.slice(0, 3).map((x) => `${x.name} ${formatPct(x.ratio)}`).join(', ')}` : '',
    f.tempOut ? `온도 기준 벗어남 ${f.tempOut}건` : '',
  ].filter(Boolean);
  return `<section class="band bt-card">${head}
    <ul class="bt-facts"><li>${icon('money')}<span>${esc(cash)}</span></li>${warn.map((w) => `<li class="warn">${icon('alert')}<span>${esc(w)}</span></li>`).join('')}${warn.length ? '' : `<li>${icon('verify')}<span>원가율·온도 예외 없음</span></li>`}
      <li>${icon('now')}<span>승인 대기 ${f.pending}건</span></li>${f.notes.length ? `<li>${icon('mic')}<span>내일 오픈 조 바통 메모 ${f.notes.length}개</span></li>` : ''}</ul>
    ${weatherHtml(ctx, 'owner', { only: '내일' })}
    ${input}
    <div class="row-actions">${f.pending ? `<a class="btn primary" href="#approve">승인 ${f.pending}건 한 번에 결재</a>` : ''}<button type="button" class="btn ghost" data-act="bt-ack" data-card="close">확인했어요</button></div></section>`;
}

export function batonCards(ctx, minutes = ctx.ui.nowMin ?? nowMinutes()) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return '';
  const w = batonWindows(ctx, minutes);
  const acks = ctx.ui.acks || {};
  const key = (c) => `${ctx.today}|${c}`;
  let out = '';
  if (w.morning) out += openingCard(ctx, openingBriefing(s, ctx.today, w.viewer), w.viewer, Boolean(acks[key('open')]));
  if (w.evening) out += closingCard(ctx, closingFeedback(s, ctx.today, w.viewer), w.viewer, Boolean(acks[key('close')]));
  return out;
}
