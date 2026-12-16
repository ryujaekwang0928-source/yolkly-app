// v6 "한 문": 탭 넷 + 가운데 남기기 하나 (설계기준 v6.0 §2)
// 사장: 지금 · 승인 · 기록 · 가게  /  직원: 지금 · 근무 · 맡은 일 · 나
// 화면은 지금 할 것 하나를 가장 크게. 나머지는 한 번 누르면 나온다.
import { coverApprovalItems } from './cover.js';
import { mailCard, mailApprovalItems, proposalSourceBadge } from './mail.js';
import { esc, hhmm, koDate, localDay, shopHour, acc } from '../dom.js';
import { icon, fi } from '../icons.js';
import { flowSection } from './flow.js';
import { menuEconomics, indexById, vatModeOf } from '../../core/cost.js';
import { activeMember, draftCard, whoChips, orderBlock } from './inbox.js';
import { approvalsHtml, shiftsTile } from './shifts.js';
import { orderSuggestions } from '../../advisor/order.js';
import { findingsHtml, cardHtml } from './agents.js';
import { ideasTile, ritualTile } from './rhythm.js';
import { photoTile } from './photos.js';
import { signals, basket, rail } from '../../advisor/basket.js';
import { staffing, pendingApprovals, pendingLeaves, slotsOf, memberName } from '../../shifts/plan.js';
import { RITUALS, currentRitual, isDone, windowOf } from '../../rhythm/rituals.js';
import { freshPhotoPosts, canMarketing, marketingLeads } from '../../advisor/photos.js';
import { reviewStats } from '../../advisor/reviews.js';
import { IDEA_STATUS } from '../../advisor/ideas.js';
import { formatEuro, formatPct } from '../../core/money.js';
import { bandOf, inPeak, peaksOf, peakLabel, PEAK_CHOICES, sortApprovals, timeSaved, hoursMin } from '../../now/now.js';
import { APP_VERSION } from './prefs.js';
import { DE_STATES, CITIES, placeName, hebesatz } from '../../rules/places.js';
import { regionSummary, nextQuestion } from '../../rules/engine.js';
import { holidaysFor, upcomingHolidays, HOLIDAY_DE } from '../../rules/holidays.js';
import { T, langSwitch } from '../i18n.js';
import { MODULES, MODULE_INFO, moduleOn } from '../../core/modules.js';
import { suppliersPanel } from './suppliers.js';
import { suppliersOf } from '../../core/suppliers.js';
import { INTENT_KO, SOURCE_KO } from '../../core/proposals.js';
import { PRESET_LABEL } from '../../rhythm/blocks.js';
import { floorEntry } from './floor.js';
import { floorStatus } from '../../floor/model.js';
import { bepCard, bepArea } from './countdown.js';
import { canHere, betaHides, PRICE_EUR, PLAN_COMPARE } from '../../core/plan.js';

// ── 탭 ──
export const OWNER_TABS = [['now', '지금', 'now'], ['approve', '승인', 'approve'], ['records', '기록', 'records'], ['shop', '가게', 'shop']];
export const STAFF_TABS = [['now', '지금', 'now'], ['shifts', '근무', 'shifts'], ['duty', '맡은 일', 'duty'], ['me', '나', 'me']];
// 탭 아래 화면 → 돌아갈 탭 (뒤로 가기·탭 강조)
export const PARENT = { blocks: 'shop', shifts: 'records', cost: 'records', tax: 'records', admin: 'records', stock: 'records', marketing: 'records', trends: 'records', intake: 'approve', verify: 'shop', prefs: 'shop' };
export const isOwner = (s) => activeMember(s).role === 'owner';
export const tabsFor = (s) => (isOwner(s) ? OWNER_TABS : STAFF_TABS);
// 직원 탭 이름은 독일어로도
const TAB_DE = { now: 'Jetzt', shifts: 'Schichten', duty: 'Aufgaben', me: 'Ich' };
export const tabLabel = (id, ko) => T(ko, TAB_DE[id] || ko);

export function tabOf(s, r) {
  const own = tabsFor(s).map((t) => t[0]);
  if (own.includes(r)) return r;
  if (r === 'floor') return isOwner(s) ? 'shop' : 'now';
  if (!isOwner(s) && r === 'marketing') return 'duty';
  return PARENT[r] || 'now';
}

export function navHtml(ctx, r, approveN) {
  const s = ctx.state;
  const cur = tabOf(s, r);
  const tabs = tabsFor(s);
  const item = ([id, label, ic]) => `<a class="tab${cur === id ? ' on' : ''}" href="#${id}"${cur === id ? ' aria-current="page"' : ''}>${fi(ic)}<span>${tabLabel(id, label)}</span>${id === 'approve' && approveN ? `<i class="tab-n" aria-label="승인할 것 ${approveN}건">${approveN > 9 ? '9+' : approveN}</i>` : ''}</a>`;
  const leave = `<button type="button" class="tab-leave" data-act="cap-open" aria-label="${T('남기기: 말하기·사진', 'Notieren: sprechen · Foto')}">${fi('leave')}<span>${T('남기기', 'Notieren')}</span></button>`;
  return `<nav class="tabs" aria-label="메뉴">${item(tabs[0])}${item(tabs[1])}${leave}${item(tabs[2])}${item(tabs[3])}</nav>`;
}

