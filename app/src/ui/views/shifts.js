import { canHere } from '../../core/plan.js';
// 근무표 화면: 사장은 짜고 승인, 직원은 내 근무 · 바꾸기 · 받기.
import { holidaysFor } from '../../rules/holidays.js';
import { esc, hhmm, localDay } from '../dom.js';
import { icon } from '../icons.js';
import { activeMember, whoChips } from './inbox.js';
import { T } from '../i18n.js';
import { coverOwnerHtml, laborSettingsHtml } from './cover.js';
import {
  teamOf, DEFAULT_TPL, KIND, STATUS, REASON, orphanSlots, DOW_KO, weekDays, slotsOf, checkSlot, candidates, weekHours, slotHours,
  openSwap, incomingFor, pendingApprovals, memberName, dow,
  staffing, tplOf, needFor, actualFor, gapOf, leaveOn, leaveSlots, pendingLeaves, leaveDays, LEAVE_STATUS, leaveUsed, laborRules,
} from '../../shifts/plan.js';

const SH_NAME = (s, id) => memberName(s, id);
// 직원 화면은 독일어로도 (사장 화면은 한국어 그대로)
const DOW_DE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const dowName = (i) => T(DOW_KO[i], DOW_DE[i]);
const KIND_T = (k) => T(KIND[k], { swap: 'Tausch', give: 'Abgabe', sick: 'Ausfall' }[k]);
const STATUS_T = (k) => T(STATUS[k], { asked: 'angefragt', accepted: 'übernommen · wartet auf Freigabe', approved: 'freigegeben', rejected: 'abgelehnt', cancelled: 'storniert' }[k]);
const REASON_T = (k) => T(REASON[k], { sick: 'krank', personal: 'persönlich' }[k]);
const LEAVE_T = (k) => T(LEAVE_STATUS[k], { asked: 'wartet auf Freigabe', approved: 'genehmigt', rejected: 'abgelehnt', cancelled: 'storniert' }[k]);
const dlabel = (d) => T(`${Number(d.slice(5, 7))}/${Number(d.slice(8))} ${DOW_KO[dow(d)]}`, `${DOW_DE[dow(d)]} ${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`);
// 근무 이름: 기본 이름(오픈·마감)만 독일어로, 사장이 지은 이름은 그대로
const SLOT_DE = { 오픈: 'Früh', 마감: 'Spät' };
const slotName = (l) => T(l, SLOT_DE[l] || l);
const h1 = (x) => T(`${Math.round(x * 10) / 10}시간`, `${String(Math.round(x * 10) / 10).replace('.', ',')} Std.`);
const warnHtml = (ws) => ws.map((w) => `<span class="stag st-soon">! ${esc(w.text)}</span>`).join(' ');

function swapLine(state, w, owner = false) {
  const s = state.shiftPlan.slots.find((x) => x.id === w.slotId);
  if (!s) return '';
  const who = memberName(state, w.from);
  const to = w.taker !== null ? memberName(state, w.taker) : w.to !== null ? memberName(state, w.to) : T('누구든', 'jemand');
  // 결근: 동료에게는 '자리 비었음'만, 사장에게만 사유
  if (w.kind === 'sick') return `${esc(dlabel(s.day))} ${esc(s.start)}–${esc(s.end)} · ${T('자리 비었음', 'Schicht frei')}${owner ? ` (${esc(who)} · ${esc(REASON[w.reason] || '사유 없음')})` : ''} → ${esc(to)}`;
  return `${esc(dlabel(s.day))} ${esc(s.start)}–${esc(s.end)} · ${esc(KIND_T(w.kind))}: ${esc(who)} → ${esc(to)}`;
}

