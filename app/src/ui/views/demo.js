// 가상 체험 바: 장면 설명 + 이전/다음. 화면 위쪽에 붙어 있고 접을 수 있다.
import { esc } from '../dom.js';
import { SCENES, savedSoFar, TEAM } from '../../demo/demo.js';

export function demoBar(ui) {
  const d = ui.demo;
  if (!d) return '';
  const i = d.i;
  const sc = SCENES[i];
  const tot = savedSoFar(i);
  const last = i === SCENES.length - 1;
  const who = sc.who.role === 'owner' ? `사장 ${esc(sc.who.name)}` : `직원 ${esc(sc.who.name)}`;
  const head = `<div class="dm-top"><span class="dm-chip">가상 체험 · 저장 안 됨</span><span class="dm-prog">${i + 1}/${SCENES.length} · ${esc(sc.t)}</span>
    <button class="link-btn" data-act="demo-fold">${d.fold ? '펼치기' : '접기'}</button><button class="link-btn" data-act="demo-exit">나가기</button></div>
    <p class="dm-title"><b>${esc(sc.title)}</b> <span class="muted small">· 지금 화면: ${who}</span></p>`;
  const nav = `<div class="dm-nav"><button class="btn small ghost" data-act="demo-go" data-i="${i - 1}"${i === 0 ? ' disabled' : ''}>‹ 이전</button>
    <div class="dm-dots">${SCENES.map((_, k) => `<button type="button" class="dm-dot${k === i ? ' on' : k < i ? ' done' : ''}" data-act="demo-go" data-i="${k}" aria-label="${k + 1}번 장면"></button>`).join('')}</div>
    ${last ? '<button class="btn small primary" data-act="demo-go" data-i="0">처음부터</button>' : `<button class="btn small primary" data-act="demo-go" data-i="${i + 1}">다음 ›</button>`}</div>`;
  if (d.fold) return `<section class="dm fold">${head}${nav}</section>`;
  return `<section class="dm">${head}
    <p class="dm-field">${esc(sc.field)}</p>
    <div class="dm-grid">
      <div><p class="dm-l">누른 것</p><p>${esc(sc.taps)}</p></div>
      <div><p class="dm-l">앱이 알아서 한 일</p><ul>${sc.app.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>
      <div><p class="dm-l">앱이 없을 때</p><p class="muted">${esc(sc.before)}</p></div>
    </div>
    <p class="dm-sum">여기까지 사장 <b>약 ${Math.round(tot.owner)}분</b> 덜 씀 · 불려 가는 일 <b>${tot.irq}번</b> 줄어듦${tot.staff < 0 ? ` · 직원 기록 +${Math.round(-tot.staff * 10) / 10}분` : ''} <span class="muted small">(생산성 모델 v4.2의 가정값, 실측 아님)</span></p>
    ${last ? `<div class="dm-end"><p><b>직원 ${TEAM.length}명 가게의 하루</b>: 오늘 직원과 사장이 남긴 기록 ${d.recs || 0}건이 장부·근무·위생·현금 초안으로 들어갔고, 사장은 전화와 전달 대신 <b>확인과 결정</b>만 했습니다.</p><p class="small muted">위 화면의 버튼은 진짜로 눌러 볼 수 있어요. 체험 상태는 저장되지 않고, 나가면 원래 기록으로 돌아갑니다.</p></div>` : '<p class="small muted">아래 화면을 직접 눌러 봐도 됩니다. 저장되지 않아요.</p>'}
    ${nav}</section>`;
}