// ── 상태 알약 3개: 돈 · 기한 · 사람 (라벨 + 기호, 색만으로 말하지 않는다) ──
const MARK = { ok: '✓', warn: '!', bad: '!!' };
const PEOPLE = new Set(['근무', '휴가', '아이디어', '남기기']);
const PROPOSAL_KIND = { purchase: '영수증', order_draft: '발주', review_reply: '마케팅', shift_change: '근무', stock: '재고', hygiene: '위생' };
const FLAG_KO = {
  'missing:ingredient': '어느 재료인지 없음', 'new-ingredient': '처음 보는 재료(새로 만들어짐)', 'bad:qty': '양이 맞지 않음', 'bad:unit': '단위를 모름',
  'bad:amount': '금액이 없음', 'missing:vat-rate': '세율 없음', 'missing:date': '날짜 없음', 'bad:net': '세전 금액이 맞지 않음', 'price-jump': '지난번보다 단가가 30% 넘게 다름',
  'bad:temp': '온도 값이 맞지 않음', 'temp-out': '기준 온도를 벗어남(조치 적음)', 'temp-out-no-action': '기준 온도를 벗어남 · 조치가 없음', 'missing:device': '어느 기기인지 없음',
  'empty:lines': '품목이 없음', 'dropped:lines': '양이 없는 품목은 뺐음', 'missing:review': '리뷰를 찾을 수 없음', 'empty:text': '답글이 비어 있음', 'already-replied': '이미 답한 리뷰',
  'qty-implausible': '평소 양의 10배가 넘음 (잘못 들었을 수 있음)', 'cost-ratio-high': '이 값이면 원가율 경고선을 넘는 메뉴가 생김', 'stock-out': '다 떨어짐', 'stock-low': '평소 사는 양의 1/4 이하', 'receipt-total-mismatch': '줄 합계가 영수증 총액과 다름', 'vat-split-mismatch': '7%·19% 나눈 금액이 영수증과 다름', 'vat-rate-unknown': '세율을 못 읽은 줄이 있음',
  'missing:slot': '근무를 찾을 수 없음', 'missing:member': '받을 사람을 찾을 수 없음', 'open-swap': '이 근무에 진행 중인 바꾸기가 있음',
};
const ingName = (s, p) => ((s.ingredients || []).find((i) => i.id === p.ingredientId) || {}).name || p.name || '재료';
const qtyText = (q, u) => (Number.isFinite(q) ? `${String(q).replace('.', ',')} ${u === 'pc' ? '개' : u}` : '');
function proposalTitle(s, p) {
  const x = p.payload;
  if (p.intentType === 'purchase') return `${ingName(s, x)} ${qtyText(x.qty, x.unit)} · ${Number.isInteger(x.grossCents) ? formatEuro(x.grossCents) : '금액 없음'}`;
  if (p.intentType === 'stock') return `${ingName(s, x)} ${x.qty === 0 ? '다 떨어짐' : `${qtyText(x.qty, x.unit)} 남음`}`;
  if (p.intentType === 'hygiene') return `${x.device || '기기'} ${Number.isFinite(x.temp) ? `${String(x.temp).replace('.', ',')} °C` : ''}`;
  if (p.intentType === 'order_draft') return `${x.supplier || '거래처'}에 발주 ${x.lines.length}품목`;
  if (p.intentType === 'review_reply') return '리뷰 답글';
  if (p.intentType === 'shift_change') {
    const sl = s.shiftPlan.slots.find((y) => y.id === x.slotId);
    return `${sl ? `${koDate(sl.day, false)} ${sl.start}–${sl.end}` : '근무'} · ${x.kind === 'sick' ? '결근' : x.to ? `${memberName(s, x.to)}에게` : '넘기기'}`;
  }
  return INTENT_KO[p.intentType] || '제안';
}
function proposalBody(s, p) {
  const x = p.payload;
  if (p.intentType === 'purchase') return `<p class="ap-why">${esc([x.supplier, x.date ? koDate(x.date, false) : '', x.vatRate !== null ? `세율 ${Math.round(x.vatRate * 100)}%` : '', Number.isInteger(x.netCents) ? `세전 ${formatEuro(x.netCents)}` : ''].filter(Boolean).join(' · '))}${p.evidenceId ? ' · 원본 보관됨' : ''}</p>`;
  if (p.intentType === 'order_draft') return `<ul class="ap-why">${x.lines.slice(0, 8).map((l) => `<li>${esc(ingName(s, l))} ${esc(qtyText(l.qty, l.unit))}</li>`).join('')}</ul><p class="ap-why">승인하면 보낼 문장이 확정돼요. 보내기는 직접 해요.</p>`;
  if (p.intentType === 'review_reply') {
    const rv = (s.guestReviews || []).find((r) => r.id === x.reviewId);
    return `${rv ? `<p class="ap-why">“${esc(rv.text.slice(0, 140))}”</p>` : ''}<p>${esc(x.text)}</p><p class="ap-why">승인하면 답글 문장이 확정돼요. 올리기는 플랫폼에서 직접 해요.</p>`;
  }
  if (p.intentType === 'shift_change' && x.note) return `<p class="ap-why">${esc(x.note)}</p>`;
  return '';
}
const EDITABLE = new Set(['purchase', 'stock', 'hygiene', 'order_draft', 'review_reply', 'shift_change']);
// [수정]: 그 의도에서 고칠 수 있는 칸만. 저장하면 엔진이 다시 검사하고, 승인은 한 번 더 누른다.
function proposalEditor(p) {
  const x = p.payload;
  const f = (id, label, val, attrs = '') => `<label><span>${label}</span><input class="in" id="pe-${id}" value="${esc(val ?? '')}" ${attrs}></label>`;
  const area = (id, label, val) => `<label class="field"><span>${label}</span><textarea class="in" id="pe-${id}" rows="4">${esc(val || '')}</textarea></label>`;
  let body = '';
  if (p.intentType === 'purchase') body = `<div class="pe-grid">${f('name', '품목', x.name)}${f('qty', '양', x.qty, 'inputmode="decimal"')}${f('unit', '단위', x.unit)}${f('gross', '금액(세금 포함, €)', Number.isInteger(x.grossCents) ? (x.grossCents / 100).toFixed(2).replace('.', ',') : '', 'inputmode="decimal"')}<label><span>세율</span><select class="in" id="pe-vat"><option value="0.07"${x.vatRate === 0.07 ? ' selected' : ''}>7 %</option><option value="0.19"${x.vatRate === 0.19 ? ' selected' : ''}>19 %</option></select></label></div>`;
  else if (p.intentType === 'stock') body = `<div class="pe-grid">${f('qty', '남은 양', x.qty, 'inputmode="decimal"')}${f('unit', '단위', x.unit)}</div>`;
  else if (p.intentType === 'hygiene') body = `<div class="pe-grid">${f('temp', '온도(°C)', x.temp, 'inputmode="decimal"')}${f('action', '조치', x.action)}</div>`;
  else if (p.intentType === 'order_draft') body = area('message', '보낼 문장', x.message);
  else if (p.intentType === 'review_reply') body = area('text', '답글', x.text);
  else if (p.intentType === 'shift_change') body = `<div class="pe-grid">${f('note', '메모', x.note)}</div>`;
  return `${body}<div class="row-actions"><button class="btn primary" data-act="prop-save" data-id="${esc(p.id)}">고친 대로 저장</button><button class="btn ghost" data-act="prop-cancel">그만두기</button></div>`;
}
// 말에서 나온 제안이면 무엇으로 들렸는지 (받아쓰기가 틀렸는지 사장이 바로 알 수 있게)
function heardOf(s, p) {
  if (p.source !== 'voice' || !p.group) return '';
  const c = (s.captureLog || []).find((x) => x.group === p.group);
  return c && c.transcript ? `<p class="ap-why heard">들은 말: “${esc(c.transcript.slice(0, 160))}”</p>` : '';
}
function slotDays(s, p, today) {
  const sl = s.shiftPlan.slots.find((y) => y.id === p.payload.slotId);
  return sl ? Math.round((Date.parse(`${sl.day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000) : undefined;
}
const KIND_ICON = { 남기기: 'mic', 재고: 'order', 위생: 'hygiene', 근무: 'shifts', 휴가: 'vacation', 발주: 'order', 아이디어: 'idea', 세금: 'tax', 관청: 'tax', 가격: 'price', 영수증: 'intake', 마케팅: 'marketing', 'AI 제안': 'ai', '할 일': 'due' };
export function pills(ctx) {
  const s = ctx.state;
  const sg = signals(s, ctx.today, { checkPass: Boolean(ctx.check && ctx.check.allPass) });
  const money = sg.find((x) => x.id === 'money');
  const due = sg.find((x) => x.id === 'due');
  const f = (s.team || []).length || (s.shiftPlan.slots || []).length ? staffing(s, ctx.today) : null;
  const ppl = !f || f.closed ? { level: 'ok', text: f && f.closed ? '오늘 휴무' : '팀 없음', href: '#shifts' }
    : { level: f.st === 'ok' ? 'ok' : f.st === 'wait' ? 'warn' : 'bad', text: f.st === 'ok' ? '오늘 인원 다 참' : f.st === 'wait' ? '승인만 남음' : `${f.short}명 모자람`, href: '#shifts' };
  const open = ctx.ui.pill;
  const p = (id, name, x) => `<button type="button" class="pill pl-${x.level}${open === id ? ' open' : ''}" data-act="pill" data-v="${id}" aria-expanded="${open === id}"><span class="pl-ic">${fi(id)}</span><span class="pl-n">${name} <b aria-hidden="true">${MARK[x.level]}</b></span><span class="pl-t" title="${esc(x.text)}">${esc(x.short || x.text)}</span></button>`;
  return `<div class="pills" role="group" aria-label="가게 상태 · 누르면 펼쳐져요">${p('money', '돈', money)}${p('due', '기한', due)}${p('people', '사람', ppl)}</div>${open ? pillPanel(ctx, open) : ''}`;
}

// 알약을 누르면 바로 아래에 펼친다: 돈 = 원가율 높은 메뉴 3개, 기한 = 다음 3개, 사람 = 오늘 근무
function pillPanel(ctx, id) {
  const s = ctx.state;
  let body = '';
  if (id === 'money') {
    if (!(ctx.check && ctx.check.allPass)) body = '<p class="small">자체 검산이 통과하지 않아 원가 숫자를 숨겼어요. <a href="#verify">검산 보기 ›</a></p>';
    else {
      const byId = indexById(s.ingredients); const vm = vatModeOf(s.profile); const alert = s.settings.costAlertRatio;
      const rows = s.menus.filter((m) => !m.hidden).map((m) => ({ m, e: menuEconomics(m, byId, vm) })).filter((x) => x.e.costRatio !== null).sort((a, b) => b.e.costRatio - a.e.costRatio).slice(0, 3);
      const unfinished = s.menus.filter((m) => !m.hidden && menuEconomics(m, byId, vm).costRatio === null).length;
      body = rows.length ? `<ol class="pp-top">${rows.map(({ m, e }) => { const lv = e.costRatio > alert ? 'bad' : e.costRatio > alert * 0.85 ? 'warn' : 'ok'; return `<li><span class="pt-n">${esc(m.name)}</span><span class="pt-r pl-${lv}"><b aria-hidden="true">${MARK[lv]}</b> ${esc(formatPct(e.costRatio))}</span><span class="pt-s">한 그릇 남는 돈 ${esc(formatEuro(e.contributionCents))}</span></li>`; }).join('')}</ol>
        <p class="small muted">경고선 ${esc(formatPct(alert))}${unfinished ? ` · 미완성 메뉴 ${unfinished}개는 빠짐` : ''}</p>` : '<p class="small">원가가 계산된 메뉴가 아직 없어요.</p>';
      body += '<a class="link more-link" href="#cost">메뉴 원가 전체 ›</a>';
    }
  } else if (id === 'due') {
    const rl = rail(s, ctx.today).slice(0, 3);
    body = rl.length ? `<ol class="pp-top">${rl.map((x) => `<li><span class="pt-n">${esc(x.title)}</span><span class="pt-r pl-${x.late ? 'bad' : x.days <= 14 ? 'warn' : 'ok'}"><b aria-hidden="true">${x.late ? '!!' : x.days <= 14 ? '!' : '✓'}</b> ${x.late ? '지남' : x.days === 0 ? '오늘' : `D-${x.days}`}</span><span class="pt-s">${esc(x.label)}</span></li>`).join('')}</ol>` : '<p class="small">45일 안 기한이 없어요.</p>';
    body += '<a class="link more-link" href="#tax">세금·관청 전체 ›</a>';
  } else {
    const f = (s.team || []).length || (s.shiftPlan.slots || []).length ? staffing(s, ctx.today) : null;
    const slots = slotsOf(s, [ctx.today]);
    body = f && !f.closed ? `<ol class="pp-top">${f.rows.map((r) => `<li><span class="pt-n">${esc(r.tpl.label)}</span><span class="pt-r pl-${r.st === 'ok' ? 'ok' : r.st === 'wait' ? 'warn' : 'bad'}"><b aria-hidden="true">${r.st === 'ok' ? '✓' : '!'}</b> ${r.filled}/${r.need}</span><span class="pt-s">${esc(slots.filter((x) => !x.open && (x.label === r.tpl.label)).map((x) => memberName(s, x.memberId)).join(', ') || '아무도 없음')}</span></li>`).join('')}</ol>` : '<p class="small">오늘 근무가 없어요.</p>';
    body += '<a class="link more-link" href="#shifts">근무표 ›</a>';
  }
  return `<div class="pill-panel" role="region" aria-label="펼친 내용">${body}</div>`;
}

const orderPeek = (ctx) => orderSuggestions(ctx.state, ctx.today).filter((it) => !((ctx.ui.ordOff || {})[it.ingredientId])).map((it) => it.name);

// ── 승인 항목 모으기: 기한·금액 순 (설계 §2-4) ──
const BK = { admin: '관청', tax: '세금', price: '가격', intake: '영수증' };
export function approvalItems(ctx) {
  const s = ctx.state;
  // 승인 탭은 사장만 (설계 §2-4). 결근 사유·휴가 메모가 들어 있으므로 다른 사람에게는 비어 있어야 한다 (원칙 P1).
  if (!isOwner(s)) return [];
  const items = [];
  let order = 0;
  // 오늘 인원이 모자라면 그게 먼저 (펑크는 오늘 일)
  const f = (s.team || []).length ? staffing(s, ctx.today) : null;
  if (f && !f.closed && f.st === 'short') {
    const gaps = f.rows.filter((r) => r.st === 'short');
    items.push({ key: 'short', kind: '근무', days: 0, order: order++, late: true, title: `오늘 ${gaps.map((r) => `${r.tpl.label} ${r.short}명`).join(' · ')} 모자람`,
      html: `<p class="ap-k">근무 · <b>오늘</b></p><h3 class="ap-t">오늘 ${gaps.map((r) => `${esc(r.tpl.label)} ${r.short}명`).join(' · ')} 모자라요</h3><p class="ap-why">${gaps.map((r) => `${esc(r.tpl.label)} 필요 ${r.need} · 채움 ${r.filled}${r.open ? ` · 빈 근무 ${r.open}` : ''}`).join(' / ')}</p><div class="row-actions"><a class="btn primary" href="#shifts">근무표에서 채우기</a></div>` });
  }
  for (const c of basket(s, ctx.today)) {
    items.push({ key: c.key, kind: BK[c.kind] || '할 일', days: c.kind === 'price' || c.kind === 'intake' ? undefined : c.days, amountCents: c.kind === 'price' ? c.approve.cents : undefined, order: order++, title: c.title, late: c.late,
      html: `<p class="ap-k">${esc(BK[c.kind] || '')}${c.when ? ` · <b>${esc(c.when)}</b>` : ''}</p><h3 class="ap-t">${esc(c.title)}</h3>${c.sub ? `<p class="ap-why">${esc(c.sub)}</p>` : ''}
        <div class="row-actions">${c.approve ? `<button class="btn primary" data-act="bk-ok" data-key="${esc(c.key)}">${esc(c.approve.label)}</button>` : ''}<button class="btn ghost" data-act="bk-later" data-key="${esc(c.key)}">나중에</button><a class="btn link" href="${c.link}">자세히</a></div>` });
  }
  // 근무: 결정 하나에 카드 하나 (바꾸기·결근 대체·휴가 각각)
  const shHtml = approvalsHtml(ctx);
  const chunks = shHtml ? shHtml.split('<div class="sh-card">').slice(1).map((c) => `<div class="sh-card">${c}`.replace(/<\/section>$/, '')) : [];
  const dayOf = (c) => { const m = /data-id="([^"]+)"/.exec(c); const id = m && m[1]; const lv = (s.leaves || []).find((l) => l.id === id); if (lv) return lv.from; const w = (s.swaps || []).find((x) => x.id === id); const sl = w && s.shiftPlan.slots.find((x) => x.id === w.slotId); return sl ? sl.day : null; };
  for (const c of chunks) {
    const d = dayOf(c);
    const days = d ? Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${ctx.today}T00:00:00Z`)) / 86400000) : undefined;
    const isLeave = c.includes('data-act="lv-approve"');
    items.push({ key: `sh:${order}`, kind: isLeave ? '휴가' : '근무', days, order: order++, title: (/<b>([^<]+)<\/b>/.exec(c) || [, '근무 승인'])[1], html: `<p class="ap-k">${isLeave ? '휴가' : '근무 바꾸기'}${Number.isFinite(days) ? ` · <b>${days <= 0 ? '오늘' : `${days}일 뒤`}</b>` : ''}</p>${c}` });
  }
  // 말로 남긴 것(규칙 해석, AI 키 없을 때): 확인은 지금 탭의 카드에서
  const drafts = (s.inbox || []).length;
  if (drafts) items.push({ key: 'inbox', kind: '남기기', order: order++, title: `방금 남긴 것 ${drafts}건 확인`,
    html: `<p class="ap-k">남기기 · 말하기</p><h3 class="ap-t">방금 남긴 것 ${drafts}건 확인</h3><p class="ap-why">“${esc(String(s.inbox[0].text || s.inbox[0].name || '').slice(0, 80))}”${drafts > 1 ? ` 외 ${drafts - 1}건` : ''}</p><div class="row-actions"><a class="btn primary" href="#now">확인하러 가기</a></div>` });
  // 통합 제안 (사진·음성·전자 인보이스·에이전트): 돈·바깥 발신·근무 변경과, 바로 반영되지 못한 재고·위생
  for (const p of (s.proposals || []).filter((x) => x.status === 'pending')) {
    const kind = PROPOSAL_KIND[p.intentType] || '할 일';
    const err = p.engineCheck.status === 'error';
    const flags = p.engineCheck.flags.map((f) => FLAG_KO[f] || f);
    const editing = ctx.ui.propEdit === p.id;
    const same = p.group ? (s.proposals || []).filter((x) => x.group === p.group && x.status === 'pending').length : 0;
    items.push({ key: `pr:${p.id}`, kind, order: order++, title: proposalTitle(s, p), days: p.intentType === 'shift_change' ? slotDays(s, p, ctx.today) : undefined,
      amountCents: p.intentType === 'purchase' ? p.payload.grossCents : undefined, flag: p.engineCheck.status !== 'ok',
      html: `<p class="ap-k">${esc(INTENT_KO[p.intentType])} 제안 · ${p.source === 'email' ? '' : esc(SOURCE_KO[p.source] || '')}${proposalSourceBadge(p)}${p.source !== 'email' && p.actorName ? ` · ${esc(p.actorName)}` : ''}${p.at ? ` · ${esc(hhmm(p.at))}` : ''}${same > 1 ? ` · 같은 ${p.source === 'voice' ? '말' : '사진'}에서 ${same}건` : ''}${p.edited ? ' · 고침' : ''}</p><h3 class="ap-t">${esc(proposalTitle(s, p))}</h3>${heardOf(s, p)}${proposalBody(s, p)}
        ${flags.length ? `<p class="ap-why ${err ? 'warn-t' : ''}">${err ? '엔진 검사 오류: ' : '엔진 검산이 맞지 않아요: '}${flags.map(esc).join(' · ')}</p>` : '<p class="ap-why">엔진 검산 통과</p>'}
        ${editing ? proposalEditor(p) : `<div class="row-actions">${err ? '' : `<button class="btn primary" data-act="prop-ok" data-id="${esc(p.id)}">승인</button>`}${EDITABLE.has(p.intentType) ? `<button class="btn ghost" data-act="prop-edit" data-id="${esc(p.id)}">수정</button>` : ''}<button class="btn ghost" data-act="prop-no" data-id="${esc(p.id)}">거절</button></div>`}` });
  }
  const ob = orderBlock(ctx);
  if (ob && s.profile.kind !== 'home') {
    const sug = (ctx.state && orderPeek(ctx)) || [];
    items.push({ key: 'order', kind: '발주', days: ob.out ? 0 : 1, order: order++, title: `발주 ${ob.n}개${sug.length ? `: ${sug.slice(0, 3).join(', ')}` : ''}`,
      html: `<p class="ap-k">발주${ob.out ? ' · <b>다 떨어진 것 있음</b>' : ''}</p><h3 class="ap-t">${esc(`발주 ${ob.n}개${sug.length ? `: ${sug.slice(0, 3).join(', ')}` : ''}`)}</h3><p class="ap-why">재고 보고와 평소 사는 간격으로 계산했어요.</p><details class="ap-more"><summary class="btn primary">주문 메시지 보기</summary>${ob.html}</details>` });
  }
  if (canMarketing(s, activeMember(s)) && s.settings.mkOn !== false) {
    const fresh = freshPhotoPosts(s, ctx.today).length;
    const rv = reviewStats(s, ctx.today);
    if (fresh || rv.open) items.push({ key: 'mk', kind: '마케팅', days: rv.openLow ? 1 : undefined, order: order++, title: [fresh ? `올릴 사진 ${fresh}` : '', rv.open ? `답할 리뷰 ${rv.open}` : ''].filter(Boolean).join(' · '),
      html: `<p class="ap-k">마케팅</p><h3 class="ap-t">${[fresh ? `올릴 사진 ${fresh}장` : '', rv.open ? `답할 리뷰 ${rv.open}건` : ''].filter(Boolean).join(' · ')}</h3>${rv.openLow ? '<p class="ap-why">낮은 점수 리뷰가 답을 기다려요. 빨리 답할수록 좋아요.</p>' : '<p class="ap-why">캡션·답글 초안이 준비돼 있어요. 읽고 올리기만 하면 돼요.</p>'}<div class="row-actions"><a class="btn primary" href="#marketing">열기</a></div>` });
  }
  for (const x of (s.ideas || []).filter((i) => i.status === 'new')) {
    items.push({ key: `idea:${x.id}`, kind: '아이디어', order: order++, title: x.text.slice(0, 60),
      html: `<p class="ap-k">팀 아이디어 · ${x.anon || !x.by ? '이름 없이' : esc(x.by)}</p><h3 class="ap-t">${esc(x.text)}</h3><input class="in small-in" id="idr-${x.id}" data-idea-reply="${x.id}" placeholder="한 줄 답 (선택)" value="${esc(x.reply || '')}"><div class="row-actions"><button class="btn primary" data-act="idea-set" data-id="${x.id}" data-v="try">2주 시도</button><button class="btn ghost" data-act="idea-set" data-id="${x.id}" data-v="later">나중에</button><button class="btn ghost" data-act="idea-set" data-id="${x.id}" data-v="no">안 함</button></div>` });
  }
  const due2 = ideasTile(ctx);
  if (due2 && /2주 시험 끝/.test(due2.html)) items.push({ key: 'idea-due', kind: '아이디어', days: 0, order: order++, title: '2주 시험 끝난 아이디어', html: `<p class="ap-k">아이디어 · <b>결과 정하기</b></p>${due2.html.replace(/<div class="sec-head">.*?<\/div>/s, '').replace('<a class="link more-link" href="#stock">아이디어 전체 ›</a>', '')}` });
  const weekly = [...(s.agentRuns || [])].reverse().find((r) => r.agent === 'weekly' && (r.cards || []).some((c) => !r.acted[c.key]));
  if (weekly && isOwner(s)) for (const c of weekly.cards.filter((x) => !weekly.acted[x.key])) items.push({ key: `ai:${c.key}`, kind: 'AI 제안', order: order++, title: c.idea, html: `<p class="ap-k">AI 제안 · 2주 시험</p>${cardHtml(weekly, c)}` });
  if (canHere(ctx, 'cover')) for (const x of coverApprovalItems(ctx)) items.push({ ...x, order: order++ });
  for (const x of mailApprovalItems(ctx)) items.push({ ...x, order: order++ });
  return sortApprovals(items);
}
export const approvalCount = (ctx) => (isOwner(ctx.state) ? approvalItems(ctx).length : 0);

