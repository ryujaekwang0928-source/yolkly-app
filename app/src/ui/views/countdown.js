// [이번 달 손익분기 방어선] 카드 — 사장만. 숫자는 core/countdown.js 엔진 결과만 그린다.
import { esc } from '../dom.js';
import { formatEuro } from '../../core/money.js';
import { monthCountdown } from '../../core/countdown.js';

const eur0 = (c) => `€${Math.round(c / 100).toLocaleString('de-DE')}`;
// 누락 항목 → 1탭 이동 (설정 화면)
const FIX_LINK = {
  fixed: { to: 'fixed', label: '고정비 입력하기' },
  labor: { to: 'labor', label: '직원 시급·인건비 계수 입력하기' },
  shifts: { to: 'shifts', label: '근무 기록 확인하기' },
  closing: { to: 'closing', label: '마감 기록 보기' },
  menus: { to: 'menus', label: '메뉴 입력하기' },
};

export function headline(c) {
  if (c.status === 'no-target') return '방어선을 계산할 장부 기록이 아직 없어요';
  if (c.status === 'crossed') return `방어선 돌파! 예상 잉여 +${eur0(c.surplusCents)}`;
  if (c.status === 'month-over') return `이번 달 영업일 끝 · 방어선 ${c.progressPct}% · 부족 ${eur0(c.shortfallCents)}`;
  return `방어선 ${c.progressPct}% 달성 · 남은 영업일 ${c.remainingDays}일 · 일평균 ${eur0(c.dailyNeeded)} 필요`;
}

export function bepCard(ctx, { compact = false } = {}) {
  const s = ctx.state;
  if (s.profile.kind === 'home') return '';
  const c = monthCountdown(s, ctx.today);
  const pct = c.progressPct === null ? 0 : Math.max(0, Math.min(100, c.progressPct));
  const tone = c.status === 'crossed' ? 'bep-ok' : c.status === 'month-over' ? 'bep-bad' : 'bep-run';
  const p = c.parts;
  const links = [];
  const seen = new Set();
  for (const f of c.missingDataFlags) { const l = FIX_LINK[f.to]; if (l && !seen.has(l.to)) { seen.add(l.to); links.push(l); } }
  return `<section class="band bep-card ${tone}" aria-labelledby="bep-h">
    <h2 class="tb-h" id="bep-h">이번 달 손익분기 방어선</h2>
    <p class="bep-head"><b>${esc(headline(c))}</b></p>
    ${c.status === 'no-target' ? '' : `<div class="bep-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="방어선 달성률"><span style="width:${pct}%"></span></div>
    <p class="small bep-nums">매출 ${formatEuro(c.currentRevenue)} / 방어선 ${formatEuro(c.monthlyTarget)} <span class="muted">(세전)</span></p>`}
    ${compact ? '' : `<details class="bep-more"><summary class="small">어떻게 계산했나</summary><ul class="small bep-parts">
      <li>월 고정비 ${formatEuro(p.fixedCents)}</li>
      <li>이번 달 매입 ${formatEuro(p.purchasesCents)} <span class="muted">(${c.vatMode === 'klein' ? '총액' : '세전'} · Pfand 제외 · 취소 반영 · ${p.purchaseCount}건)</span></li>
      <li>이번 달 인건비 ${formatEuro(p.laborCents)} <span class="muted">(끝난 근무 ${String(p.laborHours).replace('.', ',')}시간 × 시급 × ${String(p.laborFactor).replace('.', ',')}, 사장 근무 제외)</span></li>
      <li>마감 매출 ${c.closedDays}일 ${formatEuro(c.currentRevenueGross)} → 세전 ${formatEuro(c.currentRevenue)}${c.vatMode === 'klein' ? '' : ` <span class="muted">(매출 부가세 ${String(Math.round(c.salesVatRate * 1000) / 10).replace('.', ',')}%)</span>`}</li>
      <li>남은 영업일: 한 달 ${c.openDays}일 기준 비례 · 일평균 필요액은 세금 포함(Z-Bon 기준)</li>
      <li class="muted">앞으로 들어올 매입·인건비는 아직 넣지 않았어요. 월말이 가까울수록 정확해져요.</li></ul></details>`}
    ${c.missingDataFlags.length ? `<div class="bep-miss"><p class="small warn-t"><b>미입력 항목 있음 (확인 필요)</b></p><ul class="small">${c.missingDataFlags.map((f) => `<li>${esc(f.text)}</li>`).join('')}</ul>
      <div class="row-actions">${links.map((l) => `<button type="button" class="btn small ghost" data-act="bep-fix" data-to="${l.to}">${esc(l.label)}</button>`).join('')}</div></div>` : ''}
    <p class="small muted">${esc(c.disclaimer)} · 은행·세금 납부와 연결되지 않아요.</p>
  </section>`;
}
