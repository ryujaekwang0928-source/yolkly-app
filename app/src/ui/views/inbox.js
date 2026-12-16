import { T } from '../i18n.js';
// 비서 인박스 = 첫 화면 (설계기준 4-4).
// 위: 신호등 한 줄 · 가운데: 확인 카드(AI가 알아들은 것) · 아래 엄지 자리: 입구(사진 · 적기·말하기)
import { reviewDraftBody } from './guest.js';
import { capTabs, zbonPanel } from './zbon.js';
import { esc, acc, koDate, hhmm, localDay } from '../dom.js';
import { icon } from '../icons.js';
import { KINDS, weakestField } from '../../inbox/parse.js';
import { preview, needsUnitDef, wasteSummary, purchaseSummary } from '../../inbox/apply.js';
import { signals, LEVEL } from '../../advisor/basket.js';
import { formatEuro, formatNum } from '../../core/money.js';
import { unitLabel } from '../../core/units.js';
import { hasHangul, orderSuggestions, orderMessage, unitWord } from '../../advisor/order.js';
import { orderGroupsHtml } from './suppliers.js';

const UNIT_CHOICES = ['개', '팩', '망', '봉지', '병', '캔', '상자', 'kg', 'g', 'l', 'ml', '단', '통'];
const showUnit = (u) => (u === 'pc' ? '개' : unitLabel(u));
const ASK = { name: '무엇인지', qty: '얼마나', unit: '단위', kind: '무슨 일인지', priceCents: '가격' };

export function homeSignals(ctx) {
  const s = ctx.state;
  const month = ctx.today.slice(0, 7);
  if (s.profile.kind === 'home') {
    const pu = purchaseSummary(s, month);
    const ws = wasteSummary(s, month);
    const out = Object.entries(s.stock || {}).filter(([, v]) => v.qty === 0).map(([k]) => (s.ingredients.find((i) => i.id === k) || {}).name).filter(Boolean);
    const open = (s.notes || []).filter((n) => !n.done);
    return [
      { id: 'money', name: '이번 달 돈', href: '#stock', level: ws.cents > 0 && pu.cents > 0 && ws.cents / pu.cents > 0.1 ? 'warn' : 'ok', text: `장보기 ${formatEuro(pu.cents)} · 버린 것 ${formatEuro(ws.cents)}${ws.unknown ? ` 외 ${ws.unknown}건` : ''}` },
      { id: 'stock', name: '재고', href: '#stock', level: out.length ? 'warn' : 'ok', text: out.length ? `떨어진 것: ${out.slice(0, 3).join(', ')}${out.length > 3 ? ` 외 ${out.length - 3}` : ''}` : `기록된 재료 ${Object.keys(s.stock || {}).length}개` },
      { id: 'notes', name: '메모', href: '#stock', level: open.length ? 'warn' : 'ok', text: open.length ? `남은 메모 ${open.length}개 · ${open[open.length - 1].text.slice(0, 30)}` : '남은 메모 없음' },
    ];
  }
  return signals(s, ctx.today, { checkPass: ctx.check.allPass });
}

