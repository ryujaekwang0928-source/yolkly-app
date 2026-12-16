// 발주를 거래처별로: 알리기 → 자동 분류 → 자동 작성 → 사장 1탭 보내기.
// 보내는 마지막 동작은 사람(WhatsApp 대화창·메일 앱·전화·웹샵을 열어 줄 뿐). 거래처 연락처는 사장 화면에만 있다.
import { T } from '../i18n.js';
import { esc, koDate } from '../dom.js';
import { formatEuro, formatNum } from '../../core/money.js';
import { hasHangul, orderSuggestions, supplierMessage, unitWord, shopTitle } from '../../advisor/order.js';
import { orderPlan, orderDeadlines, suppliersOf, sendLink, needsContact, MODE_INFO, CHANNEL_INFO, SUP_MODES, SUP_CHANNELS, dowKo, dowDe } from '../../core/suppliers.js';

const nowMin = (ctx) => (Number.isFinite(ctx.ui.nowMin) ? ctx.ui.nowMin : (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })());
export const planFor = (ctx) => orderPlan(ctx.state, ctx.today, orderSuggestions(ctx.state, ctx.today), { minutes: nowMin(ctx) });
const left = (m) => (m >= 60 ? T(`${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''} 남음`, `noch ${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`) : T(`${m}분 남음`, `noch ${m} Min.`));
const DAYS = [1, 2, 3, 4, 5, 6, 0];

// ── 거래처 카드 편집 (처음 [보내기] 때 한 번 · 가게 탭에서 언제든) ──
export function supplierEditor(ctx, card) {
  const d = { ...card, ...((ctx.ui.supDraft || {})[card.id] || {}) };
  const id = esc(card.id);
  const modeBtns = SUP_MODES.map((m) => `<button type="button" class="chip${d.mode === m ? ' on' : ''}" data-act="sup-mode" data-id="${id}" data-m="${m}" aria-pressed="${d.mode === m}">${T(MODE_INFO[m].ko, MODE_INFO[m].de)}</button>`).join('');
  const chBtns = SUP_CHANNELS.map((c) => `<button type="button" class="chip${d.channel === c ? ' on' : ''}" data-act="sup-ch" data-id="${id}" data-c="${c}" aria-pressed="${d.channel === c}">${T(CHANNEL_INFO[c].ko, CHANNEL_INFO[c].de)}</button>`).join('');
  const days = DAYS.map((x) => `<button type="button" class="chip sm${(d.days || []).includes(x) ? ' on' : ''}" data-act="sup-day" data-id="${id}" data-d="${x}" aria-pressed="${(d.days || []).includes(x)}">${T(dowKo(x), dowDe(x))}</button>`).join('');
  const contact = d.mode === 'pickup' ? '' : d.channel === 'email'
    ? `<label class="field"><span>${T('메일 주소', 'E-Mail')}</span><input class="in" id="sup-email-${id}" type="email" inputmode="email" autocomplete="off" value="${esc(d.email || '')}" placeholder="bestellung@…"></label>`
    : d.channel === 'web'
      ? `<label class="field"><span>${T('웹샵·앱 주소', 'Webshop-Adresse')}</span><input class="in" id="sup-url-${id}" type="url" inputmode="url" autocomplete="off" value="${esc(d.url || '')}" placeholder="https://…"></label>`
      : d.channel ? `<label class="field"><span>${T('전화번호', 'Telefonnummer')}</span><input class="in" id="sup-phone-${id}" type="tel" inputmode="tel" autocomplete="off" value="${esc(d.phone || '')}" placeholder="0341 …"></label>` : '';
  return `<div class="sup-ed" role="group" aria-label="${esc(card.name)} ${T('주문 방식', 'Bestellweg')}">
    <p class="sup-q">${T(`${esc(card.name)}에는 어떻게 주문하세요?`, `Wie bestellst du bei ${esc(card.name)}?`)}</p>
    <div class="chips">${modeBtns}</div>
    ${d.mode && d.mode !== 'pickup' ? `<p class="sup-q small">${T('무엇으로 연락하세요?', 'Über welchen Weg?')}</p><div class="chips">${chBtns}</div>${contact}` : ''}
    ${d.mode ? `<p class="sup-q small">${d.mode === 'pickup' ? T('장 보러 가는 요일 (선택)', 'Einkaufstage (optional)') : d.mode === 'standing' ? T('배달 오는 요일', 'Liefertage') : T('주문하는 요일 (비우면 매일)', 'Bestelltage (leer = täglich)')}</p><div class="chips">${days}</div>
      ${d.mode === 'pickup' ? '' : `<label class="field sup-cut"><span>${d.mode === 'standing' ? T('바꿀 때 연락 마감', 'Änderungen bis') : T('주문 마감 시각', 'Bestellschluss')}</span><input class="in" id="sup-cut-${id}" type="time" step="900" value="${esc(d.cutoff || '')}"></label>`}
      <div class="row-actions"><button type="button" class="btn primary" data-act="sup-save" data-id="${id}">${T('저장', 'Speichern')}</button><button type="button" class="btn ghost" data-act="sup-close" data-id="${id}">${T('닫기', 'Schließen')}</button></div>` : ''}
    <p class="fc-s">${T('연락처는 사장님 화면에만 있고, 보내는 건 사장님이 버튼으로 해요.', 'Kontakte sieht nur die Leitung; gesendet wird erst per Knopf.')}</p>
  </div>`;
}

