// 영수증 입수: 사진 → AI 읽기 → 확인 대기열 → 사람이 줄마다 확인한 것만 저장.
import { esc, bang, acc, koDate } from '../dom.js';
import { icon } from '../icons.js';
import { formatEuro } from '../../core/money.js';
import { STD_UNITS } from '../../core/units.js';
import { reconcile, lineProblems } from '../../intake/receipt.js';
import { evidenceHref } from '../../store/api.js';

const FIELD_KO = { name: '이름', amount: '양', unit: '단위', gross: '금액', vatRate: '세율' };

function lineRow(d, l, ings) {
  const u = new Set(l.uncertain);
  const warn = (f) => (u.has(f) ? ' unsure' : '');
  const probs = lineProblems(l);
  const opts = `<option value="">${l.newName ? '새 재료' : '어느 재료인가요?'}</option>${ings.map((i) => `<option value="${esc(i.id)}"${i.id === l.ingredientId ? ' selected' : ''}>${esc(i.name)}</option>`).join('')}<option value="__new"${!l.ingredientId && l.newName ? ' selected' : ''}>+ 새 재료로</option>`;
  return `<li class="rl${l.include ? '' : ' off'}" data-rl="${esc(l.id)}" data-rd="${esc(d.id)}">
    <div class="rl-top">
      <label class="chk"><input type="checkbox" id="rl-${esc(l.id)}-inc" data-rf="include"${l.include ? ' checked' : ''}> 저장</label>
      <input class="in${warn('name')}" id="rl-${esc(l.id)}-name" data-rf="name" value="${esc(l.name)}" placeholder="영수증의 품목 이름" aria-label="품목 이름">
      <button type="button" class="icon-btn" data-act="rl-del" aria-label="이 줄 지우기">${icon('x')}</button>
    </div>
    <div class="rl-grid">
      <label><span>양</span><input class="in num${warn('amount')}" id="rl-${esc(l.id)}-amount" data-rf="amount" inputmode="decimal" value="${esc(l.amount)}"></label>
      <label><span>단위</span><select class="in${warn('unit')}" id="rl-${esc(l.id)}-unit" data-rf="unit">${Object.keys(STD_UNITS).map((k) => `<option value="${k}"${k === l.unit ? ' selected' : ''}>${STD_UNITS[k].label}</option>`).join('')}</select></label>
      <label><span>금액 €</span><input class="in num${warn('gross')}" id="rl-${esc(l.id)}-gross" data-rf="gross" inputmode="decimal" value="${esc(l.gross)}"></label>
      <label><span>세율</span><select class="in${warn('vatRate')}" id="rl-${esc(l.id)}-vat" data-rf="vatRate"><option value="0.07"${l.vatRate === 0.07 ? ' selected' : ''}>7%</option><option value="0.19"${l.vatRate === 0.19 ? ' selected' : ''}>19%</option></select></label>
    </div>
    <div class="rl-map">
      <select class="in" id="rl-${esc(l.id)}-ing" data-rf="ingredientId" aria-label="어느 재료인지">${opts}</select>
      ${!l.ingredientId ? `<input class="in" id="rl-${esc(l.id)}-new" data-rf="newName" value="${esc(l.newName)}" placeholder="새 재료 이름 (예: 쌀)" aria-label="새 재료 이름">` : ''}
    </div>
    ${l.articleId || l.remembered ? `<p class="rl-src muted small">${l.articleId ? `품번 ${esc(l.articleId)}` : ''}${l.remembered ? ' · 지난번 맞춘 재료로 자동 연결' : ''}</p>` : ''}
    ${l.extra ? '<p class="rl-src muted small">문서 전체에 붙은 금액이에요. 재료가 아니라 기본으로 저장하지 않아요.</p>' : ''}
    ${u.size ? `<p class="rl-warn">${d.source === 'einvoice' ? '한 번 봐 주세요' : 'AI가 확실하지 않은 칸'}: ${[...u].map((f) => (d.source === 'einvoice' && f === 'amount' ? '양 (품목 이름의 포장 크기로 계산)' : FIELD_KO[f] || f)).join(', ')}</p>` : ''}
    ${l.include && probs.length ? `<p class="rl-need">채워야 할 것: ${probs.join(', ')}</p>` : ''}
  </li>`;
}

