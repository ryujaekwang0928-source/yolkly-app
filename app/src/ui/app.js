// 앱의 뼈대: 상태, 저장, 화면 전환, 이벤트.
import { MODULES, MODULE_INFO, moduleOn, normalizeModules } from '../core/modules.js';
import { esc, bang, acc, carousel, openKeys, trackAccordions, todayIso, koDate, daysBetween, dday, hhmm, localDay, shopHour } from './dom.js';
import { icon } from './icons.js';
import { mountOrbit } from './orbit.js';
import { costView, newMenuDraft, menuEditorHtml, saveMenuDraft, newIngDraft, ingEditorHtml, saveIngDraft } from './views/cost.js';
import { taxView, legalPicker, stepsOf } from './views/tax.js';
import { adminView, placePicker } from './views/admin.js';
import { verifyView } from './views/verify.js';
import { intakeView } from './views/intake.js';
import { advisorView, advisorModel, propsSheetHtml } from './views/advisor.js';
import { buildInsights } from '../advisor/insights.js';
import { signals, basket, rail, withLog, LEVEL, addDaysIso, SOON_DAYS } from '../advisor/basket.js';
import { prefsView } from './views/prefs.js';
import { inboxView, captureSheetHtml, stockView, activeMember } from './views/inbox.js';
import { orderSuggestions, orderMessage, supplierMessage } from '../advisor/order.js';
import * as SUP from '../core/suppliers.js';
import { ritualTile, ritualSheetHtml, ideasTile, draftsSection, devicesOf } from './views/rhythm.js';
import { applyAgentRuns } from '../agents/agents.js';
import { cleanAuthorities } from '../rules/packets.js';
import { RITUALS, clockIn, clockOut, recordTemps, recordCash, markStep, finishRitual, currentRitual, isDone } from '../rhythm/rituals.js';
import { decide, IDEA_STATUS } from '../advisor/ideas.js';
import { flowSection, flowMini } from './views/flow.js';
import { reviewsTile, marketingTile } from './views/guest.js';
import { trendsTile, trendsView } from './views/trends.js';
import { agentsTile } from './views/agents.js';
import { shiftsView, shiftsTile } from './views/shifts.js';
import * as SH from '../shifts/plan.js';
import { placeKey } from '../rules/places.js';
import { demoBar } from './views/demo.js';
import { checkOutput } from '../guard/guard.js';
import { contextFor } from '../guard/context.js';
import { demoStateAt, SCENES } from '../demo/demo.js';
import { RULES } from '../rules/registry.js';
import { dueAgents } from '../agents/agents.js';
import { cleanIssue, CATS } from '../advisor/trends.js';
import { draftReply, replyPrompt, THEMES, isReview } from '../advisor/reviews.js';
import { postCandidates, captionDraft, postPrompt, weekKey } from '../advisor/marketing.js';
import { menuEconomics as _me, indexById as _ix, vatModeOf as _vm } from '../core/cost.js';
import { parseText, interpretPrompt, photoPrompt, normalizeEvent, matchIngredient } from '../inbox/parse.js';
import { applyEvent } from '../inbox/apply.js';
import { suggestIngredient } from '../intake/receipt.js';
import { briefPrompt, chatInput, unverifiedNumbers } from '../advisor/brief.js';
import { runSelfCheck } from '../core/selfcheck.js';
import { breakEven } from '../core/breakeven.js';
import { menuEconomics, indexById, vatModeOf } from '../core/cost.js';
import { formatEuro, formatPct, parseEuro, parseNumber } from '../core/money.js';
import { upcomingEvents, generateTaxLoop } from '../tax/loop.js';
import { obligationPlan } from '../rules/engine.js';
import { CITIES, onlyCity } from '../rules/places.js';
import { cleanRuleUpdates } from '../rules/updates.js';
import { emptyState, normalize, DEPARTMENTS, sourceStats, newId, upsertMenu } from '../store/schema.js';
import { localRepo, memoryRepo, dbRepo, createSaver, demoSafe, photoStore, hasContent } from '../store/repo.js';
import { apiFetch, probe, apiRepo, serverSample, pushSupport, pushState, pushOn, pushOff, apiPhotoStore, instaInfo, instaConnect, instaUnlink, instaPost, INSTA_BACK, INSTA_ERR, evidenceUpload, evidenceList, outboxFor, captureCaps, sendCapture, sttLang, setSttLang } from '../store/api.js';
import { compressPhoto, startRecording, canRecord } from './capture.js';
import { floorView, mountFloor } from './views/floor.js';
import { coverStaffHtml } from './views/cover.js';
import { mailDraftReady } from './views/mail.js';
import { timelineView } from './views/timeline.js';
import { canHere, betaHides } from '../core/plan.js';
import { checkZbon, confirmZbon, zbonFromAi, zbonPrompt, toCents, ISSUE_TEXT } from '../core/zbon.js';
import { planBanner } from './views/v6.js';
import { openCover, respondCover, approveCover, closeCover } from '../shifts/plan.js';
import { coverShareText, waShareUrl, coverLink } from '../shifts/share.js';
import { showIosHint, hideIosHint } from './ioshint.js';
import { floorStatus } from '../floor/model.js';
import { captureBar, lastHeard, heardSummary, heardStrip } from './views/capture.js';
import { blockNow, blocksView, currentBlock } from './views/blocks.js';
import { applyOnboarding, addDays } from '../core/onboard.js';
import { OB_KINDS, staffOnboardView } from './views/auth.js';
import { hyLink } from './views/timeline.js';
import { checkItem, buildPreset, PRESET_LABEL } from '../rhythm/blocks.js';
import { batonCards } from './views/baton.js';
import { addHandover, splitNotes, openingBriefing, briefingFacts } from '../advisor/baton.js';
import { fence, UNTRUSTED_RULE } from '../guard/guard.js';
import { readEInvoiceFile, draftFromEInvoice } from '../intake/einvoice.js';
import { decideProposal, editProposal, INTENT_KO } from '../core/proposals.js';

// [수정] 칸 읽기: 의도마다 고칠 수 있는 칸만
function readProposalEdit(p) {
  const v = (f) => { const el = document.getElementById(`pe-${f}`); return el ? el.value.trim() : null; };
  const num = (f) => { const x = v(f); if (x === null || x === '') return undefined; const n = Number(x.replace(',', '.')); return Number.isFinite(n) ? n : undefined; };
  const patch = {};
  const set = (k, val) => { if (val !== undefined && val !== null) patch[k] = val; };
  if (p.intentType === 'purchase') {
    set('name', v('name')); set('qty', num('qty')); set('unit', v('unit'));
    const g = v('gross'); if (g !== null) { const c = parseEuro(g); if (c !== null) { patch.grossCents = c; patch.netCents = null; } }
    const r = v('vat'); if (r) patch.vatRate = Number(r);
  } else if (p.intentType === 'stock') { set('qty', num('qty')); set('unit', v('unit')); }
  else if (p.intentType === 'hygiene') { set('temp', num('temp')); set('action', v('action')); }
  else if (p.intentType === 'order_draft') set('message', v('message'));
  else if (p.intentType === 'review_reply') set('text', v('text'));
  else if (p.intentType === 'shift_change') set('note', v('note'));
  return patch;
}
import { authView, AUTH_ERR, LOGO } from './views/auth.js';
import { initLang, setLang, T, LANG } from './i18n.js';
import { marketingView, marketingHomeTile } from './views/marketing.js';
import { aiButton, aiSheetHtml, navHtml, nowView, approveView, recordsView, shopView, meView, dutyView, approvalCount, tabOf, isOwner as v6Owner, OWNER_TABS, STAFF_TABS, PARENT, tabLabel } from './views/v6.js';
import * as PP from '../advisor/photos.js';
import { weeklyReceipt, peaksOf, timeSaved } from '../now/now.js';
import { sampleData } from '../store/sample.js';
import { REASON_TEXT } from '../core/units.js';
import { receiptPrompt, draftFromExtraction, manualDraft, emptyLine, applyDraft, lineProblems } from '../intake/receipt.js';

const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const check = runSelfCheck();
const app = document.getElementById('app');
const sheetRoot = document.getElementById('sheet');
const toastEl = document.getElementById('toast');

let state = emptyState();
let repo = memoryRepo();
// 저장 창구는 이 함수 하나로만 만든다: 체험 중이면 진짜 저장소에 쓰지 않는다
function makeSaver(r, opts = {}) { return createSaver(demoSafe(r, () => Boolean(ui.demo)), opts); }
let saver = makeSaver(repo);
let saveStatus = 'idle';
let sample = null;
let dbh = null; // 공유 저장소 손잡이 (사진 원본용)
let downloads = null; // 파일 내려받기 (사진 저장)
let mcp = null; // 사장님 claude.ai 커넥터 (Windsor·Cloudinary)
let photos = photoStore(() => dbh, () => Boolean(ui.demo));
let aiImages = false;
const ui = { sheet: null, taxYear: null, startStep: 0, inStart: false, unmount: null, verifyFilter: 'all', reviewer: '', intakeBusy: null, briefBusy: null, chatBusy: null, briefTried: new Set(), guideOpen: false, draftQ: '', resetArmed: 0 };
try { ui.reviewer = localStorage.getItem('gage-reviewer') || ''; } catch { /* 저장소 없음 */ }

const WHERE = { db: '공유 저장소', local: '이 기기', memory: '임시(새로고침하면 사라짐)' };
const ctx = {
  get state() { return state; },
  get today() { return todayIso(); },
  get whereSaved() { return WHERE[repo.kind]; },
  get aiImages() { return aiImages; },
  get ai() { return Boolean(sample); },
  ui,
  check,
  commit(next) {
    state = normalize({ ...next, updatedAt: new Date().toISOString() });
    saver.queue(state);
    scheduleRender();
  },
};

function toast(msg, undoState) {
  ui.undo = undoState || null;
  toastEl.innerHTML = `<span>${esc(msg)}</span>${undoState ? `<button type="button" class="toast-undo" data-act="undo">${T('되돌리기', 'Rückgängig')}</button>` : ''}`;
  toastEl.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { toastEl.hidden = true; ui.undo = null; }, undoState ? 6000 : 2800);
}
// 실수 허용: 누른 일은 6초 안에 되돌릴 수 있다. 되돌린 것도 기록에 남는다.
function commitUndoable(next, msg) {
  const prev = state;
  ctx.commit(next);
  toast(msg, prev);
}

const SAVE_LABEL = { idle: '', get saving() { return T('저장 중…', 'Speichert …'); }, get saved() { return T('저장됨', 'Gespeichert'); }, get failed() { return T('저장 실패', 'Nicht gespeichert'); } };
function onStatus(s) {
  saveStatus = s;
  const el = document.querySelector('.save');
  if (el) {
    el.className = `save ${s}`;
    el.textContent = SAVE_LABEL[s];
  }
  if (s === 'failed') toast('저장하지 못했습니다. 연결과 권한을 확인해 주세요.');
}

// ---------- 화면들 ----------
const ROUTE_TITLE = { marketing: '마케팅', shifts: '근무표', trends: '가게 신문', map: '기록실', stock: '재고·기록', ai: 'AI 참모', prefs: '설정', today: '관제실', cost: '메뉴원가', tax: '세금 루프', admin: '행정·일정', verify: '검증', intake: '구입 증빙', blocks: '시간대별 운영 설정', floor: '3D 가게 지도', start: '시작하기' };
const DEPT_ROUTE = { marketing: 'marketing', stock: 'stock', control: 'today', cost: 'cost', tax: 'tax', admin: 'admin', verify: 'verify', intake: 'intake', ai: 'ai' };

// 세금·행정 일정을 하나로 모은 "다가오는 일"
function upcomingAll(s, days = 400) {
  const today = ctx.today;
  const tax = upcomingEvents(s.profile, today).map((e) => ({ date: e.date, title: e.title, href: '#tax', who: e.who, color: 'var(--blue)', kind: 'tax' }));
  const adm = obligationPlan(s, today)
    .filter((x) => x.open && x.due)
    .map((x) => ({ date: x.due, title: x.rule.title, href: '#admin', who: 'gov', where: x.where, overdue: x.overdue, color: 'var(--violet)', kind: 'admin' }));
  return [...tax, ...adm].filter((e) => e.overdue || daysBetween(today, e.date) <= days).sort((a, b) => a.date.localeCompare(b.date));
}

function homeView() {
  const next = upcomingAll(state)[0];
  const be = breakEven(state);
  const bits = [];
  if (next) bits.push(`<a href="${next.href}" class="chip"><i style="background:${next.color}"></i>${esc(next.title)} · <b>${dday(daysBetween(ctx.today, next.date))}</b></a>`);
  else if (!state.profile.legalForm) bits.push('<a href="#tax" class="chip"><i style="background:var(--blue)"></i>사업자 유형을 고르면 일정이 나옵니다</a>');
  if (be.status === 'ok') bits.push(`<a href="#cost" class="chip"><i style="background:var(--amber)"></i>손익분기 하루 <b>${be.platesPerDayRounded}</b>그릇</a>`);
  if (state.intake.queue.length) bits.push(`<a href="#intake" class="chip"><i style="background:var(--teal)"></i>확인할 영수증 <b>${state.intake.queue.length}</b></a>`);
  return `<section class="home"><div class="orbit" id="orbit"></div><nav class="strip" aria-label="요약">${bits.join('')}</nav></section>`;
}

const BK_KIND = { admin: ['관청', 'var(--violet)'], tax: ['세금', 'var(--blue)'], price: ['가격', 'var(--amber)'], intake: ['영수증', 'var(--teal)'] };
function stackHtml(cards) {
  const KIND = BK_KIND;
  const top = cards[0];
  const stack = top
    ? `<div class="stack" id="stack" data-n="${cards.length}">
        ${cards.slice(1, 3).map((_, i) => `<div class="scard ghost g${i + 1}" aria-hidden="true"></div>`).join('')}
        <article class="scard top${top.late ? ' late' : ''}" style="--c:${KIND[top.kind][1]}" data-key="${esc(top.key)}" tabindex="0" aria-label="${esc(top.title)}. 왼쪽으로 밀면 나중에">
          <p class="tc-k">${KIND[top.kind][0]}${top.when ? ` · <b>${esc(top.when)}</b>` : ''}</p>
          <h3 class="tc-t">${esc(top.title)}</h3>
          ${top.sub ? `<p class="tc-s">${esc(top.sub)}</p>` : ''}
          <div class="row-actions">
            <button class="btn ghost" data-act="bk-later" data-key="${esc(top.key)}">나중에</button>
            ${top.approve ? `<button class="btn primary" data-act="bk-ok" data-key="${esc(top.key)}">${esc(top.approve.label)}</button>` : ''}
            <a class="btn link" href="${top.link}">자세히</a>
          </div>
          <span class="swipe-hint later" aria-hidden="true">나중에</span>
        </article>
      </div>
      <p class="note stack-hint">왼쪽으로 밀면 내일 다시 보여 줍니다. 돈·기한이 걸린 일은 버튼으로만 확정합니다.</p>`
    : '<div class="scard top calm" style="--c:var(--green)"><p class="tc-k">바구니</p><h3 class="tc-t">지금 누를 일이 없습니다</h3><p class="tc-s">기한이 3주 안으로 들어오거나 가격이 바뀌면 여기에 한 장씩 올라옵니다.</p></div>';
  return stack;
}
function railBlock(rl) {
  const railHtml = rl.length
    ? `<ol class="rail">${rl.map((x) => `<li class="${x.late ? 'late' : x.days <= SOON_DAYS ? 'soon' : ''}"><a href="${x.kind === 'tax' ? '#tax' : '#admin'}"><b>${x.label}</b><span>${esc(x.title)}</span><i>${x.late ? '지남' : x.days === 0 ? '오늘' : x.days === 1 ? '내일' : `${x.days}일`}</i></a></li>`).join('')}</ol>`
    : '<p class="note">45일 안에 기한이 있는 일이 없습니다.</p>';
  return railHtml;
}

// 관제실 = 시안 D1 사장님 홈: 신호등 3줄(무엇이 문제인지) → 오늘의 바구니(지금 무엇을 누를지) → 기한 레일(내일·이번 달)
function todayView() {
  const s = state;
  const today = ctx.today;
  const sig = signals(s, today, { checkPass: check.allPass });
  const cards = basket(s, today);
  const rl = rail(s, today);
  const lights = sig.map((x) => `<a class="sig sig-${x.level}" href="${x.href}"><span class="sig-dot" aria-hidden="true"></span><span class="sig-l">${LEVEL[x.level]}</span><span class="sig-b"><span class="sig-n">${esc(x.name)}</span><span class="sig-t">${esc(x.text)}</span></span><span class="sig-go" aria-hidden="true">›</span></a>`).join('');
  const stack = stackHtml(cards);
  const railHtml = railBlock(rl);
  const log = (s.log || []).slice(-12).reverse();
  const logHtml = log.length
    ? `<ul class="log">${log.map((l) => `<li><time>${esc(koDate(localDay(l.at), false))} ${esc(hhmm(l.at))}</time><span>${esc(l.what)}</span><b>${esc(l.by)}</b></li>`).join('')}</ul><p class="note">누르는 순간 이름과 시각이 자동으로 남습니다. 누가 맡았는지 보이게 하려는 기록이며, 평가용이 아닙니다.</p>`
    : '<p class="note">아직 기록이 없습니다. 바구니에서 무언가를 누르면 이름과 시각이 자동으로 남습니다.</p>';
  return `
  <section class="band"><h2 class="sr">가게 상태</h2><div class="sigs">${lights}</div></section>
  <section class="band"><h2>흐름 그래프 <span class="muted">들어온 것 → 장부 → 계산 → 판단 → 사람</span></h2>${flowSection(ctx)}</section>
  <section class="band">
    <div class="sec-head"><h2>오늘의 바구니</h2>${cards.length ? `<span class="car-count">남은 ${cards.length}장</span>` : ''}</div>
    ${stack}
  </section>
  <section class="band">
    <h2>기한 레일 <span class="muted">내일 · 이번 달</span></h2>
    ${railHtml}
  </section>
  <section class="band more">${acc('log', `최근 기록 <span class="muted">${(s.log || []).length}</span>`, logHtml)}</section>`;
}

const FROZEN_TEXT = {
  sales: 'POS 월말 정산표로 메뉴별 판매량을 받아, 많이 팔리지만 남는 게 적은 메뉴를 찾습니다.',
  alert: '마감이 다가오면 먼저 알려 줍니다. 처음에는 사람이 직접 보내고, 세 번 반복한 뒤 자동으로 바꿉니다.',
  labor: '시간대별 매출과 인건비를 겹쳐, 문을 열수록 손해인 시간대를 찾습니다.',
  ai: '"재료비는 줄이고 가격은 올릴 메뉴"처럼 여러 칸을 엮는 질문에 우리 가게 숫자를 근거로 답합니다.',
  external: '상권, 도시 정보, 외식 트렌드. 우리 가게 데이터가 쌓인 뒤, 우리 가게에 해당하는 것만 붙입니다.',
};
function frozenView(id) {
  const d = DEPARTMENTS.find((x) => x.id === id);
  if (!d) return '<section class="band"><p>없는 화면입니다.</p></section>';
  return `<section class="band frozen-v"><div class="hero empty"><p class="k">${esc(d.name)} · 준비 중</p><p class="lead">${esc(FROZEN_TEXT[id] || d.line)}</p><p class="tag">${esc(d.gate || '')}</p>
    ${acc('why-frozen', '왜 아직 안 여나요', '<p>톱니는 하나씩 끼웁니다. 앞 칸이 실제 가게에서 돌아간 뒤에 이 칸을 엽니다. 앞 칸 없이 열면 빈 화면이 됩니다.</p>', { cls: 'flat' })}</div></section>`;
}

