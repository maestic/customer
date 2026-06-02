# 마에스틱 (MAESTIC) · 유튜브 쇼츠 운영 관리 포털

고객의 유튜브 쇼츠 제작을 **대행·관리**하는 마에스틱 운영팀을 위한 웹 MVP입니다.
업로드된 엑셀(`마에스틱 고객현황` / `업로드 관리 2026년 3월`)을 기반으로 실제 데이터를 시드합니다.

> **무설치 실행** — 외부 npm 패키지 없이 Node.js 내장 모듈(`node:http`, `node:crypto`, `node:sqlite`)만 사용합니다. `npm install` 불필요.

## 빠른 시작

```bash
node --version          # v22.5.0 이상 필요 (node:sqlite 사용)
npm start               # http://localhost:3000
```

최초 실행 시 자동으로 DB(`data/maestic.db`)를 만들고 시드합니다.
데이터를 초기화하려면:

```bash
npm run seed            # --reset 포함, 데모 데이터 재생성
```

## 로그인 정보 (데모)

| 구분 | 계정 | 비고 |
|---|---|---|
| 관리자 | `admin` / `maestic2026` | 전체 고객 접근·수정 |
| 고객(뉴스덕) | 고객번호 `012` / PIN `1012` | 본인 데이터만 |
| 고객(부산광역시) | `022` / `1022` | |
| 고객(엘사국제학교) | `017` / `1017` | |

전체 고객 PIN: `000/0000 001/1001 011/1011 012/1012 017/1017 018/1018 020/1020 021/1021 022/1022 023/1023`
**운영 전 반드시 PIN/비밀번호를 변경하세요.**

## 핵심 기능

| 기능 | 관리자 | 고객 |
|---|---|---|
| **로그인** | ID/PW | 고객번호 + 4자리 PIN |
| **권한 분리** | 전체 고객 조회·수정 | 본인 데이터만 접근 |
| **월별 업로드 현황** | 모든 필드 조회·수정 | 조회 + 메모(고객요청)만 수정 |
| **기사 Pick** | 추천 기사 최대 10개 등록 | 직접 입력 최대 5개 + **최대 5개 선택** |
| **대본 관리** | 업로드/검토/수정요청/승인 | 업로드/수정/검토 의견 |
| **AI 프롬프트** | 고객별 프롬프트 생성·수정 | 조회 + 대본 생성 실행 |
| **AI 생성(GPT/Claude)** | ✓ | ✓ |

## GPT / Claude 연동

`src/ai.js`가 GPT(OpenAI)·Claude(Anthropic)를 통합 호출합니다.
**API 키가 없으면 자동으로 mock 응답**을 반환해 키 없이도 전체 흐름을 시연할 수 있습니다.

```bash
# 실제 호출하려면 환경변수 설정 후 재시작
export OPENAI_API_KEY=sk-...
export ANTHROPIC_API_KEY=sk-ant-...
npm start
```

- 고객별 프롬프트에 `provider`(gpt/claude), `model`, `system_prompt`, `user_template` 저장
- 템플릿 변수는 `{{topic}}` 형식 — 생성 시 화면에서 값 입력
- 모든 생성 요청은 `ai_runs` 테이블에 로그로 남습니다

## 프로젝트 구조

```
src/
  server.js   HTTP 서버 + REST API 라우팅 + 정적 파일 서빙
  db.js       node:sqlite 스키마/마이그레이션
  seed.js     엑셀 기반 시드 데이터 (2026년 3월)
  auth.js     scrypt 해시 + 세션(쿠키) 인증
  ai.js       GPT/Claude 연동 (키 없으면 mock)
public/
  index.html  SPA 셸
  app.js      프론트엔드 (vanilla JS)
  styles.css  다크 테마 UI
data/
  maestic.db  생성됨 (gitignore)
```

## API 요약

- `POST /api/login/admin`, `POST /api/login/customer`, `POST /api/logout`, `GET /api/me`
- `GET /api/customers`, `GET /api/customers/:id`
- `GET /api/uploads`, `PUT /api/uploads/:id`, `POST /api/uploads`
- `GET /api/picks`, `POST /api/picks`, `GET /api/picks/:id`,
  `POST /api/picks/:id/articles`, `POST /api/picks/:id/select`, `DELETE /api/articles/:id`
- `GET /api/scripts`, `POST /api/scripts`, `GET /api/scripts/:id`, `PUT /api/scripts/:id`, `POST /api/scripts/:id/reviews`
- `GET /api/prompts`, `POST /api/prompts`, `PUT /api/prompts/:id`, `DELETE /api/prompts/:id`
- `POST /api/ai/generate`, `GET /api/ai/runs`, `GET /api/ai/config`

## 보안 메모 (MVP)

- PIN/비밀번호는 scrypt + salt 해시 저장, 세션은 HttpOnly 쿠키(12시간)
- 모든 고객 리소스는 서버에서 소유권 검증(관리자 전체 / 고객 본인만)
- 정적 파일 경로 우회(traversal) 차단
- 운영 배포 시: HTTPS, CSRF 토큰, rate limit, PIN 변경 강제 등 추가 권장

## 범위 외 (요청에 따라 제외됨)

- LINE 기반 운영 / claw 연동을 위한 webhook·API 연동
