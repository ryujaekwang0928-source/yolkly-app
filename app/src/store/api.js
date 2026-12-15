// 자체 웹앱 서버와 이야기하는 저장소.
// 사장: 상태 전체를 저장한다 (버전 충돌이면 서버 것을 다시 받는다).
// 직원: 상태를 덮어쓸 수 없다 (P7). 바뀐 점을 정해진 동작(op)으로 바꿔 보낸다.
import { normalize } from './schema.js';
import { createOutbox, idbStore, memStore } from './outbox.js';

export async function apiFetch(path, { method = 'GET', body, reqId } = {}) {
  const headers = { Accept: 'application/json' };
  if (method !== 'GET') { headers['X-Gage'] = '1'; headers['Content-Type'] = 'application/json'; }
  if (reqId) headers['X-Client-Req-Id'] = reqId; // 같은 요청을 다시 보내도 서버가 한 번만 저장한다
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
  for (const [day, h] of Object.entries(next.handovers || {})) {
    const fresh = added(((prev.handovers || {})[day] || {}).notes, h.notes);
    if (fresh.length) ops.push({ type: 'handover.add', args: { day, items: fresh.map((n) => ({ text: n.text, kind: n.kind })), source: fresh[0].source || 'text' } });
  }
  // 긴급 대타 1탭 응답 (내 답 칸만)
  const pc = byId(prev.coverRequests);
  for (const c of next.coverRequests || []) {
    const a = (c.responses || {})[me]; const b = ((pc.get(c.id) || {}).responses || {})[me];
    if (a && a !== b) ops.push({ type: 'cover.respond', args: { ref: c.id, answer: a } });
  }
  for (const p of added(prev.photoPosts, next.photoPosts)) ops.push({ type: 'photo.add', args: { pid: p.id, day: p.day, note: p.note, caption: p.caption, lang: p.lang } });
  // 그 밖의 변화(설정·메뉴 등)는 직원이 서버에 저장할 수 없다
  for (const k of ['menus', 'ingredients', 'fixedCosts', 'team', 'shiftPlan', 'profile']) if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) unsupported += 1;
  return { ops, unsupported };
}

// ── 오프라인 발신함: 가게마다 하나 (직원 동작·사진·제안·사장 저장이 한 줄로 순서를 지킨다) ──
const boxes = new Map();
export function outboxFor(shopId, { store } = {}) {
  if (boxes.has(shopId)) return boxes.get(shopId);
  const hooks = { sent: new Set(), drop: new Set(), change: new Set() };
  const box = createOutbox({
    store: store || (typeof indexedDB !== 'undefined' ? idbStore(shopId) : memStore()),
    send: (it) => apiFetch(it.url, { method: it.method, body: it.body, reqId: it.id }),
    onSent: (it, res) => hooks.sent.forEach((f) => f(it, res)),
    onDrop: (it, res) => hooks.drop.forEach((f) => f(it, res)),
    onChange: (n) => hooks.change.forEach((f) => f(n)),
  });
  box.hooks = hooks;
  boxes.set(shopId, box);
  return box;
}
export const resetOutboxes = () => boxes.clear(); // 테스트용

