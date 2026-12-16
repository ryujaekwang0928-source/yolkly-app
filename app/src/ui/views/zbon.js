// [📷 찍기] 시트의 [일마감 Z-Bon] 탭 — 사장 전용.
// 사진 → AI 초안(있을 때만) → 3초 검수 카드: 썸네일 아래 큰 숫자 몇 개, 합계가 안 맞는 칸만 주황 테두리 → 1탭 확정.
// AI가 없으면(키 없음·Starter) 같은 숫자를 바로 치는 칸만. 검산·세액은 core/zbon.js 엔진이 한다.
import { esc } from '../dom.js';
import { T } from '../i18n.js';
import { icon } from '../icons.js';
import { checkZbon, ISSUE_TEXT } from '../../core/zbon.js';

const eur = (c) => (Number.isInteger(c) ? (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '');
export const ZB_LABEL = { totalGross: '총매출', cashGross: '현금', cardGross: '카드·EC', gross7: '7% 매출', gross19: '19% 매출' };

// 시트 위 탭 두 개 (사장만 부른다)
export function capTabs(mode) {
  const b = (m, label) => `<button type="button" role="tab" class="seg-b${mode === m ? ' on' : ''}" aria-selected="${mode === m}" data-act="cap-mode" data-m="${m}">${label}</button>`;
  return `<div class="seg cap-tabs" role="tablist" aria-label="${T('찍을 것', 'Was fotografieren')}">${b('receipt', T('매입 영수증', 'Einkaufsbeleg'))}${b('zbon', T('일마감 Z-Bon', 'Z-Bon (Tagesabschluss)'))}</div>`;
}

const field = (f, v, bad, big = false) => `<label class="zb-f${bad ? ' zb-bad' : ''}${big ? ' zb-big' : ''}"><span>${ZB_LABEL[f]}</span><span class="zb-in"><span aria-hidden="true">€</span><input class="in" inputmode="decimal" autocomplete="off" data-zb="${f}" value="${esc(eur(v))}" aria-invalid="${bad}" aria-label="${ZB_LABEL[f]} (EUR)"></span></label>`;

export function zbonPanel(ctx) {
  const z = (ctx.ui.sheet && ctx.ui.sheet.zb) || {};
  if (z.busy) return `<div class="zb"><p class="ib-busy" role="status"><span class="spin" aria-hidden="true"></span>${esc(z.busy)}</p></div>`;
  const review = z.vals || (!ctx.zbonAi ? { date: ctx.today } : null);
  if (!review) {
    return `<div class="zb"><label class="btn primary wide zb-shot">${icon('camera')} ${T('Z-Bon 사진 찍기', 'Z-Bon fotografieren')}<input type="file" id="zb-file" accept="image/*" capture="environment" hidden></label>
      <p class="muted small">${T('계산대 일마감 영수증(Tagesabschluss) 한 장. AI가 숫자를 옮기면 합계는 앱이 다시 계산해요.', 'Ein Tagesabschluss-Bon. Die Summen prüft die App selbst nach.')}</p>
      <p><button type="button" class="link" data-act="zb-manual">${T('직접 입력', 'Eintippen')}</button></p></div>`;
  }
  const c = checkZbon(review);
  const shown = z.checked === true; // 처음 열 때는 빈 칸에 주황을 칠하지 않는다 (AI 초안은 바로 검산 표시)
  const bad = (f) => shown && c.bad.includes(f);
  const tax = c.split ? `<p class="zb-tax">7% ${T('세액', 'USt')} <b>€${eur(c.split.vat7)}</b> · 19% ${T('세액', 'USt')} <b>€${eur(c.split.vat19)}</b> <span class="muted small">(${T('세전', 'netto')} €${eur(c.split.net)})</span></p>` : '';
  const issues = shown && c.issues.length ? `<ul class="zb-issues">${c.issues.map((i) => `<li>${esc(ISSUE_TEXT[i.code] || i.code)}${Number.isInteger(i.diff) ? ` <b>(${i.diff > 0 ? '+' : '−'}€${eur(Math.abs(i.diff))})</b>` : ''}</li>`).join('')}</ul>` : '';
  return `<div class="zb">
    ${z.thumb ? `<details class="zb-thumb"><summary><img src="${esc(z.thumb)}" alt="${T('찍은 Z-Bon', 'Foto des Z-Bons')}"></summary><img class="zb-full" src="${esc(z.thumb)}" alt=""></details>` : `<p class="muted small">${z.manual || !ctx.zbonAi ? T('일마감 영수증의 숫자를 그대로 넣어 주세요.', 'Zahlen vom Tagesabschluss übernehmen.') : ''}</p>`}
    <label class="zb-date${bad('date') ? ' zb-bad' : ''}"><span>${T('영업일', 'Geschäftstag')}</span><input class="in" type="date" data-zb="date" value="${esc(review.date || '')}" max="${esc(ctx.today)}"></label>
    ${field('totalGross', review.totalGross, bad('totalGross'), true)}
    <div class="zb-two">${field('cashGross', review.cashGross, bad('cashGross'))}${field('cardGross', review.cardGross, bad('cardGross'))}</div>
    <div class="zb-two">${field('gross7', review.gross7, bad('gross7'))}${field('gross19', review.gross19, bad('gross19'))}</div>
    ${tax}${issues}
    <div class="actions"><button type="button" class="btn primary wide" data-act="zb-ok">${T('확정', 'Bestätigen')}</button></div>
    <p class="muted small">${T('확정하면 그날 마감 매출(Z 합계)로 들어가고 손익분기에 바로 반영돼요. 다시 확정하면 앞 기록은 취소 전표로 남아요.', 'Wird als Tagesumsatz gebucht. Korrekturen bleiben als Storno sichtbar.')}</p>
    ${z.thumb && z.manual === false ? `<p class="fc-s zb-ai">${T('AI가 읽은 초안이에요. 최종 확인과 세무 처리는 사장님과 세무사 몫이에요.', 'KI-Entwurf. Endkontrolle und steuerliche Behandlung liegen bei dir und deiner Steuerberatung.')}</p>` : ''}
  </div>`;
}
