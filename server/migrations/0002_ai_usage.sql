-- 0002: AI 사용량 (가게별·하루별). 우리 API 키 하나를 모든 가게가 함께 쓰므로 가게마다 하루 한도를 둔다.
CREATE TABLE ai_usage (
  shop_id TEXT NOT NULL REFERENCES shops(id),
  day TEXT NOT NULL,
  calls INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, day)
);
