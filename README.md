# 가게 운영 대시보드 — 자체 웹앱

한 저장소에 앱(`app/`)과 서버(`server/`)가 같이 있습니다.

- `app/` — 지금까지 만든 대시보드 (빌드하면 `app/dist/index.html` 하나). 원칙 테스트가 통과해야만 빌드됩니다.
- `server/` — Cloudflare Worker (Hono) + D1(SQLite). 이메일 링크 로그인, 가게별 데이터, 서버 권한 검사(P7·P8).

## 원칙이 코드에서 지켜지는 곳

| 원칙 | 어디서 |
|---|---|
| 비밀번호 없음 · 토큰은 해시만 | `server/src/worker.js` 로그인, `util.js` sha256 |
| P8 직원에게 돈·사유가 아예 안 감 (허용 목록, 기본은 막힘) | `server/src/perm.js` `staffProjection` |
| P7 직원은 덮어쓰기 불가, 정해진 동작만 · 누가는 서버가 채움 | `perm.js` `OPS`, `worker.js` `/ops` |
| 직원 기록이 사장 저장에 지워지지 않음 | `store.js` `saveFull` (동작 다시 얹기) |
| 빈 상태로 덮어쓰기 거절 · 요일별 백업 | `store.js` |
| 내보내기·지우기는 언제나 | `/api/shops/:id/export`, `DELETE /api/shops/:id` |
| 남의 가게는 있는지조차 모름 (404) | `needMember` |

테스트: `npm test` (앱 + 서버). 서버만: `npm run test:server`.

## 처음 배포 (한 번만)

```bash
npm install
npx wrangler login                       # Cloudflare 계정
npx wrangler d1 create gage              # 나온 database_id 를 wrangler.toml 에
npm run db:remote                        # 표 만들기
npx wrangler secret put RESEND_API_KEY   # 메일 (resend.com)
npm run deploy                           # 테스트 → 빌드 → 배포
```

`wrangler.toml` 의 `MAIL_FROM` 은 Resend 에서 확인한 도메인 주소로 바꿉니다.

## 로컬 개발

```bash
printf 'DEV=1\n' > .dev.vars   # 메일 대신 화면에 로그인 링크
npm run db:local
npm run dev                    # http://localhost:8787
```
