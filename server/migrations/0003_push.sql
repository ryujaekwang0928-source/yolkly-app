-- 0003: 알림 (P10). 푸시에는 내용을 싣지 않는다: 휴대폰이 깨어나면 우리 서버에서 직접 읽는다.
CREATE TABLE push_subs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  shop_id TEXT NOT NULL REFERENCES shops(id),
  endpoint TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE INDEX push_subs_user ON push_subs(user_id, shop_id);

CREATE TABLE notices (
  id TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  member_key TEXT NOT NULL,           -- 받는 사람 (가게 안의 열쇠)
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '#now',
  urgent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  deliver_after TEXT NOT NULL,        -- 피크 중이면 피크가 끝난 뒤
  pushed_at TEXT,
  seen_at TEXT
);
CREATE INDEX notices_due ON notices(pushed_at, deliver_after);
CREATE INDEX notices_member ON notices(shop_id, member_key, seen_at);
