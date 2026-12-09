# 운영 대시보드 v0

소상공인 가게 사장님용 운영 통합 대시보드. 지금 가동: 관제실, 메뉴원가, 세금 루프, 검증.

## 명령
- `npm install` : 처음 한 번
- `npm test` : 엔진 검사 (전부 통과해야 함)
- `node build.mjs` : `dist/index.html` 한 장으로 묶기

## 구조 (백엔드 = 화면과 분리된 엔진)
- `src/core/` : 금액·단위 환산, 메뉴원가, 손익분기, 자체 검사(손계산 케이스)
- `src/tax/` : 사업자 유형별 세금 루프, 근거 사실과 출처(`facts.js`)
- `src/rules/` : 지역 규칙 레지스트리(의무·벌금·혜택, 출처·확인 상태), 해당 여부·기한 엔진
- `src/intake/` : 영수증 AI 읽기 프롬프트, 결과 정리, 합계 검산, 저장
- `src/advisor/` : AI 참모. 인사이트는 엔진이 계산(insights.js), AI에는 요약만 맡김. AI가 쓴 숫자 검산(brief.js)
- `src/store/` : 데이터 모양·검증(`schema.js`), 저장소(`repo.js`), 예시 가게
- `src/ui/` : 화면. `orbit.js`가 첫 화면 궤도, `views/`가 각 화면
- `test/` : node 테스트

## 규칙
1. 엔진(`core`, `tax`)은 화면 코드를 import 하지 않는다.
2. 모르는 값은 0으로 바꾸지 않는다. 미완성으로 표시한다.
3. 세법 사실을 바꾸면 `src/tax/facts.js`의 출처와 확인일을 함께 바꾼다.
4. 계산을 바꾸면 `src/core/selfcheck.js`에 손계산 케이스를 먼저 추가한다.
5. 관청 규칙을 추가할 때는 `src/rules/registry.js`에 출처 링크와 status를 반드시 단다. 출처 없는 규칙은 사장님 화면에 나오지 않는다.
6. AI 참모의 제안에 새 인사이트를 추가할 때는 숫자를 엔진에서 계산하고 test/advisor.test.js에 손계산 케이스를 붙인다.
