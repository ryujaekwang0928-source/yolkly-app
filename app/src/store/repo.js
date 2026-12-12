// 저장소. 화면은 load()와 save()만 안다. 뒤에 무엇이 있는지는 모른다.
// 지금: 아티팩트 DB(사장님과 루크가 같은 기록을 봄) → 안 되면 이 브라우저(localStorage) → 안 되면 메모리.
// 나중에 진짜 서버로 옮길 때 이 파일만 바꾼다.

import { normalize } from './schema.js';

const DOC_PATH = 'shop/main';
const LOCAL_KEY = 'gage-dashboard-v1';

export function memoryRepo(initial = null) {
  let data = initial;
  return {
    kind: 'memory',
    async load() { return normalize(data); },
    async save(state) { data = structuredClone(state); return true; },
  };
}

export function localRepo(storage) {
  return {
    kind: 'local',
    async load() {
      try {
        const raw = storage.getItem(LOCAL_KEY);
        return normalize(raw ? JSON.parse(raw) : null);
      } catch {
        return normalize(null);
      }
    },
    async save(state) {
      try {
        storage.setItem(LOCAL_KEY, JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    },
  };
}

// 기록이 실제로 있는 상태인가 (빈 상태가 진짜 기록을 덮어쓰지 못하게)
export function hasContent(s) {
  if (!s) return false;
  return Boolean(s.sample || (s.profile && (s.profile.ownerName || s.profile.country)) || (s.ingredients || []).length || (s.menus || []).length
    || (s.events || []).length || (s.team || []).length || (s.shifts || []).length || (s.ideas || []).length || (s.guestReviews || []).length || ((s.shiftPlan || {}).slots || []).length);
}

export function dbRepo(db) {
  const ref = db.doc(DOC_PATH);
  return {
    kind: 'db',
    async load() {
      const snap = await ref.get();
      const raw = snap && typeof snap.data === 'function' ? snap.data() : snap;
      const st = normalize(raw && raw.state ? JSON.parse(raw.state) : null);
      this.remoteHad = hasContent(st);
      return st;
    },
    async save(state) {
      // 안전장치 1: 기록이 있던 저장소를 빈 상태로 덮어쓰지 않는다 ('모두 지우기'만 예외)
      if (this.remoteHad && !hasContent(state) && !state.wipe) return false;
      const { wipe, ...clean } = state;
      await ref.set({ state: JSON.stringify(clean), savedAt: new Date().toISOString() });
      if (hasContent(clean)) this.remoteHad = true;
      // 안전장치 2: 요일별 백업 7개 (하루 한 번, 덮어쓰며 돈다)
      const day = new Date().toISOString().slice(0, 10);
      if (hasContent(clean) && this.backupDay !== day) {
        this.backupDay = day;
        db.doc(`backup/d${new Date().getDay()}`).set({ state: JSON.stringify(clean), savedAt: new Date().toISOString() }).catch(() => {});
      }
      return true;
    },
    async backups() {
      const out = [];
      for (let d = 0; d < 7; d++) {
        try {
          const snap = await db.doc(`backup/d${d}`).get();
          const raw = snap && typeof snap.data === 'function' ? snap.data() : snap;
          if (raw && raw.state) out.push({ savedAt: raw.savedAt || '', state: normalize(JSON.parse(raw.state)) });
        } catch { /* 없음 */ }
      }
      return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    },
  };
}

// 저장은 한 번에 하나씩, 연속 입력은 묶어서 한 번에.
// 원칙: 가상 체험 중에는 진짜 저장소(이 기기·공유 저장소)에 아무것도 쓰지 않는다.
// 앱의 모든 저장 창구는 이 덮개를 거친다 (test/principles.test.js가 확인).
export function demoSafe(repo, isDemo) {
  const w = Object.create(repo);
  w.save = async (state) => (isDemo() && repo.kind !== 'memory' ? true : repo.save(state));
  return w;
}

export function createSaver(repo, { delay = 700, onStatus = () => {} } = {}) {
  let timer = null;
  let pending = null;
  let running = false;

  async function flush() {
    if (running || !pending) return;
    running = true;
    const state = pending;
    pending = null;
    onStatus('saving');
    try {
      const ok = await repo.save(state);
      onStatus(ok ? 'saved' : 'failed');
    } catch {
      onStatus('failed');
    }
    running = false;
    if (pending) flush();
  }

  return {
    queue(state) {
      pending = state;
      clearTimeout(timer);
      timer = setTimeout(flush, delay);
    },
    flushNow: flush,
    // 저장할 것이 남아 있거나 저장 중인가 (서버 상태로 덮어쓰기 전에 본다)
    busy: () => running || Boolean(pending),
  };
}

// 사진 원본: 장부(shop/main)와 따로 photos/<id> 문서에 둔다. 체험 중이거나 공유 저장소가 없으면 이 기기 메모리에만.
export function photoStore(getDb, isDemo) {
  const mem = new Map();
  const okData = (d) => typeof d === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d);
  return {
    async put(id, data) {
      if (!okData(data)) throw new Error('bad image');
      mem.set(id, data);
      const db = getDb();
      if (isDemo() || !db) return 'memory';
      await db.doc(`photos/${id}`).set({ data, at: new Date().toISOString() });
      return 'db';
    },
    async get(id) {
      if (mem.has(id)) return mem.get(id);
      const db = getDb();
      if (isDemo() || !db) return null;
      const snap = await db.doc(`photos/${id}`).get();
      const raw = snap && typeof snap.data === 'function' ? snap.data() : snap;
      const d = raw && okData(raw.data) ? raw.data : null;
      if (d) mem.set(id, d);
      return d;
    },
    async del(id) {
      mem.delete(id);
      const db = getDb();
      if (isDemo() || !db) return;
      await db.doc(`photos/${id}`).delete();
    },
    has: (id) => mem.has(id),
  };
}
