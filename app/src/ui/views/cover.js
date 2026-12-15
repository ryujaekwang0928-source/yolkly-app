// 긴급 대타 1탭 해결사 — 화면
// 사장: 빈 근무 → [긴급 대타 찾기] → 엔진이 거른 후보 미리보기(빠진 사람은 이유만) → [N명에게 급하게 묻기] → 응답 오면 [승인]
// 직원: "오늘 16:00~22:00 대타 가능하신가요?" + [가능해요] [어려워요] 두 버튼만. 누가·왜 빠졌는지는 없다.
// 숫자는 shifts/plan.js(엔진)가 센다. 급여 계산·송금은 없다.
import { esc } from '../dom.js';
import { T } from '../i18n.js';
import { coverCandidates, openCoverFor, coverTally, coverForMe, laborRules, LAW, COVER_RULE, REASON, memberName, DOW_KO, dow } from '../../shifts/plan.js';

const addDay = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export function dayWord(day, today) {
  if (day === today) return T('오늘', 'heute');
  if (day === addDay(today, 1)) return T('내일', 'morgen');
  return T(`${Number(day.slice(5, 7))}월 ${Number(day.slice(8))}일(${DOW_KO[dow(day)]})`, `${day.slice(8)}.${day.slice(5, 7)}.`);
}
// WhatsApp 공유 버튼 두 개 (한국어·독일어 문구). 문구에는 날짜·시간·링크만 (shifts/share.js)
const waButtons = (slotId) => `<span class="cv-wa"><button type="button" class="btn small" data-act="cv-wa" data-slot="${esc(slotId)}" data-lang="ko">WhatsApp으로 공유</button><button type="button" class="btn small ghost" data-act="cv-wa" data-slot="${esc(slotId)}" data-lang="de" aria-label="WhatsApp (Deutsch)">DE</button></span>`;
const RULE_DE = { leave: 'Urlaub', avail: 'nicht verfügbar', busy: 'schon eingeteilt', rest: 'Ruhezeit', day: 'Tageshöchstzeit', minijob: 'Minijob-Grenze' };

// ── 사장: 빈 근무마다 긴급 대타 카드 ──
export function coverOwnerHtml(ctx) {
  const s = ctx.state;
  const open = (s.shiftPlan.slots || []).filter((x) => x.open && x.day >= ctx.today && x.day <= addDay(ctx.today, 13)).sort((a, b) => a.day.localeCompare(b.day) || a.start.localeCompare(b.start));
  if (!open.length) return '';
  const R = laborRules(s, ctx.today);
  return `<section class="band cv-band" aria-labelledby="cv-h"><h2 class="tb-h" id="cv-h">🚨 긴급 대타 <span class="muted small">빈 근무 ${open.length}</span></h2>
    ${R.stale ? `<p class="small"><span class="stag st-late">!</span> ${R.year}년 미니잡·최저임금 기준값이 아직 없어 ${R.lawYear}년 값으로 셉니다. 아래 '근로시간·미니잡 기준'에서 확인해 주세요.</p>` : ''}
    ${open.map((slot) => slotCard(ctx, slot)).join('')}</section>`;
}

