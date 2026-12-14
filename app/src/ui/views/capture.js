// 무타자 입력 버튼: [찍기] [말하기]. 서버가 쓸 수 있다고 한 것만 보인다 (AI 키·음성 인식이 없으면 감춤).
import { esc } from '../dom.js';
import { icon } from '../icons.js';
import { T } from '../i18n.js';

const LANG_LABEL = { auto: '자동', ko: '한국어', de: 'Deutsch' };
// 내가 방금(10분 안) 찍거나 말한 것의 결과: 무엇으로 들렸는지
export function lastHeard(ctx, now = Date.now()) {
  if (!ctx.state || !ctx.state.settings) return null;
  const me = ctx.state.settings.activeMember;
  const x = [...(ctx.state.captureLog || [])].reverse().find((c) => c.actor === me && now - Date.parse(c.at) < 10 * 60e3);
  return x || null;
}
export function heardSummary(x) {
  if (!x) return '';
  const parts = [x.counts.proposals ? T(`제안 ${x.counts.proposals}`, `${x.counts.proposals} Vorschläge`) : '', x.counts.inbox ? T(`남기기 ${x.counts.inbox}`, `${x.counts.inbox} Notizen`) : '', x.counts.handover ? T(`바통 ${x.counts.handover}`, `${x.counts.handover} Übergabe`) : ''].filter(Boolean);
  return parts.join(' · ') || (x.error ? T('정리하지 못했어요', 'Nicht verarbeitet') : '');
}
// 방금 찍거나 말한 것의 결과 한 줄 (홈 맨 위에 작게): 무엇으로 들렸는지 바로 확인
export function heardStrip(ctx) {
  const heard = ctx.ui.web ? lastHeard(ctx) : null;
  if (!heard) return '';
  return `<p class="zt-strip" role="status">${heard.kind === 'photo' ? T('방금 찍은 사진', 'Letztes Foto') : T('방금 들은 말', 'Zuletzt gehört')}: ${heard.transcript ? `“${esc(heard.transcript.slice(0, 80))}”` : ''} <span class="muted">${esc(heardSummary(heard))}</span></p>`;
}
// 찍기·말하기 버튼. 들어가는 곳은 하나: 가운데 [남기기] 시트 맨 위(inSheet). 피크에는 지금 칸 아래에 크게(big).
// (예전처럼 홈 아래에 늘 떠 있는 큰 막대는 없앴다: 같은 일을 하는 입구가 둘이었고 휴대폰 화면의 1/5을 가렸다)
export function captureBar(ctx, { big = false, inSheet = false } = {}) {
  const caps = ctx.ui.caps;
  const web = ctx.ui.web;
  if (!web || !caps || (!caps.photo && !caps.voice)) return '';
  const rec = ctx.ui.rec;
  const busy = ctx.ui.capBusy;
  const photo = caps.photo ? `<label class="zt-btn zt-photo${busy ? ' off' : ''}">${icon('camera')}<span>${T('찍기', 'Foto')}</span><input type="file" id="zt-file" accept="image/*" capture="environment" hidden${busy ? ' disabled' : ''}></label>` : '';
  const voice = caps.voice && ctx.ui.canRecord
    ? `<button type="button" class="zt-btn zt-voice${rec ? ' on' : ''}" data-act="cap-voice" aria-pressed="${Boolean(rec)}">${icon('mic')}<span>${rec ? T('끝내기', 'Fertig') : T('말하기', 'Sprechen')}</span></button>`
    : '';
  if (!photo && !voice) return '';
  const heard = inSheet ? null : lastHeard(ctx);
  const heardLine = heard ? `<p class="zt-heard"><span class="muted small">${heard.kind === 'photo' ? T('방금 찍은 사진', 'Letztes Foto') : T('방금 들은 말', 'Zuletzt gehört')}:</span> ${heard.transcript ? `“${esc(heard.transcript)}”` : ''} <span class="muted small">${esc(heardSummary(heard))}</span></p>` : '';
  const lang = ctx.ui.sttLang || 'auto';
  const langChip = voice ? `<button type="button" class="chip zt-lang" data-act="stt-lang" aria-label="${T('말하기 언어', 'Sprache')}">${T('언어', 'Sprache')}: ${esc(LANG_LABEL[lang])}</button>` : '';
  const hint = rec
    ? `<p class="zt-hint" role="status"><span class="zt-dot" aria-hidden="true"></span>${T('듣는 중 · 다 말하면 끝내기 (최대 60초)', 'Hört zu · danach „Fertig“ (max. 60 s)')}</p>`
    : `<p class="zt-hint muted">${esc(web.role === 'owner' ? T('영수증·납품서를 찍거나, 재고·발주·리뷰 답·근무를 한 번에 말하세요. 정리되면 승인 탭에 올라와요.', '') : T('찍거나 말하면 사장님께 정리돼서 가요.', 'Foto oder kurz sprechen – geht sortiert an die Chefin/den Chef.'))}</p>`;
  return `<section class="zt-bar${big ? ' big' : ''}${inSheet ? ' in-sheet' : ''}" aria-label="${T('찍거나 말하기', 'Foto oder sprechen')}">${heardLine}${hint}<div class="zt-row">${photo}${voice}</div>${langChip ? `<div class="zt-foot">${langChip}</div>` : ''}</section>`;
}
