-- 가게 위치 날씨 (Open-Meteo · DWD ICON). 가게가 아니라 좌표(소수 둘째 자리)로 쌓는다: 개인 정보 없음
CREATE TABLE weather_day (
  loc TEXT NOT NULL,
  day TEXT NOT NULL,
  tmax REAL NOT NULL,
  tmin REAL NOT NULL,
  precip REAL,
  code INTEGER,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY (loc, day)
);
-- 하루 2번(오전·오후 창)만 가져오게 기록
CREATE TABLE weather_fetch (
  loc TEXT NOT NULL,
  slot TEXT NOT NULL,
  at TEXT NOT NULL,
  ok INTEGER NOT NULL,
  tries INTEGER NOT NULL,
  PRIMARY KEY (loc, slot)
);
