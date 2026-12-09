-- 0007: 증빙 원본 보관 (세무: 거래처 인보이스 XML·PDF, 영수증 사진)
-- 고칠 수 없다(덮어쓰기·지우기 경로 없음). 같은 파일(해시)을 두 번 올리면 처음 것을 돌려준다.
-- 보관: 만든 해의 끝부터 10년 (housekeep.js KEEP.evidenceDays, /datenschutz). 가게를 지우면 함께 지운다.
-- 지금은 D1(base64), 나중에 R2로 옮길 때 server/src/evidence.js 한 곳만 고친다.
CREATE TABLE evidence (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  mime TEXT NOT NULL,
  name TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  data TEXT NOT NULL,
  member_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  doc_date TEXT,
  seller TEXT,
  invoice_no TEXT,
  PRIMARY KEY (shop_id, id)
);
CREATE UNIQUE INDEX evidence_sha ON evidence (shop_id, sha256);
CREATE INDEX evidence_time ON evidence (shop_id, created_at);
