// 오프라인 발신함 (Outbox): 주방 음영 구역에서 남긴 기록이 사라지지 않게
// - 보낼 때 연결이 끊겨 있으면 이 기기(IndexedDB)에 담아 둔다. 연결이 돌아오면 담긴 순서대로 다시 보낸다.
// - 항목마다 요청 id(clientReqId)가 붙어 있어, 서버가 이미 받은 것을 또 받아도 한 번만 저장된다 (server: 멱등성).
// - 2xx = 끝, 409 in-flight·busy·5xx·연결 없음 = 나중에 다시, 그 밖의 4xx = 보낼 수 없는 것(권한·형식) → 빼고 알린다.
// - 사장 상태 저장처럼 '마지막 것만 의미 있는' 항목은 같은 coalesce 키끼리 하나로 합친다.

export const OUTBOX_DB = 'yolkly-outbox';

export function newReqId() {
  const b = new Uint8Array(12);
  crypto.getRandomValues(b);
  return `rq_${[...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 20)}`;
}

// 저장소: 테스트·IndexedDB 없는 곳용
export function memStore() {
  const m = new Map();
  return {
    async all() { return [...m.values()].sort((a, b) => a.seq - b.seq); },
    async put(item) { m.set(item.id, item); },
    async del(id) { m.delete(id); },
  };
}

// 브라우저: IndexedDB (가게마다 따로)
export function idbStore(shopId) {
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open(OUTBOX_DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('items')) r.result.createObjectStore('items', { keyPath: 'id' }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  let dbp = null;
  const tx = async (mode, fn) => {
    dbp = dbp || open();
    const db = await dbp;
    return new Promise((ok, no) => {
      const t = db.transaction('items', mode);
      const st = t.objectStore('items');
      const out = fn(st);
      t.oncomplete = () => ok(out && 'result' in out ? out.result : undefined);
      t.onerror = () => no(t.error);
    });
  };
  return {
    async all() { const list = (await tx('readonly', (st) => st.getAll())) || []; return list.filter((x) => x.shop === shopId).sort((a, b) => a.seq - b.seq); },
    async put(item) { await tx('readwrite', (st) => st.put({ ...item, shop: shopId })); },
    async del(id) { await tx('readwrite', (st) => st.delete(id)); },
  };
}

export const isNetworkError = (e) => Boolean(e) && (e.name === 'TypeError' || e.code === 'network' || /network|fetch|Failed to fetch|Load failed/i.test(String(e.message || '')));
const RETRY_LATER = (r) => r.status >= 500 || (r.status === 409 && r.json && ['in-flight', 'busy'].includes(r.json.error)) || r.status === 429;

// send(item) → { status, json } (연결이 없으면 throw). onSent(item, res) · onDrop(item, res) · onChange(size)
export function createOutbox({ store = memStore(), send, onSent = () => {}, onDrop = () => {}, onChange = () => {}, now = () => Date.now() } = {}) {
  let seq = 0;
  let flushing = null;
  let count = 0;
  const changed = async () => { count = (await store.all()).length; onChange(count); };

  async function enqueue({ id = newReqId(), url, method = 'POST', body, kind = 'write', coalesce = '' }) {
    const list = await store.all();
    seq = Math.max(seq, ...list.map((x) => x.seq || 0)) + 1;
    if (coalesce) for (const x of list) if (x.coalesce === coalesce) await store.del(x.id);
    const item = { id, seq, url, method, body, kind, coalesce, at: now(), tries: 0 };
    await store.put(item);
    await changed();
    return item;
  }

  // 담긴 순서대로. 하나가 '나중에'면 뒤의 것도 기다린다 (순서가 바뀌면 안 되는 기록이 있다)
  async function flush() {
    if (flushing) return flushing;
    flushing = (async () => {
      let sent = 0;
      for (const item of await store.all()) {
        let res;
        try {
          res = await send(item);
        } catch (e) {
          if (isNetworkError(e)) break;
          res = { status: 0, json: { error: String(e && e.message) } };
        }
        if (res.status >= 200 && res.status < 300) {
          await store.del(item.id);
          sent += 1;
          onSent(item, res);
          continue;
        }
        if (RETRY_LATER(res)) { await store.put({ ...item, tries: (item.tries || 0) + 1 }); break; }
        await store.del(item.id);
        onDrop(item, res);
      }
      await changed();
      return sent;
    })();
    try { return await flushing; } finally { flushing = null; }
  }

  // 먼저 보내 보고, 연결이 없으면 담는다. 이미 담긴 게 있으면 순서를 지키려고 뒤에 담고 비우기를 시도한다.
  async function sendOrQueue(req) {
    const id = req.id || newReqId();
    if ((await store.all()).length) {
      await enqueue({ ...req, id });
      await flush();
      return { queued: (await store.all()).some((x) => x.id === id), id };
    }
    try {
      const res = await send({ ...req, id });
      if (RETRY_LATER(res)) { await enqueue({ ...req, id }); return { queued: true, id, res }; }
      return { queued: false, id, res };
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      await enqueue({ ...req, id });
      return { queued: true, id };
    }
  }

  // 브라우저: 연결이 돌아오면·화면이 다시 보이면·30초마다 비우기
  function start(win = typeof window !== 'undefined' ? window : null) {
    if (!win) return () => {};
    const go = () => { flush().catch(() => {}); };
    win.addEventListener('online', go);
    const vis = () => { if (win.document && win.document.visibilityState === 'visible') go(); };
    if (win.document) win.document.addEventListener('visibilitychange', vis);
    const t = win.setInterval(go, 30000);
    go();
    return () => { win.removeEventListener('online', go); if (win.document) win.document.removeEventListener('visibilitychange', vis); win.clearInterval(t); };
  }

  return { enqueue, flush, sendOrQueue, start, size: () => count, items: () => store.all(), refresh: changed };
}
