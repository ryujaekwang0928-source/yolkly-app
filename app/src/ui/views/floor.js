// 살아있는 3D 가게 지도 — 화면 (바닐라 캔버스, 외부 3D 라이브러리 없음)
// 보기: 360° 돌리기(드래그) · 탑뷰↔입체(기울기) · 핀치 줌 · 블록을 누르면 상태·1분 가이드·바로 하기
// 시뮬레이션: 블록 끌어 옮기기(바닥 역투영 + 25cm 격자) · 90° 돌리기 · 좌석·크기 · 더하기·지우기 · 동선 그리기 · 프리셋
// 저장은 사장만 (직원은 이 기기 안의 연습용 시뮬레이션만, 저장 버튼 없음). 지도에는 사람이 없다.
import { esc } from '../dom.js';
import { T } from '../i18n.js';
import { icon } from '../icons.js';
import {
  ITEM_TYPES, TYPE_KO, TYPE_DE, FLOW_KO, LIMITS, activePreset, newItem, snap, guideFor, itemStatus,
  savePreset, removePreset, useAsActive, normalizePreset, normalizeRoom, newFloorId, switchMode,
} from '../../floor/model.js';
import { PHOTO_MAX, PHOTO_BYTES, photosToDraft } from '../../floor/vision.js';
import { camera, project, unproject, buildScene, hitTest, footprint, LIGHT, PITCH, ZOOM, clamp } from '../../floor/project.js';

const typeName = (t) => T(TYPE_KO[t] || t, TYPE_DE[t] || t);
const FLOW_COLOR = { serving: [59, 130, 246], clearing: [245, 140, 30], kitchen: [168, 85, 247] };
const RING = { ok: [16, 185, 129], alert: [239, 68, 68], none: [156, 163, 175] };
const BASE = { wall: [226, 229, 234], fridge: [205, 222, 238], freezer: [190, 210, 238], storage: [224, 208, 182], counter: [214, 214, 208], stove: [116, 121, 128], sink: [196, 210, 218], machine: [92, 98, 108], table: [234, 220, 198], chair: [206, 196, 182] };
const clone = (x) => JSON.parse(JSON.stringify(x));

export function floorState(ui) {
  if (!ui.floor) ui.floor = { yaw: -28, pitch: PITCH.tilt, zoom: 1.25, viewId: '', mode: 'view', draft: null, sel: '', drawing: null, notify: false, photo: null, sheetId: '', newName: '', full: false, tools: true, nativeFull: false };
  return ui.floor;
}

export function floorView(ctx) {
  const s = ctx.state;
  if (!s.floorMap) return `<section class="band"><p class="muted">${T('집 모드에는 가게 지도가 없어요.', 'Im Haushalt-Modus gibt es keine Karte.')}</p></section>`;
  return `<section class="fl3" id="fl3">
    <div class="fl3-stage">
      <canvas class="fl3-cv" style="touch-action:none" role="img" aria-label="${T('3D 가게 지도', '3D-Karte des Betriebs')}"></canvas>
      <div class="fl3-banner" data-fl-banner hidden></div>
      <div class="fl3-cam">
        <button type="button" data-fl="full" aria-pressed="false" aria-label="${T('최대 화면', 'Vollbild')}"><span aria-hidden="true">⛶</span></button>
        <button type="button" data-fl="tools" class="fl3-only-full" aria-pressed="true" aria-label="${T('도구 열고 닫기', 'Werkzeuge')}">${T('도구', 'Tools')}</button>
        <button type="button" data-fl="tilt" aria-label="${T('탑뷰와 입체 보기 바꾸기', 'Draufsicht / 3D')}">${T('탑뷰', '2D')}</button>
        <button type="button" data-fl="zoom" data-v="1" aria-label="${T('크게', 'Vergrößern')}">+</button>
        <button type="button" data-fl="zoom" data-v="-1" aria-label="${T('작게', 'Verkleinern')}">−</button>
        <button type="button" data-fl="reset" aria-label="${T('처음 시점', 'Ansicht zurücksetzen')}">⟲</button>
      </div>
    </div>
    <div class="fl3-panel" data-fl-panel></div>
    <div class="fl3-sheet" data-fl-sheet hidden></div>
  </section>`;
}

