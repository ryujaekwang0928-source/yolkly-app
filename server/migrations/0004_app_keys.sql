-- 0004: 서버가 스스로 만든 열쇠 (웹 푸시 VAPID). 사람이 비밀값을 손으로 옮기지 않게 처음 쓸 때 만든다.
CREATE TABLE app_keys (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  created_at TEXT NOT NULL
);
