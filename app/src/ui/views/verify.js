// 검증부: 엔진 검사, 숫자 레지스트리(모든 입력 숫자의 출처), 사실 확인 대기열, AI 읽기 정확도.
import { esc, bang, acc, koDate, carousel } from '../dom.js';
import { formatEuro, formatPct, formatNum } from '../../core/money.js';
import { SOURCE_KINDS, latestPurchase } from '../../core/cost.js';
import { unitLabel, BASE_LABEL } from '../../core/units.js';
import { sourceStats } from '../../store/schema.js';
import { reviewQueue } from '../../rules/engine.js';
import { SOURCE_LIST, CHECKED as TAX_CHECKED } from '../../tax/facts.js';

const STATUS = { human: ['사람 확인 완료', 'ok'], official: ['공식 출처 · 사람 확인 전', ''], secondary: ['해설 자료만 · 확인 필요', 'warn'], unverified: ['출처 없음 · 화면에 숨김', 'warn'] };

// 화면에 쓰이는 모든 입력 숫자
export function numberRegistry(s) {
  const rows = [];
  for (const f of s.fixedCosts) rows.push({ what: `고정비 · ${f.name || '이름 없음'}`, value: formatEuro(f.monthlyCents) + ' / 월', source: f.source, date: '' });
  for (const i of s.ingredients) {
    const p = latestPurchase(i);
    if (p) rows.push({ what: `재료 가격 · ${i.name}`, value: `${formatNum(p.packQty, 2)} ${unitLabel(p.packUnit)} = ${formatEuro(p.grossCents)}`, source: p.source, date: p.date });
    else rows.push({ what: `재료 가격 · ${i.name}`, value: '없음', source: null, date: '' });
    for (const [u, v] of Object.entries(i.shopUnits)) rows.push({ what: `가게 단위 · ${i.name}`, value: `1 ${u} = ${formatNum(v.amount, 2)} ${BASE_LABEL[v.unit]}`, source: 'owner', date: '' });
  }
  for (const m of s.menus) rows.push({ what: `판매가 · ${m.name}`, value: formatEuro(m.priceCents), source: 'owner', date: m.updatedAt ? m.updatedAt.slice(0, 10) : '' });
  return rows;
}

