// 자체 웹앱 서버와 이야기하는 저장소.
// 사장: 상태 전체를 저장한다 (버전 충돌이면 서버 것을 다시 받는다).
// 직원: 상태를 덮어쓸 수 없다 (P7). 바뀐 점을 정해진 동작(op)으로 바꿔 보낸다.
import { normalize } from './schema.js';

export async function apiFetch(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') { headers['X-Gage'] = '1'; headers['Content-Type'] = 'application/json'; }
  const res = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  let json = null;
  try { json = await res.json(); } catch { /* 빈 응답 */ }
  return { status: res.status, json };
}

// 서버가 있는가: /api/me 가 JSON으로 답하면 웹앱 모드
export async function probe() {
  try {
    const r = await apiFetch('/api/me');
    if (r.status === 200 && r.json && r.json.user) return { mode: 'in', me: r.json };
    if (r.status === 401 && r.json && r.json.error === 'login') return { mode: 'login' };
  } catch { /* 파일로 열었거나 서버 없음 */ }
  return { mode: 'none' };
}

const byId = (list) => new Map((list || []).map((x) => [x.id, x]));
const added = (a, b) => { const m = byId(a); return (b || []).filter((x) => !m.has(x.id)); };

// 직원 화면에서 바뀐 점 → 서버 동작 목록. 지원하지 않는 변화는 unsupported 로 센다.
export function diffToOps(prev, next, me) {
  const ops = [];
  let unsupported = 0;
  for (const h of added(prev.hygiene, next.hygiene)) ops.push({ type: 'hygiene.add', args: { device: h.device, kind: h.kind, temp: h.temp, ok: h.ok, action: h.action, context: h.context } });
  const prevShift = byId(prev.shifts);
  for (const x of next.shifts || []) {
    if (x.memberId !== me) continue;
    const p = prevShift.get(x.id);
    if (!p) ops.push({ type: 'shift.in', args: {} });
    if (x.end && (!p || !p.end)) ops.push({ type: 'shift.out', args: {} });
  }
  for (const [day, rids] of Object.entries(next.rhythm || {})) {
    for (const [rid, r] of Object.entries(rids)) {
      const p = ((prev.rhythm || {})[day] || {})[rid];
      if (!p || JSON.stringify(p.steps) !== JSON.stringify(r.steps) || p.done !== r.done) ops.push({ type: 'rhythm.set', args: { day, rid, steps: r.steps, done: r.done } });
    }
  }
  for (const n of added(prev.notes, next.notes)) ops.push({ type: 'note.add', args: { text: n.text } });
  const pn = byId(prev.notes);
  for (const n of next.notes || []) if (n.done && pn.get(n.id) && !pn.get(n.id).done) ops.push({ type: 'note.done', args: { ref: n.id } });
  for (const i of added(prev.ideas, next.ideas)) ops.push({ type: 'idea.add', args: { text: i.text, tag: i.tag, anon: i.anon } });
  for (const e of added(prev.inbox, next.inbox)) ops.push({ type: 'inbox.add', args: { kind: e.kind, name: e.name, ingredientId: e.ingredientId, qty: e.qty, unit: e.unit, text: e.text, anon: e.anon } });
  for (const l of added(prev.leaves, next.leaves)) if (l.memberId === me) ops.push({ type: 'leave.ask', args: { from: l.from, to: l.to, note: l.note } });
  const pl = byId(prev.leaves);
  for (const l of next.leaves || []) if (l.status === 'cancelled' && pl.get(l.id) && pl.get(l.id).status !== 'cancelled') ops.push({ type: 'leave.cancel', args: { ref: l.id } });
  const pa = (prev.availability || {})[me];
  const na = (next.availability || {})[me];
  if (na && JSON.stringify(pa) !== JSON.stringify(na)) ops.push({ type: 'availability.set', args: { no: na.no, note: na.note } });
  for (const w of added(prev.swaps, next.swaps)) if (w.from === me) ops.push({ type: 'swap.ask', args: { slotId: w.slotId, kind: w.kind, to: w.to, reason: w.reason, note: w.note } });
  const pw = byId(prev.swaps);
  for (const w of next.swaps || []) { const p = pw.get(w.id); if (p && p.status === 'asked' && w.status === 'accepted' && w.taker === me) ops.push({ type: 'swap.take', args: { ref: w.id } }); }
  // 그 밖의 변화(설정·메뉴 등)는 직원이 서버에 저장할 수 없다
  for (const k of ['menus', 'ingredients', 'fixedCosts', 'team', 'shiftPlan', 'profile']) if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) unsupported += 1;
  return { ops, unsupported };
}