export function approvalsHtml(ctx) {
  const s = ctx.state;
  const list = pendingApprovals(s);
  const lvs = pendingLeaves(s);
  if (!list.length && !lvs.length) return '';
  const lvHtml = lvs.map((l) => {
    const n = leaveSlots(s, l).length;
    return `<div class="sh-card"><p><b>휴가: ${esc(memberName(s, l.memberId))} · ${esc(dlabel(l.from))}${l.to !== l.from ? ` – ${esc(dlabel(l.to))}` : ''}</b> <span class="muted small">${leaveDays(l)} ${T('일', 'Tag(e)')}</span></p>
      <p class="small">${n ? `<span class="stag st-soon">그 기간 근무 ${n}개 → 승인하면 빈 근무로 바뀌어요</span>` : '<span class="stag st-done">✓ 그 기간 근무 없음</span>'}${l.note ? ` · ${esc(l.note)}` : ''} · <span class="muted">올해 승인 ${leaveUsed(s, l.memberId, l.from.slice(0, 4))}일</span></p>
      <div class="row-actions"><button class="btn small primary" data-act="lv-approve" data-id="${l.id}">승인</button><button class="btn small ghost" data-act="lv-reject" data-id="${l.id}">거절</button></div></div>`;
  }).join('');
  return `<section class="band sh-appr"><h2 class="tb-h">승인할 것 ${list.length + lvs.length}건</h2>${lvHtml}${list.map((w) => {
    const slot = s.shiftPlan.slots.find((x) => x.id === w.slotId);
    const ws = slot ? checkSlot(s, { ...slot, open: false }, w.taker) : [];
    return `<div class="sh-card"><p><b>${swapLine(s, w, true)}</b></p>
      <p class="small">${ws.length ? warnHtml(ws) : '<span class="stag st-done">✓ 규칙 확인</span>'}${w.note ? ` · ${esc(w.note)}` : ''}</p>
      <div class="row-actions"><button class="btn small primary" data-act="sw-approve" data-id="${w.id}">승인</button><button class="btn small ghost" data-act="sw-reject" data-id="${w.id}">거절</button></div></div>`;
  }).join('')}</section>`;
}

// 사장: 사람×요일 표. 칸 = 그 사람 그날 근무. 색은 상태에만(빨강 빈 근무 · 파랑 요청 중 · 앰버 규칙 경고).
const short = (x) => (x.label ? x.label : `${x.start.slice(0, 2)}시`);
function cellHtml(s, slots, memberId, day, today, selected) {
  const cls = ['sh-c'];
  if (day === today) cls.push('today');
  if (selected) cls.push('sel');
  const inner = slots.map((x) => {
    const ws = x.open ? [] : checkSlot(s, x).filter((w) => w.rule !== 'minijob'); // 미니잡 한도는 달 단위 → 시간 칸에 한 번만
    const sw = openSwap(s, x.id);
    const st = x.open ? 'open' : sw ? 'req' : ws.length ? 'warn' : '';
    const act = !x.open && day <= today ? actualFor(s, x) : null;
    const mark = act ? `<em class="sh-a${gapOf(act) ? ' d' : ''}" aria-label="${gapOf(act) ? '계획과 기록 차이 있음' : '기록 있음'}">${gapOf(act) ? '≠' : '✓'}</em>` : '';
    return `<span class="sh-pill ${st}">${st === 'warn' ? '<i aria-label="규칙 경고">!</i>' : ''}${esc(short(x))}${mark}<small>${esc(x.start.replace(/:00$/, ''))}–${esc(x.end.replace(/:00$/, ''))}</small></span>`;
  }).join('');
  const lv = !inner && memberId !== '__open' ? leaveOn(s, memberId, day) : null;
  if (lv) return `<button type="button" class="${cls.join(' ')}" data-act="sh-cell" data-m="${esc(memberId)}" data-day="${day}" aria-label="${esc(dlabel(day))} 휴가"><span class="sh-pill lv">휴가</span></button>`;
  return `<button type="button" class="${cls.join(' ')}" data-act="sh-cell" data-m="${esc(memberId)}" data-day="${day}" aria-label="${esc(dlabel(day))}">${inner || '<span class="sh-empty">·</span>'}</button>`;
}

function hrCell(s, m, h, days) {
  if (!m.minijob) return `<div class="sh-hr">${Math.round(h * 10) / 10}</div>`;
  const month = days[3].slice(0, 7);
  const mh = (s.shiftPlan.slots || []).filter((x) => !x.open && x.memberId === m.id && x.day.slice(0, 7) === month).reduce((a, x) => a + slotHours(x), 0);
  const cap = 633 / 14.6;
  return `<div class="sh-hr${mh > cap ? ' over' : ''}" title="이달 ${Math.round(mh)}시간 · 미니잡 한도 약 ${Math.floor(cap)}시간">${Math.round(h * 10) / 10}${mh > cap ? `<small>! 이달 ${Math.round(mh)}h</small>` : ''}</div>`;
}

