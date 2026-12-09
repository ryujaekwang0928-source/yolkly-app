// 행정·일정부: 오픈 의무 지도. 다음에 할 일 3개만 크게, 나머지는 단계별 아코디언.
// 벌금은 그 의무의 '!' 안에만, 혜택은 해당될 때만 보인다.
import { esc, bang, acc, carousel, koDate, dday } from '../dom.js';
import { COUNTRIES, DE_STATES, CITIES, placeName, coverage, hebesatz, placeKey } from '../../rules/places.js';
import { obligationPlan, nextUp, benefits, nextQuestion, watchList } from '../../rules/engine.js';
import { CHECKED } from '../../rules/registry.js';
import { holidaysFor, partialHolidays, HOLIDAY_SOURCES } from '../../rules/holidays.js';
import { updatesFor, changedRuleIds } from '../../rules/updates.js';
import { packetView, hasPacket } from './packet.js';

const STATUS_TEXT = { official: '공식 출처 확인 (사람 확인 전)', secondary: '확인 중 (해설 자료만 있음)', human: '사람 확인 완료', unverified: '출처 없음' };
const TASKS = [['todo', '할 일'], ['doing', '진행 중'], ['done', '완료'], ['na', '해당 없음']];

export function placePicker(p) {
  const countries = Object.entries(COUNTRIES)
    .map(([k, c]) => `<button type="button" class="pick${p.country === k ? ' on' : ''}" data-place="country" data-v="${k}" ${c.active ? '' : 'disabled'} aria-pressed="${p.country === k}">${esc(c.name)}${c.active ? '' : ' <span class="muted">준비 중</span>'}</button>`)
    .join('');
  // 독일만 열려 있으므로 주를 바로 보여준다 (나라는 주를 고를 때 독일로 정해진다)
  const states = `<label class="field"><span>주 (Bundesland)</span><select class="in" id="pl-state" data-place="state"><option value="">고르세요</option>${Object.entries(DE_STATES).map(([k, n]) => `<option value="${k}"${p.state === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`;
  const cityList = p.state ? CITIES[`DE-${p.state}`] : null;
  const cities = cityList
    ? `<label class="field"><span>도시</span><select class="in" id="pl-city" data-place="city"><option value="">그 밖의 도시</option>${Object.entries(cityList).map(([k, n]) => `<option value="${k}"${p.city === k ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`
    : '';
  return `<div class="picks" role="group" aria-label="나라">${countries}</div>${states}${cities}${p.state ? placeFacts(p) : ''}`;
}

// 고른 지역에서 달라지는 것: 음식점 법, 공휴일, 영업세율
export function placeFacts(p, year = new Date().getFullYear()) {
  const hs = hebesatz(p);
  const hol = holidaysFor(year, p.state, p.city);
  const part = partialHolidays(year, p.state);
  const cov = coverage(p);
  const lines = [
    `<li><b>공휴일 ${hol.length}일</b> · 세금 기한이 걸리면 다음 평일로 미뤄요${part.length ? ` <span class="muted">(${esc(part.map((x) => x.name).join(', '))}은 일부 동네만 쉬어서 넣지 않았어요)</span>` : ''}</li>`,
    hs ? `<li><b>영업세율(Hebesatz) ${hs.rate} %</b> · <a href="${esc(hs.source.url)}" target="_blank" rel="noopener">${esc(hs.source.title)}</a></li>` : `<li class="muted">${p.city ? '' : '도시를 고르면 그 도시의 영업세율도 보여 드려요.'}</li>`,
    cov === 'full' ? '<li><b>관청 주소·창구</b>까지 확인된 도시예요</li>' : '<li class="muted">관청 주소는 아직이에요. 분기 점검 때 도시를 늘려요.</li>',
  ];
  return `<ul class="place-facts">${lines.join('')}</ul>`;
}

function whoText(rule, profile) {
  if (rule.who === 'advisorOrOwner') return profile.advisor ? '세무사' : '사장님';
  return '사장님';
}

function sourceList(sources) {
  return `<ul class="srcl">${sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>${s.official ? '' : ' <span class="tag">해설</span>'}</li>`).join('')}</ul>`;
}

export function ruleDetail(item, state) {
  const r = item.rule;
  const p = state.profile;
  const review = (state.reviews || {})[r.id];
  const parts = [`<p>${esc(r.plain)}</p>`];
  if (item.where) parts.push(`<p><b>어디서</b> ${esc(item.where)}</p>`);
  if (r.extraIf && r.extraIf.alcohol && p.alcohol === true) parts.push(`<p>${esc(r.extraIf.alcohol)}</p>`);
  if (r.consequence && (!r.consequence.if || Object.entries(r.consequence.if).every(([k, v]) => p[k] === v))) {
    parts.push(`<p class="warn-line"><b>놓치면</b> ${esc(r.consequence.text)} <span class="muted">${esc(r.consequence.law)}</span></p>`);
  }
  if (r.fine) {
    parts.push(`<p class="warn-line"><b>놓치면</b> ${esc(r.fine.text)} <span class="muted">${esc(r.fine.law)}</span>${r.fine.status === 'secondary' ? ' <span class="tag warn">금액 확인 중</span>' : ''}</p>`);
  }
  if (r.coveredBy) parts.push('<p class="muted">영업 신고를 1주 안에 끝내면 자동으로 처리됩니다.</p>');
  parts.push(`<p class="muted"><b>${esc(r.de)}</b></p>`);
  parts.push(sourceList([...(r.sources || []), ...((r.fine && r.fine.sources) || [])]));
  parts.push(`<p class="muted">확인 상태: ${esc(STATUS_TEXT[item.status])}${review ? ` · ${esc(review.by)} ${esc(review.at)}` : ''} · 출처 확인일 ${r.checked || CHECKED}</p>`);
  return parts.join('');
}

function dueText(item, today) {
  if (!item.due) return esc(item.rule.when.label);
  const d = item.daysLeft;
  return `${koDate(item.due)} · <b class="${item.overdue ? 'late-t' : ''}">${dday(d)}</b>`;
}

function statusTag(item) {
  if (item.changed) return '<span class="tag warn">바뀜 · 확인 필요</span>';
  if (item.status === 'secondary') return '<span class="tag warn">확인 중</span>';
  if (item.status === 'human') return '<span class="tag ok">확인됨</span>';
  return '';
}

function taskSeg(item) {
  if (item.task === 'covered') return '<span class="tag ok">영업 신고로 처리됨</span>';
  return `<div class="seg small" role="group" aria-label="진행 상태">${TASKS.map(([k, t]) => `<button type="button" data-task="${esc(item.rule.id)}" data-v="${k}" aria-pressed="${item.task === k}">${t}</button>`).join('')}</div>`;
}

function itemRow(item, state, today) {
  return `<li class="ob${item.overdue ? ' late' : ''}${item.open ? '' : ' closed'}">
    <div class="ob-main has-tip"><p class="ob-t">${esc(item.rule.title)} ${statusTag(item)}</p>${bang(ruleDetail(item, state), '자세히')}
      <p class="ob-sub">${dueText(item, today)} · ${esc(whoText(item.rule, state.profile))}</p></div>
    ${hasPacket(item.rule.id) && item.open ? `<button class="btn small" data-act="pk-open" data-rule="${esc(item.rule.id)}">서류 꾸러미</button>` : ''}
    ${taskSeg(item)}
  </li>`;
}

export function adminView(ctx) {
  const s = ctx.state;
  const p = s.profile;
  const today = ctx.today;
  if (!p.country || (p.country === 'DE' && !p.state)) {
    return `<section class="band"><h2>가게는 어디에 있나요?</h2><p class="lead">한 번만 고르면 됩니다. 그 지역에 해당하는 일만 보여 드립니다.</p>${placePicker(p)}</section>`;
  }
  const key = placeKey(p);
  const ups = updatesFor(ctx.ui.ruleUpdates, key);
  const changed = changedRuleIds(ctx.ui.ruleUpdates, key);
  const plan = obligationPlan(s, today).map((x) => ({ ...x, changed: changed.has(x.rule.id) }));
  const next = nextUp(plan);
  const ben = benefits(s, today);
  const ask = nextQuestion(s, today);
  const watch = watchList(s, today);
  const cov = coverage(p);
  const top = !p.foundedOn
    ? `<div class="hero empty"><p class="k">오픈 날짜가 필요합니다</p><p class="lead">기한은 오픈 날짜를 기준으로 계산합니다.</p><label class="field"><span>오픈일 (또는 예정일)</span><input class="in" type="date" id="ad-open" data-p="foundedOn" value=""></label></div>`
    : next.length
      ? `<div class="hero admin"><p class="k">다음에 할 일 <span class="muted">${next.length > 1 ? `${next.length}건 · 옆으로 밀기` : ''}</span></p>${carousel('ad-car', next
          .map((x) => `<li class="nxcard${x.overdue ? ' late' : ''}"><div class="has-tip"><p class="nx-t">${esc(x.rule.title)}</p>${bang(ruleDetail(x, s), '자세히')}</div><p class="nx-d">${dueText(x, today)}</p><p class="nx-w">${esc(x.where || whoText(x.rule, p))}</p><div class="nx-a">${hasPacket(x.rule.id) ? `<button class="btn small primary" data-act="pk-open" data-rule="${esc(x.rule.id)}">서류 꾸러미</button>` : ''}<button class="btn small${hasPacket(x.rule.id) ? '' : ' primary'}" data-task="${esc(x.rule.id)}" data-v="done">끝냈어요</button>${x.task === 'doing' ? '<span class="tag">진행 중</span>' : `<button class="btn small ghost" data-task="${esc(x.rule.id)}" data-v="doing">진행 중</button>`}</div></li>`), { label: '다음에 할 일' })}</div>`
      : '<div class="hero"><p class="k">다음에 할 일</p><p class="big">기한 있는 일이 없습니다</p><p class="lead">아래 "계속 지킬 것"만 챙기면 됩니다.</p></div>';

  // Yolkly를 쓰기 전에 기한이 있던 한 번짜리 일: 몰아세우지 않고 한 번에 확인
  const pre = plan.filter((x) => x.task === 'prejoin');
  const preCard = pre.length ? `<div class="calm-card pre-card"><p class="k">Yolkly를 쓰기 전에 기한이 있던 일 ${pre.length}건</p>
    <p class="small">이미 영업 중이시면 대부분 끝내셨을 거예요. 맞으면 한 번에 정리하고, 아직 안 한 것만 골라 주세요.</p>
    <ul class="pre-l">${pre.map((x) => `<li><span>${esc(x.rule.title)}</span><button type="button" class="btn small ghost" data-task="${esc(x.rule.id)}" data-v="notyet">아직 안 했어요</button></li>`).join('')}</ul>
    <button class="btn primary" data-act="prejoin-all">나머지는 다 했어요</button></div>` : '';
  let benefit = '';
  if (ask) {
    const q = ask.rule.ask;
    benefit = `<div class="ask-card has-tip"><p class="ask-q">${esc(q.question)}</p>${bang(esc(q.why))}<div class="seg"><button type="button" data-p-bool="${esc(q.field)}" data-v="true" aria-pressed="false">예</button><button type="button" data-p-bool="${esc(q.field)}" data-v="false" aria-pressed="false">아니요</button></div></div>`;
  } else if (ben.eligible.length) {
    benefit = ben.eligible
      .map((b) => `<div class="benefit has-tip"><p class="ob-t">받을 수 있는 혜택: ${esc(b.rule.title)}</p>${bang(ruleDetail({ ...b, where: '' }, s))}<p class="ob-sub">${esc(b.rule.when.label)}${b.due ? ` · ${koDate(b.due)}까지` : ''}</p></div>`)
      .join('');
  }

  const groups = [
    ['before', '오픈 전'],
    ['after', '오픈 직후'],
    ['ongoing', '계속 지킬 것'],
    ['dated', '날짜가 정해진 변화'],
  ];
  const lists = groups
    .map(([k, name]) => {
      const items = plan.filter((x) => x.phase === k);
      if (!items.length) return '';
      const left = items.filter((x) => x.open).length;
      return acc(`ad:${k}`, `${name} <span class="muted">${left ? `남은 일 ${left}` : '모두 끝남'}</span>`, `<ul class="obs">${items.map((x) => itemRow(x, s, today)).join('')}</ul>`);
    })
    .join('');

  const pk = ctx.ui.packet ? packetView(ctx, ctx.ui.packet) : '';
  return `${pk}
  ${s.sample ? '<div class="banner sample">예시 가게 설정으로 보고 있습니다.</div>' : ''}
  <section class="band">
    <div class="form-chip"><span>${esc(placeName(p))}${p.foundedOn ? ` · 오픈 ${koDate(p.foundedOn, false)}` : ''}</span><button class="link" data-act="open-acc" data-key="ad-place">바꾸기</button></div>
    ${cov === 'federal' ? '<div class="banner">주를 고르면 그 주의 음식점 법과 공휴일까지 맞춰 드립니다.</div>' : ''}
    ${preCard}${top}
    ${benefit}
  </section>
  ${ups.length ? `<section class="band"><h2 class="tb-h">이번 분기 바뀐 것 <span class="muted small">${esc(ctx.ui.ruleUpdates.period || '')} · ${esc(ctx.ui.ruleUpdates.checkedAt || '')} 점검</span></h2><ul class="obs">${ups.map((u) => `<li class="ob"><div class="ob-main has-tip"><p class="ob-t">${esc(u.title)} <span class="tag">${{ changed: '바뀜', new: '새 의무', watch: '예고', gone: '없어짐' }[u.kind]}</span></p>${bang(`<p>${esc(u.plain)}</p>${u.effective ? `<p><b>시행</b> ${esc(u.effective)}</p>` : ''}${sourceList(u.sources)}<p class="muted">자동 점검 결과입니다. 사람 확인 전이에요.</p>`, '자세히')}<p class="ob-sub">${u.effective ? `${esc(u.effective)}부터` : '시행일 확인 중'}</p></div></li>`).join('')}</ul></section>` : ''}
  ${watch.length ? `<section class="band"><h2 class="tb-h">바뀔 수 있는 법 <span class="muted small">정부안 · 확정 전</span></h2><ul class="obs">${watch.map((w) => `<li class="ob"><div class="ob-main has-tip"><p class="ob-t">${esc(w.rule.title)}</p>${bang(ruleDetail({ ...w, where: '' }, s), '자세히')}<p class="ob-sub">${esc(w.rule.when.label)}</p></div></li>`).join('')}</ul></section>` : ''}
  <section class="band more">
    ${lists}
    ${acc('ad-place', '가게 위치와 기준 날짜', `${placePicker(p)}
      <label class="field"><span>오픈일 (또는 예정일)</span><input class="in" type="date" id="ad-open2" data-p="foundedOn" value="${esc(p.foundedOn || '')}"></label>
      <label class="field"><span>계산대(POS)를 산 날 (모르면 비움)</span><input class="in" type="date" id="ad-pos" data-p="posOn" value="${esc(p.posOn || '')}"></label>
      <div class="field"><span>술을 파나요</span><div class="seg" role="group"><button type="button" data-p-bool="alcohol" data-v="true" aria-pressed="${p.alcohol === true}">예</button><button type="button" data-p-bool="alcohol" data-v="false" aria-pressed="${p.alcohol === false}">아니요</button></div></div>
      <div class="field"><span>직원</span><div class="seg" role="group"><button type="button" data-p-bool="employees" data-v="true" aria-pressed="${p.employees === true}">있음</button><button type="button" data-p-bool="employees" data-v="false" aria-pressed="${p.employees === false}">없음</button></div></div>
      <div class="field"><span>포장·배달</span><div class="seg" role="group"><button type="button" data-p-bool="takeaway" data-v="true" aria-pressed="${p.takeaway === true}">함</button><button type="button" data-p-bool="takeaway" data-v="false" aria-pressed="${p.takeaway === false}">안 함</button></div></div>
      <div class="field"><span>회사·기관에 계산서 발행</span><div class="seg" role="group"><button type="button" data-p-bool="b2b" data-v="true" aria-pressed="${p.b2b === true}">함</button><button type="button" data-p-bool="b2b" data-v="false" aria-pressed="${p.b2b === false}">안 함</button></div></div>
      ${acc('ad-hol', `공휴일 · ${new Date().getFullYear()}`, `<ul class="hol">${holidaysFor(new Date().getFullYear(), p.state, p.city).map((h) => `<li><span>${esc(koDate(h.date, false))}</span> ${esc(h.name)}</li>`).join('')}</ul>${sourceList(HOLIDAY_SOURCES)}`)}`)}
    <p class="disclaim">이 목록은 점검표입니다. 법률·세무 자문이 아니며, 실제 의무와 기한은 관청·세무사 안내가 우선입니다. "확인됨"이 붙은 항목만 사람이 출처를 다시 확인한 것입니다.</p>
  </section>`;
}
