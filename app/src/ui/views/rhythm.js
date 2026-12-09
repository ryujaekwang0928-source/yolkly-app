// 하루 리듬 화면: 홈 맨 위의 '지금 루틴' 카드 + 단계별 시트 + 팀 아이디어 타일.
// 루틴 한 단계 = 한 화면, 1~2탭. '건너뛰기'는 언제나 있다. 빠진 것은 벌주지 않고 한 줄로만.
import { esc, koDate, hhmm, localDay } from '../dom.js';
import { icon } from '../icons.js';
import { RITUALS, ritualsFor, currentRitual, missedRituals, isDone, DEFAULT_DEVICES, tempOk, LIMIT, openShift, shiftHours } from '../../rhythm/rituals.js';
import { orderSuggestions, orderMessage, unitWord } from '../../advisor/order.js';
import { rail } from '../../advisor/basket.js';
import { IDEA_STATUS, IDEA_TAG, similarIdeas, enrich, needsResult } from '../../advisor/ideas.js';
import { formatEuro, formatNum } from '../../core/money.js';
import { teamOf, activeMember } from './inbox.js';
import { windowOf } from '../../rhythm/rituals.js';

export const devicesOf = (s) => (s.settings.devices && s.settings.devices.length ? s.settings.devices : DEFAULT_DEVICES);

// ---------- 홈: 지금 루틴 ----------
export function ritualTile(ctx) {
  const s = ctx.state;
  const hour = new Date().getHours();
  const cur = currentRitual(s, ctx.today, hour);
  const manual = ritualsFor(s).filter(([, r]) => r.manual);
  const missed = missedRituals(s, ctx.today, hour);
  const btns = manual.map(([id, r]) => `<button type="button" class="rt-quick" data-act="rt-start" data-id="${id}">${icon(r.icon)}<span>${esc(r.label)}</span></button>`).join('');
  const missLine = missed.length ? `<p class="rt-miss">${missed.map((m) => `${esc(m.label)} 아직`).join(' · ')} <button type="button" class="link-btn" data-act="rt-start" data-id="${missed[0].id}">지금 하기</button></p>` : '';
  if (cur) {
    const r = RITUALS[cur];
    return { id: 'ritual', size: 'wide', urgency: 99, html: `<div class="rt-hero">
      <p class="rt-k">지금 할 루틴</p>
      <h2 class="rt-t">${esc(r.label)}</h2>
      <p class="rt-s">${r.steps.map((st) => esc(st.label.replace(/\?$/, ''))).join(' → ')}</p>
      <div class="row-actions"><button class="btn primary big-ok" data-act="rt-start" data-id="${cur}">시작 · ${r.steps.length}단계</button><button class="btn ghost" data-act="rt-later" data-id="${cur}">오늘은 건너뛰기</button></div>
      ${missLine}
      <div class="rt-quicks">${btns}</div></div>` };
  }
  return { id: 'ritual', size: 'wide', urgency: missed.length ? 75 : 40, html: `<h2 class="tb-h">하루 리듬</h2>${missLine}<div class="rt-quicks">${btns}</div>
    <p class="muted small">${ritualsFor(s).filter(([, r]) => r.when).map(([id, r]) => `${esc(r.label)} ${isDone(s, ctx.today, id) ? '✓' : `${windowOf(s, id)[0]}시~`}`).join(' · ')}</p>` };
}

// ---------- 루틴 시트 ----------
export function ritualSheetHtml(ctx) {
  const d = ctx.ui.sheet;
  const s = ctx.state;
  const r = RITUALS[d.id];
  const st = r.steps[d.step];
  const n = r.steps.length;
  const dots = r.steps.map((x, i) => `<i class="${i < d.step ? 'done' : i === d.step ? 'now' : ''}"></i>`).join('');
  const body = stepBody(ctx, r, st, d);
  const last = d.step === n - 1;
  return `<div class="sheet rt-sheet" role="dialog" aria-modal="true" aria-labelledby="rt-title"><div class="sheet-in">
    <header class="sheet-h"><h2 id="rt-title">${esc(r.label)} <span class="muted">${d.step + 1}/${n}</span></h2><button class="icon-btn" data-act="rt-close" aria-label="닫기">${icon('x')}</button></header>
    <div class="rt-dots" aria-hidden="true">${dots}</div>
    <div class="sheet-b">
      <h3 class="rt-q">${esc(st.label)}</h3>
      ${body}
    </div>
    <footer class="rt-foot">
      ${d.step > 0 ? '<button class="btn ghost" data-act="rt-back">이전</button>' : '<span></span>'}
      <button class="btn ghost" data-act="rt-skip">건너뛰기</button>
      ${st.type === 'who-in' || st.type === 'who-out' ? '' : `<button class="btn primary" data-act="rt-next">${last ? '끝' : '다음'}</button>`}
    </footer>
  </div></div>`;
}

