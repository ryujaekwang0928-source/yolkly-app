// AI 참모 타일: 에이전트 3개가 남긴 보고를 한 타일에서 탭으로 본다.
// 에이전트는 제안만 한다. [2주 시험]을 눌러야 팀 아이디어(시험 중)가 된다.
import { esc, hhmm } from '../dom.js';
import { AGENTS } from '../../agents/agents.js';
import { activeMember } from './inbox.js';

const DOT = { bad: '<span class="ag-d bad" aria-label="위험">!</span>', warn: '<span class="ag-d warn" aria-label="주의">!</span>', ok: '<span class="ag-d ok" aria-label="정상">✓</span>', info: '<span class="ag-d info" aria-label="참고">·</span>' };

export function findingsHtml(run, list) {
  if (!list.length) return '';
  const wrong = (run.fb && run.fb.wrong) || [];
  return `<ul class="ag-f">${list.map((x, i) => `<li class="${wrong.includes(i) ? 'wrong' : ''}">${DOT[x.level]}<span>${esc(x.text)}${x.why ? `<small class="ag-why">근거: ${esc(x.why)}</small>` : ''}</span>${x.link ? `<a class="link-btn" href="${esc(x.link)}">가기</a>` : ''}<button type="button" class="ag-x" data-act="ag-wrong" data-run="${esc(run.key)}" data-i="${i}" aria-pressed="${wrong.includes(i)}" aria-label="틀림으로 표시">틀림</button></li>`).join('')}</ul>`;
}

export function cardHtml(run, c) {
  const done = run.acted[c.key];
  return `<article class="ag-card">
    <p class="ag-l">본 것</p><p>${esc(c.seen)}</p>
    <p class="ag-l">아이디어</p><p class="ag-idea">${esc(c.idea)}</p>
    <p class="ag-l">기대 효과</p><p>${esc(c.effect)}</p>
    <p class="ag-l">시험하는 법</p><p>${esc(c.test)}</p>
    <div class="row-actions">${done
      ? `<span class="stag ${done === 'try' ? 'st-doing' : 'st-idle'}">${done === 'try' ? '● 2주 시험 중' : '이번엔 안 함'}</span>`
      : `<button class="btn small primary" data-act="ag-try" data-run="${esc(run.key)}" data-card="${esc(c.key)}">2주 시험하기</button>
         <button class="btn small ghost" data-act="ag-no" data-run="${esc(run.key)}" data-card="${esc(c.key)}">이번엔 안 해요</button>`}
      ${c.link ? `<a class="link-btn" href="${esc(c.link)}">숫자 보기</a>` : ''}</div>
  </article>`;
}

export function agentsTile(ctx) {
  const s = ctx.state;
  if (activeMember(s).role !== 'owner') return null;
  const runs = s.agentRuns || [];
  if (!runs.length) return null;
  const latest = {};
  for (const r of runs) latest[r.agent] = r; // 뒤가 최신
  const order = ['brief', 'close', 'weekly'].filter((a) => latest[a]);
  const tab = order.includes(ctx.ui.agTab) ? ctx.ui.agTab : order[0];
  const r = latest[tab];
  const urgent = r.findings.some((x) => x.level === 'bad');
  const tabs = order.map((a) => `<button type="button" data-act="ag-tab" data-v="${a}" aria-pressed="${a === tab}">${esc(AGENTS[a].name)}</button>`).join('');
  return {
    id: 'agents', size: 'wide', urgency: urgent ? 85 : 70,
    html: `<div class="sec-head"><h2>AI 참모</h2><div class="seg mini" role="tablist" aria-label="에이전트">${tabs}</div></div>
      <p class="ag-title">${esc(r.title)}</p>
      ${r.lines.length ? `<ul class="ag-lines">${r.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${findingsHtml(r, r.findings)}
      ${(r.cards || []).map((c) => cardHtml(r, c)).join('')}
      <div class="row-actions ag-fb"><button type="button" class="btn small ghost" data-act="ag-help" data-run="${esc(r.key)}" aria-pressed="${r.fb && r.fb.helpful === true}">${r.fb && r.fb.helpful === true ? '✓ 도움됨' : '도움됨'}</button></div>
      <p class="muted small">AI · ${esc(AGENTS[tab].name)} · ${esc(r.day.slice(5).replace('-', '/'))} 기준 · ${esc(hhmm(r.at))}에 돎 · ${esc(AGENTS[tab].when)}에 돌아요. 숫자는 가게 기록에서 계산했고, 실행은 사장님이 정합니다.</p>`,
  };
}
