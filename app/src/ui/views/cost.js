// 메뉴원가 화면 + 손익분기 + 메뉴 입력 화면 + 재료 가격 화면
import { esc, bang, acc, carousel, todayIso, koDate } from '../dom.js';
import { icon } from '../icons.js';
import { formatEuro, formatPct, formatNum, parseEuro, parseNumber } from '../../core/money.js';
import { menuEconomics, indexById, vatModeOf, SOURCE_KINDS, unitCost, latestPurchase, isEstimateSource } from '../../core/cost.js';
import { breakEven } from '../../core/breakeven.js';
import { STD_UNITS, BASE_LABEL, REASON_TEXT, unitLabel, isStdUnit, SUGGESTED_SHOP_UNITS } from '../../core/units.js';
import { upsertMenu, newId } from '../../store/schema.js';

const srcTag = (s) => `<span class="tag src-${s}">${esc(SOURCE_KINDS[s] || s)}</span>`;
const sourceOptions = (sel) =>
  Object.entries(SOURCE_KINDS).map(([k, v]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${v}</option>`).join('');

function perUnitText(perBase, baseUnit) {
  if (perBase === null) return '—';
  if (baseUnit === 'g') return `1 kg당 ${formatEuro(perBase * 1000)}`;
  if (baseUnit === 'ml') return `1 L당 ${formatEuro(perBase * 1000)}`;
  return `1개당 ${formatEuro(perBase)}`;
}

// ---------- 손익분기 카드 ----------
function beCard(be) {
  const flags = [];
  if (be.hasEstimate) flags.push('<span class="tag warn">추정 포함</span>');
  if (be.equalMixAssumed && be.used > 1) flags.push('<span class="tag">메뉴가 똑같이 팔린다고 가정</span>');
  if (be.excluded.length) flags.push(`<span class="tag">미완성 ${be.excluded.length}개 빠짐</span>`);

  if (be.status === 'no-fixed-costs') {
    return `<section class="hero empty"><p class="k">손익분기</p><p class="lead">한 달 고정비를 넣으면 하루에 몇 그릇을 팔아야 본전인지 나옵니다.</p><button class="btn" data-act="open-acc" data-key="fixed">고정비 넣기</button></section>`;
  }
  if (be.status === 'no-menus') {
    return `<section class="hero empty"><p class="k">손익분기</p><p class="lead">원가가 완성된 메뉴가 하나 이상 있어야 계산합니다.</p><button class="btn" data-act="new-menu">${icon('plus')}메뉴 추가</button></section>`;
  }
  if (be.status === 'loss-per-plate') {
    return `<section class="hero bad"><p class="k">손익분기</p><p class="big">팔수록 손해</p><p class="lead">한 그릇 팔 때마다 평균 ${formatEuro(-be.avgContributionCents)}를 잃습니다. 판매가나 재료를 먼저 보세요.</p></section>`;
  }
  const vatNote = be.vatMode === 'klein' ? '소규모사업자라 판매가 전체를 매출로 봅니다.' : '판매가에서 부가세를 뺀 금액으로 계산합니다.';
  const how = `
    <ol class="calc">
      <li><span>한 달 고정비</span><b>${formatEuro(be.fixedCents)}</b></li>
      <li><span>÷ 한 그릇 평균 남는 돈</span><b>${formatEuro(be.avgContributionCents)}</b></li>
      <li><span>= 한 달 필요한 그릇</span><b>${formatNum(be.platesPerMonth, 0)}</b></li>
      <li><span>÷ 한 달 영업일</span><b>${be.openDays}일</b></li>
      <li class="sum"><span>= 하루 필요한 그릇</span><b>${formatNum(be.platesPerDay, 1)}</b></li>
    </ol>
    <p class="note">${vatNote} 원가가 미완성인 메뉴는 빼고 계산했습니다.${be.equalMixAssumed && be.used > 1 ? ' 메뉴별 판매 비중을 모르면 모두 똑같이 팔린다고 봅니다.' : ''}</p>`;
  return `<section class="hero">
    <p class="k">손익분기 <span class="muted">· 메뉴 ${be.used}개 기준</span></p>
    <p class="big">하루 <b>${be.platesPerDayRounded}</b>그릇</p>
    <p class="lead">하루 매출 약 ${formatEuro(be.revenueGrossDayCents)} (세금 포함)</p>
    ${flags.length ? `<p class="flags">${flags.join('')}</p>` : ''}
    ${acc('be-how', '어떻게 계산했나요', how, { cls: 'flat' })}
  </section>`;
}

// ---------- 메뉴 한 줄 ----------
// 경고선에 맞추려면 판매가가 얼마여야 하는지 (0,10 € 단위로 올림)
export function suggestedPrice(m, e, alert, vatMode) {
  if (e.costCents === null || e.costRatio === null || e.costRatio <= alert) return null;
  const net = e.costCents / alert;
  const gross = vatMode === 'klein' ? net : net * (1 + m.taxRate);
  return Math.ceil(gross / 10 - 1e-9) * 10;
}

function menuRow(m, e, alert, byId, vatMode) {
  const hidden = m.hidden ? ' <span class="tag">숨김</span>' : '';
  let right;
  if (e.costRatio !== null) {
    const hot = e.costRatio > alert;
    right = `<span class="ratio${hot ? ' hot' : ''}">${formatPct(e.costRatio)}</span><span class="keep">${formatEuro(e.contributionCents)} 남음</span>`;
  } else {
    right = `<span class="ratio none">미완성</span><span class="keep">${e.empty ? '재료 없음' : esc(e.missing[0].name)}</span>`;
  }
  const rows = e.lines
    .map((x) => {
      const l = x.line;
      const ing = x.ingredient || byId[l.ingredientId];
      const qty = `${formatNum(l.qty, 2)} ${esc(unitLabel(l.unit))}${l.precision === 'rough' ? ' <span class="tag">대략</span>' : ''}${l.yieldPct && l.yieldPct !== 100 ? ` <span class="tag">수율 ${l.yieldPct}%</span>` : ''}`;
      const cost = x.cost === null ? `<span class="miss">${esc(REASON_TEXT[x.reason] || x.reason)}</span>` : formatEuro(x.cost);
      const src = x.purchase ? srcTag(x.purchase.source) : '';
      return `<tr><td>${esc(ing ? ing.name : '?')}</td><td class="n">${qty}</td><td class="n">${cost}</td><td>${src}</td></tr>`;
    })
    .join('');
  const rest = `
    <dl class="sums">
      <div><dt>원가 합계</dt><dd>${e.costCents !== null ? formatEuro(e.costCents) : `미완성 (지금까지 ${formatEuro(e.partialCents)})`}</dd></div>
      <div><dt>세금 뺀 판매가</dt><dd>${formatEuro(e.netCents)} <span class="muted">(세율 ${Math.round(m.taxRate * 100)}%)</span></dd></div>
    </dl>
    ${(() => {
      const sp = suggestedPrice(m, e, alert, vatMode);
      return sp ? `<div class="insight has-tip"><span>경고선 ${formatPct(alert)}에 맞추려면 판매가 <b>${formatEuro(sp)}</b></span>${bang(`지금 원가 ${formatEuro(e.costCents)}를 그대로 두고 판매가만 바꿨을 때의 값입니다. 재료를 바꾸거나 양을 줄이는 방법도 있습니다. 결정은 사장님이 합니다.`)}</div>` : '';
    })()}
    ${m.history && m.history.length ? acc(`hist:${m.id}`, `<span class="muted">이전 기록 ${m.history.length}개</span>`, `<ul class="mini">${[...m.history].reverse().map((h) => `<li><span class="d">${h.at ? esc(h.at.slice(0, 10)) : '—'}</span><span>${esc(h.name)} · ${formatEuro(h.priceCents)}</span><span class="muted">재료 ${h.lines ? h.lines.length : 0}</span></li>`).join('')}</ul>`, { cls: 'flat tiny' }) : ''}
    <div class="row-actions">
      <button class="btn" data-act="edit-menu" data-id="${esc(m.id)}">고치기</button>
      <button class="btn ghost" data-act="toggle-hide" data-id="${esc(m.id)}">${m.hidden ? '다시 보이기' : '숨기기'}</button>
    </div>`;
  // 카드 안 재료: 한 줄에 하나 (이름 · 양 · 원가 · 출처)
  const compact = e.lines.length
    ? `<ul class="mlines">${e.lines.map((x) => {
        const l = x.line;
        const ing = x.ingredient || byId[l.ingredientId];
        return `<li><span class="ml-n">${esc(ing ? ing.name : '?')} ${x.purchase ? srcTag(x.purchase.source) : ''}${l.precision === 'rough' ? ' <span class="tag">대략</span>' : ''}</span><span class="ml-q">${formatNum(l.qty, 2)} ${esc(unitLabel(l.unit))}</span><span class="ml-c">${x.cost === null ? `<span class="miss">${esc(REASON_TEXT[x.reason] || x.reason)}</span>` : formatEuro(x.cost)}</span></li>`;
      }).join('')}</ul>`
    : '<p class="note">아직 재료가 없습니다.</p>';
  const body = `
    ${e.lines.length ? `<table class="lines stack"><thead><tr><th>재료</th><th class="n">양</th><th class="n">원가</th><th>출처</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="note">아직 재료가 없습니다.</p>'}
    <dl class="sums">
      <div><dt>원가 합계</dt><dd>${e.costCents !== null ? formatEuro(e.costCents) : `미완성 (지금까지 ${formatEuro(e.partialCents)})`}</dd></div>
      <div><dt>판매가</dt><dd>${formatEuro(m.priceCents)} <span class="muted">(세율 ${Math.round(m.taxRate * 100)}%)</span></dd></div>
      <div><dt>세금 뺀 판매가</dt><dd>${formatEuro(e.netCents)}</dd></div>
    </dl>
    ${(() => {
      const sp = suggestedPrice(m, e, alert, vatMode);
      return sp ? `<div class="insight has-tip"><span>원가율 경고선 ${formatPct(alert)}에 맞추려면 판매가 <b>${formatEuro(sp)}</b></span>${bang(`지금 원가 ${formatEuro(e.costCents)}를 그대로 두고 판매가만 바꿨을 때의 값입니다. 재료를 바꾸거나 양을 줄이는 방법도 있습니다. 결정은 사장님이 합니다.`)}</div>` : '';
    })()}
    ${m.history && m.history.length ? acc(`hist:${m.id}`, `<span class="muted">이전 기록 ${m.history.length}개</span>`, `<ul class="mini">${[...m.history].reverse().map((h) => `<li><span class="d">${h.at ? esc(h.at.slice(0, 10)) : '—'}</span><span>${esc(h.name)} · ${formatEuro(h.priceCents)}</span><span class="muted">재료 ${h.lines ? h.lines.length : 0}</span></li>`).join('')}</ul>`, { cls: 'flat tiny' }) : ''}
    <div class="row-actions">
      <button class="btn" data-act="edit-menu" data-id="${esc(m.id)}">고치기</button>
      <button class="btn ghost" data-act="toggle-hide" data-id="${esc(m.id)}">${m.hidden ? '다시 보이기' : '숨기기'}</button>
    </div>`;
  const summary = `<span class="m-name">${esc(m.name || '이름 없음')}${hidden}</span><span class="m-price">${formatEuro(m.priceCents)}</span><span class="m-right">${right}</span>`;
  return { summary, body, hidden, compact, rest };
}

const tone = (e, alert) => (e.costRatio === null ? 'none' : e.costRatio > alert ? 'hot' : e.costRatio > alert * 0.85 ? 'near' : 'ok');

// 한 장씩: 메뉴 하나가 카드 한 장. 숫자 3개(원가율 · 남는 돈 · 판매가)를 크게, 재료표는 그 아래.
function menuCard(m, e, alert, byId, vatMode) {
  const r = menuRow(m, e, alert, byId, vatMode);
  const t = tone(e, alert);
  return `<li class="mc mc-${t}${m.hidden ? ' is-hidden' : ''}" data-mid="${esc(m.id)}">
    <header class="mc-h"><h3>${esc(m.name || '이름 없음')}${r.hidden}</h3><span class="mc-p">${formatEuro(m.priceCents)}</span></header>
    <div class="mc-big">
      <div><span class="k">원가율</span><b class="ratio ${t}">${e.costRatio !== null ? formatPct(e.costRatio) : '미완성'}</b></div>
      <div><span class="k">한 그릇 남는 돈</span><b>${e.contributionCents !== null ? formatEuro(e.contributionCents) : '—'}</b></div>
    </div>
    ${e.costRatio === null ? `<p class="miss">${e.empty ? '재료가 없습니다' : `${esc(e.missing[0].name)} 가격이 필요합니다`}</p>` : ''}
    <div class="mc-b">${e.lines.length ? acc(`ming:${m.id}`, `재료 <b>${e.lines.length}</b>개${e.missing && e.missing.length ? ` <span class="tag">가격 없음 ${e.missing.length}</span>` : ''}`, r.compact, { cls: 'flat ming' }) : r.compact}${r.rest}</div>
  </li>`;
}

// 한눈에: 작은 타일 여러 개. 누르면 그 메뉴 카드로 간다.
function menuTile(m, e, alert, i) {
  const t = tone(e, alert);
  return `<li><button class="mt mt-${t}${m.hidden ? ' is-hidden' : ''}" data-act="menu-go" data-i="${i}">
    <span class="mt-n">${esc(m.name || '이름 없음')}</span>
    <span class="mt-r">${e.costRatio !== null ? formatPct(e.costRatio) : '미완성'}</span>
    <span class="mt-s">${e.contributionCents !== null ? `${formatEuro(e.contributionCents)} 남음` : e.empty ? '재료 없음' : '가격 필요'}</span>
    <span class="mt-bar" aria-hidden="true"><i style="width:${e.costRatio !== null ? Math.min(100, Math.round(e.costRatio / Math.max(alert * 1.5, 0.01) * 100)) : 0}%"></i><em style="left:${Math.round(100 / 1.5)}%"></em></span>
  </button></li>`;
}

// ---------- 화면 ----------
export function costView(ctx) {
  const s = ctx.state;
  if (!ctx.check.allPass) {
    return `<section class="band"><div class="banner bad"><b>계산 엔진 검사에 실패했습니다.</b> 틀린 숫자를 보여주지 않으려고 원가 화면을 잠갔습니다. <a href="#verify">검증 화면</a>에서 어느 검사가 실패했는지 보세요.</div></section>`;
  }
  const vatMode = vatModeOf(s.profile);
  const byId = indexById(s.ingredients);
  const be = breakEven(s);
  const alert = s.settings.costAlertRatio;
  const list = s.menus
    .map((m) => ({ m, e: menuEconomics(m, byId, vatMode) }))
    .sort((a, b) => (a.m.hidden - b.m.hidden) || ((b.e.costRatio ?? -1) - (a.e.costRatio ?? -1)));

  const hotN = list.filter((x) => !x.m.hidden && x.e.costRatio !== null && x.e.costRatio > alert).length;
  const incN = list.filter((x) => !x.m.hidden && !x.e.complete).length;
  const fixedRows = s.fixedCosts
    .map(
      (f) => `<li class="fx" data-id="${esc(f.id)}">
        <input class="in" id="fx-${esc(f.id)}-n" data-fixed="name" value="${esc(f.name)}" placeholder="항목" aria-label="항목 이름">
        <input class="in num" id="fx-${esc(f.id)}-a" data-fixed="amount" inputmode="decimal" value="${f.monthlyCents !== null ? esc(formatNum(f.monthlyCents / 100, 2)) : ''}" placeholder="0" aria-label="한 달 금액(€)">
        <select class="in" id="fx-${esc(f.id)}-s" data-fixed="source" aria-label="출처">${sourceOptions(f.source)}</select>
        <button class="icon-btn" data-act="del-fixed" data-id="${esc(f.id)}" aria-label="삭제">${icon('x')}</button></li>`,
    )
    .join('');
  const totalFixed = s.fixedCosts.reduce((a, f) => a + (f.monthlyCents || 0), 0);

  const ingRows = s.ingredients
    .map((i) => {
      const p = latestPurchase(i);
      const uc = unitCost(i, vatMode);
      const used = s.menus.filter((m) => m.lines.some((l) => l.ingredientId === i.id)).length;
      return `<li class="ing"><button class="ing-btn" data-act="edit-ing" data-id="${esc(i.id)}">
        <span class="i-name">${esc(i.name)}</span>
        <span class="i-price">${p ? `${formatNum(p.packQty, 2)} ${esc(unitLabel(p.packUnit))} · ${formatEuro(p.grossCents)}` : '<span class="miss">가격 없음</span>'}</span>
        <span class="i-meta">${p ? `${srcTag(p.source)} ${perUnitText(uc.perBase, i.baseUnit)}` : ''}${used ? ` · 메뉴 ${used}개` : ''}</span></button></li>`;
    })
    .join('');

  return `
  ${s.sample ? `<div class="banner sample">예시 가게 데이터입니다. 가격은 지어낸 값입니다. <button class="link" data-act="clear-sample">예시 지우기</button></div>` : ''}
  <section class="band">${beCard(be)}</section>
  <section class="band">
    ${list.length ? (() => {
      const mode = ctx.ui.menuView === 'grid' ? 'grid' : 'cards';
      const start = Math.max(0, Math.min(ctx.ui.menuStart || 0, list.length - 1));
      const head = `<div class="sec-head mhead"><h2>메뉴 <b>${list.filter((x) => !x.m.hidden).length}</b>개 ${hotN ? `<span class="tag bad">경고선 넘음 ${hotN}</span>` : ''}${incN ? `<span class="tag">미완성 ${incN}</span>` : ''}</h2>
        <div class="seg vtoggle" role="group" aria-label="보기 방식"><button type="button" data-act="menu-view" data-v="cards" aria-pressed="${mode === 'cards'}">한 장씩</button><button type="button" data-act="menu-view" data-v="grid" aria-pressed="${mode === 'grid'}">한눈에</button></div></div>
        <p class="note has-tip">원가율 높은 순 ${bang(`원가율 = 원가 ÷ 세금 뺀 판매가. ${formatPct(alert)}를 넘으면 빨갛게, 그 가까이면 노랗게 표시합니다(경고선은 아래 '계산 기준'에서 바꿉니다). '남는 돈'은 한 그릇 팔 때 재료비를 빼고 남는 돈이며, 임대료·인건비는 아직 빼지 않은 금액입니다.`, '원가율이란')}</p>`;
      const body = mode === 'grid'
        ? `<ul class="mgrid">${list.map((x, i) => menuTile(x.m, x.e, alert, i)).join('')}</ul><p class="note">빨간 선이 경고선입니다. 누르면 그 메뉴 카드로 갑니다.</p>`
        : carousel('menu-car', list.map((x) => menuCard(x.m, x.e, alert, byId, vatMode)), { start, label: '메뉴 카드' });
      return `${head}${body}<div class="row-actions"><button class="btn" data-act="new-menu">${icon('plus')}메뉴 추가</button></div>`;
    })() : `<div class="empty-box"><p>아직 메뉴가 없습니다.</p><p class="muted">메뉴 이름, 판매가, 재료를 넣으면 한 그릇에 얼마가 남는지 보입니다. 그램을 정확히 몰라도 '대략'으로 넣을 수 있습니다.</p><div class="row-actions"><button class="btn primary" data-act="new-menu">${icon('plus')}첫 메뉴 넣기</button>${s.sample ? '' : '<button class="btn ghost" data-act="load-sample">예시 가게로 둘러보기</button>'}</div></div>`}
  </section>
  <section class="band more">
    ${acc('fixed', `한 달 고정비 <span class="muted">${formatEuro(totalFixed)}</span>`, `<ul class="fixed">${fixedRows}</ul><button class="btn ghost" data-act="add-fixed">${icon('plus')}항목 추가</button><p class="note">임대료, 인건비, 보험, 전기·가스처럼 팔든 안 팔든 매달 나가는 돈입니다.</p>`)}
    ${acc('ings', `재료 가격 <span class="muted">${s.ingredients.length}개</span>`, s.ingredients.length ? `<ul class="ings">${ingRows}</ul>` : '<p class="note">메뉴를 넣으면 재료가 여기 모입니다.</p>')}
    ${acc('basis', '계산 기준', `
      <label class="field"><span>한 달 영업일</span><input class="in num" data-setting="openDays" inputmode="numeric" value="${s.settings.openDays}"></label>
      <label class="field"><span>원가율 경고선 (%)</span><input class="in num" data-setting="costAlertRatio" inputmode="numeric" value="${Math.round(s.settings.costAlertRatio * 100)}"></label>
      <p class="note">${vatMode === 'klein' ? '소규모사업자: 매입은 세금 포함 금액, 판매가는 그대로 매출로 계산합니다.' : '일반과세: 매입과 판매 모두 부가세를 뺀 금액으로 계산합니다. 사업자 유형은 세금 루프에서 바꿉니다.'}</p>`)}
  </section>`;
}

// ---------- 메뉴 입력 화면 ----------
export function newMenuDraft(ctx, menuId) {
  const s = ctx.state;
  const byId = indexById(s.ingredients);
  const m = menuId ? s.menus.find((x) => x.id === menuId) : null;
  return {
    kind: 'menu',
    id: m ? m.id : newId('menu'),
    isNew: !m,
    name: m ? m.name : '',
    de: m ? m.de || '' : '',
    price: m && m.priceCents !== null ? formatNum(m.priceCents / 100, 2) : '',
    taxRate: m ? m.taxRate : 0.07,
    mix: m && m.mix ? String(m.mix) : '',
    lines: (m ? m.lines : [{}]).map((l) => lineDraft(l, byId)),
    error: '',
  };
}
function lineDraft(l, byId) {
  const ing = l.ingredientId ? byId[l.ingredientId] : null;
  return {
    name: ing ? ing.name : '',
    qty: Number.isFinite(l.qty) ? formatNum(l.qty, 3) : '',
    unit: l.unit || 'g',
    precision: l.precision || 'rough',
    yieldPct: l.yieldPct && l.yieldPct !== 100 ? String(l.yieldPct) : '',
    newUnit: { name: '', amount: '', base: 'g', unknown: false },
    price: { gross: '', qty: '', unit: 'kg', vat: 0.07, source: 'receipt' },
  };
}

const findIng = (s, name) => {
  const n = name.trim().toLowerCase();
  return n ? s.ingredients.find((i) => i.name.trim().toLowerCase() === n) || null : null;
};

function unitOptions(ld, ing) {
  const opts = Object.keys(STD_UNITS).map((u) => [u, STD_UNITS[u].label]);
  const shop = new Set(ing ? Object.keys(ing.shopUnits) : []);
  if (!isStdUnit(ld.unit) && ld.unit !== '__new') shop.add(ld.unit);
  for (const u of shop) opts.push([u, u]);
  opts.push(['__new', '다른 단위…']);
  return opts.map(([v, t]) => `<option value="${esc(v)}"${v === ld.unit ? ' selected' : ''}>${esc(t)}</option>`).join('');
}

function lineHtml(ctx, ld, i) {
  const ing = findIng(ctx.state, ld.name);
  const needsPrice = ld.name.trim() && (!ing || !latestPurchase(ing));
  const shopUnitKnown = ing && ing.shopUnits[ld.unit];
  const newUnit = ld.unit === '__new' || (!isStdUnit(ld.unit) && !shopUnitKnown && ld.name.trim());
  return `<li class="ln" data-line="${i}">
    <div class="ln-main">
      <input class="in" list="ingdl" data-l="name" value="${esc(ld.name)}" placeholder="재료 (예: 쌀)" aria-label="재료 이름">
      <input class="in num" data-l="qty" inputmode="decimal" value="${esc(ld.qty)}" placeholder="양" aria-label="양">
      <select class="in" data-l="unit" aria-label="단위">${unitOptions(ld, ing)}</select>
      <div class="seg" role="group" aria-label="정확도">
        <button type="button" data-l-prec="exact" aria-pressed="${ld.precision === 'exact'}">정확</button><button type="button" data-l-prec="rough" aria-pressed="${ld.precision === 'rough'}">대략</button>
      </div>
      <button type="button" class="icon-btn" data-act="del-line" aria-label="이 재료 빼기">${icon('x')}</button>
    </div>
    ${newUnit ? `<div class="ln-sub has-tip">
        ${ld.unit === '__new' ? `<input class="in" data-nu="name" value="${esc(ld.newUnit.name)}" placeholder="단위 이름 (예: ${SUGGESTED_SHOP_UNITS[1]})" aria-label="새 단위 이름">` : `<span class="muted">'${esc(ld.unit)}'</span>`}
        <span>은 대략</span>
        <input class="in num" data-nu="amount" inputmode="decimal" value="${esc(ld.newUnit.amount)}" placeholder="몇" aria-label="그 단위의 양"${ld.newUnit.unknown ? ' disabled' : ''}>
        <select class="in" data-nu="base" aria-label="g 또는 ml"${ld.newUnit.unknown ? ' disabled' : ''}>${['g', 'ml', 'pc'].map((u) => `<option value="${u}"${u === ld.newUnit.base ? ' selected' : ''}>${BASE_LABEL[u]}</option>`).join('')}</select>
        <label class="chk"><input type="checkbox" data-nu="unknown"${ld.newUnit.unknown ? ' checked' : ''}> 모름</label>
        ${bang('한 번만 물어봅니다. 이 재료에 같은 단위를 다시 쓰면 기억한 값을 씁니다. 모르면 비워 두세요. 그 메뉴는 0원이 아니라 "미완성"으로 표시됩니다.')}
      </div>` : ''}
    ${needsPrice ? `<div class="ln-price has-tip">
        <span class="lp-k">${ing ? '가격이 없습니다' : '새 재료'} · 산 가격 (영수증 금액 그대로)</span>
        <input class="in num" data-lp="gross" inputmode="decimal" value="${esc(ld.price.gross)}" placeholder="€" aria-label="산 가격, 세금 포함">
        <span>에</span>
        <input class="in num" data-lp="qty" inputmode="decimal" value="${esc(ld.price.qty)}" placeholder="양" aria-label="산 양">
        <select class="in" data-lp="unit" aria-label="산 양의 단위">${Object.keys(STD_UNITS).map((u) => `<option value="${u}"${u === ld.price.unit ? ' selected' : ''}>${STD_UNITS[u].label}</option>`).join('')}</select>
        <select class="in" data-lp="vat" aria-label="매입 세율"><option value="0.07"${ld.price.vat === 0.07 ? ' selected' : ''}>세율 7%</option><option value="0.19"${ld.price.vat === 0.19 ? ' selected' : ''}>세율 19%</option></select>
        <select class="in" data-lp="source" aria-label="출처">${sourceOptions(ld.price.source)}</select>
        ${bang('영수증에 적힌 금액을 그대로 넣으세요. 세금은 자동으로 뺍니다. 식재료는 대개 7%, 음료·주류·포장재는 19%입니다. 영수증에 적힌 세율이 우선입니다.')}
      </div>` : ''}
    ${acc(`yield:${i}`, '<span class="muted">손질 후 남는 비율</span>', `<label class="field"><span>손질 후 남는 양 (%)</span><input class="in num" data-l="yieldPct" inputmode="numeric" value="${esc(ld.yieldPct)}" placeholder="100"></label><p class="note">양파 껍질처럼 버리는 부분이 있으면 넣으세요. 100 g을 사서 80 g을 쓰면 80입니다.</p>`, { cls: 'flat tiny' })}
  </li>`;
}

export function menuEditorHtml(ctx, d) {
  const names = ctx.state.ingredients.map((i) => `<option value="${esc(i.name)}"></option>`).join('');
  return `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ed-title">
    <div class="sheet-in">
      <header class="sheet-h"><h2 id="ed-title">${d.isNew ? '메뉴 추가' : '메뉴 고치기'}</h2><button class="icon-btn" data-act="close-sheet" aria-label="닫기">${icon('x')}</button></header>
      <div class="sheet-b">
        <div class="two"><label class="field"><span>메뉴 이름</span><input class="in" data-d="name" value="${esc(d.name)}" placeholder="예: 비빔밥"></label>
        <label class="field"><span>손님용 독일어 이름 <span class="muted">(캡션·메뉴판)</span></span><input class="in" data-d="de" lang="de" value="${esc(d.de || '')}" placeholder="z. B. Bibimbap mit Gemüse" maxlength="60"></label></div>
        <div class="two">
          <label class="field"><span>판매가 (€, 세금 포함)</span><input class="in num" data-d="price" inputmode="decimal" value="${esc(d.price)}" placeholder="13,50"></label>
          <div class="field has-tip"><span>세율 ${bang('매장에서 먹는 음식과 포장 음식은 7%, 음료는 19%가 기본입니다(2026년부터). 메뉴의 세율은 세무사나 POS 설정에 맞추세요. 이 앱은 판정하지 않습니다.')}</span>
            <div class="seg wide" role="group" aria-label="세율"><button type="button" data-d-tax="0.07" aria-pressed="${d.taxRate === 0.07}">7%·음식</button><button type="button" data-d-tax="0.19" aria-pressed="${d.taxRate === 0.19}">19%·음료</button></div></div>
        </div>
        <div class="sec-head has-tip"><h3>재료</h3>${bang('그램을 정확히 몰라도 됩니다. "국자", "줌"처럼 가게에서 쓰는 단위를 그대로 넣고 "대략"을 고르세요. 대략 넣은 메뉴는 "추정 포함"으로 표시됩니다.')}</div>
        <ul class="lines-ed">${d.lines.map((ld, i) => lineHtml(ctx, ld, i)).join('')}</ul>
        <button type="button" class="btn ghost" data-act="add-line">${icon('plus')}재료 추가</button>
        ${acc('ed-mix', '<span class="muted">판매 비중 (선택)</span>', `<label class="field"><span>다른 메뉴보다 몇 배 팔리나요</span><input class="in num" data-d="mix" inputmode="decimal" value="${esc(d.mix)}" placeholder="1"></label><p class="note">모든 메뉴에 넣어야 손익분기에 반영됩니다. 하나라도 비면 모두 똑같이 팔린다고 봅니다.</p>`, { cls: 'flat tiny' })}
        <datalist id="ingdl">${names}</datalist>
        ${d.error ? `<p class="err" role="alert">${esc(d.error)}</p>` : ''}
      </div>
      <footer class="sheet-f">${d.isNew ? '' : `<span class="muted">고치면 이전 값은 기록으로 남습니다.</span>`}<button class="btn primary" data-act="save-menu">저장</button></footer>
    </div></div>`;
}

export function saveMenuDraft(ctx, d) {
  const s = structuredClone(ctx.state);
  const name = d.name.trim();
  const price = parseEuro(d.price);
  if (!name) return '메뉴 이름을 넣어 주세요.';
  if (price === null || price <= 0) return '판매가를 숫자로 넣어 주세요. 예: 13,50';
  const today = todayIso();
  const lines = [];
  for (const ld of d.lines) {
    if (!ld.name.trim()) continue;
    let ing = findIng(s, ld.name);
    let unit = ld.unit;
    if (unit === '__new') unit = ld.newUnit.name.trim();
    if (!unit) return `'${ld.name}'의 단위 이름을 넣어 주세요.`;
    const amount = parseNumber(ld.newUnit.amount);
    if (!ing) {
      const base = isStdUnit(unit) ? STD_UNITS[unit].base : !ld.newUnit.unknown && amount ? ld.newUnit.base : STD_UNITS[ld.price.unit].base;
      ing = { id: newId('ing'), name: ld.name.trim(), baseUnit: base, shopUnits: {}, purchases: [] };
      s.ingredients.push(ing);
    }
    if (!isStdUnit(unit) && !ld.newUnit.unknown && amount && amount > 0) {
      ing.shopUnits[unit] = { amount, unit: ld.newUnit.base === 'pc' ? 'pc' : ld.newUnit.base };
    }
    const gross = parseEuro(ld.price.gross);
    const pq = parseNumber(ld.price.qty);
    if (gross !== null && pq !== null && pq > 0) {
      ing.purchases.push({ id: newId('pur'), date: today, grossCents: gross, vatRate: ld.price.vat, packQty: pq, packUnit: ld.price.unit, source: ld.price.source, note: '' });
    }
    const qty = parseNumber(ld.qty);
    const y = parseNumber(ld.yieldPct);
    lines.push({ ingredientId: ing.id, qty: qty === null ? NaN : qty, unit, precision: ld.precision, yieldPct: y && y > 0 && y <= 100 ? y : 100 });
  }
  const mix = parseNumber(d.mix);
  const prev = s.menus.find((m) => m.id === d.id);
  const menu = { id: d.id, name, de: String(d.de || '').trim().slice(0, 60), priceCents: price, taxRate: d.taxRate, mix: mix && mix > 0 ? mix : null, hidden: prev ? prev.hidden : false, lines };
  ctx.commit(upsertMenu(s, menu, new Date().toISOString()));
  return null;
}

// ---------- 재료 가격 화면 ----------
export function newIngDraft(ctx, id) {
  const i = ctx.state.ingredients.find((x) => x.id === id);
  const p = latestPurchase(i);
  return {
    kind: 'ing',
    id,
    name: i.name,
    de: i.de || '',
    shop: Object.entries(i.shopUnits).map(([k, v]) => ({ name: k, amount: formatNum(v.amount, 3), unit: v.unit })),
    price: { gross: '', qty: p ? formatNum(p.packQty, 3) : '', unit: p && isStdUnit(p.packUnit) ? p.packUnit : 'kg', vat: p ? p.vatRate : 0.07, source: 'receipt', date: todayIso() },
    error: '',
  };
}

export function ingEditorHtml(ctx, d) {
  const i = ctx.state.ingredients.find((x) => x.id === d.id);
  const hist = [...i.purchases].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const vatMode = vatModeOf(ctx.state.profile);
  return `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ing-title">
    <div class="sheet-in">
      <header class="sheet-h"><h2 id="ing-title">재료 가격</h2><button class="icon-btn" data-act="close-sheet" aria-label="닫기">${icon('x')}</button></header>
      <div class="sheet-b">
        <div class="two"><label class="field"><span>재료 이름</span><input class="in" data-g="name" value="${esc(d.name)}"></label>
        <label class="field"><span>거래처용 독일어 이름</span><input class="in" data-g="de" lang="de" value="${esc(d.de || '')}" placeholder="z. B. Zwiebeln" maxlength="60"></label></div>
        <p class="note">기본 단위: ${BASE_LABEL[i.baseUnit]} · ${esc(perUnitText(unitCost(i, vatMode).perBase, i.baseUnit))}</p>
        <div class="sec-head has-tip"><h3>새 가격 넣기</h3>${bang('가격을 바꾸면 이전 가격은 지우지 않고 기록으로 남깁니다. 원가는 가장 최근 날짜의 가격으로 계산합니다.')}</div>
        <div class="ln-price">
          <input class="in num" data-gp="gross" inputmode="decimal" value="${esc(d.price.gross)}" placeholder="€ 세금 포함" aria-label="산 가격">
          <span>에</span>
          <input class="in num" data-gp="qty" inputmode="decimal" value="${esc(d.price.qty)}" placeholder="양" aria-label="산 양">
          <select class="in" data-gp="unit" aria-label="단위">${Object.keys(STD_UNITS).map((u) => `<option value="${u}"${u === d.price.unit ? ' selected' : ''}>${STD_UNITS[u].label}</option>`).join('')}</select>
          <select class="in" data-gp="vat" aria-label="세율"><option value="0.07"${d.price.vat === 0.07 ? ' selected' : ''}>7%</option><option value="0.19"${d.price.vat === 0.19 ? ' selected' : ''}>19%</option></select>
          <select class="in" data-gp="source" aria-label="출처">${sourceOptions(d.price.source)}</select>
          <input class="in" type="date" data-gp="date" value="${esc(d.price.date)}" aria-label="산 날짜">
        </div>
        ${acc('ing-shop', `가게 단위 <span class="muted">${d.shop.length}개</span>`, `<ul class="shopunits">${d.shop.map((u, k) => `<li data-su="${k}"><input class="in" data-su-f="name" value="${esc(u.name)}" aria-label="단위 이름"><span>=</span><input class="in num" data-su-f="amount" inputmode="decimal" value="${esc(u.amount)}" aria-label="양"><select class="in" data-su-f="unit" aria-label="g 또는 ml">${['g', 'ml', 'pc'].map((b) => `<option value="${b}"${b === u.unit ? ' selected' : ''}>${BASE_LABEL[b]}</option>`).join('')}</select><button class="icon-btn" data-act="del-su" data-k="${k}" aria-label="삭제">${icon('x')}</button></li>`).join('')}</ul><button class="btn ghost" data-act="add-su">${icon('plus')}단위 추가</button>`, { cls: 'flat' })}
        ${acc('ing-hist', `가격 기록 <span class="muted">${i.purchases.length}개</span>`, hist.length ? `<table class="lines"><tbody>${hist.map((p) => `<tr><td>${p.date ? koDate(p.date, false) : '—'}</td><td class="n">${formatNum(p.packQty, 2)} ${esc(unitLabel(p.packUnit))}</td><td class="n">${formatEuro(p.grossCents)}</td><td>${p.stornoOf ? '<span class="tag">취소 전표</span>' : p.entryType === 'pfand' ? '<span class="tag">보증금 · 원가 제외</span>' : p.entryType === 'credit_note' ? '<span class="tag">크레딧 노트</span>' : ''}${srcTag(p.source)}</td></tr>`).join('')}</tbody></table>` : '<p class="note">아직 기록이 없습니다.</p>', { cls: 'flat', open: true })}
        ${d.error ? `<p class="err" role="alert">${esc(d.error)}</p>` : ''}
      </div>
      <footer class="sheet-f"><button class="btn primary" data-act="save-ing">저장</button></footer>
    </div></div>`;
}

export function saveIngDraft(ctx, d) {
  const s = structuredClone(ctx.state);
  const i = s.ingredients.find((x) => x.id === d.id);
  if (!d.name.trim()) return '재료 이름을 넣어 주세요.';
  i.name = d.name.trim();
  i.de = String(d.de || '').trim().slice(0, 60);
  i.shopUnits = {};
  for (const u of d.shop) {
    const a = parseNumber(u.amount);
    if (u.name.trim() && a && a > 0) i.shopUnits[u.name.trim()] = { amount: a, unit: u.unit };
  }
  const g = parseEuro(d.price.gross);
  const q = parseNumber(d.price.qty);
  if (d.price.gross.trim() || d.price.qty.trim()) {
    if (g === null || q === null || q <= 0) return '가격과 양을 숫자로 넣어 주세요.';
    i.purchases.push({ id: newId('pur'), date: d.price.date || todayIso(), grossCents: g, vatRate: d.price.vat, packQty: q, packUnit: d.price.unit, source: d.price.source, note: '' });
  }
  ctx.commit(s);
  return null;
}