function ownerWeek(ctx, days) {
  const s = ctx.state;
  const team = teamOf(s);
  const tpl = s.shiftPlan.tpl.length ? s.shiftPlan.tpl : DEFAULT_TPL;
  const hours = weekHours(s, days);
  const all = slotsOf(s, days);
  const sel = ctx.ui.shCell;
  const sf = Object.fromEntries(days.map((d) => [d, staffing(s, d)]));
  const pf = ctx.state.profile;
  const hols = pf.state ? Object.fromEntries([...new Set(days.map((d) => d.slice(0, 4)))].flatMap((y) => holidaysFor(Number(y), pf.state, pf.city)).map((h) => [h.date, h.name])) : {};
  const head = `<div class="sh-h sh-nm"></div>${days.map((d) => { const f = sf[d]; const past = d < ctx.today; const hol = hols[d]; const badge = hol && !past && f.st !== 'short' ? '공휴일' : f.closed ? '휴무' : f.st === 'ok' ? '✓' : f.st === 'wait' ? '승인' : `−${f.short}`; return `<button type="button" class="sh-h sh-dh ${past ? 'past' : `d-${f.st}`}${d === ctx.today ? ' today' : ''}${ctx.ui.shDay === d ? ' sel' : ''}${hol ? ' hol' : ''}" data-act="sh-day" data-day="${d}" ${hol ? `title="${esc(hol)}"` : ''} aria-label="${esc(dlabel(d))}${hol ? ` ${esc(hol)}(공휴일)` : ''} 인원 ${f.st === 'ok' ? '다 참' : f.st === 'wait' ? '승인만 남음' : `${f.short}명 부족`}"><b>${DOW_KO[dow(d)]}</b><small>${Number(d.slice(8))}</small><span class="sh-badge">${past ? '' : badge}</span></button>`; }).join('')}<div class="sh-h sh-hr">시간</div>`;
  const rows = team.map((m) => `<div class="sh-nm" title="${esc(m.name)}">${esc(m.name)}${m.minijob ? '<small>미니잡</small>' : ''}</div>${days.map((d) => cellHtml(s, all.filter((x) => !x.open && x.memberId === m.id && x.day === d), m.id, d, ctx.today, sel && sel.m === m.id && sel.day === d)).join('')}${hrCell(s, m, hours[m.id] || 0, days)}`).join('');
  const openRow = `<div class="sh-nm open">빈 근무</div>${days.map((d) => cellHtml(s, all.filter((x) => x.open && x.day === d), '__open', d, ctx.today, sel && sel.m === '__open' && sel.day === d)).join('')}<div class="sh-hr"></div>`;
  const orphans = orphanSlots(s, ctx.today);
  const ahead = days.filter((d) => d >= ctx.today && !sf[d].closed);
  const bad = ahead.filter((d) => sf[d].st !== 'ok');
  const sum = ahead.length ? `<div class="sh-sum ${bad.some((d) => sf[d].st === 'short') ? 'short' : bad.length ? 'wait' : 'ok'}">${bad.length
    ? `<b>${bad.some((d) => sf[d].st === 'short') ? '인원 모자란 날' : '승인만 하면 다 차요'} ${bad.length}일</b><span>${bad.map((d) => `${DOW_KO[dow(d)]} ${sf[d].rows.filter((r) => r.st !== 'ok').map((r) => `${esc(r.tpl.label)} ${r.filled}/${r.need}`).join('·')}`).join(' · ')}</span>`
    : `<b>✓ ${ahead.length === 7 ? '이번 주' : '남은 날'} 인원 다 찼어요</b>`}<span class="small">요일 칸을 누르면 필요 인원을 바꿀 수 있어요</span></div>` : '';
  return `${sum}${orphans.length ? `<p class="note"><span class="stag st-late">! 팀에 없는 사람 근무 ${orphans.length}개</span> <button class="btn small" data-act="sh-orphan">빈 근무로 바꾸기</button></p>` : ''}
    <div class="sh-grid" role="grid" aria-label="사람별 주간 근무">${head}${rows}${openRow}</div>
    <div class="row-actions"><button class="btn small" data-act="sh-copy">${icon('ai')} 지난주 그대로</button>
      <span class="small muted sh-legend"><span class="sh-pill open">빈</span> 빈 근무 <span class="sh-pill req">요청</span> 바꾸기 중 <span class="sh-pill warn"><i>!</i>규칙</span> 확인</span></div>
    ${ctx.ui.shDay && days.includes(ctx.ui.shDay) ? daySheet(ctx, ctx.ui.shDay) : sel ? cellSheet(ctx, sel, tpl) : '<p class="muted small">칸을 누르면 근무를 넣거나 바꿀 수 있어요. 이름을 길게 보려면 화면을 옆으로 돌려 보세요.</p>'}
    <p class="muted small">규칙 경고는 확인용이에요(근로시간법 §3·§5, 미니잡 €633 ÷ €14.60, 2027년 값 — 재확인). 막지는 않습니다.</p>`;
}

