import { activeMember } from './inbox.js';
import { aiJournal } from '../../guard/observe.js';
import { CATS } from '../../advisor/trends.js';
// 설정: 가게 정보, 가입 다시 하기, 예시 데이터, 처음부터 다시 하기.
import { esc, acc } from '../dom.js';

export const APP_VERSION = 'v6.6 · 공휴일 알림 · 피크 여러 개 · 권한 위임';

export function prefsView(ctx) {
  const s = ctx.state;
  const p = s.profile;
  const armed = ctx.ui.resetArmed && Date.now() - ctx.ui.resetArmed < 6000;
  const web = Boolean(ctx.ui.web);
  return `
  <section class="band">
    <h2>가게 정보</h2>
    <label class="field"><span>사장님 이름</span><input class="in" id="pf-owner" data-start="ownerName" value="${esc(p.ownerName)}"></label>
    <label class="field"><span>가게 이름</span><input class="in" id="pf-shop" data-start="shopName" value="${esc(p.shopName)}"></label>
    ${p.kind === 'home' ? `<div class="field"><span>쓰는 곳</span><div class="seg" role="group"><button type="button" data-act="set-kind" data-v="home" aria-pressed="true">집 부엌 (개발 시험용)</button><button type="button" data-act="set-kind" data-v="shop" aria-pressed="false">가게로 바꾸기</button></div></div>` : ''}
    ${p.kind !== 'home' ? `<div class="field"><span>가게 종류 <span class="muted">(가게 신문 맞춤)</span></span><div class="ex">${Object.entries(CATS).map(([k, v]) => `<button type="button" class="chip" data-act="set-cat" data-v="${k}" aria-pressed="${p.category === k}">${esc(v)}</button>`).join('')}</div></div>` : ''}
    
  </section>
${web ? `<section class="band"><h2>함께 일하는 사람</h2><p class="note">직원마다 자기 이메일로 들어와요. 초대와 맡길 일은 <a href="#shop">가게 → 권한 위임</a>에서 해요.</p></section>` : `  <section class="band">
    <h2>함께 일하는 사람</h2>
    <p class="note">기록할 때 이름을 고르면 누가·언제 했는지 자동으로 남습니다. 가게 폰이나 태블릿 하나를 같이 써도 됩니다. 비밀번호가 있는 계정은 아니어서, 직원에게 숨겨야 할 숫자(매입가·매출)를 막아 주지는 않습니다.</p>
    <ul class="team">${[{ id: '', name: p.ownerName || '사장님', role: 'owner', fixed: true }, ...s.team].map((m) => `<li><span class="tm-n">${esc(m.name)}</span><span class="tag">${m.role === 'owner' ? '사장' : '직원'}</span>${!m.fixed && m.role !== 'owner' && activeMember(s).role === 'owner' ? `<button type="button" class="chip" data-act="mk-lead" data-id="${esc(m.id)}" aria-pressed="${m.marketing === true}">마케팅 담당</button>` : m.marketing ? '<span class="tag">마케팅 담당</span>' : ''}${m.fixed ? '' : `<button class="btn small ghost" data-act="team-del" data-id="${esc(m.id)}">빼기</button>`}</li>`).join('')}</ul>
    <div class="team-add"><input class="in" id="tm-name" placeholder="이름 (예: 미아)" aria-label="이름" maxlength="30"><div class="seg" role="group" aria-label="역할"><button type="button" data-act="team-role" data-v="staff" aria-pressed="${(ctx.ui.teamRole || 'staff') === 'staff'}">직원</button><button type="button" data-act="team-role" data-v="owner" aria-pressed="${ctx.ui.teamRole === 'owner'}">사장</button></div><button class="btn" data-act="team-add">더하기</button></div>
  </section>`}
  <section class="band">
    <h2>${web ? '데이터 · 되살리기' : '다시 해 보기'}</h2>
    <div class="pref-rows">
      <div class="pref"><div><p class="ob-t">가입 화면 다시 하기</p><p class="ob-sub">넣은 메뉴·영수증은 그대로 두고, 이름·지역·사업자 유형 질문만 다시 받습니다.</p></div><button class="btn" data-act="redo-start">다시 하기</button></div>
${web ? '' : `      <div class="pref"><div><p class="ob-t">${s.sample ? '예시 데이터 지우기' : '예시 가게 넣기'}</p><p class="ob-sub">${s.sample ? '예시 메뉴·재료·고정비만 지웁니다.' : '지금 데이터 위에 예시 메뉴·재료·고정비를 덮어씁니다.'}</p></div><button class="btn" data-act="${s.sample ? 'clear-sample' : 'load-sample'}">${s.sample ? '지우기' : '넣기'}</button></div>
      ${(() => { const j = aiJournal(ctx.state, ctx.today); const pct = (x) => (x === null ? '—' : `${Math.round(x * 100)}%`);
      return `<div class="pref col"><div><p class="ob-t">AI 참모 일지 <span class="muted small">최근 ${j.days}일 · 내용 없이 숫자만</span></p>
      <p class="ob-sub">보고 ${j.runs}번 · 알린 것 ${j.findings}개 · 틀림 표시 ${j.wrong}개 (${pct(j.wrongRate)}) · 도움됨 ${pct(j.helpfulRate)} · 안전 검사로 버린 AI 글 ${j.blocked}개</p>
      ${Object.keys(j.byAgent).length ? `<table class="pk-tab"><tr><th>에이전트</th><td class="small muted">실행 · 알림 · 틀림 · 시험 시작/안 함</td></tr>${Object.values(j.byAgent).map((a) => `<tr><th>${esc(a.name)}</th><td>${a.runs} · ${a.findings} · ${a.wrong} · ${a.tried}/${a.declined}</td></tr>`).join('')}</table>` : ''}
      ${Object.keys(j.byTask).length ? `<table class="pk-tab"><tr><th>AI 호출</th><td class="small muted">횟수 · 실패 · 평균 시간</td></tr>${Object.entries(j.byTask).map(([k, t]) => `<tr><th>${esc(k)}</th><td>${t.n} · ${t.failed} · ${t.n ? Math.round(t.ms / t.n) : 0}ms</td></tr>`).join('')}</table>` : '<p class="small muted">아직 AI 호출이 없어요.</p>'}
      </div></div>`; })()}
      <div class="pref"><div><p class="ob-t">가상 체험 (판매·데모용)</p><p class="ob-sub">앱 안 입구는 없앴어요. 주소 끝에 <b>#demo</b>를 붙여 열면 직원 8명 한식당의 하루를 13장면으로 봅니다. 저장되지 않아요.</p></div></div>
`}      <div class="pref"><div><p class="ob-t">백업에서 되살리기</p><p class="ob-sub">${web ? '서버가' : '공유 저장소는'} 매일 요일별 백업 7개를 남깁니다. 잘못 지워졌을 때 여기서 고릅니다.</p>
      ${ctx.ui.backups ? (ctx.ui.backups.length ? `<ul class="idl">${ctx.ui.backups.map((b, i) => `<li class="small">${esc(b.where)} · ${esc(b.savedAt.slice(0, 16).replace('T', ' '))} · 재료 ${b.state.ingredients.length} · 메뉴 ${b.state.menus.length} · 기록 ${b.state.events.length} <button class="btn small" data-act="bk-restore" data-i="${i}">되살리기</button></li>`).join('')}</ul>` : '<p class="small muted">아직 백업이 없습니다.</p>') : ''}</div>
      <button class="btn" data-act="bk-list">백업 보기</button></div>
${web ? '' : `      <div class="pref danger"><div><p class="ob-t">모두 지우고 처음부터</p><p class="ob-sub">모든 데이터(메뉴, 재료, 영수증, 일정 체크, 대화)를 지우고 가입 전으로 돌아갑니다. 공유 저장소의 기록도 지워지고 되돌릴 수 없습니다.</p></div><button class="btn ${armed ? 'danger-on' : 'danger'}" data-act="reset-all">${armed ? '한 번 더 누르면 지웁니다' : '모두 지우기'}</button></div>
`}    </div>
    ${web ? '<p class="note">가게를 통째로 지우려면 가게 → 내 데이터에서 해요.</p>' : '<p class="note">지우기 전에 남겨 두고 싶으면 먼저 "데이터 복사"를 누르세요.</p>'}
    <button class="btn ghost" data-act="copy-json">데이터 복사</button>
  </section>
  <section class="band more">
    ${acc('pf-about', '이 앱에 대해', `<p>Yolkly ${esc(APP_VERSION.split(' · ')[0])}</p><p class="note">저장 위치: ${esc(ctx.whereSaved)}</p>`)}
  </section>`;
}