function stepBody(ctx, r, st, d) {
  const s = ctx.state;
  const v = d.data;
  if (st.type === 'who-in' || st.type === 'who-out') {
    const team = teamOf(s);
    const out = st.type === 'who-out';
    return `<p class="muted small">${out ? '누르면 근무 끝 시각이 남습니다.' : '누르면 근무 시작 시각이 남습니다.'} 기록은 근무 시간표 초안이 됩니다.</p>
      <div class="who big">${team.map((m) => { const open = openShift(s, m); return `<button type="button" class="chip who-c" data-act="rt-who" data-id="${esc(m.id)}"${out && !open ? ' disabled' : ''}>${esc(m.name)}${open ? ` <span class="muted small">${esc(hhmm(open.start))}부터</span>` : ''}</button>`; }).join('')}</div>`;
  }
  if (st.type === 'temps') {
    const devs = st.only === 'delivery' ? [{ id: 'dl', name: '찬 물건', kind: 'fridge' }] : devicesOf(s);
    return `<div class="temps">${devs.map((dv) => {
      const t = v.temps && v.temps[dv.id];
      const num = t !== undefined && t !== '' ? Number(String(t).replace(',', '.')) : null;
      const ok = num === null ? null : tempOk(dv.kind, num);
      return `<div class="tmp ${ok === false ? 'bad' : ok ? 'ok' : ''}">
        <label class="field"><span>${esc(dv.name)} <span class="muted small">(${dv.kind === 'freezer' ? `${LIMIT.freezer}°C 이하` : `${LIMIT.fridge}°C 이하`})</span></span>
        <input class="in num big-num" id="rt-t-${dv.id}" data-rt="temp" data-dev="${dv.id}" inputmode="decimal" value="${t !== undefined ? esc(String(t)) : ''}" placeholder="°C"></label>
        ${ok === false ? `<label class="field"><span>기준을 넘었어요. 어떻게 했나요?</span><input class="in" id="rt-a-${dv.id}" data-rt="action" data-dev="${dv.id}" value="${esc((v.actions && v.actions[dv.id]) || '')}" placeholder="예: 문 닫힘 확인, 1시간 뒤 다시 잼"></label>` : ok ? '<p class="stag st-done">✓ 기준 안</p>' : ''}
      </div>`; }).join('')}</div><p class="muted small">위생 자가점검 기록 초안으로 남습니다(누가·언제 자동).</p>`;
  }
  if (st.type === 'today') {
    const rl = rail(s, ctx.today).filter((x) => x.late || x.days <= 1);
    const ords = orderSuggestions(s, ctx.today);
    const notes = (s.notes || []).filter((x) => !x.done).slice(-3).reverse();
    const lines = [
      ...rl.map((x) => `<li><span class="stag ${x.late ? 'st-late' : 'st-soon'}">${x.late ? '! 지남' : x.days === 0 ? '오늘' : '내일'}</span> ${esc(x.title)}</li>`),
      ...(ords.length ? [`<li><span class="stag st-soon">! 발주</span> ${ords.map((o) => esc(o.name)).join(', ')}</li>`] : []),
      ...notes.map((x) => `<li><span class="stag st-doing">● 메모</span> ${esc(x.text)} <span class="muted small">${esc(x.by)}</span></li>`),
    ];
    return lines.length ? `<ul class="rt-list">${lines.join('')}</ul>` : '<p class="ib-empty-s">오늘 꼭 할 일은 없습니다.</p>';
  }
  if (st.type === 'say') {
    return `<textarea class="in cap-text" id="rt-say" data-rt="say" rows="3" placeholder="${esc(st.hint || '')}">${esc(v.say || '')}</textarea>
      <div class="ex">${st.none ? '<button type="button" class="chip" data-act="rt-none">없음</button>' : ''}</div>
      <p class="muted small">${st.note ? '다음 사람 화면에 바로 뜹니다.' : '알아들은 것은 "확인할 것"에 카드로 올라옵니다. ✓를 눌러야 저장됩니다.'} 키보드 마이크로 말해도 됩니다.</p>`;
  }
  if (st.type === 'photo') {
    return ctx.aiImages
      ? `<label class="cap cap-photo big">${icon('camera')}<span>${v.photo ? '✓ 받았어요 · 다시 찍기' : '찍기'}</span><input type="file" id="rt-file" accept="image/*" capture="environment" hidden></label>
         <p class="muted small">AI가 영수증인지 확인하고 품목·단가를 읽습니다. 확인은 영수증 화면에서 합니다.</p>`
      : `<p class="ib-empty-s">이 화면에서는 사진 읽기를 쓸 수 없어요. 다음 단계에서 말로 남겨 주세요(예: "우유 10팩 들어옴").</p>`;
  }
  if (st.type === 'cash') {
    const last = (s.cash || []).filter((c) => c.day < ctx.today).slice(-1)[0];
    return `<label class="field"><span>센 현금 (€)</span><input class="in num big-num" id="rt-cash" data-rt="cash" inputmode="decimal" value="${esc(v.cash || '')}" placeholder="예: 412,50"></label>
      <label class="field"><span>마감 영수증(Z) 합계 (€, 몰라도 됨)</span><input class="in num" id="rt-z" data-rt="z" inputmode="decimal" value="${esc(v.z || '')}" placeholder="—"></label>
      <p class="muted small">${last ? `지난번 ${esc(koDate(last.day, false))}: ${formatEuro(last.countedCents)} · ` : ''}현금 확인 기록 초안입니다. 법적 현금출납부를 대신하지 않습니다.</p>`;
  }
  if (st.type === 'orders') {
    const items = orderSuggestions(s, ctx.today);
    if (!items.length) return '<p class="ib-empty-s">지금 떨어졌거나 곧 떨어질 재료가 없습니다.</p>';
    const home = s.profile.kind === 'home';
    return `<ul class="rt-list">${items.map((it) => `<li><b>${esc(it.name)}</b> ${it.qty !== null ? `${esc(formatNum(it.qty, 2))}${esc(unitWord(it.unit))}` : '<span class="stag st-soon">얼마나?</span>'} <span class="muted small">${esc(it.reason)}</span></li>`).join('')}</ul>
      <pre class="ord-msg">${esc(orderMessage(items, home ? 'ko' : 'de', s.profile.shopName))}</pre>
      <div class="row-actions"><button class="btn" data-act="ord-copy">${home ? '목록 복사' : '메시지 복사'}</button><label class="chk"><input type="checkbox" id="rt-ordered" data-rt="ordered"${v.ordered ? ' checked' : ''}> ${home ? '샀어요' : '주문했어요'}</label></div>`;
  }
  if (st.type === 'idea') {
    return `<textarea class="in cap-text" id="rt-idea" data-rt="idea" rows="3" placeholder="손님 말, 해 보고 싶은 것, 일이 편해질 방법… 한마디면 됩니다.">${esc(v.idea || '')}</textarea>
      <label class="chk"><input type="checkbox" id="rt-anon" data-rt="anon"${v.anon ? ' checked' : ''}> 이름 없이 남기기</label>
      <p class="muted small">사장님이 [해 보자 · 나중에 · 이번엔 안 해요]로 답합니다. 공용 폰에서는 완전한 익명은 어렵습니다.</p>`;
  }
  return '';
}

