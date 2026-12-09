// 사진 원본 저장 (지금은 D1, 나중에 R2로 바꿀 때 이 파일만 고친다)
// 누가 볼 수 있나: 사장, 마케팅 담당, 찍은 본인. 다른 직원 사진은 남이 덮어쓸 수 없다.
import { nowIso } from './util.js';

export const MAX_PHOTO = 400 * 1024; // data URL 길이 (앱은 300KB로 줄여 보낸다)
export const PHOTO_ID = /^[a-z]{2}_[A-Za-z0-9_-]{6,40}$/;
export const okImage = (d, max = MAX_PHOTO) => typeof d === 'string' && d.length <= max && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(d);

export const isMarketing = (member) => member.role === 'owner' || (member.delegated || []).includes('marketing');

export async function putPhoto(db, shopId, member, id, data) {
  const cur = await db.prepare('SELECT member_key FROM photos WHERE shop_id = ? AND id = ?').bind(shopId, id).first();
  if (cur && cur.member_key !== member.member_key && member.role !== 'owner') return 'forbidden';
  await db.prepare('INSERT INTO photos (shop_id, id, member_key, data, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(shop_id, id) DO UPDATE SET data = excluded.data')
    .bind(shopId, id, cur ? cur.member_key : member.member_key, data, nowIso()).run();
  return 'ok';
}

export async function getPhoto(db, shopId, member, id) {
  const row = await db.prepare('SELECT member_key, data FROM photos WHERE shop_id = ? AND id = ?').bind(shopId, id).first();
  if (!row) return null;
  if (!isMarketing(member) && row.member_key !== member.member_key) return null; // 있는지조차 알리지 않는다
  return row.data;
}

export async function delPhoto(db, shopId, member, id) {
  const row = await db.prepare('SELECT member_key FROM photos WHERE shop_id = ? AND id = ?').bind(shopId, id).first();
  if (!row) return 'ok';
  if (!isMarketing(member) && row.member_key !== member.member_key) return 'forbidden';
  await db.prepare('DELETE FROM photos WHERE shop_id = ? AND id = ?').bind(shopId, id).run();
  return 'ok';
}

// data URL → 바이트
export function dataBytes(d) {
  const [h, b] = d.split(',');
  const bin = atob(b);
  const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) u[i] = bin.charCodeAt(i);
  return { type: h.slice(5, h.indexOf(';')), bytes: u };
}
