// 무타자 입력 버튼: [찍기] [말하기]. 서버가 쓸 수 있다고 한 것만 보인다 (AI 키·음성 인식이 없으면 감춤).
import { esc } from '../dom.js';
import { icon } from '../icons.js';
import { T } from '../i18n.js';

export function captureBar(ctx, { big = false } = {}) {
  const caps = ctx.ui.caps;
  const web = ctx.ui.web;
  if (!web || !caps || (!caps.photo && !caps.voice)) return '';
  const rec = ctx.ui.rec;
  const busy = ctx.ui.capBusy;
  const photo = caps.photo ? `<label class="zt-btn zt-photo${busy ? ' off' : ''}">${icon('camera')}<span>${T('찍기', 'Foto')}</span><input type="file" id="cap-file" accept="image/*" capture="environment" hidden${busy ? ' disabled' : ''}></label>` : '';
  const voice = caps.voice && ctx.ui.canRecord
    ? `<button type="button" class="zt-btn zt-voice${rec ? ' on' : ''}" data-act="cap-voice" aria-pressed="${Boolean(rec)}">${icon('mic')}<span>${rec ? T('끝내기', 'Fertig') : T('말하기', 'Sprechen')}</span></button>`
    : '';
  if (!photo && !voice) return '';
  const hint = rec
    ? `<p class="zt-hint" role="status"><span class="zt-dot" aria-hidden="true"></span>${T('듣는 중 · 다 말하면 끝내기 (최대 60초)', 'Hört zu · danach „Fertig“ (max. 60 s)')}</p>`
    : `<p class="zt-hint muted">${esc(web.role === 'owner' ? T('영수증·납품서를 찍거나, 재고·발주·리뷰 답·근무를 한 번에 말하세요. 정리되면 승인 탭에 올라와요.', '') : T('찍거나 말하면 사장님께 정리돼서 가요.', 'Foto oder kurz sprechen – geht sortiert an die Chefin/den Chef.'))}</p>`;
  return `<section class="zt-bar${big ? ' big' : ''}" aria-label="${T('찍거나 말하기', 'Foto oder sprechen')}">${hint}<div class="zt-row">${photo}${voice}</div></section>`;
}