export function approveView(ctx) {
  if (!isOwner(ctx.state)) return '';
  const all = approvalItems(ctx);
  const kinds = [...new Set(all.map((x) => x.kind))];
  const f = kinds.includes(ctx.ui.apFilter) ? ctx.ui.apFilter : '';
  const items = f ? all.filter((x) => x.kind === f) : all;
  const chips = all.length > 5 && kinds.length > 1 ? `<div class="ex ap-filter" role="group" aria-label="종류로 거르기"><button type="button" class="chip" data-act="ap-filter" data-v="" aria-pressed="${!f}">전체 ${all.length}</button>${kinds.map((k) => `<button type="button" class="chip" data-act="ap-filter" data-v="${esc(k)}" aria-pressed="${f === k}">${esc(k)} ${all.filter((x) => x.kind === k).length}</button>`).join('')}</div>` : '';
  if (!items.length) return `<section class="band"><div class="calm-card"><p class="big-ok-mark" aria-hidden="true">✓</p><h2>결정할 것이 없어요</h2><p class="muted">근무 바꾸기·휴가·기한·가격·발주·게시물이 생기면 여기에 기한이 가까운 순서로 올라와요.</p></div></section>`;
  // 사람이 기다리는 것(직원 요청·아이디어)과 내가 할 일(발주·세금·관청·마케팅)을 나눈다
  const card = (x) => `<li class="ap-card${x.late || x.days < 0 ? ' late' : ''}${x.flag ? ' flag' : ''}" data-ap="${esc(x.key)}"><span class="ap-ic">${fi(KIND_ICON[x.kind] || 'approve')}</span>${x.html}</li>`;
  const team = items.filter((x) => PEOPLE.has(x.kind));
  const mine = items.filter((x) => !PEOPLE.has(x.kind));
  const list = (h, sub, xs) => (xs.length ? `<h2 class="tb-h ap-h">${h} <span class="muted small">${xs.length}</span></h2>${sub ? `<p class="muted small">${sub}</p>` : ''}<ol class="ap-list">${xs.map(card).join('')}</ol>` : '');
  return `<section class="band">${chips}
    ${list('팀이 기다려요', '근무 바꾸기·휴가·아이디어. 답하면 그 직원에게 알림이 가요.', team)}
    ${list('내가 할 일', '기한이 가까운 것부터, 금액이 큰 것부터. 버튼으로만 확정해요.', mine)}</section>`;
}

// ── 오늘 흐름 4줄: 오픈 · 납품 · 교대 · 마감 ──
function todayFlow(ctx) {
  const s = ctx.state; const day = ctx.today;
  const rec = (id) => ((s.rhythm || {})[day] || {})[id];
  const row = (id, label, hint) => {
    const r = rec(id);
    const done = isDone(s, day, id);
    return `<li class="${done ? 'done' : ''}"><span class="fl-ic">${fi(id === 'shift' ? 'handover' : id)}</span><b>${label} <span class="fl-mark" aria-hidden="true">${done ? '✓' : ''}</span></b><span>${done ? `${esc(r.by || '')} · ${esc(r.at ? hhmm(r.at) : '')}` : esc(hint)}</span>${done ? '' : `<button type="button" class="link-btn" data-act="rt-start" data-id="${id}">하기</button>`}</li>`;
  };
  const slots = slotsOf(s, [day]).filter((x) => !x.open);
  const openWho = slots.filter((x) => x.label === '오픈' || x.start < '12:00').map((x) => memberName(s, x.memberId));
  const closeWho = slots.filter((x) => x.label === '마감' || x.end >= '20:00').map((x) => memberName(s, x.memberId));
  return `<section class="band"><h2 class="tb-h">오늘 흐름</h2><ul class="flow4">
    ${row('open', '오픈', openWho.length ? `${openWho.slice(0, 2).join(', ')} 근무` : `${windowOf(s, 'open')[0]}시부터`)}
    ${row('delivery', '납품', '오면 사진 한 장')}
    ${row('shift', '교대', '한마디 인수인계')}
    ${row('close', '마감', closeWho.length ? `${closeWho.slice(0, 2).join(', ')} 근무` : '영업 끝')}</ul></section>`;
}