// 요일 칸을 누르면: 그날 근무 틀별 필요 인원 · 채운 사람
function daySheet(ctx, day) {
  const s = ctx.state;
  const f = staffing(s, day);
  const rows = tplOf(s).map((t) => {
    const r = f.rows.find((x) => x.tpl.id === t.id) || { need: needFor(s, t.id, day), filled: 0, who: [], open: 0, waiting: 0, st: 'ok', extra: 0 };
    return `<div class="sh-need ${r.st}"><div><b>${esc(t.label)}</b> <span class="muted small">${esc(t.start)}–${esc(t.end)}</span>
        <p class="small">${r.who.length ? r.who.map((id) => esc(memberName(s, id))).join(', ') : '<span class="muted">아무도 없음</span>'}${r.open ? ` · <b>빈 근무 ${r.open}</b>${r.waiting ? ` (받은 사람 있음 ${r.waiting})` : ''}` : ''}${r.extra ? ` · <span class="muted">+${r.extra}명 더</span>` : ''}</p></div>
      <div class="sh-step"><span class="sh-cnt">채움 ${r.filled} · 필요</span><button type="button" class="icon-btn" data-act="sh-need" data-t="${t.id}" data-day="${day}" data-v="${r.need - 1}" aria-label="${esc(t.label)} 필요 인원 줄이기">−</button><b aria-live="polite">${r.need}</b><button type="button" class="icon-btn" data-act="sh-need" data-t="${t.id}" data-day="${day}" data-v="${r.need + 1}" aria-label="${esc(t.label)} 필요 인원 늘리기">+</button>
        <button type="button" class="btn small ghost" data-act="sh-need" data-t="${t.id}" data-day="${day}" data-v="${r.need}" data-all="1">모든 요일 같게</button></div></div>`;
  }).join('');
  return `<div class="sh-sheet" role="dialog" aria-label="${esc(dlabel(day))} 필요 인원">
    <div class="sec-head"><p class="sh-st"><b>${esc(dlabel(day))}</b> · 채움/필요</p><button class="btn small ghost" data-act="sh-day-close">닫기</button></div>
    ${rows}<p class="small muted">필요 인원은 요일마다 저장돼요(이 날만이 아니라 매주 ${DOW_KO[dow(day)]}요일). 사람을 넣으려면 아래 표의 칸을 누르세요.</p></div>`;
}

// 계획 vs 기록: 사장만 본다. 판정하는 말 없이 두 시각만.
function actLine(s, x, today) {
  if (x.open || x.day > today) return '';
  const a = actualFor(s, x);
  if (!a) return x.day < today ? '<p class="sh-act muted small">기록 없음</p>' : '';
  return `<p class="sh-act small${gapOf(a) ? ' d' : ''}">계획 ${esc(x.start)}–${esc(x.end)} · 기록 ${esc(a.in)}–${esc(a.out || '근무 중')}</p>`;
}