function startView() {
  const p = state.profile;
  const step = ui.startStep;
  const N = 4;
  const dots = Array.from({ length: N }, (_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('');
  let body = '';
  if (step === 0) {
    body = `<h1 class="q">반갑습니다.<br>어떻게 불러 드릴까요?</h1>
      <label class="field"><span>이름</span><input class="in big" id="st-name" data-start="ownerName" value="${esc(p.ownerName)}" placeholder="예: 김민수" autocomplete="name"></label>
      <label class="field"><span>가게 이름 (선택)</span><input class="in" id="st-shop" data-start="shopName" value="${esc(p.shopName)}" placeholder="예: 서울식당"></label>
      <div class="actions"><button class="btn primary" data-act="start-next">가게로 시작</button><button class="btn ghost" data-act="load-sample">예시 가게 보기</button></div>
      <div class="dm-entry"><p><b>가상 체험</b> · 직원 8명 한식당의 하루를 13장면으로 따라가 봅니다. 사장과 직원 화면을 오가며, 무엇이 어떻게 줄어드는지 봅니다. 저장되지 않아요.</p><button class="btn primary" data-act="demo-start" data-i="0">가상 체험 시작</button></div>
      <p class="note">집 부엌 모드는 세금·관청 일을 빼고, 장보기·재고·버린 것만 봅니다. 나중에 설정에서 가게로 바꿀 수 있습니다.</p>`;
  } else if (step === 1) {
    body = `<h1 class="q">가게는 어디에 있나요?</h1><p class="lead muted">그 지역에서 우리 가게에 해당하는 일만 보여 드립니다.</p>${placePicker(p)}<div class="actions"><button class="btn primary" data-act="start-next">다음</button><button class="btn ghost" data-act="start-back">이전</button></div>`;
  } else if (step === 2) {
    body = `<h1 class="q">가게는 어떤 형태인가요?</h1>${legalPicker(p)}<div class="actions"><button class="btn primary" data-act="start-next">다음</button><button class="btn ghost" data-act="start-back">이전</button></div>`;
  } else {
    const yn = (f, a = '있음', b = '없음') => `<div class="seg" role="group"><button type="button" data-p-bool="${f}" data-v="true" aria-pressed="${p[f] === true}">${a}</button><button type="button" data-p-bool="${f}" data-v="false" aria-pressed="${p[f] === false}">${b}</button></div>`;
    body = `<h1 class="q">거의 다 됐습니다.</h1>
      <label class="field"><span>오픈일 (또는 예정일)</span><input class="in" type="date" id="st-open" data-p="foundedOn" value="${esc(p.foundedOn || '')}"></label>
      <div class="field"><span>세무사가 있나요</span>${yn('advisor')}</div>
      <div class="field"><span>직원이 있나요</span>${yn('employees')}</div>
      <div class="field"><span>술을 파나요</span>${yn('alcohol', '예', '아니요')}</div>
      <div class="actions"><button class="btn primary" data-act="start-done">시작하기</button><button class="btn ghost" data-act="start-back">이전</button></div>`;
  }
  return `<section class="band start"><p class="steps" aria-label="${step + 1} / ${N}단계">${dots}</p>${body}</section>`;
}

// ---------- 그리기 ----------
// v6: 예전 주소(홈·관제실·부서 지도·AI 참모)는 '지금'으로. #demo는 판매용 체험 입구.
const GONE = { home: 'now', today: 'now', map: 'now', ai: 'now' };
function route() {
  const r = location.hash.replace(/^#/, '') || 'now';
  return GONE[r] || r;
}

// 아이폰 Safari: 홈 화면에 추가해야 대타·브리핑 알림이 온다 (웹앱에서만, 닫으면 7일)
function iosHintBar() {
  if (!ui.web || ui.demo || ui.iosHintOff || !showIosHint()) return '';
  return `<p class="ios-hint" role="note"><span>${T('아이폰 알림(대타·브리핑)을 받으려면 하단 공유 버튼(□↑) → \'홈 화면에 추가\'를 눌러주세요.', 'Für iPhone-Benachrichtigungen (Einspringen, Briefing): unten Teilen (□↑) → „Zum Home-Bildschirm“.')}</span><button type="button" class="link" data-act="ios-hint-close">${T('닫기', 'Schließen')}</button></p>`;
}

function render() {
  if (ui.auth) { app.innerHTML = authView(ui); return; }
  if (ui.staffOb && ui.web) { app.innerHTML = staffOnboardView(LANG, (state.profile || {}).shopName || ''); return; }
  runAgents();
  if (ui.unmount) { ui.unmount(); ui.unmount = null; }
  let r = route();
  if (ui.inStart && r !== 'prefs') r = 'start';
  let body;
  let model = null;
  if (r === 'demo') { r = 'now'; if (!ui.demo) setTimeout(() => { const b = document.createElement('button'); b.dataset.act = 'demo-start'; b.dataset.i = '0'; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }, 0); }
  const owner = v6Owner(state);
  if (!owner && (r === 'approve' || r === 'records' || r === 'shop')) r = 'now';
  if (owner && (r === 'duty' || r === 'me')) r = 'now';
  if (r === 'floor' && betaHides(ctx, 'floorMap')) r = owner ? 'shop' : 'now'; // 베타 1차: 3D 지도 주소로 들어와도 원래 탭으로
  if (ui.web && r === 'trends' && !(ui.trends && ui.trends.month)) r = 'records'; // 웹앱엔 아직 신문 지면이 없다: 빈 화면 대신 기록으로
  if (r === 'now') body = nowBody();
  else if (r === 'approve') body = approveView(ctx);
  else if (r === 'records') body = recordsView(ctx);
  else if (r === 'shop') body = shopView(ctx);
  else if (r === 'me') body = meView(ctx);
  else if (r === 'duty') body = dutyView(ctx, marketingView(ctx));
  else if (r === 'stock') body = stockView(ctx, { extraHtml: draftsSection(ctx, acc) });
  else if (r === 'today') body = todayView();
  else if (r === 'shifts') body = shiftsView(ctx);
  else if (r === 'marketing') body = marketingView(ctx);
  else if (r === 'trends') {
    body = trendsView(ctx);
    const t = ui.trends;
    if (t && t.month && (state.settings.trendsSeen || '') < t.month) setTimeout(() => ctx.commit({ ...state, settings: { ...state.settings, trendsSeen: t.month } }), 0);
  }
  else if (r === 'cost') body = costView(ctx);
  else if (r === 'tax') body = taxView(ctx);
  else if (r === 'admin') body = adminView(ctx);
  else if (r === 'verify') body = verifyView(ctx);
  else if (r === 'intake') { loadEvidence(); body = intakeView(ctx); }
  else if (r === 'ai') { model = advisorModel(ctx); body = advisorView(ctx, model); }
  else if (r === 'prefs') body = prefsView(ctx);
  else if (r === 'blocks') body = blocksView(ctx);
  else if (r === 'floor') body = floorView(ctx);
  else if (r === 'start') body = startView();
  else { r = 'now'; body = nowBody(); }
  const TAB_TITLE = Object.fromEntries([...OWNER_TABS, ...STAFF_TABS].map(([id, l]) => [id, owner ? l : tabLabel(id, l)]));
  const tabs = (owner ? OWNER_TABS : STAFF_TABS).map((t) => t[0]);
  const isTab = tabs.includes(r);
  const title = isTab ? TAB_TITLE[r] : (!owner && r === 'shifts' ? T('근무표', 'Schichtplan') : (ROUTE_TITLE[r] || ''));
  const parent = tabOf(state, r);
  const top = r === 'start'
    ? `<span class="shop">${esc(state.profile.shopName || '운영 대시보드')}</span>`
    : isTab ? `<span class="shop">${ui.web ? `<span class="top-logo">${LOGO(22)}</span>` : ''}${esc(state.profile.shopName || '내 가게')}</span><h1 class="t tab-t">${esc(title)}</h1>`
    : `<a class="back" href="#${parent}" aria-label="${esc(TAB_TITLE[parent] || '지금')}으로">${icon('back')}</a><h1 class="t">${esc(title)}</h1>`;
  const nav = ui.inStart || r === 'start' ? '' : navHtml(ctx, r, owner ? approvalCount(ctx) : 0);
  app.innerHTML = `<div class="shell v6${nav ? '' : ' no-side'}">${nav}<div class="mainwrap"><header class="top">${top}${r === 'start' ? '' : aiButton(ctx)}${ui.demo ? '<span class="save">체험 중</span>' : `<span class="save ${saveStatus}">${SAVE_LABEL[saveStatus]}</span>`}${ui.outboxN ? `<span class="save queued" role="status">${T(`보낼 기록 ${ui.outboxN}건 · 연결되면 보내요`, `${ui.outboxN} Einträge warten · werden gesendet, sobald Netz da ist`)}</span>` : ''}</header><main class="v-${r}">${demoBar(ui)}${iosHintBar()}${planBanner(ctx)}${body}</main></div></div>`;
  document.title = title ? `${title} · 운영 대시보드` : '운영 대시보드';
  hydratePhotos();
  renderSheet();
  wireCarousels(app);
  wireStack(app);
  if (r === 'floor' && state.floorMap) {
    const el = app.querySelector('#fl3');
    if (el) ui.unmount = mountFloor(el, { ctx, owner: owner && canHere(ctx, 'floorMap'), viewOnly: !canHere(ctx, 'floorMap'), toast, who: () => activeMember(state), ai: sample, compressPhoto, canPhotos: () => Boolean(ui.web && ui.caps && ui.caps.photo && sample) });
  }
  if (model && sample && !ui.briefBusy && state.advisor.key !== model.key && !ui.briefTried.has(model.key)) runBrief(model, false);
}

// ---------- AI 호출 기록 (관측성 최소) ----------
// 내용은 남기지 않는다: 언제·무슨 일·얼마나 걸렸나·성공·검사에 걸린 이유 코드만.
function logAI(task, t0, ok, codes = []) {
  const entry = { at: new Date().toISOString(), task, ms: Math.round(performance.now() - t0), ok, codes: codes.slice(0, 6) };
  state = { ...state, aiLog: [...(state.aiLog || []), entry].slice(-300) };
}
let aiTask = 'chat';
async function aiCall(task, run) {
  aiTask = task;
  const t0 = performance.now();
  try { const r = await run(); logAI(task, t0, true); return r; } catch (e) { logAI(task, t0, false, [e && e.code ? String(e.code).slice(0, 20) : 'error']); throw e; }
}

// ---------- AI 참모 ----------
async function runBrief(model, refresh) {
  ui.briefTried.add(model.key);
  const ctl = new AbortController();
  ui.briefBusy = { ctl, text: '' };
  scheduleRender();
  const cache = refresh ? { gcTime: 6 * 3600e3, refresh: true } : { gcTime: 6 * 3600e3 };
  try {
    const { text } = await aiCall('brief', () => sample(briefPrompt(model.facts), {
      signal: ctl.signal,
      cache,
      onText: ({ text: t }) => {
        ui.briefBusy.text = t;
        const el = document.getElementById('brief-live');
        if (el) el.textContent = t;
      },
    }));
    ui.briefBusy = null;
    ctx.commit({ ...state, advisor: { brief: text.trim(), at: new Date().toISOString(), key: model.key, unverified: unverifiedNumbers(text, model.facts) } });
  } catch (e) {
    ui.briefBusy = null;
    if (e && e.code !== 'cancelled') toast(AI_ERR[e && e.code] || '정리하지 못했습니다. "다시 정리"를 눌러 주세요.');
    scheduleRender();
  }
}

async function sendChat() {
  const q = (ui.draftQ || '').trim();
  if (!q) return toast('질문을 적어 주세요. 전구 아이콘을 누르면 예시가 있습니다.');
  if (!sample) return toast('대화는 아티팩트 화면에서 열면 쓸 수 있습니다.');
  if (ui.chatBusy) return;
  const model = advisorModel(ctx);
  const turns = [...state.chat, { role: 'user', content: q, at: new Date().toISOString(), unverified: [] }];
  ui.draftQ = '';
  const ctl = new AbortController();
  ui.chatBusy = { ctl, text: '' };
  ctx.commit({ ...state, chat: turns });
  try {
    const { text } = await aiCall('chat', () => sample(chatInput(model.facts, turns.slice(-16)), {
      signal: ctl.signal,
      cache: false,
      onText: ({ text: t }) => {
        ui.chatBusy.text = t;
        const el = document.getElementById('chat-live');
        if (el) el.textContent = t;
      },
    }));
    ui.chatBusy = null;
    ctx.commit({ ...state, chat: [...state.chat, { role: 'assistant', content: text.trim(), at: new Date().toISOString(), unverified: unverifiedNumbers(text, model.facts) }] });
  } catch (e) {
    ui.chatBusy = null;
    if (e && e.code !== 'cancelled') toast(AI_ERR[e && e.code] || '답을 받지 못했습니다. 다시 보내 주세요.');
    scheduleRender();
  }
}

function resetAll() {
  state = emptyState();
  try { localStorage.removeItem('gage-dashboard-v1'); } catch { /* 없음 */ }
  saver.queue({ ...state, updatedAt: new Date().toISOString(), wipe: true });
  ui.inStart = true;
  ui.startStep = 0;
  ui.taxYear = null;
  ui.sheet = null;
  ui.chatBusy = null;
  ui.briefBusy = null;
  ui.draftQ = '';
  ui.resetArmed = 0;
  openKeys.clear();
  if (location.hash) location.hash = '';
  render();
  window.scrollTo(0, 0);
  toast('모두 지웠습니다. 처음부터 시작합니다.');
}

// 입력 중에 다시 그려도 포커스를 잃지 않게: 그리기를 한 박자 늦추고, 같은 id의 칸으로 돌려놓는다.
let renderQueued = false;
// '지금' = 오늘 한 장 (하루 타임라인, 시안 A). 피크에는 다른 칸이 접히고 [남기기]만 커진다. 집 모드는 예전 화면.
function nowBody() {
  loadAcks();
  // 아낀 시간이 늘었으면 머리말 칩에 +n분을 잠깐 (다시 그려질 때 사라짐)
  const sv = timeSaved(state, ctx.today).minutes;
  if (ui.savedPrev !== undefined && sv > ui.savedPrev) { ui.savedBump = sv - ui.savedPrev; clearTimeout(ui.savedT); ui.savedT = setTimeout(() => { ui.savedBump = 0; if ((location.hash || '#now') === '#now') render(); }, 2600); }
  ui.savedPrev = sv;
  if (state.profile.kind === 'home') return heardStrip(ctx) + nowView(ctx);
  const b = currentBlock(ctx);
  const peak = Boolean(b && b.mode === 'peak' && ui.peakOpen !== b.id);
  return heardStrip(ctx) + timelineView(ctx) + (peak ? captureBar(ctx, { big: true }) : '');
}
// 바통 카드 '확인'은 이 기기에만 남긴다 (누가 읽었는지를 가게에 모으지 않는다 — 기록을 평가에 쓰지 않는다)
const ackKey = () => `yk-ack:${(ui.web && ui.web.shopId) || 'local'}`;
function loadAcks() {
  if (ui.acks) return;
  try { ui.acks = JSON.parse(localStorage.getItem(ackKey()) || '{}') || {}; } catch { ui.acks = {}; }
}
function setAck(card, on) {
  loadAcks();
  const k = `${ctx.today}|${card}`;
  if (on) ui.acks[k] = new Date().toISOString(); else delete ui.acks[k];
  // 열흘 넘은 확인은 지운다
  const cut = new Date(Date.now() - 10 * 864e5).toISOString().slice(0, 10);
  for (const x of Object.keys(ui.acks)) if (x.slice(0, 10) < cut) delete ui.acks[x];
  try { localStorage.setItem(ackKey(), JSON.stringify(ui.acks)); } catch { /* 저장 못 해도 이번 화면에서는 접힌다 */ }
}
// 시간대가 바뀌면 화면도 바뀌게: 1분마다 (입력 중이면 건너뜀)
setInterval(() => {
  if (route() !== 'now' || !ui.ready) return;
  const a = document.activeElement;
  if (a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName)) return;
  const id = (currentBlock(ctx) || {}).id || '';
  if (id !== ui.lastBlock) { ui.lastBlock = id; render(); }
}, 60000);
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  setTimeout(() => {
    renderQueued = false;
    const a = document.activeElement;
    const id = a && a.id && app.contains(a) ? a.id : null;
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
    if (id) {
      const el = document.getElementById(id);
      if (el) el.focus({ preventScroll: true });
    }
  }, 0);
}

function fkey(el) {
  if (!el || !el.attributes) return null;
  const line = el.closest('[data-line]');
  const su = el.closest('[data-su]');
  const a = [...el.attributes].find((x) => x.name.startsWith('data-') && x.name !== 'data-line');
  return a ? `${line ? line.dataset.line : ''}|${su ? su.dataset.su : ''}|${a.name}=${a.value}` : null;
}
// CSV는 화면을 떠나지 않고 받는다: 휴대폰은 공유 시트(파일에 저장·메일), 컴퓨터는 바로 내려받기.
// 날 CSV 화면으로 넘어가면 홈 화면 앱에선 돌아올 길이 없다.
async function saveCsv(url) {
  try {
    const r = await fetch(url, { credentials: 'same-origin' });
    if (!r.ok) throw new Error(String(r.status));
    const blob = await r.blob();
    const name = ((r.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/) || [])[1] || 'yolkly.csv';
    const file = typeof File === 'function' ? new File([blob], name, { type: 'text/csv' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch (err) { if (!err || err.name !== 'AbortError') throw err; }
      return;
    }
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(href); a.remove(); }, 1500);
  } catch { toast(T('CSV를 받지 못했어요. 다시 눌러 주세요.', 'CSV konnte nicht geladen werden.')); }
}

// 날씨·프렙 가이드: 실패하면 조용히 없음 (브리핑은 날씨 섹션만 빠진다)
async function loadWeather() {
  if (!ui.web || state.profile.kind === 'home' || !canHere(ctx, 'prepGuide')) return; // 베타 1차: 날씨 요청도 하지 않는다
  const r = await apiFetch(`/api/shops/${ui.web.shopId}/weather`).catch(() => null);
  ui.weather = r && r.status === 200 && r.json && r.json.ok === true ? r.json : null;
  if (ui.weather) render();
}

// 증빙 이메일 수신 주소 (사장만, 서버에 수신 도메인이 있을 때만)
async function loadMail() {
  if (!ui.web || ui.web.role !== 'owner') return;
  const r = await apiFetch(`/api/shops/${ui.web.shopId}/mail`).catch(() => null);
  ui.mail = r && r.status === 200 ? r.json : { enabled: false };
  render();
}

function renderSheet() {
  const d = ui.sheet;
  if (!d) {
    sheetRoot.innerHTML = '';
    document.body.classList.remove('locked');
    return;
  }
  const k = fkey(document.activeElement);
  const scroller = sheetRoot.querySelector('.sheet-b');
  const sTop = scroller ? scroller.scrollTop : 0;
  sheetRoot.innerHTML = d.kind === 'ai' ? aiSheetHtml(ctx) : d.kind === 'ritual' ? ritualSheetHtml(ctx) : d.kind === 'cap' ? captureSheetHtml({ ...ctx, captureTop: captureBar(ctx, { inSheet: true }), zbonTabs: zbonTabsHere(), zbonAi: zbonAiHere() }) : d.kind === 'menu' ? menuEditorHtml(ctx, d) : d.kind === 'props' ? propsSheetHtml(ctx, advisorModel(ctx)) : ingEditorHtml(ctx, d);
  wireCarousels(sheetRoot);
  document.body.classList.add('locked');
  const sb = sheetRoot.querySelector('.sheet-b');
  if (sb) sb.scrollTop = sTop;
  if (k) {
    const t = [...sheetRoot.querySelectorAll('input,select,button,textarea')].find((x) => fkey(x) === k);
    if (t) t.focus({ preventScroll: true });
  }
}
const resheet = () => setTimeout(renderSheet, 0);

