-- 0009: 모든 가게가 함께 읽는 자료 (가게 신문·법 변경 분기 점검·관청 정보)
-- 예약 작업(이달의 외식 트렌드 · 세법·행정 의무 분기 점검 · 관청 정보 분기 점검)이 공식 출처로 조사해 쓴다.
-- 가게 데이터가 아니라 공개 자료 요약이라 shop_id가 없다. 앱은 읽기만 한다.
CREATE TABLE shared_docs (
  path TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
