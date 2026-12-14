// 3D 원근 투영 (바깥 라이브러리 없이): 카메라 · 직육면체 · 깊이 정렬 · 바닥 역투영 · 터치 판정
// 순수 계산만 (캔버스 없음) → 테스트가 그대로 돈다.
// 세계 좌표: x(오른쪽) · y(안쪽) · z(위), 미터. 카메라는 방 가운데를 보며 yaw(수평 회전)·pitch(기울기)·zoom으로 움직인다.
const DEG = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const PITCH = { min: 18, max: 88, top: 88, tilt: 52 };
export const ZOOM = { min: 0.6, max: 3.2 };

// left·right: 지도가 보이는 가로 구간 (옆에 패널이 펼쳐지면 남은 곳의 가운데로)
export function camera({ yaw = -28, pitch = PITCH.tilt, zoom = 1, w = 360, h = 300, room, pan = [0, 0], left = 0, right = w }) {
  const T = [room.width / 2 + pan[0], room.depth / 2 + pan[1], 0];
  const span = Math.hypot(room.width, room.depth);
  const z = clamp(zoom, ZOOM.min, ZOOM.max);
  const dist = (span * 1.6) / z;
  const p = clamp(pitch, PITCH.min, PITCH.max) * DEG;
  const y = yaw * DEG;
  const C = [T[0] + dist * Math.cos(p) * Math.sin(y), T[1] - dist * Math.cos(p) * Math.cos(y), dist * Math.sin(p)];
  const f = norm(sub(T, C));
  const r = norm(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  // 방 전체가 화면에 들어오는 초점 거리
  const vw = Math.max(120, right - left);
  const focal = Math.min(vw / (span * 0.62), h / (span * 0.5)) * span * 0.8; // 줌 1의 거리 기준 (줌은 카메라를 당긴다)
  return { C, f, r, u, focal, cx: left + vw / 2, cy: h / 2 + h * 0.04, w, h, yaw, pitch: clamp(pitch, PITCH.min, PITCH.max), zoom: z, dist };
}

// 세계 점 → 화면 { x, y, z(깊이) }. 카메라 뒤면 null
export function project(cam, P) {
  const v = sub(P, cam.C);
  const zc = dot(v, cam.f);
  if (zc < 0.05) return null;
  return { x: cam.cx + (cam.focal * dot(v, cam.r)) / zc, y: cam.cy - (cam.focal * dot(v, cam.u)) / zc, z: zc };
}

// 화면 점 → 바닥(z = height) 위의 세계 점. 하늘을 가리키면 null
export function unproject(cam, sx, sy, height = 0) {
  const a = (sx - cam.cx) / cam.focal;
  const b = (cam.cy - sy) / cam.focal;
  const d = [cam.f[0] + a * cam.r[0] + b * cam.u[0], cam.f[1] + a * cam.r[1] + b * cam.u[1], cam.f[2] + a * cam.r[2] + b * cam.u[2]];
  if (Math.abs(d[2]) < 1e-6) return null;
  const t = (height - cam.C[2]) / d[2];
  if (t <= 0) return null;
  return { x: cam.C[0] + d[0] * t, y: cam.C[1] + d[1] * t };
}

// 물건 바닥 네 꼭짓점 (회전 반영, 반시계)
export function footprint(it) {
  const a = (it.rotation || 0) * DEG;
  const c = Math.cos(a); const s = Math.sin(a);
  const hw = it.w / 2; const hd = it.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [it.x + x * c - y * s, it.y + x * s + y * c]);
}

// 직육면체 → 보이는 면 목록 [{ kind:'top'|'side', pts:[화면점], n:[법선], shade }]
// 빛은 세계에 고정 (돌려 보면 면의 밝기가 바뀐다)
export const LIGHT = norm([-0.45, -0.7, 0.9]);
export function cuboidFaces(cam, it, z0 = 0) {
  const fp = footprint(it);
  const z1 = z0 + it.h;
  const top = fp.map(([x, y]) => [x, y, z1]);
  const bot = fp.map(([x, y]) => [x, y, z0]);
  const faces = [];
  const center = [it.x, it.y, z0 + it.h / 2];
  const add = (kind, pts3, n) => {
    const mid = pts3.reduce((m, p) => [m[0] + p[0] / pts3.length, m[1] + p[1] / pts3.length, m[2] + p[2] / pts3.length], [0, 0, 0]);
    if (dot(n, sub(cam.C, mid)) <= 0) return; // 뒷면
    const pts = pts3.map((p) => project(cam, p));
    if (pts.some((p) => !p)) return;
    faces.push({ kind, pts, n, shade: 0.5 + 0.5 * Math.max(0, dot(n, LIGHT)) });
  };
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const e = [fp[j][0] - fp[i][0], fp[j][1] - fp[i][1]];
    const n = norm([e[1], -e[0], 0]);
    // 바깥쪽을 보게
    const out = dot(n, sub([(fp[i][0] + fp[j][0]) / 2, (fp[i][1] + fp[j][1]) / 2, 0], [center[0], center[1], 0])) < 0 ? [-n[0], -n[1], 0] : n;
    add('side', [bot[i], bot[j], top[j], top[i]], out);
  }
  add('top', top, [0, 0, 1]);
  return faces;
}

