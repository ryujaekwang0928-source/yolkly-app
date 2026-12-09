// AI 참모: 먼저 제안하고(엔진이 계산한 숫자 + AI 요약), 물으면 우리 가게 숫자로 답한다.
import { esc, bang, acc, carousel } from '../dom.js';
import { icon } from '../icons.js';
import { buildInsights } from '../../advisor/insights.js';
import { factsText, questionGuide } from '../../advisor/brief.js';

const TONE = { bad: 'var(--red)', warn: 'var(--amber)', good: 'var(--green)', info: 'var(--blue)' };

export function hashKey(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i += 1) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function advisorModel(ctx) {
  const insights = buildInsights(ctx.state, ctx.today);
  // 날짜(오늘)는 빼고 키를 만든다: 데이터가 바뀔 때만 다시 정리
  const facts = factsText(ctx.state, ctx.today, insights);
  const key = hashKey(facts.split('\n').slice(1).join('\n'));
  return { insights, facts, key };
}

function insightBlock(i) {
  const ev = i.evidence.length
    ? `<table class="lines ev-t"><tbody>${i.evidence.map((e) => `<tr><td>${esc(e.label)}</td><td class="n">${esc(e.value)}</td></tr>`).join('')}</tbody></table>`
    : '';
  const acts = i.actions.map((a) => `<a class="btn small ghost" href="${esc(a.href)}">${esc(a.label)}</a>`).join('');
  const ask = i.ask ? `<button class="btn small" data-act="ask-fill" data-q="${esc(i.ask)}">이걸로 물어보기</button>` : '';
  return acc(`ins:${i.id}`, `<i class="dot" style="background:${TONE[i.tone] || TONE.info}"></i><span class="ins-t">${esc(i.title)}</span>`, `<p>${esc(i.summary)}</p>${ev}<div class="row-actions">${ask}${acts}</div>`, { cls: 'ins' });
}

function briefCard(ctx, key) {
  const ad = ctx.state.advisor;
  const ui = ctx.ui;
  const fresh = ad.brief && ad.key === key;
  let body;
  if (ui.briefBusy) body = `<p id="brief-live" class="brief-t">${esc(ui.briefBusy.text || '정리하는 중…')}</p>`;
  else if (ad.brief) {
    body = `<p class="brief-t">${esc(ad.brief)}</p>${ad.unverified.length ? `<p class="unv">데이터에 없는 숫자: ${ad.unverified.map(esc).join(', ')} — 확인 필요</p>` : ''}${fresh ? '' : '<p class="unv">그 뒤로 데이터가 바뀌었습니다.</p>'}${ctx.ai ? `<button class="link" data-act="brief-refresh">${fresh ? '다시 정리' : '새 데이터로 다시 정리'}</button>` : ''}`;
  } else if (ctx.ai) body = '<p class="brief-t muted">정리하려면 AI 사용을 허락해 주세요.</p><button class="btn small" data-act="brief-refresh">정리 받기</button>';
  else body = '<p class="brief-t muted">AI 요약은 아티팩트 화면에서 열면 나옵니다. 다음 카드들은 계산 엔진이 만든 것이라 여기서도 정확합니다.</p>';
  return `<li class="icard brief-card"><p class="ic-k">참모 한마디</p>${body}</li>`;
}

function insightCard(i) {
  const ev = i.evidence.length
    ? `<table class="lines ev-t"><tbody>${i.evidence.map((e) => `<tr><td>${esc(e.label)}</td><td class="n">${esc(e.value)}</td></tr>`).join('')}</tbody></table>`
    : '';
  const acts = i.actions.map((a) => `<a class="btn small ghost" href="${esc(a.href)}" data-act="close-sheet-go">${esc(a.label)}</a>`).join('');
  const ask = i.ask ? `<button class="btn small" data-act="ask-fill" data-q="${esc(i.ask)}">이걸로 물어보기</button>` : '';
  return `<li class="icard" style="--tone:${TONE[i.tone] || TONE.info}"><p class="ic-k">${i.priority === 1 ? '먼저 볼 것' : i.priority === 2 ? '돈' : '데이터'}</p><h3 class="ic-t">${esc(i.title)}</h3><p>${esc(i.summary)}</p>${ev}<div class="row-actions">${ask}${acts}</div></li>`;
}