function slotCard(ctx, slot) {
  const s = ctx.state;
  const sw = (s.swaps || []).find((w) => w.slotId === slot.id && w.kind === 'sick' && ['asked', 'accepted'].includes(w.status));
  const head = `<p class="cv-when"><b>${esc(dayWord(slot.day, ctx.today))} ${esc(slot.start)}–${esc(slot.end)}</b> · 빈 근무${sw ? ` <span class="muted small">(결근: ${esc(memberName(s, sw.from))} · ${esc(REASON[sw.reason] || '사유 없음')} — 사장님만 보는 정보)</span>` : ''}</p>`;
  const req = openCoverFor(s, slot.id);
  if (req) {
    const t = coverTally(req);
    const avail = req.targetMemberKeys.filter((k) => req.responses[k] === 'available');
    return `<div class="sh-card cv-card">${head}
      <p class="small"><span class="stag st-doing">● 물어봤어요</span> 가능 ${t.available} · 어려움 ${t.declined} · 아직 ${t.waiting}</p>
      ${avail.length ? `<ul class="cv-ok">${avail.map((k) => `<li><span>${esc(memberName(s, k))} <span class="muted small">가능해요</span></span><button type="button" class="btn small primary" data-act="cv-approve" data-id="${esc(req.id)}" data-m="${esc(k)}">승인</button></li>`).join('')}</ul>` : '<p class="small muted">답을 기다리는 중이에요. 가능하다는 답이 오면 알림이 가요.</p>'}
      <div class="row-actions">${waButtons(slot.id)}<button type="button" class="btn small ghost" data-act="cv-close" data-id="${esc(req.id)}">요청 닫기</button></div>
      <p class="small muted">WhatsApp 문구에는 날짜·시간·링크만 들어가요. 링크로 답할 수 있는 사람은 위 ${req.targetMemberKeys.length}명이에요.</p></div>`;
  }
  if (ctx.ui.coverPreview !== slot.id) {
    return `<div class="sh-card cv-card">${head}<div class="row-actions"><button type="button" class="btn primary" data-act="cv-preview" data-slot="${esc(slot.id)}">🚨 긴급 대타 찾기</button></div></div>`;
  }
  const cand = coverCandidates(s, slot, { now: ctx.nowIso || new Date().toISOString() });
  const ok = cand.filter((c) => c.ok);
  const no = cand.filter((c) => !c.ok);
  const month = (c) => (c.month ? ` <span class="muted small">이달 ${String(Math.round(c.month.total * 10) / 10).replace('.', ',')}시간 · 상한 약 ${Math.floor(c.month.capH)}시간</span>` : '');
  return `<div class="sh-card cv-card">${head}
    <p class="ap-k">물어볼 사람 ${ok.length}</p>
    ${ok.length ? `<ul class="cv-list">${ok.map((c) => `<li><b>${esc(c.name)}</b>${c.minijob ? ' <small class="muted">미니잡</small>' : ''}${month(c)}${c.warns.map((w) => `<br><span class="small"><span class="stag st-soon">!</span> ${esc(w.text)}</span>`).join('')}</li>`).join('')}</ul>` : '<p class="small">지금 규칙 안에서 맡을 수 있는 사람이 없어요. 아래 이유를 보고 근무표에서 직접 정하세요.</p>'}
    ${no.length ? `<details class="cv-no"><summary class="small">빠진 사람 ${no.length} · 이유 보기</summary><ul class="cv-list">${no.map((c) => `<li><b>${esc(c.name)}</b> <span class="small">${c.blocks.map((b) => `<span class="stag st-late">${esc(COVER_RULE[b.rule])}</span> ${esc(b.text)}`).join(' · ')}</span></li>`).join('')}</ul></details>` : ''}
    <p class="small muted">알림에는 날짜와 시간만 가요. 누가·왜 빠졌는지는 직원에게 보이지 않아요.</p>
    <div class="row-actions"><button type="button" class="btn primary" data-act="cv-send" data-slot="${esc(slot.id)}" ${ok.length ? '' : 'disabled'}>${ok.length}명에게 급하게 묻기</button>${ok.length ? waButtons(slot.id) : ''}<button type="button" class="btn ghost" data-act="cv-preview" data-slot="">닫기</button></div>
    ${ok.length ? '<p class="small muted">WhatsApp으로 공유해도 요청은 같은 사람들에게 열려요. 문구에는 날짜·시간·링크만 들어가요.</p>' : ''}</div>`;
}

// 승인 탭 '팀이 기다려요': 가능하다는 답이 온 대타
export function coverApprovalItems(ctx) {
  const s = ctx.state;
  return (s.coverRequests || []).filter((c) => c.status === 'open' && c.day >= ctx.today && Object.values(c.responses).includes('available')).map((c) => {
    const avail = c.targetMemberKeys.filter((k) => c.responses[k] === 'available');
    return { key: `cover:${c.id}`, kind: '근무', days: c.day === ctx.today ? 0 : 1, title: `대타 가능 ${avail.length}명`,
      html: `<p class="ap-k">긴급 대타 · ${esc(dayWord(c.day, ctx.today))} ${esc(c.start)}–${esc(c.end)}</p><h3 class="ap-t">${avail.map((k) => esc(memberName(s, k))).join(', ')} 님이 가능해요</h3>
        <p class="ap-why">승인하면 그 근무가 이 사람에게 넘어가고, 다른 대타 요청은 닫혀요. 승인하는 순간 휴식시간·미니잡 상한을 다시 확인해요.</p>
        <div class="row-actions">${avail.map((k) => `<button type="button" class="btn primary" data-act="cv-approve" data-id="${esc(c.id)}" data-m="${esc(k)}">${esc(memberName(s, k))} 승인</button>`).join('')}</div>` };
  });
}