function itemRow(ctx, it, cards) {
  const off = (ctx.ui.ordOff || {})[it.ingredientId];
  const lang = ctx.ui.ordLang || 'de';
  const auto = !it.picked && it.supplier ? T(`자동 · ${it.supplier}`, `automatisch · ${it.supplier}`) : T('자동 (기록에서)', 'automatisch');
  const opts = [`<option value="">${esc(auto)}</option>`, ...cards.filter((c) => !c.hidden).map((c) => `<option value="${esc(c.id)}"${it.picked && c.name === it.supplier ? ' selected' : ''}>${esc(c.name)}</option>`)].join('');
  const other = it.others && it.others[0] && it.others[0].last
    ? `<p class="muted small">${T('다른 곳', 'Auch bei')}: ${esc(it.others[0].card.name)}${it.others[0].last.grossCents !== null ? ` · ${formatEuro(it.others[0].last.grossCents)}${Number.isFinite(it.others[0].last.qty) ? ` / ${esc(formatNum(it.others[0].last.qty, 2))}${esc(unitWord(it.others[0].last.unit))}` : ''}` : ''}${it.others[0].last.date ? ` (${esc(koDate(it.others[0].last.date, false))})` : ''}</p>` : '';
  return `<li class="ord ${off ? 'is-off' : ''} u-${it.urgency}">
    <button type="button" class="ord-chk" data-act="ord-toggle" data-id="${esc(it.ingredientId)}" aria-pressed="${!off}" aria-label="${esc(it.name)} ${T('목록에 넣기', 'aufnehmen')}">${off ? '' : '✓'}</button>
    <div class="ord-m"><p class="ord-t"><b>${esc(it.name)}</b> ${it.qty !== null ? `${esc(formatNum(it.qty, 2))}${esc(unitWord(it.unit))}` : `<span class="stag st-soon">${T('얼마나?', 'Menge?')}</span>`}</p>
      <p class="muted small">${it.urgency === 'out' ? `<span class="stag st-late">! ${T('없음', 'leer')}</span> ` : `<span class="stag st-soon">! ${T('곧 떨어짐', 'fast leer')}</span> `}${esc(it.reason)}</p>
      ${other}
      <label class="ord-sup"><span class="small">${T('거래처', 'Lieferant')}</span><select class="in" data-ing-sup="${esc(it.ingredientId)}" aria-label="${esc(it.name)} ${T('거래처', 'Lieferant')}">${opts}</select></label>
      ${lang === 'de' && !it.de && hasHangul(it.name) ? `<label class="ord-de"><span class="small">${T('거래처용 독일어 이름', 'Deutscher Name')}</span><input class="in" data-ing-de="${esc(it.ingredientId)}" placeholder="z. B. Eier, Zwiebeln" maxlength="60" autocomplete="off" lang="de"></label>` : ''}</div>
    <button type="button" class="btn small ghost" data-act="ord-skip" data-id="${esc(it.ingredientId)}">${T('내일', 'Morgen')}</button>
  </li>`;
}

