// 흐름 그래프 화면. 5층을 왼쪽→오른쪽으로 놓고, 점을 누르면 원인·결과 길만 밝힌다.
// 좁은 화면에서는 옆으로 밀어서 본다(사진첩과 같은 손버릇). 아래 '고른 흐름' 문장은 폭과 상관없이 읽힌다.
import { esc } from '../dom.js';
import { buildFlow, pathOf } from '../../advisor/flow.js';

const NW = 148, NH = 52, CW = 176, RG = 14, TOP = 34, PAD = 10;
const TONE = { ok: '정상', warn: '주의', bad: '위험', idle: '조용' };

function layout(flow) {
  const pos = {};
  const rows = flow.layers.map(() => 0);
  for (const n of flow.nodes) {
    const r = rows[n.layer]++;
    pos[n.id] = { x: PAD + n.layer * CW, y: TOP + r * (NH + RG) };
  }
  const h = TOP + Math.max(...rows) * (NH + RG) + PAD;
  const w = PAD * 2 + (flow.layers.length - 1) * CW + NW + 28; // 오른쪽 고리선 자리
  return { pos, w, h };
}

function edgePath(a, b) {
  if (Math.abs(a.x - b.x) < 1) {
    const x = a.x + NW, y1 = a.y + NH / 2, y2 = b.y + NH / 2;
    return `M${x} ${y1} C${x + 22} ${y1} ${x + 22} ${y2} ${x} ${y2}`;
  }
  const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2, mx = (x1 + x2) / 2;
  return `M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}`;
}

export function flowSection(ctx, { compact = false } = {}) {
  const flow = buildFlow(ctx.state, ctx.today, { checkPass: ctx.check.allPass });
  const sel = ctx.ui.flowSel && flow.nodes.find((n) => n.id === ctx.ui.flowSel) ? ctx.ui.flowSel : null;
  const path = sel ? pathOf(flow, sel) : null;
  const { pos, w, h } = layout(flow);
  const byId = Object.fromEntries(flow.nodes.map((n) => [n.id, n]));
  const heads = flow.layers.map((l, i) => `<text class="fl-h" x="${PAD + i * CW + NW / 2}" y="18" text-anchor="middle">${esc(l)}</text>`).join('');
  const edges = flow.edges.map((e) => {
    const on = path ? path.edges.has(`${e.from}>${e.to}`) : false;
    const live = byId[e.from].tone !== 'idle';
    return `<path class="fl-e${live ? ' live' : ''}${on ? ' on' : ''}${path && !on ? ' dim' : ''}" d="${edgePath(pos[e.from], pos[e.to])}"/>`;
  }).join('');
  const nodes = flow.nodes.map((n) => {
    const p = pos[n.id];
    const on = path ? path.nodes.has(n.id) : true;
    return `<g class="fl-n t-${n.tone}${sel === n.id ? ' sel' : ''}${on ? '' : ' dim'}" data-act="flow-node" data-id="${n.id}" role="button" tabindex="0" aria-pressed="${sel === n.id}" aria-label="${esc(`${n.label}, ${n.value}, ${TONE[n.tone]}`)}" transform="translate(${p.x} ${p.y})">
      <rect width="${NW}" height="${NH}" rx="12"/>
      <circle class="fl-dot" cx="14" cy="${NH / 2}" r="5"/>
      <text class="fl-l" x="26" y="21">${esc(n.label)}</text>
      <text class="fl-v" x="26" y="39">${esc(n.value)}</text>
    </g>`;
  }).join('');
  let detail = '';
  if (sel) {
    const n = byId[sel];
    const up = flow.nodes.filter((x) => path.up.has(x.id) && x.id !== sel).sort((a, b) => a.layer - b.layer);
    const down = flow.nodes.filter((x) => path.down.has(x.id) && x.id !== sel).sort((a, b) => a.layer - b.layer);
    const chip = (x) => `<button type="button" class="fl-chip t-${x.tone}" data-act="flow-node" data-id="${x.id}">${esc(x.label)}</button>`;
    detail = `<div class="fl-detail t-${n.tone}">
      <p class="fl-dh"><b>${esc(n.label)}</b> <span class="tag">${TONE[n.tone]}</span>${n.value !== TONE[n.tone] ? ` <span class="fl-dv">${esc(n.value)}</span>` : ""}</p>
      <p>${esc(n.what)}</p>
      ${up.length ? `<p class="fl-row"><span class="muted">무엇에서 오나</span>${up.map(chip).join('<span class="arr">›</span>')}</p>` : ''}
      ${down.length ? `<p class="fl-row"><span class="muted">무엇으로 가나</span>${down.map(chip).join('<span class="arr">›</span>')}</p>` : ''}
      <div class="row-actions"><a class="btn" href="${n.href}">이 화면 열기</a><button class="btn ghost" data-act="flow-node" data-id="${n.id}">선택 풀기</button></div>
    </div>`;
  }
  const hot = flow.nodes.filter((n) => n.tone === 'bad' || n.tone === 'warn');
  return `<div class="flow${compact ? ' compact' : ''}">
    <div class="fl-scroll" tabindex="0" aria-label="흐름 그래프, 옆으로 밀어 보기">
      <svg class="fl-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="group" aria-label="가게 데이터 흐름">${heads}${edges}${nodes}</svg>
    </div>
    ${detail || `<p class="note">점을 누르면 그 점이 어디서 와서 어디로 가는지만 밝아집니다.${hot.length ? ` 지금 살펴볼 점: ${hot.slice(0, 3).map((x) => `<button type="button" class="fl-chip t-${x.tone}" data-act="flow-node" data-id="${x.id}">${esc(x.label)}</button>`).join(' ')}` : ''}</p>`}
  </div>`;
}

// 홈 타일용 작은 판: 지금 살펴볼 점 몇 개와 '어디서 와서 어디로' 한 줄
export function flowMini(ctx) {
  const flow = buildFlow(ctx.state, ctx.today, { checkPass: ctx.check.allPass });
  const hot = flow.nodes.filter((n) => n.tone === 'bad' || n.tone === 'warn').sort((a, b) => (b.tone === 'bad') - (a.tone === 'bad') || b.layer - a.layer);
  const live = flow.nodes.filter((n) => n.tone !== 'idle').length;
  if (!hot.length) return `<p class="muted">점 ${flow.nodes.length}개 중 ${live}개가 움직이고 있고, 살펴볼 곳은 없습니다.</p>`;
  const top = hot[0];
  const p = pathOf(flow, top.id);
  const chain = flow.nodes.filter((x) => p.up.has(x.id)).sort((a, b) => a.layer - b.layer).slice(-3);
  return `<p class="fl-chain">${chain.map((x) => `<span class="fl-chip t-${x.tone}">${esc(x.label)}</span>`).join('<span class="arr">›</span>')}</p>
    <p class="muted small">살펴볼 점 ${hot.length}개 · ${hot.slice(1, 4).map((x) => esc(x.label)).join(', ')}</p>`;
}
