<!-- 2026-11-29 14:57 KST -->

# 구현 계획: 공정한 온라인 퀴즈 대회 웹 앱

## 1. 개요

- 결론: 구현은 3개 묶음, 16개 태스크로 함. 묶음 A(기본 기능 8개가 도는 최소 판과 첫 배포)를 12/2~12/3에 먼저 끝내고, 묶음 B(규칙의 두 번째 벽과 허점 차단), 묶음 C(화면 품질과 제출 문서)를 이어서 함(`docs/착수계획/01_체계.md` 3.2절, PRD 9장)
- 원본: `docs/PRD.md`(요구사항 R-01~R-78), `docs/DESIGN.md`(main의 최신 판, 커밋 `4fdd8b2` 이후). 이 계획은 설계를 옮겨 적지 않고 절 번호로 가리킴
- 구조: 브라우저는 Supabase Auth만 직접 부르고, 화면의 데이터는 Next.js 서버가 사용자의 로그인 정보로 `qz_` DB 함수를 불러 가져옴(설계 3.1절). 규칙의 최종 판정은 DB 함수 16개와 트리거 6개가 함
- 기술: Next.js App Router(Vercel 배포), `@supabase/ssr`, Supabase Postgres(프로젝트 `recipe4fridge`), OpenRouter 무료 모델
- 시험: 태스크마다 「완료 확인」 칸의 명령이나 화면으로 확인하고, 시험 번호(`T-…`)는 `docs/TEST-PLAN.md`를 따름
- 쓰는 법: 태스크 1개를 끝내면 커밋하고, 커밋 메시지에 요구사항 번호를 적음(`CLAUDE.md` 7장 4번)

## 2. 전역 제약

- 결론: 모든 태스크는 아래 제약을 함께 지킴. 각 줄의 근거 문서가 원본임

| 제약 | 근거 |
|---|---|
| 규칙에서 금지한 요청은 DB 함수, 제약, 트리거, RLS가 막음. 화면에서 단추를 숨기는 것은 표시일 뿐임 | 공고 2.4절, 설계 3.1절 |
| 테이블과 함수 이름은 `qz_`로 시작함. 공고 2.7.3항의 이름은 그대로 쓰고 `qz_profiles.role`은 옮기지 않음 | 공고 2.7.2항, 설계 4.2절 |
| `qz_` 밖의 테이블, 함수, 정책은 읽기 외에 건드리지 않음. SQL을 적용하기 전에 `qz_` 객체만 다루는지 확인함 | `CLAUDE.md` 4장 |
| 시각은 DB의 `now()`로 판정하고, 시각 칸의 값은 오프셋이 없으면 `+09:00`으로 해석함 | 공고 2.2절 5번, 2.6.10항, 설계 6.2절 |
| `security definer` 함수는 `set search_path = ''`이고, 실행 권한은 설계 4.4절의 「부를 수 있는 역할」에만 줌. 함수를 다시 만들 때마다 회수를 다시 실행함 | 설계 3.3절 |
| 실패는 `막힘: <이유>` 꼴의 예외로 내고, 화면은 `막힘:`으로 시작하는 메시지만 `result`에 보임 | 설계 4.4절, 6.1절 |
| `data-testid`는 공고 2.6절의 철자 그대로 씀 | 공고 2.6절, PRD 4.3절 |
| OpenRouter 키, Supabase secret 키, DB 비밀번호는 서버 쪽 환경 변수에만 두고 `NEXT_PUBLIC_`을 붙이지 않음. 실행 중인 앱은 secret 키를 쓰지 않음 | 공고 2.7.1항, 설계 3.5절 |
| 문항, 계정, 화면에 실제 사람의 이름이나 학번을 쓰지 않음(제출자 표시 「9999 신해웅」은 예외) | 공고 3.2절 4번, 2.6.9항 |
| 서버의 로그인 판정은 `getClaims()`로 함 | 설계 3.5절 |

## 3. 검토 초점

- 결론: 설계가 다루나 태스크의 기본 시험이 놓치기 쉬운 입력 5개를 아래에 두고, 각각을 맡은 태스크의 완료 확인에 넣었음