function groupActions(ctx, g, on, msg) {
  const id = esc(g.id);
  const c = g.card;
  const none = on.length ? '' : ' disabled';
  if (!c || !c.mode) return `${c ? '' : `<p class="fc-s">${T('거래처를 고르면 다음부터 기억해요.', 'Einmal wählen – danach merkt sich die App den Lieferanten.')}</p>`}<div class="row-actions"><button type="button" class="btn" data-act="sup-copy" data-id="${c ? id : ''}"${none}>${T('메시지 복사', 'Text kopieren')}</button><button type="button" class="btn ghost" data-act="sup-done" data-id="${c ? id : ''}"${none}>${T('주문 완료', 'Bestellt')}</button></div>`;
  if (g.mode === 'pickup') return `<div class="row-actions"><button type="button" class="btn" data-act="sup-copy" data-id="${id}"${none}>${T('목록 복사', 'Liste kopieren')}</button><button type="button" class="btn primary" data-act="sup-done" data-id="${id}"${none}>${T('장보기 완료', 'Eingekauft')}</button></div>`;
  const link = sendLink(c, msg, shopTitle(ctx.state.profile.shopName));
  const label = c.channel === 'phone' ? T('전화 걸기', 'Anrufen') : c.channel === 'web' ? T('웹샵 열기', 'Webshop öffnen') : T(`${CHANNEL_INFO[c.channel].ko}로 보내기`, `Per ${CHANNEL_INFO[c.channel].de} senden`);
  const send = link && on.length ? `<a class="btn primary" href="${esc(link)}" target="_blank" rel="noopener" data-act="sup-send" data-id="${id}">${esc(label)}</a>` : '';
  const skip = g.mode === 'standing' ? `<button type="button" class="btn ghost" data-act="sup-skip" data-id="${id}">${T('이번엔 평소대로', 'Wie immer')}</button>` : '';
  return `<div class="row-actions">${send}${!link || c.channel === 'phone' || c.channel === 'web' ? `<button type="button" class="btn" data-act="sup-copy" data-id="${id}"${none}>${T('글 복사', 'Text kopieren')}</button>` : ''}${skip}<button type="button" class="btn ghost" data-act="sup-done" data-id="${id}"${none}>${T('주문 완료', 'Bestellt')}</button></div>
    ${c.channel === 'phone' ? `<p class="fc-s">${T('전화하면서 위 목록을 보고 말하면 돼요.', 'Beim Anruf einfach die Liste vorlesen.')}</p>` : ''}`;
}

function groupHtml(ctx, g, cards) {
  const lang = ctx.ui.ordLang || 'de';
  const off = ctx.ui.ordOff || {};
  const on = g.items.filter((it) => !off[it.ingredientId]);
  const msg = supplierMessage({ ...g, items: on }, g.mode === 'pickup' ? 'ko' : lang, ctx.state.profile.shopName);
  const c = g.card;
  // 주문 방식·연락처가 없으면 처음 한 번 묻는다 ([닫기]를 누르면 이번엔 복사로)
  const editing = c && (ctx.ui.supEdit === c.id || ((!c.mode || needsContact(c)) && !(ctx.ui.supLater || {})[c.id]));
  const when = !c ? '' : !g.dayOk ? T(`오늘 주문일 아님 · 다음 ${g.nextDay !== null ? dowKo(g.nextDay) : ''}`, `Heute kein Bestelltag${g.nextDay !== null ? ` · nächster ${dowDe(g.nextDay)}` : ''}`)
    : g.cutoff ? (g.late ? T(`마감 ${g.cutoff} 지남`, `Bestellschluss ${g.cutoff} vorbei`) : `${T('마감', 'Schluss')} ${g.cutoff}${g.minutesLeft !== null ? ` · ${left(g.minutesLeft)}` : ''}`) : '';
  const tone = g.late ? 'st-late' : g.minutesLeft !== null && g.minutesLeft <= 120 ? 'st-soon' : 'st-idle';
  return `<section class="sup-g" aria-label="${esc(c ? c.name : T('거래처 미정', 'Ohne Lieferant'))}">
    <div class="sup-h"><b>${esc(c ? c.name : T('거래처 미정', 'Ohne Lieferant'))}</b>${c && c.mode ? ` <span class="tag">${T(MODE_INFO[c.mode].ko, MODE_INFO[c.mode].de)}${c.mode !== 'pickup' && c.channel ? ` · ${T(CHANNEL_INFO[c.channel].ko, CHANNEL_INFO[c.channel].de)}` : ''}</span>` : ''}${when ? ` <span class="stag ${tone}">${esc(when)}</span>` : ''}
      ${c && c.mode && !editing ? `<button type="button" class="link sup-edit" data-act="sup-edit" data-id="${esc(c.id)}">${T('편집', 'Ändern')}</button>` : ''}</div>
    <ul class="ords">${g.items.map((it) => itemRow(ctx, it, cards)).join('')}</ul>
    ${editing ? supplierEditor(ctx, c) : `<pre class="ord-msg" aria-label="${T('보낼 글', 'Text')}">${esc(msg)}</pre>${groupActions(ctx, g, on, msg)}`}
  </section>`;
}