// 한 장씩 넘기는 카드: 지금 몇 번째인지 표시
// ---------- 오늘의 바구니 ----------
function basketLater(key) {
  const c = basket(state, ctx.today).find((x) => x.key === key);
  if (!c) return;
  const next = withLog({ ...state, snooze: { ...state.snooze, [key]: addDaysIso(ctx.today, 1) } }, `${c.title} · 내일로 미룸`);
  commitUndoable(next, '내일 다시 보여 드릴게요.');
}
function basketOk(key) {
  const c = basket(state, ctx.today).find((x) => x.key === key);
  if (!c || !c.approve) return;
  const a = c.approve;
  if (a.op === 'task-done') return commitUndoable(withLog({ ...state, tasks: { ...state.tasks, [a.id]: 'done' } }, `${c.title} · 끝냄`), '끝낸 일로 표시했습니다.');
  if (a.op === 'tax-done') return commitUndoable(withLog({ ...state, tasks: { ...state.tasks, [`tax:${a.id}`]: 'done' } }, `${c.title} · 챙김`), '챙긴 일로 표시했습니다.');
  if (a.op === 'price') {
    const m = state.menus.find((x) => x.id === a.id);
    if (!m) return;
    const nowIso = new Date().toISOString();
    const next = withLog(upsertMenu(state, { ...m, priceCents: a.cents }, nowIso), `${m.name} 판매가 ${formatEuro(m.priceCents)} → ${formatEuro(a.cents)} 승인`);
    return commitUndoable(next, `${m.name} 판매가를 ${formatEuro(a.cents)}로 바꿨습니다.`);
  }
}
// 왼쪽으로 밀기 = 나중에. 오른쪽은 일부러 아무것도 하지 않는다(돈이 걸린 승인은 손가락 미끄러짐으로 실행되면 안 됨).
function wireStack(root) {
  const card = root.querySelector('#stack .scard.top');
  if (!card) return;
  let x0 = 0, y0 = 0, dx = 0, on = false, locked = null;
  card.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,a')) return;
    on = true; locked = null; x0 = e.clientX; y0 = e.clientY; dx = 0;
  });
  card.addEventListener('pointermove', (e) => {
    if (!on) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (locked === null && Math.abs(mx) + Math.abs(my) > 8) { locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'; if (locked === 'x') card.setPointerCapture(e.pointerId); }
    if (locked !== 'x') return;
    dx = Math.min(24, mx); // 오른쪽은 살짝만 움직이고 되돌아온다
    card.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
    card.classList.toggle('arm-later', dx < -90);
  });
  const end = () => {
    if (!on) return;
    on = false;
    if (locked === 'x' && dx < -90) {
      card.style.transition = reduce ? 'none' : 'transform .18s ease-out, opacity .18s';
      card.style.transform = 'translateX(-120%) rotate(-8deg)'; card.style.opacity = '0';
      setTimeout(() => basketLater(card.dataset.key), reduce ? 0 : 170);
      if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
    } else {
      card.style.transition = reduce ? 'none' : 'transform .2s'; card.style.transform = ''; card.classList.remove('arm-later');
      setTimeout(() => { card.style.transition = ''; }, 220);
    }
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
  card.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') basketLater(card.dataset.key); });
}

function carIndex(car) {
  const kids = [...car.children];
  if (!kids.length) return 0;
  const x0 = car.getBoundingClientRect().left;
  let best = 0, bd = Infinity;
  kids.forEach((k, i) => { const d = Math.abs(k.getBoundingClientRect().left - x0); if (d < bd) { bd = d; best = i; } });
  return best;
}
function carGo(car, i, smooth = true) {
  const k = car.children[i];
  if (!k) return;
  car.scrollTo({ left: k.offsetLeft - car.children[0].offsetLeft, behavior: smooth && !reduce ? 'smooth' : 'auto' });
}
function wireCarousels(root) {
  for (const car of root.querySelectorAll('.car')) {
    const n = car.children.length;
    const counter = document.querySelector(`[data-car-count="${car.id}"]`);
    const dots = car.nextElementSibling && car.nextElementSibling.classList.contains('dots') ? [...car.nextElementSibling.children] : [];
    let last = -1, settle = 0;
    const upd = () => {
      const i = carIndex(car);
      if (i === last) return;
      last = i;
      if (counter) counter.textContent = `${i + 1} / ${n}`;
      dots.forEach((d, j) => { d.classList.toggle('on', j === i); if (j === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
      clearTimeout(settle);
      if (car.dataset.sync) settle = setTimeout(() => onCarSettle(car, i), 140);
    };
    const start = Number(car.dataset.start || 0);
    if (start) { carGo(car, start, false); requestAnimationFrame(() => carGo(car, start, false)); } // 글꼴·레이아웃이 자리 잡은 뒤 한 번 더 (양옆이 잘려 보이던 문제)
    car.addEventListener('scroll', upd, { passive: true });
    upd();
  }
}
// 세금 루프: 카드를 넘기면 원의 달과 가운데 글자도 따라 바뀐다 (다시 그리지 않음 → 손가락 흐름이 안 끊김)
function onCarSettle(car, i) {
  if (car.dataset.sync !== 'tax') return;
  const li = car.children[i];
  const m = Number(li && li.dataset.m);
  if (!m || ui.taxMonth === m) return;
  ui.taxMonth = m; ui.taxMonthYear = ui.taxYear;
  for (const g of document.querySelectorAll('[data-tlm]')) g.classList.toggle('sel', Number(g.dataset.tlm) === m);
  if (navigator.vibrate) try { navigator.vibrate(8); } catch {}
}

// ---------- 영수증 ----------
const AI_ERR = {
  'daily-limit': '오늘 AI 정리는 다 썼어요. 내일 다시 돼요. 직접 입력은 됩니다.',
  'floor-limit': '사진으로 3D 지도 만들기는 하루 2번까지예요. 내일 다시 돼요. 지금 지도는 손으로 옮겨 맞출 수 있어요.',
  'no-ai-key': 'AI가 아직 연결되지 않았어요 (서버 설정 중). 직접 입력은 됩니다.',
  forbidden: '이 AI 기능은 사장님(또는 맡은 사람)만 쓸 수 있어요.',
  not_granted: 'AI 사용을 허락하지 않아 읽을 수 없습니다. 직접 입력은 됩니다.',
  sampling_disabled: '이 계정에서는 AI를 쓸 수 없습니다. 직접 입력은 됩니다.',
  images_unavailable: '이 화면에서는 사진을 보낼 수 없습니다. 직접 입력은 됩니다.',
  image_rejected: '이 사진은 읽을 수 없습니다. 다른 사진(JPEG·PNG)으로 해 주세요.',
  rate_limited: '요청이 많습니다. 잠시 뒤 다시 해 주세요.',
  session_expired: '다시 로그인한 뒤 해 주세요.',
  invalid_json: '영수증 내용을 읽지 못했습니다. 더 밝고 반듯한 사진으로 다시 해 주세요.',
  empty_completion: '영수증 내용을 읽지 못했습니다. 더 밝고 반듯한 사진으로 다시 해 주세요.',
  refused: '이 사진은 읽을 수 없습니다. 영수증만 나오게 다시 찍어 주세요.',
};
async function readReceipt(file) {
  if (!sample || !aiImages) return toast(AI_ERR.images_unavailable);
  const ctl = new AbortController();
  ui.intakeBusy = { ctl, text: '읽는 중…' };
  render();
  try {
    const names = state.ingredients.map((i) => i.name).slice(0, 200);
    const raw = await aiCall('receipt', () => sample.json(receiptPrompt(names), { images: [file], signal: ctl.signal, cache: false }));
    const d = draftFromExtraction(raw, state.ingredients, ctx.today);
    if (!d.lines.length) toast('품목을 찾지 못했습니다. 직접 입력해 주세요.');
    openKeys.add(`rc:${d.id}`);
    ui.intakeBusy = null;
    ctx.commit({ ...state, intake: { ...state.intake, queue: [d, ...state.intake.queue] } });
    toast('읽었습니다. 노란 칸부터 확인해 주세요.');
  } catch (e) {
    ui.intakeBusy = null;
    if (e && e.code !== 'cancelled') toast(AI_ERR[e && e.code] || '연결이 끊겼습니다. 다시 해 주세요.');
    render();
  }
}
// ── 무타자 입력: 찍기·말하기 (선 접수, 후 처리) ──
// 서버가 뒤에서 정리한 결과를 화면으로 가져온다: 5초·12초·25초·45초 뒤 서버 상태를 다시 읽는다.
// 이 기기에 아직 안 보낸 저장이 있으면 덮어쓰지 않고 다음 차례로 미룬다.
function watchCapture() {
  if (!ui.web || !repo || typeof repo.load !== 'function') return;
  const before = { p: (state.proposals || []).length, i: (state.inbox || []).length, n: (state.notes || []).length, c: (state.captureLog || []).length };
  const tries = [5000, 12000, 25000, 45000];
  const step = (k) => {
    if (k >= tries.length) return;
    setTimeout(async () => {
      if (saver.busy && saver.busy()) return step(k + 1);
      try {
        const st = await repo.load();
        const changed = (st.captureLog || []).length !== before.c || (st.proposals || []).length !== before.p || (st.inbox || []).length !== before.i || (st.notes || []).length !== before.n;
        if (!changed) return step(k + 1);
        state = { ...st, settings: { ...st.settings, activeMember: state.settings.activeMember } };
        render();
        // 무엇으로 들렸는지 먼저 보여 준다 (틀렸으면 바로 알 수 있게)
        const h = lastHeard(ctx);
        const heard = h && h.transcript ? `들은 말: “${h.transcript.slice(0, 80)}” → ` : '';
        toast(`${heard}${(st.proposals || []).length > before.p ? `정리됐어요 (${heardSummary(h) || '제안'}). ${ui.web.role === 'owner' ? '승인 탭' : '내 제안'}을 확인해 주세요.` : (st.inbox || []).length > before.i ? '지금 탭의 "방금 남긴 것 확인"에 올라왔어요.' : (st.handovers ? '처리했어요.' : '처리 결과를 메모로 남겼어요.')}`);
      } catch { step(k + 1); }
    }, tries[k]);
  };
  step(0);
}
const capDone = () => (ui.web && ui.web.role === 'owner' ? '접수 완료! 정리되면 승인 탭에 올라와요.' : T('접수 완료! 사장님께 정리돼서 가요.', 'Angenommen! Geht sortiert an die Leitung.'));
async function capturePhoto(file) {
  if (!ui.web || ui.capBusy) return;
  ui.capBusy = true; capRender();
  try {
    const img = await compressPhoto(file); // 1400px · 흑백 대비 · 250KB 이하
    const r = await sendCapture(ui.web.shopId, { kind: 'photo', image: { ...img, name: `beleg-${ctx.today}.jpg` } });
    toast(r.error ? `보내지 못했어요 (${r.error}).` : r.queued ? '접수 완료! 연결되면 보내요.' : capDone());
    if (r.accepted) watchCapture();
  } catch (e) {
    toast(e && e.code === 'too-big' ? '사진이 너무 커요. 조금 떨어져서 다시 찍어 주세요.' : '사진을 읽지 못했어요. 다시 찍어 주세요.');
  } finally { ui.capBusy = false; if (ui.sheet && ui.sheet.kind === 'cap') ui.sheet = null; capRender(); }
}
// 찍기·말하기 상태가 바뀌면 홈과 [남기기] 시트를 함께 다시 그린다
function capRender() { render(); if (ui.sheet && ui.sheet.kind === 'cap') renderSheet(); else if (!ui.sheet) renderSheet(); }
async function captureVoice() {
  if (!ui.web) return;
  if (ui.rec) {
    const rec = ui.rec; ui.rec = null; if (ui.sheet && ui.sheet.kind === 'cap') ui.sheet = null; capRender();
    try {
      const a = await rec.stop();
      if (a.ms < 800 || !a.data) { toast('너무 짧아요. 버튼을 누르고 말한 뒤 끝내기를 눌러 주세요.'); return; }
      toast(capDone()); // 받자마자 알려 준다 (정리는 서버가 뒤에서)
      const r = await sendCapture(ui.web.shopId, { kind: 'voice', audio: { mime: a.mime, data: a.data } });
      if (r.error) toast(`보내지 못했어요 (${r.error}).`);
      if (r.accepted) watchCapture();
    } catch { toast('녹음을 끝내지 못했어요. 다시 해 주세요.'); }
    return;
  }
  try {
    ui.rec = await startRecording({ onAutoStop: () => { if (ui.rec) captureVoice(); } });
    capRender();
  } catch { ui.rec = null; toast('마이크를 쓸 수 없어요. 휴대폰 설정에서 이 앱의 마이크를 허용해 주세요.'); capRender(); }
}

// ── 전자 인보이스(XRechnung·ZUGFeRD): AI 없이 파일 그대로 읽고, 원본은 서버에 10년 보관 ──
const EI_ERR = {
  'too-big': '1.4MB가 넘는 파일은 아직 받지 못해요.',
  'no-xml': '이 PDF에는 전자 인보이스 데이터(ZUGFeRD)가 없어요. 종이를 스캔한 PDF라면 "직접 입력"으로 넣어 주세요.',
  'not-einvoice': 'XRechnung·ZUGFeRD 형식의 인보이스가 아니에요.',
};
const isOwnerWeb = () => Boolean(ui.web && ui.web.role === 'owner');
// 시간표 고치기는 사장만 (웹앱은 로그인 역할, 체험·아티팩트는 고른 사람). 서버도 다시 막는다
const isOwnerHere = () => (ui.web ? ui.web.role === 'owner' : activeMember(state).role === 'owner');
// [일마감 Z-Bon] 탭: 사장만 · 가게만. AI 초안은 사진 AI가 켜진 웹(키 있음·Pro)에서만 — 아니면 숫자 입력 칸
const zbonTabsHere = () => isOwnerHere() && state.profile.kind !== 'home' && moduleOn(state, 'closingReceipt');
const zbonAiHere = () => Boolean(ui.web && ui.caps && ui.caps.photo && sample);
async function zbonPhoto(file) {
  if (!ui.sheet || ui.sheet.kind !== 'cap' || !zbonTabsHere()) return;
  const today = ctx.today;
  ui.sheet.zb = { busy: T('사진 줄이는 중…', 'Foto wird verkleinert…') }; renderSheet();
  let img;
  try { img = await compressPhoto(file); } catch (e) { ui.sheet.zb = {}; renderSheet(); toast(e && e.code === 'too-big' ? '사진이 너무 커요. 조금 떨어져서 다시 찍어 주세요.' : '사진을 읽지 못했어요. 다시 찍어 주세요.'); return; }
  const thumb = `data:${img.mime};base64,${img.data}`;
  ui.sheet.zb = { busy: T('숫자 읽는 중…', 'Zahlen werden gelesen…'), thumb }; renderSheet();
  // 원본 보관(증빙)과 AI 읽기를 함께. 원본이 안 올라가도 숫자 입력은 계속할 수 있다
  const bytes = Uint8Array.from(atob(img.data), (ch) => ch.charCodeAt(0));
  const ev = ui.web ? evidenceUpload(ui.web.shopId, { bytes, mime: img.mime, name: `z-bon-${today}.jpg`, docDate: today, seller: 'Z-Bon' }).catch(() => null) : Promise.resolve(null);
  let vals = null;
  if (zbonAiHere()) {
    try { vals = zbonFromAi(await sample.json(zbonPrompt(today), { task: 'zbon', images: [thumb] }), today); } catch (e) { toast(e && e.code === 'daily-limit' ? '오늘 AI 한도를 다 썼어요. 숫자만 넣어 주세요.' : 'AI가 숫자를 읽지 못했어요. 숫자만 넣어 주세요.'); }
  }
  const evr = await ev;
  if (!ui.sheet || ui.sheet.kind !== 'cap') return;
  ui.sheet.zb = { thumb, vals: vals || { date: today }, checked: Boolean(vals), evidenceId: evr && evr.id ? evr.id : '', manual: !vals };
  renderSheet();
}
function loadEvidence(force = false) {
  if (!isOwnerWeb() || (ui.evidence && !force) || ui.evidenceLoading) return;
  ui.evidenceLoading = true;
  evidenceList(ui.web.shopId).then((items) => { ui.evidence = items ? { items } : { items: [], failed: true }; }).finally(() => { ui.evidenceLoading = false; if (route() === 'intake') render(); });
}
async function readInvoiceFiles(files) {
  if (ui.intakeBusy) return;
  ui.intakeBusy = { ctl: new AbortController(), text: `인보이스 ${files.length}개 읽는 중…`, noStop: true };
  render();
  const msgs = [];
  let added = 0;
  for (const f of files.slice(0, 20)) {
    let inv; let bytes;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
      inv = await readEInvoiceFile(bytes);
    } catch (e) { msgs.push(`${f.name}: ${EI_ERR[e && e.code] || '읽지 못했어요.'}`); continue; }
    let ev = null;
    if (isOwnerWeb()) {
      try {
        ev = await evidenceUpload(ui.web.shopId, { bytes, mime: bytes[0] === 0x25 ? 'application/pdf' : 'application/xml', name: f.name, docDate: inv.date, seller: inv.seller, invoiceNo: inv.invoiceNo });
      } catch { msgs.push(`${f.name}: 원본을 보관하지 못했어요. 연결을 확인하고 같은 파일을 다시 올려 주세요.`); }
    }
    const evidence = ev ? { id: ev.id, sha: ev.sha, name: f.name } : null;
    if (ev && state.ingredients.some((i) => i.purchases.some((p) => p.doc === ev.id))) { msgs.push(`${inv.invoiceNo}: 이미 재료 가격에 반영한 인보이스예요.`); continue; }
    if (inv.credit) { msgs.push(`${inv.invoiceNo}: 반품·정정 문서(크레딧 노트)라 ${ev ? '원본만 보관했어요' : '재료 가격은 바꾸지 않아요'}.`); continue; }
    // 같은 인보이스가 대기열에 있으면 새로 만들지 않고 원본만 붙인다
    const same = state.intake.queue.find((d) => d.doc && d.doc.invoiceNo === inv.invoiceNo && d.supplier === inv.seller.slice(0, 60));
    if (same) {
      if (evidence && !same.evidence) updateDraft(same.id, (x) => { x.evidence = evidence; return x; });
      msgs.push(`${inv.invoiceNo}: 이미 확인 대기열에 있어요.`);
      continue;
    }
    const d = draftFromEInvoice(inv, state.ingredients, state.intake.articles || {}, suggestIngredient, ctx.today);
    if (evidence) d.evidence = evidence;
    openKeys.add(`rc:${d.id}`);
    state = normalize({ ...state, intake: { ...state.intake, queue: [d, ...state.intake.queue] } });
    added += 1;
  }
  ui.intakeBusy = null;
  if (added) ctx.commit(state); else render();
  if (isOwnerWeb()) loadEvidence(true);
  toast([added ? `인보이스 ${added}개를 읽었어요. 노란 칸과 재료 맞추기만 확인해 주세요.` : '', ...msgs].filter(Boolean).join(' ') || '읽을 파일이 없어요.');
}
function updateDraft(id, fn) {
  const queue = state.intake.queue.map((d) => (d.id === id ? fn(structuredClone(d)) : d));
  ctx.commit({ ...state, intake: { ...state.intake, queue } });
}

// 넓은 화면의 사이드바: 늘 같은 자리에 같은 메뉴 (업무용 툴의 예측 가능성). 좁은 화면에서는 숨긴다.
function sideNav(r) {
  if (ui.inStart) return '';
  const home = state.profile.kind === 'home';
  const items = [
    ['home', '홈', 'control'], ['today', '관제실', 'control'], ['stock', '재고·기록', 'intake'], ['cost', '메뉴원가', 'cost'],
    ...(home ? [] : [['shifts', '근무표', 'labor'], ['marketing', '마케팅', 'marketing'], ['trends', '가게 신문', 'news'], ['tax', '세금 루프', 'tax'], ['admin', '행정·일정', 'admin']]),
    ['intake', '영수증', 'intake'], ['ai', 'AI 참모', 'ai'], ['verify', '검증', 'verify'],
  ];
  return `<nav class="side" aria-label="메뉴"><p class="side-shop">${esc(state.profile.shopName || '운영 대시보드')}</p><ul>${items.map(([id, label, ic]) => `<li><a href="#${id}"${r === id ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></a></li>`).join('')}</ul>
    <ul class="side-foot"><li><a href="#map"${r === 'map' ? ' aria-current="page"' : ''}><span>부서 지도</span></a></li><li><a href="#prefs"${r === 'prefs' ? ' aria-current="page"' : ''}>${icon('gear')}<span>설정</span></a></li></ul></nav>`;
}

const teamNames = () => [state.profile.ownerName || '사장님', ...state.team.map((m) => m.name)];

// ---------- 하루 리듬 ----------
function rtStepDone(how) {
  const d = ui.sheet;
  const r = RITUALS[d.id];
  const st = r.steps[d.step];
  const w = who();
  const at = new Date().toISOString();
  const day = ctx.today;
  let next = state;
  const v = d.data;
  if (how === 'done') {
    if (st.type === 'temps') {
      const devs = st.only === 'delivery' ? [{ id: 'dl', name: '찬 물건', kind: 'fridge' }] : devicesOf(state);
      const readings = devs.map((dv) => ({ ...dv, temp: v.temps[dv.id] !== undefined && v.temps[dv.id] !== '' ? Number(String(v.temps[dv.id]).replace(',', '.')) : NaN, action: (v.actions || {})[dv.id] || '' }));
      if (readings.some((x) => Number.isFinite(x.temp))) { next = recordTemps(next, readings, { by: w.by, at, context: d.id === 'delivery' ? 'delivery' : 'open' }); d.filled.push('온도'); } else how = 'skip';
    } else if (st.type === 'cash') {
      const c = parseEuro(v.cash || '');
      const z = parseEuro(v.z || '');
      if (Number.isFinite(c)) { next = recordCash(next, { countedCents: c, zCents: Number.isFinite(z) ? z : null, by: w.by, at, day }); d.filled.push('현금'); } else how = 'skip';
    } else if (st.type === 'say') {
      const t = (v.say || '').trim();
      if (!t) how = 'skip';
      else if (/^(없음|없어요|nichts|keine?)$/i.test(t)) { next = withLog(next, `${r.label}: ${st.label} — 없음`, w); }
      else if (st.note) { next = applyEvent(next, { ...parseText(`메모: ${t}`)[0], text: t }, { ...w, today: day }).state; d.filled.push('인수인계'); }
      else { d.pendingSay = (d.pendingSay || []).concat(t); d.filled.push('확인할 것'); }
    } else if (st.type === 'orders') {
      if (v.ordered) { const orders = { ...next.orders }; const items = orderSuggestions(next, day); for (const it of items) orders[it.ingredientId] = day; next = withLog({ ...next, orders }, `${next.profile.kind === 'home' ? '장보기' : '주문'}: ${items.map((x) => x.name).join(', ')}`, w); d.filled.push('발주'); }
    } else if (st.type === 'idea') {
      const t = (v.idea || '').trim();
      if (t) { next = applyEvent(next, { ...parseText(`아이디어: ${t}`)[0], text: t, anon: Boolean(v.anon) }, { ...w, today: day }).state; d.filled.push('아이디어'); } else how = 'skip';
    }
  }
  next = markStep(next, day, d.id, st.id, how);
  d.data = { temps: v.temps, actions: v.actions };
  if (d.step < r.steps.length - 1) { d.step += 1; ctx.commit(next); return renderSheet(); }
  // 끝
  next = finishRitual(next, day, d.id, { by: w.by, at });
  next = withLog(next, `${r.label} 루틴 끝${d.filled.length ? ` · ${[...new Set(d.filled)].join(', ')}` : ''}`, w);
  const says = d.pendingSay || [];
  ui.sheet = null; renderSheet();
  ctx.commit(next);
  toast(`${r.label} 끝${d.filled.length ? ` · ${[...new Set(d.filled)].join(' · ')} 기록` : ''}`);
  for (const t of says) interpretText(t);
}
function rtWho(id) {
  const d = ui.sheet;
  const st = RITUALS[d.id].steps[d.step];
  const m = [{ id: '', name: state.profile.ownerName || '사장님', role: 'owner' }, ...state.team].find((x) => x.id === id);
  if (!m) return;
  const at = new Date().toISOString();
  let next = st.type === 'who-in' ? clockIn(state, m, at) : clockOut(state, m, at);
  next = withLog(next, `${m.name} 근무 ${st.type === 'who-in' ? '시작' : '끝'}`, { by: m.name, role: m.role });
  if (st.type === 'who-in') next = { ...next, settings: { ...next.settings, activeMember: m.id } };
  d.filled.push('근무');
  state = next; // rtStepDone가 이어서 커밋
  rtStepDone('done');
}

// ---------- 비서 인박스 ----------
const who = () => { const m = activeMember(state); return { by: m.name, role: m.role }; };
function addDrafts(evs, from) {
  const w = who();
  const list = evs.filter(Boolean).map((e) => ({ ...e, from, by: w.by, role: w.role }));
  if (!list.length) return toast('알아듣지 못했습니다. 조금 다르게 적어 주세요.');
  ctx.commit({ ...state, inbox: [...(state.inbox || []), ...list] });
}
async function interpretText(text) {
  const t = String(text || '').trim();
  if (!t) return;
  if (!sample || isReview(t)) return addDrafts(parseText(t, state.ingredients, state.menus), 'rule');
  const ctl = new AbortController();
  ui.ibBusy = { ctl, text: '알아듣는 중…' };
  render();
  try {
    const cx = contextFor('interpret', state);
    const raw = await aiCall('interpret', () => sample.json(interpretPrompt(t, cx.ingredients, cx.menus), { signal: ctl.signal, cache: false }));
    const evs = (raw && Array.isArray(raw.events) ? raw.events : []).slice(0, 12).map((e) => normalizeEvent({ ...e, text: e.text || t }, state.ingredients, state.menus));
    ui.ibBusy = null;
    if (!evs.filter(Boolean).length) return addDrafts(parseText(t, state.ingredients, state.menus), 'rule');
    addDrafts(evs, 'ai');
  } catch (e) {
    ui.ibBusy = null;
    if (e && e.code === 'cancelled') return render();
    toast('AI 연결이 안 돼 기본 규칙으로 정리했습니다.');
    addDrafts(parseText(t, state.ingredients, state.menus), 'rule');
  }
}
async function readPhoto(file) {
  if (!sample || !aiImages) return toast('사진 읽기는 AI가 있어야 합니다. "적기"로 남겨 주세요.');
  const ctl = new AbortController();
  ui.ibBusy = { ctl, text: '사진 보는 중…' };
  render();
  try {
    const raw = await aiCall('photo', () => sample.json(photoPrompt(contextFor('photo', state).ingredients), { images: [file], signal: ctl.signal, cache: false }));
    ui.ibBusy = null;
    if (raw && raw.type === 'receipt') { location.hash = 'intake'; return readReceipt(file); }
    const evs = (raw && Array.isArray(raw.events) ? raw.events : []).slice(0, 20).map((e) => normalizeEvent({ ...e, kind: 'stock', text: e.text || `사진: ${e.name || ''}` }, state.ingredients, state.menus));
    if (!evs.filter(Boolean).length) { toast('사진에서 재료를 찾지 못했습니다.'); return render(); }
    addDrafts(evs, 'photo');
  } catch (e) {
    ui.ibBusy = null;
    if (e && e.code !== 'cancelled') toast(AI_ERR[e && e.code] || '사진을 읽지 못했습니다. 다시 해 주세요.');
    render();
  }
}
function patchEv(id, fn, rerender = true) {
  const inbox = (state.inbox || []).map((e) => (e.id === id ? fn(structuredClone(e)) : e));
  if (rerender) ctx.commit({ ...state, inbox });
  else state = { ...state, inbox };
}
const UNIT_BACK = { 개: 'pc' };
function confirmEv(id) {
  const ev = (state.inbox || []).find((e) => e.id === id);
  if (!ev) return;
  if (!['note', 'menu', 'idea', 'review'].includes(ev.kind) && !ev.name.trim()) { toast('무엇인지 한 단어만 적어 주세요.'); const el = document.getElementById(`ib-${id}-name`); if (el) el.focus(); return; }
  if (ev.kind === 'menu' && !ev.priceCents) { toast('새 판매가를 넣어 주세요.'); return; }
  const w = ev.by ? { by: ev.by, role: ev.role || 'owner' } : who();
  const r = applyEvent(state, ev, { ...w, today: ctx.today });
  commitUndoable(withLog(r.state, r.summary, w), `기록했습니다: ${r.summary}`);
  if (navigator.vibrate) try { navigator.vibrate(12); } catch {}
}

// ---------- 이벤트 ----------
trackAccordions(document.body);
window.addEventListener('hashchange', () => { ui.sheet = null; render(); window.scrollTo(0, 0); });

document.body.addEventListener('click', async (e) => {
  const csv = e.target.closest('a[data-csv]');
  if (csv) { e.preventDefault(); return saveCsv(csv.href); }
  const t = e.target.closest('[data-ib-rate],[data-ib-pick],[data-ib-kind],[data-ib-step],[data-act],[data-legal],[data-p-bool],[data-p-tri],[data-p-vat],[data-l-prec],[data-d-tax],[data-task],[data-place]');
  if (!t || t.disabled) return;
  if (t.matches('select')) return;
  const s = state;
  const d = ui.sheet;
  if (t.dataset.legal) return ctx.commit({ ...s, profile: { ...s.profile, legalForm: t.dataset.legal } });
  if (t.dataset.pBool) return ctx.commit({ ...s, profile: { ...s.profile, [t.dataset.pBool]: t.dataset.v === 'true' } });
  if (t.dataset.pTri) return ctx.commit({ ...s, profile: { ...s.profile, prepay: { ...s.profile.prepay, [t.dataset.pTri]: t.dataset.v } } });
  if (t.dataset.pVat) return ctx.commit({ ...s, profile: { ...s.profile, vatPeriod: t.dataset.pVat } });
  if (t.dataset.place === 'country') return ctx.commit({ ...s, profile: { ...s.profile, country: t.dataset.v, state: s.profile.country === t.dataset.v ? s.profile.state : null, city: s.profile.country === t.dataset.v ? s.profile.city : null } });
  if (t.dataset.ibPick !== undefined) {
    return patchEv(t.dataset.ev, (e) => {
      const i = state.ingredients.find((x) => x.id === t.dataset.ibPick);
      if (i) { e.ingredientId = i.id; e.name = i.name; } else { e.ingredientId = ''; }
      e.candidates = []; e.conf.name = 1; return e;
    });
  }
  if (t.dataset.ibRate) return patchEv(t.dataset.ev, (e) => { const n = Number(t.dataset.ibRate); e.rating = e.rating === n ? null : n; return e; });
  if (t.dataset.ibKind) {
    return patchEv(t.dataset.ev, (e) => { e.kind = t.dataset.ibKind; e.conf.kind = 1; if (e.kind === 'note' && !e.text) e.text = e.name; return e; });
  }
  if (t.dataset.ibStep) {
    return patchEv(t.dataset.ev, (e) => { e.qty = Math.max(0, Math.round(((e.qty || 0) + Number(t.dataset.ibStep)) * 1000) / 1000); e.conf.qty = 1; return e; });
  }
  if (t.dataset.task) {
    const tasks = { ...s.tasks, [t.dataset.task]: t.dataset.v };
    const VERB = { done: '끝냄', doing: '진행 중으로 바꿈', todo: '할 일로 되돌림', na: '해당 없음으로 표시' };
    const r = obligationPlan(s, ctx.today).find((x) => x.rule.id === t.dataset.task);
    const next = withLog({ ...s, tasks }, `${r ? r.rule.title : t.dataset.task} · ${VERB[t.dataset.v] || t.dataset.v}`);
    if (t.dataset.v === 'done') return commitUndoable(next, '끝낸 일로 표시했습니다.');
    return ctx.commit(next);
  }
  if (t.dataset.lPrec && d) { d.lines[Number(t.closest('[data-line]').dataset.line)].precision = t.dataset.lPrec; return resheet(); }
  if (t.dataset.dTax && d) { d.taxRate = Number(t.dataset.dTax); return resheet(); }

  const rd = t.dataset.rd || (t.closest('[data-rd]') && t.closest('[data-rd]').dataset.rd);
  // 마케팅 권한: 화면에서 숨기는 것과 별개로, 행동 자체도 막는다
  if (/^(pp-(lang|ai|share|done|skip|insta)|rv-(ai|copy|done|skip|idea)|post-(ai|copy|done|skip|lang))$/.test(t.dataset.act || '') && !PP.canMarketing(state, activeMember(state))) { toast('마케팅 담당만 할 수 있어요. 사장님께 부탁해 주세요.'); return; }
  switch (t.dataset.act) {
    case 'new-menu': ui.sheet = newMenuDraft(ctx); return renderSheet();
    case 'edit-menu': ui.sheet = newMenuDraft(ctx, t.dataset.id); return renderSheet();
    case 'edit-ing': ui.sheet = newIngDraft(ctx, t.dataset.id); return renderSheet();
    case 'close-sheet': ui.sheet = null; return renderSheet();
    case 'add-line': d.lines.push({ name: '', qty: '', unit: 'g', precision: 'rough', yieldPct: '', newUnit: { name: '', amount: '', base: 'g', unknown: false }, price: { gross: '', qty: '', unit: 'kg', vat: 0.07, source: 'receipt' } }); renderSheet(); { const ins = sheetRoot.querySelectorAll('[data-l="name"]'); ins[ins.length - 1].focus(); } return;
    case 'del-line': d.lines.splice(Number(t.closest('[data-line]').dataset.line), 1); return renderSheet();
    case 'save-menu': { const prev = state; const err = saveMenuDraft(ctx, d); if (err) { d.error = err; return renderSheet(); } ui.sheet = null; renderSheet(); ctx.commit(withLog(state, `메뉴 저장 · ${d.name || ''}`)); return toast('저장했습니다.', prev); }
    case 'save-ing': { const err = saveIngDraft(ctx, d); if (err) { d.error = err; return renderSheet(); } ui.sheet = null; renderSheet(); return toast('저장했습니다.'); }
    case 'add-su': d.shop.push({ name: '', amount: '', unit: 'g' }); return renderSheet();
    case 'del-su': d.shop.splice(Number(t.dataset.k), 1); return renderSheet();
    case 'toggle-hide': return ctx.commit({ ...s, menus: s.menus.map((m) => (m.id === t.dataset.id ? { ...m, hidden: !m.hidden } : m)) });
    case 'add-fixed': openKeys.add('fixed'); return ctx.commit({ ...s, fixedCosts: [...s.fixedCosts, { id: newId('fix'), name: '', monthlyCents: null, source: 'estimate' }] });
    case 'del-fixed': return ctx.commit({ ...s, fixedCosts: s.fixedCosts.filter((f) => f.id !== t.dataset.id) });
    case 'open-acc': {
      openKeys.add(t.dataset.key); openKeys.delete('closed:' + t.dataset.key); render();
      const el = document.querySelector(`details[data-key="${t.dataset.key}"]`);
      if (el) el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    case 'year': ui.taxYear = (ui.taxYear || Number(ctx.today.slice(0, 4))) + Number(t.dataset.d); ui.taxMonth = null; return render();
    case 'month': {
      if (!t.dataset.m) return;
      const car = document.getElementById('tax-car');
      const li = car && car.querySelector(`li[data-m="${t.dataset.m}"]`);
      if (li) return carGo(car, [...car.children].indexOf(li));
      if (car) return toast(`${t.dataset.m}월에는 할 일이 없습니다.`);
      ui.taxMonth = Number(t.dataset.m); ui.taxMonthYear = ui.taxYear; return render();
    }
    case 'undo': {
      if (!ui.undo) return;
      const back = withLog(ui.undo, '방금 한 일을 되돌림');
      ui.undo = null; toastEl.hidden = true;
      return ctx.commit(back);
    }
    case 'bk-later': return basketLater(t.dataset.key);
    case 'ios-hint-close': hideIosHint(); ui.iosHintOff = true; return render();
    case 'cap-mode': if (ui.sheet && ui.sheet.kind === 'cap' && zbonTabsHere()) { ui.sheet.mode = t.dataset.m === 'zbon' ? 'zbon' : 'receipt'; renderSheet(); } return;
    case 'zb-manual': if (ui.sheet && ui.sheet.kind === 'cap') { ui.sheet.zb = { vals: { date: ctx.today }, manual: true }; renderSheet(); } return;
    case 'zb-ok': {
      if (!ui.sheet || ui.sheet.kind !== 'cap' || !zbonTabsHere()) return;
      const z = ui.sheet.zb || {};
      const vals = z.vals || { date: ctx.today };
      const c = checkZbon(vals);
      if (!c.ok) { ui.sheet.zb = { ...z, vals, checked: true }; renderSheet(); toast(ISSUE_TEXT[c.issues[0].code] || '숫자를 확인해 주세요.'); return; }
      const next = confirmZbon(state, vals, { at: new Date().toISOString(), by: who().by, evidenceId: z.evidenceId || '' });
      if (next === state || next.cash === state.cash) { toast('이미 같은 숫자로 들어가 있어요.'); ui.sheet = null; renderSheet(); return; }
      ctx.commit(withLog(next, `일마감 Z-Bon 확정: ${vals.date}`, who()));
      ui.sheet = null; renderSheet(); render();
      return toast(`${vals.date.slice(5).replace('-', '/')} 마감 매출을 장부에 넣었어요.`);
    }
    case 'cap-open': ui.sheet = { kind: 'cap', text: '' }; renderSheet(); setTimeout(() => { const el = document.getElementById('cap-text'); if (el) el.focus(); }, 30); return;
    case 'cap-ex': ui.sheet = { kind: 'cap', text: t.dataset.q }; renderSheet(); return;
    case 'cap-add': {
      const el = document.getElementById('cap-text');
      const v = (el ? el.value : ui.sheet.text || '').trimEnd();
      ui.sheet.text = t.dataset.q === '리뷰:' ? `리뷰: ${v.replace(/^리뷰:\s*/, '')}` : t.dataset.q === '아이디어:' ? `아이디어: ${v.replace(/^아이디어:\s*/, '')}` : t.dataset.q === '메모:' ? `${v}${v ? ', ' : ''}메모: ` : `${v} ${t.dataset.q}`.trim();
      renderSheet();
      setTimeout(() => { const e2 = document.getElementById('cap-text'); if (e2) { e2.focus(); e2.setSelectionRange(e2.value.length, e2.value.length); } }, 20);
      return;
    }
    case 'cap-send': {
      const el = document.getElementById('cap-text');
      const text = el ? el.value : '';
      if (!text.trim()) { toast('한마디 적어 주세요.'); return; }
      ui.sheet = null; renderSheet();
      // "~?"로 끝나면 질문: 엔진 숫자로 답한다 (사장만. 직원 질문은 권한 범위가 서버에 생긴 뒤)
      if (/[?？]\s*$/.test(text.trim()) && v6Owner(state) && state.profile.kind !== 'home') {
        if (!sample) return toast('질문 답은 claude.ai에서 열었을 때 돼요.');
        ui.draftQ = text.trim();
        ui.sheet = { kind: 'ai' }; renderSheet();
        return sendChat();
      }
      return interpretText(text);
    }
    case 'ib-ok': return confirmEv(t.dataset.ev);
    case 'ib-drop': {
      const prev = state;
      ctx.commit({ ...state, inbox: (state.inbox || []).filter((x) => x.id !== t.dataset.ev) });
      return toast('버렸습니다.', prev);
    }
    case 'ib-stop': if (ui.ibBusy) ui.ibBusy.ctl.abort(); return;
    case 'auth-send': {
      const email = (document.getElementById('auth-email') || {}).value || '';
      const inv = ui.auth && ui.auth.invite;
      let devKey = '';
      try { devKey = localStorage.getItem('gage-devkey') || ''; } catch { /* */ }
      const dk = (document.getElementById('auth-devkey') || {}).value;
      if (dk) { devKey = dk.trim(); try { localStorage.setItem('gage-devkey', devKey); } catch { /* */ } }
      ui.auth = { step: 'busy', text: T('메일 보내는 중…', 'Wird gesendet …') }; render();
      apiFetch('/api/auth/request', { method: 'POST', body: { email, ...(inv ? { invite: inv } : {}), ...(devKey ? { devKey } : {}) } }).then((r) => {
        // 메일이 꺼져 있는데(테스트 기간) 개발 키도 안 맞으면 '보냈어요'라고 하지 않는다 (2026-12-09 링크가 안 오던 문제)
        if (r.status === 200 && !r.json.sent && !r.json.devLink) {
          try { if (devKey) localStorage.removeItem('gage-devkey'); } catch { /* */ }
          ui.auth = { step: 'email', email, invite: inv, inviteShop: ui.auth && ui.auth.inviteShop, needDev: true, err: devKey ? T('개발 키가 맞지 않아요. 다시 넣어 주세요.', 'Der Entwickler-Schlüssel stimmt nicht.') : T('지금은 테스트 기간이라 메일을 보내지 않아요. 아래 개발 키를 넣으면 이 화면에 바로 들어가는 링크가 떠요.', 'In der Testphase werden keine E-Mails verschickt. Mit dem Entwickler-Schlüssel erscheint der Link hier.') };
          return render();
        }
        ui.auth = r.status === 200 ? { step: 'sent', email, devLink: r.json.devLink || '' } : { step: 'email', email, invite: inv, inviteShop: ui.auth && ui.auth.inviteShop, err: AUTH_ERR[(r.json || {}).error] || T('보내지 못했어요. 잠시 뒤 다시 해 주세요.', 'Senden hat nicht geklappt. Bitte gleich nochmal.') };
        render();
      }).catch(() => { ui.auth = { step: 'email', email, invite: inv, inviteShop: ui.auth && ui.auth.inviteShop, err: T('인터넷 연결을 확인해 주세요.', 'Bitte prüfe die Internetverbindung.') }; render(); });
      return;
    }
    case 'auth-back': ui.auth = { step: 'email' }; return render();
    case 'staff-ob-go': {
      ui.staffOb = false;
      try { localStorage.setItem(`yk-staff-ob:${ui.web.shopId}:${state.settings.activeMember}`, '1'); } catch { /* */ }
      location.hash = 'now';
      return render();
    }
    case 'nudge-later': {
      if (activeMember(state).role !== 'owner') return;
      const st = state.settings;
      ctx.commit({ ...state, settings: { ...st, nudges: { ...(st.nudges || {}), [t.dataset.id]: addDays(ctx.today, 7) } } });
      return render();
    }
    case 'hb-zbon': if (!zbonTabsHere()) return; ui.sheet = { kind: 'cap', text: '', mode: 'zbon' }; return renderSheet();
    case 'mod-toggle': {
      if (activeMember(state).role !== 'owner') return;
      const k = t.dataset.k;
      if (!MODULES.includes(k)) return;
      const on = moduleOn(state, k);
      const name = T(MODULE_INFO[k].ko, MODULE_INFO[k].de);
      return commitUndoable({ ...state, settings: { ...state.settings, enabledModules: { ...normalizeModules(state.settings.enabledModules), [k]: !on } } }, on ? (k === 'haccp' ? T('위생 온도를 껐어요. 온도 기록 할 일이 사라져요. 위생 기록을 다른 곳에 남길 때만 꺼 두세요.', 'Hygiene aus. Temperatur-Aufgaben verschwinden – nur sinnvoll, wenn du anderswo dokumentierst.') : T(`${name}을(를) 껐어요. 기록은 그대로예요.`, `${name} aus. Einträge bleiben.`)) : T(`${name}을(를) 켰어요.`, `${name} an.`));
    }
    case 'ob-focus': {
      if (!ui.auth) return;
      const ob = obRead(ui.auth.ob);
      ob.focus = ob.focus === t.dataset.k ? null : t.dataset.k;
      ui.auth = { ...ui.auth, ob };
      return render();
    }
    case 'wc-close': case 'nudge-close': {
      if (activeMember(state).role !== 'owner') return;
      const st = state.settings;
      const next = t.dataset.act === 'wc-close'
        ? { ...state, settings: { ...st, welcome: st.welcome ? { ...st.welcome, closed: true } : null } }
        : { ...state, settings: { ...st, nudges: { ...(st.nudges || {}), [t.dataset.id]: true } } };
      ctx.commit(next); return render();
    }
    case 'wc-temp': {
      if (activeMember(state).role !== 'owner') return;
      const v = parseFloat(String((document.getElementById('wc-temp') || {}).value || '').replace(',', '.'));
      if (!Number.isFinite(v) || v < -30 || v > 30) { toast(T('온도를 숫자로 적어 주세요.', 'Bitte eine Zahl eingeben.')); return; }
      const dev = devicesOf(state).find((d) => d.kind === 'fridge') || { name: '냉장고', kind: 'fridge' };
      let next = recordTemps(state, [{ name: dev.name, kind: 'fridge', temp: v }], { by: activeMember(state).name || '', at: new Date().toISOString(), context: 'open' });
      next = { ...next, settings: { ...next.settings, welcome: { ...next.settings.welcome, tempDone: true } } };
      ctx.commit(next);
      if (ui.web && saver && saver.flushNow) { t.disabled = true; await saver.flushNow(); location.href = hyLink(ctx); return; }
      return render();
    }
    case 'ob-kind': {
      const k = OB_KINDS.find((x) => x.id === t.dataset.k);
      if (!k || !ui.auth) return;
      ui.auth = { ...ui.auth, step: 'ob2', err: '', ob: { ...(ui.auth.ob || {}), kind: k.id, open: k.hours[0], close: k.hours[1], takeaway: k.id === 'takeaway' ? true : (ui.auth.ob || {}).takeaway } };
      return render();
    }
    case 'ob-back': if (ui.auth) { ui.auth = { ...ui.auth, ob: obRead(ui.auth.ob), step: 'ob1' }; } return render();
    case 'ob-toggle': if (ui.auth && ui.auth.ob) ui.auth.ob[t.dataset.k] = t.checked; return;
    case 'ob-finish': {
      if (!ui.auth) return;
      const ob = obRead(ui.auth.ob);
      if (!ob.name) { ui.auth = { ...ui.auth, ob, err: T('가게 이름을 적어 주세요.', 'Bitte gib den Namen ein.') }; return render(); }
      if (ui.auth.shopId && ui.web) {
        state = applyOnboarding(state, ob, ctx.today);
        ctx.commit(state); ui.auth = null; stampJoined(true); location.hash = 'home';
        return render();
      }
      t.disabled = true;
      (async () => {
        if (ob.me) await apiFetch('/api/me', { method: 'POST', body: { name: ob.me } });
        const r = await apiFetch('/api/shops', { method: 'POST', body: { name: ob.name } });
        if (r.status !== 200) { ui.auth = { step: 'ob2', ob, err: AUTH_ERR[(r.json || {}).error] || T('만들지 못했어요.', 'Konnte nicht anlegen.') }; render(); return; }
        ui.obPending = ob;
        bootWeb();
      })();
      return;
    }
    case 'auth-shop': {
      const name = (document.getElementById('auth-shop') || {}).value || '';
      const me = (document.getElementById('auth-name') || {}).value || '';
      (async () => {
        if (me.trim()) await apiFetch('/api/me', { method: 'POST', body: { name: me } });
        const r = await apiFetch('/api/shops', { method: 'POST', body: { name } });
        if (r.status !== 200) { ui.auth = { step: 'shop', name: me, err: AUTH_ERR[(r.json || {}).error] || '만들지 못했어요.' }; render(); return; }
        bootWeb();
      })();
      return;
    }
    case 'insta-connect': {
      if (!ui.web || ui.web.role !== 'owner') return;
      t.disabled = true;
      try { location.href = await instaConnect(ui.web.shopId); } catch (err) { t.disabled = false; toast(err.code === 'not-configured' ? '인스타 앱 등록이 아직 안 끝났어요 (서버 설정 필요).' : '연결을 시작하지 못했어요. 다시 해 주세요.'); }
      return;
    }
    case 'insta-unlink': {
      if (!ui.web || ui.web.role !== 'owner') return;
      if (t.dataset.go !== '1') { ui.igUnlink = true; return render(); }
      ui.igUnlink = false;
      if (await instaUnlink(ui.web.shopId).catch(() => false)) { ui.insta = { ...ui.insta, linked: false, username: '' }; toast('인스타 연결을 끊었어요. 인스타 설정 → 웹사이트 권한에서도 지울 수 있어요.'); } else toast('끊지 못했어요. 다시 해 주세요.');
      return render();
    }
    case 'insta-unlink-no': ui.igUnlink = false; return render();
    case 'push-on': case 'push-off': {
      if (!ui.web) return;
      ui.push = { ...(ui.push || {}), busy: true }; render();
      (t.dataset.act === 'push-on' ? pushOn(ui.web.shopId) : pushOff(ui.web.shopId)).then((st) => {
        const msg = { on: '알림을 켰어요. 피크 시간엔 급한 것만 바로 와요.', off: '알림을 껐어요.', denied: '휴대폰에서 알림을 막아 두었어요. 브라우저 설정에서 허용해 주세요.', 'server-off': '알림 서버 준비 중이에요. 곧 켤 수 있어요.', error: '켜지 못했어요. 잠시 뒤 다시 해 주세요.' }[st];
        ui.push = { ...ui.push, busy: false, state: st === 'on' ? 'on' : st === 'off' ? 'off' : ui.push.state };
        render(); if (msg) toast(msg);
      }).catch(() => { ui.push = { ...ui.push, busy: false }; render(); toast('켜지 못했어요.'); });
      return;
    }
    case 'invite-pick': {
      ui.invKey = t.dataset.key;
      const n = document.getElementById('inv-name');
      const e = document.getElementById('inv-email');
      if (n) n.value = t.dataset.name;
      if (e) e.focus();
      return;
    }
    case 'prejoin-all': {
      const ids = obligationPlan(state, ctx.today).filter((x) => x.task === 'prejoin').map((x) => x.rule.id);
      if (!ids.length) return;
      ctx.commit({ ...state, tasks: { ...state.tasks, ...Object.fromEntries(ids.map((id) => [id, 'done'])) } });
      return toast(`${ids.length}건을 끝낸 것으로 정리했어요. 기록에서 언제든 되돌릴 수 있어요.`);
    }
    case 'lang': setLang(t.dataset.v); return render();
    case 'del-ask': ui.del = t.dataset.kind === 'shop' ? 'shop' : 'acct'; return render();
    case 'del-no': ui.del = ''; return render();
    case 'del-go': {
      if (!ui.web) return;
      const confirm = ((document.getElementById('del-confirm') || {}).value || '').trim();
      if (!confirm) return toast('확인을 위해 적어 주세요.');
      t.disabled = true;
      const shop = t.dataset.kind === 'shop';
      const r = await apiFetch(shop ? `/api/shops/${encodeURIComponent(ui.web.shopId)}` : '/api/me', { method: 'DELETE', body: { confirm } }).catch(() => ({ status: 0 }));
      t.disabled = false;
      if (r.status === 200) { ui.del = ''; toast(shop ? '가게를 지웠어요. 30일 뒤 모든 기록이 완전히 사라져요.' : '계정을 지웠어요.'); setTimeout(() => { location.href = '/'; }, 1200); return; }
      if (r.status === 409 && r.json && r.json.error === 'owns-shop') return toast(`사장으로 있는 가게(${r.json.shops.join(', ')})를 먼저 지워 주세요.`);
      return toast(shop ? '가게 이름이 정확히 맞아야 해요.' : '이메일이 정확히 맞아야 해요.');
    }
    case 'logout': apiFetch('/api/auth/logout', { method: 'POST' }).finally(() => { location.href = '/'; }); return;
    case 'invite-send': {
      const email = (document.getElementById('inv-email') || {}).value || '';
      const name = (document.getElementById('inv-name') || {}).value || '';
      if (!ui.web) return;
      apiFetch(`/api/shops/${encodeURIComponent(ui.web.shopId)}/invites`, { method: 'POST', body: { email, name, ...(ui.invKey ? { memberKey: ui.invKey } : {}) } }).then((r) => {
        ui.invKey = null;
        loadWebMembers();
        if (r.status !== 200) return toast('초대하지 못했어요. 이메일과 이름을 확인해 주세요.');
        // 근무표·기록에 쓰는 팀 목록에도 같은 열쇠로 넣는다
        if (!state.team.some((m) => m.id === r.json.memberKey)) ctx.commit({ ...state, team: [...state.team, { id: r.json.memberKey, name: name.trim().slice(0, 30), role: 'staff' }] });
        ui.inviteLink = r.json.devLink || '';
        toast(r.json.sent ? `${name} 님에게 초대 메일을 보냈어요.` : '초대를 만들었어요. 메일 설정 전이라 링크를 직접 전해 주세요.');
        render();
      });
      return;
    }
    case 'hol-ok': return ctx.commit({ ...state, settings: { ...state.settings, holSeen: [...(state.settings.holSeen || []), t.dataset.v].slice(-20) } });
    case 'place-ok': return ctx.commit({ ...state, settings: { ...state.settings, placeSeen: true } });
    case 'note-done': {
      const n = (state.notes || []).find((x) => x.id === t.dataset.id);
      return commitUndoable(withLog({ ...state, notes: state.notes.map((x) => (x.id === t.dataset.id ? { ...x, done: true } : x)) }, `메모 처리함: ${n ? n.text.slice(0, 40) : ''}`), '처리한 메모로 옮겼습니다.');
    }
    case 'start-home': {
      const el = document.getElementById('st-name');
      ui.inStart = false; ui.startStep = 0; stampJoined(true); location.hash = 'home';
      return ctx.commit({ ...state, profile: { ...state.profile, kind: 'home', ownerName: (el && el.value.trim()) || state.profile.ownerName, shopName: state.profile.shopName || '우리 집 부엌' } });
    }
    case 'rt-start': ui.sheet = { kind: 'ritual', id: t.dataset.id, step: 0, data: { temps: {}, actions: {} }, filled: [] }; return renderSheet();
    case 'rt-later': { const w = who(); return commitUndoable(withLog(finishRitual(state, ctx.today, t.dataset.id, { by: w.by, at: new Date().toISOString() }), `${RITUALS[t.dataset.id].label} 루틴 건너뜀`, w), '오늘은 건너뜁니다.'); }
    case 'rt-close': ui.sheet = null; renderSheet(); return render();
    case 'rt-back': if (ui.sheet && ui.sheet.step > 0) { ui.sheet.step -= 1; renderSheet(); } return;
    case 'rt-skip': return rtStepDone('skip');
    case 'rt-next': return rtStepDone('done');
    case 'rt-who': return rtWho(t.dataset.id);
    case 'rt-none': ui.sheet.data.say = '없음'; return rtStepDone('done');
    case 'cap-voice': return captureVoice();
    case 'stt-lang': { const order = ['auto', 'ko', 'de']; const v = order[(order.indexOf(ui.sttLang || 'auto') + 1) % 3]; setSttLang(v); ui.sttLang = v; toast(v === 'auto' ? '말하기 언어: 자동 (섞어 말할 때 좋아요)' : v === 'ko' ? '말하기 언어: 한국어로 고정' : 'Sprache: Deutsch'); return render(); }
    case 'bt-ack': setAck(t.dataset.card, true); return render();
    case 'bt-reopen': setAck(t.dataset.card, false); return render();
    case 'ho-add': {
      const el = document.getElementById('ho-text');
      const text = el ? el.value.trim() : '';
      if (!text) return toast(T('남길 말을 적어 주세요.', 'Bitte etwas eintragen.'));
      const w = who();
      const items = splitNotes(text);
      const next = addHandover(state, ctx.today, items.length ? items : [{ text }], { name: w.by, role: w.role, at: new Date().toISOString(), idBase: newId('ho') }, 'text');
      ctx.commit(next);
      return toast(T('내일 오픈 조에게 전달돼요.', 'Geht an die Frühschicht.'));
    }
    case 'ob-ai': {
      // 선택: 엔진이 만든 사실을 한 문단으로. 숫자는 엔진 것만, 직원 메모는 데이터 칸에. 엔진에 없는 숫자는 표시
      if (!sample) return;
      const b = openingBriefing(state, ctx.today, { role: 'owner', name: who().by });
      const facts = briefingFacts(b);
      const prompt = [UNTRUSTED_RULE, '음식점 사장에게 오늘 아침 브리핑을 한국어 한 문단(3문장 이내)으로 써 주세요. 아래 사실에 없는 숫자·일은 쓰지 않습니다. 직원 평가는 하지 않습니다.', facts, fence('baton', b.baton.notes.map((n) => n.text).join('\n'), 1200)].join('\n');
      try {
        aiTask = 'brief';
        const r = await sample(prompt);
        ui.obAi = { text: String(r.text || '').trim().slice(0, 800), unverified: unverifiedNumbers(r.text, facts) };
      } catch { toast('AI 요약을 만들지 못했어요. 엔진 요약은 그대로 볼 수 있어요.'); }
      return render();
    }
    case 'peak-open': { const b = currentBlock(ctx); ui.peakOpen = b ? b.id : null; return render(); }
    case 'tb-check': {
      const w = who();
      const next = checkItem(state, ctx.today, t.dataset.b, t.dataset.i, { by: w.by, at: new Date().toISOString() });
      if (next === state) return;
      return commitUndoable(next, T('했어요로 남겼어요.', 'Als erledigt gespeichert.'));
    }
    case 'tb-link': {
      const k = t.dataset.link;
      if (k === 'stock') { location.hash = '#stock'; return; }
      if (k === 'delivery') { ui.sheet = { kind: 'ritual', id: 'delivery', step: 0, data: { temps: {}, actions: {} }, filled: [] }; return renderSheet(); }
      const rid = k === 'cash' ? 'close' : 'open';
      const step = Math.max(0, RITUALS[rid].steps.findIndex((x) => x.type === (k === 'cash' ? 'cash' : 'temps')));
      ui.sheet = { kind: 'ritual', id: rid, step, data: { temps: {}, actions: {} }, filled: [] };
      return renderSheet();
    }
    case 'tb-preset': {
      if (!isOwnerHere()) return;
      const kind = t.dataset.v;
      const next = { ...state, settings: { ...state.settings, businessPreset: kind, timeBlocks: buildPreset(kind, { openHour: state.settings.openHour, closeHour: state.settings.closeHour }) } };
      return commitUndoable(withLog(next, `시간표 프리셋: ${PRESET_LABEL[kind]}`, who()), `${PRESET_LABEL[kind]} 시간표를 깔았어요. 직원 화면에도 바로 반영돼요.`);
    }
    case 'tb-add-block': {
      if (!isOwnerHere()) return;
      const blocks = state.settings.timeBlocks || [];
      const last = [...blocks].sort((a, b) => a.endTime.localeCompare(b.endTime)).at(-1);
      const start = last ? last.endTime : '09:00';
      const end = `${String(Math.min(23, Number(start.slice(0, 2)) + 1)).padStart(2, '0')}:${start.slice(3)}`;
      return ctx.commit({ ...state, settings: { ...state.settings, timeBlocks: [...blocks, { id: newId('tb').slice(0, 20), label: '새 시간대', startTime: start, endTime: end, mode: 'routine', target: 'all', items: [] }] } });
    }
    case 'tb-del-block': {
      if (!isOwnerHere()) return;
      return commitUndoable({ ...state, settings: { ...state.settings, timeBlocks: state.settings.timeBlocks.filter((b) => b.id !== t.dataset.b) } }, '시간대를 지웠어요.');
    }
    case 'tb-add-item': {
      if (!isOwnerHere()) return;
      return ctx.commit({ ...state, settings: { ...state.settings, timeBlocks: state.settings.timeBlocks.map((b) => (b.id === t.dataset.b ? { ...b, items: [...b.items, { id: newId('ti').slice(0, 20), text: '새 할 일', required: false, enabled: true }] } : b)) } });
    }
    case 'tb-del-item': {
      if (!isOwnerHere()) return;
      return commitUndoable({ ...state, settings: { ...state.settings, timeBlocks: state.settings.timeBlocks.map((b) => (b.id === t.dataset.b ? { ...b, items: b.items.filter((x) => x.id !== t.dataset.i) } : b)) } }, '항목을 지웠어요.');
    }
    case 'prop-edit': ui.propEdit = t.dataset.id; return render();
    case 'prop-cancel': ui.propEdit = null; return render();
    case 'prop-save': {
      const id = t.dataset.id;
      const p = (state.proposals || []).find((x) => x.id === id);
      if (!p) return;
      const r = editProposal(state, id, readProposalEdit(p));
      ui.propEdit = null;
      if (!r.changed) return render();
      ctx.commit(r.state);
      return toast(r.proposal.engineCheck.status === 'error' ? '고쳤어요. 아직 맞지 않는 칸이 있어요.' : '고쳤어요. 확인하고 승인을 눌러 주세요.');
    }
    case 'prop-ok': case 'prop-no': {
      const ok = t.dataset.act === 'prop-ok';
      const w = who();
      const r = decideProposal(state, t.dataset.id, { ok, by: w.by, at: new Date().toISOString() });
      if (!r.changed) { toast(r.reason === 'engine-error' ? '엔진 검사에 오류가 있어 승인할 수 없어요. 내용을 확인해 주세요.' : '이미 처리된 제안이에요.'); return render(); }
      const p = r.state.proposals.find((x) => x.id === t.dataset.id);
      return commitUndoable(withLog(r.state, `${INTENT_KO[p.intentType]} 제안 ${ok ? '승인' : '거절'}`, w), ok ? '승인해서 반영했어요.' : '거절했어요.');
    }
    case 'idea-set': {
      const box = document.getElementById(`idr-${t.dataset.id}`);
      const w = who();
      const idea = (state.ideas || []).find((x) => x.id === t.dataset.id);
      const next = withLog(decide(state, t.dataset.id, t.dataset.v, { reply: box ? box.value.trim() : '', today: ctx.today, by: w.by }), `아이디어 답: ${IDEA_STATUS[t.dataset.v]} — ${idea ? idea.text.slice(0, 40) : ''}`, w);
      return commitUndoable(next, t.dataset.v === 'try' ? '2주 동안 해 봅니다. 끝나면 결과를 묻습니다.' : `답했습니다: ${IDEA_STATUS[t.dataset.v]}`);
    }
    case 'rv-copy': case 'rv-done': case 'rv-skip': {
      const r = (state.guestReviews || []).find((x) => x.id === t.dataset.id);
      if (!r) return;
      const box = document.getElementById(`rvr-${r.id}`);
      const text = box ? box.value.trim() : (r.reply || draftReply(r, state.profile));
      if (t.dataset.act === 'rv-copy') {
        const hc = checkOutput('reply', text, { lang: r.lang });
        const blk = hc.issues.find((i) => i.level === 'block');
        try { await navigator.clipboard.writeText(text); toast(blk ? `복사했어요. 주의: ${blk.msg}. 붙이기 전에 한 번 더 보세요.` : '복사했습니다. 리뷰 화면의 답글 칸에 붙여 넣으세요.'); } catch { toast('복사가 막혀 있습니다. 글을 길게 눌러 복사하세요.'); }
        state = { ...state, guestReviews: state.guestReviews.map((x) => (x.id === r.id ? { ...x, reply: text } : x)) };
        return;
      }
      const done = t.dataset.act === 'rv-done';
      const next = { ...state, guestReviews: state.guestReviews.map((x) => (x.id === r.id ? { ...x, reply: done ? text : x.reply, status: done ? 'replied' : 'skip', doneAt: new Date().toISOString() } : x)) };
      return commitUndoable(withLog(next, `리뷰 ${done ? '답글 달았음' : '답 안 함'} — ${r.text.slice(0, 30)}`, who()), done ? '답글 기록했습니다.' : '이 리뷰는 넘어갑니다.');
    }
    case 'rv-ai': {
      const r = (state.guestReviews || []).find((x) => x.id === t.dataset.id);
      if (!r || !sample) return;
      const box = document.getElementById(`rvr-${r.id}`);
      t.disabled = true; t.textContent = '다듬는 중…';
      try {
        const cx = contextFor('reply', state);
        const out = await aiCall('reply', () => sample.json(replyPrompt(r, { ...cx, draft: box ? box.value : '' }), { cache: false, modelTier: 'quick' }));
        const reply = out && typeof out.reply === 'string' ? out.reply.trim().slice(0, 1200) : '';
        if (!reply) throw new Error('empty');
        // 출력 검사: 위험하면 버리고, 형식 문제는 경고만
        const chk = checkOutput('reply', reply, { lang: r.lang });
        if (!chk.ok) { logAI('reply-check', performance.now(), false, chk.issues.map((i) => i.code)); t.disabled = false; t.textContent = 'AI로 다듬기'; toast(`AI 초안을 버렸어요: ${chk.issues.find((i) => i.level === 'block').msg}. 원래 초안을 쓰세요.`); return; }
        ui.rvWarn = { ...(ui.rvWarn || {}), [r.id]: chk.issues };
        if (ui.rvReply) delete ui.rvReply[r.id];
        ctx.commit({ ...state, guestReviews: state.guestReviews.map((x) => (x.id === r.id ? { ...x, reply } : x)) });
        toast('AI가 다듬었습니다. 읽고 고친 뒤 복사하세요.');
      } catch (err) { t.disabled = false; t.textContent = 'AI로 다듬기'; toast(err && err.code === 'rate_limited' ? '잠시 뒤에 다시 해 주세요.' : '다듬기를 못 했습니다. 초안을 그대로 쓰셔도 됩니다.'); }
      return;
    }
    case 'rv-idea': {
      const th = THEMES[t.dataset.theme];
      if (!th) return;
      const w = who();
      const ideas = [...(state.ideas || []), { id: newId('id'), at: new Date().toISOString(), by: w.by, role: w.role, anon: false, text: `손님 리뷰에 '${th.label}' 이야기가 자주 나와요. 어떻게 바꾸면 좋을까요?`, tag: 'customer', status: 'new', reply: '', until: '', decidedBy: '', decidedAt: '' }];
      return commitUndoable(withLog({ ...state, ideas }, `리뷰 주제 '${th.label}' 팀에게 물음`, w), '팀 아이디어 칸에 질문을 올렸습니다.');
    }
    case 'sh-week': ui.shWeek = Number(t.dataset.v) || 0; return render();
    case 'sh-cell': ui.shDay = null; ui.shCell = { m: t.dataset.m, day: t.dataset.day }; render(); setTimeout(() => { const el = document.querySelector('.sh-sheet'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30); return;
    case 'sh-cell-close': ui.shCell = null; return render();
    case 'sh-day': ui.shDay = ui.shDay === t.dataset.day ? null : t.dataset.day; ui.shCell = null; render(); setTimeout(() => { const el = document.querySelector('.sh-sheet'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 30); return;
    case 'sh-day-close': ui.shDay = null; return render();
    case 'sh-need': {
      const v = Number(t.dataset.v); if (!(v >= 0 && v <= 20)) return;
      const day = t.dataset.day; const all = t.dataset.all === '1';
      ctx.commit(SH.setNeed(state, t.dataset.t, SH.dow(day), v, all));
      if (all) toast(`모든 요일 ${v}명으로 맞췄어요.`);
      return;
    }
    case 'sh-add-for': {
      const open = t.dataset.m === '__open';
      return ctx.commit(withLog(SH.addSlot(state, { day: t.dataset.day, start: t.dataset.s, end: t.dataset.e, label: t.dataset.l || '', memberId: open ? '' : t.dataset.m, open }), `근무표: ${open ? '빈 근무' : SH.memberName(state, t.dataset.m)} ${t.dataset.day} ${t.dataset.l || ''}`, who()));
    }
    case 'sh-off': {
      const ids = state.shiftPlan.slots.filter((x) => x.day === t.dataset.day && !x.open && x.memberId === t.dataset.m).map((x) => x.id);
      let next = state; for (const id of ids) next = SH.removeSlot(next, id);
      return commitUndoable(withLog(next, `근무표: ${SH.memberName(state, t.dataset.m)} ${t.dataset.day} 쉬는 날`, who()), '쉬는 날로 바꿨어요.');
    }
    case 'sh-in': {
      const me = activeMember(state);
      const at = new Date().toISOString();
      let next = withLog(clockIn(state, me, at), `${me.name} 출근`, { by: me.name, role: me.role });
      // 오픈 루틴 시간이고 아직 안 했으면: 출근 단계는 끝난 채로 루틴을 이어서 연다 (온도 → 오늘 할 일)
      const cur = currentRitual(next, ctx.today, shopHour());
      if (cur === 'open') {
        state = next;
        const steps = RITUALS.open.steps;
        const k = steps.findIndex((x) => x.type === 'who-in');
        ui.sheet = { kind: 'ritual', id: 'open', step: k >= 0 ? k + 1 : 0, data: { temps: {}, actions: {} }, filled: ['근무'] };
        ctx.commit(next);
        return renderSheet();
      }
      return commitUndoable(next, T(`출근 기록했어요 · ${hhmm(at)}`, `Dienstbeginn gespeichert · ${hhmm(at)}`));
    }
    case 'sh-out': {
      const me = activeMember(state);
      return commitUndoable(withLog(clockOut(state, me, new Date().toISOString()), `${me.name} 퇴근`, { by: me.name, role: me.role }), T('퇴근 기록했어요. 수고하셨어요!', 'Feierabend gespeichert. Danke dir!'));
    }
    case 'sh-add': {
      return ctx.commit(SH.addSlot(state, { day: t.dataset.day, start: t.dataset.s, end: t.dataset.e, label: t.dataset.l || '', memberId: '', open: true }));
    }
    case 'sh-del': return commitUndoable(withLog(SH.removeSlot(state, t.dataset.id), '근무표: 근무 지움', who()), '근무를 지웠습니다.');
    case 'sh-copy': {
      const off = ui.shWeek || 0;
      const r = SH.copyWeek(state, SH.weekDays(ctx.today, off - 1), SH.weekDays(ctx.today, off));
      if (!r.n) { toast('옮길 근무가 없습니다 (지난주가 비었거나 이미 같음).'); return; }
      return commitUndoable(withLog(r.state, `근무표: 지난주 그대로 ${r.n}개`, who()), `지난주 근무 ${r.n}개를 옮겼습니다.`);
    }
    case 'mj-toggle': {
      if (!t.dataset.id) return;
      return ctx.commit({ ...state, team: state.team.map((m) => (m.id === t.dataset.id ? { ...m, minijob: !m.minijob } : m)) });
    }
    case 'mk-lead': {
      if (!t.dataset.id || activeMember(state).role !== 'owner') return;
      const m = state.team.find((x) => x.id === t.dataset.id); if (!m) return;
      const next = { ...state, team: state.team.map((x) => (x.id === m.id ? { ...x, marketing: !x.marketing } : x)) };
      const left = PP.marketingLeads(next).length;
      return commitUndoable(withLog({ ...next, settings: { ...next.settings, mkPost: left ? next.settings.mkPost : 'owner' } }, `마케팅 담당 ${m.marketing ? '해제' : '지정'}: ${m.name}`, who()), m.marketing ? `${m.name} 님 마케팅 담당을 해제했어요.${state.settings.mkPost === 'delegate' ? ' 인스타·Windsor 쪽 연결도 끊어 주세요.' : ''}` : `${m.name} 님에게 마케팅을 맡겼어요. 캡션·리뷰 답글을 준비할 수 있어요.`);
    }
    case 'mk-mode': {
      if (activeMember(state).role !== 'owner') return;
      const v = t.dataset.v === 'delegate' && PP.marketingLeads(state).length ? 'delegate' : 'owner';
      return commitUndoable(withLog({ ...state, settings: { ...state.settings, mkPost: v } }, v === 'delegate' ? '마케팅: 담당이 직접 올림' : '마케팅: 담당이 준비 · 사장이 올림', who()), v === 'delegate' ? '담당이 직접 올리도록 바꿨어요.' : '담당이 준비하고 사장님이 올려요.');
    }
    case 'av-toggle': {
      const me = activeMember(state);
      const d = Number(t.dataset.d);
      const cur = ((state.availability || {})[me.id] || { no: [], note: '' });
      const no = cur.no.includes(d) ? cur.no.filter((x) => x !== d) : [...cur.no, d].sort();
      return ctx.commit({ ...state, availability: { ...(state.availability || {}), [me.id]: { ...cur, no } } });
    }
    case 'pk-open': ui.packet = t.dataset.rule; ui.pkHow = null; ui.pkRef = ''; if (route() !== 'admin') location.hash = 'admin'; render(); setTimeout(() => { const el = document.getElementById('packet'); if (el) el.scrollIntoView({ block: 'start' }); }, 30); return;
    case 'pk-close': ui.packet = null; return render();
    case 'pk-copy': try { await navigator.clipboard.writeText(t.dataset.v || ''); toast('복사했어요. 양식 칸에 붙여 넣으세요.'); } catch { toast('복사가 막혀 있습니다.'); } return;
    case 'pk-copy-mail': { const el = document.getElementById('pk-mail'); try { await navigator.clipboard.writeText(el ? el.value : ''); toast('메일 본문을 복사했어요.'); } catch { toast('복사가 막혀 있습니다.'); } return; }
    case 'pk-print': document.body.classList.add('print-pk'); setTimeout(() => { window.print(); document.body.classList.remove('print-pk'); }, 50); return;
    case 'pk-how': ui.pkHow = t.dataset.v; return render();
    case 'pk-prep': {
      const id = t.dataset.rule; const i = Number(t.dataset.i);
      const cur = state.adminPrep[id] || [];
      return ctx.commit({ ...state, adminPrep: { ...state.adminPrep, [id]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] } });
    }
    case 'pk-done': {
      const id = t.dataset.rule;
      const rule = RULES.find((r) => r.id === id);
      const ref = (document.getElementById('pk-ref') || {}).value || ui.pkRef || '';
      const how = ui.pkHow || 'online';
      const next = { ...state, tasks: { ...state.tasks, [id]: 'done' }, adminRefs: { ...state.adminRefs, [id]: { ref: ref.trim().slice(0, 80), at: new Date().toISOString(), how } } };
      ui.packet = null;
      return commitUndoable(withLog(next, `${rule ? rule.title : id} · 냈어요${ref ? ` (접수 ${ref.trim()})` : ''}`, who()), '기록했어요. 기한 목록에서 지웠습니다.');
    }
    case 'demo-start': case 'demo-go': {
      const i = Math.max(0, Math.min(SCENES.length - 1, Number(t.dataset.i || 0)));
      if (!ui.demo) {
        // 체험 들어가기: 저장 창구를 메모리로 바꾼다. 진짜 기록은 손대지 않는다.
        if (saver && saver.flushNow) { try { await saver.flushNow(); } catch { /* 없음 */ } }
        repo = memoryRepo();
        saver = makeSaver(repo, { onStatus });
        ui.demo = { i: 0, fold: false };
      }
      const sc = SCENES[i];
      state = demoStateAt(ctx.today, i);
      ui.demo = { ...ui.demo, fold: false, i, recs: state.events.filter((e) => e.at && e.at.slice(0, 10) >= ctx.today).length };
      ui.inStart = false; ui.packet = null; ui.sheet = null; stampJoined(true);
      Object.assign(ui, sc.ui || {});
      if (location.hash.replace('#', '') !== sc.route) location.hash = sc.route;
      render(); window.scrollTo(0, 0);
      return;
    }
    case 'demo-fold': ui.demo.fold = !ui.demo.fold; return render();
    case 'demo-exit': location.hash = 'home'; location.reload(); return;
    // ── 긴급 대타 ──
    case 'cv-preview': ui.coverPreview = t.dataset.slot || ''; return render();
    case 'cv-send': {
      if (!isOwnerHere()) return;
      try {
        const r = openCover(state, { slotId: t.dataset.slot, at: new Date().toISOString(), by: who().by });
        ui.coverPreview = '';
        if (r.existed) { toast('이미 물어본 근무예요.'); return render(); }
        ctx.commit(withLog(r.state, `긴급 대타 요청: ${r.request.day} ${r.request.start}–${r.request.end} · ${r.request.targetMemberKeys.length}명`, who()));
        return toast(`${r.request.targetMemberKeys.length}명에게 급하게 물었어요. 가능하다는 답이 오면 알려 드려요.`);
      } catch (e) {
        return toast(e.code === 'no-candidates' ? '규칙 안에서 맡을 수 있는 사람이 없어요.' : e.code === 'not-open' ? '이미 채워진 근무예요.' : '보내지 못했어요.');
      }
    }
    case 'cv-wa': {
      if (!isOwnerHere()) return;
      let req = SH.openCoverFor(state, t.dataset.slot);
      if (!req) {
        try {
          const r = openCover(state, { slotId: t.dataset.slot, at: new Date().toISOString(), by: who().by });
          ui.coverPreview = '';
          ctx.commit(withLog(r.state, `긴급 대타 요청: ${r.request.day} ${r.request.start}–${r.request.end} · ${r.request.targetMemberKeys.length}명 (WhatsApp)`, who()));
          req = r.request;
        } catch (e) { return toast(e.code === 'no-candidates' ? '규칙 안에서 맡을 수 있는 사람이 없어요.' : e.code === 'not-open' ? '이미 채워진 근무예요.' : '요청을 만들지 못했어요.'); }
      }
      const text = coverShareText({ shopName: state.profile.shopName, day: req.day, start: req.start, end: req.end, today: ctx.today, url: coverLink(location.origin, req.id), lang: t.dataset.lang === 'de' ? 'de' : 'ko' });
      const w = window.open(waShareUrl(text), '_blank');
      if (w) { try { w.opener = null; } catch { /* */ } } else {
        try { await navigator.clipboard.writeText(text); toast('WhatsApp을 열지 못해 문구를 복사했어요. 단체방에 붙여 넣어 주세요.'); } catch { toast('WhatsApp을 열지 못했어요.'); }
      }
      return render();
    }
    case 'cv-approve': {
      if (!isOwnerHere()) return;
      try {
        const next = approveCover(state, t.dataset.id, { memberKey: t.dataset.m, at: new Date().toISOString() });
        ctx.commit(withLog(next, `긴급 대타 승인: ${SH.memberName(state, t.dataset.m)}`, who()));
        return toast(`${SH.memberName(state, t.dataset.m)} 님으로 바꿨어요. 확정 알림이 가요. 근무시간 기록에도 이 사람으로 남아요.`);
      } catch (e) {
        const M = { closed: '이미 정해진 요청이에요. (두 번 승인되지 않아요)', 'slot-taken': '이 근무는 이미 채워졌어요.', 'not-available': '이 사람은 아직 가능하다고 답하지 않았어요.', blocked: `지금은 맡길 수 없어요: ${((e.blocks || [])[0] || {}).text || '규칙 확인'}` };
        return toast(M[e.code] || '승인하지 못했어요.');
      }
    }
    case 'cv-close': if (!isOwnerHere()) return; return ctx.commit(withLog(closeCover(state, t.dataset.id, { at: new Date().toISOString() }), '긴급 대타 요청 닫음', who()));
    case 'cv-answer': {
      try {
        const next = respondCover(state, t.dataset.id, { memberKey: activeMember(state).id, answer: t.dataset.v, at: new Date().toISOString() });
        ctx.commit(next);
        return toast(t.dataset.v === 'available' ? T('보냈어요. 사장님이 정하면 알려 드려요.', 'Gesendet. Du bekommst Bescheid.') : T('보냈어요. 괜찮아요!', 'Gesendet. Kein Problem!'));
      } catch { return toast(T('이 요청은 이미 마감됐어요.', 'Diese Anfrage ist schon erledigt.')); }
    }
    case 'labor-save': case 'labor-reset': {
      if (!isOwnerHere()) return;
      const reset = t.dataset.act === 'labor-reset';
      const labor = {};
      if (!reset) for (const el of document.querySelectorAll('[data-labor]')) { const v = Number(String(el.value).replace(',', '.')); if (el.value !== '' && Number.isFinite(v)) labor[el.dataset.labor] = v; }
      const wages = {};
      for (const el of document.querySelectorAll('[data-wage]')) { const v = Number(String(el.value).replace(',', '.')); wages[el.dataset.wage] = !reset && el.value !== '' && Number.isFinite(v) ? v : undefined; }
      const team = state.team.map((m) => { if (!(m.id in wages)) return m; const { wageEur, ...rest } = m; return wages[m.id] === undefined ? rest : { ...rest, wageEur: wages[m.id] }; });
      ctx.commit(withLog({ ...state, team, settings: { ...state.settings, labor } }, reset ? '근로시간·미니잡 기준을 기본값으로' : '근로시간·미니잡 기준 바꿈', who()));
      return toast(reset ? '기본값으로 돌렸어요.' : '저장했어요. 범위를 벗어난 값은 저장되지 않아요.');
    }
    // ── 타임라인: 지난 시간대의 빠진 것 펼치기 ──
    case 'tl-open': ui.tlOpen = ui.tlOpen === t.dataset.b ? null : t.dataset.b; return render();
    // ── 손익분기 방어선: 빠진 입력 1탭 이동 ──
    case 'bep-fix': {
      if (!isOwnerHere()) return;
      const to = t.dataset.to;
      if (to === 'fixed') { openKeys.add('fixed'); openKeys.delete('closed:fixed'); location.hash = '#cost'; }
      else if (to === 'menus') location.hash = '#cost';
      else if (to === 'labor') { ui.laborOpen = true; location.hash = '#shifts'; }
      else if (to === 'shifts') location.hash = '#shifts';
      else if (to === 'closing') location.hash = '#stock';
      render();
      if (to === 'labor') setTimeout(() => { const el = document.getElementById('labor-settings'); if (el) el.scrollIntoView({ block: 'start' }); }, 60);
      return;
    }
    // ── 구독 (Stripe 결제 화면·고객 포털로 넘어간다. 카드·계좌는 Stripe 화면에서만) ──
    case 'bill-checkout': case 'bill-portal': {
      if (!ui.web || ui.web.role !== 'owner') return;
      t.disabled = true;
      const isCheckout = t.dataset.act === 'bill-checkout';
      const path = isCheckout ? 'checkout' : 'portal';
      const r = await apiFetch(`/api/shops/${ui.web.shopId}/billing/${path}`, { method: 'POST', body: isCheckout ? { tier: t.dataset.tier } : {} }).catch(() => null);
      if (r && r.status === 200 && r.json.url && /^https:\/\/(checkout|billing)\.stripe\.com\//.test(r.json.url)) { location.href = r.json.url; return; }
      t.disabled = false;
      return toast(r && r.json && r.json.error === 'no-customer' ? '아직 결제한 적이 없어서 관리할 구독이 없어요.' : '결제 화면을 열지 못했어요. 잠시 뒤 다시 해 주세요.');
    }
    // ── 증빙 이메일 수신함 ──
    case 'mail-copy': {
      const a = ui.mail && ui.mail.address;
      if (!a) return;
      try { await navigator.clipboard.writeText(a); toast('주소를 복사했어요. 거래처에 이 주소로 인보이스를 보내 달라고 하세요.'); } catch { toast('복사가 안 되면 주소를 길게 눌러 복사하세요.'); }
      return;
    }
    case 'mail-rotate': ui.mailRotate = Boolean(t.dataset.v); return render();
    case 'mail-rotate-go': {
      if (!isOwnerHere() || !ui.web) return;
      const r = await apiFetch(`/api/shops/${ui.web.shopId}/mail/rotate`, { method: 'POST' }).catch(() => null);
      ui.mailRotate = false;
      if (r && r.status === 200) { await loadMail(); return toast('새 주소를 받았어요. 옛 주소로 오는 메일은 이제 거부돼요.'); }
      return toast('바꾸지 못했어요.');
    }
    case 'mail-apply': {
      if (!isOwnerHere()) return;
      const draft = state.intake.queue.find((q) => q.id === t.dataset.id);
      if (!draft || !mailDraftReady(draft)) return toast('줄마다 확인이 필요해요. 구입 증빙 화면에서 확인해 주세요.');
      ctx.commit(withLog(applyDraft(state, draft), `이메일 인보이스 반영 · ${draft.supplier} · ${draft.lines.filter((l) => l.include).length}줄`, who()));
      return toast('장부(재료 가격)에 반영했어요. 원본은 10년 보관돼요.');
    }
    case 'sw-why': ui.sickFor = t.dataset.slot || null; return render();
    case 'sh-orphan': {
      const ids = new Set(SH.orphanSlots(state).map((x) => x.id));
      return commitUndoable(withLog({ ...state, shiftPlan: { ...state.shiftPlan, slots: state.shiftPlan.slots.map((x) => (ids.has(x.id) ? { ...x, open: true, memberId: '' } : x)) } }, `근무표: 팀에 없는 사람 근무 ${ids.size}개를 빈 근무로`, who()), '빈 근무로 바꿨어요.');
    }
    case 'sw-give': case 'sw-swap': case 'sw-sick': {
      const me = activeMember(state);
      const kind = t.dataset.act === 'sw-give' ? 'give' : t.dataset.act === 'sw-swap' ? 'swap' : 'sick';
      const to = kind === 'swap' ? (document.getElementById(`swto-${t.dataset.slot}`) || {}).value ?? null : null;
      if (kind === 'swap' && !to) return toast(T('부탁할 동료를 먼저 골라 주세요.', 'Wähle zuerst eine Kollegin oder einen Kollegen.'));
      ui.sickFor = null;
      const next = SH.requestSwap(state, { slotId: t.dataset.slot, kind, from: me.id, to: kind === 'swap' ? to : null, by: me.name, at: new Date().toISOString(), reason: t.dataset.reason || '' });
      if (next === state) return;
      const w = next.swaps[next.swaps.length - 1];
      try { await navigator.clipboard.writeText(SH.whatsappText(next, w)); } catch { /* 복사 막힘 */ }
      return commitUndoable(withLog(next, `근무 ${SH.KIND[kind]} 요청`, who()), kind === 'sick' ? T('자리 비었음을 팀에 알렸어요. 사유는 사장님만 봅니다. WhatsApp 문구도 복사했어요.', 'Das Team weiß jetzt, dass die Schicht frei ist. Den Grund sieht nur die Leitung. WhatsApp-Text ist kopiert.') : T(`${SH.KIND[kind]} 요청을 올렸어요. WhatsApp 문구를 복사했으니 단톡에 붙여 넣으세요.`, 'Anfrage gesendet. Der WhatsApp-Text ist kopiert – füge ihn in den Gruppenchat ein.'));
    }
    case 'sw-copy': {
      const w = (state.swaps || []).find((x) => x.id === t.dataset.id);
      if (!w) return;
      try { await navigator.clipboard.writeText(SH.whatsappText(state, w)); toast(T('복사했습니다. WhatsApp에 붙여 넣으세요.', 'Kopiert – in WhatsApp einfügen.')); } catch { toast(T('복사가 막혀 있습니다.', 'Kopieren ist blockiert.')); }
      return;
    }
    case 'sw-cancel': return commitUndoable(withLog(SH.cancelSwap(state, t.dataset.id), '근무 요청 취소', who()), T('요청을 취소했어요.', 'Anfrage zurückgezogen.'));
    case 'sw-accept': case 'sw-decline': {
      const me = activeMember(state);
      const ok = t.dataset.act === 'sw-accept';
      const at = new Date().toISOString();
      let next = SH.respondSwap(state, t.dataset.id, { memberId: me.id, accept: ok, at });
      if (ok && me.role === 'owner') next = SH.decideSwap(next, t.dataset.id, { ok: true, at }); // 사장이 직접 받으면 승인까지
      return commitUndoable(withLog(next, `근무 요청 ${ok ? '받음' : '어려움'}`, who()), ok ? (me.role === 'owner' ? '사장님이 맡았어요. 근무표에 반영했습니다.' : T('받았어요. 사장님 승인을 기다립니다.', 'Übernommen. Die Leitung muss noch zustimmen.')) : T('어렵다고 전했어요.', 'Abgesagt.'));
    }
    case 'sw-approve': case 'sw-reject': {
      const ok = t.dataset.act === 'sw-approve';
      return commitUndoable(withLog(SH.decideSwap(state, t.dataset.id, { ok, at: new Date().toISOString() }), `근무 바꾸기 ${ok ? '승인' : '거절'}`, who()), ok ? '승인했어요. 근무표에 바로 반영됐습니다.' : '거절했어요.');
    }
    case 'lv-ask': {
      const me = activeMember(state);
      const from = (document.getElementById('lv-from') || {}).value || '';
      const to = (document.getElementById('lv-to') || {}).value || from;
      const note = (document.getElementById('lv-note') || {}).value || '';
      if (!from) return toast(T('시작 날짜를 골라 주세요.', 'Bitte wähle ein Startdatum.'));
      const next = SH.requestLeave(state, { memberId: me.id, from, to, note, at: new Date().toISOString() });
      if (next === state) return toast(T('날짜를 확인해 주세요 (끝 날짜가 앞이거나 31일 넘음).', 'Bitte Daten prüfen (Ende vor Beginn oder mehr als 31 Tage).'));
      return commitUndoable(withLog(next, `휴가 신청 ${from}${to !== from ? `–${to}` : ''}`, who()), T('휴가를 신청했어요. 사장님 승인을 기다립니다.', 'Urlaub beantragt. Die Leitung muss noch zustimmen.'));
    }
    case 'lv-cancel': return commitUndoable(withLog(SH.cancelLeave(state, t.dataset.id), '휴가 신청 취소', who()), T('휴가 신청을 취소했어요.', 'Urlaubsantrag zurückgezogen.'));
    case 'lv-approve': case 'lv-reject': {
      const ok = t.dataset.act === 'lv-approve';
      const lv = (state.leaves || []).find((l) => l.id === t.dataset.id);
      const n = lv ? SH.leaveSlots(state, lv).length : 0;
      return commitUndoable(withLog(SH.decideLeave(state, t.dataset.id, { ok, at: new Date().toISOString() }), `휴가 ${ok ? '승인' : '거절'}`, who()), ok ? (n ? `승인했어요. 그 기간 근무 ${n}개가 빈 근무가 됐어요.` : '승인했어요.') : '거절했어요.');
    }
    case 'pill': ui.pill = ui.pill === t.dataset.v ? null : t.dataset.v; return render();
    case 'ai-open': ui.sheet = { kind: 'ai' }; return renderSheet();
    case 'ai-ex': { const el = document.getElementById('ai-q'); if (el) { el.value = t.dataset.q; el.focus(); } ui.draftQ = t.dataset.q; return; }
    case 'ai-ask': {
      const el = document.getElementById('ai-q');
      ui.draftQ = (el ? el.value : ui.draftQ || '').trim();
      if (!ui.draftQ) return toast('물어볼 것을 적어 주세요.');
      if (!sample) return toast('AI 참모 답은 claude.ai에서 열었을 때 돼요.');
      return sendChat();
    }
    case 'ai-weekly': ui.sheet = null; ui.apFilter = 'AI 제안'; renderSheet(); location.hash = '#approve'; return;
    case 'ap-filter': ui.apFilter = t.dataset.v; return render();
    case 'qa-close': ui.qaShow = false; return render();
    case 'rc-ans': {
      const r = weeklyReceipt(state, ctx.today);
      return commitUndoable(withLog({ ...state, settings: { ...state.settings, receipt: { ...(state.settings.receipt || {}), [r.weekOf]: Number(t.dataset.v) } } }, `이번 주 실제로 덜 한 일: ${t.dataset.v}분`, who()), '고마워요. 우리 가게 추정치에 반영할게요.');
    }
    case 'peak-toggle': {
      const [a, b] = t.dataset.v.split('-').map(Number);
      // 여러 개 고르기. 아직 안 골랐으면(업종 기본값) 첫 탭은 그 시간 하나로 새로 시작
      const chosen = Array.isArray(state.settings.peak) && state.settings.peak.length > 0;
      const cur = chosen ? state.settings.peak : [];
      const has = cur.some((p) => p[0] === a && p[1] === b);
      const next = has ? cur.filter((p) => !(p[0] === a && p[1] === b)) : [...cur, [a, b]].sort((x, y) => x[0] - y[0]);
      if (!next.length) return toast('피크는 하나 이상 남겨 두세요.');
      return ctx.commit({ ...state, settings: { ...state.settings, peak: next } });
    }
    case 'mk-on-yes': ctx.commit({ ...state, settings: { ...state.settings, mkOn: true } }); location.hash = '#marketing'; return;
    case 'mk-on': return commitUndoable({ ...state, settings: { ...state.settings, mkOn: state.settings.mkOn === false } }, state.settings.mkOn === false ? '마케팅을 켰어요. 기록 탭에 나타나요.' : '마케팅을 껐어요. 기록·승인에서 빠져요.');
    case 'pp-cancel': ui.ppNew = null; return render();
    case 'pp-insta-no': ui.ppConfirm = null; return render();
    case 'pp-insta': {
      const me = activeMember(state);
      if (!PP.canPublish(state, me)) return toast('인스타에 올리는 건 사장님(또는 직접 올리기를 맡은 담당)만 할 수 있어요.');
      if (ui.web) {
        if (!ui.insta || !ui.insta.linked) return toast(INSTA_ERR['not-linked']);
      } else if (!state.settings.insta) return toast('마케팅 → 채널에 가게 인스타 계정 이름을 먼저 적어 주세요.');
      if (!ui.web && !mcp) return toast('이 화면에서는 커넥터를 쓸 수 없어요. claude.ai에서 대시보드를 열어 주세요. 그동안은 [내보내기]를 쓰세요.');
      if (t.dataset.go !== '1') { ui.ppConfirm = t.dataset.id; return render(); }
      if ((ui.ppBusy || {})[t.dataset.id]) return;
      return postToInsta(t.dataset.id);
    }
    case 'pp-save': {
      const n = ui.ppNew; if (!n) return;
      const me = activeMember(state);
      const note = ((document.getElementById('pp-note') || {}).value || '').trim();
      const lang = 'de';
      const { state: next, post } = PP.addPhotoPost(state, { by: me.name, role: me.role, at: new Date().toISOString(), day: ctx.today, note, caption: PP.photoCaptionDraft(note, state, lang), lang });
      t.disabled = true;
      try { await photos.put(post.id, n.data); } catch { t.disabled = false; return toast(T('사진을 저장하지 못했어요. 다시 해 주세요.', 'Foto nicht gespeichert. Bitte nochmal.')); }
      ui.ppNew = null;
      commitUndoable(withLog(next, `사진 → 게시물${note ? `: ${note.slice(0, 30)}` : ''}`, who()), me.role === 'owner' ? '초안을 만들었어요. 캡션을 다듬고 내보내세요.' : T('사장님께 보냈어요. 고마워요!', 'An die Leitung gesendet. Danke!'));
      if (sample && aiImages) captionByAI(post.id).then((ok) => { if (ok && activeMember(state).role === 'owner') toast('AI가 사진을 보고 캡션을 썼어요. 읽고 고쳐 주세요.'); }).catch(() => {});
      return;
    }
    case 'pp-lang': {
      const p = (state.photoPosts || []).find((x) => x.id === t.dataset.id); if (!p || p.lang === t.dataset.v) return;
      if (ui.ppCap) delete ui.ppCap[p.id];
      ctx.commit(PP.patchPhotoPost(state, p.id, { lang: t.dataset.v, caption: PP.photoCaptionDraft(p.note, state, t.dataset.v), ai: false }));
      return;
    }
    case 'pp-ai': {
      t.disabled = true; t.textContent = '쓰는 중…';
      try { const ok = await captionByAI(t.dataset.id); if (!ok) toast('AI 캡션이 기준에 안 맞아 버렸어요. 초안을 그대로 쓰셔도 됩니다.'); else toast('다시 썼어요. 읽고 고쳐 주세요.'); }
      catch (err) { toast(err && err.code === 'rate_limited' ? '잠시 뒤에 다시 해 주세요.' : '지금은 다시 쓰지 못했어요.'); }
      t.disabled = false; t.textContent = 'AI로 다시 쓰기';
      return;
    }
    case 'pp-share': {
      const p = (state.photoPosts || []).find((x) => x.id === t.dataset.id); if (!p) return;
      const box = document.querySelector(`[data-pp-cap="${CSS.escape(p.id)}"]`);
      const cap = box ? box.value.trim() : p.caption;
      if (cap !== p.caption) ctx.commit(PP.patchPhotoPost(state, p.id, { caption: cap }));
      let copied = false;
      try { await navigator.clipboard.writeText(cap); copied = true; } catch { /* 막힘 */ }
      const d = await photos.get(p.id).catch(() => null);
      if (!d) return toast(copied ? '캡션은 복사했어요. 사진은 이 기기에 없어요.' : '사진을 불러오지 못했어요.');
      const file = dataToFile(d, `${(state.profile.shopName || 'foto').replace(/[^\p{L}\p{N}-]+/gu, '') || 'foto'}-${ctx.today}.jpg`);
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: cap }); return toast(copied ? '캡션은 복사해 뒀어요. 인스타에서 붙여 넣으세요.' : '공유했어요.'); }
      } catch (err) { if (err && err.name === 'AbortError') return; /* 이 화면에서 공유가 막히면 저장으로 */ }
      if (downloads) {
        try {
          await downloads.save({ filename: file.name, data: file });
          return toast(copied ? '사진을 저장하고 캡션을 복사했어요. 인스타에서 사진을 고르고 붙여 넣으세요.' : '사진을 저장했어요. 캡션은 길게 눌러 복사하세요.');
        } catch (err) {
          if (err && err.code === 'declined') return toast('저장을 취소했어요.');
          if (err && err.code === 'rate_limited') return toast('저장 창이 이미 열려 있어요. 잠시 뒤 다시 해 주세요.');
        }
      }
      return toast(copied ? '캡션은 복사했어요. 사진은 길게 눌러 저장해 주세요.' : '사진을 길게 눌러 저장하고, 캡션도 길게 눌러 복사해 주세요.');
    }
    case 'pp-done': case 'pp-skip': {
      const p = (state.photoPosts || []).find((x) => x.id === t.dataset.id); if (!p) return;
      const box = document.querySelector(`[data-pp-cap="${CSS.escape(p.id)}"]`);
      const w = who();
      if (t.dataset.act === 'pp-skip') return commitUndoable(withLog(PP.skipPhotoPost(state, p.id), '사진 게시물 안 올림', w), '안 올리기로 했어요. 사진은 3일 뒤 지워요.');
      return commitUndoable(withLog(PP.markPhotoPosted(state, p.id, { at: new Date().toISOString(), by: w.by, caption: box ? box.value.trim() : p.caption }), `게시물 올림: ${(p.note || p.subject || '사진').slice(0, 30)}`, w), '올렸어요! 이번 주 게시물도 끝난 걸로 표시했어요.');
    }
    case 'ag-tab': ui.agTab = t.dataset.v; return render();
    case 'ag-help': case 'ag-wrong': {
      const key = t.dataset.run; const i = Number(t.dataset.i);
      const runs = (state.agentRuns || []).map((r) => {
        if (r.key !== key) return r;
        const fb = { helpful: null, wrong: [], ...(r.fb || {}) };
        if (t.dataset.act === 'ag-help') fb.helpful = fb.helpful === true ? null : true;
        else fb.wrong = fb.wrong.includes(i) ? fb.wrong.filter((x) => x !== i) : [...fb.wrong, i];
        return { ...r, fb };
      });
      ctx.commit({ ...state, agentRuns: runs });
      return toast(t.dataset.act === 'ag-help' ? '고마워요. 참모가 이런 보고를 더 챙길게요.' : '틀렸다고 표시했어요. 평가에 쓰입니다.');
    }
    case 'ag-try': case 'ag-no': {
      const run = (state.agentRuns || []).find((r) => r.key === t.dataset.run);
      const card = run && run.cards.find((c) => c.key === t.dataset.card);
      if (!card) return;
      const w = who();
      const v = t.dataset.act === 'ag-try' ? 'try' : 'no';
      let next = { ...state, agentRuns: state.agentRuns.map((r) => (r.key === run.key ? { ...r, acted: { ...r.acted, [card.key]: v } } : r)) };
      if (v === 'try') {
        const id = newId('id');
        next = { ...next, ideas: [...(next.ideas || []), { id, at: new Date().toISOString(), by: 'AI 참모', role: 'ai', anon: false, text: `${card.idea} — 본 것: ${card.seen}`.slice(0, 300), tag: card.kind === 'cost' ? 'cost' : 'other', status: 'new', reply: '', until: '', decidedBy: '', decidedAt: '' }] };
        next = decide(next, id, 'try', { reply: card.test, today: ctx.today, by: w.by });
      }
      return commitUndoable(withLog(next, `AI 참모 제안 ${v === 'try' ? '2주 시험 시작' : '안 함'}: ${card.idea.slice(0, 40)}`, w), v === 'try' ? '2주 시험을 시작했어요. 끝나면 결과를 물어볼게요.' : '이번엔 넘어가요.');
    }
    case 'bk-list': {
      const list = [];
      try { const raw = localStorage.getItem('gage-dashboard-v1-before-push'); if (raw) { const st = normalize(JSON.parse(raw)); if (hasContent(st)) list.push({ savedAt: st.updatedAt || '', state: st, where: '이 기기 (덮어쓰기 전 사본)' }); } } catch { /* 없음 */ }
      if (repo.backups) for (const b of await repo.backups()) if (hasContent(b.state)) list.push({ ...b, where: '공유 저장소 백업' });
      ui.backups = list;
      return render();
    }
    case 'bk-restore': {
      const b = (ui.backups || [])[Number(t.dataset.i)];
      if (!b) return;
      ui.backups = null;
      ui.inStart = false;
      return commitUndoable(withLog({ ...b.state }, `백업에서 되살림 (${b.where} · ${b.savedAt.slice(0, 16)})`, who()), '백업에서 되살렸습니다.');
    }
    case 'set-cat': ui.catEdit = false; return ctx.commit({ ...state, profile: { ...state.profile, category: t.dataset.v } });
    case 'cat-change': ui.catEdit = !ui.catEdit; return render();
    case 'tr-idea': {
      const it = (ui.trendItems || [])[Number(t.dataset.i)];
      if (!it) return;
      const w = who();
      const ideas = [...(state.ideas || []), { id: newId('id'), at: new Date().toISOString(), by: w.by, role: w.role, anon: false, text: `가게 신문: ${it.title}${it.action ? ` → ${it.action}` : ''}. 우리 가게에는 어떻게 하면 좋을까요?`.slice(0, 300), tag: 'other', status: 'new', reply: '', until: '', decidedBy: '', decidedAt: '' }];
      return commitUndoable(withLog({ ...state, ideas }, `가게 신문 → 팀 질문: ${it.title.slice(0, 40)}`, w), '팀 아이디어 칸에 올렸습니다.');
    }
    case 'post-lang': ui.postLang = t.dataset.v; ui.postCap = {}; return render();
    case 'post-copy': case 'post-done': {
      const c = postCandidates(state, ctx.today).find((x) => x.key === t.dataset.key);
      if (!c) return;
      const box = document.querySelector(`[data-post-cap="${CSS.escape(c.key)}"]`);
      const cap = box ? box.value.trim() : captionDraft(c, state, ui.postLang || 'de');
      if (t.dataset.act === 'post-copy') {
        try { await navigator.clipboard.writeText(cap); toast('복사했습니다. 인스타 새 게시물 캡션에 붙여 넣으세요.'); } catch { toast('복사가 막혀 있습니다. 글을 길게 눌러 복사하세요.'); }
        return;
      }
      const w = who();
      const posts = [...(state.posts || []), { id: newId('po'), week: weekKey(ctx.today), at: new Date().toISOString(), by: w.by, key: c.key, kind: c.kind, caption: cap, status: 'posted' }];
      ui.postCap = {};
      return commitUndoable(withLog({ ...state, posts }, `게시물 올림: ${c.title.slice(0, 30)}`, w), '이번 주 게시물 끝. 다음 주에 다시 골라 드려요.');
    }
    case 'post-skip': {
      const w = who();
      const posts = [...(state.posts || []), { id: newId('po'), week: weekKey(ctx.today), at: new Date().toISOString(), by: w.by, key: '', kind: '', caption: '', status: 'skipped' }];
      return commitUndoable(withLog({ ...state, posts }, '이번 주 게시물 건너뜀', w), '이번 주는 쉬어요.');
    }
    case 'post-ai': {
      const c = postCandidates(state, ctx.today).find((x) => x.key === t.dataset.key);
      if (!c || !sample) return;
      const box = document.querySelector(`[data-post-cap="${CSS.escape(c.key)}"]`);
      t.disabled = true; t.textContent = '다듬는 중…';
      try {
        const out = await aiCall('caption', () => sample.json(postPrompt(c, contextFor('caption', state), box ? box.value : '', ui.postLang || 'de'), { cache: false, modelTier: 'quick' }));
        const cap = out && typeof out.caption === 'string' ? out.caption.trim().slice(0, 1000) : '';
        if (!cap) throw new Error('empty');
        const chk = checkOutput('caption', cap, { lang: ui.postLang || 'de' });
        if (!chk.ok) { logAI('caption-check', performance.now(), false, chk.issues.map((i) => i.code)); t.disabled = false; t.textContent = 'AI로 다듬기'; toast(`AI 캡션을 버렸어요: ${chk.issues.find((i) => i.level === 'block').msg}.`); return; }
        ui.postWarn = { ...(ui.postWarn || {}), [c.key]: chk.issues };
        ui.postCap = { ...(ui.postCap || {}), [c.key]: cap };
        render();
        toast('AI가 다듬었습니다. 읽고 고친 뒤 복사하세요.');
      } catch (err) { t.disabled = false; t.textContent = 'AI로 다듬기'; toast(err && err.code === 'rate_limited' ? '잠시 뒤에 다시 해 주세요.' : '다듬기를 못 했습니다. 초안을 그대로 쓰셔도 됩니다.'); }
      return;
    }
    // ── 거래처별 발주 (사장만): 처음 한 번 주문 방식·연락처·마감을 정하고, 보내기는 링크를 여는 1탭 ──
    case 'sup-mode': case 'sup-ch': case 'sup-day': case 'sup-edit': case 'sup-close': {
      if (!isOwnerHere()) return;
      const id = t.dataset.id;
      const card = SUP.findSupplier(state, id);
      if (!card) return;
      const dr = { ...((ui.supDraft || {})[id] || {}), ...supRead(id) };
      if (t.dataset.act === 'sup-mode') dr.mode = t.dataset.m;
      if (t.dataset.act === 'sup-ch') dr.channel = t.dataset.c;
      if (t.dataset.act === 'sup-day') { const n = Number(t.dataset.d); const cur = dr.days || card.days || []; dr.days = cur.includes(n) ? cur.filter((x) => x !== n) : [...cur, n]; }
      ui.supDraft = { ...(ui.supDraft || {}), [id]: dr };
      if (t.dataset.act === 'sup-edit') ui.supEdit = ui.supEdit === id ? null : id;
      if (t.dataset.act === 'sup-close') { ui.supEdit = null; ui.supLater = { ...(ui.supLater || {}), [id]: true }; }
      return render();
    }
    case 'sup-save': {
      if (!isOwnerHere()) return;
      const id = t.dataset.id;
      const card = SUP.findSupplier(state, id);
      if (!card) return;
      const dr = { ...card, ...((ui.supDraft || {})[id] || {}), ...supRead(id) };
      const next = SUP.normalizeSupplier({ ...dr, id: card.id, name: card.name });
      if (!next || !next.mode) return toast(T('주문 방식을 골라 주세요.', 'Bitte Bestellweg wählen.'));
      if (next.mode !== 'pickup' && next.channel && !SUP.sendLink(next, 'x')) toast(T('번호나 주소를 확인해 주세요. 그전까지는 글 복사로 보낼 수 있어요.', 'Bitte Nummer bzw. Adresse prüfen.'));
      const list = (state.suppliers || []).filter((x) => x.id !== card.id);
      ui.supEdit = null;
      ui.supDraft = { ...(ui.supDraft || {}), [id]: undefined };
      return commitUndoable(withLog({ ...state, suppliers: [...list, next] }, `거래처 설정: ${next.name} (${SUP.MODE_INFO[next.mode].ko}${next.channel ? ` · ${SUP.CHANNEL_INFO[next.channel].ko}` : ''}${next.cutoff ? ` · 마감 ${next.cutoff}` : ''})`, who()), T(`${next.name} 저장했어요. 다음부터 이대로 준비해요.`, `${next.name} gespeichert.`));
    }
    case 'sup-send': case 'sup-done': case 'sup-copy': case 'sup-skip': {
      if (!isOwnerHere()) return;
      const g = supPlan().find((x) => x.id === (t.dataset.id || ''));
      if (!g) return;
      const on = g.items.filter((x) => !(ui.ordOff || {})[x.ingredientId]);
      if (!on.length && t.dataset.act !== 'sup-skip') return;
      const msg = supplierMessage({ ...g, items: on }, g.mode === 'pickup' ? 'ko' : (ui.ordLang || 'de'), state.profile.shopName);
      if (t.dataset.act === 'sup-copy') { try { await navigator.clipboard.writeText(msg); toast(T('복사했어요. 거래처 대화창이나 메일에 붙여 넣으세요.', 'Kopiert.')); } catch { toast(T('복사가 막혀 있어요. 글을 길게 눌러 복사하세요.', 'Kopieren blockiert.')); } return; }
      if (t.dataset.act === 'sup-skip') {
        const snooze = { ...state.snooze };
        for (const it of g.items) snooze[`order:${it.ingredientId}`] = addDaysIso(ctx.today, 1);
        return commitUndoable(withLog({ ...state, snooze }, `발주 미룸(평소 배달): ${g.card ? g.card.name : ''}`, who()), T('평소 배달에 맡겼어요. 내일 다시 볼게요.', 'Wie immer – morgen wieder.'));
      }
      // 보내기(링크는 브라우저가 연다)·완료: 누가·언제·어디에 주문했는지 남기고, 다음 재고 보고 전까지 다시 띄우지 않는다
      const orders = { ...state.orders };
      for (const it of on) orders[it.ingredientId] = ctx.today;
      const via = t.dataset.act === 'sup-send' && g.card ? ` (${SUP.CHANNEL_INFO[g.card.channel] ? SUP.CHANNEL_INFO[g.card.channel].ko : ''})` : '';
      const line = on.map((x) => `${x.name}${x.qty !== null ? ` ${x.qty}${x.unit === 'pc' ? '개' : x.unit}` : ''}`).join(', ');
      return commitUndoable(withLog({ ...state, orders }, `${g.mode === 'pickup' ? '장보기' : '주문'}${via}: ${g.card ? `${g.card.name} — ` : ''}${line}`, who()), g.mode === 'pickup' ? T('샀다고 기록했어요.', 'Als eingekauft notiert.') : T('주문했다고 기록했어요.', 'Als bestellt notiert.'));
    }
    case 'ord-toggle': ui.ordOff = { ...(ui.ordOff || {}), [t.dataset.id]: !(ui.ordOff || {})[t.dataset.id] }; return render();
    case 'ord-lang': ui.ordLang = t.dataset.v; return render();
    case 'ord-skip': {
      const it = orderSuggestions(state, ctx.today).find((x) => x.ingredientId === t.dataset.id);
      return commitUndoable(withLog({ ...state, snooze: { ...state.snooze, [`order:${t.dataset.id}`]: addDaysIso(ctx.today, 1) } }, `${it ? it.name : ''} 발주 내일로 미룸`, who()), '내일 다시 보여 드릴게요.');
    }
    case 'ord-copy': case 'ord-done': {
      const home = state.profile.kind === 'home';
      const on = orderSuggestions(state, ctx.today).filter((x) => !(ui.ordOff || {})[x.ingredientId]);
      if (!on.length) return;
      if (t.dataset.act === 'ord-copy') {
        const msg = orderMessage(on, ui.ordLang || (home ? 'ko' : 'de'), state.profile.shopName);
        try { await navigator.clipboard.writeText(msg); toast('복사했습니다. 공급업체 대화창에 붙여 넣으세요.'); } catch { toast('복사가 막혀 있습니다. 아래 글을 길게 눌러 복사하세요.'); }
        return;
      }
      const orders = { ...state.orders };
      for (const it of on) orders[it.ingredientId] = ctx.today;
      ui.ordOff = {};
      return commitUndoable(withLog({ ...state, orders }, `${home ? '장보기' : '주문'}: ${on.map((x) => `${x.name}${x.qty !== null ? ` ${x.qty}${x.unit === 'pc' ? '개' : x.unit}` : ''}`).join(', ')}`, who()), home ? '샀다고 기록했습니다.' : '주문했다고 기록했습니다.');
    }
    case 'who': {
      if (ui.web) return;
      const el = document.getElementById('cap-text');
      if (el && ui.sheet) ui.sheet.text = el.value;
      ctx.commit({ ...state, settings: { ...state.settings, activeMember: t.dataset.id } });
      return ui.sheet ? renderSheet() : undefined;
    }
    case 'team-role': ui.teamRole = t.dataset.v; return render();
    case 'team-add': {
      const el = document.getElementById('tm-name');
      const name = el ? el.value.trim().slice(0, 30) : '';
      if (!name) { toast('이름을 적어 주세요.'); return; }
      if (teamNames().includes(name)) { toast('같은 이름이 이미 있습니다.'); return; }
      return ctx.commit({ ...state, team: [...state.team, { id: newId('mb'), name, role: ui.teamRole || 'staff' }] });
    }
    case 'team-del': {
      const prev = state;
      const gone = state.team.find((m) => m.id === t.dataset.id);
      const team = state.team.filter((m) => m.id !== t.dataset.id);
      const leadsLeft = team.some((m) => m.marketing);
      const warnLink = Boolean(gone && gone.marketing && state.settings.mkPost === 'delegate');
      ctx.commit({ ...SH.releaseMember(state, t.dataset.id, ctx.today), team, settings: { ...state.settings, activeMember: state.settings.activeMember === t.dataset.id ? '' : state.settings.activeMember, mkPost: leadsLeft ? state.settings.mkPost : 'owner' } });
      return toast(warnLink ? '뺐습니다. 마케팅 담당이었어요: 인스타·Windsor에서 이 사람 연결을 꼭 끊어 주세요.' : '뺐습니다. 지난 기록의 이름은 그대로 남습니다.', prev);
    }
    case 'set-kind': return ctx.commit({ ...state, profile: { ...state.profile, kind: t.dataset.v } });
    case 'bk-ok': return basketOk(t.dataset.key);
    case 'tax-step': {
      const id = t.dataset.id;
      const ev = [...generateTaxLoop(state.profile, Number(ctx.today.slice(0, 4)) - 1).events, ...generateTaxLoop(state.profile, Number(ctx.today.slice(0, 4))).events, ...generateTaxLoop(state.profile, Number(ctx.today.slice(0, 4)) + 1).events].find((e) => e.id === id);
      if (!ev) return;
      const steps = stepsOf(ev);
      const i = Number(t.dataset.i);
      const cur = state.tasks[`tax:${id}`] === 'done' ? steps.length : (state.taxSteps[id] || 0);
      const n = cur === i + 1 ? i : i + 1; // 마지막으로 체크한 단계를 다시 누르면 하나 되돌림
      const tasks = { ...state.tasks };
      if (n === steps.length) tasks[`tax:${id}`] = 'done'; else delete tasks[`tax:${id}`];
      const next = withLog({ ...state, tasks, taxSteps: { ...state.taxSteps, [id]: n } }, `${ev.title} · ${n === steps.length ? '끝냄' : `${steps[Math.max(0, n - 1)]}${n > cur ? ' 체크' : ' 되돌림'}`}`);
      if (n === steps.length) return commitUndoable(next, `${ev.title}: 모든 단계를 끝냈습니다.`);
      return ctx.commit(next);
    }
    case 'flow-node': ui.flowSel = ui.flowSel === t.dataset.id ? null : t.dataset.id; return render();
    case 'menu-view': ui.menuView = t.dataset.v; return render();
    case 'menu-go': ui.menuView = 'cards'; ui.menuStart = Number(t.dataset.i); render(); { const el = document.getElementById('menu-car'); if (el) el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' }); } return;
    case 'car-go': { const car = document.getElementById(t.dataset.car); if (car) carGo(car, Number(t.dataset.i)); return; }
    case 'vfilter': ui.verifyFilter = t.dataset.v; return render();
    case 'review': {
      if (!ui.reviewer.trim()) { toast('먼저 "확인하는 사람" 이름을 넣어 주세요.'); const el = document.getElementById('rv-by'); if (el) el.focus(); return; }
      return ctx.commit(withLog({ ...s, reviews: { ...s.reviews, [t.dataset.id]: { status: 'human', by: ui.reviewer.trim(), at: ctx.today, note: '' } } }, `규칙 사실 확인 · ${t.dataset.id}`, { by: ui.reviewer.trim(), role: 'office' }));
    }
    case 'unreview': { const r = { ...s.reviews }; delete r[t.dataset.id]; return ctx.commit({ ...s, reviews: r }); }
    case 'load-sample': {
      const base = { ...s, profile: { ...s.profile, ownerName: s.profile.ownerName || '사장님', country: s.profile.country || 'DE', state: s.profile.state || 'SN', city: s.profile.city || 'leipzig', alcohol: s.profile.alcohol ?? true } };
      state = normalize(sampleData(base)); saver.queue(state); ui.inStart = false; location.hash = 'cost'; return render();
    }
    case 'clear-sample': {
      const p = { ...s.profile, shopName: s.profile.shopName === '예시 한식당' ? '' : s.profile.shopName };
      return ctx.commit({ ...s, sample: false, profile: p, menus: [], ingredients: [], fixedCosts: [] });
    }
    case 'start-next':
      if (ui.startStep === 0 && !s.profile.ownerName.trim()) return toast('부를 이름을 넣어 주세요.');
      ui.startStep += 1; return render();
    case 'start-back': ui.startStep = Math.max(0, ui.startStep - 1); return render();
    case 'start-done': ui.inStart = false; ui.startStep = 0; stampJoined(true); location.hash = 'home'; return render();
    case 'copy-json':
      try { await navigator.clipboard.writeText(JSON.stringify(state, null, 2)); toast('복사했습니다.'); } catch { toast('이 화면에서는 복사가 막혀 있습니다.'); }
      return;
    case 'import-json': {
      const box = document.getElementById('import-box');
      try {
        let next = normalize(JSON.parse(box.value));
        // 웹앱: 로그인한 사장을 팀에 남기고, '나'는 로그인한 사람으로 (예전 대시보드 데이터 옮기기)
        if (ui.web && ui.web.role === 'owner') {
          const key = state.settings.activeMember;
          const me = state.team.find((m) => m.id === key) || { id: key, name: next.profile.ownerName || '사장님', role: 'owner' };
          next = { ...next, sample: false, team: [me, ...next.team.filter((m) => m.role !== 'owner' && m.id !== key)], settings: { ...next.settings, activeMember: key } };
        }
        ctx.commit(next); toast(ui.web ? '가져왔어요. 직원은 가게 탭 \'권한 위임\'에서 초대하세요.' : '가져왔습니다.');
      } catch { toast('붙여넣은 내용이 올바른 데이터가 아닙니다.'); }
      return;
    }
    case 'ai-stop': if (ui.intakeBusy) ui.intakeBusy.ctl.abort(); return;
    case 'props-open': ui.sheet = { kind: 'props' }; return renderSheet();
    case 'close-sheet-go': ui.sheet = null; renderSheet(); return; // 링크 이동은 그대로
    case 'car-prev': case 'car-next': {
      const car = document.getElementById(t.dataset.car);
      if (car) carGo(car, carIndex(car) + (t.dataset.act === 'car-next' ? 1 : -1));
      return;
    }
    case 'ask-fill': {
      if (ui.sheet && ui.sheet.kind === 'props') { ui.sheet = null; renderSheet(); }
      ui.draftQ = t.dataset.q; ui.guideOpen = false;
      if (route() !== 'ai') { location.hash = 'ai'; return; }
      render();
      const box = document.getElementById('ask-box');
      if (box) { box.focus(); box.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); }
      return;
    }
    case 'guide-toggle': ui.guideOpen = !ui.guideOpen; render(); { const g = document.getElementById('guide'); if (g) g.scrollIntoView({ block: 'nearest' }); } return;
    case 'chat-send': return sendChat();
    case 'chat-stop': if (ui.chatBusy) ui.chatBusy.ctl.abort(); return;
    case 'chat-clear': return ctx.commit({ ...s, chat: [] });
    case 'brief-refresh': return runBrief(advisorModel(ctx), true);
    case 'redo-start': ui.inStart = true; ui.startStep = 0; location.hash = ''; return render();
    case 'reset-all':
      if (ui.resetArmed && Date.now() - ui.resetArmed < 6000) return resetAll();
      ui.resetArmed = Date.now(); render(); setTimeout(() => { if (ui.resetArmed) { ui.resetArmed = 0; if (route() === 'prefs') render(); } }, 6100);
      return;
    case 'rc-manual': { const md = manualDraft(ctx.today); openKeys.add(`rc:${md.id}`); return ctx.commit({ ...s, intake: { ...s.intake, queue: [md, ...s.intake.queue] } }); }
    case 'rc-drop': return ctx.commit({ ...s, intake: { ...s.intake, queue: s.intake.queue.filter((q) => q.id !== rd) } });
    case 'rl-add': return updateDraft(rd, (x) => { x.lines.push(emptyLine()); return x; });
    case 'rl-del': { const rl = t.closest('[data-rl]').dataset.rl; return updateDraft(rd, (x) => { x.lines = x.lines.filter((l) => l.id !== rl); return x; }); }
    case 'rc-save': {
      const draft = s.intake.queue.find((q) => q.id === rd);
      if (!draft || draft.lines.some((l) => lineProblems(l).length)) return toast('채워야 할 칸이 남아 있습니다.');
      ctx.commit(withLog(applyDraft(s, draft), `영수증 반영 · ${(draft.lines || []).length}줄`));
      return toast('재료 가격에 저장했습니다. 메뉴 원가가 새 가격으로 바뀝니다.');
    }
    default:
  }
});

// 입력: 시트 안은 조용히 초안만 고치고, 구조가 바뀌는 값만 다시 그린다.
function onField(e, isChange) {
  const t = e.target;
  // 고르기 칸(select)은 고른 뒤 한 번만 반영한다. input·change 두 번에 화면을 두 번 그리면
  // 휴대폰에서 고르기 창이 다시 뜬다 (2026-12-09 주·도시 고르기 두 번 뜨던 문제)
  if (t.tagName === 'SELECT' && !isChange) return;
  if (t.classList && t.classList.contains('pp-file')) {
    if (isChange && t.files && t.files[0]) {
      const f = t.files[0];
      shrinkPhoto(f).then((d) => { if (!d) return toast('사진이 너무 커요. 다른 사진으로 해 주세요.'); ui.ppNew = { data: d, note: '' }; render(); const el = document.getElementById('pp-note'); if (el) el.scrollIntoView({ block: 'center' }); })
        .catch(() => toast('이 사진은 열 수 없어요. JPEG·PNG로 해 주세요.'));
    }
    return;
  }
  if (t.dataset.repMonth !== undefined && isChange) { ui.repMonth = /^\d{4}-\d{2}$/.test(t.value) ? t.value : ''; return render(); }
  // 재료마다 거래처 고르기 (빈 값 = 매입 기록에서 배운 곳)
  if (t.dataset.ingSup !== undefined && isChange) {
    if (!isOwnerHere()) return;
    const v = t.value;
    if (v && !SUP.findSupplier(state, v)) return;
    let next = state;
    // 아직 저장 전인(기록에서 생긴) 거래처를 고르면 카드도 함께 남긴다
    const card = v ? SUP.findSupplier(state, v) : null;
    if (card && !card.saved) next = { ...next, suppliers: [...(next.suppliers || []), SUP.normalizeSupplier(card)] };
    return ctx.commit({ ...next, ingredients: next.ingredients.map((x) => (x.id === t.dataset.ingSup ? (v ? { ...x, supplierId: v } : (({ supplierId, ...rest }) => rest)(x)) : x)) });
  }
  // 재료·메뉴의 독일어 이름 (거래처 주문·손님 캡션용)
  if ((t.dataset.ingDe || t.dataset.menuDe) && isChange) {
    const v = t.value.trim().slice(0, 60);
    if (t.dataset.ingDe) return ctx.commit({ ...state, ingredients: state.ingredients.map((x) => (x.id === t.dataset.ingDe ? { ...x, de: v } : x)) });
    return ctx.commit({ ...state, menus: state.menus.map((x) => (x.id === t.dataset.menuDe ? { ...x, de: v } : x)) });
  }
  // 시간대별 운영 설정 (사장): 바꾸면 바로 저장
  if ((t.dataset.tb || t.dataset.ti) && isChange && isOwnerHere()) {
    const f = t.dataset.f;
    const bid = t.dataset.tb || t.dataset.tbOf;
    const v = t.type === 'checkbox' ? t.checked : t.value;
    const blocks = state.settings.timeBlocks.map((b) => {
      if (b.id !== bid) return b;
      if (t.dataset.tb) return { ...b, [f]: typeof v === 'string' ? v.trim() : v };
      return { ...b, items: b.items.map((x) => (x.id === t.dataset.ti ? { ...x, [f]: typeof v === 'string' ? v.trim() : v } : x)) };
    });
    return ctx.commit({ ...state, settings: { ...state.settings, timeBlocks: blocks } });
  }
  if (t.dataset.hr && isChange) { const v = Number(t.value); if (Number.isInteger(v)) ctx.commit({ ...state, settings: { ...state.settings, [t.dataset.hr]: v } }); return; }
  if (t.dataset.mk && isChange) {
    if (t.dataset.mk === 'insta') { const v = t.value.trim().replace(/^@/, '').toLowerCase(); if (v && !/^[a-z0-9._]{1,30}$/.test(v)) return toast('계정 이름은 영어 소문자·숫자·점·밑줄만 돼요.'); return ctx.commit({ ...state, settings: { ...state.settings, insta: v } }); }
    if (t.dataset.mk === 'instaPro') return ctx.commit({ ...state, settings: { ...state.settings, instaPro: t.checked } });
  }
  if (t.id === 'pp-note') { if (ui.ppNew) ui.ppNew.note = t.value; return; }
  if (t.dataset.ppCap) {
    const id = t.dataset.ppCap; ui.ppCap = { ...(ui.ppCap || {}), [id]: t.value };
    if (isChange) { delete ui.ppCap[id]; state = normalize({ ...PP.patchPhotoPost(state, id, { caption: t.value.slice(0, 1000) }), updatedAt: new Date().toISOString() }); saver.queue(state); }
    return;
  }
  if (t.id === 'pk-ref') { ui.pkRef = t.value; return; }
  if (t.dataset.biz && isChange) {
    const f = t.dataset.biz; const val = t.value.trim();
    if (!val) return;
    if (f === 'shopName') return ctx.commit({ ...state, profile: { ...state.profile, shopName: val.slice(0, 60) } });
    return ctx.commit({ ...state, profile: { ...state.profile, biz: { ...(state.profile.biz || {}), [f]: val.slice(0, 120) } } });
  }
  if (t.dataset.sl && isChange) {
    const id = t.dataset.id;
    if (t.dataset.sl === 'member') {
      const patch = t.value === '__open' ? { open: true, memberId: '' } : { open: false, memberId: t.value };
      return ctx.commit(withLog(SH.setSlot(state, id, patch), `근무표: ${patch.open ? '빈 근무로' : SH.memberName(state, patch.memberId)} (${id})`, who()));
    }
    if (t.dataset.sl === 'start' || t.dataset.sl === 'end') {
      // '9' → 09:00, '930' → 09:30, '16.30' → 16:30
      const v = t.value.trim().replace(/[.,h]/g, ':');
      const m = v.match(/^(\d{1,2})(?::?(\d{2}))?$/);
      const hh = m ? Number(m[1]) : NaN; const mm = m && m[2] ? Number(m[2]) : 0;
      if (!(hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59)) { toast('시간은 16:30처럼 적어 주세요.'); return render(); }
      const val = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      const cur = state.shiftPlan.slots.find((x) => x.id === id);
      if (cur && !SH.validTimes(t.dataset.sl === 'start' ? val : cur.start, t.dataset.sl === 'end' ? val : cur.end)) { toast('시작과 끝이 같아요. 끝나는 시간을 바꿔 주세요.'); return render(); }
      return ctx.commit(SH.setSlot(state, id, { [t.dataset.sl]: val }));
    }
    return;
  }
  const s = state;
  const d = ui.sheet;
  if (t.id === 'ask-box') { ui.draftQ = t.value; return; }
  if (t.id === 'cap-text' && ui.sheet) { ui.sheet.text = t.value; return; }
  if (t.dataset.rt && ui.sheet && ui.sheet.kind === 'ritual') {
    const d = ui.sheet.data;
    const f = t.dataset.rt;
    if (f === 'temp') { d.temps[t.dataset.dev] = t.value; if (isChange) setTimeout(renderSheet, 0); return; }
    if (f === 'action') { d.actions[t.dataset.dev] = t.value; return; }
    if (f === 'anon' || f === 'ordered') { d[f] = t.checked; return; }
    d[f] = t.value; return;
  }
  if (t.id === 'rt-file') { if (isChange && t.files && t.files[0]) { ui.sheet.data.photo = true; ui.sheet.filled.push('영수증'); readReceipt(t.files[0]); setTimeout(renderSheet, 0); } return; }
  if (t.dataset.rvReply) { ui.rvReply = { ...(ui.rvReply || {}), [t.dataset.rvReply]: t.value }; return; }
  if (t.dataset.postCap) { ui.postCap = { ...(ui.postCap || {}), [t.dataset.postCap]: t.value }; return; }
  if (t.dataset.ibAnon !== undefined) { return patchEv(t.dataset.ev, (e) => { e.anon = t.checked; return e; }, isChange); }
  if (t.id === 'cap-file') { if (isChange && t.files && t.files[0]) readPhoto(t.files[0]); t.value = ''; return; }
  if (t.dataset.ib && t.dataset.ev) {
    const f = t.dataset.ib;
    const v = t.value;
    return patchEv(t.dataset.ev, (e) => {
      if (f === 'name') { const mt = matchIngredient(v, state.ingredients); e.name = v.slice(0, 60); e.ingredientId = mt.id; e.candidates = mt.candidates; e.conf.name = 1; }
      if (f === 'qty') { const n = parseNumber(v); e.qty = Number.isFinite(n) && n >= 0 ? n : null; e.conf.qty = 1; }
      if (f === 'unit') { const u = v.trim(); e.unit = UNIT_BACK[u] || u.slice(0, 8); e.conf.unit = 1; }
      if (f === 'price') { const c = parseEuro(v); e.priceCents = Number.isFinite(c) && c > 0 ? c : null; e.conf.priceCents = 1; }
      if (f === 'text') { e.text = v.slice(0, e.kind === 'review' ? 1200 : 300); e.conf.kind = 1; }
      if (f === 'platform') e.platform = v;
      if (f === 'udAmount') { const n = parseNumber(v); e.unitDef = Number.isFinite(n) && n > 0 ? { amount: n, unit: (e.unitDef && e.unitDef.unit) || 'kg' } : null; }
      if (f === 'udUnit') { e.unitDef = { amount: (e.unitDef && e.unitDef.amount) || null, unit: v }; if (!e.unitDef.amount) e.unitDef = null; }
      return e;
    }, isChange);
  }
  if (t.id === 'rc-file') {
    if (isChange && t.files && t.files[0]) readReceipt(t.files[0]);
    return;
  }
  // [찍기] (서버 접수: 원본 보관 → 정리 → 승인 탭). 예전엔 cap-file 과 id가 같아 위의 AI 사진 읽기로 새고 있었다
  if (t.id === 'zt-file') {
    if (isChange && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; capturePhoto(f); }
    return;
  }
  if (t.id === 'zb-file') {
    if (isChange && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; zbonPhoto(f); }
    return;
  }
  // Z-Bon 검수 칸: 칸을 떠날 때 다시 검산해서 맞지 않는 칸만 주황 테두리
  if (t.dataset && t.dataset.zb && ui.sheet && ui.sheet.zb) {
    const z = ui.sheet.zb;
    z.vals = { ...(z.vals || { date: ctx.today }), [t.dataset.zb]: t.dataset.zb === 'date' ? t.value : toCents(t.value) };
    if (isChange) { z.checked = true; resheet(); }
    return;
  }
  if (t.id === 'ei-file') {
    if (isChange && t.files && t.files.length) { readInvoiceFiles([...t.files]); t.value = ''; }
    return;
  }
  if (d && sheetRoot.contains(t)) {
    const li = t.closest('[data-line]');
    const ld = li ? d.lines[Number(li.dataset.line)] : null;
    if (t.dataset.d) d[t.dataset.d] = t.value;
    if (ld && t.dataset.l) ld[t.dataset.l] = t.value;
    if (ld && t.dataset.nu) ld.newUnit[t.dataset.nu] = t.type === 'checkbox' ? t.checked : t.value;
    if (ld && t.dataset.lp) ld.price[t.dataset.lp] = t.dataset.lp === 'vat' ? Number(t.value) : t.value;
    if (t.dataset.g) d[t.dataset.g] = t.value;
    if (t.dataset.gp) d.price[t.dataset.gp] = t.dataset.gp === 'vat' ? Number(t.value) : t.value;
    if (t.dataset.suF) d.shop[Number(t.closest('[data-su]').dataset.su)][t.dataset.suF] = t.value;
    if (isChange && (t.dataset.l === 'name' || t.dataset.l === 'unit' || t.dataset.nu === 'unknown')) resheet();
    return;
  }
  if (t.hasAttribute('data-reviewer')) {
    ui.reviewer = t.value;
    try { localStorage.setItem('gage-reviewer', t.value); } catch { /* 없음 */ }
    return;
  }
  if (!isChange) {
    if (t.dataset.start) state.profile[t.dataset.start] = t.value; // 다음 버튼 전에 반영
    return;
  }
  if (t.dataset.rf || t.dataset.rh) {
    const rdId = t.closest('[data-rd]').dataset.rd;
    const rl = t.closest('[data-rl]');
    return updateDraft(rdId, (x) => {
      if (t.dataset.rh) { x[t.dataset.rh] = t.value; return x; }
      const l = x.lines.find((y) => y.id === rl.dataset.rl);
      const f = t.dataset.rf;
      if (f === 'include') l.include = t.checked;
      else if (f === 'vatRate') l.vatRate = Number(t.value);
      else if (f === 'ingredientId') { l.ingredientId = t.value === '__new' ? '' : t.value; if (t.value === '__new' && !l.newName) l.newName = l.name; }
      else l[f] = t.value;
      l.uncertain = l.uncertain.filter((u) => u !== f);
      return x;
    });
  }
  if (t.dataset.place === 'state') return ctx.commit({ ...s, profile: { ...s.profile, country: t.value ? 'DE' : s.profile.country, state: t.value || null, city: t.value ? onlyCity(t.value) : null } });
  if (t.dataset.place === 'city') return ctx.commit({ ...s, profile: { ...s.profile, city: t.value && CITIES[`${s.profile.country}-${s.profile.state}`] ? t.value : null } });
  if (t.dataset.start) return ctx.commit({ ...s, profile: { ...s.profile, [t.dataset.start]: t.value.trim() } });
  if (t.dataset.p) return ctx.commit({ ...s, profile: { ...s.profile, [t.dataset.p]: t.value || null } });
  if (t.dataset.pEuro) {
    const c = t.value.trim() ? parseEuro(t.value) : null;
    if (t.value.trim() && c === null) return toast('금액을 숫자로 넣어 주세요.');
    return ctx.commit({ ...s, profile: { ...s.profile, [t.dataset.pEuro]: c } });
  }
  if (t.dataset.setting) {
    const n = parseNumber(t.value);
    if (n === null) return toast('숫자를 넣어 주세요.');
    const v = t.dataset.setting === 'costAlertRatio' ? n / 100 : Math.round(n);
    return ctx.commit({ ...s, settings: { ...s.settings, [t.dataset.setting]: v } });
  }
  if (t.dataset.fixed) {
    const id = t.closest('[data-id]').dataset.id;
    const fixedCosts = s.fixedCosts.map((f) => {
      if (f.id !== id) return f;
      if (t.dataset.fixed === 'name') return { ...f, name: t.value };
      if (t.dataset.fixed === 'source') return { ...f, source: t.value };
      const c = t.value.trim() ? parseEuro(t.value) : null;
      if (t.value.trim() && c === null) { toast('금액을 숫자로 넣어 주세요.'); return f; }
      return { ...f, monthlyCents: c };
    });
    return ctx.commit({ ...s, fixedCosts });
  }
}
document.body.addEventListener('input', (e) => onField(e, false));
document.body.addEventListener('change', (e) => onField(e, true));
// 넓은 화면: 인보이스 파일을 끌어다 놓기
document.body.addEventListener('dragover', (e) => { const z = e.target.closest && e.target.closest('.drop-zone'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.body.addEventListener('dragleave', (e) => { const z = e.target.closest && e.target.closest('.drop-zone'); if (z) z.classList.remove('over'); });
document.body.addEventListener('drop', (e) => {
  const z = e.target.closest && e.target.closest('.drop-zone');
  if (!z) return;
  e.preventDefault();
  z.classList.remove('over');
  const files = [...((e.dataTransfer && e.dataTransfer.files) || [])];
  if (files.length) readInvoiceFiles(files);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.sheet) { ui.sheet = null; renderSheet(); }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('g[role=button]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target.id === 'ask-box') { e.preventDefault(); sendChat(); }
});

// ---------- 시작 ----------
function pickLocal() {
  try {
    localStorage.setItem('__t', '1');
    localStorage.removeItem('__t');
    return localRepo(localStorage);
  } catch {
    return memoryRepo();
  }
}

// ── 자체 웹앱 모드: /api 가 답하면 이메일 로그인 → 가게 → 서버 저장소 ──
async function bootWeb() {
  const qs = new URLSearchParams(location.search);
  const token = qs.get('t');
  const invite = qs.get('invite');
  const igBack = qs.get('insta');
  if (token || invite || igBack) history.replaceState(null, '', '/' + location.hash);
  if (igBack && INSTA_BACK[igBack]) setTimeout(() => toast(INSTA_BACK[igBack]), 600);
  if (token) {
    ui.auth = { step: 'busy', text: T('들어가는 중…', 'Wird geöffnet …') };
    render();
    const v = await apiFetch('/api/auth/verify', { method: 'POST', body: { token } }).catch(() => null);
    if (!v || v.status !== 200) { ui.auth = { step: 'email', err: AUTH_ERR.expired }; render(); return true; }
  }
  const p = await probe();
  if (p.mode === 'none') return false;
  if (p.mode === 'login') {
    ui.auth = { step: 'email', invite: invite || '' };
    render();
    // 초대 링크면 어느 가게가 불렀는지 먼저 보여 준다 (가게 이름만, 이메일은 안 받음)
    if (invite) apiFetch(`/api/invite?token=${encodeURIComponent(invite)}`).then((r) => { if (r && r.status === 200 && ui.auth && ui.auth.invite) { ui.auth.inviteShop = r.json.shop; render(); } }).catch(() => {});
    return true;
  }
  const shops = p.me.shops || [];
  if (!shops.length) { ui.auth = { step: 'ob1', ob: { me: p.me.user.name || '' } }; render(); return true; }
  let pick = shops[0];
  try { const want = localStorage.getItem('gage-shop'); pick = shops.find((x) => x.id === want) || pick; } catch { /* */ }
  return openShop(pick, p.me);
}

// 온보딩 2단계 입력값 (스위치는 누를 때마다 ob 에 이미 들어 있다)
// 거래처 편집 칸 읽기 (버튼을 눌러 다시 그리기 전에 적은 값이 사라지지 않게)
function supRead(id) {
  const v = (k) => { const el = document.getElementById(`sup-${k}-${id}`); return el ? el.value : undefined; };
  const out = {};
  for (const [k, f] of [['phone', 'phone'], ['email', 'email'], ['url', 'url'], ['cut', 'cutoff']]) { const x = v(k); if (x !== undefined) out[f] = x; }
  return out;
}
const supPlan = () => SUP.orderPlan(state, ctx.today, orderSuggestions(state, ctx.today), { minutes: (() => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); })() });
function obRead(prev = {}) {
  const v = (id) => (document.getElementById(id) || {}).value;
  const ob = { ...prev };
  if (v('ob-name') !== undefined) ob.name = String(v('ob-name')).trim();
  if (v('ob-me') !== undefined) ob.me = String(v('ob-me')).trim();
  if (v('ob-open') !== undefined) ob.open = parseInt(v('ob-open'), 10);
  if (v('ob-close') !== undefined) ob.close = parseInt(v('ob-close'), 10);
  const c = v('ob-city');
  if (c) { const [st, city] = String(c).split('|'); ob.state = (st || '').replace(/^DE-/, ''); ob.city = city; }
  return ob;
}

async function loadWebMembers() {
  if (!ui.web || ui.web.role !== 'owner') return;
  const r = await apiFetch(`/api/shops/${encodeURIComponent(ui.web.shopId)}/members`).catch(() => null);
  if (r && r.status === 200) { ui.webMembers = r.json; if (route() === 'shop') render(); }
}

// Yolkly를 쓰기 시작한 날을 한 번 남긴다 (그 전 기한은 '지남'이 아니라 '확인할 일')
function stampJoined(owner) {
  if (!owner || !state || !state.profile || state.profile.joinedOn) return;
  ctx.commit({ ...state, profile: { ...state.profile, joinedOn: ctx.today } });
}

async function openShop(shop, me) {
  ui.auth = { step: 'busy', text: T(`${shop.name} 여는 중…`, `${shop.name} wird geöffnet …`) };
  render();
  const r = await apiFetch(`/api/shops/${encodeURIComponent(shop.id)}/state`);
  if (r.status !== 200) { ui.auth = { step: 'email', err: '가게를 열지 못했어요. 다시 들어와 주세요.' }; render(); return true; }
  const ar = apiRepo({
    shopId: shop.id, role: r.json.role, memberKey: r.json.memberKey,
    onRemote: (st, msg) => { state = st; render(); if (msg) toast(msg); },
    onNote: (msg) => toast(msg),
    // 오프라인 발신함에 남은 기록 수 → 위쪽 띠
    onQueue: (n) => { if (ui.outboxN !== n) { ui.outboxN = n; scheduleRender(); } },
  });
  if (ui.stopOutbox) ui.stopOutbox();
  ui.stopOutbox = outboxFor(shop.id).start();
  ui.canRecord = canRecord();
  ui.sttLang = sttLang();
  ui.caps = null;
  captureCaps(shop.id).then((c) => { ui.caps = c; if (['now', 'today'].includes(route())) render(); });
  state = await ar.load();
  // 서버 모드에서는 이름 칩 대신 로그인한 사람이 '나'
  state = { ...state, settings: { ...state.settings, activeMember: r.json.memberKey } };
  if (r.json.role === 'owner' && !state.team.some((m) => m.id === r.json.memberKey)) {
    state = { ...state, team: [{ id: r.json.memberKey, name: me.user.name || '사장님', role: 'owner' }, ...state.team], profile: { ...state.profile, shopName: state.profile.shopName || shop.name, ownerName: state.profile.ownerName || me.user.name || '' } };
  }
  try { localStorage.setItem('gage-shop', shop.id); } catch { /* */ }
  repo = ar;
  sample = serverSample(shop.id, () => aiTask);
  aiImages = true;
  // 플랜: 사장은 상태·결제 여부까지, 직원은 등급 이름만 (서버가 그렇게 보낸다)
  ui.web = { shopId: shop.id, role: r.json.role, email: me.user.email, shops: me.shops, plan: r.json.plan || { effectiveTier: 'pro' }, meta: { betaCoreOnly: Boolean(r.json.meta && r.json.meta.betaCoreOnly === true) } };
  if (!canHere(ctx, 'ai')) sample = null; // Starter·해지: AI 버튼들이 저절로 사라진다
  ui.auth = null;
  loadWebMembers();
  photos = apiPhotoStore(shop.id);
  ui.insta = { ready: false, linked: false, username: '' };
  instaInfo(shop.id).then((x) => { ui.insta = x; if (['marketing', 'now', 'today'].includes(route())) render(); });
  ui.push = { support: pushSupport(), state: 'off' };
  if (ui.push.support === 'yes') pushState().then((st) => { ui.push.state = st; if (route() === 'shop') render(); });
  ui.inStart = r.json.role === 'owner' && !hasContent(state) && !state.profile.ownerName;
  // 가게 신문·법 변경·관청 정보: 서버의 공유 자료(예약 작업이 씀)를 아티팩트 저장소와 같은 모양으로 읽는다
  const shared = { doc: (p) => ({ get: async () => { const x = await apiFetch(`/api/shared?path=${encodeURIComponent(p)}`).catch(() => null); return x && x.status === 200 ? x.json.doc : null; } }) };
  loadTrends(shared);
  loadAuthorities(shared);
  loadRuleUpdates(shared);
  loadMail();
  loadWeather();
  saver = makeSaver(ar, { onStatus });
  ui.ready = true;
  // 셀프 온보딩: 방금 만든 가게면 고른 답을 채우고, 아직 안 끝난 새 가게면 마법사로
  if (r.json.role === 'owner' && ui.obPending) {
    state = applyOnboarding(state, ui.obPending, ctx.today); ui.obPending = null; ui.inStart = false;
    ctx.commit(state); location.hash = 'home';
  } else if (r.json.role === 'owner' && (state.settings.onboardingDone === false || ui.inStart)) {
    ui.inStart = false;
    ui.auth = { step: 'ob1', shopId: shop.id, ob: { name: state.profile.shopName || shop.name, me: state.profile.ownerName || me.user.name || '' } };
  }
  // WhatsApp 대타 링크(?cv=요청)로 들어옴 → [지금] 탭의 대타 카드로
  if (new URLSearchParams(location.search).get('cv')) { try { history.replaceState(null, '', `${location.pathname}#now`); } catch { location.hash = 'now'; } }
  // Stripe 결제 창에서 돌아옴: 웹훅이 플랜을 바꿀 시간을 잠깐 두고 다시 읽는다
  const bill = new URLSearchParams(location.search).get('billing');
  if (bill && r.json.role === 'owner') {
    try { history.replaceState(null, '', `${location.pathname}${location.hash}`); } catch { /* */ }
    if (bill === 'done') {
      toast(T('결제가 끝났어요. 구독 상태를 곧 반영해요.', 'Zahlung erledigt – der Status wird gleich aktualisiert.'));
      const sid = shop.id;
      setTimeout(async () => {
        const x = await apiFetch(`/api/shops/${encodeURIComponent(sid)}/state`).catch(() => null);
        if (x && x.status === 200 && ui.web && ui.web.shopId === sid) { ui.web.plan = x.json.plan || ui.web.plan; sample = canHere(ctx, 'ai') ? serverSample(sid, () => aiTask) : null; render(); }
      }, 4000);
    } else toast(T('결제를 취소했어요. 바뀐 것은 없어요.', 'Zahlung abgebrochen – nichts geändert.'));
  }
  // 직원 첫 입장: 이 기기에서 처음이면 10초 화면 한 장
  if (r.json.role !== 'owner') { try { ui.staffOb = !localStorage.getItem(`yk-staff-ob:${shop.id}:${r.json.memberKey}`); } catch { ui.staffOb = false; } }
  stampJoined(r.json.role === 'owner' && !ui.auth);
  render();
  return true;
}

async function boot() {
  initLang();
  if (!(window.claude && typeof window.claude.use === 'function') && /^https?:$/.test(location.protocol)) {
    if (await bootWeb()) return;
  }
  repo = pickLocal();
  state = await repo.load();
  ui.inStart = !state.profile.ownerName && !state.sample && !hasContent(state);
  saver = makeSaver(repo, { onStatus });
  stampJoined(!ui.inStart && !state.sample);
  render();

  const use = window.claude && typeof window.claude.use === 'function' ? window.claude.use.bind(window.claude) : null;
  if (!use) { ui.ready = true; render(); return; }
  const timeout = (ms) => new Promise((r) => setTimeout(() => r(null), ms));
  // AI(영수증 읽기)
  Promise.race([use('sample'), timeout(10000)]).then(async (fn) => {
    if (!fn) return;
    sample = fn;
    const lim = await fn.limits().catch(() => null);
    aiImages = Boolean(lim && lim.images);
    if (route() === 'intake') render();
  }).catch(() => {});
  Promise.race([use('downloads'), timeout(10000)]).then((d) => { downloads = d || null; }).catch(() => {});
  Promise.race([use('mcp'), timeout(10000)]).then((m) => { mcp = m || null; }).catch(() => {});
  // 공유 저장소
  try {
    const db = await Promise.race([use('db'), timeout(10000)]);
    if (!db) { ui.ready = true; render(); return; }
    // 가상 체험 중이면 진짜 저장소를 건드리지 않는다 (나가면 새로 불러온다)
    if (ui.demo) { ui.ready = true; return; }
    const dr = dbRepo(db);
    const remote = await dr.load();
    if (ui.demo) { ui.ready = true; return; } // 불러오는 사이에 체험을 시작했으면 손대지 않는다
    const remoteHas = Boolean(remote.updatedAt) || hasContent(remote);
    // 안전장치 3: 이 기기가 비어 있으면 시각과 상관없이 공유 저장소가 이긴다
    const localNewer = hasContent(state) && (!hasContent(remote) || (state.updatedAt && (!remote.updatedAt || state.updatedAt > remote.updatedAt)));
    if (localNewer && hasContent(remote)) { try { localStorage.setItem('gage-dashboard-v1-before-push', JSON.stringify(remote)); } catch { /* 없음 */ } }
    if (remoteHas && !localNewer) {
      state = remote;
      if (state.profile.ownerName || state.sample || hasContent(state)) ui.inStart = false;
    }
    repo = dr;
    dbh = db;
    loadTrends(db);
    loadAuthorities(db);
    loadRuleUpdates(db);
    saver = makeSaver(dr, { onStatus });
    if (localNewer) saver.queue(state);
    ui.ready = true;
    render();
  } catch {
    // 공유 저장소를 못 쓰면 이 기기에 계속 저장한다.
    ui.ready = true;
    render();
  }
}
// AI 참모: 앱을 열 때 돌 차례인 에이전트를 돌린다 (사장 화면만, 하루 한 번씩)
let agentBusy = false;
// ---------- 사진 → 게시물 ----------
function hydratePhotos() {
  for (const img of document.querySelectorAll('img[data-pp-img]')) {
    const id = img.dataset.ppImg;
    photos.get(id).then((d) => { if (d && img.isConnected) img.src = d; else if (!d && img.isConnected) img.alt = '사진을 불러오지 못했어요 (14일 지나 지웠거나 다른 기기에서만 있음)'; }).catch(() => {});
  }
}
// 사진을 1080px JPEG로 줄인다 (공유 저장소 문서 크기 안으로)
async function shrinkPhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    let side = 1080;
    for (let k = 0; k < 6; k++) {
      const r = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * r); c.height = Math.round(img.naturalHeight * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const d = c.toDataURL('image/jpeg', k < 3 ? 0.82 - k * 0.12 : 0.6);
      if (d.length <= PP.MAX_PHOTO_BYTES) return d;
      if (k >= 2) side = Math.round(side * 0.8);
    }
    return null;
  } finally { URL.revokeObjectURL(url); }
}
const dataToFile = (d, name) => { const [h, b] = d.split(','); const bin = atob(b); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new File([u], name, { type: h.slice(5, h.indexOf(';')) }); };
async function captionByAI(id) {
  const p = (state.photoPosts || []).find((x) => x.id === id);
  if (!p || !sample || !aiImages) return false;
  const d = await photos.get(id);
  if (!d) return false;
  const out = await aiCall('photo-post', () => sample.json(PP.photoCaptionPrompt(contextFor('photoPost', state), p.note, p.lang), { images: [dataToFile(d, 'photo.jpg')], cache: false, modelTier: 'quick' }));
  const ok = PP.acceptPhotoCaption(out, p.note);
  if (!ok) { logAI('photo-post-check', performance.now(), false, ['number']); return false; }
  const chk = checkOutput('caption', ok.caption, { lang: p.lang });
  if (!chk.ok) { logAI('photo-post-check', performance.now(), false, chk.issues.map((i) => i.code)); return false; }
  ui.ppWarn = { ...(ui.ppWarn || {}), [id]: chk.issues };
  if (ui.ppCap) delete ui.ppCap[id];
  ctx.commit(PP.patchPhotoPost(state, id, { caption: ok.caption, ai: true, subject: ok.subject, people: ok.people }));
  return true;
}
// ---------- 인스타 바로 올리기 ----------
// 사진을 4:5~1.91:1로 자르고 JPEG로
async function cropForInsta(data) {
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = data; });
  const c0 = PP.instaCrop(img.naturalWidth, img.naturalHeight);
  if (c0.w === img.naturalWidth && c0.h === img.naturalHeight && data.startsWith('data:image/jpeg')) return data;
  const c = document.createElement('canvas'); c.width = c0.w; c.height = c0.h;
  c.getContext('2d').drawImage(img, c0.x, c0.y, c0.w, c0.h, 0, 0, c0.w, c0.h);
  return c.toDataURL('image/jpeg', 0.86);
}
const asObj = (pl) => { if (typeof pl === 'string') { try { return JSON.parse(pl); } catch { return { text: pl }; } } return pl || {}; };
// 응답 안에서 이름이 맞는 첫 값 (커넥터마다 감싸는 모양이 달라서)
function dig(o, test, depth = 0) {
  if (!o || typeof o !== 'object' || depth > 5) return undefined;
  for (const [k, v] of Object.entries(o)) { if (test(k, v)) return v; }
  for (const v of Object.values(o)) { const r = dig(v, test, depth + 1); if (r !== undefined) return r; }
  return undefined;
}
const MCP_HELP = {
  server_not_connected: (n) => `${n}가 연결돼 있지 않아요. claude.ai 설정 → 커넥터에서 연결해 주세요.`,
  needs_reauth: (n) => `${n} 연결이 풀렸어요. claude.ai 설정 → 커넥터에서 다시 연결해 주세요.`,
  selection_required: (n) => `${n} 연결이 여러 개예요. claude.ai가 묻는 창에서 하나를 골라 주세요.`,
  not_in_manifest: (n) => `${n} 사용을 허락하지 않았어요. 다시 누르면 허락 창이 떠요.`,
  approval_required: (n) => `${n} 사용을 허락해야 해요. 다시 눌러 허락해 주세요.`,
  consent_required: (n) => `${n} 사용을 허락해야 해요. 다시 눌러 허락해 주세요.`,
  blocked_by_policy: (n) => `조직 정책으로 ${n}를 쓸 수 없어요.`,
};
function mcpMsg(err, name, step) {
  const code = (err && err.code) || 'upstream_error';
  if (code === 'web_msg') return String(err.message || '').slice(0, 160);
  if (MCP_HELP[code]) return MCP_HELP[code](name);
  if (code === 'tool_error') { const m = String(err.message || '').replace(/\s+/g, ' ').slice(0, 140); return `${step === 'post' ? '인스타가 거절했어요' : `${name} 오류`}: ${m}`; }
  if (step === 'post') return '올라갔는지 확실하지 않아요. 인스타 앱에서 확인한 뒤 필요하면 다시 눌러 주세요.';
  return `${name}에 닿지 못했어요. 잠시 뒤 다시 눌러 주세요.`;
}
async function postToInsta(id) {
  const p0 = (state.photoPosts || []).find((x) => x.id === id);
  if (!p0) return;
  const box = document.querySelector(`[data-pp-cap="${CSS.escape(id)}"]`);
  const cap = (box ? box.value : p0.caption).trim();
  if (cap !== p0.caption) state = normalize({ ...PP.patchPhotoPost(state, id, { caption: cap }), updatedAt: new Date().toISOString() });
  const chk = checkOutput('caption', cap, { lang: p0.lang });
  if (!chk.ok) return toast('캡션에 약속·원가 같은 표현이 있어 올리지 않았어요. 고친 뒤 다시 눌러 주세요.');
  const busy = (m) => { ui.ppBusy = { ...(ui.ppBusy || {}), [id]: m }; render(); };
  const fail = (step, err, name) => {
    const msg = mcpMsg(err, name, step);
    ui.ppBusy = { ...(ui.ppBusy || {}) }; delete ui.ppBusy[id];
    ui.ppErr = { ...(ui.ppErr || {}), [id]: msg };
    ctx.commit(PP.noteFail(state, id, step, (err && err.code) || 'error'));
    logAI('insta-' + step, performance.now(), false, [(err && err.code) || 'error']);
  };
  ui.ppConfirm = null; ui.ppErr = { ...(ui.ppErr || {}) }; delete ui.ppErr[id];
  // 1) 사진
  busy('사진 맞추는 중…');
  let data;
  try { data = await cropForInsta(await photos.get(id)); } catch { return fail('crop', { code: 'no_photo' }, '사진'); }
  if (ui.web) {
    const handle = (ui.insta && ui.insta.username) || state.settings.insta;
    busy(`@${handle}에 올리는 중…`);
    let mediaId = '';
    try { mediaId = await instaPost(ui.web.shopId, data, cap); } catch (err) {
      if (err.code === 'not-linked' || err.code === 'token-expired') ui.insta = { ...ui.insta, linked: false };
      return fail('post', { code: 'web_msg', message: INSTA_ERR[err.code] || '인스타에 올리지 못했어요. 잠시 뒤 다시 해 주세요.' }, '인스타');
    }
    ui.ppBusy = { ...(ui.ppBusy || {}) }; delete ui.ppBusy[id];
    const w = who();
    commitUndoable(withLog(PP.markPhotoPosted(state, id, { at: new Date().toISOString(), by: w.by, caption: cap, via: 'insta', mediaId }), `인스타 게시 @${handle}: ${(p0.note || p0.subject || '사진').slice(0, 30)}`, w), `@${handle}에 올렸어요! 인스타 앱에서 확인해 보세요.`);
    logAI('insta-post', performance.now(), true, []);
    return;
  }
  // 2) 인스타 계정
  busy('인스타 계정 확인 중…');
  let account;
  try {
    const r = await mcp.callTool(PP.INSTA.server, 'get_connectors', { include_actions: false, include_options: false });
    const pl = asObj(r.payload);
    const list = Array.isArray(pl) ? pl : (pl.connectors || dig(pl, (k, v) => Array.isArray(v) && v.some((c) => c && c.id === 'instagram')) || []);
    account = PP.pickInstaAccount(list, state.settings.insta);
  } catch (err) { return fail('account', err, 'Windsor'); }
  if (!account) return fail('account', { code: 'tool_error', message: `Windsor에 @${state.settings.insta} 계정이 없어요. Windsor에서 이 계정을 연결했는지, 마케팅 칸의 계정 이름이 맞는지 확인해 주세요.` }, 'Windsor');
  // 3) 몇 초짜리 공개 주소
  busy('사진을 잠깐 공개 주소에 올리는 중…');
  let relay;
  try {
    const r = await mcp.callTool(PP.INSTA.relay, 'upload-asset', { resource_type: 'image', upload_request: { file: data, folder: 'gage-posts', tags: ['gage'] } });
    const pl = asObj(r.payload);
    relay = { url: dig(pl, (k, v) => k === 'secure_url' && typeof v === 'string' && v.startsWith('https://')), assetId: dig(pl, (k, v) => k === 'asset_id' && typeof v === 'string') };
  } catch (err) { return fail('relay', err, 'Cloudinary'); }
  if (!relay.url) return fail('relay', { code: 'tool_error', message: '공개 주소를 받지 못했어요.' }, 'Cloudinary');
  // 4) 게시 (한 번만. 애매한 실패는 다시 보내지 않는다)
  busy(`@${state.settings.insta}에 올리는 중…`);
  let mediaId = '';
  try {
    const r = await mcp.callTool(PP.INSTA.server, 'execute_action', { connector: 'instagram', action: 'create_image_post', account: String(account.id), params: { image_url: relay.url, caption: cap } });
    const pl = asObj(r.payload);
    mediaId = String(dig(pl, (k, v) => /^(media_id|id)$/.test(k) && (typeof v === 'string' || typeof v === 'number')) || '');
  } catch (err) {
    if (relay.assetId) mcp.callTool(PP.INSTA.relay, 'delete-asset', { request: { asset_id: relay.assetId, invalidate: true } }).catch(() => {});
    return fail('post', err, 'Windsor');
  }
  // 5) 정리: 공개 주소 지우기
  if (relay.assetId) mcp.callTool(PP.INSTA.relay, 'delete-asset', { request: { asset_id: relay.assetId, invalidate: true } }).catch(() => { ctx.commit(PP.noteFail(state, id, 'cleanup', 'delete')); });
  ui.ppBusy = { ...(ui.ppBusy || {}) }; delete ui.ppBusy[id];
  const w = who();
  commitUndoable(withLog(PP.markPhotoPosted(state, id, { at: new Date().toISOString(), by: w.by, caption: cap, via: 'insta', mediaId }), `인스타 게시 @${state.settings.insta}: ${(p0.note || p0.subject || '사진').slice(0, 30)}`, w), `@${state.settings.insta}에 올렸어요! 인스타 앱에서 확인해 보세요.`);
  logAI('insta-post', performance.now(), true, []);
}

// 지난 사진 원본 지우기 (사장 화면, 저장소를 다 받은 뒤에만)
let photoSweep = '';
function sweepPhotos() {
  if (ui.demo || !ui.ready || !(dbh || ui.web) || photoSweep === ctx.today || activeMember(state).role !== 'owner') return;
  photoSweep = ctx.today;
  const old = PP.expiredPhotos(state, ctx.today);
  if (!old.length) return;
  Promise.allSettled(old.map((p) => photos.del(p.id))).then((rs) => {
    const done = old.filter((_, i) => rs[i].status === 'fulfilled').map((p) => p.id);
    if (done.length) ctx.commit(PP.dropPhotos(state, done));
  });
}

function runAgents() {
  sweepPhotos();
  // 저장소에서 진짜 기록을 다 받아온 뒤에만 돈다 (2026-12-07 사고: 빈 상태가 기록을 덮어씀)
  if (ui.demo || !ui.ready || ui.inStart || agentBusy || !state || !state.profile || route() === 'start' || !hasContent(state)) return;
  if (activeMember(state).role !== 'owner') return;
  const due = dueAgents(state, ctx.today, shopHour());
  if (!due.length) return;
  agentBusy = true;
  setTimeout(() => {
    agentBusy = false;
    const at = new Date().toISOString();
    const t0 = performance.now();
    const fresh = dueAgents(state, ctx.today, shopHour()).map((r) => ({ ...r, meta: { ...(r.meta || {}), ms: Math.round(performance.now() - t0) } }));
    if (!fresh.length) return;
    ctx.commit(applyAgentRuns(state, fresh, at));
  }, 0);
}

// 관청 목록: 분기마다 예약 작업이 쓴 authorities/<placeKey> 를 읽기만 한다
async function loadAuthorities(db) {
  try {
    const key = placeKey(state.profile);
    if (!key) return;
    const snap = await db.doc(`authorities/${key}`).get();
    const raw = snap && typeof snap.data === 'function' ? snap.data() : snap;
    if (!raw || typeof raw !== 'object' || !raw.offices) return;
    ui.authDir = cleanAuthorities(raw);
    render();
  } catch { /* 없으면 시작 값 */ }
}

// 법·행정 분기 점검: 예약 작업이 쓴 rules/updates 를 읽기만 한다 (출처 없는 항목은 버림)
async function loadRuleUpdates(db) {
  try {
    const snap = await db.doc('rules/updates').get();
    const raw = snap && typeof snap.data === 'function' ? snap.data() : snap;
    const clean = cleanRuleUpdates(raw);
    if (!clean || !clean.items.length) return;
    ui.ruleUpdates = clean;
    render();
  } catch { /* 없으면 코드에 든 규칙만 */ }
}

// 가게 신문: 예약 작업이 쓴 trends/ 문서를 읽기만 한다
async function loadTrends(db) {
  try {
    const get = async (p) => { const snap = await db.doc(p).get(); return snap && typeof snap.data === 'function' ? snap.data() : snap; };
    const idx = await get('trends/index');
    const month = idx && typeof idx.latest === 'string' && /^\d{4}-\d{2}$/.test(idx.latest) ? idx.latest : '';
    if (!month) { ui.trends = { month: '', common: null, cats: {} }; return render(); }
    const keys = Object.keys(CATS);
    const docs = await Promise.all(['common', ...keys].map((k) => get(`trends/${month}-${k}`).catch(() => null)));
    const cats = {};
    keys.forEach((k, i) => { const c = cleanIssue(docs[i + 1]); if (c) cats[k] = c; });
    ui.trends = { month, common: cleanIssue(docs[0]), cats };
    render();
  } catch { /* 신문이 없어도 앱은 그대로 */ }
}
boot();