export function apiRepo({ shopId, role, memberKey, onRemote = () => {}, onNote = () => {}, onQueue = () => {}, outbox = outboxFor(shopId) }) {
  let version = 0;
  let synced = null;
  const base = `/api/shops/${encodeURIComponent(shopId)}`;
  // 발신함이 나중에 보낸 것의 답: 서버 상태로 맞춘다
  outbox.hooks.sent.add((it, res) => {
    if (!res.json) return;
    if (Number.isFinite(res.json.version)) version = Math.max(version, res.json.version);
    if ((it.kind === 'ops' || it.kind === 'proposal') && res.json.state) { synced = normalize(res.json.state); onRemote(synced, ''); }
  });
  outbox.hooks.drop.add(async (it, res) => {
    if (it.kind === 'state' && res.status === 409) { onRemote(await this_.load(), '연결이 끊긴 동안 다른 기기에서 저장된 내용이 있어 서버 것을 불러왔어요.'); return; }
    onNote(res.status === 403 ? '보내지 못한 기록이 있어요 (권한 없음).' : '보내지 못한 기록이 있어요. 내용을 확인해 주세요.');
  });
  outbox.hooks.change.add((n) => onQueue(n));
  const queuedNote = () => onNote('연결이 끊겨 이 기기에 담아 뒀어요. 연결되면 자동으로 보내요.');
  const this_ = {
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
        // 사장 저장은 '마지막 상태'만 의미가 있다 → 끊겨 있는 동안은 하나로 합친다
        const q = await outbox.sendOrQueue({ url: `${base}/state`, method: 'PUT', body: { baseVersion: version, state: wipe ? { ...clean, wipe } : clean }, kind: 'state', coalesce: 'state' });
        if (q.queued) { synced = state; queuedNote(); return true; }
        const r = q.res;
        if (r.status === 200) { version = r.json.version; synced = state; return true; }
        // 플랜 때문에 막힘: 이 기기의 바뀐 것을 되돌리고(서버 것을 다시 받음) 이유를 한 줄로
        if (r.status === 403 && r.json && (r.json.error === 'PLAN_READONLY' || r.json.error === 'PLAN_UPGRADE_REQUIRED')) {
          onRemote(await this.load(), r.json.error === 'PLAN_READONLY' ? '구독이 끝나 지금은 읽기만 돼요. 기록 보기·문서·내보내기는 그대로예요.' : '이 기능은 Pro 플랜이에요. 가게 → 구독 관리에서 바꿀 수 있어요.');
          return false;
        }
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
      const q = await outbox.sendOrQueue({ url: `${base}/ops`, method: 'POST', body: { ops }, kind: 'ops' });
      // 담아 뒀으면 이 기기 상태를 기준으로 삼는다 (같은 동작을 다음 저장 때 또 만들지 않게)
      if (q.queued) { synced = normalize(state); queuedNote(); return true; }
      const r = q.res;
      if (r.status === 403 && r.json && r.json.error === 'PLAN_READONLY') { onRemote(await this.load(), '구독이 끝나 지금은 읽기만 돼요.'); return false; }
      if (r.status !== 200) return false;
      version = r.json.version;
      synced = normalize(r.json.state);
      onRemote(synced, '');
      return true;
    },
    // 통합 제안 보내기 (사진·음성·에이전트). 끊겨 있으면 담아 두고 { queued: true }
    async propose({ source, intentType, payload, evidenceId }) {
      const q = await outbox.sendOrQueue({ url: `${base}/proposals`, method: 'POST', body: { source, intentType, payload, evidenceId }, kind: 'proposal' });
      if (q.queued) { queuedNote(); return { queued: true, id: q.id }; }
      if (q.res.status !== 200) return { queued: false, error: (q.res.json && q.res.json.error) || `http-${q.res.status}` };
      version = q.res.json.version;
      synced = normalize(q.res.json.state);
      onRemote(synced, '');
      return { queued: false, proposal: q.res.json.proposal, mode: q.res.json.mode };
    },
    pending: () => outbox.size(),
    async backups() {
      const r = await apiFetch(`${base}/backups`);
      return r.status === 200 ? r.json.backups : [];
    },
  };
  return this_;
}

// 웹앱 모드의 AI: 아티팩트의 window.claude 대신 우리 서버를 거친다 (같은 모양: sample(input) · sample.json(input))
const fileToData = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });
const AI_CODE = { 403: 'forbidden', 429: 'daily-limit', 503: 'no-ai-key' }; // 403 PLAN_UPGRADE_REQUIRED 는 error 값 그대로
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

// ── 사진 원본: 서버(가게 안에서만). 이 기기 메모리에도 잠깐 둔다 ──
export function apiPhotoStore(shopId) {
  const mem = new Map();
  const base = `/api/shops/${encodeURIComponent(shopId)}/photos/`;
  const okData = (d) => typeof d === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d);
  return {
    async put(id, data) {
      if (!okData(data)) throw new Error('bad image');
      // 끊겨 있으면 발신함에 담는다 (사진 id가 곧 요청 id라 두 번 올라가도 하나)
      const q = await outboxFor(shopId).sendOrQueue({ id: `ph_${id}`.slice(0, 64).replace(/[^A-Za-z0-9_-]/g, '_'), url: base + encodeURIComponent(id), method: 'PUT', body: { data }, kind: 'photo' });
      mem.set(id, data);
      if (q.queued) return 'queued';
      if (q.res.status !== 200) { mem.delete(id); throw new Error(`photo-${q.res.status}`); }
      return 'server';
    },
    async get(id) {
      if (mem.has(id)) return mem.get(id);
      const r = await apiFetch(base + encodeURIComponent(id));
      const d = r.status === 200 && r.json && okData(r.json.data) ? r.json.data : null;
      if (d) mem.set(id, d);
      return d;
    },
    async del(id) {
      mem.delete(id);
      const r = await apiFetch(base + encodeURIComponent(id), { method: 'DELETE' });
      if (r.status !== 200) throw new Error(`photo-${r.status}`);
    },
    has: (id) => mem.has(id),
  };
}