// ---------- 팀 아이디어 ----------
export function ideasTile(ctx) {
  const s = ctx.state;
  const me = activeMember(s);
  const all = s.ideas || [];
  if (me.role !== 'owner') {
    const mine = all.filter((x) => x.by === me.name).slice(-4).reverse();
    if (!mine.length) return null;
    return { id: 'ideas', size: 'wide', urgency: 45, html: `<h2 class="tb-h">${esc(me.name)} 님의 아이디어</h2><ul class="idl">${mine.map((x) => `<li><p>${esc(x.text)}</p><p class="muted small"><span class="stag ${x.status === 'try' ? 'st-doing' : x.status === 'new' ? 'st-idle' : x.status === 'worked' ? 'st-done' : 'st-idle'}">${IDEA_STATUS[x.status]}</span>${x.reply ? ` · 사장님: "${esc(x.reply)}"` : ''}${x.until && x.status === 'try' ? ` · ${esc(koDate(x.until, false))}까지 시험` : ''}</p></li>`).join('')}</ul>` };
  }
  const due = all.filter((x) => needsResult(x, ctx.today));
  const fresh = all.filter((x) => x.status === 'new');
  if (!due.length && !fresh.length) return null;
  const card = (x) => {
    const sim = similarIdeas(all, x);
    const en = enrich(s, x, ctx.today);
    return `<li class="idc">
      <p class="idc-t">${esc(x.text)}</p>
      <p class="muted small">${x.anon || !x.by ? '이름 없이' : esc(x.by)} · ${esc(koDate(localDay(x.at), false))} · <span class="tag">${IDEA_TAG[x.tag]}</span>${sim.length ? ` · <b>비슷한 말 ${sim.length}건 더</b>` : ''}</p>
      ${en.length ? `<ul class="idc-en">${en.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${needsResult(x, ctx.today)
        ? `<p class="small"><span class="stag st-soon">! 2주 시험 끝</span> 어땠나요?</p><div class="row-actions"><button class="btn small" data-act="idea-set" data-id="${x.id}" data-v="worked">잘 됐어요</button><button class="btn small ghost" data-act="idea-set" data-id="${x.id}" data-v="meh">별로였어요</button><button class="btn small ghost" data-act="idea-set" data-id="${x.id}" data-v="try">2주 더</button></div>`
        : `<input class="in small-in" id="idr-${x.id}" data-idea-reply="${x.id}" placeholder="한 줄 답 (선택)" value="${esc(x.reply || '')}">
           <div class="row-actions"><button class="btn small primary" data-act="idea-set" data-id="${x.id}" data-v="try">해 보자</button><button class="btn small ghost" data-act="idea-set" data-id="${x.id}" data-v="later">나중에</button><button class="btn small ghost" data-act="idea-set" data-id="${x.id}" data-v="no">이번엔 안 해요</button></div>`}
    </li>`;
  };
  const list = [...due, ...fresh].slice(0, 3);
  return { id: 'ideas', size: 'wide', urgency: due.length ? 72 : 58, html: `<div class="sec-head"><h2>팀 아이디어</h2><span class="car-count">${fresh.length + due.length}건</span></div><ul class="idl">${list.map(card).join('')}</ul><a class="link more-link" href="#stock">아이디어 전체 ›</a>` };
}

// 기록실: 근무·위생·현금 초안 + 아이디어 전체
export function draftsSection(ctx, acc) {
  const s = ctx.state;
  const sh = (s.shifts || []).slice(-30).reverse();
  const hy = (s.hygiene || []).slice(-40).reverse();
  const cs = (s.cash || []).slice(-30).reverse();
  const ids = (s.ideas || []).slice().reverse();
  return [
    acc('ideas-all', `아이디어 <span class="muted">${ids.length}</span>`, ids.length ? `<ul class="log">${ids.map((x) => `<li><time>${esc(koDate(localDay(x.at), false))}</time><span>${esc(x.text)}${x.reply ? ` <span class="muted small">— ${esc(x.reply)}</span>` : ''}</span><b>${IDEA_STATUS[x.status]}</b></li>`).join('')}</ul>` : '<p class="note">아직 없습니다. 입력창에서 "아이디어:"로 시작하거나, 교대·마감 루틴 끝에서 남길 수 있습니다.</p>'),
    acc('shifts', `근무 기록 <span class="muted">초안 · ${sh.length}</span>`, sh.length ? `<ul class="log">${sh.map((x) => `<li><time>${esc(koDate(localDay(x.start), false))}</time><span>${esc(x.name)} ${esc(hhmm(x.start))}–${x.end ? esc(hhmm(x.end)) : '<b>근무 중</b>'}</span><b>${x.end ? `${formatNum(shiftHours(x), 2)}시간` : ''}</b></li>`).join('')}</ul><p class="note">시작·끝·길이를 남기는 초안입니다. 법적 근무 기록으로 쓰려면 세무사·노무 전문가와 형식을 확인하세요.</p>` : '<p class="note">오픈·교대·마감 루틴에서 이름을 누르면 남습니다.</p>'),
    acc('hygiene', `온도 기록 <span class="muted">초안 · ${hy.length}</span>`, hy.length ? `<ul class="log">${hy.map((x) => `<li><time>${esc(koDate(localDay(x.at), false))} ${esc(hhmm(x.at))}</time><span>${esc(x.device)} ${formatNum(x.temp, 1)}°C${x.action ? ` · ${esc(x.action)}` : ''}</span><b>${x.ok === false ? '<span class="stag st-late">! 넘음</span>' : '✓'} ${esc(x.by)}</b></li>`).join('')}</ul>` : '<p class="note">오픈·납품 루틴에서 남습니다.</p>'),
    acc('cashlog', `현금 확인 <span class="muted">초안 · ${cs.length}</span>`, cs.length ? `<ul class="log">${cs.map((x) => `<li><time>${esc(koDate(x.day, false))}</time><span>센 현금 ${formatEuro(x.countedCents)}${x.zCents !== null ? ` · Z ${formatEuro(x.zCents)}` : ''}</span><b>${esc(x.by)}</b></li>`).join('')}</ul><p class="note">법적 현금출납부를 대신하지 않습니다.</p>` : '<p class="note">마감 루틴에서 남습니다.</p>'),
  ].join('');
}
