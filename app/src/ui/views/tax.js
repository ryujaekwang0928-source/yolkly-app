// 세금 루프 화면 (v3.1): 사람의 오랜 습관 세 가지를 따른다.
// 1) 왼쪽→오른쪽 1~12월 달력(연간 타임라인 + 히트맵) 2) 장부에 줄 긋던 습관(세목마다 단계 체크) 3) '오늘' 기준 D-day 포커스(히어로)
import { esc, bang, acc, carousel, koDate, daysBetween, dday } from '../dom.js';
import { generateTaxLoop, nextEvents, upcomingEvents } from '../../tax/loop.js';
import { SOON_DAYS } from '../../advisor/basket.js';
import { FACTS, LEGAL_FORMS, CHECKED } from '../../tax/facts.js';
import { formatEuro, formatNum } from '../../core/money.js';

export const GROUP = {
  vat: { name: '부가세', color: 'var(--blue)' },
  income: { name: '소득·법인세 선납', color: 'var(--red)' },
  trade: { name: '영업세 선납', color: 'var(--amber)' },
  payroll: { name: '근로소득세', color: 'var(--green)' },
  social: { name: '사회보험료', color: 'var(--teal)' },
  annual: { name: '연간 신고', color: 'var(--ink)' },
};

export function whoText(ev) {
  if (ev.who === 'advisor') return '세무사가 신고';
  if (ev.who === 'both') return ev.kind === 'pay' ? '급여 담당이 계산 · 사장님 납부' : '세무사가 신고 · 사장님 계좌에서 납부';
  return ev.kind === 'pay' ? '사장님 납부' : '사장님이 직접';
}

function factHtml(ids, ev) {
  const uniq = [...new Set(ids)];
  return uniq
    .map((id) => {
      const f = FACTS[id];
      if (!f) return '';
      return `<p><b>${esc(f.title)}</b><br>${esc(f.text)}${f.caution ? `<br><em>${esc(f.caution)}</em>` : ''}${f.url ? `<br><a href="${esc(f.url)}" target="_blank" rel="noopener">출처: ${esc(f.source)}</a>` : ''}</p>`;
    })
    .join('') + (ev && ev.shifted ? '<p>원래 기한이 토·일요일이라 다음 평일로 미뤘습니다.</p>' : '') + `<p class="muted">출처 확인일: ${CHECKED}</p>`;
}

function certTag(c) {
  if (c === 'check') return '<span class="tag warn">확인 필요</span>';
  if (c === 'depends') return '<span class="tag">통지가 있을 때만</span>';
  return '';
}


// 세무 처리의 반복 순서. 누가 하느냐에 따라 사장님이 할 단계의 이름이 달라진다.
// 상태 5단계. 색은 상태에만 쓴다(세목은 줄 이름으로만 구분). 흐리게 하는 기준은 '시간'이 아니라 '끝남'.
export const STATUS = { done: '완료', doing: '진행 중', soon: '임박', late: '지남', idle: '미완료', pre: '쓰기 전' };
const RANK = { late: 5, soon: 4, doing: 3, idle: 2, done: 1, pre: 0 };
export function statusOf(state, ev, today) {
  const n = stepOf(state, ev);
  if (n >= stepsOf(ev).length) return 'done';
  const joined = state.profile && state.profile.joinedOn;
  if (joined && ev.date < joined) return 'pre'; // Yolkly를 쓰기 전 기한: 빨갛게 몰지 않는다
  if (ev.date < today) return 'late';
  if (daysBetween(today, ev.date) <= SOON_DAYS) return 'soon';
  if (n > 0) return 'doing';
  return 'idle';
}
export function worstStatus(state, evs, today) {
  let w = null;
  for (const e of evs) { const st = statusOf(state, e, today); if (!w || RANK[st] > RANK[w]) w = st; }
  return w;
}
const TL_SHORT = { vat: '부가세', income: '소득·법인세', trade: '영업세', payroll: '근로소득세', social: '사회보험', annual: '연간 신고' };
const MARK = { done: '✓', doing: '●', soon: '!', late: '!', idle: '', pre: '' };

