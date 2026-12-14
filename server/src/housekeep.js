// 보관 기간을 '말'이 아니라 '자동 삭제'로 지킨다. 개인정보처리방침(/datenschutz)의 기간과 같은 숫자를 쓴다.
// 매 10분 cron에서 돈다. 한 번에 조금씩 지운다.
import { nowIso } from './util.js';

export const KEEP = {
  loginTokenDays: 1,      // 로그인 링크 (15분 유효) 기록
  inviteDays: 14,         // 초대 (7일 유효) 끝난 뒤
  noticeDays: 60,         // 알림함
  aiUsageDays: 90,        // AI 사용량 (횟수·토큰 수만)
  auditDays: 365,         // 누가 무엇을 했는지 (종류만)
  opsDays: 30,            // 직원 동작 기록 (사장 전체 저장에 이미 합쳐진 것)
  shopGraceDays: 30,      // 가게 지우기 → 이 기간 뒤 완전 삭제 (실수 복구용)
  photoDays: 30,          // 사진 원본 (화면은 14일에 지우고, 서버는 30일이면 무조건)
  sessionDays: 30,        // 로그인 유지
  // 사건 장부 (등급별). 세무 관련 기록은 10년, 근무시간·위생은 2년, 나머지는 1년
  ledgerTaxDays: 3650,
  ledgerWorkDays: 730,
  ledgerHygieneDays: 730,
  ledgerOtherDays: 365,
  // 증빙 원본 (인보이스·영수증): 만든 해의 끝부터 10년 (§ 147 AO). 아래 housekeep은 해 단위로 끊는다.
  evidenceDays: 3650,
  // 같은 요청 두 번 막기(요청 id와 첫 응답): 오프라인 발신함이 다시 보낼 수 있는 동안만
  idempotencyDays: 2,
  // 증빙 이메일 수신 이력 (발신 주소·제목·처리 결과만, 본문 없음). 첨부 원본은 evidence(10년)에
  mailLogDays: 400,
  weatherDays: 730,       // 날씨 기록 (좌표별, 개인 정보 없음) — 같은 요일·날씨 비교용
  weatherFetchDays: 14,   // 날씨를 가져온 시각 기록
};

const ago = (at, days) => new Date(Date.parse(at) - days * 86400e3).toISOString();

// 가게 하나의 모든 기록을 지운다 (가게 지우기 유예가 끝났을 때)
export async function purgeShop(db, shopId) {
  const tables = ['mail_log', 'mail_alias', 'idempotency', 'evidence', 'ledger', 'shop_state', 'shop_ops', 'shop_backups', 'photos', 'photo_links', 'insta_links', 'oauth_states', 'notices', 'push_subs', 'invites', 'ai_usage', 'audit', 'members'];
  await db.batch([
    ...tables.map((t) => db.prepare(`DELETE FROM ${t} WHERE shop_id = ?`).bind(shopId)),
    db.prepare('DELETE FROM shops WHERE id = ?').bind(shopId),
  ]);
}

// 가게를 지우면 바로: 바깥 연결(인스타)·알림 구독·초대를 끊는다. 기록 자체는 유예 뒤 purgeShop.
export async function closeShop(db, shopId) {
  await db.batch(['insta_links', 'push_subs', 'invites', 'photo_links', 'oauth_states'].map((t) => db.prepare(`DELETE FROM ${t} WHERE shop_id = ?`).bind(shopId)));
}

// 계정 지우기: 이 사람의 로그인·구독·알림·가게 소속을 지우고, 기록(audit)의 이름표는 떼어 낸다.
export async function purgeUser(db, userId) {
  const u = await db.prepare('SELECT email FROM users WHERE id = ?').bind(userId).first();
  const keys = (await db.prepare('SELECT shop_id, member_key FROM members WHERE user_id = ?').bind(userId).all()).results || [];
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM push_subs WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM idempotency WHERE user_id = ?').bind(userId),
    ...keys.map((k) => db.prepare('DELETE FROM notices WHERE shop_id = ? AND member_key = ?').bind(k.shop_id, k.member_key)),
    db.prepare('DELETE FROM members WHERE user_id = ?').bind(userId),
    db.prepare('DELETE FROM invites WHERE invited_by = ?').bind(userId),
    db.prepare('DELETE FROM oauth_states WHERE user_id = ?').bind(userId),
    db.prepare("UPDATE audit SET user_id = 'deleted' WHERE user_id = ?").bind(userId),
    ...(u ? [db.prepare('DELETE FROM login_tokens WHERE email = ?').bind(u.email), db.prepare('DELETE FROM invites WHERE email = ?').bind(u.email)] : []),
    db.prepare('DELETE FROM users WHERE id = ?').bind(userId),
  ]);
}

export async function housekeep(db, at = nowIso()) {
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(at),
    db.prepare('DELETE FROM login_tokens WHERE created_at <= ?').bind(ago(at, KEEP.loginTokenDays)),
    db.prepare('DELETE FROM invites WHERE expires_at <= ?').bind(ago(at, KEEP.inviteDays)),
    db.prepare('DELETE FROM notices WHERE created_at <= ?').bind(ago(at, KEEP.noticeDays)),
    db.prepare('DELETE FROM ai_usage WHERE day <= ?').bind(ago(at, KEEP.aiUsageDays).slice(0, 10)),
    db.prepare('DELETE FROM photos WHERE created_at <= ?').bind(ago(at, KEEP.photoDays)),
    db.prepare('DELETE FROM audit WHERE at <= ?').bind(ago(at, KEEP.auditDays)),
    db.prepare('DELETE FROM idempotency WHERE created_at <= ?').bind(ago(at, KEEP.idempotencyDays)),
    db.prepare('DELETE FROM mail_log WHERE at <= ?').bind(ago(at, KEEP.mailLogDays)),
    db.prepare('DELETE FROM weather_day WHERE day <= ?').bind(ago(at, KEEP.weatherDays).slice(0, 10)),
    db.prepare('DELETE FROM weather_fetch WHERE at <= ?').bind(ago(at, KEEP.weatherFetchDays)),
    // 2026년에 올린 증빙은 2036년 12월 31일까지 둔다 (해 단위로 센다, 윤년 때문에 날 수로 빼지 않는다)
    db.prepare('DELETE FROM evidence WHERE created_at < ?').bind(`${Number(at.slice(0, 4)) - Math.round(KEEP.evidenceDays / 365)}-01-01`),
    ...[['tax', KEEP.ledgerTaxDays], ['work', KEEP.ledgerWorkDays], ['hygiene', KEEP.ledgerHygieneDays], ['other', KEEP.ledgerOtherDays]]
      .map(([ch, d]) => db.prepare('DELETE FROM ledger WHERE chain = ? AND at <= ? AND hash IS NOT NULL').bind(ch, ago(at, d))),
    db.prepare('DELETE FROM shop_ops WHERE at <= ? AND version <= (SELECT full_version FROM shop_state s WHERE s.shop_id = shop_ops.shop_id)').bind(ago(at, KEEP.opsDays)),
  ]);
  const { results } = await db.prepare('SELECT id FROM shops WHERE deleted_at IS NOT NULL AND deleted_at <= ? LIMIT 5').bind(ago(at, KEEP.shopGraceDays)).all();
  for (const s of results || []) await purgeShop(db, s.id);
  return (results || []).length;
}
