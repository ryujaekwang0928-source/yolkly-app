-- 0006: 사건 장부 (운영 원장). 지우지 않고 쌓는다. 보관 등급(chain)별 기간이 지나면 가장 오래된 것부터만 지운다.
CREATE TABLE ledger (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id TEXT NOT NULL REFERENCES shops(id),
  chain TEXT NOT NULL,          -- tax | work | hygiene | other
  at TEXT NOT NULL,
  version INTEGER NOT NULL,     -- 이 변경이 만든 가게 상태 버전
  actor TEXT NOT NULL,          -- 가게 안 별칭(member key). 계정 id는 남기지 않는다
  role TEXT NOT NULL,
  source TEXT NOT NULL,         -- save | op | restore | import
  op TEXT NOT NULL,             -- 직원 동작 종류 (op일 때)
  entity TEXT NOT NULL,         -- shifts, hygiene, menus, profile …
  ekey TEXT NOT NULL,           -- 항목 id 또는 필드 이름
  action TEXT NOT NULL,         -- add | change | remove | archive
  before TEXT,
  after TEXT,
  prev_hash TEXT,
  hash TEXT                     -- cron이 봉인 (NULL = 아직)
);
CREATE INDEX ledger_shop ON ledger (shop_id, seq);
CREATE INDEX ledger_entity ON ledger (shop_id, entity, seq);
CREATE INDEX ledger_unsealed ON ledger (hash, seq);
