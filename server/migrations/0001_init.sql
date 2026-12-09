-- 0001: 사람·가게·소속·로그인·가게 상태
-- 원칙: 비밀번호를 받지 않는다(이메일 링크 로그인). 토큰은 해시만 저장한다. 개인 식별 정보는 이메일과 이름뿐.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,            -- 소문자로 저장
  name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE shops (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT                         -- 사장이 지우면 표시 후 30일 뒤 완전 삭제
);

-- 한 사람이 여러 가게에, 한 가게에 여러 사람
CREATE TABLE members (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('owner', 'staff')),
  member_key TEXT NOT NULL,               -- 가게 상태의 team[].id 와 잇는 열쇠
  delegated TEXT NOT NULL DEFAULT '[]',   -- 맡긴 일: ["marketing"] 등 (권한 위임)
  created_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, user_id)
);
CREATE INDEX members_user ON members(user_id);

-- 직원 초대: 사장이 이메일과 이름을 적으면 링크가 간다
CREATE TABLE invites (
  token_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  member_key TEXT NOT NULL,
  invited_by TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  used_at TEXT
);

-- 로그인 링크 (15분, 한 번만)
CREATE TABLE login_tokens (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  invite_hash TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX login_tokens_email ON login_tokens(email, created_at);

CREATE TABLE sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- 가게 상태: 지금 대시보드의 상태 문서 하나를 그대로 옮긴다 (1단계).
-- version 으로 동시 저장 충돌을 막는다.
CREATE TABLE shop_state (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id),
  version INTEGER NOT NULL,
  state TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  saved_by TEXT NOT NULL,
  full_version INTEGER NOT NULL DEFAULT 0  -- 사장이 상태 전체를 마지막으로 저장한 버전
);

-- 직원·사장이 보낸 동작(op) 기록. 사장이 오래된 화면에서 저장해도 그 사이의 동작을 다시 얹는다.
CREATE TABLE shop_ops (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  version INTEGER NOT NULL,
  op TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY (shop_id, version)
);

-- 요일별 백업 7개 (하루 한 번 덮어쓰며 돈다)
CREATE TABLE shop_backups (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  slot INTEGER NOT NULL CHECK (slot BETWEEN 0 AND 6),
  state TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, slot)
);

-- 누가 무엇을 바꿨는지 (내용은 남기지 않고 종류만)
CREATE TABLE audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT,
  user_id TEXT,
  action TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE INDEX audit_shop ON audit(shop_id, at);
