-- 0010: 가게 전용 증빙 이메일 수신함
-- mail_alias: 가게마다 추측할 수 없는 수신 주소(inv-<token>@<INVOICE_EMAIL_DOMAIN>). 재발급하면 옛 주소는 끄고(active=0) 새 주소를 만든다 — 옛 주소로 온 메일은 거부.
-- mail_log: 받은 메일 이력(발신 주소·제목·처리 결과). 본문은 저장하지 않는다. 첨부 원본은 evidence(10년)에.
-- 보관: mail_log 400일 (housekeep.js KEEP.mailLogDays, /datenschutz). 가게를 지우면 둘 다 지운다(purgeShop).
CREATE TABLE mail_alias (
  token TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX mail_alias_shop ON mail_alias (shop_id, active);
CREATE TABLE mail_log (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  id TEXT NOT NULL,
  at TEXT NOT NULL,
  sender TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL,
  detail TEXT NOT NULL,
  PRIMARY KEY (shop_id, id)
);
CREATE INDEX mail_log_time ON mail_log (shop_id, at);