// ── 인스타 직접 연결 ──
const igBase = (shopId) => `/api/shops/${encodeURIComponent(shopId)}/insta`;
export async function instaInfo(shopId) {
  const r = await apiFetch(igBase(shopId)).catch(() => null);
  return r && r.status === 200 ? r.json : { ready: false, linked: false, username: '' };
}
export async function instaConnect(shopId) {
  const r = await apiFetch(`${igBase(shopId)}/connect`, { method: 'POST', body: {} });
  if (r.status === 200 && r.json && /^https:\/\/www\.instagram\.com\//.test(r.json.url)) return r.json.url;
  throw Object.assign(new Error('connect'), { code: (r.json && r.json.error) || `http-${r.status}` });
}
export async function instaUnlink(shopId) {
  const r = await apiFetch(igBase(shopId), { method: 'DELETE' });
  return r.status === 200;
}
export async function instaPost(shopId, data, caption) {
  const r = await apiFetch(`${igBase(shopId)}/post`, { method: 'POST', body: { data, caption } });
  if (r.status === 200) return r.json.mediaId || '';
  throw Object.assign(new Error('post'), { code: (r.json && r.json.error) || `http-${r.status}` });
}
export const INSTA_BACK = { ok: '인스타 계정을 연결했어요. 이제 사진 카드에서 바로 올릴 수 있어요.', denied: '인스타 연결을 취소했어요.', expired: '연결 시간이 지났어요. 다시 눌러 주세요.', owner: '인스타 연결은 사장님만 할 수 있어요.', login: '로그인한 뒤 다시 연결해 주세요.', fail: '인스타 연결에 실패했어요. 비즈니스(프로페셔널) 계정인지 확인하고 다시 해 주세요.' };
export const INSTA_ERR = { 'not-linked': '인스타가 아직 연결되지 않았어요. 마케팅 → 채널에서 연결해 주세요.', 'token-expired': '인스타 연결이 만료됐어요. 마케팅 → 채널에서 다시 연결해 주세요.', 'ig-slow': '인스타가 사진을 아직 처리 중이에요. 몇 분 뒤 인스타 앱에서 올라갔는지 먼저 확인해 주세요.', 'ig-error': '인스타가 게시를 거절했어요. 사진 비율이나 캡션을 확인해 주세요.', 'owner-only': '올리기 권한이 없어요.', image: '사진 형식이 맞지 않아요.', caption: '캡션이 너무 길어요 (2,200자까지).' };

// ── 증빙 원본 (사장만, 10년 보관, 고치지 않음) ──
const evBase = (shopId) => `/api/shops/${encodeURIComponent(shopId)}/evidence`;
export function bytesToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function evidenceUpload(shopId, { bytes, mime, name, docDate, seller, invoiceNo }) {
  const r = await apiFetch(evBase(shopId), { method: 'POST', body: { mime, name, data: bytesToB64(bytes), docDate, seller, invoiceNo } });
  if (r.status === 200 && r.json && r.json.id) return r.json;
  const e = new Error('evidence'); e.code = (r.json && r.json.error) || `http-${r.status}`; throw e;
}
export async function evidenceList(shopId) {
  const r = await apiFetch(evBase(shopId)).catch(() => null);
  return r && r.status === 200 ? r.json.items : null;
}
export const evidenceHref = (shopId, id) => `${evBase(shopId)}/${encodeURIComponent(id)}`;

// ── 무타자 입력: 찍기·말하기 ──
export async function captureCaps(shopId) {
  const r = await apiFetch(`/api/shops/${encodeURIComponent(shopId)}/captures/caps`).catch(() => null);
  return r && r.status === 200 && r.json ? { photo: r.json.photo === true, voice: r.json.voice === true, understand: r.json.understand === true } : { photo: false, voice: false, understand: false };
}
// 선 접수: 서버가 202로 바로 받는다. 끊겨 있으면 발신함에 담았다가 같은 요청 id로 보낸다.
export async function sendCapture(shopId, body) {
  const q = await outboxFor(shopId).sendOrQueue({ url: `/api/shops/${encodeURIComponent(shopId)}/captures`, method: 'POST', body: { lang: sttLang() === 'auto' ? '' : sttLang(), ...body }, kind: 'capture' });
  if (q.queued) return { queued: true };
  if (q.res.status === 202) return { accepted: true };
  return { error: (q.res.json && q.res.json.error) || `http-${q.res.status}` };
}

// 말하기 언어 (이 기기): 자동(기본, 섞어 말하기에 좋음) · 한국어 · 독일어
const STT_KEY = 'yk-stt-lang';
export function sttLang() { try { const v = localStorage.getItem(STT_KEY); return ['ko', 'de'].includes(v) ? v : 'auto'; } catch { return 'auto'; } }
export function setSttLang(v) { try { localStorage.setItem(STT_KEY, ['ko', 'de'].includes(v) ? v : 'auto'); } catch { /* */ } }
