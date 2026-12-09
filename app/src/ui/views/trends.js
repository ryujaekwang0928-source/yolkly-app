// 가게 신문: 이달의 트렌드를 신문 1면처럼. 홈에는 1면 타일, #trends 에는 전체 지면.
// 지면: 1면(우리 업종 헤드라인) → 우리 업종 · 모든 가게 공통 · 다른 업종 (아코디언).
import { esc, acc } from '../dom.js';
import { icon } from '../icons.js';
import { CATS, TR_KIND, linkToShop, monthLabel, sourceCount } from '../../advisor/trends.js';
import { activeMember } from './inbox.js';

const catPicker = (cur) => `<div class="ex">${Object.entries(CATS).map(([k, v]) => `<button type="button" class="chip" data-act="set-cat" data-v="${k}" aria-pressed="${cur === k}">${esc(v)}</button>`).join('')}</div>`;

function itemCard(ctx, it, i) {
  const link = linkToShop(ctx.state, it);
  return `<article class="np-card">
    <p class="np-kick">${esc(TR_KIND[it.kind])}</p>
    <h4 class="np-ttl">${esc(it.title)}</h4>
    ${it.what ? `<p class="np-what">${esc(it.what)}</p>` : ''}
    ${link ? `<p class="np-mine"><b>우리 가게</b> ${esc(link.text)}</p>` : ''}
    ${it.action ? `<p class="np-act">해 볼 것 · ${esc(it.action)}</p>` : ''}
    <p class="np-src"><a href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">${esc(it.source)}</a>${it.date ? ` · ${esc(it.date)}` : ''}
      <button type="button" class="link-btn" data-act="tr-idea" data-i="${i}">팀에 묻기</button></p>
  </article>`;
}

// 홈 1면 타일 (사장·가게만)
export function trendsTile(ctx) {
  const s = ctx.state;
  if (s.profile.kind === 'home' || activeMember(s).role !== 'owner') return null;
  const t = ctx.ui.trends;
  if (!t) return null; // 아직 못 읽었거나 공유 저장소가 없음
  const cat = s.profile.category;
  if (!t.common && !Object.keys(t.cats || {}).length) return { id: 'trends', size: 'm', urgency: 12, html: `<h2 class="tb-h">가게 신문</h2><p class="muted small">매달 1일 아침에 이달의 트렌드가 나와요.</p>` };
  if (!cat) return { id: 'trends', size: 'wide', urgency: 50, html: `<div class="np-mast"><span>가게 신문</span><span>${esc(monthLabel(t.month))}</span></div><p class="small">어떤 가게인지 고르면 우리 업종 소식을 1면에 올려요.</p>${catPicker('')}` };
  const mine = (t.cats || {})[cat];
  const lead = mine || t.common;
  const heads = lead.items.slice(0, 2);
  const isNew = !ctx.state.settings.trendsSeen || ctx.state.settings.trendsSeen < t.month;
  return {
    id: 'trends', size: 'wide', urgency: isNew ? 60 : 22,
    html: `<a class="np-front" href="#trends">
      <div class="np-mast"><span>가게 신문</span><span>${esc(monthLabel(t.month))}${isNew ? ' · <b>새 호</b>' : ''}</span></div>
      <p class="np-head">${esc(lead.headline || lead.items[0].title)}</p>
      <ul class="np-brief">${heads.map((h) => `<li><span class="np-k">${esc(TR_KIND[h.kind])}</span>${esc(h.title)}</li>`).join('')}</ul>
      <p class="np-more">${esc(CATS[cat])}${mine ? '' : ' 소식은 이번 호에 없음'} · 출처 ${sourceCount([t.common, ...Object.values(t.cats || {})])}개 · 읽기 ›</p></a>`,
  };
}

// 전체 지면
export function trendsView(ctx) {
  const s = ctx.state;
  const t = ctx.ui.trends;
  const head = '<h1 class="sr-only">가게 신문</h1>';
  if (!t) return `${head}<p class="note">공유 저장소에 연결되면 보입니다. 이 화면은 아티팩트에서 열어야 합니다.</p>`;
  if (!t.common && !Object.keys(t.cats || {}).length) return `${head}<p class="note">아직 발행된 호가 없습니다. 매달 1일 아침에 나옵니다.</p>`;
  const cat = s.profile.category;
  const mine = cat ? (t.cats || {})[cat] : null;
  const all = [];
  const section = (iss) => iss.items.map((it) => { all.push(it); return itemCard(ctx, it, all.length - 1); }).join('');
  const lead = mine || t.common;
  const parts = [];
  if (mine) parts.push(acc('np-mine', `우리 업종 · ${esc(CATS[cat])} <span class="muted">${mine.items.length}</span>`, `${section(mine)}${mine.watch ? `<p class="np-watch">다음 달까지 지켜볼 것 · ${esc(mine.watch)}</p>` : ''}`, { open: true }));
  if (t.common) parts.push(acc('np-common', `모든 가게 공통 <span class="muted">${t.common.items.length}</span>`, `${section(t.common)}${t.common.watch ? `<p class="np-watch">다음 달까지 지켜볼 것 · ${esc(t.common.watch)}</p>` : ''}`, { open: !mine }));
  const others = Object.entries(t.cats || {}).filter(([k]) => k !== cat);
  if (others.length) parts.push(acc('np-others', `다른 업종 엿보기 <span class="muted">${others.length}</span>`, others.map(([k, iss]) => `<h3 class="np-sec">${esc(CATS[k] || k)}</h3><p class="np-sub">${esc(iss.headline)}</p>${section(iss)}`).join('')));
  ctx.ui.trendItems = all;
  return `${head}
    <div class="np-paper">
      <div class="np-mast big"><span>가게 신문</span><span>${esc(monthLabel(t.month))}</span></div>
      <p class="np-dek">${cat ? `${esc(CATS[cat])} 사장님을 위한 이달의 바깥 소식` : '이달의 바깥 소식'} · 출처 ${sourceCount([t.common, ...Object.values(t.cats || {})])}개 · 모든 글에 출처와 날짜</p>
      <h2 class="np-head big">${esc(lead.headline || lead.items[0].title)}</h2>
      ${cat ? '' : `<p class="small">어떤 가게인지 고르면 우리 업종 소식이 맨 앞에 와요.</p>${catPicker('')}`}
      ${parts.join('')}
      <p class="muted small">Claude가 매달 1일 웹에서 모아 요약합니다. 숫자는 출처에 적힌 그대로이며, 결정 전에 원문을 확인하세요. ${cat ? `<button type="button" class="link-btn" data-act="cat-change">업종 바꾸기</button>` : ''}</p>
      ${ctx.ui.catEdit ? catPicker(cat) : ''}
    </div>`;
}