function draftHtml(d, ings) {
  const r = reconcile(d);
  const blocked = d.lines.some((l) => lineProblems(l).length);
  const inc = d.lines.filter((l) => l.include).length;
  let check;
  if (r.totalCents === null) check = `<div class="banner">영수증 합계를 넣으면 줄 합계(${formatEuro(r.sumCents)})와 맞는지 검산합니다.</div>`;
  else if (r.match) check = `<div class="banner ok">줄 합계 ${formatEuro(r.sumCents)} = 영수증 합계 ${formatEuro(r.totalCents)}. 맞습니다.</div>`;
  else check = `<div class="banner bad">줄 합계 ${formatEuro(r.sumCents)}, 영수증 합계 ${formatEuro(r.totalCents)}. ${r.partial ? '저장하지 않는 줄이 있어 다를 수 있습니다.' : `차이 ${formatEuro(r.diffCents)}. 빠진 줄이나 잘못 읽은 금액이 있는지 보세요.`}</div>`;
  const doc = d.doc;
  const docInfo = doc ? `<div class="ei-doc">
      <p class="small"><b>${doc.format === 'UBL' ? 'XRechnung' : 'ZUGFeRD·XRechnung'}</b> · 번호 ${esc(doc.invoiceNo || '없음')}${doc.vatId ? ` · ${esc(doc.vatId)}` : ''}</p>
      ${doc.ok ? `<div class="banner ok">거래처 문서 안의 합계가 서로 맞아요: 세전 ${formatEuro(doc.netCents)} + 세금 ${formatEuro(doc.taxCents)} = ${formatEuro(doc.grossCents)}${(doc.taxes || []).length ? ` (${doc.taxes.map((t) => `${Math.round(t.rate * 100)}% 세금 ${formatEuro(t.tax)}`).join(' · ')})` : ''}</div>`
    : `<div class="banner bad">거래처 문서 안의 숫자가 서로 맞지 않아요: ${(doc.problems || []).map(esc).join(' · ')}. 거래처에 확인하세요.</div>`}
      <p class="small ${d.evidence ? 'muted' : 'warn-t'}">${d.evidence ? `원본 보관됨 · 지문 ${esc(d.evidence.sha.slice(0, 12))}…` : '원본이 보관되지 않았어요. 같은 파일을 한 번 더 올리면 이 인보이스에 붙어요.'}</p>
    </div>` : '';
  return `<div class="rcpt" data-rd="${esc(d.id)}">
    ${docInfo}
    <div class="rc-head">
      <label class="field"><span>공급업체</span><input class="in" id="rc-${esc(d.id)}-sup" data-rh="supplier" value="${esc(d.supplier)}"></label>
      <label class="field"><span>날짜</span><input class="in" type="date" id="rc-${esc(d.id)}-date" data-rh="date" value="${esc(d.date)}"></label>
      <label class="field"><span>영수증 합계 €</span><input class="in num" id="rc-${esc(d.id)}-total" data-rh="total" inputmode="decimal" value="${esc(d.total)}"></label>
    </div>
    ${check}
    <ul class="rls">${d.lines.map((l) => lineRow(d, l, ings)).join('')}</ul>
    <div class="row-actions"><button class="btn ghost" data-act="rl-add" data-rd="${esc(d.id)}">${icon('plus')}줄 추가</button><button class="btn primary" data-act="rc-save" data-rd="${esc(d.id)}"${blocked || !inc ? ' disabled' : ''}>확인한 ${inc}줄 저장</button><button class="link" data-act="rc-drop" data-rd="${esc(d.id)}">버리기</button></div>
    ${blocked ? '<p class="note">빨간 줄을 채우거나 "저장"을 끄면 저장할 수 있습니다.</p>' : ''}
  </div>`;
}