// 칸을 누르면 아래에서 올라오는 선택지
function cellSheet(ctx, sel, tpl) {
  const s = ctx.state;
  const isOpen = sel.m === '__open';
  const name = isOpen ? '빈 근무' : memberName(s, sel.m);
  const mine = slotsOf(s, [sel.day]).filter((x) => (isOpen ? x.open : !x.open && x.memberId === sel.m));
  const team = teamOf(s);
  const rows = mine.map((x) => {
    const ws = x.open ? [] : checkSlot(s, x);
    return `<div class="sh-row"><input class="in sh-t" type="text" inputmode="numeric" maxlength="5" value="${esc(x.start)}" data-sl="start" data-id="${x.id}" aria-label="시작">–<input class="in sh-t" type="text" inputmode="numeric" maxlength="5" value="${esc(x.end)}" data-sl="end" data-id="${x.id}" aria-label="끝">
      ${isOpen ? `<select class="in sh-m" data-sl="member" data-id="${x.id}" aria-label="누가"><option value="__open" selected>누가 할까요?</option>${team.map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>` : `<span class="small muted">${esc(x.label || '')}</span>`}
      <button type="button" class="icon-btn" data-act="sh-del" data-id="${x.id}" aria-label="근무 지우기">×</button>
      ${ws.length ? `<p class="sh-w">${warnHtml(ws)}</p>` : ''}${actLine(s, x, ctx.today)}</div>`;
  }).join('');
  const lv = !isOpen ? leaveOn(s, sel.m, sel.day) : null;
  return `<div class="sh-sheet" role="dialog" aria-label="${esc(name)} ${esc(dlabel(sel.day))}">
    <div class="sec-head"><p class="sh-st"><b>${esc(name)}</b> · ${esc(dlabel(sel.day))}</p><button class="btn small ghost" data-act="sh-cell-close">닫기</button></div>
    ${lv ? `<p class="small"><span class="sh-pill lv">휴가</span> ${esc(dlabel(lv.from))}${lv.to !== lv.from ? ` – ${esc(dlabel(lv.to))}` : ''} 승인됨</p>` : ''}
    ${rows}
    <div class="ex">${tpl.map((t) => `<button type="button" class="chip" data-act="sh-add-for" data-m="${esc(sel.m)}" data-day="${sel.day}" data-s="${t.start}" data-e="${t.end}" data-l="${esc(t.label)}">+ ${esc(t.label)} ${t.start}–${t.end}</button>`).join('')}
      ${!isOpen && mine.length ? `<button type="button" class="chip" data-act="sh-off" data-m="${esc(sel.m)}" data-day="${sel.day}">쉬는 날로</button>` : ''}</div>
    ${!mine.length ? `<p class="small muted">${isOpen ? '빈 근무를 만들어 두면 직원들이 받을 수 있어요.' : '근무 틀을 누르면 바로 들어가요. 시간은 넣은 뒤 고칠 수 있어요.'}</p>` : ''}
  </div>`;
}

function leaveSection(ctx, me) {
  const s = ctx.state;
  const mine = (s.leaves || []).filter((l) => l.memberId === me.id && l.status !== 'cancelled' && l.to >= ctx.today).sort((a, b) => a.from.localeCompare(b.from));
  const used = leaveUsed(s, me.id, ctx.today.slice(0, 4));
  return `<section class="band sh-lv"><h2 class="tb-h">${T('휴가 신청', 'Urlaub beantragen')}</h2>
    ${mine.map((l) => `<div class="sh-card"><p><b>${esc(dlabel(l.from))}${l.to !== l.from ? ` – ${esc(dlabel(l.to))}` : ''}</b> <span class="muted small">${leaveDays(l)}일</span> <span class="stag ${l.status === 'approved' ? 'st-done' : l.status === 'rejected' ? 'st-late' : 'st-doing'}">${esc(LEAVE_T(l.status))}</span>
      ${l.status === 'asked' ? `<button class="btn small ghost" data-act="lv-cancel" data-id="${l.id}">${T('취소', 'Zurückziehen')}</button>` : ''}</p></div>`).join('')}
    <div class="sh-lvf"><label class="small">${T('부터', 'von')} <input class="in" type="date" id="lv-from" min="${ctx.today}"></label><label class="small">${T('까지', 'bis')} <input class="in" type="date" id="lv-to" min="${ctx.today}"></label></div>
    <input class="in" id="lv-note" maxlength="120" placeholder="${T('메모 (선택 · 사장님만 봐요)', 'Notiz (optional · sieht nur die Leitung)')}">
    <div class="row-actions"><button class="btn small primary" data-act="lv-ask">${T('휴가 신청', 'Urlaub beantragen')}</button></div>
    <p class="muted small">${T(`올해 승인된 휴가 ${used}일. 법정 최소 휴가는 주 근무일에 따라 달라요(주 5일이면 20일 · BUrlG §3). 승인되면 그 기간 근무는 빈 근무로 바뀌어 동료가 받을 수 있어요.`, `Dieses Jahr genehmigt: ${used} Tag(e). Der gesetzliche Mindesturlaub hängt von deinen Arbeitstagen ab (bei 5 Tagen/Woche 20 Tage · BUrlG §3). Nach der Freigabe werden deine Schichten frei und Kolleg:innen können sie übernehmen.`)}</p></section>`;
}

function staffView(ctx) {
  const s = ctx.state;
  const me = activeMember(s);
  const days = [...weekDays(ctx.today), ...weekDays(ctx.today, 1)].filter((d) => d >= ctx.today);
  const mySick = new Map((s.swaps || []).filter((w) => w.kind === 'sick' && w.from === me.id && ['asked', 'accepted'].includes(w.status)).map((w) => [w.slotId, w]));
  const mine = slotsOf(s, days).filter((x) => (!x.open && x.memberId === me.id) || mySick.has(x.id));
  const inc = incomingFor(s, me.id);
  const others = teamOf(s).filter((m) => m.id !== me.id);
  const no = ((s.availability || {})[me.id] || {}).no || [];
  const incHtml = inc.length ? `<section class="band sh-inc"><h2 class="tb-h">${T(`자리 비었어요 · 받은 요청 ${inc.length}`, `Freie Schichten · Anfragen an dich: ${inc.length}`)}</h2>${inc.map((w) => `<div class="sh-card"><p><b>${swapLine(s, w)}</b></p>
      <div class="row-actions"><button class="btn small primary" data-act="sw-accept" data-id="${w.id}">${T('받을게요', 'Übernehme ich')}</button>${w.to !== null ? `<button class="btn small ghost" data-act="sw-decline" data-id="${w.id}">${T('어려워요', 'Geht leider nicht')}</button>` : ''}</div></div>`).join('')}</section>` : '';
  const row = (x) => {
    const sw = openSwap(s, x.id);
    return `<div class="sh-card"><p><b>${esc(dlabel(x.day))}</b> ${esc(x.start)}–${esc(x.end)} ${x.label ? `<span class="muted">${esc(slotName(x.label))}</span>` : ''} <span class="muted small">${h1(slotHours(x))}</span></p>
      ${sw ? `<p class="small"><span class="stag st-doing">● ${sw.kind === 'sick' ? T(`못 나옴 (${esc(REASON[sw.reason] || '')}) · 사유는 사장님만 봐요`, `Ausfall (${esc(REASON_T(sw.reason) || '')}) · den Grund sieht nur die Leitung`) : esc(KIND_T(sw.kind))} · ${esc(STATUS_T(sw.status))}</span></p>
        <div class="row-actions"><button class="btn small" data-act="sw-copy" data-id="${sw.id}">${T('WhatsApp 문구 복사', 'WhatsApp-Text kopieren')}</button><button class="btn small ghost" data-act="sw-cancel" data-id="${sw.id}">${T('요청 취소', 'Anfrage zurückziehen')}</button></div>`
      : `<div class="row-actions">
          <button class="btn small" data-act="sw-give" data-slot="${x.id}">${T('넘기기 (누구든)', 'Abgeben (an alle)')}</button>
          <button class="btn small ghost" data-act="sw-why" data-slot="${x.id}">${T('못 나와요', 'Kann nicht kommen')}</button>
        </div>
        ${ctx.ui.sickFor === x.id ? `<div class="sh-why"><p class="small">${T("이유를 골라 주세요. <b>사장님만</b> 봅니다. 동료에게는 '자리 비었음'만 보여요.", 'Wähle einen Grund. Den sieht <b>nur die Leitung</b> – im Team steht nur „Schicht frei“.')}</p><div class="row-actions"><button class="btn small primary" data-act="sw-sick" data-slot="${x.id}" data-reason="sick">${T('병가', 'Krank')}</button><button class="btn small primary" data-act="sw-sick" data-slot="${x.id}" data-reason="personal">${T('개인 사정', 'Persönlich')}</button><button class="btn small ghost" data-act="sw-why" data-slot="">${T('닫기', 'Schließen')}</button></div></div>` : ''}
        <div class="sh-ask"><select class="in sh-m" id="swto-${x.id}" aria-label="${T('부탁할 사람', 'Wen fragen?')}"><option value="">${T('동료 고르기', 'Kolleg:in wählen')}</option>${others.filter((m) => m.role !== 'owner').map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select>
          <button class="btn small ghost" data-act="sw-swap" data-slot="${x.id}">${T('에게 부탁', 'fragen')}</button></div>`}
    </div>`;
  };
  // 결근으로 비어 있고 내가 들어갈 수 있는 근무 (요청 목록에 이미 있으면 거기서 받는다)
  return `${incHtml}
    <section class="band"><h2 class="tb-h">${T('이번 주·다음 주 내 근무', 'Meine Schichten · diese & nächste Woche')} ${mine.length ? `<span class="muted small">${mine.length}× · ${h1(mine.reduce((a, x) => a + slotHours(x), 0))}</span>` : ''}</h2>
      ${mine.length ? mine.map(row).join('') : `<p class="muted small">${T('이번 주·다음 주에 잡힌 근무가 없어요.', 'Diese und nächste Woche hast du keine Schichten.')}</p>`}</section>
    ${leaveSection(ctx, me)}
    <section class="band"><h2 class="tb-h">${T('안 되는 요일', 'Tage, an denen ich nicht kann')}</h2><div class="ex">${DOW_KO.map((d, i) => `<button type="button" class="chip" data-act="av-toggle" data-d="${i}" aria-pressed="${no.includes(i)}">${dowName(i)}</button>`).join('')}</div>
      <p class="muted small">${T('사장님이 근무표를 짤 때 경고로 보입니다.', 'Die Leitung sieht das beim Planen als Hinweis.')}</p></section>`;
}

export function shiftsView(ctx) {
  const s = ctx.state;
  const me = activeMember(s);
  const off = ctx.ui.shWeek || 0;
  const days = weekDays(ctx.today, off);
  const head = `<header class="page-h"><h1>${icon('labor')} ${T('근무표', 'Schichtplan')}</h1></header>${(s.team || []).length ? `<div class="sh-who">${whoChips(ctx)}</div>` : ''}`;
  if (me.role !== 'owner') return `${head}${staffView(ctx)}`;
  const inc = incomingFor(s, me.id);
  return `${head}
    ${canHere(ctx, 'cover') ? coverOwnerHtml(ctx) : ''}
    ${approvalsHtml(ctx)}
    ${inc.length ? `<section class="band sh-inc"><h2 class="tb-h">사장님께 온 요청 ${inc.length}</h2>${inc.map((w) => `<div class="sh-card"><p><b>${swapLine(s, w)}</b></p><div class="row-actions"><button class="btn small primary" data-act="sw-accept" data-id="${w.id}">제가 할게요</button></div></div>`).join('')}</section>` : ''}
    <section class="band">
      <div class="sec-head"><h2>${off === 0 ? '이번 주' : off === 1 ? '다음 주' : '지난주'} <span class="muted small">${esc(dlabel(days[0]))} – ${esc(dlabel(days[6]))}</span></h2>
      <div class="seg mini" role="group" aria-label="주"><button type="button" data-act="sh-week" data-v="-1" aria-pressed="${off === -1}">지난주</button><button type="button" data-act="sh-week" data-v="0" aria-pressed="${off === 0}">이번 주</button><button type="button" data-act="sh-week" data-v="1" aria-pressed="${off === 1}">다음 주</button></div></div>
      ${ownerWeek(ctx, days)}
    </section>
    ${laborSettingsHtml(ctx)}`;
}

// 홈 타일
export function shiftsTile(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return null;
  const me = activeMember(s);
  const today = slotsOf(s, [ctx.today]);
  if (me.role === 'owner') {
    const appr = [...pendingApprovals(s), ...pendingLeaves(s)];
    const open = slotsOf(s, weekDays(ctx.today)).filter((x) => x.open && x.day >= ctx.today);
    if (!s.shiftPlan.slots.length) return { id: 'shifts', size: 'm', urgency: 30, html: `<a class="tile-link" href="#shifts"><h2 class="tb-h">근무표</h2><p class="muted small">이번 주 근무를 짜 보세요. 다음 주부터는 '지난주 그대로' 한 번이면 됩니다 ›</p></a>` };
    return { id: 'shifts', size: 'wide', urgency: staffing(s, ctx.today).st === 'short' ? 92 : appr.length ? 88 : open.length ? 80 : 35,
      html: `<a class="tile-link" href="#shifts"><h2 class="tb-h">근무표</h2>
        ${appr.length ? `<p><span class="stag st-soon">! 승인할 것 ${appr.length}건</span></p>` : ''}
        ${(() => { const f = staffing(s, ctx.today); const wk = weekDays(ctx.today); return `<p class="sh-tnow ${f.st}">${f.st === 'ok' ? '✓ 오늘 인원 다 찼어요' : f.st === 'wait' ? '오늘 인원: 승인만 하면 다 차요' : `! 오늘 ${f.short}명 모자라요`} <span class="small">${f.rows.map((r) => `${esc(r.tpl.label)} ${r.filled}/${r.need}`).join(' · ')}</span></p>
          <div class="sh-wdots" aria-label="이번 주 인원">${wk.map((d) => { const z = staffing(s, d); const g = d < ctx.today || z.closed ? 'past' : z.st; return `<span class="${g}${d === ctx.today ? ' today' : ''}"><b>${DOW_KO[dow(d)]}</b></span>`; }).join('')}</div>`; })()}
        ${open.length ? `<p><span class="stag st-late">! 빈 근무 ${open.length}개</span> <span class="small">${esc(dlabel(open[0].day))} ${esc(open[0].start)}–${esc(open[0].end)}${(() => { const w = (s.swaps || []).find((x) => x.slotId === open[0].id && x.kind === 'sick' && ['asked', 'accepted'].includes(x.status)); return w ? ` · ${esc(memberName(s, w.from))} ${esc(REASON[w.reason] || '')}` : ''; })()}</span> <b class="small">🚨 긴급 대타 찾기 ›</b></p>` : ''}
        <p class="small">오늘: ${today.length ? today.map((x) => `${x.open ? '<b>빈 근무</b>' : esc(memberName(s, x.memberId))} ${esc(x.start)}–${esc(x.end)}`).join(' · ') : '근무 없음'}</p>
        <p class="muted small">근무표 열기 ›</p></a>` };
  }
  // 직원: 오늘 근무 카드 + [출근하기] + 이번 주 7일 줄 + 시간 막대
  const inc = incomingFor(s, me.id);
  const days = weekDays(ctx.today);
  const mine = slotsOf(s, days).filter((x) => !x.open && x.memberId === me.id);
  const todayMine = mine.filter((x) => x.day === ctx.today);
  const onNow = (s.shifts || []).find((x) => x.memberId === me.id && !x.end && x.start && localDay(x.start) === ctx.today);
  const next = slotsOf(s, [...days, ...weekDays(ctx.today, 1)]).find((x) => !x.open && x.memberId === me.id && x.day > ctx.today);
  const h = mine.reduce((a, x) => a + slotHours(x), 0);
  const month = slotsOf(s, (s.shiftPlan.slots || []).map((x) => x.day).filter((d) => d.slice(0, 7) === ctx.today.slice(0, 7))).filter((x) => !x.open && x.memberId === me.id).reduce((a, x) => a + slotHours(x), 0);
  const LR = laborRules(s, ctx.today);
  const cap = me.minijob ? Math.floor(LR.minijobEur / LR.wageEur) : 48; // 직원 화면은 그해 최저임금 기준 (개인 시급은 사장만)
  const val = me.minijob ? month : h;
  const pct = Math.min(100, Math.round((val / cap) * 100));
  const strip = days.map((d) => { const x = mine.find((y) => y.day === d); return `<div class="sh-sd${d === ctx.today ? ' today' : ''}"><b>${d === ctx.today ? T('오늘', 'Heute') : dowName(dow(d))}</b><small>${x ? `${esc(x.start)}<br>${esc(x.end)}` : leaveOn(s, me.id, d) ? T('휴가', 'Urlaub') : T('쉼', 'frei')}</small></div>`; }).join('');
  const hero = todayMine.length
    ? `<p class="sh-tt">${T('오늘 근무', 'Heute im Dienst')}</p><p class="sh-tb">${todayMine.map((x) => `${esc(x.start)} – ${esc(x.end)}${x.label ? ` <span class="muted small">${esc(slotName(x.label))}</span>` : ''}`).join('<br>')}</p>
       ${onNow ? `<p class="small"><span class="stag st-doing">● ${T(`근무 중 · ${esc(hhmm(onNow.start))}부터`, `im Dienst seit ${esc(hhmm(onNow.start))}`)}</span></p><button class="btn block" data-act="sh-out">${T('퇴근하기', 'Feierabend')}</button>`
         : `<button class="btn primary block sh-in" data-act="sh-in">${T('출근하기', 'Dienst beginnen')}</button>`}`
    : leaveOn(s, me.id, ctx.today) ? `<p class="sh-tt">${T('오늘은 휴가', 'Heute hast du Urlaub')}</p><p class="small muted">${next ? `${T('다음 근무', 'Nächste Schicht')}: ${esc(dlabel(next.day))} ${esc(next.start)}–${esc(next.end)}` : T('푹 쉬세요', 'Erhol dich gut')}</p>`
    : `<p class="sh-tt">${T('오늘은 쉬는 날', 'Heute frei')}</p><p class="small muted">${next ? `${T('다음 근무', 'Nächste Schicht')}: ${esc(dlabel(next.day))} ${esc(next.start)}–${esc(next.end)}` : T('잡힌 근무가 없어요', 'Keine Schichten geplant')}</p>`;
  return { id: 'shifts', size: 'wide', urgency: todayMine.length && !onNow ? 100 : inc.length ? 90 : 60,
    html: `<div class="sh-today">${hero}
      ${inc.length ? `<a class="sh-inc-link" href="#shifts"><span class="stag st-soon">! ${T(`자리 비었어요 · 받을 수 있는 근무 ${inc.length}`, `Freie Schichten für dich: ${inc.length}`)}</span></a>` : ''}
      <div class="sh-strip">${strip}</div>
      <div class="sh-bar" role="img" aria-label="${me.minijob ? T('이달', 'Monat') : T('이번 주', 'Woche')} ${Math.round(val)} / ${cap} h"><span style="width:${pct}%" class="${pct >= 100 ? 'over' : pct >= 85 ? 'near' : ''}"></span></div>
      <p class="small muted">${me.minijob ? T('이달', 'Diesen Monat') : T('이번 주', 'Diese Woche')} ${h1(val)} · ${T('기준', 'Grenze')} ${h1(cap)} (${me.minijob ? T('미니잡 €633 ÷ €14.60', 'Minijob 633 € ÷ 14,60 €') : T('근로시간법 평균 기준', 'Durchschnitt nach ArbZG')}) · <a href="#shifts">${T('바꾸기·넘기기 ›', 'Tauschen · abgeben ›')}</a></p></div>` };
}