export function propsSheetHtml(ctx, model) {
  const cards = [briefCard(ctx, model.key), ...model.insights.map(insightCard)];
  return `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="pp-title">
    <div class="sheet-in">
      <header class="sheet-h"><h2 id="pp-title">참모의 제안</h2><button class="icon-btn" data-act="close-sheet" aria-label="닫기">${icon('x')}</button></header>
      <div class="sheet-b">
        ${carousel('pp-car', cards, { label: '제안 카드' })}
        <p class="note">옆으로 밀어 넘기세요. 숫자는 모두 계산 엔진이 만들고, AI는 정리만 합니다.</p>
      </div>
    </div></div>`;
}

export function advisorView(ctx, model) {
  const s = ctx.state;
  const ui = ctx.ui;
  const { insights } = model;
  const urgent = insights.some((i) => i.priority === 1);
  const chat = s.chat
    .map((c, i) => `<li class="msg ${c.role}"><p class="bubble">${esc(c.content)}</p>${c.role === 'assistant' && c.unverified.length ? `<p class="unv">데이터에 없는 숫자: ${c.unverified.map(esc).join(', ')} — 계산했거나 지어낸 숫자일 수 있습니다</p>` : ''}${i === s.chat.length - 1 && c.role === 'user' && !ui.chatBusy ? '<p class="unv">답을 받지 못했습니다. 다시 보내 보세요.</p>' : ''}</li>`)
    .join('');
  const live = ui.chatBusy ? `<li class="msg assistant"><p class="bubble" id="chat-live">${esc(ui.chatBusy.text || '생각하는 중…')}</p></li>` : '';
  const guide = ui.guideOpen
    ? `<div class="guide" id="guide">${questionGuide(s, insights)
        .map((g, gi) => acc(`qg:${gi}`, esc(g.name), `<div class="qchips">${g.qs.map((q) => `<button type="button" class="qchip" data-act="ask-fill" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>`, { cls: 'flat', open: gi === 0 }))
        .join('')}</div>`
    : '';
  return `
  ${s.sample ? '<div class="banner sample">예시 가게 데이터로 보고 있습니다.</div>' : ''}
  <section class="band adv-top">
    <button class="qbig${urgent ? ' urgent' : ''}" data-act="props-open" aria-label="참모의 제안 ${insights.length + 1}개 보기"><span class="qmark" aria-hidden="true">?</span>${insights.length ? `<span class="qcnt">${insights.length}</span>` : ''}</button>
    <p class="qcap"><b>참모의 제안</b><br><span class="muted">${insights.length ? (urgent ? '먼저 볼 것이 있습니다 · 눌러서 보기' : '눌러서 보기') : '데이터가 쌓이면 제안이 생깁니다'}</span></p>
  </section>
  <section class="band chat-band">
    <div class="sec-head"><h2>물어보기</h2>${s.chat.length ? '<button class="link" data-act="chat-clear">대화 지우기</button>' : ''}</div>
    <ul class="msgs">${chat}${live}</ul>
    ${!ctx.ai ? '<p class="note">대화는 아티팩트 화면에서 열면 쓸 수 있습니다.</p>' : ''}
    ${guide}
    <div class="composer">
      <button type="button" class="icon-btn guide-btn${ui.guideOpen ? ' on' : ''}" data-act="guide-toggle" aria-expanded="${Boolean(ui.guideOpen)}" aria-label="질문 예시 보기">${icon('bulb')}</button>
      <textarea class="in" id="ask-box" rows="2" placeholder="무엇이든 물어보세요. 전구를 누르면 예시가 있습니다." aria-label="질문">${esc(ui.draftQ || '')}</textarea>
      ${ui.chatBusy ? `<button class="icon-btn send" data-act="chat-stop" aria-label="멈추기">${icon('x')}</button>` : `<button class="icon-btn send" data-act="chat-send" aria-label="보내기"${ctx.ai ? '' : ' disabled'}>${icon('send')}</button>`}
    </div>
  </section>`;
}