| 입력이나 상황 | 기대 동작 | 맡은 태스크 |
|---|---|---|
| 시작 뒤 4분 59초와 5분 1초에 제출함 | 앞은 「제출」, 뒤는 「지각」이고 0점임. 판정은 DB의 `now()`로 함 | P-07 |
| 대회 시작 시각 직전의 문항 편집과 직후의 응시 시작이 겹침 | 대회 행을 잠가 한쪽만 성공함(설계 4.4절) | P-06, P-07 |
| 채점 프로그램이 같은 계정으로 채점마다 새 대회를 개최해 목록이 길어짐 | 모든 대회의 `contest-link`가 첫 화면 한 곳에 있고 새 대회가 위에 옴(설계 6.1절) | P-05 |
| 자료와 근거 문장에 줄바꿈, 전각 공백, 폭 없는 공백이 섞임 | 정규화한 뒤 부분 문자열로 대조해 승인됨. 공백만 든 근거는 거절됨(설계 4.4절 판정 방식) | P-06 |
| 무료 모델이 429를 내거나 형식이 틀린 응답을 줌 | `result`에 「실패:」와 손으로 넣는 칸의 안내가 보이고, 초안은 저장되지 않음(설계 6.3절) | P-09 |

## 4. 태스크

### 4.1 묶음 A: 최소 판과 첫 배포(12/1~12/3)

- 결론: 기본 기능 8개(공고 3.1.1항)를 배포 앱에서 돌리는 데 필요한 태스크 10개임. DB 함수는 처음부터 설계 4.4절의 검사를 모두 넣음. 나중에 검사를 더하면 함수와 시험을 두 번 고쳐야 하기 때문임

| 번호 | 하는 일 | 요구사항 | 맡을 에이전트 | 완료 확인 |
|---|---|---|---|---|
| P-01 | Next.js 프로젝트 뼈대, Supabase 클라이언트(서버용, 브라우저용, `getClaims()`), 모든 화면 아래의 `build-sha`·`submitter`, `next.config`의 보안 헤더(설계 6.1절), Vercel 연결 | R-58, R-62, R-63, R-64 | frontend-developer, backend-developer | `npm run build` 통과. 배포 주소의 로그인하지 않은 첫 화면에 `build-sha` 7자리와 「9999 신해웅」이 보임 |
| P-02 | 테이블 8개, 제약, RLS, 정책 2개, 권한 회수와 부여, 스키마 `qz_private`와 도우미 함수 `parse_kst`, `norm`, `has_superlative`(설계 4.1절~4.3절). SQL은 `db/migrations/`에 파일로 둠 | R-12, R-16, R-28, R-46, R-66~R-72 | backend-developer | Supabase MCP `list_tables`로 8개 확인. 설계 4.5절 점검 1, 3의 쿼리가 기대 결과를 냄 |
| P-03 | 첫 화면의 이메일 로그인과 `login-github`, `/auth/callback`(`next` 인자 검사), `logout`, `/role` 화면과 `qz_choose_role`. 프로필이 없으면 `/role`로 보냄(설계 6.1절) | R-01, R-03, R-04, R-05, R-52, R-53 | frontend-developer, backend-developer | 배포 앱에서 `login-github`를 누르면 깃허브 인증 화면으로 감. 새 계정은 `/role`에서 역할을 1번만 고름. 두 번째 `qz_choose_role` 직접 요청은 「막힘」 |
| P-04 | 채점용 계정 5개 스크립트 `scripts/seed-grading-accounts`(설계 3.5절). 비밀번호는 `docs/기말_교수_쪽지용.csv`에서 읽고 출력하지 않음 | R-73 | backend-developer | 신 교수가 로컬에서 1회 실행함. 5개 계정이 가입 확인 없이 로그인되고 `/role`을 거치지 않음 |
| P-05 | `/contests/new` 화면, 서버 함수 `toTimestamptz`, `qz_create_contest`, 첫 화면의 대회 목록과 `contest-link`(모든 대회, 새 대회가 위) | R-02, R-07, R-11, R-12, R-49, R-59 | frontend-developer, backend-developer | 배포 앱에서 `2026-12-15T09:00`과 `2026-12-15T09:00:00+09:00`이 같은 `starts_at`으로 저장됨. 응시자 토큰의 `qz_create_contest`는 「막힘」. 대회 30개에서도 새 대회 링크가 첫 화면에 있음 |
| P-06 | 대회 화면(출제자): 자료 칸과 `source-save`, 문항 양식, 초안과 승인 문항 목록, 응시 목록. 함수 `qz_save_source`, `qz_save_question`, `qz_delete_question`, `qz_approve_question`(승인 조건 4개), `qz_setter_view`. `question-save`가 바뀐 자료를 먼저 저장함(설계 6.5절). `question-correct`는 글 칸(설계 6.6절) | R-08, R-09, R-10, R-15, R-40, R-42~R-47, R-51, R-54, R-60 | backend-developer, frontend-developer | 표지만 눌러 문항 5개를 저장하고 승인함. 사례 E01의 입력(공백만 든 근거, 끝에 공백이 붙은 선택지, NULL이 든 배열)이 거절되고, 줄바꿈과 전각 공백이 섞인 바른 근거는 승인됨. 남의 대회 문항을 고치는 직접 요청은 「막힘」 |
| P-07 | 대회 화면(응시자)과 응시 화면: `start-attempt`와 이어 풀기 단추, 모든 문항을 한 화면에, 고를 때마다 저장, 남은 시간, `submit-answers`, `result`, 제출 뒤 `my-answers-link`와 `leaderboard-link`. 함수 `qz_contest_status`, `qz_start_attempt`(순서 섞기), `qz_get_attempt`, `qz_save_response`, `qz_submit_attempt` | R-06, R-13, R-14, R-16, R-18~R-24, R-55, R-56 | backend-developer, frontend-developer | 표지만 눌러 응시하고 제출하면 `result`가 「제출」로 시작함. 새로 고치면 같은 응시가 이어짐. 4분 59초 제출은 「제출」, 5분 1초 제출은 「지각」이고 0점. 두 번째 `qz_start_attempt` 직접 요청은 「막힘」 |
| P-08 | `/contests/[id]/my`(내 답안)와 `/contests/[id]/leaderboard`(순위표). 함수 `qz_my_answers`, `qz_leaderboard`. 외부인도 대회 화면에서 `leaderboard-link`로 감 | R-02, R-22, R-23, R-28~R-35, R-50, R-57 | backend-developer, frontend-developer | 정답 공개 전 `my-answer-row`에 정답 글이 없고 공개 뒤 `correct-choice`가 보임. 순위가 1, 1, 3으로 보임. 로그아웃 상태에서 순위표가 보임. 지각 응시는 순위표에 없음 |
| P-09 | `/api/contests/[id]/ai-draft` 경로 처리기(`Origin` 확인, `qz_ai_precheck`, OpenRouter 호출, `qz_save_question(origin='ai')`), `ai-draft` 단추와 실패 안내(설계 6.3절). 모델과 대체 순서는 이 태스크에서 정하고 설계 6.3절에 `/doc-change`로 적음 | R-39, R-41, R-47 | ai-integration-specialist | 배포 앱에서 `ai-draft`를 누르면 초안이 생김. 키를 지운 미리 보기 배포에서는 `result`가 「실패:」로 시작하고 손으로 넣는 칸을 안내함. 10초 안의 두 번째 호출은 「막힘」 |
| P-10 | 첫 배포의 기본 기능 확인: Vercel 환경 변수, Supabase의 이동 주소 설정 확인(5장의 신 교수 할 일), 화면마다 공고 2.6.11항의 표지 점검 코드, 채점용 계정으로 기본 기능 ①~⑧ 실행 | R-48, R-61, R-75 | qa-engineer | `docs/TEST-PLAN.md`의 기본 기능 시험이 배포 앱에서 모두 통과함. 표지 점검의 ② 줄이 모든 화면에서 0개임 |