export function stepsOf(ev) {
  if (ev.kind === 'pay' && ev.who !== 'both') return ['금액 확인 (통지서)', '계좌 잔액 확인', '납부'];
  if (ev.who === 'advisor' || ev.who === 'both') return ['자료 넘기기', '세무사 계산', '금액 확인', '납부 확인'];
  return ['자료 모으기', '세액 계산', '검토', '신고·납부'];
}
export function stepOf(state, ev) {
  if ((state.tasks || {})[`tax:${ev.id}`] === 'done') return stepsOf(ev).length;
  return Math.min(stepsOf(ev).length, ((state.taxSteps || {})[ev.id]) || 0);
}
// 예상 금액: 사장님이 넣은 작년 금액이 있을 때만, '대략'으로. 없으면 지어내지 않는다.
export function estimate(p, ev) {
  if (ev.group === 'vat' && Number.isFinite(p.priorYearVatCents) && p.priorYearVatCents > 0 && !/sonder/.test(ev.id)) {
    const per = /-q\d/.test(ev.id) ? 4 : /-\d{2}$/.test(ev.id) ? 12 : 1;
    return { cents: Math.round(p.priorYearVatCents / per), how: `작년 부가세 ${formatEuro(p.priorYearVatCents)} ÷ ${per}` };
  }
  if (ev.group === 'payroll' && Number.isFinite(p.priorYearLstCents) && p.priorYearLstCents > 0) {
    const per = /-\d{2}$/.test(ev.id) ? 12 : 4;
    return { cents: Math.round(p.priorYearLstCents / per), how: `작년 근로소득세 ${formatEuro(p.priorYearLstCents)} ÷ ${per}` };
  }
  return null;
}

function stepper(state, ev) {
  const st = stepsOf(ev);
  const n = stepOf(state, ev);
  return `<div class="stp" role="group" aria-label="진행 단계 ${n}/${st.length}">
    <div class="stp-bar" aria-hidden="true"><i style="width:${Math.round((n / st.length) * 100)}%"></i></div>
    <ol>${st.map((label, i) => `<li><button type="button" class="stp-b${i < n ? ' done' : ''}${i === n ? ' now' : ''}" data-act="tax-step" data-id="${esc(ev.id)}" data-i="${i}" aria-pressed="${i < n}"><span class="stp-c" aria-hidden="true">${i < n ? '✓' : i + 1}</span><span class="stp-l">${esc(label)}</span></button></li>`).join('')}</ol>
  </div>`;
}

// 그 달의 일 하나 = 카드 한 장. 날짜를 크게, 그 아래 단계 체크.
export function eventCard(ev, state, today) {
  const [, , d] = ev.date.split('-').map(Number);
  const wd = koDate(ev.date).match(/\((.)\)/);
  const st = state && today ? statusOf(state, ev, today) : 'idle';
  const est = state ? estimate(state.profile, ev) : null;
  return `<li class="evc st-${st}">
    <div class="evc-d"><b>${d}</b><span>${wd ? wd[1] : ''}</span></div>
    <div class="evc-m has-tip"><p class="ev-t">${esc(ev.title)}${st !== 'idle' ? ` <span class="stag st-${st === 'pre' ? 'idle' : st}">${MARK[st]} ${STATUS[st]}</span>` : ''}</p>${bang(factHtml(ev.facts, ev), '근거 보기')}
      <p class="ev-sub"><span class="who">${esc(whoText(ev))}</span>${certTag(ev.certainty)}${est ? ` <span class="est">대략 ${formatEuro(est.cents)}</span>` : ''}</p>
      <p class="ev-de">${esc(GROUP[ev.group].name)} · ${esc(ev.de)}${ev.note ? ` · ${esc(ev.note)}` : ''}</p>
      ${state ? stepper(state, ev) : ''}</div>
  </li>`;
}