// api: { ctx, owner, canPhotos, ai, compressPhoto, toast }
export function mountFloor(root, api) {
  const { ctx } = api;
  const st = floorState(ctx.ui);
  const cv = root.querySelector('.fl3-cv');
  const panel = root.querySelector('[data-fl-panel]');
  const sheet = root.querySelector('[data-fl-sheet]');
  const banner = root.querySelector('[data-fl-banner]');
  const g = cv.getContext('2d');
  if (!g) { panel.innerHTML = `<p class="muted">${T('이 기기에서는 3D 지도를 그릴 수 없어요.', 'Dieses Gerät kann die 3D-Karte nicht zeichnen.')}</p>`; return () => {}; }
  let alive = true;
  let raf = 0;
  let scene = [];
  let cam = null;
  let tween = null;
  let statusCache = null;

  const fm = () => ctx.state.floorMap;
  const viewPreset = () => activePreset(fm(), st.viewId);
  const simOn = () => st.mode === 'sim' && Boolean(st.draft);
  const preset = () => (simOn() ? st.draft.preset : viewPreset());
  const room = () => (simOn() ? st.draft.room : fm().room);
  if (!fm().presets.some((p) => p.id === st.viewId)) st.viewId = fm().activePresetId;
  const statusOf = () => {
    if (statusCache) return statusCache;
    const p = preset(); const cache = {}; const map = {};
    for (const it of p.items) map[it.id] = itemStatus(ctx.state, it, ctx.today, p, cache);
    statusCache = map;
    return map;
  };
  const dirty = () => { statusCache = null; };

  // ── 그리기 ──
  const theme = () => {
    const bg = getComputedStyle(document.body).backgroundColor || 'rgb(245,245,247)';
    const m = bg.match(/\d+(\.\d+)?/g) || [245, 245, 247];
    const dark = (Number(m[0]) * 0.299 + Number(m[1]) * 0.587 + Number(m[2]) * 0.114) < 110;
    return dark
      ? { dark, bg: '#0b0f14', floor: '#121821', grid: 'rgba(148,163,184,.13)', edge: 'rgba(148,163,184,.45)', ink: '#e8edf3', pill: 'rgba(15,20,27,.82)', line: 'rgba(0,0,0,.35)', k: 0.78 }
      : { dark, bg: '#eef1f4', floor: '#f8f9fb', grid: 'rgba(100,116,139,.16)', edge: 'rgba(71,85,105,.45)', ink: '#111827', pill: 'rgba(255,255,255,.9)', line: 'rgba(15,23,42,.18)', k: 1 };
  };
  const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const poly = (pts) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.closePath(); };

  function size() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth || 360; const h = cv.clientHeight || 320;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function draw(t = performance.now()) {
    if (!alive) return;
    const { w, h } = size();
    const th = theme();
    const rm = room();
    const p = preset();
    if (tween) {
      const k = Math.min(1, (t - tween.t0) / 420);
      const e = 1 - (1 - k) ** 3;
      for (const key of Object.keys(tween.to)) st[key] = tween.from[key] + (tween.to[key] - tween.from[key]) * e;
      if (k >= 1) tween = null;
    }
    // 최대 화면에서 넓은 화면은 오른쪽에 도구 패널이 떠 있다: 가려지지 않는 곳의 가운데로
    let right = w;
    if (st.full && st.tools && w >= 760) { const pr = panel.getBoundingClientRect(); const cr = cv.getBoundingClientRect(); if (pr.width) right = Math.max(w * 0.4, pr.left - cr.left - 12); }
    cam = camera({ yaw: st.yaw, pitch: st.pitch, zoom: st.zoom, w, h, room: rm, right });
    g.clearRect(0, 0, w, h);
    g.fillStyle = th.bg; g.fillRect(0, 0, w, h);
    // 바닥 + 1m 격자
    const P = (x, y, z = 0) => project(cam, [x, y, z]);
    const corners = [P(0, 0), P(rm.width, 0), P(rm.width, rm.depth), P(0, rm.depth)];
    if (corners.every(Boolean)) {
      g.fillStyle = th.floor; poly(corners); g.fill();
      g.strokeStyle = th.grid; g.lineWidth = 1;
      g.beginPath();
      for (let x = 1; x < rm.width; x += 1) { const a = P(x, 0); const b = P(x, rm.depth); if (a && b) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } }
      for (let y = 1; y < rm.depth; y += 1) { const a = P(0, y); const b = P(rm.width, y); if (a && b) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } }
      g.stroke();
      g.strokeStyle = th.edge; g.lineWidth = 1.5; poly(corners); g.stroke();
      // 입구 쪽 표시
      const e1 = P(rm.width / 2 - 0.6, 0); const e2 = P(rm.width / 2 + 0.6, 0);
      if (e1 && e2) { g.strokeStyle = rgba([59, 130, 246], 0.9); g.lineWidth = 3; g.beginPath(); g.moveTo(e1.x, e1.y); g.lineTo(e2.x, e2.y); g.stroke(); }
    }
    scene = buildScene(cam, p.items);
    const stat = statusOf();
    // 바닥 그림자 (빛 반대쪽으로 높이만큼)
    g.save();
    g.shadowColor = th.dark ? 'rgba(0,0,0,.6)' : 'rgba(15,23,42,.22)';
    g.shadowBlur = 10;
    g.fillStyle = th.dark ? 'rgba(0,0,0,.35)' : 'rgba(15,23,42,.10)';
    for (const b of scene) {
      if (b.it.type === 'wall') continue;
      const off = (b.z0 + b.it.h) * 0.32;
      const fp = footprint(b.it).map(([x, y]) => P(x - LIGHT[0] * off, y - LIGHT[1] * off, 0.001));
      const base = footprint(b.it).map(([x, y]) => P(x, y, 0.001));
      if (fp.every(Boolean) && base.every(Boolean)) { poly([...base, ...fp]); g.fill(); poly(fp); g.fill(); }
    }
    g.restore();
    // 설비 상태 바닥 빛 (냉장·냉동)
    for (const it of p.items) {
      const ring = stat[it.id] && stat[it.id].ring;
      if (!ring) continue;
      const rad = Math.max(it.w, it.d) / 2 + 0.38;
      const pts = [];
      for (let i = 0; i < 32; i += 1) { const a = (i / 32) * Math.PI * 2; const q = P(it.x + Math.cos(a) * rad, it.y + Math.sin(a) * rad, 0.01); if (q) pts.push(q); }
      if (pts.length < 32) continue;
      const pulse = ring === 'alert' ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t / 220)) : 1;
      g.save();
      g.fillStyle = rgba(RING[ring], 0.14 * pulse);
      poly(pts); g.fill();
      g.shadowColor = rgba(RING[ring], 0.9 * pulse); g.shadowBlur = ring === 'none' ? 4 : 16;
      g.strokeStyle = rgba(RING[ring], ring === 'none' ? 0.6 : 0.95 * pulse); g.lineWidth = ring === 'none' ? 2 : 3;
      poly(pts); g.stroke();
      g.restore();
    }
    // 동선: 바닥 위 빛줄기 + 흐르는 점 + 화살표
    const flows = [...p.flows, ...(st.drawing && st.drawing.points.length ? [{ id: '_draw', kind: st.drawing.kind, points: st.drawing.points, drawing: true }] : [])];
    for (const f of flows) {
      const pts = f.points.map((q) => P(q.x, q.y, 0.02)).filter(Boolean);
      if (pts.length < 1) continue;
      const col = FLOW_COLOR[f.kind];
      g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
      if (pts.length >= 2) {
        g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)));
        g.strokeStyle = rgba(col, 0.22); g.lineWidth = 9; g.shadowColor = rgba(col, 0.8); g.shadowBlur = 14; g.stroke();
        g.shadowBlur = 0; g.setLineDash([2, 11]); g.lineDashOffset = -((t / 28) % 13); g.strokeStyle = rgba(col, f.drawing ? 0.6 : 1); g.lineWidth = 3; g.stroke();
        g.setLineDash([]);
        // 화살표: 마디마다
        for (let i = 1; i < pts.length; i += 1) {
          const a = pts[i - 1]; const b = pts[i];
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const m = i === pts.length - 1 ? b : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          g.fillStyle = rgba(col, 0.95);
          g.beginPath(); g.moveTo(m.x + Math.cos(ang) * 7, m.y + Math.sin(ang) * 7); g.lineTo(m.x + Math.cos(ang + 2.5) * 7, m.y + Math.sin(ang + 2.5) * 7); g.lineTo(m.x + Math.cos(ang - 2.5) * 7, m.y + Math.sin(ang - 2.5) * 7); g.closePath(); g.fill();
        }
        // 흐르는 빛
        const lens = []; let total = 0;
        for (let i = 1; i < pts.length; i += 1) { const L = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); lens.push(L); total += L; }
        if (total > 0) {
          let d = ((t / 2400) % 1) * total; let i = 0;
          while (i < lens.length - 1 && d > lens[i]) { d -= lens[i]; i += 1; }
          const k = lens[i] ? d / lens[i] : 0;
          const q = { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
          g.fillStyle = '#fff'; g.shadowColor = rgba(col, 1); g.shadowBlur = 18;
          g.beginPath(); g.arc(q.x, q.y, 4, 0, Math.PI * 2); g.fill();
        }
      }
      if (f.drawing) { g.shadowBlur = 0; g.fillStyle = rgba(col, 1); for (const q of pts) { g.beginPath(); g.arc(q.x, q.y, 5, 0, Math.PI * 2); g.fill(); } }
      g.restore();
    }
    // 블록 (먼 것부터): 윗면은 밝게, 옆면은 빛 방향에 따라
    for (const b of scene) {
      const base = BASE[b.chair ? 'chair' : b.it.type] || [210, 210, 210];
      const sel = !b.chair && (st.sel === b.it.id || st.sheetId === b.it.id);
      for (const f of b.faces) {
        const k = (f.kind === 'top' ? Math.max(0.9, f.shade) : f.shade * 0.88) * th.k;
        const wall = b.it.type === 'wall';
        g.fillStyle = rgba([base[0] * k, base[1] * k, base[2] * k], wall ? (sel ? 0.7 : 0.3) : 1);
        poly(f.pts); g.fill();
        g.strokeStyle = sel ? rgba([59, 130, 246], 1) : wall ? th.edge : th.line; g.lineWidth = sel ? 2 : 0.8;
        g.stroke();
      }
    }
    // 위에 뜨는 것: 이름표 · 재고 배지 · 바통 핀 (겹치는 이름표는 덜 중요한 것부터 숨긴다)
    const FONT = '600 11px Figtree, "Noto Sans KR", system-ui, sans-serif';
    g.font = FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tags = [];
    for (const b of scene) {
      if (b.chair) continue;
      const it = b.it;
      const top = P(it.x, it.y, b.z0 + it.h);
      if (!top) continue;
      const s0 = stat[it.id] || {};
      const rank = (st.sel === it.id || st.sheetId === it.id ? 100 : 0) + (s0.ring === 'alert' || s0.badge || (s0.pins && s0.pins.length) ? 50 : 0) + (it.type === 'table' ? 0 : it.type === 'wall' ? -20 : 20) - b.depth;
      tags.push({ it, top, s0, rank });
    }
    tags.sort((a, b) => b.rank - a.rank);
    const taken = [];
    const free = (r) => !taken.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
    for (const { it, top, s0 } of tags) {
      const showLabel = it.type !== 'wall' || st.sel === it.id;
      if (showLabel) {
        const text = it.type === 'table' && it.seats ? `${it.label} · ${it.seats}` : it.label;
        const tw = g.measureText(text).width + 12;
        const y = top.y - 14;
        const rect = { x: top.x - tw / 2, y: y - 9, w: tw, h: 18 };
        if (free(rect) || st.sel === it.id || st.sheetId === it.id) {
          taken.push(rect);
          g.fillStyle = th.pill; g.beginPath(); g.roundRect ? g.roundRect(rect.x, rect.y, tw, 18, 9) : g.rect(rect.x, rect.y, tw, 18); g.fill();
          g.fillStyle = th.ink; g.fillText(text, top.x, y + 0.5);
        }
      }
      if (s0.badge) {
        const bx = top.x + 16; const by = top.y - 32;
        g.save(); g.shadowColor = 'rgba(245,179,1,.9)'; g.shadowBlur = 10;
        g.fillStyle = '#f5b301'; g.beginPath(); g.arc(bx, by, 9, 0, Math.PI * 2); g.fill(); g.restore();
        g.fillStyle = '#1f1500'; g.font = '800 12px system-ui, sans-serif'; g.fillText('!', bx, by + 0.5);
        g.font = FONT;
      }
      if (s0.pins && s0.pins.length) {
        const bob = Math.sin(t / 380) * 3;
        g.font = '18px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
        g.fillText('📌', top.x - 16, top.y - 34 + bob);
        g.font = FONT;
      }
    }
    const animate = tween || p.flows.length || (st.drawing && st.drawing.points.length > 1) || Object.values(stat).some((x) => x.ring === 'alert' || (x.pins && x.pins.length));
    if (animate && !document.hidden) { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
  }
  const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); };

  // ── 손가락 ──
  const pointers = new Map();
  let gesture = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const sim = () => st.mode === 'sim' && st.draft;
  const itemById = (id) => preset().items.find((x) => x.id === id);
  function clampItem(it) {
    const rm = room();
    const sw = it.rotation % 180 ? it.d : it.w; const sd = it.rotation % 180 ? it.w : it.d;
    it.x = clamp(snap(it.x), Math.min(sw / 2, rm.width / 2), Math.max(rm.width - sw / 2, rm.width / 2));
    it.y = clamp(snap(it.y), Math.min(sd / 2, rm.depth / 2), Math.max(rm.depth - sd / 2, rm.depth / 2));
  }
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = pos(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: st.zoom };
      return;
    }
    const id = cam ? hitTest(scene, p.x, p.y) : null;
    if (sim() && !st.drawing && id) {
      const it = itemById(id);
      const f = unproject(cam, p.x, p.y);
      gesture = { kind: 'drag', id, start: p, moved: 0, off: f ? { x: it.x - f.x, y: it.y - f.y } : { x: 0, y: 0 } };
      return;
    }
    gesture = { kind: 'orbit', start: p, last: p, moved: 0, id };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    const p = pos(e);
    pointers.set(e.pointerId, p);
    if (gesture.kind === 'pinch' && pointers.size >= 2) {
      const [a, b] = [...pointers.values()];
      st.zoom = clamp(gesture.z0 * (Math.hypot(a.x - b.x, a.y - b.y) / (gesture.d0 || 1)), ZOOM.min, ZOOM.max);
      redraw(); return;
    }
    if (gesture.kind === 'orbit') {
      const dx = p.x - gesture.last.x; const dy = p.y - gesture.last.y;
      gesture.moved += Math.abs(dx) + Math.abs(dy);
      gesture.last = p;
      if (gesture.moved < 6) return;
      st.yaw = (st.yaw + dx * 0.4) % 360;
      st.pitch = clamp(st.pitch - dy * 0.3, PITCH.min, PITCH.max);
      redraw(); return;
    }
    if (gesture.kind === 'drag') {
      gesture.moved += Math.hypot(p.x - gesture.start.x, p.y - gesture.start.y);
      if (gesture.moved < 6) return;
      const f = unproject(cam, p.x, p.y);
      const it = itemById(gesture.id);
      if (!f || !it) return;
      it.x = f.x + gesture.off.x; it.y = f.y + gesture.off.y;
      clampItem(it);
      st.sel = it.id; st.draft.changed = true;
      dirty(); redraw();
    }
  });
  const up = (e) => {
    const g0 = gesture;
    pointers.delete(e.pointerId);
    if (pointers.size) return;
    gesture = null;
    if (!g0) return;
    const p = pos(e);
    if (g0.kind === 'drag') {
      if (g0.moved < 6) { st.sel = g0.id; paint(); }
      else { paint(); }
      redraw(); return;
    }
    if (g0.kind !== 'orbit' || g0.moved >= 6) return;
    // 누름
    if (sim() && st.drawing) {
      const f = unproject(cam, p.x, p.y);
      const rm = room();
      if (f && f.x >= 0 && f.y >= 0 && f.x <= rm.width && f.y <= rm.depth && st.drawing.points.length < LIMITS.points) {
        st.drawing.points.push({ x: snap(f.x), y: snap(f.y) });
        paint(); redraw();
      }
      return;
    }
    if (sim()) { st.sel = g0.id || ''; paint(); redraw(); return; }
    if (g0.id) openSheet(g0.id); else closeSheet();
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); gesture = null; });
  cv.addEventListener('wheel', (e) => { e.preventDefault(); st.zoom = clamp(st.zoom * (e.deltaY < 0 ? 1.1 : 0.9), ZOOM.min, ZOOM.max); redraw(); }, { passive: false });

  const tweenTo = (to) => { tween = { t0: performance.now(), from: Object.fromEntries(Object.keys(to).map((k) => [k, st[k]])), to }; redraw(); };

  // ── 아래 시트: ① 지금 상태 ② 1분 가이드 ③ 바로 하기 ──
  function statusLines(it, s0) {
    const out = [];
    if (s0.ring === 'ok') out.push(`<li class="ok">🟢 ${T(`오늘 온도 정상 · ${String(s0.temp.value).replace('.', ',')}°C`, `Temperatur heute ok · ${String(s0.temp.value).replace('.', ',')} °C`)}${s0.temp.by ? ` · ${esc(s0.temp.by)}` : ''}</li>`);
    if (s0.ring === 'alert') out.push(`<li class="bad">🔴 ${T(`기준 벗어남 · ${String(s0.temp.value).replace('.', ',')}°C (${it.type === 'freezer' ? '-18°C 이하' : '7°C 이하'}여야 해요)`, `Außerhalb der Grenze · ${String(s0.temp.value).replace('.', ',')} °C`)}</li>`);
    if (s0.ring === 'none') out.push(`<li>⚪ ${T('오늘 온도 기록이 아직 없어요', 'Heute noch keine Temperatur erfasst')}</li>`);
    if (s0.stock && s0.stock.length) out.push(`<li class="warn">🟡 ${esc(s0.stock.slice(0, 5).map((x) => `${x.name} ${x.level === 'out' ? T('떨어짐', 'leer') : T('적음', 'knapp')}`).join(', '))}</li>`);
    else if (it.type === 'storage') out.push(`<li>${T('떨어지거나 적은 재고 없음', 'Kein Engpass gemeldet')}</li>`);
    if (s0.ritual) out.push(`<li>${s0.ritual.done ? '✓' : '·'} ${T(s0.ritual.done ? '오늘 루틴 했어요' : '오늘 루틴 아직', s0.ritual.done ? 'Routine heute erledigt' : 'Routine heute offen')}</li>`);
    for (const pn of s0.pins || []) out.push(`<li>📌 ${esc(pn.text)}${pn.by ? ` <span class="muted">· ${esc(pn.by)}</span>` : ''}</li>`);
    if (!out.length) out.push(`<li class="muted">${T('이 블록에 연결된 기록이 없어요', 'Keine verknüpften Einträge')}</li>`);
    return `<ul class="fl3-st">${out.join('')}</ul>`;
  }
  function openSheet(id) {
    const it = itemById(id);
    if (!it) return closeSheet();
    st.sheetId = id;
    const s0 = statusOf()[id] || {};
    const gd = guideFor(it);
    const acts = [];
    if (it.type === 'fridge' || it.type === 'freezer') acts.push(`<button type="button" class="btn primary" data-act="tb-link" data-link="temp">${T('온도 기록', 'Temperatur erfassen')}</button>`);
    if (it.type === 'storage' || (it.linkedEntity && it.linkedEntity.kind === 'stock')) acts.push(`<button type="button" class="btn primary" data-act="tb-link" data-link="stock">${T('재고 남기기', 'Bestand eintragen')}</button>`, `<button type="button" class="btn ghost" data-act="cap-open">${T('말로 남기기', 'Per Sprache')}</button>`);
    sheet.innerHTML = `<div class="fl3-sh" role="dialog" aria-modal="false" aria-labelledby="fl3-sh-t">
      <header><h2 id="fl3-sh-t">${esc(it.label)} <span class="muted">${esc(typeName(it.type))}</span></h2><button type="button" class="icon-btn" data-fl="sheet-close" aria-label="${T('닫기', 'Schließen')}">${icon('x')}</button></header>
      <p class="ap-k">① ${T('지금 상태', 'Jetzt')}</p>${statusLines(it, s0)}
      ${gd.summary || gd.steps.length ? `<p class="ap-k">② ${T('신입용 1분 가이드', '1-Minuten-Anleitung')}</p><p class="small">${esc(gd.summary)}</p>${gd.steps.length ? `<ol class="fl3-guide">${gd.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}` : ''}
      ${acts.length ? `<p class="ap-k">③ ${T('바로 하기', 'Direkt erledigen')}</p><div class="row-actions">${acts.join('')}</div>` : ''}
    </div>`;
    sheet.hidden = false;
    redraw();
  }
  function closeSheet() { st.sheetId = ''; sheet.hidden = true; sheet.innerHTML = ''; redraw(); }

  // ── 패널 ──
  function paintBanner() {
    let msg = '';
    if (st.drawing) msg = `${T(`바닥을 차례로 눌러 ${FLOW_KO[st.drawing.kind]} 동선을 그리세요`, 'Tippe nacheinander auf den Boden')} · ${st.drawing.points.length}/${LIMITS.points}`;
    else if (simOn() && st.draft.source === 'photo') msg = T('AI가 사진으로 만든 초안이에요. 틀어진 가구만 손가락으로 옮긴 뒤 저장하세요.', 'Entwurf aus Fotos. Verschiebe, was nicht stimmt, und speichere.');
    else if (simOn() && st.draft.source === 'template') msg = T('사진으로 만들지 못해 업종 기본 배치에서 시작해요. 손으로 옮겨 맞춰 주세요.', 'Aus den Fotos ließ sich nichts lesen – Start mit der Standardvorlage.');
    banner.hidden = !msg;
    // 그리는 중에는 지도 위에서 바로 끝낼 수 있게 (아래로 내려가지 않아도)
    banner.innerHTML = esc(msg) + (st.drawing ? `<span class="row-actions"><button type="button" class="btn small primary" data-fl="draw-done" ${st.drawing.points.length < 2 ? 'disabled' : ''}>${T('완료', 'Fertig')}</button><button type="button" class="btn small" data-fl="draw-undo" ${st.drawing.points.length ? '' : 'disabled'}>${T('점 빼기', 'Zurück')}</button><button type="button" class="btn small ghost" data-fl="draw-cancel">${T('그만', 'Abbrechen')}</button></span>` : '');
  }
  const btn = (fl, label, extra = '', cls = 'btn small') => `<button type="button" class="${cls}" data-fl="${fl}" ${extra}>${label}</button>`;
  function paint() {
    paintBanner();
    const f = fm();
    const s = ctx.state;
    const p = preset();
    const chips = simOn()
      ? `<span class="chip on">${esc(p.name)}${st.draft.isNew ? ` · ${T('새 배치', 'neu')}` : ''}</span>`
      : f.presets.map((x) => `<button type="button" class="chip${x.id === st.viewId ? ' on' : ''}" data-fl="view-preset" data-id="${esc(x.id)}" aria-pressed="${x.id === st.viewId}">${esc(x.name)}${x.id === f.activePresetId ? ` <span class="muted small">${T('지금', 'aktiv')}</span>` : ''}</button>`).join('');
    const seg = `<div class="seg" role="group" aria-label="${T('모드', 'Modus')}">
      <button type="button" data-fl="mode" data-v="view" aria-pressed="${st.mode === 'view'}">${T('보기', 'Ansehen')}</button>
      <button type="button" data-fl="mode" data-v="sim" aria-pressed="${st.mode === 'sim'}">${T('시뮬레이션', 'Simulation')}</button></div>`;
    let body = '';
    if (st.mode === 'view') {
      const stat = statusOf();
      const equip = p.items.filter((x) => x.type !== 'wall' && x.type !== 'table');
      const chip = (s0) => [s0.ring === 'ok' ? '🟢' : s0.ring === 'alert' ? '🔴' : s0.ring === 'none' ? '⚪' : '', s0.badge ? '🟡' : '', s0.pins && s0.pins.length ? '📌' : ''].join('');
      const pending = st.draft && st.draft.changed ? `<div class="fl3-pending"><p class="small"><b>${T('저장하지 않은 시뮬레이션이 있어요', 'Ungespeicherte Simulation')}</b> · ${esc(st.draft.preset.name)}</p><div class="row-actions">${btn('mode', T('이어서 하기', 'Weitermachen'), 'data-v="sim"', 'btn small primary')}${btn('cancel', T('버리기', 'Verwerfen'), '', 'btn small ghost')}</div></div>` : '';
      body = `${pending}
        ${api.owner && st.viewId !== f.activePresetId ? `<p>${btn('use-active', T('이 배치를 지금 쓰는 배치로', 'Diese Aufstellung verwenden'))}</p>` : ''}
        <p class="small muted fl3-legend">🟢 ${T('온도 정상', 'ok')} · 🔴 ${T('기준 벗어남', 'außerhalb')} · ⚪ ${T('오늘 미기록', 'offen')} · 🟡 ${T('재고', 'Bestand')} · 📌 ${T('어제 마감 메모', 'Übergabe')} · <span style="color:#3b82f6">━</span> ${T('서빙', 'Service')} · <span style="color:#f58c1e">━</span> ${T('퇴식', 'Abräumen')}</p>
        <ul class="fl3-list">${equip.map((x) => `<li><button type="button" data-fl="open" data-id="${esc(x.id)}"><span>${esc(x.label)}</span><span class="muted small">${esc(typeName(x.type))}</span><span class="fl3-chip">${chip(stat[x.id] || {})}</span></button></li>`).join('')}</ul>
        ${api.owner && api.canPhotos() ? photoBlock() : ''}`;
    } else if (!st.draft) {
      body = `<p>${btn('sim-start', T('이 배치로 시뮬레이션 시작', 'Simulation starten'), '', 'btn primary')}</p>`;
    } else {
      const it = st.sel ? itemById(st.sel) : null;
      const rm = room();
      const edit = it ? `<div class="fl3-edit"><p class="ap-k">${T('고른 블록', 'Ausgewählt')}: ${esc(typeName(it.type))}</p>
        <label class="field"><span>${T('이름', 'Name')}</span><input class="in" data-fl-in="label" maxlength="30" value="${esc(it.label)}"></label>
        <div class="row-actions">${btn('rot', `⟳ 90°`)}${it.type === 'table' ? `${btn('seat', '−', 'data-v="-1" aria-label="좌석 빼기"')}<span>${T(`좌석 ${it.seats}`, `${it.seats} Plätze`)}</span>${btn('seat', '+', 'data-v="1" aria-label="좌석 더하기"')}` : ''}</div>
        <div class="row-actions"><span class="small">${T('가로', 'Breite')} ${String(it.w).replace('.', ',')}m</span>${btn('dim', '−', 'data-k="w" data-v="-1"')}${btn('dim', '+', 'data-k="w" data-v="1"')}
          <span class="small">${T('세로', 'Tiefe')} ${String(it.d).replace('.', ',')}m</span>${btn('dim', '−', 'data-k="d" data-v="-1"')}${btn('dim', '+', 'data-k="d" data-v="1"')}
          <span class="small">${T('높이', 'Höhe')} ${String(it.h).replace('.', ',')}m</span>${btn('dim', '−', 'data-k="h" data-v="-1"')}${btn('dim', '+', 'data-k="h" data-v="1"')}</div>
        <p>${btn('del', T('이 블록 지우기', 'Entfernen'), '', 'btn small ghost')}</p></div>` : `<p class="small muted">${T('블록을 끌어 옮기세요. 누르면 고를 수 있어요.', 'Blöcke ziehen zum Verschieben, antippen zum Auswählen.')}</p>`;
      body = `${edit}
        <div class="row-actions"><select class="in" data-fl-in="addtype" aria-label="${T('더할 블록', 'Block')}">${ITEM_TYPES.map((x) => `<option value="${x}">${esc(typeName(x))}</option>`).join('')}</select>${btn('add', T('블록 더하기', 'Hinzufügen'), p.items.length >= LIMITS.items ? 'disabled' : '')}</div>
        <p class="ap-k">${T('동선', 'Laufwege')}</p>
        ${st.drawing ? `<div class="row-actions">${btn('draw-done', T('완료', 'Fertig'), st.drawing.points.length < 2 ? 'disabled' : '', 'btn small primary')}${btn('draw-undo', T('점 하나 빼기', 'Punkt zurück'), st.drawing.points.length ? '' : 'disabled')}${btn('draw-cancel', T('그만', 'Abbrechen'), '', 'btn small ghost')}</div>`
          : `<div class="row-actions">${['serving', 'clearing', 'kitchen'].map((k) => btn('draw', `${T(`${FLOW_KO[k]} 그리기`, k === 'serving' ? 'Service' : k === 'clearing' ? 'Abräumen' : 'Küche')}`, `data-k="${k}" ${p.flows.length >= LIMITS.flows ? 'disabled' : ''}`)).join('')}</div>`}
        ${p.flows.length ? `<ul class="fl3-flows">${p.flows.map((x) => `<li><span style="color:${rgba(FLOW_COLOR[x.kind])}">━</span> ${esc(x.label)} <span class="muted small">${x.points.length}${T('점', ' Punkte')}</span> ${btn('flow-del', T('지우기', 'Löschen'), `data-id="${esc(x.id)}"`, 'btn small ghost')}</li>`).join('')}</ul>` : ''}
        <p class="ap-k">${T('공간 크기', 'Raumgröße')}</p>
        <div class="row-actions"><span class="small">${T('가로', 'Breite')} ${String(rm.width).replace('.', ',')}m</span>${btn('room', '−', 'data-k="width" data-v="-1"')}${btn('room', '+', 'data-k="width" data-v="1"')}<span class="small">${T('세로', 'Tiefe')} ${String(rm.depth).replace('.', ',')}m</span>${btn('room', '−', 'data-k="depth" data-v="-1"')}${btn('room', '+', 'data-k="depth" data-v="1"')}</div>
        ${api.owner ? `<div class="fl3-save">
          <label class="check"><input type="checkbox" data-fl-in="notify" ${st.notify ? 'checked' : ''}> ${T('내일 오픈 브리핑에 변경 알리기', 'In der Morgenübergabe ankündigen')}</label>
          <div class="row-actions">${btn('save', T('저장', 'Speichern'), '', 'btn primary')}${btn('cancel', T('그만두기', 'Verwerfen'), '', 'btn ghost')}</div>
          <div class="row-actions"><input class="in" data-fl-in="newname" maxlength="30" placeholder="${T('예: 12명 단체석', 'z. B. Gruppe 12')}" value="${esc(st.newName)}" aria-label="${T('새 프리셋 이름', 'Name')}">${btn('save-new', T('새 프리셋으로 저장', 'Als neue Aufstellung'), f.presets.length >= LIMITS.presets ? 'disabled' : '')}</div>
          ${!st.draft.isNew && f.presets.length > 1 ? `<p>${btn('preset-del', T('이 프리셋 지우기', 'Aufstellung löschen'), '', 'btn small ghost')}</p>` : ''}
        </div>` : `<p class="small muted">${T('연습용 시뮬레이션이에요. 바꾼 배치는 이 화면에만 있고 저장되지 않아요 (저장은 사장님만).', 'Nur zum Ausprobieren – wird nicht gespeichert.')}</p><p>${btn('cancel', T('처음대로', 'Zurücksetzen'), '', 'btn ghost')}</p>`}`;
    }
    panel.innerHTML = `<div class="fl3-presets">${chips}</div><div class="fl3-modes">${seg}</div>${body}`;
    tiltLabel();
  }
  // 탑뷰/입체 버튼 글자만 바꾼다 (아래 패널을 다시 그리지 않아 누르던 버튼이 사라지지 않게)
  function tiltLabel() { const tilt = root.querySelector('[data-fl="tilt"]'); if (tilt && alive) tilt.textContent = st.pitch > 80 ? T('입체', '3D') : T('탑뷰', '2D'); }
  function photoBlock() {
    const ph = st.photo;
    if (!ph) return `<p>${btn('photo-open', `📷 ${T('실제 공간 사진으로 3D 지도 만들기', 'Karte aus Fotos erstellen')}`, '', 'btn')}</p>`;
    return `<div class="fl3-photo"><p class="ap-k">📷 ${T('실제 공간 사진으로 3D 지도 만들기', 'Karte aus Fotos')}</p>
      <p class="small">${T('주방 또는 홀의 서로 다른 각도(코너)에서 2~4장 찍어주세요(약도 1장도 가능). 사각지대가 줄어 더 정확해져요.', '2–4 Fotos aus verschiedenen Ecken (auch eine Skizze geht).')}</p>
      <p class="small muted">${T('사진은 장당 200KB 이하로 줄여 보내고, 지도 초안을 만든 뒤 저장하지 않아요. 사람은 지도에 넣지 않아요.', 'Fotos werden verkleinert und nicht gespeichert.')}</p>
      <label class="btn small"><input type="file" accept="image/*" multiple data-fl-in="photos" hidden>${T('사진 고르기·찍기', 'Fotos wählen')}</label>
      <span class="small">${ph.files.length ? T(`${ph.files.length}장 골랐어요`, `${ph.files.length} Fotos`) : ''}</span>
      <div class="row-actions">${ph.busy ? `<span class="ib-busy" role="status"><span class="spin" aria-hidden="true"></span>${esc(ph.busy)}</span>` : `${btn('photo-go', T('3D 지도 만들기', 'Erstellen'), ph.files.length ? '' : 'disabled', 'btn small primary')}${btn('photo-close', T('닫기', 'Schließen'), '', 'btn small ghost')}`}</div></div>`;
  }

  // ── 최대 화면: 지도가 화면을 가득 채운다 (회의·짧은 의논·전체 구상용) ──
  // 노트북·안드로이드·아이패드는 브라우저 전체화면(문서 전체)도 함께. 아이폰 Safari는 웹의 전체화면을 막아 두어 화면 안에서 가득 채운다.
  // 문서 전체를 전체화면으로 하므로 다시 그려도 풀리지 않고, 알림·바로 하기 창도 그대로 보인다.
  const docFull = () => document.fullscreenElement || document.webkitFullscreenElement;
  function applyFull() {
    root.classList.toggle('fl3--full', st.full);
    root.classList.toggle('fl3--tools-off', st.full && !st.tools);
    document.documentElement.classList.toggle('fl3-lock', st.full);
    const fb = root.querySelector('[data-fl="full"]');
    if (fb) { fb.setAttribute('aria-pressed', String(st.full)); fb.setAttribute('aria-label', st.full ? T('최대 화면 끝내기', 'Vollbild beenden') : T('최대 화면', 'Vollbild')); fb.firstElementChild.textContent = st.full ? '✕' : '⛶'; }
    const tb = root.querySelector('[data-fl="tools"]');
    if (tb) tb.setAttribute('aria-pressed', String(st.tools));
    redraw();
  }
  function enterFull() {
    st.full = true;
    st.tools = window.innerWidth >= 760; // 넓은 화면은 도구를 옆에 펼치고, 휴대폰은 지도부터
    const el = document.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (req && !docFull()) {
      try { const r = req.call(el); st.nativeFull = true; if (r && r.catch) r.catch(() => { st.nativeFull = false; }); } catch { st.nativeFull = false; }
    }
    applyFull();
  }
  function exitFull() {
    st.full = false;
    if (st.nativeFull && docFull()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; try { const r = ex && ex.call(document); if (r && r.catch) r.catch(() => {}); } catch { /* 이미 나옴 */ } }
    st.nativeFull = false;
    applyFull();
  }
  // 사용자가 ESC·뒤로 가기로 브라우저 전체화면을 끝내면 지도도 작게
  const onFsChange = () => { if (!docFull() && st.nativeFull) { st.nativeFull = false; if (st.full) { st.full = false; applyFull(); } } };
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  const onKey = (e) => { if (e.key === 'Escape' && st.full && !st.nativeFull) exitFull(); };
  document.addEventListener('keydown', onKey);
  const toStage = () => { if (st.full) { if (!st.tools) return; if (window.innerWidth < 760) { st.tools = false; applyFull(); } return; } const el = root.querySelector('.fl3-stage'); if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  function startDraft(source = 'edit', d = null) {
    const vp = viewPreset();
    st.draft = d ? { ...d, isNew: true, changed: true } : { preset: clone(vp), room: clone(fm().room), source, isNew: false, changed: false };
    st.mode = 'sim'; st.sel = ''; st.drawing = null; closeSheet(); dirty();
  }
  function commitSave(opts) {
    try {
      const next = savePreset(ctx.state, st.draft.preset, { room: st.draft.room, notify: st.notify, ...opts });
      ctx.commit(next);
      st.viewId = next.floorMap.activePresetId;
      st.draft = null; st.mode = 'view'; st.sel = ''; st.drawing = null; st.newName = ''; dirty();
      api.toast(st.notify ? T('저장했어요. 내일 오픈 브리핑에 알려요.', 'Gespeichert – wird morgen angekündigt.') : T('저장했어요.', 'Gespeichert.'));
      st.notify = false;
    } catch (e) {
      api.toast(e.code === 'presets' ? T(`프리셋은 ${LIMITS.presets}개까지예요.`, `Höchstens ${LIMITS.presets} Aufstellungen.`) : T('저장하지 못했어요.', 'Nicht gespeichert.'));
    }
  }

  async function runPhotos() {
    const ph = st.photo;
    const files = ph.files.slice(0, PHOTO_MAX);
    ph.busy = T('사진을 줄이는 중…', 'Fotos werden verkleinert …'); paint();
    const images = [];
    for (const f of files) {
      try { const c = await api.compressPhoto(f, { maxBytes: PHOTO_BYTES }); images.push(`data:${c.mime};base64,${c.data}`); } catch { /* 못 연 사진은 건너뛴다 */ }
    }
    if (!alive) return;
    ph.busy = T('공간을 읽는 중… (30초쯤)', 'Raum wird gelesen …'); paint();
    const d = images.length ? await photosToDraft(ctx.state, images, api.ai) : { ...(await photosToDraft(ctx.state, [], null)), error: 'photo' };
    if (!alive) return;
    st.photo = null;
    startDraft(d.source, { preset: d.preset, room: d.room, source: d.source });
    if (d.error === 'floor-limit') api.toast(T('사진으로 3D 지도 만들기는 하루 2번까지예요. 내일 다시 돼요. 지금은 기본 배치를 손으로 옮겨 맞춰 주세요.', 'Heute schon 2× genutzt – morgen wieder.'));
    else if (d.error === 'daily-limit') api.toast(T('오늘 AI 정리는 다 썼어요. 내일 다시 돼요. 지금은 기본 배치를 손으로 옮겨 맞춰 주세요.', 'KI-Tageslimit erreicht.'));
    else if (d.error) api.toast(T('사진으로 만들지 못해 기본 배치로 시작해요.', 'Fotos nicht lesbar – Standardvorlage.'));
    paint(); redraw();
  }

  // ── 버튼 ──
  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-act]')) { if (sheet.contains(e.target)) closeSheet(); return; }
    const b = e.target.closest('[data-fl]');
    if (!b || b.disabled) return;
    const k = b.dataset.fl;
    const p = preset();
    const it = st.sel ? itemById(st.sel) : null;
    const touch = () => { if (st.draft) st.draft.changed = true; dirty(); paint(); redraw(); };
    switch (k) {
      case 'full': if (st.full) exitFull(); else enterFull(); return;
      case 'tools': st.tools = !st.tools; applyFull(); return;
      case 'tilt': tweenTo({ pitch: st.pitch > 80 ? PITCH.tilt : PITCH.top }); setTimeout(tiltLabel, 450); return;
      case 'zoom': tweenTo({ zoom: clamp(st.zoom * (Number(b.dataset.v) > 0 ? 1.25 : 0.8), ZOOM.min, ZOOM.max) }); return;
      case 'reset': tweenTo({ yaw: -28, pitch: PITCH.tilt, zoom: 1.25 }); setTimeout(tiltLabel, 450); return;
      case 'view-preset': st.viewId = b.dataset.id; closeSheet(); dirty(); paint(); redraw(); return;
      case 'use-active': if (api.owner) { ctx.commit(useAsActive(ctx.state, st.viewId)); api.toast(T('이 배치를 지금 쓰는 배치로 바꿨어요.', 'Aufstellung aktiv.')); } return;
      case 'mode': {
        const next = switchMode(st, b.dataset.v === 'sim' ? 'sim' : 'view', () => ({ preset: clone(viewPreset()), room: clone(fm().room), source: 'edit', isNew: false, changed: false }));
        Object.assign(st, next);
        closeSheet(); dirty(); paint(); redraw();
        if (st.mode === 'sim') setTimeout(toStage, 0);
        return;
      }
      case 'sim-start': Object.assign(st, switchMode(st, 'sim', () => ({ preset: clone(viewPreset()), room: clone(fm().room), source: 'edit', isNew: false, changed: false }))); dirty(); paint(); redraw(); return;
      case 'open': openSheet(b.dataset.id); return;
      case 'sheet-close': closeSheet(); return;
      case 'rot': if (it) { it.rotation = (it.rotation + 90) % 360; clampItem(it); touch(); } return;
      case 'seat': if (it && it.type === 'table') { it.seats = clamp((it.seats || 0) + Number(b.dataset.v), 0, LIMITS.seats); touch(); } return;
      case 'dim': if (it) { const key = b.dataset.k; const step = key === 'h' ? 0.1 : 0.1; it[key] = Math.round(clamp(it[key] + Number(b.dataset.v) * step, key === 'h' ? LIMITS.h[0] : LIMITS.size[0], key === 'h' ? LIMITS.h[1] : key === 'w' ? room().width : room().depth) * 100) / 100; clampItem(it); touch(); } return;
      case 'del': if (it) { p.items = p.items.filter((x) => x.id !== it.id); st.sel = ''; touch(); } return;
      case 'add': {
        if (p.items.length >= LIMITS.items) return;
        const type = (panel.querySelector('[data-fl-in="addtype"]') || {}).value || 'table';
        const c = cam && unproject(cam, cam.cx, cam.cy);
        const n = newItem(type, room(), c ? { x: snap(c.x), y: snap(c.y) } : null);
        clampItem(n); p.items.push(n); st.sel = n.id; touch(); return;
      }
      case 'draw': st.drawing = { kind: b.dataset.k, points: [] }; st.sel = ''; paint(); redraw(); toStage(); return;
      case 'draw-undo': if (st.drawing) { st.drawing.points.pop(); paint(); redraw(); } return;
      case 'draw-cancel': st.drawing = null; paint(); redraw(); return;
      case 'draw-done':
        if (st.drawing && st.drawing.points.length >= 2) { p.flows.push({ id: newFloorId('fl'), kind: st.drawing.kind, label: FLOW_KO[st.drawing.kind], points: st.drawing.points }); }
        st.drawing = null; touch(); return;
      case 'flow-del': p.flows = p.flows.filter((x) => x.id !== b.dataset.id); touch(); return;
      case 'room': {
        const rm = room(); const key = b.dataset.k;
        rm[key] = clamp(rm[key] + Number(b.dataset.v) * 0.5, LIMITS.room[0], LIMITS.room[1]);
        st.draft.room = normalizeRoom(rm);
        st.draft.preset = normalizePreset(st.draft.preset, st.draft.room);
        touch(); return;
      }
      case 'cancel': st.draft = null; st.mode = 'view'; st.sel = ''; st.drawing = null; dirty(); paint(); redraw(); return;
      case 'noop': return;
      case 'save': if (api.owner && st.draft) commitSave({}); return;
      case 'save-new': if (api.owner && st.draft) commitSave({ asNew: true, name: st.newName.trim() || `${st.draft.preset.name} 2` }); return;
      case 'preset-del':
        if (api.owner && st.draft && !st.draft.isNew) { ctx.commit(removePreset(ctx.state, st.draft.preset.id)); st.draft = null; st.mode = 'view'; st.viewId = ''; api.toast(T('프리셋을 지웠어요.', 'Aufstellung gelöscht.')); }
        return;
      case 'photo-open': st.photo = { files: [], busy: '' }; paint(); return;
      case 'photo-close': st.photo = null; paint(); return;
      case 'photo-go': if (st.photo && st.photo.files.length && !st.photo.busy) runPhotos(); return;
      default:
    }
  });
  root.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.flIn;
    if (k === 'label' && st.sel) { const it = itemById(st.sel); if (it) { it.label = e.target.value.slice(0, 30); if (st.draft) st.draft.changed = true; redraw(); } }
    if (k === 'newname') st.newName = e.target.value.slice(0, 30);
  });
  root.addEventListener('change', (e) => {
    const k = e.target.dataset && e.target.dataset.flIn;
    if (k === 'notify') st.notify = e.target.checked;
    if (k === 'photos' && st.photo) {
      const files = [...(e.target.files || [])];
      if (files.length > PHOTO_MAX) api.toast(T(`사진은 ${PHOTO_MAX}장까지만 써요.`, `Höchstens ${PHOTO_MAX} Fotos.`));
      st.photo.files = files.slice(0, PHOTO_MAX); paint();
    }
  });
  // 두 손가락 핀치는 지도 안에서만: 페이지 확대·스크롤로 새지 않게 (iPhone Safari는 gesture* 이벤트로도 확대한다)
  const stage = root.querySelector('.fl3-stage');
  const stopTouch = (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); };
  const stopGesture = (e) => e.preventDefault();
  stage.addEventListener('touchstart', stopTouch, { passive: false });
  stage.addEventListener('touchmove', stopTouch, { passive: false });
  cv.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false }); // 지도 위 한 손가락도 회전·옮기기 (페이지 스크롤 아님)
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) stage.addEventListener(ev, stopGesture, { passive: false });
  const onResize = () => redraw();
  window.addEventListener('resize', onResize);
  const onVis = () => { if (!document.hidden) redraw(); };
  document.addEventListener('visibilitychange', onVis);

  paint();
  applyFull();
  if (st.sheetId && !st.draft) openSheet(st.sheetId);
  redraw();
  return () => {
    document.removeEventListener('fullscreenchange', onFsChange);
    document.removeEventListener('webkitfullscreenchange', onFsChange);
    document.removeEventListener('keydown', onKey);
    // 다른 화면으로 가면 최대 화면도 끝 (같은 지도 화면을 다시 그릴 때는 그대로)
    if (!String(location.hash).startsWith('#floor') && st.full) exitFull();
    alive = false; cancelAnimationFrame(raf); for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) stage.removeEventListener(ev, stopGesture); window.removeEventListener('resize', onResize); document.removeEventListener('visibilitychange', onVis); };
}

// 지금 화면의 한 줄 입구: 설비 상태 요약 + 1탭으로 3D 지도
export function floorEntry(ctx, counts) {
  if (!ctx.state.floorMap) return '';
  const bits = [
    counts.alert ? `🔴 ${T(`온도 이탈 ${counts.alert}`, `${counts.alert} außerhalb`)}` : '',
    counts.none ? `⚪ ${T(`온도 미기록 ${counts.none}`, `${counts.none} offen`)}` : '',
    counts.ok && !counts.alert && !counts.none ? `🟢 ${T('온도 정상', 'Temperaturen ok')}` : '',
    counts.stock ? `🟡 ${T(`재고 ${counts.stock}`, `Bestand ${counts.stock}`)}` : '',
    counts.pins ? `📌 ${counts.pins}` : '',
  ].filter(Boolean);
  return `<a class="fl3-entry band" href="#floor">${icon('h_floor')}<span><b>${T('3D 가게 지도', '3D-Karte')}</b><span class="small muted">${esc(bits.join(' · ') || T('설비·배치·동선', 'Geräte · Aufstellung · Laufwege'))}</span></span><span class="ar-go">›</span></a>`;
}
