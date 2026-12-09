// 증빙 원본 보관 (지금은 D1, 나중에 R2로 바꿀 때 이 파일만 고친다)
// - 사장만 올리고 꺼낸다. 덮어쓰기·지우기 경로는 없다 (GoBD: 원본은 고치지 않는다).
// - 해시(SHA-256)는 서버가 바이트에서 직접 계산한다. 화면은 그 값을 구입 기록에 붙이고, 사건 장부가 그것을 봉인한다.
// - 형식은 내용으로 확인한다 (이름·확장자를 믿지 않는다).
import { newId, nowIso, cleanName } from './util.js';

export const MAX_EVIDENCE = 1400 * 1024; // 원본 바이트 (D1 한 줄 2MB 안에 base64로 들어간다)
export const EV_ID = /^ev_[A-Za-z0-9_-]{8,40}$/;

const MAGIC = {
  'application/pdf': (u) => u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46,
  'image/jpeg': (u) => u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff,
  'image/png': (u) => u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47,
  'application/xml': (u) => {
    let i = 0;
    if (u[0] === 0xef && u[1] === 0xbb && u[2] === 0xbf) i = 3;
    while (i < u.length && (u[i] === 0x20 || u[i] === 0x0a || u[i] === 0x0d || u[i] === 0x09)) i += 1;
    return u[i] === 0x3c; // '<'
  },
};
export const EV_TYPES = Object.keys(MAGIC);

function fromB64(b64) {
  if (typeof b64 !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4) return null;
  const bin = atob(b64);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) u[i] = bin.charCodeAt(i);
  return u;
}
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const day = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// 입력 확인 → { ok } 또는 { error }
export async function checkEvidence(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (!EV_TYPES.includes(b.mime)) return { error: 'type' };
  if (typeof b.data !== 'string' || b.data.length > Math.ceil(MAX_EVIDENCE / 3) * 4) return { error: 'size' };
  const u = fromB64(b.data);
  if (!u || !u.length) return { error: 'data' };
  if (u.length > MAX_EVIDENCE) return { error: 'size' };
  if (!MAGIC[b.mime](u)) return { error: 'type' };
  return {
    ok: true,
    bytes: u.length,
    sha: hex(await crypto.subtle.digest('SHA-256', u)),
    mime: b.mime,
    name: cleanName(String(b.name || ''), 80) || 'beleg',
    docDate: day(b.docDate),
    seller: cleanName(String(b.seller || ''), 60) || null,
    invoiceNo: cleanName(String(b.invoiceNo || ''), 40) || null,
    data: b.data,
  };
}

export async function putEvidence(db, shopId, member, ev) {
  const dup = await db.prepare('SELECT id, sha256, name, created_at FROM evidence WHERE shop_id = ? AND sha256 = ?').bind(shopId, ev.sha).first();
  if (dup) return { id: dup.id, sha: dup.sha256, name: dup.name, createdAt: dup.created_at, duplicate: true };
  const id = newId('ev');
  const at = nowIso();
  await db.prepare('INSERT INTO evidence (shop_id, id, sha256, mime, name, bytes, data, member_key, created_at, doc_date, seller, invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(shopId, id, ev.sha, ev.mime, ev.name, ev.bytes, ev.data, member.member_key, at, ev.docDate, ev.seller, ev.invoiceNo).run();
  return { id, sha: ev.sha, name: ev.name, createdAt: at, duplicate: false };
}

export async function listEvidence(db, shopId, { limit = 200 } = {}) {
  const { results } = await db.prepare('SELECT id, sha256, mime, name, bytes, created_at, doc_date, seller, invoice_no FROM evidence WHERE shop_id = ? ORDER BY created_at DESC LIMIT ?')
    .bind(shopId, Math.min(Math.max(1, limit), 500)).all();
  return (results || []).map((r) => ({ id: r.id, sha: r.sha256, mime: r.mime, name: r.name, bytes: r.bytes, createdAt: r.created_at, docDate: r.doc_date, seller: r.seller, invoiceNo: r.invoice_no }));
}

export async function getEvidence(db, shopId, id) {
  const r = await db.prepare('SELECT sha256, mime, name, data FROM evidence WHERE shop_id = ? AND id = ?').bind(shopId, id).first();
  if (!r) return null;
  const bytes = fromB64(r.data);
  // 꺼낼 때마다 해시를 다시 맞춰 본다: 저장된 뒤 바뀌었으면 숨기지 않고 알린다
  const same = hex(await crypto.subtle.digest('SHA-256', bytes)) === r.sha256;
  return { bytes, mime: r.mime, name: r.name, sha: r.sha256, same };
}