// 아침 브리핑(에이전트) → '지금' 맨 위 카드
export function briefCard(ctx) {
  const s = ctx.state;
  const r = [...(s.agentRuns || [])].reverse().find((x) => x.agent === 'brief' && x.day === ctx.today);
  if (!r || !isOwner(s)) return '';
  const top = r.findings.slice(0, 3);
  return `<section class="band brief"><p class="ap-k ai-k">${fi('ai')} AI 참모 · 아침 브리핑 · ${esc(hhmm(r.at))} <button type="button" class="link-btn" data-act="ai-open">더 보기</button></p><h2 class="brief-t">${esc(r.title)}</h2>
    ${r.lines.length ? `<p class="small muted">${r.lines.slice(0, 2).map(esc).join(' · ')}</p>` : ''}${findingsHtml(r, top)}
    <div class="row-actions ag-fb"><button type="button" class="btn small ghost" data-act="ag-help" data-run="${esc(r.key)}" aria-pressed="${r.fb && r.fb.helpful === true}">${r.fb && r.fb.helpful === true ? '✓ 도움됨' : '도움됨'}</button></div></section>`;
}

// 질문 답 (남기기에서 "~?"로 물은 것)
export function answerCard(ctx) {
  const s = ctx.state;
  const last = (s.chat || []).slice(-2);
  if (ctx.ui.chatBusy) return `<section class="band qa"><p class="ap-k">질문 답 · 엔진 숫자로</p><p class="small" id="chat-live">${esc(ctx.ui.chatBusy.text || '생각하는 중…')}</p></section>`;
  if (!ctx.ui.qaShow || last.length < 2 || last[1].role !== 'assistant') return '';
  return `<section class="band qa"><p class="ap-k">질문 답 · 엔진 숫자로</p><p class="qa-q">“${esc(last[0].content)}”</p><p>${esc(last[1].content).replace(/\n/g, '<br>')}</p>${last[1].unverified && last[1].unverified.length ? `<p class="small"><span class="stag st-soon">! 가게 숫자에 없는 값: ${esc(last[1].unverified.join(', '))}</span></p>` : ''}<button type="button" class="link-btn" data-act="qa-close">닫기</button></section>`;
}

// 첫 10분 (설계 §4-10): 가게를 막 만든 사장에게는 '지금 할 것'이 준비 단계다
export function firstTen(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home' || !isOwner(s)) return '';
  const steps = [
    { done: Number.isInteger(s.settings.openHour) || (s.settings.peak || []).length > 0, t: '영업시간·피크 정하기', why: '피크엔 앱이 조용해져요', href: '#shop' },
    { done: s.menus.length >= 1, t: '메뉴 하나 넣기', why: '원가율과 본전이 계산돼요', href: '#cost' },
    { done: (s.team || []).length >= 1, t: '함께 일하는 사람 이름 넣기', why: '근무표·인수인계가 열려요', href: '#prefs' },
  ];
  const left = steps.filter((x) => !x.done);
  if (!left.length || (s.events || []).length > 20) return '';
  return `<div class="now1 setup"><p class="now-k">처음 10분 · ${steps.length - left.length}/${steps.length}</p><h2>${esc(left[0].t)}</h2><p class="muted">${esc(left[0].why)}. 나머지는 쓰면서 채워져요.</p><a class="btn primary" href="${left[0].href}">지금 하기</a>
    <ol class="setup-l">${steps.map((x) => `<li class="${x.done ? 'done' : ''}"><span aria-hidden="true">${x.done ? '✓' : '·'}</span>${x.done ? esc(x.t) : `<a href="${x.href}">${esc(x.t)}</a>`}</li>`).join('')}</ol></div>`;
}

