-- 0005: 사진 원본과 인스타 직접 연결
-- 사진: 줄인 JPEG(≤300KB)를 base64로. 14일 지나면 사장 화면이 지운다. 나중에 R2로 옮길 수 있게 server/src/photos.js 한 곳에서만 다룬다.
CREATE TABLE photos (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  id TEXT NOT NULL,
  member_key TEXT NOT NULL,           -- 찍은 사람
  data TEXT NOT NULL,                 -- data:image/jpeg;base64,...
  created_at TEXT NOT NULL,
  PRIMARY KEY (shop_id, id)
);

-- 인스타가 사진을 가져갈 몇 분짜리 공개 주소. 게시가 끝나면 바로 지운다.
CREATE TABLE photo_links (
  token_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  data TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- 가게 인스타 계정 연결. 토큰은 앱 비밀값으로 암호화해 둔다 (DB만 새어서는 못 쓴다).
CREATE TABLE insta_links (
  shop_id TEXT PRIMARY KEY REFERENCES shops(id),
  ig_user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  token_enc TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  refreshed_at TEXT NOT NULL,
  linked_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- 연결 과정의 한 번짜리 열쇠 (10분)
CREATE TABLE oauth_states (
  state_hash TEXT PRIMARY KEY,
  shop_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);