export function apiRepo({ shopId, role, memberKey, onRemote = () => {}, onNote = () => {} }) {
  let version = 0;
  let synced = null;
  const base = `/api/shops/${encodeURIComponent(shopId)}`;
  return {
    kind: 'api',
    role,
    async load() {
      const r = await apiFetch(`${base}/state`);
      if (r.status !== 200) throw new Error(`load-${r.status}`);
      version = r.json.version;
      synced = normalize(r.json.state);
      return synced;
    },
    async save(state) {
      if (role === 'owner') {
        const { wipe, ...clean } = state;
        const r = await apiFetch(`${base}/state`, { method: 'PUT', body: { baseVersion: version, state: wipe ? { ...clean, wipe } : clean } });
        if (r.status === 200) { version = r.json.version; synced = state; return true; }
        if (r.status === 409 && r.json && r.json.reason === 'conflict') {
          // 다른 기기에서 저장됨: 서버 것을 받아 화면을 바꾼다
          onRemote(await this.load(), '다른 기기에서 바뀐 내용이 있어 새로 불러왔어요.');
          return false;
        }
        return false;
      }
      const { ops, unsupported } = diffToOps(synced || normalize({}), state, memberKey);
      if (unsupported) onNote('이 변경은 사장님만 저장할 수 있어요.');
      if (!ops.length) return true;
      const r = await apiFetch(`${base}/ops`, { method: 'POST', body: { ops } });
      if (r.status !== 200) return false;
      version = r.json.version;
      synced = normalize(r.json.state);
      onRemote(synced, '');
      return true;
    },
    async backups() {
      const r = await apiFetch(`${base}/backups`);
      return r.status === 200 ? r.json.backups : [];
    },
  };
}

// 웹앱 모드의 AI: 아티팩트의 window.claude 대신 우리 서버를 거친다 (같은 모양: sample(input) · sample.json(input))
const fileToData = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
const AI_CODE = { 403: 'forbidden', 429: 'daily-limit', 503: 'no-ai-key' };
export function serverSample(shopId, taskOf = () => 'chat') {
  const call = async (input, opts = {}, json = false) => {
    const images = opts.images ? await Promise.all(opts.images.map((f) => (typeof f === 'string' ? f : fileToData(f)))) : undefined;
    const r = await apiFetch(`/api/shops/${encodeURIComponent(shopId)}/ai`, { method: 'POST', body: { task: opts.task || taskOf(), input, json, images } });
    if (r.status !== 200) { const e = new Error('ai'); e.code = (r.json && r.json.error) || AI_CODE[r.status] || 'error'; throw e; }
    if (json) return r.json.data;
    if (opts.onText) opts.onText({ text: r.json.text });
    return { text: r.json.text };
  };
  const fn = (input, opts) => call(input, opts, false);
  fn.json = (input, opts) => call(input, opts, true);
  fn.limits = async () => ({ images: true });
  return fn;
}

// ── 알림 (웹 푸시) ──
const b64ToU8 = (b) => { const s = atob((b + '==='.slice((b.length + 3) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, (c) => c.charCodeAt(0)); };
export function pushSupport() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || '');
    const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
    return ios && !standalone ? 'ios-install' : 'no';
  }
  return Notification.permission === 'denied' ? 'blocked' : 'yes';
}
export async function registerSw() {
  if (!('serviceWorker' in navigator)) return null;
  try { return await navigator.serviceWorker.register('/sw.js'); } catch { return null; }
}
export async function pushState() {
  const reg = await registerSw();
  if (!reg || !reg.pushManager) return 'off';
  const sub = await reg.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}
export async function pushOn(shopId) {
  const k = await apiFetch('/api/push/key');
  if (!k.json || !k.json.on) return 'server-off';
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  const reg = await registerSw();
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(k.json.key) });
  const r = await apiFetch(`/api/shops/${encodeURIComponent(shopId)}/push`, { method: 'POST', body: { endpoint: sub.endpoint } });
  return r.status === 200 ? 'on' : 'error';
}
export async function pushOff(shopId) {
  const reg = await registerSw();
  const sub = reg && await reg.pushManager.getSubscription();
  if (sub) { await apiFetch(`/api/shops/${encodeURIComponent(shopId)}/push`, { method: 'DELETE', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
  return 'off';
}