export function draftCard(ctx, ev, i, n) {
  const s = ctx.state;
  const k = KINDS[ev.kind];
  const weak = weakestField(ev);
  const pv = preview(s, ev, ctx.today);
  const ud = needsUnitDef(s, ev, { ignoreDraft: true });
  const isNew = ev.kind !== 'note' && ev.kind !== 'menu' && !ev.ingredientId && ev.name;
  const id = (f) => `ib-${ev.id}-${f}`;
  const kinds = ['waste', 'stock', 'use', 'purchase', 'note', 'idea', ...(ev.kind === 'review' ? ['review'] : [])]
    .map((x) => `<button type="button" data-ib-kind="${x}" data-ev="${ev.id}" aria-pressed="${ev.kind === x}">${KINDS[x].label}</button>`).join('');
  const field = (f, html) => `<div class="ibf${weak === f ? ' ask' : ''}">${html}${weak === f ? `<p class="ask-q">${ASK[f]}만 확인해 주세요</p>` : ''}</div>`;
  let body = '';
  if (ev.kind === 'review') {
    body = reviewDraftBody(ev);
  } else if (ev.kind === 'idea') {
    body = `<textarea class="in" id="${id('text')}" data-ib="text" data-ev="${ev.id}" rows="3" aria-label="아이디어">${esc(ev.text)}</textarea>
      <label class="chk"><input type="checkbox" data-ib-anon data-ev="${ev.id}"${ev.anon ? ' checked' : ''}> 이름 없이 남기기</label>`;
  } else if (ev.kind === 'note') {
    body = field('kind', `<textarea class="in" id="${id('text')}" data-ib="text" data-ev="${ev.id}" rows="2" aria-label="메모">${esc(ev.text)}</textarea>`);
  } else if (ev.kind === 'menu') {
    body = `<p class="ib-big">${esc(ev.name)}</p>${field('priceCents', `<label class="field"><span>새 판매가 (€)</span><input class="in num" id="${id('price')}" data-ib="price" data-ev="${ev.id}" inputmode="decimal" value="${ev.priceCents ? formatNum(ev.priceCents / 100, 2) : ''}"></label>`)}`;
  } else {
    body = `
      ${field('name', `<label class="field"><span>무엇${isNew ? ' <span class="tag">새 재료</span>' : ''}</span><input class="in" id="${id('name')}" data-ib="name" data-ev="${ev.id}" value="${esc(ev.name)}" placeholder="예: 양파"></label>`)}
      ${!ev.ingredientId && ev.candidates && ev.candidates.length ? `<div class="cand"><p>이미 있는 재료와 같은가요?</p><div class="ex">${ev.candidates.map((cid) => { const i = s.ingredients.find((x) => x.id === cid); return i ? `<button type="button" class="chip" data-ib-pick="${esc(cid)}" data-ev="${ev.id}">${esc(i.name)}</button>` : ''; }).join('')}<button type="button" class="chip" data-ib-pick="" data-ev="${ev.id}">아니요, 새 재료</button></div></div>` : ''}
      <div class="ib-row">
        ${field('qty', `<div class="stepper" role="group" aria-label="양"><button type="button" class="icon-btn" data-ib-step="-1" data-ev="${ev.id}" aria-label="하나 빼기">−</button><input class="in num" id="${id('qty')}" data-ib="qty" data-ev="${ev.id}" inputmode="decimal" value="${ev.qty === null ? '' : formatNum(ev.qty, 3)}" placeholder="?" aria-label="양"><button type="button" class="icon-btn" data-ib-step="1" data-ev="${ev.id}" aria-label="하나 더하기">+</button></div>`)}
        ${field('unit', `<input class="in unit" id="${id('unit')}" data-ib="unit" data-ev="${ev.id}" list="unit-list" value="${esc(showUnit(ev.unit))}" placeholder="단위" aria-label="단위">`)}
      </div>
      ${ev.kind === 'purchase' ? `<label class="field"><span>낸 돈 (€, 몰라도 됨)</span><input class="in num" id="${id('price')}" data-ib="price" data-ev="${ev.id}" inputmode="decimal" value="${ev.priceCents ? formatNum(ev.priceCents / 100, 2) : ''}" placeholder="—"></label>` : ''}
      ${ud ? `<div class="ud"><p>"한 ${esc(ev.unit)}"은 얼마쯤인가요? <span class="muted">한 번만 물어요</span></p><div class="ib-row"><input class="in num" id="${id('ud')}" data-ib="udAmount" data-ev="${ev.id}" inputmode="decimal" placeholder="예: 5" aria-label="양" value="${ev.unitDef && ev.unitDef.amount ? formatNum(ev.unitDef.amount, 3) : ''}"><select class="in" id="${id('udu')}" data-ib="udUnit" data-ev="${ev.id}" aria-label="단위">${['kg', 'g', 'l', 'ml', 'pc'].map((u) => `<option value="${u}"${(ev.unitDef && ev.unitDef.unit) === u ? ' selected' : ''}>${showUnit(u)}</option>`).join('')}</select></div><p class="muted small">몰라도 저장됩니다. 그때는 금액을 "모름"으로 둡니다.</p></div>` : ''}`;
  }
  return `<article class="ibcard k-${ev.kind}" data-ev="${ev.id}">
    <header class="ib-h"><span class="ib-n">${i + 1} / ${n}</span><span class="ib-src">“${esc(ev.text || ev.name)}”${ev.by ? ` · ${esc(ev.by)}` : ''}</span></header>
    <p class="ib-q">이렇게 알아들었어요. 맞나요?</p>
    <div class="seg kinds" role="group" aria-label="무슨 일">${kinds}</div>
    ${body}
    ${pv.lines.length ? `<ul class="ib-fx">${pv.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
    ${pv.warn ? `<p class="ib-warn">${esc(pv.warn)}</p>` : ''}
    <div class="row-actions"><button class="btn ghost" data-act="ib-drop" data-ev="${ev.id}">버리기</button><button class="btn primary big-ok" data-act="ib-ok" data-ev="${ev.id}">✓ 저장</button></div>
  </article>`;
}

// 발주 제안(가게) · 장보기 목록(집). 보내는 건 사람: 메시지를 복사해 공급업체 WhatsApp·메일에 붙인다.
export function orderBlock(ctx) {
  const s = ctx.state;
  const home = s.profile.kind === 'home';
  // 가게: 거래처별로 나눠서 (주문 방식·연락처·마감) — 집 부엌은 예전 장보기 목록 그대로
  if (!home) return orderGroupsHtml(ctx);
  const items = orderSuggestions(s, ctx.today);
  if (!items.length) return null;
  const off = ctx.ui.ordOff || {};
  const on = items.filter((it) => !off[it.ingredientId]);
  const lang = ctx.ui.ordLang || (home ? 'ko' : 'de');
  const list = items.map((it) => `<li class="ord ${off[it.ingredientId] ? 'is-off' : ''} u-${it.urgency}">
      <button type="button" class="ord-chk" data-act="ord-toggle" data-id="${esc(it.ingredientId)}" aria-pressed="${!off[it.ingredientId]}" aria-label="${esc(it.name)} 목록에 넣기">${off[it.ingredientId] ? '' : '✓'}</button>
      <div class="ord-m"><p class="ord-t"><b>${esc(it.name)}</b> ${it.qty !== null ? `${esc(formatNum(it.qty, 2))}${esc(unitWord(it.unit))}` : '<span class="stag st-soon">얼마나?</span>'}${it.supplier ? ` <span class="muted small">· ${esc(it.supplier)}</span>` : ''}</p>
      <p class="muted small">${it.urgency === 'out' ? '<span class="stag st-late">! 없음</span> ' : '<span class="stag st-soon">! 곧 떨어짐</span> '}${esc(it.reason)} · ${esc(it.how)}</p>
      ${lang === 'de' && !it.de && hasHangul(it.name) ? `<label class="ord-de"><span class="small">거래처용 독일어 이름</span><input class="in" data-ing-de="${esc(it.ingredientId)}" placeholder="예: Eier, Zwiebeln" maxlength="60" autocomplete="off" lang="de"></label>` : ''}</div>
      <button type="button" class="btn small ghost" data-act="ord-skip" data-id="${esc(it.ingredientId)}">내일</button>
    </li>`).join('');
  const html = `<div class="sec-head"><h2>${home ? '장보기 목록' : '발주 제안'}</h2><span class="car-count">${on.length}/${items.length}</span></div>
    <ul class="ords">${list}</ul>
    ${home ? '' : `<div class="seg ord-lang" role="group" aria-label="메시지 언어"><button type="button" data-act="ord-lang" data-v="de" aria-pressed="${lang === 'de'}">Deutsch</button><button type="button" data-act="ord-lang" data-v="ko" aria-pressed="${lang === 'ko'}">한국어</button></div>`}
    <pre class="ord-msg" aria-label="보낼 메시지">${esc(orderMessage(on, lang, s.profile.shopName))}</pre>
    <div class="row-actions"><button class="btn" data-act="ord-copy"${on.length ? '' : ' disabled'}>${home ? '목록 복사' : '메시지 복사'}</button><button class="btn primary" data-act="ord-done"${on.length ? '' : ' disabled'}>${home ? '구매 완료' : '주문 완료'}</button></div>
    <p class="note">${home ? '"샀어요"를 누르면 목록이 비워지고 기록이 남습니다. 산 양은 영수증 사진이나 "우유 6팩 샀음"으로 남기면 재고에 들어갑니다.' : '보내는 건 사장님이 합니다. "주문했어요"를 누르면 누가·언제 주문했는지 남고, 다음 재고 보고 전까지 다시 뜨지 않습니다.'}</p>`;
  return { html, n: on.length, out: items.some((it) => it.urgency === 'out') };
}

// 타일 하나 = 데이터 하나. 크기는 꾸미기가 아니라 급한 정도로 정한다(설계기준 4-4).
// 넓은 화면: 4열 벤토(급한 타일이 크게, 빈 곳은 dense로 채움) · 좁은 화면: 2열, 급한 순서대로.
function tile(id, size, urgency, html, { tone = '', href = '' } = {}) {
  return { id, size, urgency, html: `<section class="tile-b sz-${size}${tone ? ` tb-${tone}` : ''}" data-tile="${id}" style="--u:${urgency}">${html}${href ? `<a class="tb-more" href="${href}" aria-label="자세히">›</a>` : ''}</section>` };
}

export function inboxView(ctx, { basketHtml = '', basketN = 0, basketLate = false, railHtml = '', railSoon = 0, flowHtml = '', menus = [], extra = [] } = {}) {
  const s = ctx.state;
  const sig = homeSignals(ctx);
  const drafts = s.inbox || [];
  const on = (s.profile.ownerName || '').trim();
  const hello = on ? (on.endsWith('님') ? esc(on) : `${esc(on)} 님`) : '안녕하세요';
  const rank = { bad: 3, warn: 2, ok: 1 };
  const worst = sig.reduce((m, x) => Math.max(m, rank[x.level]), 1);
  const tiles = [];

  // 확인할 것 (히어로)
  tiles.push(drafts.length
    ? tile('confirm', 'xl', 100, `<div class="sec-head"><h2>확인할 것</h2><span class="car-count">${drafts.length}건</span></div>${draftCard(ctx, drafts[0], 0, drafts.length)}`)
    : tile('confirm', 'wide', 45, `<div class="ib-empty"><h2>${hello}, 무슨 일이 있었나요?</h2><p class="muted">사진을 찍거나 한마디 적어 주세요. 표를 채우지 않아도 됩니다.</p>
        <div class="ex">${['양파 두 망 버림', '우유 2팩 남음', '토마토 1kg 2,49유로에 샀음', '메모: 내일 빵 주문'].map((x) => `<button type="button" class="chip" data-act="cap-ex" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`));
  // 상태 (신호등 3줄)
  tiles.push(tile('status', worst === 3 ? 'wide' : 'wide', worst === 3 ? 90 : worst === 2 ? 60 : 15,
    `<h2 class="tb-h">지금 상태</h2><div class="sigs">${sig.map((x) => `<a class="sig sig-${x.level}" href="${x.href}"><span class="sig-dot" aria-hidden="true"></span><span class="sig-l">${LEVEL[x.level]}</span><span class="sig-b"><span class="sig-n">${esc(x.name)}</span><span class="sig-t">${esc(x.text)}</span></span></a>`).join('')}</div>`));
  // 승인할 일
  if (basketHtml) tiles.push(tile('approve', basketLate ? 'xl' : 'wide', basketLate ? 95 : 80, `<div class="sec-head"><h2>승인할 일</h2><span class="car-count">남은 ${basketN}장</span></div>${basketHtml}`));
  // 기한 레일
  if (railHtml) tiles.push(tile('rail', 'wide', railSoon ? 70 : 35, `<h2 class="tb-h">기한 레일 <span class="muted">내일 · 이번 달</span></h2>${railHtml}`, { href: '#tax' }));
  // 발주 제안 · 장보기 목록
  const ob = orderBlock(ctx);
  if (ob) tiles.push(tile('order', ob.out ? 'xl' : 'wide', ob.out ? 85 : 68, ob.html, { tone: ob.out ? 'warn' : '' }));
  // 메뉴 원가 (한눈에 미니)
  if (menus.length) {
    const hotN = menus.filter((m) => m.tone === 'hot').length;
    tiles.push(tile('menus', hotN ? 'wide' : 'm', hotN ? 75 : 20, `<h2 class="tb-h">메뉴 원가율</h2><ul class="mini-m">${menus.slice(0, hotN ? 4 : 3).map((m) => `<li class="mm-${m.tone}"><span>${esc(m.name)}</span><b>${esc(m.ratio)}</b></li>`).join('')}</ul>`, { tone: hotN ? 'bad' : '', href: '#cost' }));
  }
  // 재고
  const outs = Object.entries(s.stock || {}).filter(([, v]) => v.qty === 0).map(([k]) => (s.ingredients.find((i) => i.id === k) || {}).name).filter(Boolean);
  if (Object.keys(s.stock || {}).length) tiles.push(tile('stock', 'm', outs.length ? 65 : 12, `<h2 class="tb-h">재고</h2>${outs.length ? `<p class="tb-big warn">떨어짐 ${outs.length}</p><p class="muted small">${esc(outs.slice(0, 3).join(', '))}</p>` : `<p class="tb-big">${Object.keys(s.stock).length}개</p><p class="muted small">마지막으로 말한 양</p>`}`, { tone: outs.length ? 'warn' : '', href: '#stock' }));
  // 흐름 (관제실 그래프로)
  if (flowHtml) tiles.push(tile('flow', 'wide', 30, `<h2 class="tb-h">흐름 <span class="muted">무엇이 무엇으로 이어지나</span></h2>${flowHtml}<a class="btn small ghost" href="#today">관제실에서 크게 보기</a>`));
  // 방금 기록
  const recent = (s.events || []).slice(-4).reverse();
  if (recent.length) tiles.push(tile('recent', 'm', 18, `<h2 class="tb-h">방금 기록</h2><ul class="log tight">${recent.map((l) => `<li><time>${esc(hhmm(l.at))}</time><span>${esc(l.summary)}</span></li>`).join('')}</ul>`, { href: '#stock' }));

  for (const x of extra) tiles.push(tile(x.id, x.size, x.urgency, x.html));
  tiles.sort((a, b) => b.urgency - a.urgency);
  return `
  ${ctx.ui.ibBusy ? `<div class="ib-busy" role="status"><span class="spin" aria-hidden="true"></span>${esc(ctx.ui.ibBusy.text)}<button class="btn small ghost" data-act="ib-stop">그만</button></div>` : ''}
  <div class="bento">${tiles.map((t) => t.html).join('')}</div>
  <p class="map-link"><a class="link" href="#map">부서 지도 보기</a></p>
  <datalist id="unit-list">${UNIT_CHOICES.map((u) => `<option value="${u}">`).join('')}</datalist>
  <div class="capbar" role="group" aria-label="기록하기">
    <label class="cap cap-photo${ctx.aiImages ? '' : ' off'}">${icon('camera')}<span>사진</span><input type="file" id="cap-file" accept="image/*" capture="environment" hidden ${ctx.aiImages ? '' : 'disabled'}></label>
    <button class="cap cap-say" data-act="cap-open">${icon('send')}<span>적기 · 말하기</span></button>
  </div>`;
}

// 누가 기록하나: 이름 칩. 고른 사람은 다음에도 그대로(가게 공용 폰·태블릿).
// 팀에 사장이 이미 있으면(웹앱) 자리표시 '사장님'을 덧붙이지 않는다 (사장이 두 번 보이던 문제)
export function teamOf(s) {
  const team = s.team || [];
  return team.some((m) => m.role === 'owner') ? team : [{ id: '', name: s.profile.ownerName || '사장님', role: 'owner' }, ...team];
}
// 모르는 사람이면 사장이 아니라 직원으로 본다 (안전한 쪽으로)
export function activeMember(s) {
  const t = teamOf(s);
  const key = s.settings.activeMember || '';
  return t.find((m) => m.id === key) || (key ? { id: key, name: '나', role: 'staff' } : t[0]);
}
export function whoChips(ctx) {
  if (ctx.ui && ctx.ui.web) return ''; // 웹앱: '누가'는 로그인한 사람. 남의 이름을 고를 수 없다
  const s = ctx.state;
  const t = teamOf(s);
  const cur = activeMember(s);
  if (t.length < 2) return `<p class="who-one muted small">기록하는 사람: ${esc(cur.name)} · <a href="#prefs">함께 일하는 사람 더하기</a></p>`;
  return `<div class="who" role="group" aria-label="누가 기록하나"><span class="muted small">누가</span>${t.map((m) => `<button type="button" class="chip who-c" data-act="who" data-id="${esc(m.id)}" aria-pressed="${m.id === cur.id}">${esc(m.name)}</button>`).join('')}</div>`;
}

export function captureSheetHtml(ctx) {
  const d = ctx.ui.sheet;
  return `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="cap-title"><div class="sheet-in">
    <header class="sheet-h"><h2 id="cap-title">${T('남기기', 'Notieren')}</h2><button class="icon-btn" data-act="close-sheet" aria-label="${T('닫기', 'Schließen')}">${icon('x')}</button></header>
    <div class="sheet-b">
      ${ctx.zbonTabs ? capTabs(d.mode === 'zbon' ? 'zbon' : 'receipt') : ''}
      ${ctx.zbonTabs && d.mode === 'zbon' ? zbonPanel(ctx) : `${ctx.captureTop || ''}
      ${whoChips(ctx)}
      ${ctx.captureTop ? `<p class="cap-or muted small">${T('또는 글로 적기', 'oder schreiben')}</p>` : ''}
      <textarea class="in cap-text" id="cap-text" rows="3" placeholder="${T('예: 양파 두 망 버림, 우유 2팩 남음', 'z. B. 2 Netze Zwiebeln weggeworfen, noch 2 Milch übrig')}" aria-label="${T('한마디', 'Notiz')}">${esc(d.text || '')}</textarea>
      ${ctx.captureTop ? '' : `<div class="cap-row"><label class="btn small${ctx.aiImages ? '' : ' off'}">${icon('camera')} ${T('사진', 'Foto')}<input type="file" id="cap-file" accept="image/*" capture="environment" hidden ${ctx.aiImages ? '' : 'disabled'}></label><span class="muted small">${T('납품서·영수증·메뉴판·근무표 사진도 돼요', 'Auch Lieferschein, Beleg, Speisekarte oder Schichtplan')}</span></div>`}
      <p class="note">${ctx.captureTop ? '' : T('키보드의 마이크 버튼으로 말해도 글로 들어옵니다. ', '')}${T('한 문장에 여러 가지를 적어도 카드 여러 장으로 나눠요.', 'Mehrere Dinge in einem Satz werden zu mehreren Karten.')}${activeMember(ctx.state).role === 'owner' ? ' 끝에 <b>?</b>를 붙이면 질문으로 받아 가게 숫자로 답해요.' : ''}</p>
      <div class="ex">${[...(T('', 'de') ? ['weggeworfen', 'übrig', 'leer', 'gekauft', 'verbraucht', 'Notiz:', 'Idee:'] : ['버림', '남음', '다 떨어짐', '샀음', '씀', '메모:', '아이디어:']), ...(ctx.state.profile.kind === 'home' || T('', 'de') ? [] : ['리뷰:']), ...(activeMember(ctx.state).role === 'owner' && ctx.state.profile.kind !== 'home' ? ['이번 달 제일 손해 보는 메뉴?'] : [])].map((x) => `<button type="button" class="chip" data-act="cap-add" data-q="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="actions"><button class="btn primary wide" data-act="cap-send">${ctx.ai ? T('AI에게 보내기', 'An die KI senden') : T('정리하기', 'Ordnen')}</button></div>
      <p class="muted small">${ctx.ai ? T('AI가 알아들은 것을 카드로 보여 드립니다. ✓를 눌러야 저장됩니다.', 'Die KI zeigt dir, was sie verstanden hat. Gespeichert wird erst mit ✓.') : T('AI 없이 기본 규칙으로 알아듣습니다. ✓를 눌러야 저장됩니다.', 'Ohne KI werden nur einfache koreanische Stichwörter erkannt. Gespeichert wird erst mit ✓.')}</p>`}
    </div></div></div>`;
}

// 기록실: 재고 · 폐기 · 메모 · 사건 기록
export function stockView(ctx, { extraHtml = '' } = {}) {
  const s = ctx.state;
  const month = ctx.today.slice(0, 7);
  const ws = wasteSummary(s, month);
  const pu = purchaseSummary(s, month);
  const byId = Object.fromEntries(s.ingredients.map((i) => [i.id, i]));
  const rows = Object.entries(s.stock || {})
    .map(([k, v]) => ({ i: byId[k], v }))
    .filter((x) => x.i)
    .sort((a, b) => (a.v.qty === 0) - (b.v.qty === 0) || b.v.at.localeCompare(a.v.at));
  const stockHtml = rows.length
    ? `<ul class="stock">${rows.map(({ i, v }) => `<li class="${v.qty === 0 ? 'out' : ''}"><span class="st-n">${esc(i.name)}</span><span class="st-q">${v.qty === 0 ? '없음' : `${formatNum(v.qty, 2)} ${esc(showUnit(v.unit))}`}</span><span class="st-w">${esc(koDate(localDay(v.at), false))} · ${esc(v.by)}</span></li>`).join('')}</ul>`
    : '<p class="note">아직 재고 기록이 없습니다. [남기기]에서 "우유 2팩 남음"처럼 한마디 남겨 보세요.</p>';
  const wasteList = (s.waste || []).filter((w) => w.at.slice(0, 7) === month).slice().reverse();
  const notes = (s.notes || []).filter((n) => !n.done).slice().reverse();
  const ev = (s.events || []).slice(-40).reverse();
  return `
  <section class="band">
    <div class="tiles bright">
      <div class="tile t-teal"><span class="k">이번 달 산 것</span><span class="v">${formatEuro(pu.cents)}</span><span class="s">가격 기록 ${pu.count}건</span></div>
      <div class="tile t-amber"><span class="k">이번 달 버린 것</span><span class="v">${ws.count && ws.unknown === ws.count ? "—" : formatEuro(ws.cents)}</span><span class="s">${ws.count}건${ws.unknown ? ` · 금액 모름 ${ws.unknown}` : ''}</span></div>
    </div>
  </section>
  ${(() => { const ob = orderBlock(ctx); return ob ? `<section class="band"><div class="tile-b">${ob.html}</div></section>` : ''; })()}
  <section class="band"><h2>재고 <span class="muted">마지막으로 말한 양</span></h2>${stockHtml}</section>
  ${notes.length ? `<section class="band"><h2>메모 · 인수인계</h2><ul class="notes">${notes.map((n) => `<li><p>${esc(n.text)}</p><p class="muted small">${esc(n.by)} · ${esc(koDate(localDay(n.at), false))} ${esc(hhmm(n.at))}</p><button class="btn small" data-act="note-done" data-id="${esc(n.id)}">처리함</button></li>`).join('')}</ul></section>` : ''}
  <section class="band more">
    ${acc('waste', `이번 달 버린 것 <span class="muted">${wasteList.length}</span>`, wasteList.length ? `<ul class="log">${wasteList.map((w) => `<li><time>${esc(koDate(localDay(w.at), false))}</time><span>${esc((byId[w.ingredientId] || {}).name || '?')} ${w.qty !== null ? `${formatNum(w.qty, 2)} ${esc(showUnit(w.unit))}` : ''}</span><b>${w.lossCents !== null ? formatEuro(w.lossCents) : '모름'}</b></li>`).join('')}</ul>` : '<p class="note">없습니다.</p>')}
    ${extraHtml}
    ${acc('events', `모든 기록 <span class="muted">${(s.events || []).length}</span>`, ev.length ? `<ul class="log">${ev.map((l) => `<li><time>${esc(koDate(localDay(l.at), false))} ${esc(hhmm(l.at))}</time><span>${esc(l.summary)}</span><b>${esc(l.by)}</b></li>`).join('')}</ul><p class="note">누가·언제·무엇을 했는지는 자동으로 남습니다. 평가용이 아니라, 누가 맡았는지 보이게 하려는 기록입니다.</p>` : '<p class="note">아직 없습니다.</p>')}
  </section>`;
}
