// 영수증 입수: 사진 → AI 읽기 → 확인 대기열 → 사람이 줄마다 확인한 것만 저장.
import { esc, bang, acc, koDate } from '../dom.js';
import { icon } from '../icons.js';
import { formatEuro } from '../../core/money.js';
import { STD_UNITS } from '../../core/units.js';
import { reconcile, lineProblems } from '../../intake/receipt.js';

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
    ${u.size ? `<p class="rl-warn">AI가 확실하지 않은 칸: ${[...u].map((f) => FIELD_KO[f] || f).join(', ')}</p>` : ''}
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
  return `<div class="rcpt" data-rd="${esc(d.id)}">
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
  const top = busy
    ? `<div class="hero"><p class="k">영수증 읽는 중</p><p class="big">${esc(busy.text || '읽는 중…')}</p><p class="lead">보통 30초~1분 걸립니다.</p><button class="btn ghost" data-act="ai-stop">멈추기</button></div>`
    : `<div class="hero intake">
        <div class="k has-tip">납품 영수증 사진 ${bang('AI가 품목·양·금액을 읽어 확인 대기열에 올립니다. 사람이 줄마다 확인해야만 재료 가격으로 저장됩니다. 숫자는 영수증에 적힌 그대로 옮기고, 확실하지 않은 칸은 노랗게 표시합니다.')}</div>
        ${canAI ? `<label class="cam-btn">${icon('camera')}<span>영수증 찍기</span><input type="file" id="rc-file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden></label>` : `<div class="cam-btn off" aria-disabled="true">${icon('camera')}<span>영수증 찍기</span></div><p class="lead">이 화면에서는 AI 사진 읽기를 쓸 수 없습니다. 아티팩트로 열면 됩니다. 직접 입력은 여기서도 됩니다.</p>`}
        <button class="btn ghost" data-act="rc-manual">직접 입력</button>
        <p class="note">사진은 저장하지 않습니다. 영수증 원본 보관은 이 앱이 대신하지 않으니 따로 보관하세요.</p>
      </div>`;
  const list = q.length
    ? q.map((d, i) => acc(`rc:${d.id}`, `<span>${esc(d.supplier || (d.source === 'ai' ? 'AI가 읽은 영수증' : '직접 입력'))}</span><span class="muted">${d.date ? koDate(d.date, false) : ''} · ${d.lines.length}줄</span>`, draftHtml(d, ings), { open: i === 0 })).join('')
    : '<p class="note">확인을 기다리는 영수증이 없습니다.</p>';
  return `<section class="band">${top}</section>
  <section class="band"><h2>확인 대기열 <span class="muted">${q.length}</span></h2>${list}</section>`;
}