### 4.2 묶음 B: 규칙의 두 번째 벽과 허점 차단(12/4~12/6)

- 결론: 묶음 A의 함수에 더해 트리거, 이탈 횟수, 권한 점검, 서버 경로의 보호를 넣고 허점 시험을 모두 실행함

| 번호 | 하는 일 | 요구사항 | 맡을 에이전트 | 완료 확인 |
|---|---|---|---|---|
| P-11 | 트리거 6개(설계 4.3절): `qz_profiles_lock_role`, `qz_attempts_lock_result`, `qz_contests_lock_after_start`, `qz_responses_lock_after_submit`, `qz_questions_lock_after_start`, `qz_answer_keys_lock_after_start` | R-05, R-15, R-17, R-24, R-36 | backend-developer | SQL 편집기에서 시작 뒤 문항과 정답, 제출 뒤 답안과 점수, 역할을 바꾸는 `update`가 모두 거절됨 |
| P-12 | 이탈 횟수: 응시 화면의 이벤트 처리(설계 6.4절), `/api/attempts/[id]/leave`(`Origin` 확인), `qz_record_leave`, 응시 화면의 안내, 출제자 응시 목록의 `leave-count` | R-25, R-26, R-27 | frontend-developer, backend-developer | 탭을 바꾸면 1번만 셈. 같은 요청을 동시에 10개 보내도 1만 늘어남. 출제자 화면의 `leave-count`가 같은 값임 |
| P-13 | 허점 막기: 함수 실행 권한 점검 쿼리(보안 검토 S-2)로 설계 4.4절과 대조, 오류 메시지 변환(설계 6.1절), 사용자별 화면의 `force-dynamic`과 `Cache-Control` 확인, 금지 동작 단추의 숨김과 「막힘」 표시 | R-37, R-38, R-64 | security-reviewer, backend-developer | 점검 쿼리의 결과가 설계 4.4절 표와 같음. 배포 앱의 사용자별 화면 응답이 `private, no-store`임. 브라우저 번들에서 키 이름과 값 모양의 문자열이 나오지 않음 |
| P-14 | 허점 시험 실행과 고침: `docs/TEST-PLAN.md`의 규칙 시험, 보안 검토 재현(S-1~S-17), 정답 분리 점검 1~4, 사례 재실행(E01, E02, S03)을 배포 앱에서 실행함. 실패하면 `/pre-fix-commit`으로 커밋하고 멈춤 | R-38 | qa-engineer, security-reviewer | 시험 출력이 파일로 남고, 모든 시험이 기대 결과와 같음. 고친 것은 고치기 전 커밋과 고친 커밋이 짝으로 있음 |