// ── 가입 후 첫 화면: 어디서 운영하세요? (주·도시에 맞춰 의무·공휴일·세율을 고른다) ──
export function placeOnboard(ctx) {
  const s = ctx.state;
  const p = s.profile;
  if (!isOwner(s) || ctx.ui.demo || s.sample || p.kind === 'home') return '';
  if (p.state && s.settings.placeSeen) return '';
  const stateSel = `<label class="field"><span>주 (Bundesland)</span><select class="in" id="ob-state" data-place="state"><option value="">고르세요</option>${Object.entries(DE_STATES).map(([k, n]) => `<option value="${k}"${p.state === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  if (!p.state) {
    return `<section class="band"><div class="now1 setup place-ob"><p class="now-k">처음 한 번만</p><h2>어디서 가게를 운영하세요?</h2><p class="muted">주와 도시에 따라 신고·허가, 공휴일, 영업세율이 달라요. 고르면 우리 가게에 해당하는 것만 보여 드려요.</p>${stateSel}</div></section>`;
  }
  const cities = CITIES[`DE-${p.state}`] || {};
  const citySel = Object.keys(cities).length > 1 || !p.city
    ? `<label class="field"><span>도시</span><select class="in" id="ob-city" data-place="city"><option value="">그 밖의 도시</option>${Object.entries(cities).map(([k, n]) => `<option value="${k}"${p.city === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`
    : '';
  const sum = regionSummary(s, ctx.today);
  const hs = hebesatz(p);
  const hol = holidaysFor(Number(ctx.today.slice(0, 4)), p.state, p.city).length;
  const q = nextQuestion(s, ctx.today);
  return `<section class="band"><div class="now1 setup place-ob"><p class="now-k">${esc(placeName(p))}</p><h2>이 지역에 맞췄어요</h2>
    ${citySel}
    <ul class="place-facts"><li><b>지킬 일 ${sum.total}개</b>${sum.local ? ` · 그중 ${p.state === 'BE' || p.state === 'HH' || p.state === 'HB' ? '이 도시' : '이 주'}만의 것 ${sum.local}개` : ''}</li><li><b>공휴일 ${hol}일</b> · 세금 기한에 반영</li>${hs ? `<li><b>영업세율 ${hs.rate} %</b> <span class="muted small">DIHK ${esc(hs.source.asOf)} 기준</span></li>` : ''}${sum.watch ? `<li><b>바뀔 수 있는 법 ${sum.watch}개</b> · 확정되면 알려 드려요</li>` : ''}</ul>
    ${q ? `<p class="small muted">질문 ${sum.asks}개만 답하면 더 정확해져요: ${esc(q.rule.ask.question)}</p>` : ''}
    <div class="nx-a"><a class="btn primary" href="#admin">할 일 보기</a><button class="btn ghost" data-act="place-ok">확인</button></div>
    <p class="muted small">출처가 확인된 것만 보여 드리고, 분기마다 법 변경을 다시 점검해요.</p></div></section>`;
}

// 지금 시각 (테스트는 ctx.hour 로 고정)
export const hourOf = (ctx) => (Number.isInteger(ctx && ctx.hour) ? ctx.hour : shopHour());

// ── 다가오는 공휴일 (주·도시 기준, 2주 안) ──
export function holidayNotice(ctx) {
  const s = ctx.state;
  const p = s.profile;
  if (!p.state || p.kind === 'home') return '';
  const list = upcomingHolidays(ctx.today, p.state, p.city, 14).filter((h) => !(s.settings.holSeen || []).includes(h.date));
  if (!list.length) return '';
  const h = list[0];
  const days = Math.round((Date.parse(h.date) - Date.parse(ctx.today)) / 864e5);
  const own = isOwner(s);
  const when = days === 0 ? T('오늘', 'heute') : days === 1 ? T('내일', 'morgen') : T(`${days}일 뒤`, `in ${days} Tagen`);
  if (!own) {
    const nm = T(h.name, HOLIDAY_DE[h.id] || h.name);
    return `<section class="band"><div class="hol-n" role="note"><span class="ar-ic">${fi('vacation')}</span><div class="hol-t"><p><b>${esc(T(koDate(h.date), `${Number(h.date.slice(8))}.${Number(h.date.slice(5, 7))}.`))} ${esc(nm)}</b> <span class="tag">${when} · ${T('공휴일', 'Feiertag')}</span></p>
    <p class="small muted">${T('근무표에서 이날 내 근무를 확인하세요.', 'Schau im Schichtplan, ob du an dem Tag arbeitest.')}</p>
    <div class="nx-a"><a class="btn small" href="#shifts">${T('근무표 보기', 'Schichtplan')}</a><button class="btn small ghost" data-act="hol-ok" data-v="${h.date}">${T('확인', 'OK')}</button></div></div></div></section>`;
  }
  return `<section class="band"><div class="hol-n" role="note"><span class="ar-ic">${fi('vacation')}</span><div class="hol-t"><p><b>${esc(koDate(h.date))} ${esc(h.name)}</b> <span class="tag">${when} · 공휴일</span></p>
    <p class="small muted">${own ? '문을 여는지 정하고 근무표를 확인하세요. 이날 걸린 세금 기한은 다음 평일로 미뤘어요.' : '근무표에서 이날 내 근무를 확인하세요.'}${list.length > 1 ? ` 2주 안에 공휴일이 ${list.length}개 있어요.` : ''}</p>
    <div class="nx-a"><a class="btn small" href="#shifts">근무표 보기</a><button class="btn small ghost" data-act="hol-ok" data-v="${h.date}">확인</button></div></div></div></section>`;
}

// ── 지금 할 것 1개 ──
export function nowOne(ctx, items, { skipRitual = false, blockPeak = false } = {}) {
  const s = ctx.state;
  const hour = hourOf(ctx);
  const drafts = s.inbox || [];
  if (drafts.length) return `<div class="now1"><div class="sec-head"><h2>방금 남긴 것 확인</h2><span class="car-count">${drafts.length}건</span></div>${draftCard(ctx, drafts[0], 0, drafts.length)}</div>`;
  // 타임라인 홈에서는 시간대 블록이 피크를 정한다 (영업시간 화면의 피크 설정과 어긋나도 한 곳만 따른다)
  if (!blockPeak && inPeak(s, hour)) return `<div class="now1 calm"><p class="now-k">피크 ${esc(peaksOf(s).filter(([a, b]) => hour >= a && hour < b).map(peakLabel).join(''))}</p><h2>지금은 손님에게 집중하세요</h2><p class="muted">${items.length ? `모아 둔 결정 ${items.length}개는 피크가 끝나면 보여 드려요.` : '급한 일은 없어요.'} 떠오른 건 [남기기]로 한마디만.</p></div>`;
  const overdue = items.find((x) => x.days < 0);
  const setup = overdue ? '' : firstTen(ctx);
  if (setup) return setup;
  // 타임라인 홈에서는 시간대 블록 체크리스트가 루틴을 대신한다 (같은 일을 두 번 보여 주지 않는다)
  const cur = skipRitual ? null : currentRitual(s, ctx.today, hour);
  if (cur) return `<div class="now1">${ritualTile(ctx).html}</div>`;
  const late = items.find((x) => x.late || x.days < 0);
  const top = late || items[0];
  if (top) return `<div class="now1"><p class="now-k">지금 할 것</p><div class="ap-card${late ? ' late' : ''}"><span class="ap-ic">${fi(KIND_ICON[top.kind] || 'approve')}</span>${top.html}</div></div>`;
  const next = rail(s, ctx.today)[0];
  return `<div class="now1 calm"><p class="big-ok-mark" aria-hidden="true">✓</p><h2>지금 할 일이 없어요</h2><p class="muted">${next ? `다음 기한: ${esc(next.title)} · ${next.days === 0 ? '오늘' : `${next.days}일 남음`}` : '다가오는 기한도 없어요.'}</p></div>`;
}

export function trendsCard(ctx) {
  const t = ctx.ui.trends;
  if (!isOwner(ctx.state) || !t || !t.month || (ctx.state.settings.trendsSeen || '') >= t.month) return '';
  // 이달 호: 우리 업종 지면이 있으면 그 헤드라인, 없으면 공통 지면 (기사 수 = 우리 업종 + 공통)
  const mine = (t.cats || {})[ctx.state.profile.category] || null;
  const head = (mine && mine.headline) || (t.common && t.common.headline) || '이달의 트렌드';
  const n = ((mine && mine.items) || []).length + ((t.common && t.common.items) || []).length;
  return `<section class="band"><a class="tile-link" href="#trends"><p class="ap-k">가게 신문 · ${esc(t.month)}</p><h2 class="tb-h">${esc(head)}</h2><p class="muted small">우리 가게에 맞는 기사 ${n}개 · 읽기 ›</p></a></section>`;
}

export function receiptCard(ctx) {
  const dow = (new Date(`${ctx.today}T12:00:00Z`).getUTCDay());
  if (!isOwner(ctx.state) || dow !== 0 || hourOf(ctx) < 17) return '';
  const r = timeSaved(ctx.state, ctx.today);
  if (!r.minutes) return '';
  return `<section class="band"><a class="tile-link" href="#shop"><p class="ap-k">이번 주 정리</p><h2 class="tb-h">행정·운영 시간 약 ${esc(hoursMin(r.minutes))} 아꼈어요</h2><p class="muted small">앱에서 끝낸 일 ${r.tasks}건 · 자세히 ›</p></a></section>`;
}

// 다음 결정 2개 미리보기 (지금 할 것 1개 다음)
export function nextDecisions(items) {
  return items.length > 1 ? `<section class="band"><div class="sec-head"><h2 class="tb-h">다음 결정</h2><a class="link" href="#approve">승인 ${items.length}개 모두 ›</a></div><ul class="ap-mini">${items.slice(1, 3).map((x) => `<li><span class="mini-ic">${fi(KIND_ICON[x.kind] || 'approve')}</span><span class="stag ${x.late || x.days < 0 ? 'st-late' : x.days <= 3 ? 'st-soon' : 'st-idle'}">${esc(x.kind)}</span> ${esc(x.title)}</li>`).join('')}</ul></section>` : '';
}

export function nowView(ctx, { inTimeline = false } = {}) {
  const s = ctx.state;
  const busy = !inTimeline && ctx.ui.ibBusy ? `<div class="ib-busy" role="status"><span class="spin" aria-hidden="true"></span>${esc(ctx.ui.ibBusy.text)}<button class="btn small ghost" data-act="ib-stop">그만</button></div>` : '';
  if (!isOwner(s)) {
    const me = activeMember(s);
    const peak = !inTimeline && inPeak(s, hourOf(ctx)); // 타임라인 안에서는 시간대 블록이 피크를 정한다
    const sh = shiftsTile(ctx);
    const cur = currentRitual(s, ctx.today, hourOf(ctx));
    const notes = (s.notes || []).filter((n) => !n.done).slice(-2).reverse();
    return `${busy}
      ${(s.inbox || []).length ? `<section class="band now1">${draftCard(ctx, s.inbox[0], 0, s.inbox.length)}</section>` : ''}
      ${inTimeline ? '' : holidayNotice(ctx)}
      ${peak ? `<section class="band"><div class="now1 calm"><h2>${T('피크 시간이에요', 'Stoßzeit')}</h2><p class="muted">${T('앱은 아무것도 묻지 않아요. 떠오른 건 [남기기]로 한마디만.', 'Die App fragt jetzt nichts. Was dir einfällt: kurz über [Notieren].')}</p></div></section>` : ''}
      ${sh ? `<section class="band">${sh.html}</section>` : ''}
      ${!peak && cur ? `<section class="band">${ritualTile(ctx).html}</section>` : ''}
      ${notes.length ? `<section class="band"><h2 class="tb-h">${T('받은 인수인계', 'Übergabe für dich')}</h2><ul class="notes">${notes.map((n) => `<li><p>${esc(n.text)}</p><p class="muted small">${esc(n.by)} · ${esc(hhmm(n.at))}</p><button class="btn small" data-act="note-done" data-id="${esc(n.id)}">${T('확인', 'Gelesen')}</button></li>`).join('')}</ul></section>` : ''}
      ${!peak ? (() => { const p = photoTile(ctx); return p ? `<section class="band">${p.html}</section>` : ''; })() : ''}
      <p class="muted small center">${T(`${esc(me.name)} 님 화면 · 이 기록은 직원 평가에 쓰지 않아요`, `Ansicht für ${esc(me.name)} · Einträge dienen nicht deiner Bewertung`)}</p>`;
  }
  const items = approvalItems(ctx);
  const peak = inPeak(s, hourOf(ctx));
  const preview = !peak ? nextDecisions(items) : '';
  return `${busy}
    ${placeOnboard(ctx)}
    ${pills(ctx)}
    ${holidayNotice(ctx)}
    ${answerCard(ctx)}
    <section class="band">${nowOne(ctx, items)}</section>
    ${peak ? '' : briefCard(ctx)}
    ${preview}
    ${s.profile.kind === 'home' ? '' : todayFlow(ctx)}
    ${ctx.ui.demo ? `<section class="band demo-flow"><h2 class="tb-h">흐름 그래프 <span class="muted small">체험 전용 · 들어온 것 → 장부 → 계산 → 판단 → 사람</span></h2><p class="small muted">점 하나를 누르면 그 기록이 어디로 이어지는지 불이 켜져요.</p>${flowSection(ctx)}</section>` : ''}
    ${peak ? '' : trendsCard(ctx)}
    ${receiptCard(ctx)}`;
}

// ── 기록 탭: 쓰는 영역만 (설계 §2-5) ──
export function recordAreas(ctx) {
  const s = ctx.state;
  const rows = [];
  const add = (id, href, name, level, label, why) => rows.push({ id, href, name, level, label, why });
  if ((s.team || []).length || (s.shiftPlan.slots || []).length) {
    const f = staffing(s, ctx.today);
    add('shifts', '#shifts', '근무', f.closed || f.st === 'ok' ? 'ok' : f.st === 'wait' ? 'warn' : 'bad', f.closed ? '휴무' : f.st === 'ok' ? '✓ 다 참' : f.st === 'wait' ? '승인 대기' : `! ${f.short}명 모자람`, f.closed ? '오늘은 필요 인원 0' : f.rows.map((r) => `${r.tpl.label} ${r.filled}/${r.need}`).join(' · '));
  }
  if (s.profile.kind !== 'home') {
    const t = (s.hygiene || []).filter((h) => localDay(h.at) === ctx.today);
    const bad = t.filter((h) => h.ok === false).length;
    add('hygiene', '#stock', '위생', bad ? 'bad' : t.length ? 'ok' : 'warn', bad ? `! 기준 넘음 ${bad}` : t.length ? `✓ 오늘 ${t.length}건` : '오늘 아직', bad ? '조치를 남겨 주세요' : '오픈·납품 루틴에서 저절로 쌓여요 (초안)');
  }
  if (s.menus.length) {
    const sg = signals(s, ctx.today, { checkPass: Boolean(ctx.check && ctx.check.allPass) }).find((x) => x.id === 'money');
    add('cost', '#cost', '원가', sg.level, sg.level === 'ok' ? '✓ 경고선 안' : '! 확인', sg.text);
  }
  if (Object.keys(s.stock || {}).length || (s.waste || []).length) {
    const outs = Object.values(s.stock || {}).filter((v) => v.qty === 0).length;
    add('stock', '#stock', '재고·폐기', outs ? 'warn' : 'ok', outs ? `! 떨어짐 ${outs}` : '✓', `재고 ${Object.keys(s.stock || {}).length}개 · 이번 달 폐기 ${(s.waste || []).filter((w) => w.at.slice(0, 7) === ctx.today.slice(0, 7)).length}건`);
  }
  if (s.profile.kind !== 'home') {
    const sg = signals(s, ctx.today, { checkPass: Boolean(ctx.check && ctx.check.allPass) }).find((x) => x.id === 'due');
    add('tax', '#tax', '세금·관청', sg.level, sg.level === 'ok' ? '✓' : sg.level === 'bad' ? '!! 지남' : '! 14일 안', sg.text);
    if (s.settings.mkOn !== false && (s.settings.mkOn === true || s.settings.insta || (s.photoPosts || []).length || (s.guestReviews || []).length)) {
      const fresh = freshPhotoPosts(s, ctx.today).length; const rv = reviewStats(s, ctx.today);
      add('marketing', '#marketing', '마케팅', rv.openLow ? 'warn' : 'ok', fresh || rv.open ? [fresh ? `올릴 사진 ${fresh}` : '', rv.open ? `답할 리뷰 ${rv.open}` : ''].filter(Boolean).join(' · ') : '✓', '인스타 · 리뷰 관리');
    }
    if (ctx.ui.trends && ctx.ui.trends.month) add('trends', '#trends', '가게 신문', 'ok', ctx.ui.trends.month, '매달 1일 업종별 트렌드 · 지난 호 보관');
  }
  {
    const q = s.intake.queue.length;
    const got = s.ingredients.reduce((n, i) => n + i.purchases.filter((p) => p.source === 'receipt').length, 0);
    if (q || got) add('intake', '#intake', '구입 증빙', q ? 'warn' : 'ok', q ? `! 확인 ${q}장` : `✓ ${got}줄`, q ? '확인해야 재료 가격에 들어가요' : '거래처 인보이스 → 재료 가격 · 원본 10년 보관');
  }
  return rows;
}

export function recordsView(ctx) {
  const rows = recordAreas(ctx);
  const tone = { ok: 'st-done', warn: 'st-soon', bad: 'st-late', idle: 'st-idle' };
  // 손익분기 방어선: 홈에서는 마감 칸에, 기록 탭에서는 언제든 (사장만 오는 탭)
  return `<section class="band"><ul class="areas bento2">${canHere(ctx, 'bep') ? bepArea(ctx) : ''}${rows.map((r) => `<li class="${r.level === 'bad' ? 'wide' : ''}"><a href="${r.href}" class="area"><span class="ar-ic">${fi(r.id)}</span><span class="ar-n">${esc(r.name)}</span><span class="stag ${tone[r.level] || 'st-idle'}">${esc(r.label)}</span><span class="ar-why">${esc(r.why)}</span><span class="ar-go" aria-hidden="true">›</span></a></li>`).join('')}</ul>
    ${(() => { const s = ctx.state; const have = new Set(rows.map((r) => r.id)); const more = [
      ['shifts', '#shifts', '근무표', '직원 근무·바꾸기·휴가'], ['cost', '#cost', '메뉴 원가', '메뉴 하나부터'], ['stock', '#stock', '재고·폐기', '"우유 2팩 남음"처럼 남기면 시작'],
      ['intake', '#intake', '구입 증빙', '거래처 인보이스 파일(XRechnung·ZUGFeRD)로 재료 가격 넣기'],
    ].filter(([id]) => !have.has(id) && (s.profile.kind !== 'home' || id === 'intake'));
      const mkOff = s.settings.mkOn === false || !have.has('marketing');
      return more.length || mkOff ? `<h2 class="tb-h more-h">더 쓸 수 있어요</h2><ul class="areas off bento2">${more.map(([id, href, n, w]) => `<li><a class="area" href="${href}"><span class="ar-ic">${fi(id)}</span><span class="ar-n">${esc(n)}</span><span class="stag st-idle">시작하기</span><span class="ar-why">${esc(w)}</span><span class="ar-go">›</span></a></li>`).join('')}${mkOff && s.profile.kind !== 'home' ? `<li><button type="button" class="area" data-act="mk-on-yes"><span class="ar-ic">${fi('marketing')}</span><span class="ar-n">마케팅</span><span class="stag st-idle">켜기</span><span class="ar-why">인스타 · 리뷰 관리</span><span class="ar-go">›</span></button></li>` : ''}</ul>` : ''; })()}
    <p class="muted small">쓰는 영역만 위에 보여요. 아래에서 시작하면 위로 올라가요.</p></section>
    ${ctx.ui.web ? exportBlock(ctx) : ''}`;
}

// 바깥으로 꺼내기: 검사관·세무사·직원에게 그대로 건네는 기록 (서버가 독일어 문서로 만든다)
const monthOpts = (today, n = 13) => Array.from({ length: n }, (_, i) => { const d = new Date(`${today.slice(0, 7)}-15T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
const monthLabel = (m) => T(`${m.slice(0, 4)}년 ${Number(m.slice(5))}월`, `${['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`);
const repLink = (ctx, kind, m, extra = '') => `/api/shops/${encodeURIComponent(ctx.ui.web.shopId)}/reports/${kind}?month=${m}${extra}`;
function exportBlock(ctx) {
  const m = ctx.ui.repMonth || monthOpts(ctx.today)[1];
  const pick = `<label class="field rep-m"><span>달</span><select class="in" data-rep-month>${monthOpts(ctx.today).map((x) => `<option value="${x}"${x === m ? ' selected' : ''}>${monthLabel(x)}</option>`).join('')}</select></label>`;
  const row = (kind, title, who, why) => `<li class="rep"><div><p class="ob-t">${title}</p><p class="ob-sub">${who} · ${why}</p></div>
    <div class="rep-a"><a class="btn small" href="${repLink(ctx, kind, m, '&back=records')}">보기·인쇄</a><a class="btn small ghost" href="${repLink(ctx, kind, m, '&format=csv')}" data-csv>CSV</a></div></li>`;
  return `<section class="band"><h2 class="tb-h">바깥으로 꺼내기</h2>
    <p class="muted small">검사·세무사·직원에게 그대로 건넬 수 있는 독일어 문서예요. 인쇄 화면에서 PDF로 저장할 수 있어요. 지금 상태에서 밀려난 옛 기록도 변경 기록에서 찾아 넣어요.</p>
    ${pick}<ul class="reps">
    ${row('hygiene', '위생 · 냉장·냉동 온도 기록', '위생 검사 때', 'Temperaturkontrolle')}
    ${row('hours', '근무시간 기록', '직원별 · 최저임금법 기록', 'Arbeitszeitnachweis')}
    ${row('month', '세무사 월간 묶음', '매달 세무사에게', '구입·현금·근무시간')}</ul></section>`;
}
// 직원: 내 근무시간 기록 (자기 것만)
export function myHoursBlock(ctx) {
  if (!ctx.ui.web) return '';
  const m = ctx.ui.repMonth || monthOpts(ctx.today)[0];
  return `<section class="band"><h2 class="tb-h">${T('내 근무시간 기록', 'Meine Arbeitszeiten')}</h2>
    <label class="field rep-m"><span>${T('달', 'Monat')}</span><select class="in" data-rep-month>${monthOpts(ctx.today, 6).map((x) => `<option value="${x}"${x === m ? ' selected' : ''}>${monthLabel(x)}</option>`).join('')}</select></label>
    <div class="rep-a"><a class="btn small" href="${repLink(ctx, 'hours', m, '&back=me')}">${T('보기·인쇄', 'Ansehen · Drucken')}</a><a class="btn small ghost" href="${repLink(ctx, 'hours', m, '&format=csv')}" data-csv>CSV</a></div>
    <p class="muted small">${T('출퇴근을 누른 기록 그대로예요. 문서는 독일어로 나와요.', 'Genau so, wie du ein- und ausgestempelt hast.')}</p></section>`;
}

// ── 가게 탭(사장) · 나(직원) ──
const SV_ICON = { closing: 'money', temps: 'hygiene', clock: 'shifts', handovers: 'handover', records: 'leave', buys: 'intake', swaps: 'approve', cover: 'people', orders: 'order', posts: 'marketing', catches: 'ai' };
// 이번 주 아낀 시간: 앱이 한 일을 앱이 센다 (묻지 않음). 큰 숫자 하나 + 많이 아낀 일 3개 + 계산 기준은 접어 둔다
function savedBlock(ctx) {
  const r = timeSaved(ctx.state, ctx.today);
  const top = r.items.slice(0, 3);
  const table = r.items.map((x) => `<li><span>${esc(x.label)}</span><span class="sv-calc">${x.count}건 × ${x.min}분</span><b>${esc(hoursMin(x.minutes))}</b><span class="sv-basis">${esc(x.basis)}</span></li>`).join('');
  return `<section class="band"><div class="sv-card">
    <p class="sv-k">이번 주 · ${esc(koDate(r.weekOf, false))}부터</p>
    ${r.minutes ? `<h2 class="sv-big">행정·운영 시간<br><b>약 ${esc(hoursMin(r.minutes))}</b> 아꼈어요</h2>
      <ul class="sv-top">${top.map((x) => `<li><span class="sv-ic">${fi(SV_ICON[x.key] || 'approve')}</span><span>${esc(x.label)} ${x.count}건</span><b>${esc(hoursMin(x.minutes))}</b></li>`).join('')}</ul>
      ${acc('sv-why', '<span class="small">어떻게 셌나요</span>', `<ul class="sv-table">${table}</ul><p class="muted small">이번 주 앱 안에서 끝낸 일만 세요. 일마다 앱 없이 직접 했을 때 보통 걸리는 시간을 곱한 추정이에요. 가게마다 다를 수 있어요.</p>`, { cls: 'flat' })}`
    : '<h2 class="sv-big">이번 주는 아직 <b>0분</b></h2><p class="muted small">온도 기록·인수인계·영수증 반영처럼 앱에서 일을 끝낼 때마다 여기 쌓여요.</p>'}
  </div></section>`;
}

// ── 구독 관리 (사장만, 서버에 Stripe 설정이 있을 때만). 플랜 차이는 오직 여기서만 보여 준다 ──
const PLAN_BADGE = { beta: '베타 이용 중 (Pro 체험)', trial: 'Pro 체험 중', canceled: '구독 끝남 · 읽기 전용' };
export function planCard(ctx) {
  const w = ctx.ui.web;
  const p = w && w.role === 'owner' ? w.plan : null;
  if (!p || p.billing !== true) return '';
  const badge = PLAN_BADGE[p.status] || (p.status === 'past_due' ? `${p.tier === 'starter' ? 'Starter' : 'Pro'} · 결제 확인 필요` : `${p.tier === 'starter' ? 'Starter' : 'Pro'} 구독 중`);
  const until = p.endsAt ? ` · ${esc(koDate(p.endsAt.slice(0, 10), false))}${p.status === 'canceled' ? '에 끝남' : '까지'}` : '';
  const mark = (v) => (v === true ? '<span class="pc-y" aria-label="포함">✓</span>' : v === false ? '<span class="pc-n" aria-label="없음">–</span>' : `<span class="pc-t">${esc(v)}</span>`);
  const table = `<table class="pc-table"><thead><tr><th></th><th>Starter<br><b>€${PRICE_EUR.starter}</b><span>/월</span></th><th>Pro<br><b>€${PRICE_EUR.pro}</b><span>/월</span></th></tr></thead>
    <tbody>${PLAN_COMPARE.map(([k, a, b]) => `<tr><td>${esc(k)}</td><td>${mark(a)}</td><td>${mark(b)}</td></tr>`).join('')}</tbody></table>
    <p class="muted small">세전(Netto) 금액, 부가세는 결제 화면에서 더해져요. 카드·SEPA 자동이체. 쿠폰 코드를 넣을 수 있어요. 어느 플랜이든, 해지해도 쌓인 기록 보기·독일어 문서·전체 내보내기·가게 지우기는 그대로예요.</p>`;
  const paying = (p.status === 'active' || p.status === 'past_due') && p.hasCustomer;
  const buttons = paying
    ? `<button type="button" class="btn primary" data-act="bill-portal">구독 관리</button>`
    : `<div class="pc-pick"><button type="button" class="btn" data-act="bill-checkout" data-tier="starter">Starter 선택</button><button type="button" class="btn primary" data-act="bill-checkout" data-tier="pro">Pro 선택</button></div>`;
  return foldCard('shop-plan', 'money', '구독 관리', `${badge}${until}`, `${table}${buttons}`);
}
// 모든 화면 맨 위: 해지(읽기 전용)·결제 실패일 때만 한 줄
export function planBanner(ctx) {
  const p = ctx.ui.web && ctx.ui.web.plan;
  if (!p) return '';
  if (p.effectiveTier === 'readonly') return `<p class="plan-banner" role="status">구독이 끝나 읽기 전용이에요. 기록 보기·독일어 문서·전체 내보내기·가게 지우기는 그대로 돼요.${ctx.ui.web.role === 'owner' && p.billing ? ' <a href="#shop">다시 구독하기 ›</a>' : ''}</p>`;
  if (p.status === 'past_due' && ctx.ui.web.role === 'owner') return `<p class="plan-banner warn" role="status">결제가 되지 않았어요. 결제 수단을 확인해 주세요.${p.billing && p.hasCustomer ? ' <button type="button" class="link-btn" data-act="bill-portal">결제 수단 변경</button>' : ''}</p>`;
  return '';
}

// 접는 카드: 한 줄(아이콘 · 제목 · 요약) → 누르면 펼침. 열림 상태는 다시 그려도 유지
function foldCard(key, ic, title, sub, body) {
  return `<section class="band">${acc(key, `<span class="fc-ic">${fi(ic)}</span><span class="fc-t"><b>${esc(title)}</b><span class="fc-s">${esc(sub)}</span></span>`, body, { cls: 'fold-card' })}</section>`;
}
// 켜고 끄는 줄 (슬라이드 스위치)
function switchRow(act, title, sub, on, { disabled = false } = {}) {
  return `<label class="sw-row${disabled ? ' off' : ''}"><span class="sw-txt"><b>${esc(title)}</b><span class="fc-s">${sub}</span></span><span class="sw"><input type="checkbox" role="switch" data-act="${act}"${on ? ' checked' : ''}${disabled ? ' disabled' : ''} aria-label="${esc(title)}"><span></span></span></label>`;
}

function hoursBlock(ctx) {
  const st = ctx.state.settings;
  const open = Number.isInteger(st.openHour) ? st.openHour : 10;
  const close = Number.isInteger(st.closeHour) ? st.closeHour : 22;
  const peaks = peaksOf(ctx.state);
  const chosen = Array.isArray(st.peak) && st.peak.length > 0;
  const has = (p) => peaks.some((q) => q[0] === p[0] && q[1] === p[1]);
  const sel = (id, v, from, to) => `<select class="in" data-hr="${id}" aria-label="${id === 'openHour' ? '여는 시각' : '닫는 시각'}">${Array.from({ length: to - from + 1 }, (_, i) => from + i).map((h) => `<option value="${h}"${h === v ? ' selected' : ''}>${h % 24}시</option>`).join('')}</select>`;
  const hol = ctx.state.profile.state ? upcomingHolidays(ctx.today, ctx.state.profile.state, ctx.state.profile.city, 60) : [];
  const body = `<div class="hp-card">
    <div class="hp-sec"><p class="hp-k">${fi('open')} 영업시간</p>
      <div class="hr-row"><label class="small">열어요 ${sel('openHour', open, 5, 14)}</label><label class="small">닫아요 ${sel('closeHour', close, 14, 27)}</label></div></div>
    <div class="hp-sec"><p class="hp-k">${fi('people')} 피크 시간 <span class="muted small">여러 개 고를 수 있어요</span></p>
      <div class="ex peak-ex" role="group" aria-label="피크 시간 (여러 개 선택)">${PEAK_CHOICES.map((p) => `<button type="button" class="chip pkc" data-act="peak-toggle" data-v="${p.join('-')}" aria-pressed="${has(p)}">${has(p) ? '✓ ' : ''}${peakLabel(p)}</button>`).join('')}</div>
      <p class="small">${chosen ? `고른 피크 ${peaks.length}개: <b>${esc(peaks.map(peakLabel).join(', '))}</b>` : `아직 안 골라서 업종 기본값(${esc(peaks.map(peakLabel).join(', '))})을 써요. 눌러서 우리 가게 시간으로 바꾸세요.`}</p>
      <p class="muted small">피크엔 급한 것 말고는 묻지 않아요. 아침·점심·저녁처럼 여러 번이면 모두 고르세요.</p></div>
    ${hol.length ? `<div class="hp-sec"><p class="hp-k">${fi('vacation')} 다가오는 공휴일 <span class="muted small">${esc(placeName(ctx.state.profile))}</span></p><ul class="hol">${hol.slice(0, 4).map((h) => `<li><span>${esc(koDate(h.date))}</span> ${esc(h.name)}</li>`).join('')}</ul></div>` : ''}
  </div>`;
  return foldCard('shop-hours', 'open', '영업시간 · 피크', `${open % 24}–${close % 24}시 · 피크 ${peaks.map(peakLabel).join(', ')}`, body);
}

// 서버가 있어야 열리는 것: 잊지 않게 가게 탭에 그대로 둔다 (가짜로 동작하는 척하지 않는다)
export const SOON = [
  { id: 'account', ic: 'me', t: '사람마다 로그인', what: '직원이 각자 이메일로 들어와요. 누가 남겼는지 이름을 고를 필요가 없어요.', now: '지금은 이름 칩을 눌러 고릅니다.', when: '웹앱 공사 1순위' },
  { id: 'perm', ic: 'verify', t: '서버가 권한 검사 (P7·P8)', what: '직원 휴대폰에는 매입가·마진·시급·매출이 아예 전달되지 않아요. 화면을 뜯어봐도 없어요.', now: '지금은 화면에서 숨기고 버튼을 막는 데까지예요.', when: '웹앱 공사 1순위' },
  { id: 'push', ic: 'approve', t: '알림에서 바로 승인', what: '근무 바꾸기·휴가·발주가 휴대폰 알림으로 와서 [승인]만 누르면 끝나요. 피크엔 급한 것만, 밤엔 아침 브리핑에 모아서 (P10).', now: '지금은 앱을 열어야 보여요.', when: '베타 전' },
  { id: 'mail', ic: 'mail', t: '가게 우편함', what: '가게 전용 주소로 인보이스·POS 리포트·배달 정산 메일을 전달만 하면 장부에 들어가요.', now: '지금은 사진을 찍거나 붙여 넣어요.', when: '베타 2주차' },
];
// 계정·가게 지우기와 법적 안내 (웹앱). 지우기는 이름이나 이메일을 다시 적어야 눌린다.
function accountBlock(ctx, owner) {
  const w = ctx.ui.web; const d = ctx.ui.del || '';
  const shop = (w.shops || []).find((x) => x.id === w.shopId) || {};
  const box = (kind, label, ph, warn) => `<div class="inv"><p class="small">${warn}</p>
    <input class="in" id="del-confirm" autocomplete="off" placeholder="${esc(ph)}">
    <div class="row-actions"><button class="btn small" data-act="del-go" data-kind="${kind}">${esc(label)}</button><button class="btn small ghost" data-act="del-no">${T('취소', 'Abbrechen')}</button></div></div>`;
  return `<section class="band"><div class="set-card"><h2 class="set-h">${fi('verify')} ${T('내 데이터', 'Meine Daten')}</h2>
    <a class="set-row" href="/datenschutz"><span>${T('개인정보 처리방침', 'Datenschutz')}</span><span class="ar-go" aria-hidden="true">›</span></a>
    <a class="set-row" href="/impressum"><span>Impressum</span><span class="ar-go" aria-hidden="true">›</span></a>
    <div class="set-danger">
    ${owner ? (d === 'shop' ? box('shop', '가게 지우기', shop.name || '가게 이름', `정말 지울까요? 인스타 연결·알림·초대는 바로 끊기고, 모든 기록은 <b>30일 뒤 완전히</b> 사라져요. 먼저 [설정 → 내보내기]로 받아 두세요. 확인을 위해 가게 이름 <b>${esc(shop.name || '')}</b>을 그대로 적어 주세요.`)
      : '<button class="btn small ghost" data-act="del-ask" data-kind="shop">가게 지우기</button>') : ''}
    ${d === 'acct' ? box('acct', T('계정 지우기', 'Konto löschen'), w.email, owner ? `이 계정(${esc(w.email)})과 로그인·알림 기록이 바로 지워져요. 사장으로 있는 가게가 있으면 가게부터 지워야 해요. 확인을 위해 이메일을 적어 주세요.` : T(`이 계정(${esc(w.email)})과 로그인·알림 기록이 바로 지워져요. 가게 기록에 적힌 내 이름은 사장님 가게에 남아요. 확인을 위해 이메일을 적어 주세요.`, `Dein Konto (${esc(w.email)}) mit Anmeldungen und Mitteilungen wird sofort gelöscht. Dein Name in den Einträgen des Ladens bleibt beim Laden. Zur Bestätigung gib deine E-Mail ein.`))
      : `<button class="btn small ghost" data-act="del-ask" data-kind="acct">${T('계정 지우기', 'Konto löschen')}</button>`}
    </div></div></section>`;
}

// 알림: 쓰는 영역 카드 안의 스위치 한 줄 (켤 수 없으면 이유를 줄 아래에)
function pushRow(ctx, title = T('알림', 'Mitteilungen')) {
  const p = ctx.ui.push || {};
  const why = T('근무 바꾸기·휴가·대타 요청과 결과. 피크엔 급한 것만', 'Schichttausch, Urlaub, Vertretung. In der Stoßzeit nur Dringendes');
  if (p.support === 'yes') return switchRow(p.state === 'on' ? 'push-off' : 'push-on', title, why, p.state === 'on', { disabled: Boolean(p.busy) });
  const reason = p.support === 'ios-install' ? T('아이폰은 Safari에서 공유 → 홈 화면에 추가한 뒤, 홈 화면의 Yolkly로 열면 켤 수 있어요', 'iPhone: in Safari Teilen → Zum Home-Bildschirm, dann von dort öffnen')
    : p.support === 'blocked' ? T('이 기기에서 막혀 있어요. 브라우저 설정 → 사이트 설정에서 허용해 주세요', 'Blockiert. In den Browser-Einstellungen erlauben')
      : T('이 브라우저는 알림을 지원하지 않아요', 'Dieser Browser unterstützt keine Mitteilungen');
  return switchRow('push-on', title, reason, false, { disabled: true });
}

function soonBlock(web) {
  const list = web ? SOON.filter((x) => x.id !== 'account' && x.id !== 'perm' && x.id !== 'push') : SOON;
  return `<section class="band soon"><h2 class="tb-h">곧 열려요 <span class="muted small">${web ? '로그인과 서버 권한 검사는 열렸어요' : '자체 웹앱으로 옮기며'}</span></h2>
    <ul class="soon-l bento2">${list.map((x) => `<li><span class="ar-ic">${fi(x.ic)}</span><b class="sn-t">${esc(x.t)}</b><span class="stag st-idle">${esc(x.when)}</span><p class="small sn-w">${esc(x.what)}</p><details class="sn-d"><summary class="small muted">지금은?</summary><p class="small muted">${esc(x.now)}</p></details></li>`).join('')}</ul></section>`;
}

// 웹앱: 이 사람이 로그인 계정이 있나 / 초대 중인가
function webState(ctx, m) {
  const w = ctx.ui.webMembers;
  if (!ctx.ui.web || !w || m.role === 'owner') return '';
  if (w.members.some((x) => x.key === m.id)) return ' <span class="tag ok-t">계정 있음</span>';
  const p = w.pending.find((x) => x.key === m.id);
  if (p) return ` <span class="tag">초대 보냄 · ${esc(p.email)}</span>`;
  return ` <button class="btn small" data-act="invite-pick" data-key="${esc(m.id)}" data-name="${esc(m.name)}">초대</button>`;
}

export function shopView(ctx) {
  const s = ctx.state;
  const mk = s.settings.mkOn !== false;
  const floor = s.floorMap && !betaHides(ctx, 'floorMap') ? floorEntry(ctx, floorStatus(s, ctx.today).counts) : ''; // 베타 1차: 숨김
  const team = ctx.ui.web ? s.team : [{ id: '', name: s.profile.ownerName || '사장님', role: 'owner' }, ...s.team];
  const staffN = team.filter((m) => m.role !== 'owner').length;
  // 권한 위임: 직원마다 맡길 일을 스위치로. 지금 서버가 실제로 열어 주는 위임은 마케팅 하나라 그것만 보여 준다
  const staff = team.filter((m) => m.role !== 'owner');
  const ownerRow = team.filter((m) => m.role === 'owner').map((m) => `<li class="dg-p"><span class="dg-n"><b>${esc(m.name)}</b> <span class="tag">사장</span></span><span class="fc-s">모든 권한 · 돈·바깥으로 나가는 일은 사장 버튼으로만</span></li>`).join('');
  const staffRows = staff.map((m) => `<li class="dg-p"><span class="dg-n"><b>${esc(m.name)}</b> <span class="tag">직원</span>${m.minijob ? ' <span class="tag">미니잡</span>' : ''}${webState(ctx, m)}</span>
      ${s.profile.kind === 'home' ? '' : switchRow('mk-lead', '마케팅 맡기기', '사진→게시물 준비, 리뷰 답글 초안, 손님 리뷰 보기', m.marketing === true).replace('data-act="mk-lead"', `data-act="mk-lead" data-id="${esc(m.id)}"`)}</li>`).join('');
  const teamBody = `<p class="fc-s dg-why">직원 휴대폰에는 매입가·판매가·현금·세금·다른 사람 시급이 맡긴 일과 상관없이 가지 않아요. 맡긴 일은 언제든 끌 수 있어요.</p>
      <ul class="dg-list">${ownerRow}${staffRows || '<li class="dg-p"><span class="fc-s">아직 직원이 없어요. 아래에서 초대하면 여기서 사람마다 맡길 일을 고를 수 있어요.</span></li>'}</ul>
      ${ctx.ui.web ? `<div class="inv"><p class="small"><b>직원 초대</b> · 이메일로 링크가 가요.</p>
        <div class="hr-row"><input class="in" id="inv-name" maxlength="30" placeholder="이름" autocomplete="off"><input class="in" id="inv-email" type="email" inputmode="email" placeholder="이메일" autocomplete="off"></div>
        <button class="btn small primary" data-act="invite-send">초대 보내기</button>${ctx.ui.inviteLink ? `<p class="small">개발 모드 링크: <a href="${esc(ctx.ui.inviteLink)}">${esc(ctx.ui.inviteLink.slice(0, 48))}…</a></p>` : ''}</div>
        <p class="muted small dg-me">${esc(ctx.ui.web.email)}로 들어와 있어요 · <button class="btn small ghost" data-act="logout">나가기</button></p>`
    : '<p class="muted small">지금은 이름을 골라 쓰는 방식이라 화면에서 숨기는 것까지만 돼요. <a href="#prefs">팀 이름 넣기·빼기 ›</a></p>'}`;
  const mkN = staff.filter((m) => m.marketing).length;
  // 기능 켜기/끄기 (기본 전부 켜짐). 끄면 루틴 항목과 입구만 숨고 기록은 그대로 남는다
  const mods = s.profile.kind === 'home' ? '' : MODULES.map((k) => switchRow('mod-toggle', T(MODULE_INFO[k].ko, MODULE_INFO[k].de), esc(T(MODULE_INFO[k].sub.ko, MODULE_INFO[k].sub.de)), moduleOn(s, k)).replace('data-act="mod-toggle"', `data-act="mod-toggle" data-k="${k}"`)).join('');
  const areas = [
    mods,
    s.profile.kind === 'home' ? '' : switchRow('mk-on', '마케팅', '사진→게시물, 리뷰 답글, 인스타 올리기', mk),
    ctx.ui.web ? pushRow(ctx) : '',
  ].filter(Boolean).join('');
  return `${planCard(ctx)}${savedBlock(ctx)}${floor}
    ${mailCard(ctx)}
    ${foldCard('shop-team', 'people', '권한 위임', staffN ? `직원 ${staffN}명 · 마케팅 담당 ${mkN}명` : '아직 직원 없음 · 초대하면 맡길 일을 골라요', teamBody)}
    ${s.profile.kind === 'home' ? '' : hoursBlock(ctx)}
    ${s.profile.kind === 'home' ? '' : (() => { const sc = suppliersOf(s).filter((c) => !c.hidden); const open = sc.filter((c) => !c.mode).length; return foldCard('shop-sup', 'order', '거래처', sc.length ? `${sc.length}곳${open ? ` · 주문 방식 미정 ${open}곳` : ''}` : '영수증을 찍으면 저절로 생겨요', suppliersPanel(ctx)); })()}
    ${areas ? `<section class="band"><div class="set-card"><h2 class="set-h">${fi('prefs')} 기능 켜기/끄기</h2><p class="fc-s">${T('끄면 루틴과 버튼에서만 빠져요. 기록은 지우지 않고, 다시 켜면 그대로 보여요.', 'Ausschalten blendet nur Aufgaben und Knöpfe aus. Einträge bleiben.')}</p>${areas}</div></section>` : ''}
    ${ctx.ui.web ? `<section class="band"><div class="set-card"><h2 class="set-h">${fi('globe')} 이 기기의 언어</h2><div class="set-row lang-row"><span class="fc-s">${T('직원 화면은 독일어로도 나와요. 사장 화면은 한국어 그대로예요.', 'Mitarbeiter-Ansichten gibt es auch auf Deutsch.')}</span>${langSwitch()}</div></div></section>` : ''}
    ${ctx.ui.web ? accountBlock(ctx, true) : soonBlock(false)}
    <section class="band"><h2 class="tb-h">더 보기</h2><ul class="areas">
      ${s.profile.kind === 'home' ? '' : `<li><a class="area" href="#blocks"><span class="ar-ic">${fi('now')}</span><span class="ar-n">시간대별 운영 설정</span><span class="ar-why">${esc(PRESET_LABEL[s.settings.businessPreset] || '')} · 시간대 ${(s.settings.timeBlocks || []).length}개 · 지금 화면이 시간에 따라 바뀌어요</span><span class="ar-go">›</span></a></li>`}
      <li><a class="area" href="#verify"><span class="ar-ic">${fi('verify')}</span><span class="ar-n">숫자 검증</span><span class="ar-why">원가 계산이 맞는지 스스로 검산</span><span class="ar-go">›</span></a></li>
      <li><a class="area" href="#prefs"><span class="ar-ic">${fi('prefs')}</span><span class="ar-n">설정</span><span class="ar-why">가게 정보 · 백업 · 내보내기 · AI 일지</span><span class="ar-go">›</span></a></li></ul>
      <p class="muted small">Yolkly ${esc(APP_VERSION.split(' · ')[0])}</p></section>`;
}

const IDEA_DE = { new: 'neue Idee', try: 'wird ausprobiert', later: 'später', no: 'diesmal nicht', worked: 'hat funktioniert', meh: 'eher nicht' };
export function meView(ctx) {
  const s = ctx.state;
  const me = activeMember(s);
  const mine = (s.ideas || []).filter((x) => x.by === me.name).slice(-3).reverse();
  return `<section class="band"><h2 class="tb-h">${T(`${esc(me.name)} 님`, esc(me.name))}</h2>${whoChips(ctx)}
    <p class="small">${T('이 기록은 직원 평가에 쓰지 않아요. 결근 사유와 휴가 메모는 사장님만 봐요.', 'Diese Einträge dienen nicht deiner Bewertung. Gründe für Ausfälle und Urlaubsnotizen sieht nur die Leitung.')}</p></section>
    <section class="band"><div class="set-card"><h2 class="set-h">${fi('globe')} ${T('언어', 'Sprache')}</h2><div class="set-row lang-row"><span class="fc-s">${T('이 기기에서 보는 언어', 'Sprache auf diesem Gerät')}</span>${langSwitch()}</div></div></section>
    ${ctx.ui.web ? `<section class="band"><div class="set-card"><h2 class="set-h">${fi('approve')} ${T('알림', 'Mitteilungen')}</h2>${pushRow(ctx, T('이 기기로 받기', 'Auf diesem Gerät'))}</div></section>` : ''}
    ${myHoursBlock(ctx)}
    ${ctx.ui.web ? accountBlock(ctx, false) : ''}
    ${mine.length ? `<section class="band"><h2 class="tb-h">${T('내 아이디어', 'Meine Ideen')}</h2><ul class="idl">${mine.map((x) => `<li><p>${esc(x.text)}</p><p class="muted small"><span class="stag st-idle">${esc(T(IDEA_STATUS[x.status], IDEA_DE[x.status] || IDEA_STATUS[x.status]))}</span>${x.reply ? ` · ${T('사장님', 'Leitung')}: "${esc(x.reply)}"` : ''}</p></li>`).join('')}</ul></section>` : ''}
    ${ctx.ui.web ? '' : `<section class="band"><p class="muted small">Yolkly ${esc(APP_VERSION.split(' · ')[0])}</p></section>`}`;
}

export function dutyView(ctx, marketingHtml) {
  const s = ctx.state;
  const me = activeMember(s);
  const floor = s.floorMap && canHere(ctx, 'floorMap') ? floorEntry(ctx, floorStatus(s, ctx.today).counts) : ''; // 3D 가게 지도: 홈에서 이리로 (Starter 현장 화면엔 없음)
  if (canMarketing(s, me) && marketingHtml) return floor + marketingHtml;
  return `${floor}<section class="band"><div class="calm-card"><h2>${T('맡은 일이 없어요', 'Keine Aufgaben übertragen')}</h2><p class="muted">${T('사장님이 마케팅·근무표·발주·위생을 맡기면 여기에 나타나요.', 'Überträgt dir die Leitung z. B. Marketing, Bestellungen oder Hygiene, erscheint es hier.')}</p></div></section>
    <section class="band">${ritualTile(ctx).html}</section>`;
}

// ── AI 참모: 모든 사장 화면 오른쪽 위 버튼 하나 → 시트 하나 ──
// 아침 브리핑 · 마감 점검 · 이번 주 제안 · 물어보기. 숫자는 엔진이, 결정은 사장님이.
const latestRun = (s, agent) => [...(s.agentRuns || [])].reverse().find((r) => r.agent === agent);
export function aiCount(ctx) {
  const s = ctx.state;
  if (!isOwner(s) || s.profile.kind === 'home') return 0;
  const b = latestRun(s, 'brief');
  const w = latestRun(s, 'weekly');
  return (b && b.day === ctx.today ? b.findings.filter((f) => f.level === 'bad' || f.level === 'warn').length : 0) + (w ? (w.cards || []).filter((c) => !w.acted[c.key]).length : 0);
}
export function aiButton(ctx) {
  if (!isOwner(ctx.state) || ctx.state.profile.kind === 'home' || !canHere(ctx, 'ai')) return '';
  const n = aiCount(ctx);
  return `<button type="button" class="ai-btn" data-act="ai-open" aria-label="AI 참모 열기${n ? ` · 볼 것 ${n}개` : ''}">${fi('ai')}<span>AI 참모</span>${n ? `<i class="ai-n">${n > 9 ? '9+' : n}</i>` : ''}</button>`;
}
const AI_EX = ['이번 달 제일 손해 보는 메뉴?', '이번 주 버린 돈은 얼마?', '다음 주 인원 모자란 날은?', '본전까지 하루 몇 그릇?'];
export function aiSheetHtml(ctx) {
  const s = ctx.state;
  const b = latestRun(s, 'brief'); const c = latestRun(s, 'close'); const w = latestRun(s, 'weekly');
  const wn = w ? (w.cards || []).filter((x) => !w.acted[x.key]).length : 0;
  const block = (r, label, empty) => r ? `<section class="ai-sec"><p class="ap-k">${esc(label)} · ${esc(r.day.slice(5).replace('-', '/'))} ${esc(hhmm(r.at))}</p><h3 class="ap-t">${esc(r.title)}</h3>${findingsHtml(r, r.findings.slice(0, 4))}</section>` : `<section class="ai-sec"><p class="ap-k">${esc(label)}</p><p class="small muted">${esc(empty)}</p></section>`;
  const last = (s.chat || []).slice(-2);
  const qa = ctx.ui.chatBusy ? `<div class="ai-qa"><p class="small" id="chat-live">${esc(ctx.ui.chatBusy.text || '가게 숫자를 보는 중…')}</p></div>`
    : last.length === 2 && last[1].role === 'assistant' ? `<div class="ai-qa"><p class="qa-q">“${esc(last[0].content)}”</p><p>${esc(last[1].content).replace(/\n/g, '<br>')}</p>${last[1].unverified && last[1].unverified.length ? `<p class="small"><span class="stag st-soon">! 가게 숫자에 없는 값: ${esc(last[1].unverified.join(', '))}</span></p>` : ''}</div>` : '';
  return `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ai-title"><div class="sheet-in ai-sheet">
    <header class="sheet-h"><h2 id="ai-title"><span class="ai-mark">${fi('ai')}</span> AI 참모</h2><button class="icon-btn" data-act="close-sheet" aria-label="닫기">${icon('x')}</button></header>
    <div class="sheet-b">
      <p class="small muted">숫자는 가게 기록에서 계산하고, 결정은 사장님이 합니다. 직원 화면에는 나오지 않아요.</p>
      <section class="ai-sec ai-ask"><p class="ap-k">물어보기</p>
        <div class="ex">${AI_EX.map((q) => `<button type="button" class="chip" data-act="ai-ex" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <div class="ai-in"><input class="in" id="ai-q" placeholder="예: 라테 원가율은?" value="${esc(ctx.ui.draftQ || '')}" aria-label="질문"><button class="btn primary" data-act="ai-ask"${ctx.ui.chatBusy ? ' disabled' : ''}>묻기</button></div>
        ${qa}</section>
      ${block(b && b.day === ctx.today ? b : null, '아침 브리핑', '매일 아침 앱을 열면 어제 기록과 오늘 일을 정리해요.')}
      ${block(c, '마감 점검', '마감 뒤 빠진 기록(온도·현금·근무)을 찾아 다음 날 알려요.')}
      <section class="ai-sec"><p class="ap-k">이번 주 제안 · 2주 시험</p>${wn ? `<p class="small">시험해 볼 만한 제안 <b>${wn}개</b>가 승인 탭에 있어요.</p><button class="btn primary" data-act="ai-weekly">제안 보기</button>` : '<p class="small muted">월요일마다 지난주 기록을 보고 시험해 볼 만한 것을 골라요. 기록이 쌓일수록 정확해져요.</p>'}</section>
    </div></div></div>`;
}