// 연간 타임라인 + 히트맵: 세목(줄) × 1~12월(칸). 진할수록 그 달에 일이 많다.
function timeline(loop, today, sel, state) {
  const y = loop.year;
  const curM = today.startsWith(String(y)) ? Number(today.slice(5, 7)) : 0;
  const past = (m) => (Number(today.slice(0, 4)) > y) || (curM && m < curM);
  const groups = Object.keys(GROUP).filter((g) => loop.events.some((e) => e.group === g));
  const cell = (g, m) => loop.events.filter((e) => e.group === g && e.m === m);
  const head = `<div class="tl-row tl-head"><span class="tl-g"></span>${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => `<button type="button" class="tl-m${m === sel ? ' sel' : ''}${m === curM ? ' now' : ''}${past(m) ? ' past' : ''}" data-act="month" data-m="${m}" data-tlm="${m}" aria-label="${m}월">${m}</button>`).join('')}</div>`;
  const rows = groups.map((g) => `<div class="tl-row"><span class="tl-g">${esc(TL_SHORT[g] || GROUP[g].name)}</span>${Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
    const l = cell(g, m);
    const st = l.length ? worstStatus(state, l, today) : null;
    return `<button type="button" class="tl-c${st ? ` st-${st}` : ''}${m === sel ? ' sel' : ''}" data-act="month" data-m="${m}" data-tlm="${m}" aria-label="${m}월 ${GROUP[g].name} ${l.length}건${st ? ` ${STATUS[st]}` : ''}"${l.length ? ` title="${esc(l.map((e) => `${e.d}일 ${e.title}`).join(' · '))}"` : ''}>${st && MARK[st] ? `<span aria-hidden="true">${MARK[st]}</span>` : ''}</button>`;
  }).join('')}</div>`).join('');
  const legend = `<p class="st-legend">${['late', 'soon', 'doing', 'done', 'idle'].map((k) => `<span><i class="st-${k}"></i>${STATUS[k]}</span>`).join('')}</p>`;
  return `<div class="tl" role="group" aria-label="${y}년 세금 타임라인">${head}${rows}</div>${legend}`;
}

function profileForm(p) {
  const yn = (field, val, a = '있음', b = '없음') =>
    `<div class="seg" role="group"><button type="button" data-p-bool="${field}" data-v="true" aria-pressed="${val === true}">${a}</button><button type="button" data-p-bool="${field}" data-v="false" aria-pressed="${val === false}">${b}</button></div>`;
  const tri = (field, val) =>
    `<div class="seg" role="group"><button type="button" data-p-tri="${field}" data-v="yes" aria-pressed="${val === 'yes'}">받음</button><button type="button" data-p-tri="${field}" data-v="no" aria-pressed="${val === 'no'}">없음</button><button type="button" data-p-tri="${field}" data-v="unknown" aria-pressed="${val === 'unknown'}">모름</button></div>`;
  const euro = (c) => (Number.isFinite(c) ? formatNum(c / 100, 2) : '');
  return `
  <div class="form">
    <label class="field"><span>개업일 (또는 예정일)</span><input class="in" type="date" data-p="foundedOn" value="${esc(p.foundedOn || '')}"></label>
    <div class="field"><span>세무사</span>${yn('advisor', p.advisor)}</div>
    ${p.legalForm !== 'klein' ? `
    <div class="field has-tip"><span>부가세 신고 주기 ${bang(FACTS.VAT_PERIOD.text)}</span>
      <div class="seg" role="group"><button type="button" data-p-vat="auto" aria-pressed="${p.vatPeriod === 'auto'}">자동</button><button type="button" data-p-vat="monthly" aria-pressed="${p.vatPeriod === 'monthly'}">매달</button><button type="button" data-p-vat="quarterly" aria-pressed="${p.vatPeriod === 'quarterly'}">분기</button></div></div>
    <label class="field"><span>전년도 부가세 납부액 (€, 모르면 비움)</span><input class="in num" data-p-euro="priorYearVatCents" inputmode="decimal" value="${euro(p.priorYearVatCents)}"></label>
    <div class="field has-tip"><span>기한 연장 ${bang(FACTS.VAT_DAUER.text)}</span>${yn('dauerfrist', p.dauerfrist, '받음', '안 받음')}</div>` : ''}
    <div class="field"><span>직원</span>${yn('employees', p.employees)}</div>
    ${p.employees ? `<label class="field"><span>전년도 근로소득세 (€, 모르면 비움)</span><input class="in num" data-p-euro="priorYearLstCents" inputmode="decimal" value="${euro(p.priorYearLstCents)}"></label>` : ''}
    <div class="field has-tip"><span>${p.legalForm === 'gmbh' ? '법인세' : '소득세'} 선납 통지 ${bang(FACTS.PREPAY_INCOME.text)}</span>${tri('income', p.prepay.income)}</div>
    <div class="field has-tip"><span>영업세 선납 통지 ${bang(FACTS.PREPAY_TRADE.text)}</span>${tri('trade', p.prepay.trade)}</div>
  </div>`;
}