// 발주 패널 (가게): 거래처별 묶음
export function orderGroupsHtml(ctx) {
  const plan = planFor(ctx);
  if (!plan.length) return null;
  const cards = suppliersOf(ctx.state);
  const lang = ctx.ui.ordLang || 'de';
  const n = plan.reduce((a, g) => a + g.items.filter((it) => !(ctx.ui.ordOff || {})[it.ingredientId]).length, 0);
  const total = plan.reduce((a, g) => a + g.items.length, 0);
  const html = `<div class="sec-head"><h2>${T('발주', 'Bestellen')}</h2><span class="car-count">${T(`${plan.length}곳 · ${n}/${total}`, `${plan.length} Lieferanten · ${n}/${total}`)}</span></div>
    <div class="seg ord-lang" role="group" aria-label="${T('메시지 언어', 'Sprache')}"><button type="button" data-act="ord-lang" data-v="de" aria-pressed="${lang === 'de'}">Deutsch</button><button type="button" data-act="ord-lang" data-v="ko" aria-pressed="${lang === 'ko'}">한국어</button></div>
    ${plan.map((g) => groupHtml(ctx, g, cards)).join('')}
    <p class="note">${T('재고 보고와 평소 사는 간격으로 정리하고, 거래처는 매입 기록에서 배워요. 보내는 건 사장님이 버튼으로 해요.', 'Aus Bestandsmeldungen und Kaufrhythmus; Lieferanten lernt die App aus den Belegen. Senden nur per Knopf.')}</p>`;
  return { html, n, out: plan.some((g) => g.items.some((it) => it.urgency === 'out')), plan };
}

// 홈 '지금': 다가오는 주문 마감 (사장)
export function deadlineLines(ctx, { peak = false } = {}) {
  const lines = orderDeadlines(planFor(ctx), { peak });
  if (!lines.length) return '';
  return `<ul class="day-orders" aria-label="${T('주문 마감', 'Bestellschluss')}">${lines.map((l) => `<li class="${l.soon ? 'dd-soon' : 'dd-info'}"><a href="#approve">${esc(T(`${l.name} 주문 마감 ${l.cutoff} · ${l.n}개`, `${l.name}: Bestellschluss ${l.cutoff} · ${l.n}`))}</a></li>`).join('')}</ul>`;
}

// 가게 탭: 거래처 목록 (기록에서 저절로 생긴 곳 포함)
export function suppliersPanel(ctx) {
  const cards = suppliersOf(ctx.state).filter((c) => !c.hidden);
  if (!cards.length) return `<p class="fc-s">${T('영수증·인보이스를 찍거나 "정육점에서 고기 5kg 샀어"처럼 남기면 거래처가 저절로 생겨요.', 'Lieferanten entstehen automatisch aus Belegen und Einkäufen.')}</p>`;
  return `<ul class="sup-list">${cards.map((c) => `<li class="sup-row"><div class="sup-h"><b>${esc(c.name)}</b>${c.mode ? ` <span class="tag">${T(MODE_INFO[c.mode].ko, MODE_INFO[c.mode].de)}${c.mode !== 'pickup' && c.channel ? ` · ${T(CHANNEL_INFO[c.channel].ko, CHANNEL_INFO[c.channel].de)}` : ''}</span>` : ` <span class="stag st-soon">${T('주문 방식 미정', 'Bestellweg offen')}</span>`}${c.cutoff ? ` <span class="muted small">${T('마감', 'Schluss')} ${esc(c.cutoff)}</span>` : ''}
      <button type="button" class="link sup-edit" data-act="sup-edit" data-id="${esc(c.id)}">${ctx.ui.supEdit === c.id ? T('닫기', 'Schließen') : T('편집', 'Ändern')}</button></div>
      <p class="muted small">${T(`매입 ${c.count}건${c.last ? ` · 마지막 ${koDate(c.last, false)}` : ''}`, `${c.count} Einkäufe`)}</p>
      ${ctx.ui.supEdit === c.id ? supplierEditor(ctx, c) : ''}</li>`).join('')}</ul>`;
}