### 4.3 묶음 C: 화면 품질과 제출 문서(12/7~12/10)

- 결론: 화면 설계(설계 8장)를 모든 화면에 적용하고, 마감 판의 문서를 만듦

| 번호 | 하는 일 | 요구사항 | 맡을 에이전트 | 완료 확인 |
|---|---|---|---|---|
| P-15 | 화면 설계 적용: 색, 글꼴, 간격, 모서리, 공통 요소, 화면마다의 배치(설계 8.3절~8.6절). 강조색은 신 교수가 첫 배포 화면으로 판정함(설계 8.3절) | R-76, R-77, R-78 | frontend-developer | `docs/TEST-PLAN.md`의 화면 품질 시험 9개가 통과함. 표지 점검을 다시 실행해 ② 줄이 0개임 |
| P-16 | `README.md`(앱 주소, 역할마다 쓰는 법, 접근 제한 방식, 바꾼 테이블과 열, 문서 경로)와 `db/schema.sql`(테이블, 제약, 정책, 함수, 트리거, 권한, `qz_private` 포함) | R-65, R-67, R-70, R-74 | backend-developer | `db/schema.sql`에 함수 16개, 트리거 6개, `qz_private.qz_answer_keys`가 있음(`grep -c`로 셈). `README.md`가 공고 4.2절 2번의 항목을 모두 담음 |

## 5. 신 교수가 직접 할 일

- 결론: 계정 인증과 비밀 값의 입력은 클로드가 하지 않고 신 교수가 함. 태스크는 이 일이 끝나야 시작할 수 있음

| 번호 | 할 일 | 필요한 태스크 | 때 |
|---|---|---|---|
| H-01 | Supabase MCP를 local 범위로 다시 연결하고 브라우저에서 인증함(노트 8.4.2.2목). 수행00에서 `recipe4fridge`를 읽을 때 권한 오류가 났음 | P-02 | 5단계 시작 전 |
| H-02 | 깃허브에서 OAuth 앱을 만들고, 콜백 주소에 Supabase의 `/auth/v1/callback` 주소를 넣음. 받은 Client ID와 Client secret을 Supabase의 GitHub 공급자 설정에 넣음 | P-03 | P-03 전 |
| H-03 | Supabase Auth의 사이트 주소와 이동 허용 주소에 배포 주소와 `<배포 주소>/auth/callback`을 넣음 | P-03, P-10 | 첫 배포 직후 |
| H-04 | Vercel 프로젝트를 저장소에 연결하고 환경 변수를 넣음: Supabase URL과 공개 키(`NEXT_PUBLIC_` 허용), OpenRouter 키(서버 전용) | P-01, P-09 | P-01 전 |
| H-05 | 로컬 `.env.local`에 Supabase secret 키를 넣고 계정 스크립트를 1회 실행함. 키는 클로드에게 보이지 않게 함 | P-04 | 첫 배포 전 |
| H-06 | 첫 배포 화면을 열어 강조색(안 A, 남색 `#1E3A5F`)을 판정함 | P-15 | 첫 배포 직후 |

## 6. 이 단계에서 정한 것

- 결론: 설계가 정하지 않은 구현의 세부 3개를 이 계획에서 정했고, 설계와 다른 결정은 없음
- 마이그레이션 SQL은 `db/migrations/`에 번호를 붙인 파일로 두고, 마감 판의 정의는 그것을 내보낸 `db/schema.sql`로 둠(공고 2.7.2항)
- DB 함수에는 처음부터 설계 4.4절의 검사를 모두 넣음(4.1절 결론)
- Next.js의 판, Cache Components 사용 여부, `getClaims()`의 사용법, OpenRouter 모델은 P-01과 P-09에서 context7 문서로 확인하고, 설계와 다르면 `/doc-change`로 설계를 먼저 고침(설계 6.1절, 6.3절)

## 7. 변경 기록

| 날짜 | 발견한 단계 | 고친 곳 | 이유 | 영향받는 산출물 | 커밋 |
|---|---|---|---|---|---|
| 2026-11-29 | 4단계 | 처음 만듦 | 4단계 구현 계획 | 없음 | 이 커밋(다음 커밋에서 채움) |