export function intakeView(ctx) {
  const s = ctx.state;
  const busy = ctx.ui.intakeBusy;
  const canAI = ctx.aiImages;
  const q = s.intake.queue;
  const ings = [...s.ingredients].sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  const web = ctx.ui.web;
  const owner = !web || web.role === 'owner';
  const top = busy
    ? `<div class="hero"><p class="k">읽는 중</p><p class="big">${esc(busy.text || '읽는 중…')}</p>${busy.noStop ? '' : `<p class="lead">보통 30초~1분 걸립니다.</p><button class="btn ghost" data-act="ai-stop">멈추기</button>`}</div>`
    : `<div class="hero intake drop-zone">
        <div class="k has-tip">거래처 인보이스 ${bang('XRechnung·ZUGFeRD 파일(XML 또는 PDF)은 AI 없이 파일에 적힌 숫자 그대로 읽어요. 거래처 문서 안의 합계가 서로 맞는지 먼저 검산하고, 사람이 줄마다 확인한 것만 재료 가격으로 저장해요.')}</div>
        ${owner ? `<label class="cam-btn">${icon('intake')}<span>인보이스 파일 올리기</span><input type="file" id="ei-file" accept=".xml,.pdf,application/xml,text/xml,application/pdf" multiple hidden></label>
        <p class="drop-hint muted small">파일을 여기로 끌어다 놓아도 돼요 · XML·PDF, 여러 개 한 번에</p>` : ''}
        ${canAI ? `<label class="btn ghost">${icon('camera')}종이 영수증 찍기<input type="file" id="rc-file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden></label>` : ''}
        <button class="btn ghost" data-act="rc-manual">직접 입력</button>
        <p class="note">${web && owner ? '올린 원본은 고칠 수 없게 10년 보관하고, 재료 가격 기록에 원본의 지문(SHA-256)이 함께 남아요.' : '체험 화면이라 원본 파일은 보관하지 않아요.'}</p>
      </div>`;
  const list = q.length
    ? q.map((d, i) => acc(`rc:${d.id}`, `<span>${esc(d.supplier || (d.source === 'ai' ? 'AI가 읽은 영수증' : '직접 입력'))}</span><span class="muted">${d.date ? koDate(d.date, false) : ''} · ${d.lines.length}줄</span>`, draftHtml(d, ings), { open: i === 0 })).join('')
    : '<p class="note">확인을 기다리는 영수증이 없습니다.</p>';
  return `<section class="band">${top}</section>
  <section class="band"><h2>확인 대기열 <span class="muted">${q.length}</span></h2>${list}</section>
  ${web && owner ? evidenceBlock(ctx) : ''}`;
}

// 보관한 원본: 언제·어느 거래처·문서 번호. 누르면 원본 그대로 내려받는다.
function evidenceBlock(ctx) {
  const ev = ctx.ui.evidence;
  const shopId = ctx.ui.web.shopId;
  let body;
  if (!ev) body = '<p class="note">불러오는 중…</p>';
  else if (ev.failed) body = '<p class="note">목록을 불러오지 못했어요. 화면을 다시 열어 주세요.</p>';
  else if (!ev.items.length) body = '<p class="note">아직 보관한 원본이 없어요.</p>';
  else {
    const kb = (n) => (n >= 1024 * 1024 ? `${(n / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
    body = `<ul class="ev-list">${ev.items.slice(0, 30).map((x) => `<li><a href="${evidenceHref(shopId, x.id)}" download>
      <span class="ev-t">${esc(x.seller || x.name)}</span>
      <span class="muted small">${x.docDate ? koDate(x.docDate, false) : koDate(x.createdAt.slice(0, 10), false)}${x.invoiceNo ? ` · ${esc(x.invoiceNo)}` : ''} · ${x.mime === 'application/pdf' ? 'PDF' : x.mime === 'application/xml' ? 'XML' : '사진'} ${kb(x.bytes)}</span></a></li>`).join('')}</ul>
      ${ev.items.length > 30 ? `<p class="note">최근 30개만 보여요 (전체 ${ev.items.length}개).</p>` : ''}`;
  }
  return `<section class="band"><h2>보관한 원본 <span class="muted">${ev && ev.items ? ev.items.length : ''}</span></h2>
    <p class="muted small">올린 해가 끝난 뒤 10년 동안 보관해요. 가게를 지우면 함께 지워지니 그 전에 내려받아 두세요.</p>${body}</section>`;
}