// 카메라에서 먼 것부터 (화가 알고리즘)
export const depthOf = (cam, x, y, z = 0) => Math.hypot(x - cam.C[0], y - cam.C[1], z - cam.C[2]);

// 테이블 둘레 의자 자리 (작은 블록): 긴 변 두 쪽에 나눠 앉힌다
export function chairsFor(t) {
  const n = Math.max(0, t.seats || 0);
  if (!n) return [];
  const long = t.w >= t.d ? 'x' : 'y';
  const L = long === 'x' ? t.w : t.d;
  const gap = 0.32;
  const a = Math.ceil(n / 2); const b = n - a;
  const local = [];
  const row = (k, side) => { for (let i = 0; i < k; i += 1) { const off = (i + 0.5) / k * L - L / 2; local.push(long === 'x' ? [off, side * ((t.d / 2) + gap)] : [side * ((t.w / 2) + gap), off]); } };
  if (n === 1) local.push(long === 'x' ? [0, -(t.d / 2 + gap)] : [-(t.w / 2 + gap), 0]);
  else { row(a, -1); row(b, 1); }
  const r = (t.rotation || 0) * DEG; const c = Math.cos(r); const s = Math.sin(r);
  return local.map(([x, y], i) => ({ id: `${t.id}#c${i}`, type: 'chair', x: t.x + x * c - y * s, y: t.y + x * s + y * c, w: 0.4, d: 0.4, h: 0.45, rotation: t.rotation || 0 }));
}

// 기계를 조리대 위에 올려 보이게: 가운데가 조리대·화구·싱크대 위면 그 높이에서 시작
export function baseOf(it, items) {
  if (it.type !== 'machine') return 0;
  const under = items.find((o) => o !== it && ['counter', 'stove', 'sink'].includes(o.type) && inside(footprint(o), it.x, it.y));
  return under ? under.h : 0;
}

export function inside(poly, x, y) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const [xi, yi] = poly[i].x !== undefined ? [poly[i].x, poly[i].y] : poly[i];
    const [xj, yj] = poly[j].x !== undefined ? [poly[j].x, poly[j].y] : poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// 장면 만들기: 그릴 순서대로 정렬된 블록 (의자 포함). 그리기와 터치 판정이 같은 목록을 쓴다
// 사람 모형 몸통 (머리는 그릴 때 위에 동그랗게): 키 1.75 m 중 몸통·다리 1.4 m
export const FIGURE_BODY = { w: 0.44, d: 0.28, h: 1.4, head: 0.12 };
export function buildScene(cam, items, figures = []) {
  const all = [];
  for (const f of figures) all.push({ it: { id: f.id, type: 'figure', x: f.x, y: f.y, w: FIGURE_BODY.w, d: FIGURE_BODY.d, h: FIGURE_BODY.h, rotation: f.rotation || 0 }, z0: 0, figure: true, role: f.role });
  for (const it of items) {
    all.push({ it, z0: baseOf(it, items), chair: false });
    if (it.type === 'table') for (const c of chairsFor(it)) all.push({ it: c, z0: 0, chair: true, owner: it.id });
  }
  for (const b of all) {
    b.depth = depthOf(cam, b.it.x, b.it.y, b.z0 + b.it.h / 2);
    b.faces = cuboidFaces(cam, b.it, b.z0);
  }
  // 벽처럼 긴 것은 가운데보다 가까운 쪽 끝으로 (덜 틀리게)
  return all.sort((a, b) => b.depth - a.depth);
}

// 화면 점을 누른 물건 (앞에 있는 것부터). 의자를 누르면 그 테이블
export function hitTest(scene, sx, sy) {
  for (let i = scene.length - 1; i >= 0; i -= 1) {
    const b = scene[i];
    if (b.faces.some((f) => inside(f.pts, sx, sy))) return b.chair ? b.owner : b.it.id;
  }
  return null;
}

// 동선 위 위치: 사람 모형이 걷는 속도(m/s)로 동선을 따라 갔다가 돌아온다 (시각 t: 밀리초)
export function posOnFlow(flow, t, speed = 1.1) {
  const pts = (flow && flow.points) || [];
  if (pts.length < 2) return pts[0] ? { x: pts[0].x, y: pts[0].y, rotation: 0 } : null;
  const segs = [];
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) { const L = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); segs.push(L); total += L; }
  if (!total) return { x: pts[0].x, y: pts[0].y, rotation: 0 };
  const cyc = (((t / 1000) * speed) % (2 * total) + 2 * total) % (2 * total);
  const back = cyc > total;
  let d = back ? 2 * total - cyc : cyc;
  let i = 0;
  while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i += 1; }
  const k = segs[i] ? d / segs[i] : 0;
  const a = pts[i]; const b = pts[i + 1];
  const ang = Math.atan2(b.y - a.y, b.x - a.x) * (180 / Math.PI) + (back ? 180 : 0);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, rotation: Math.round(ang + 90) };
}