export function legalPicker(p, intro = '') {
  return `${intro}<div class="forms" role="radiogroup" aria-label="사업자 유형">${Object.entries(LEGAL_FORMS)
    .map(
      ([k, f]) => `<div class="form-card${p.legalForm === k ? ' on' : ''} has-tip">
      <button type="button" class="fc-pick" role="radio" aria-checked="${p.legalForm === k}" data-legal="${k}"><span class="fc-name">${esc(f.name)}</span><span class="fc-short">${esc(f.short)}</span></button>
      ${bang(`<p><b>${esc(f.de)}</b></p><p>${esc(f.who)}</p>${k === 'klein' ? `<p>${esc(FACTS.KLEIN.text)}</p><p><a href="${esc(FACTS.KLEIN.url)}" target="_blank" rel="noopener">출처: ${esc(FACTS.KLEIN.source)}</a></p>` : ''}`)}
    </div>`,
    )
    .join('')}</div><p class="note">잘 모르겠으면 세무사에게 "우리 가게 사업자 형태와 부가세 방식"을 물어보세요. 나중에 바꿀 수 있습니다.</p>`;
}

export function taxView(ctx) {
  const s = ctx.state;
  const p = s.profile;
  if (!p.legalForm) {
    return `<section class="band"><h2>사업자 유형을 골라 주세요</h2>${legalPicker(p, '<p class="lead">유형에 따라 1년 동안 돌아오는 신고·납부 일정이 달라집니다.</p>')}</section>`;
  }
  const today = ctx.today;
  const thisYear = Number(today.slice(0, 4));
  let year = ctx.ui.taxYear;
  if (!year) {
    const now = generateTaxLoop(p, thisYear);
    year = now.events.some((e) => e.date >= today) ? thisYear : thisYear + 1;
    ctx.ui.taxYear = year;
  }
  const loop = generateTaxLoop(p, year);
  const groups = [...new Set(loop.events.map((e) => e.group))];
  const byMonth = {};
  for (const e of loop.events) (byMonth[e.m] = byMonth[e.m] || []).push(e);
  const counts = Object.fromEntries(Object.entries(byMonth).map(([m, l]) => [m, l.length]));
  const curM = today.startsWith(String(year)) ? Number(today.slice(5, 7)) : 0;
  const mList = Object.keys(byMonth).map(Number).sort((a, b) => a - b);
  // 고른 달: 직접 고른 달 > 이번 달(일이 있으면) > 이번 달 이후 첫 달 > 첫 달
  let sel = ctx.ui.taxMonth && ctx.ui.taxMonthYear === year ? ctx.ui.taxMonth : null;
  if (!sel) sel = (curM && byMonth[curM] ? curM : mList.find((m) => m > curM)) || mList[0] || 1;
  const list = byMonth[sel] || [];
  // 달마다 카드 한 장. 옆으로 밀면 다음 달, 타임라인의 달을 누르면 그 카드로 미끄러져 간다.
  const slides = mList.map((m) => `<li class="mcard" data-m="${m}"><div class="mcard-h"><h2>${m}월${m === curM ? ' <span class="tag on">이번 달</span>' : ''}</h2><span class="muted">${byMonth[m].length}건</span></div><ul class="evcards">${byMonth[m].map((e) => eventCard(e, s, today)).join('')}</ul></li>`);
  const startI = Math.max(0, mList.indexOf(sel));
  const monthCard = carousel('tax-car', slides, { start: startI, sync: 'tax', label: `${year}년 달별 할 일` });
  // 히어로: 오늘 기준 가장 가까운 '아직 안 끝난' 일
  const up = upcomingEvents(p, today).filter((e) => stepOf(s, e) < stepsOf(e).length);
  const lateOnes = generateTaxLoop(p, thisYear).events.filter((e) => e.date < today && !(p.joinedOn && e.date < p.joinedOn) && stepOf(s, e) < stepsOf(e).length && e.date >= `${thisYear}-${today.slice(5, 7) === '01' ? '01' : String(Number(today.slice(5, 7)) - 1).padStart(2, '0')}-01`);
  const focus = lateOnes[0] || up[0];
  let hero = '';
  if (focus) {
    const dd = daysBetween(today, focus.date);
    const est = estimate(p, focus);
    const fst = statusOf(s, focus, today);
    hero = `<div class="txh st-${fst}">
      <div class="txh-top"><span class="txh-k"><span class="stag st-${fst === 'pre' ? 'idle' : fst}">${MARK[fst]} ${STATUS[fst]}</span> ${esc(GROUP[focus.group].name)}</span><span class="txh-dd">${dd === 0 ? "D-Day" : dd > 0 ? `D-${dd}` : `D+${-dd}`}</span></div>
      <h2 class="txh-t">${esc(focus.title)}</h2>
      <p class="txh-d">${esc(koDate(focus.date))} · ${esc(whoText(focus))}</p>
      <div class="txh-amt"><span class="k">예상 납부액</span>${est ? `<b>대략 ${formatEuro(est.cents)}</b><span class="muted small">${esc(est.how)} · 실제 금액은 세무사·통지서 기준</span>` : `<b class="none">아직 모름</b><span class="muted small">작년 금액을 아래 '내 가게 세금 설정'에 넣으면 대략으로 보여 드립니다. 지어내지 않습니다.</span>`}</div>
      ${stepper(s, focus)}
      ${up.length > 1 ? `<p class="txh-next muted small">그다음: ${up.slice(lateOnes.length ? 0 : 1, (lateOnes.length ? 0 : 1) + 2).map((e) => `${esc(koDate(e.date, false))} ${esc(e.title)} (${dday(daysBetween(today, e.date))})`).join(' · ')}</p>` : ''}
    </div>`;
  }
  const warn = loop.warnings
    .filter((w) => w.fact !== 'HOLIDAYS')
    .map((w) => `<div class="banner has-tip">${esc(w.text)}${bang(factHtml([w.fact]))}</div>`)
    .join('');
  const why = `<ul class="why"><li><b>부가세</b>: ${esc(loop.vat.why)}</li>${loop.payroll.period !== 'none' ? `<li><b>근로소득세</b>: ${esc(loop.payroll.why)}</li>` : ''}<li>${esc(FACTS.HOLIDAYS.text)}</li></ul>`;
  return `
  ${s.sample ? '<div class="banner sample">예시 가게 설정으로 보고 있습니다.</div>' : ''}
  <section class="band tax-top">
    <div class="form-chip"><span>${esc(LEGAL_FORMS[p.legalForm].name)}</span><button class="link" data-act="open-acc" data-key="tax-legal">바꾸기</button></div>
    <div class="yearnav"><button class="icon-btn" data-act="year" data-d="-1" aria-label="이전 해">‹</button><b>${year}</b><button class="icon-btn" data-act="year" data-d="1" aria-label="다음 해">›</button></div>
    ${warn}
  </section>
  ${hero ? `<section class="band">${hero}</section>` : ''}
  <section class="band">
    <h2>${year}년 한눈에 <span class="muted">1월 → 12월</span></h2>
    ${timeline(loop, today, sel, s)}
    <p class="note">칸 색은 그 달 일의 상태입니다. 지났는데 안 끝난 일은 빨갛게 남고, 끝난 일만 흐려집니다. 칸을 누르면 그 달 카드로 갑니다.</p>
  </section>
  <section class="band">${loop.events.length ? monthCard : '<p class="note">이 해에는 일정이 없습니다.</p>'}</section>
  <section class="band more">
    ${acc('tax-why', '이렇게 판정한 이유', why)}
    ${acc('tax-set', '내 가게 세금 설정', profileForm(p))}
    ${acc('tax-legal', '사업자 유형', legalPicker(p))}
    <p class="disclaim">이 일정표는 점검표입니다. 세무 자문이 아니며, 실제 기한과 금액은 세무사·세무서 통지가 우선입니다.</p>
  </section>`;
}

export { formatEuro };