export function verifyView(ctx) {
  const s = ctx.state;
  const ui = ctx.ui;
  const check = ctx.check;
  const st = sourceStats(s);
  const passN = check.results.filter((r) => r.pass).length;
  const bars = Object.entries(SOURCE_KINDS)
    .map(([k, v]) => {
      const n = st.counts[k];
      const w = st.total ? (n / st.total) * 100 : 0;
      return `<li><span class="bl">${v}</span><span class="bar"><i class="src-${k}" style="width:${w.toFixed(1)}%"></i></span><span class="bn">${n}</span></li>`;
    })
    .join('');

  const onlySoft = ui.verifyFilter === 'soft';
  const reg = numberRegistry(s).filter((r) => !onlySoft || r.source === 'estimate' || r.source === 'owner' || r.source === null);
  const regTable = reg.length
    ? `<table class="lines stack"><thead><tr><th>무엇</th><th class="n">값</th><th>출처</th></tr></thead><tbody>${reg
        .map((r) => `<tr><td>${esc(r.what)}${r.date ? ` <span class="muted">${esc(koDate(r.date, false))}</span>` : ''}</td><td class="n">${esc(r.value)}</td><td>${r.source ? `<span class="tag src-${r.source}">${esc(SOURCE_KINDS[r.source])}</span>` : '<span class="miss">없음</span>'}</td></tr>`)
        .join('')}</tbody></table>`
    : '<p class="note">해당하는 숫자가 없습니다.</p>';

  const q = reviewQueue(s);
  const pending = q.filter((x) => x.status !== 'human');
  const row = (x) => {
      const [label, cls] = STATUS[x.status];
      return `<li class="rv">
        <div class="has-tip"><p class="ob-t">${esc(x.rule.title)} <span class="tag ${cls}">${label}</span></p>${bang(`<p>${esc(x.rule.plain)}</p><ul class="srcl">${(x.rule.sources || []).map((src) => `<li><a href="${esc(src.url)}" target="_blank" rel="noopener">${esc(src.title)}</a>${src.official ? '' : ' <span class="tag">해설</span>'}</li>`).join('')}</ul>${x.rule.fine ? `<p><b>벌금 문구</b> ${esc(x.rule.fine.text)} (${esc(x.rule.fine.law)}) · ${esc(STATUS[x.rule.fine.status][0])}</p>` : ''}`, '출처 보기')}
        <p class="ob-sub">${esc(x.rule.scope)} · ${esc(x.rule.de)}${x.review ? ` · ${esc(x.review.by)} ${esc(x.review.at)} 확인` : ''}</p></div>
        ${x.status === 'human' ? `<button class="btn small ghost" data-act="unreview" data-id="${esc(x.rule.id)}">확인 취소</button>` : `<button class="btn small" data-act="review" data-id="${esc(x.rule.id)}">출처 읽고 맞음</button>`}
      </li>`;
    };
  // 확인 안 된 규칙은 한 장씩(플래시카드처럼), 확인된 것은 접어 둔다
  const todo = q.filter((x) => x.status !== 'human');
  const done = q.filter((x) => x.status === 'human');
  const reviewRows = (todo.length ? carousel('rv-car', todo.map((x) => row(x).replace('<li class="rv">', '<li class="rv rvcard">')), { label: '확인할 규칙' }) : '<p class="note">확인할 규칙이 없습니다.</p>')
    + (done.length ? acc('rv-done', `확인 끝난 규칙 <span class="muted">${done.length}</span>`, `<ul class="obs">${done.map(row).join('')}</ul>`) : '');

  const is = s.intake.stats;
  const acc1 = is.fields ? 1 - is.changed / is.fields : null;

  return `
  <section class="band">
    <div class="hero ${check.allPass ? 'ok' : 'bad'}"><p class="k">계산 엔진 검사</p><p class="big"><b>${passN}</b> / ${check.results.length} 통과</p><p class="lead">${check.allPass ? '손으로 계산한 답과 엔진의 답이 모두 같습니다.' : '틀린 검사가 있어 원가 숫자를 숨겼습니다.'}</p>
    ${acc('checks', '검사 목록', `<ul class="checks">${check.results.map((r) => `<li class="${r.pass ? 'ok' : 'no'}"><b>${r.pass ? '통과' : '실패'}</b> ${esc(r.id)} · ${esc(r.name)}${r.error ? ` <span class="miss">${esc(r.error)}</span>` : ''}</li>`).join('')}</ul>`, { cls: 'flat' })}</div>
  </section>
  <section class="band">
    <h2 class="has-tip">${ctx.ui.web ? '숫자는 어디서 왔나' : '숫자 레지스트리'} ${bang('화면에 쓰이는 모든 입력 숫자와 그 출처입니다. "추정"과 "사장님 말"이 30%를 넘으면 결과를 조심해서 읽어야 합니다.')}</h2>
    <ul class="bars">${bars}</ul>
    <p class="lead">추정 비율 <b>${st.estimateRatio === null ? '—' : formatPct(st.estimateRatio)}</b> <span class="muted">(목표 30% 이하)</span> · 대략으로 넣은 재료 ${st.rough}/${st.lines}줄</p>
    <div class="seg" role="group" aria-label="보기"><button type="button" data-act="vfilter" data-v="all" aria-pressed="${!onlySoft}">전체 ${numberRegistry(s).length}</button><button type="button" data-act="vfilter" data-v="soft" aria-pressed="${onlySoft}">추정·출처 없음만</button></div>
    ${acc('registry', '숫자 목록', regTable, { open: onlySoft })}
  </section>
  ${ctx.ui.web ? '' : `  <section class="band">
    <h2 class="has-tip">사실 확인 대기열 <span class="muted">${pending.length}건</span> ${bang('관청 의무·벌금·혜택 규칙입니다. 출처 링크를 직접 열어 내용이 맞으면 "출처 읽고 맞음"을 누르세요. 누가 언제 확인했는지 남습니다. 출처가 없는 규칙은 사장님 화면에 나오지 않습니다.')}</h2>
    <label class="field"><span>확인하는 사람</span><input class="in" id="rv-by" data-reviewer value="${esc(ui.reviewer || '')}" placeholder="예: 루크"></label>
    ${reviewRows}
  </section>`}
  <section class="band more">
    ${acc('ai-acc', `영수증 AI 읽기 정확도 <span class="muted">${acc1 === null ? '아직 없음' : formatPct(acc1)}</span>`, `<p>확인한 영수증 ${is.receipts}장 · 줄 ${is.lines}개 · AI가 읽은 칸 ${is.fields}개 중 사람이 고친 칸 ${is.changed}개.</p><p class="note">10장을 넘기 전에는 자동 저장을 켜지 않습니다.</p>`)}
    ${acc('srcs', `세금 일정의 근거 <span class="muted">확인일 ${TAX_CHECKED}</span>`, `<ul class="srcs">${SOURCE_LIST.map((x) => `<li><b>${esc(x.title)}</b><br><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.source)}</a></li>`).join('')}</ul>`)}
    ${acc('store', '저장 위치', `<p>${esc(ctx.whereSaved)}${s.updatedAt ? ` · 마지막 수정 ${esc(s.updatedAt.slice(0, 16).replace('T', ' '))} (UTC)` : ''}</p><p class="note">공유 저장소면 사장님과 루크가 같은 기록을 봅니다. 이 기기면 다른 기기에서는 보이지 않습니다.</p>`)}
    ${acc('io', '데이터 내보내기·가져오기', `<button class="btn" data-act="copy-json">전체 데이터 복사</button><label class="field"><span>가져올 데이터 붙여넣기</span><textarea class="in" id="import-box" rows="4" placeholder='{"v":1, ...}'></textarea></label><button class="btn ghost" data-act="import-json">가져오기 (지금 데이터를 바꿉니다)</button>`)}
  </section>`;
}
