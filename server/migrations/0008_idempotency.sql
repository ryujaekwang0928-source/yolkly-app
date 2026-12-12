-- 0008: 같은 요청이 두 번 와도 한 번만 (주방 네트워크 재시도·오프라인 발신함)
-- 화면은 바꾸는 요청마다 X-Client-Req-Id를 붙인다. 서버는 (가게, 사람, 요청 id)마다 첫 응답을 저장해 두고
-- 같은 id가 다시 오면 처리하지 않고 저장한 응답을 돌려준다. 처리 중이면 'in-flight'(409).
-- 보관: 2일 (housekeep.js KEEP.idempotencyDays, /datenschutz)
CREATE TABLE idempotency (
  shop_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  req_id TEXT NOT NULL,
  method TEXT NOT NULL,
  path TEXT NOT NULL,
  status INTEGER,
  body TEXT,
  created_at TEXT NOT NULL,
  done_at TEXT,
  PRIMARY KEY (shop_id, user_id, req_id)
);
CREATE INDEX idempotency_time ON idempotency (created_at);