// ── 직원: 1탭 응답 카드 (이름·사유 없음) ──
export function coverStaffHtml(ctx, me) {
  const list = coverForMe(ctx.state, me, ctx.today);
  if (!list.length) return '';
  return list.map((c) => {
    const when = `${dayWord(c.day, ctx.today)} ${c.start}~${c.end}`;
    if (c.approvedKey === me) return `<section class="band cv-staff done"><p class="ap-k">✓ ${T('대타 확정', 'Bestätigt')}</p><p><b>${esc(when)}</b> ${T('근무가 내 근무표에 들어갔어요. 고마워요!', 'ist jetzt in deinem Plan. Danke!')}</p><a class="btn small" href="#shifts">${T('근무표 보기', 'Schichtplan')}</a></section>`;
    const mine = (c.responses || {})[me] || '';
    return `<section class="band cv-staff" aria-label="${T('긴급 대타 요청', 'Dringende Vertretung')}"><p class="ap-k">🚨 ${T('긴급 대타', 'Dringend')}</p>
      <h2 class="cv-q">${esc(T(`${when} 대타 가능하신가요?`, `${when}: Kannst du einspringen?`))}</h2>
      ${mine ? `<p class="small">${T(mine === 'available' ? '“가능해요”라고 답했어요. 사장님이 정하면 알려 드려요.' : '“어려워요”라고 답했어요. 괜찮아요.', mine === 'available' ? 'Du hast „Ja“ gesagt. Du bekommst Bescheid.' : 'Du hast „Nein“ gesagt. Kein Problem.')}</p>` : ''}
      <div class="row-actions cv-two"><button type="button" class="btn ${mine === 'available' ? 'primary' : ''} big" data-act="cv-answer" data-id="${esc(c.id)}" data-v="available" aria-pressed="${mine === 'available'}">${T('가능해요', 'Ja, kann ich')}</button><button type="button" class="btn ${mine === 'declined' ? 'primary' : 'ghost'} big" data-act="cv-answer" data-id="${esc(c.id)}" data-v="declined" aria-pressed="${mine === 'declined'}">${T('어려워요', 'Leider nicht')}</button></div></section>`;
  }).join('');
}

// ── 사장: 근로시간·미니잡 기준 (연도별 기본값 + 가게가 바꾼 값 + 출처·확인 날짜) ──
export function laborSettingsHtml(ctx) {
  const s = ctx.state;
  const R = laborRules(s, ctx.today);
  const o = s.settings.labor || {};
  const mj = (s.team || []).filter((m) => m.role !== 'owner'); // 직원 모두 (미니잡 상한 + 손익분기 인건비)
  const f = (k, label, step, unit, val) => `<label class="field fl3-num"><span>${label}</span><input class="in" type="number" inputmode="decimal" step="${step}" data-labor="${k}" value="${typeof o[k] === 'number' ? o[k] : ''}" placeholder="${val}"><i>${unit}</i></label>`;
  return `<details class="band cv-law" id="labor-settings"${ctx.ui.laborOpen ? ' open' : ''}><summary class="tb-h">근로시간·시급·인건비 기준 <span class="muted small">${R.lawYear}년 값 · 확인 ${esc(LAW.checkedAt)}</span></summary>
    <p class="small">대타 후보를 거를 때 쓰는 기준이에요. 비워 두면 ${R.lawYear}년 기본값을 써요. 앱은 법을 판단하지 않고, 넘을 것 같은 사람을 미리 보여 줄 뿐이에요.</p>
    <div class="fl3-dims">${f('restH', '근무 사이 휴식', '0.5', '시간', R.restH)}${f('dayMaxH', '하루 최대', '0.5', '시간', R.dayMaxH)}${f('minijobEur', '미니잡 월 상한', '1', '€', R.minijobEur)}${f('wageEur', '기본 시급', '0.01', '€/시간', R.wageEur)}${f('costFactor', '인건비 계수', '0.01', '× 시급', 1)}</div>
    <p class="small muted">인건비 계수: 시급에 곱해 사장이 실제로 내는 돈을 셈해요 (사장 부담 사회보험·Minijob 부담금 등). 예: 일반 직원 약 1,2 · 미니잡 약 1,3. 정확한 값은 세무사에게 확인하세요. 손익분기 방어선에만 써요.</p>
    ${mj.length ? `<p class="ap-k">직원 시급 <span class="muted small">(미니잡 상한·손익분기 인건비 계산 · 비우면 기본 시급)</span></p><div class="fl3-dims">${mj.map((m) => `<label class="field fl3-num"><span>${esc(m.name)}</span><input class="in" type="number" inputmode="decimal" step="0.01" data-wage="${esc(m.id)}" value="${typeof m.wageEur === 'number' ? m.wageEur : ''}" placeholder="${R.wageEur}"><i>€/시간</i></label>`).join('')}</div>` : ''}
    <p class="small muted">음식점은 근무 사이 휴식을 1시간 줄일 수 있지만, 한 달(4주) 안에 다른 휴식을 12시간 이상으로 늘려 메워야 해요(ArbZG §5(2)). 그렇게 운영할 때만 10시간으로 바꾸세요. 미니잡은 예상 못 한 초과가 해마다 정해진 횟수까지 허용되는 경우가 있으니, 애매하면 세무사·Minijob-Zentrale에 확인하세요.</p>
    <ul class="small cv-src">${LAW.sources.map((x) => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a></li>`).join('')}</ul>
    <div class="row-actions"><button type="button" class="btn small primary" data-act="labor-save">저장</button><button type="button" class="btn small ghost" data-act="labor-reset">기본값으로</button></div></details>`;
}
