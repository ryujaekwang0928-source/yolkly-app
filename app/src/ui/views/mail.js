// 가게 전용 증빙 이메일 수신함 — 화면
// - 주소 카드는 서버에 수신 도메인(INVOICE_EMAIL_DOMAIN)이 있을 때만 보인다. 없으면 아무것도 약속하지 않는다.
// - 승인 탭: 이메일로 온 인보이스 초안 카드에 '출처: 이메일 자동 수신 (보낸 주소)' 배지. 준비된 것은 [장부 반영] 1탭.
import { esc } from '../dom.js';
import { lineProblems } from '../../intake/receipt.js';

const STATUS_KO = { ok: '정리됨', duplicate: '이미 받은 파일', kept: '원본만 보관', skipped: '받을 첨부 없음', 'no-attachment': '첨부 없음', unreadable: '읽을 수 없음', 'no-owner': '사장 없음' };
const FLAG_MAIL = { 'price-jump': '단가 급등', 'cost-ratio-high': '원가율 경고선 넘음', 'totals-mismatch': '합계가 안 맞음' };

export function mailCard(ctx) {
  const m = ctx.ui.mail;
  if (!m || m.enabled !== true || !m.address) return '';
  const log = (m.log || []).slice(0, 5);
  return `<section class="band ml-card" aria-labelledby="ml-h">
    <h2 class="tb-h" id="ml-h">📮 자동 증빙 수신 주소</h2>
    <p class="small">거래처(Metro·도매상 등)의 인보이스 받는 이메일을 이 주소로 바꾸거나, 이 주소로 전달해 두세요. XRechnung·ZUGFeRD는 AI 없이 바로 읽고, 원본은 10년 보관해요. 결제는 하지 않아요.</p>
    <div class="ml-addr"><code id="ml-address">${esc(m.address)}</code><button type="button" class="btn small primary" data-act="mail-copy">복사</button></div>
    <p class="small muted">받는 파일: XML · PDF · JPG · PNG (각 1,4MB 이하) · 하루 40통까지 · 메일 본문은 저장하지 않아요.</p>
    ${log.length ? `<ul class="ml-log">${log.map((x) => `<li><span class="small">${esc(x.at.slice(5, 16).replace('T', ' '))}</span> <span>${esc(x.sender)}</span> <span class="stag ${x.status === 'ok' ? 'st-done' : x.status === 'duplicate' ? 'st-idle' : 'st-soon'}">${esc(STATUS_KO[x.status] || x.status)}</span>${x.detail && x.detail.flags && x.detail.flags.length ? ` <span class="small warn-t">${esc(x.detail.flags.map((f) => FLAG_MAIL[f] || f).join(' · '))}</span>` : ''}</li>`).join('')}</ul>` : '<p class="small muted">아직 받은 메일이 없어요.</p>'}
    ${ctx.ui.mailRotate ? `<div class="ml-rot"><p class="small"><b>새 주소를 받으면 지금 주소는 바로 꺼져요.</b> 거래처에 새 주소를 다시 알려야 해요. 스팸이 오거나 주소가 새었을 때만 쓰세요.</p><div class="row-actions"><button type="button" class="btn small primary" data-act="mail-rotate-go">새 주소 받기</button><button type="button" class="btn small ghost" data-act="mail-rotate" data-v="">그만</button></div></div>` : '<p><button type="button" class="btn small ghost" data-act="mail-rotate" data-v="1">새 주소 받기…</button></p>'}
  </section>`;
}

// 반영할 준비가 됐나: 사람이 읽어야 하는 것(원본만)·크레딧 노트·합계 불일치·빈 칸이 없으면
export function mailDraftReady(d) {
  if (!d.mail || d.mail.manual) return false;
  if (!d.doc || !d.doc.ok || d.doc.credit) return false;
  const used = (d.lines || []).filter((l) => l.include);
  return used.length > 0 && used.every((l) => !lineProblems(l).length);
}

export function mailApprovalItems(ctx) {
  const s = ctx.state;
  return (s.intake.queue || []).filter((d) => d.mail).map((d) => {
    const ready = mailDraftReady(d);
    const flags = (d.mail.flags || []).map((f) => FLAG_MAIL[f] || f);
    const title = d.mail.manual ? `원본 확인: ${d.evidence ? d.evidence.name : '첨부'}` : `인보이스 · ${d.supplier || '거래처'}${d.total ? ` · €${d.total}` : ''}`;
    return { key: `mail:${d.id}`, kind: '영수증', days: 1, title, flag: !ready || flags.length > 0,
      html: `<p class="ap-k">구입 증빙 · <span class="ml-badge">출처: 이메일 자동 수신 (${esc(d.mail.from || '알 수 없음')})</span></p>
        <h3 class="ap-t">${esc(title)}</h3>
        <p class="ap-why">${d.mail.manual ? '전자 인보이스가 아니어서 사람이 읽어야 해요. 원본은 증빙으로 보관했어요.' : `${(d.lines || []).filter((l) => l.include).length}줄${d.doc && d.doc.invoiceNo ? ` · Nr. ${esc(d.doc.invoiceNo)}` : ''}${d.date ? ` · ${esc(d.date)}` : ''} · 원본 보관됨`}</p>
        ${flags.length ? `<p class="ap-why warn-t">엔진 검산: ${flags.map(esc).join(' · ')}</p>` : d.mail.manual ? '' : '<p class="ap-why">엔진 검산 통과</p>'}
        <div class="row-actions">${ready ? `<button type="button" class="btn primary" data-act="mail-apply" data-id="${esc(d.id)}">장부 반영</button>` : ''}<a class="btn ${ready ? 'ghost' : 'primary'}" href="#intake">${ready ? '줄마다 보기' : '확인하러 가기'}</a></div>` };
  });
}

export function proposalSourceBadge(p) {
  return p.source === 'email' ? ` · <span class="ml-badge">출처: 이메일 자동 수신${p.sender ? ` (${esc(p.sender)})` : ''}</span>` : '';
}
