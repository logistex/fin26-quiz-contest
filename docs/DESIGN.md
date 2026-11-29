<!-- 2026-11-29 12:24 KST -->

# 설계: 공정한 온라인 퀴즈 대회 웹 앱

## 1. 개요

- 이 문서는 `docs/PRD.md`(요구사항 78개, 이하 「PRD」)를 무엇으로 지킬지 정함. 구현 계획(`docs/PLAN.md`)과 시험 계획(`docs/TEST-PLAN.md`)은 이 문서만으로 쓸 수 있어야 함
- 결론: 브라우저는 로그인만 Supabase에 직접 하고, 쓰기와 정답이 얽힌 읽기는 Next.js 서버가 사용자의 로그인 정보로 `qz_` DB 함수를 불러 처리함. DB 함수가 규칙을 검사하고, `qz_` 테이블은 모두 RLS를 켬
- 규칙의 원문은 공고(`docs/기말 과제 공고 261126.md`)이며, 이 문서와 공고가 다르면 공고를 따름
- 설계 질문의 답은 `docs/review/검토_261129_07.md`(이하 「설계 답」)에서, 접근 제한 방식의 판정은 `docs/review/검토_261129_03.md`에서, 화면의 품질 요구는 `docs/review/검토_261129_05.md`에서 가져옴
- SQL은 모두 초안이며 이 단계에서 적용하지 않음. 구현(5단계)에서 Supabase MCP로 적용하고 `db/schema.sql`로 내보냄
- 라이브러리의 사용법(`@supabase/ssr`, Next.js App Router)은 구현 전에 Context7로 지금 판의 문서를 확인함. 이 문서는 라이브러리의 세부 API에 기대지 않음

## 2. 목표와 제약

- 결론: 규칙을 어기는 요청이 화면을 거치든 거치지 않든 같은 곳(DB 함수)에서 거절되게 하는 것이 설계의 목표임
- 목표 1: 기본 기능 8개(PRD 5장)가 배포 앱에서 동작함
- 목표 2: 공고 2장의 규칙을 어기는 직접 요청(콘솔, curl)을 DB 함수나 RLS가 거절함(PRD R-38)
- 목표 3: 채점 프로그램이 공고 2.6절의 표지만 눌러 흐름을 끝까지 따라갈 수 있음(PRD R-75)
- 목표 4: 화면이 단순하고, 고급스러운 분위기가 있으며, 쓰기 편함(PRD R-76~R-78, 8장)
- 하지 않을 것: 다국어, 승인 취소, 모바일 전용 화면(PRD 11.1절). 화면을 다듬는 일로 첫 배포를 늦추지 않음
- 실패로 볼 것: 화면에서는 막히지만 직접 요청으로 뚫리는 규칙이 1개라도 남음. 표지 철자가 공고와 다름
- 제약: Supabase 프로젝트 `recipe4fridge`를 다른 앱과 함께 씀. 테이블, 함수, 정책, 트리거의 이름은 모두 `qz_`로 시작하고 다른 앱의 객체는 건드리지 않음(설계 답 2장 조건 4)

## 3. 접근 제한 구조(Q-01)

### 3.1 고른 안: A

- 결론: 강의 7장 방식(서버 코드가 로그인한 사용자의 데이터만 골라 보냄)과 강의 8장 방식(Supabase 로그인과 RLS)을 아래처럼 함께 씀(신 교수 결정 2026-11-29, PRD D-04)
- 브라우저는 Supabase Auth(이메일 로그인, 깃허브 로그인)만 직접 부름. 화면이 쓰는 데이터는 모두 Next.js 서버(서버 컴포넌트, 서버 액션, 경로 처리기)가 가져옴
- 서버는 공개 키(publishable 키)와 사용자의 로그인 정보(쿠키에 든 토큰)로 Supabase에 접속함. 그래서 서버 경로에도 RLS와 DB 함수의 검사가 그대로 적용됨
- 쓰기와 정답이 얽힌 읽기는 모두 `qz_` DB 함수로만 함. 테이블에는 쓰기 정책과 쓰기 권한을 두지 않음(검토_261129_03.md 의견 1)
- 테이블을 직접 읽을 수 있는 곳은 2개뿐임: 대회 목록과 대회 머리 정보(`qz_contests`, 누구나), 자기 프로필(`qz_profiles`, 본인)
- 서버 코드도 같은 조건을 먼저 검사해 화면에 「막힘」을 보이지만, 규칙을 지키는 최종 판정은 DB 함수가 함. 서버 코드의 조건 1개가 빠져도 DB 함수가 거절함

### 3.2 고르지 않은 대안

| 대안 | 내용 | 고르지 않은 이유 |
|---|---|---|
| B: 7장 방식 중심 | 서버가 비밀 키로 모든 쓰기와 읽기를 하고, RLS는 켜되 정책을 두지 않음 | 비밀 키는 RLS를 거치지 않아(Supabase 문서 api-keys의 `BYPASSRLS`) 서버 경로의 벽이 서버 코드 1개뿐임. 정책이 없어 공고 3.3절 4번의 화면에 보일 것이 적음 |
| B': 7장 방식만(노출하지 않는 스키마) | 테이블을 API에 노출하지 않는 스키마에 두고 서버만 접속함(강의 7장 앱의 `diary` 스키마) | 직접 요청은 막히나 벽이 서버 코드 1개뿐임. 공고 2.7.3항의 테이블 이름과 공고 3.3절 4번의 RLS 화면에 맞추기 어려움 |
| C: 8장 방식 중심 | 읽기는 브라우저가 RLS 정책으로 직접 하고, 쓰기만 서버가 함 | 정답 열(`correct_choice`)은 행 단위 RLS로 숨길 수 없어 열 권한이나 뷰를 더해야 함. 열어 둔 읽기 정책마다 직접 요청의 경로가 늘어남 |

### 3.3 A에 붙인 조건

- 결론: DB 함수가 규칙을 지키는 구조에서는 함수의 권한 설정이 틀리면 그 함수가 곧 허점이 되므로 4개 조건을 지킴(설계 답 2장)
- 조건 1: `security definer` 함수에는 `set search_path = ''`를 두고, 함수 안의 이름에 스키마(`public.`, `auth.`)를 붙임
- 조건 2: 함수마다 실행 권한을 `public`과 `anon`과 `authenticated`에서 회수한 뒤, 4.4절 표의 「부를 수 있는 역할」에만 줌
- 조건 3: 함수는 인자로 받은 사용자 번호를 믿지 않고 `auth.uid()`로 부른 사람을 정함. 남의 행을 다루는지는 함수 안에서 검사함
- 조건 4: 함수, 정책, 트리거의 이름도 `qz_`로 시작함. 다른 앱의 함수 `public.rls_auto_enable()`은 건드리지 않음

### 3.4 접속 주체별 경로 목록

- 결론: 실행 중인 앱에는 비밀 키로 접속하는 경로가 없음. 비밀 키는 채점용 계정을 만드는 일회성 스크립트 1개에서만 씀(검토_261129_03.md 의견 2)

| 경로 | 접속 주체 | 하는 일 |
|---|---|---|
| 브라우저 → Supabase Auth | 공개 키 | 이메일 로그인, 깃허브 로그인 시작, 로그아웃 |
| `/auth/callback`(경로 처리기) | 공개 키와 인가 코드 | 깃허브 인증 뒤 로그인 정보를 쿠키에 저장함 |
| 서버 컴포넌트와 서버 액션 전부 | 공개 키와 사용자의 로그인 정보 | 4.4절의 DB 함수 호출, `qz_contests`와 `qz_profiles` 읽기 |
| `/api/attempts/[id]/leave`(경로 처리기) | 공개 키와 사용자의 로그인 정보 | `qz_record_leave` 호출 |
| `/api/contests/[id]/ai-draft`(경로 처리기) | 공개 키와 사용자의 로그인 정보, 그리고 OpenRouter 키(서버 환경 변수) | OpenRouter 호출 뒤 `qz_save_question` 호출 |
| `scripts/seed-grading-accounts`(로컬에서 1회 실행) | 비밀 키(로컬 `.env.local`) | 채점용 계정 5개와 `qz_profiles` 행 생성(PRD R-73). 배포 앱에 들어가지 않음 |

## 4. DB 설계

### 4.1 ER 다이어그램

- 결론: 공고 2.7.3항의 5개 테이블에 `qz_sources` 1개를 더하고, `qz_questions`와 `qz_attempts`에 열을 더함(Q-02)

```mermaid
erDiagram
  auth_users ||--o| qz_profiles : "user_id"
  qz_profiles ||--o{ qz_contests : "setter_id"
  qz_contests ||--o| qz_sources : "contest_id"
  qz_contests ||--o{ qz_questions : "contest_id"
  qz_contests ||--o{ qz_attempts : "contest_id"
  qz_profiles ||--o{ qz_attempts : "player_id"
  qz_attempts ||--o{ qz_responses : "attempt_id"
  qz_questions ||--o{ qz_responses : "question_id"

  qz_profiles {
    uuid user_id PK
    text display_name
    text role "setter | player"
    timestamptz created_at
  }
  qz_contests {
    uuid id PK
    uuid setter_id FK
    text title
    timestamptz starts_at
    timestamptz ends_at
    timestamptz created_at
  }
  qz_sources {
    uuid contest_id PK
    text body
    timestamptz updated_at
  }
  qz_questions {
    uuid id PK
    uuid contest_id FK
    text body
    text_array choices "4개"
    smallint correct_choice "1~4"
    boolean approved
    text criterion
    text evidence
    text evidence_source
    text origin "manual | ai"
    timestamptz created_at
  }
  qz_attempts {
    uuid id PK
    uuid contest_id FK
    uuid player_id FK
    timestamptz started_at
    timestamptz submitted_at
    integer score
    boolean is_late
    jsonb question_order
    integer leave_count
    timestamptz last_leave_at
  }
  qz_responses {
    uuid attempt_id PK
    uuid question_id PK
    smallint choice "1~4"
    timestamptz saved_at
  }
```

### 4.2 테이블과 제약

- 결론: 공고 2.7.3항의 테이블과 열 이름은 그대로 두고, 더한 테이블과 열은 `README.md` 3장에 적음(PRD R-67, 공고 2.7.2항)

| 테이블 | 공고에 있는 열 | 더한 열 | 제약 |
|---|---|---|---|
| `qz_profiles` | `user_id`, `display_name`, `role` | `created_at` | `user_id` PK, `auth.users(id)` 참조. `display_name`은 1~30자. `role in ('setter','player')` |
| `qz_contests` | `id`, `setter_id`, `title`, `starts_at`, `ends_at` | `created_at` | `setter_id`는 `qz_profiles(user_id)` 참조. `title`은 1~100자. `ends_at - starts_at between interval '6 minutes' and interval '24 hours'` |
| `qz_sources`(더한 테이블) | 없음 | `contest_id`, `body`, `updated_at` | `contest_id` PK, `qz_contests(id)` 참조. `body`는 1~20,000자 |
| `qz_questions` | `id`, `contest_id`, `body`, `choices`, `correct_choice`, `approved` | `criterion`, `evidence`, `evidence_source`, `origin`, `created_at` | `choices`는 `text[]`이고 `array_length(choices,1) = 4`. `correct_choice between 1 and 4`. `approved` 기본값 `false`. `origin in ('manual','ai')` |
| `qz_attempts` | `id`, `contest_id`, `player_id`, `started_at`, `submitted_at`, `score` | `is_late`, `question_order`, `leave_count`, `last_leave_at` | `unique (contest_id, player_id)`(1회 응시, PRD R-16). `leave_count >= 0` 기본값 0 |
| `qz_responses` | `attempt_id`, `question_id`, `choice` | `saved_at` | PK `(attempt_id, question_id)`. `choice between 1 and 4` |

- 「시작 시각은 지금 이후」(PRD R-11)는 `now()`를 쓰므로 CHECK 제약에 넣지 않고 `qz_create_contest`가 검사함
- `question_order`는 `[{"question_id": "...", "choice_order": [3,1,4,2]}, …]` 꼴의 배열임. `choice_order`의 값은 섞기 전 번호이고, 배열의 순서가 화면에 보이는 순서임(Q-05)
- 문제 풀이에 걸린 시간은 열로 두지 않고 `floor(extract(epoch from submitted_at - started_at))`로 계산함(PRD R-23)

### 4.3 RLS 정책과 테이블 권한

- 결론: 6개 테이블 모두 RLS를 켜고, 읽기 정책 2개만 둠. 쓰기 정책은 없음

| 테이블 | RLS | 정책 | `anon` 권한 | `authenticated` 권한 |
|---|---|---|---|---|
| `qz_profiles` | 켬 | `qz_profiles_select_own`: `for select to authenticated using (user_id = (select auth.uid()))` | 없음 | `select` |
| `qz_contests` | 켬 | `qz_contests_select_all`: `for select to anon, authenticated using (true)` | `select` | `select` |
| `qz_sources` | 켬 | 없음 | 없음 | 없음 |
| `qz_questions` | 켬 | 없음(정답 열을 숨기기 위함, Q-08) | 없음 | 없음 |
| `qz_attempts` | 켬 | 없음 | 없음 | 없음 |
| `qz_responses` | 켬 | 없음 | 없음 | 없음 |

- 권한은 `revoke all on table public.qz_… from anon, authenticated`로 모두 회수한 뒤 위 표의 것만 줌. 정책이 허용해도 권한이 없으면 거절되고, 권한이 있어도 정책이 없으면 행이 보이지 않음(강의 노트 8.4.3.1목 b.1)의 권한과 정책의 구분)
- `qz_contests`의 `setter_id`는 누구나 읽을 수 있으나, 사용자 번호(uuid)일 뿐 이메일이나 이름이 아님
- 트리거 `qz_profiles_lock_role`: `qz_profiles`의 `role`과 `user_id`가 바뀌는 `update`를 거절함. 권한 회수에 더한 두 번째 벽이며, 관리자 화면이나 MCP의 실수도 막음(PRD R-05, R-36)
- 트리거 `qz_attempts_lock_result`: `submitted_at`이 이미 있는 행의 `submitted_at`, `score`, `is_late` 변경을 거절함(PRD R-17, R-36)

### 4.4 DB 함수 목록

- 결론: 규칙은 아래 14개 함수가 검사함. 모두 `security definer`, `set search_path = ''`이며, 실패하면 `막힘: <이유>` 꼴의 메시지로 예외를 냄. 서버는 이 메시지를 `result`에 그대로 보임

| 함수 | 부를 수 있는 역할 | 검사하는 것(PRD 번호) | 돌려주는 값 |
|---|---|---|---|
| `qz_choose_role(p_role, p_display_name)` | authenticated | 프로필 행이 없을 때만 1회 넣음, 역할 값, 표시 이름 길이(R-03, R-04, R-05) | 없음 |
| `qz_create_contest(p_title, p_starts_at, p_ends_at, p_source)` | authenticated | 부른 사람이 `setter`, 시작 시각 > `now()`, 길이 6분~24시간(R-07, R-11, R-12, R-59) | 대회 `id` |
| `qz_save_source(p_contest_id, p_body)` | authenticated | 자기 대회, 시작 전(R-15, R-46) | 없음 |
| `qz_save_question(p_contest_id, p_question_id, p_body, p_choices, p_correct, p_criterion, p_evidence, p_evidence_source, p_origin)` | authenticated | 자기 대회, 시작 전, 고칠 때는 초안만(R-08, R-09, R-10, R-15, R-40, R-60) | 문항 `id` |
| `qz_delete_question(p_question_id)` | authenticated | 자기 대회, 시작 전(R-09, R-15) | 없음 |
| `qz_approve_question(p_question_id)` | authenticated | 자기 대회, 시작 전, 초안, 승인 조건 4개(R-15, R-42~R-45, R-47, R-54) | 없음 |
| `qz_setter_view(p_contest_id)` | authenticated | 자기 대회(R-26, R-28, R-51) | 자료, 모든 문항(정답 포함), 응시 목록(표시 이름, 시작과 제출 시각, 점수, 지각 여부, `leave_count`) |
| `qz_start_attempt(p_contest_id)` | authenticated | 프로필이 있음, 자기 대회가 아님, 시작~종료 사이, 승인 문항 5~20개, 응시 기록 없음(R-06, R-13, R-14, R-16, R-24) | 응시 `id` |
| `qz_get_attempt(p_contest_id)` | authenticated | 자기 응시(R-18, R-24, R-27, R-28) | 저장한 순서의 문항과 선택지(섞기 전 번호와 글), 고른 답, `leave_count`, 남은 초, 제출 여부. `correct_choice`는 돌려주지 않음 |
| `qz_save_response(p_attempt_id, p_question_id, p_choice)` | authenticated | 자기 응시, 제출 전, 그 응시의 문항(R-17, R-18) | 없음 |
| `qz_record_leave(p_attempt_id)` | authenticated | 자기 응시, 제출 전, 마지막 기록에서 1초 넘게 지남(R-25) | 지금 `leave_count` |
| `qz_submit_attempt(p_attempt_id)` | authenticated | 자기 응시, 제출 전. 제출 시각은 `now()`, 지각은 `now() > started_at + interval '5 minutes'`, 점수는 지각이면 0 아니면 맞힌 수(R-17, R-19~R-22, R-36, R-56) | `제출` 또는 `지각`, 점수 |
| `qz_my_answers(p_contest_id)` | authenticated | 자기 응시이고 제출함. 정답은 `now() >= ends_at + interval '5 minutes'`일 때만(R-28~R-31) | 점수, 지각 여부, 문항별 고른 답, 공개 뒤에만 정답 |
| `qz_leaderboard(p_contest_id)` | anon, authenticated | 제출했고 지각이 아닌 응시만(R-23, R-32~R-35) | 순위, `display_name`, 점수, 걸린 초. 이메일과 사용자 번호는 돌려주지 않음 |

- 순위는 `rank() over (order by score desc, elapsed asc)`로 계산해 1, 1, 3이 됨(Q-09, PRD R-34)
- 시각은 모두 DB의 `now()`로 판단함. Vercel 서버의 시계를 쓰지 않음(설계 답 3장)
- 승인한 문항의 수정은 허용하지 않음. 승인 취소가 없으므로, 수정을 허용하면 승인 조건을 다시 검사하는 경로가 늘어나기 때문임(Q-10)

## 5. 열린 질문의 결정(Q-01~Q-10)

| 번호 | 고른 안 | 고르지 않은 대안 | 이유 |
|---|---|---|---|
| Q-01 | A(3장) | B, B', C(3.2절) | 서버 경로와 직접 요청에 같은 DB 함수의 검사가 걸림 |
| Q-02 | `qz_sources` 테이블과 열 9개를 더함(4.2절) | 자료와 근거를 `qz_contests`나 별도 JSON 열에 넣음 | 대회마다 자료 1개(탐색 답 8번)를 PK로 강제할 수 있음 |
| Q-03 | 값에 오프셋(`+09:00`, `Z`)이 있으면 그대로, 없으면 `+09:00`을 붙여 `timestamptz`로 바꿈(6.2절) | 서버의 시간대 설정에 맡김, 브라우저가 UTC로 바꿔 보냄 | 공고 2.6.10항이 두 형식을 모두 예로 듦. Vercel 서버는 UTC로 동작함(설계 답 3장) |
| Q-04 | `qz_choose_role`이 행이 없을 때만 넣고, 수정 권한과 정책이 없으며, 트리거가 역할 변경을 거절함 | 가입 화면에서 선택, 서버 코드만 검사 | 강의 노트 8.5.4항의 「역할은 DB 함수만 정하게 함」 |
| Q-05 | `qz_start_attempt`가 순서를 만들어 `question_order`에 저장함 | 화면을 열 때마다 응시 번호를 씨앗으로 섞음 | 이어 풀 때 순서가 같아야 함(PRD R-18). 저장하면 검증할 수 있음 |
| Q-06 | `visibilitychange`(hidden)와 창의 `blur`를 함께 받되, 화면이 돌아오기 전의 두 번째 이벤트는 버림. 서버도 1초 안의 기록을 버림(6.4절) | `visibilitychange`만 셈 | 창을 옮기면 탭이 가려지지 않을 수 있음(설계 답 3장) |
| Q-07 | 최상급 표현을 본문과 선택지 4개에서 찾음. 근거 문장은 공백과 줄바꿈을 정규화한 부분 문자열로 대조함 | 본문에서만 찾음 | 공고 2.5절 3번은 「문항」이라고만 함. 넓게 잡으면 규칙 위반의 승인을 놓치지 않음 |
| Q-08 | `qz_questions`에 직접 읽기를 열지 않고 함수로만 읽음 | 열 권한, 뷰 | 열린 경로가 없으면 숨김을 시험할 경로도 적음 |
| Q-09 | `rank()`(4.4절) | `dense_rank()`, 앱 코드에서 계산 | `rank()`가 공고의 1, 1, 3과 같음 |
| Q-10 | 승인한 문항은 수정 불가, 시작 전 삭제만 가능 | 수정 뒤 다시 검사 | 승인 취소가 없어 다시 검사할 경로가 늘어남 |

- 제한 시간의 여유는 두지 않음. DB가 제출 요청을 받은 `now()`가 시작 뒤 5분을 넘으면 지각임(공고 2.2절 5번)

## 6. 서버와 흐름

### 6.1 주소와 화면

- 결론: 화면은 7개 주소로 나뉘고, 대회 화면 1개가 역할에 따라 다른 요소를 보임(PRD D-06)

| 주소 | 화면 | 보이는 사람 |
|---|---|---|
| `/` | 첫 화면(대회 목록, 로그인) | 모든 사람 |
| `/role` | 역할 선택 | 프로필이 없는 로그인 사용자 |
| `/contests/new` | 대회 개최 | 출제자 |
| `/contests/[id]` | 대회 화면 | 모든 사람(역할에 따라 요소가 다름) |
| `/contests/[id]/attempt` | 응시 화면 | 그 응시의 주인 |
| `/contests/[id]/my` | 내 답안 | 제출한 응시의 주인 |
| `/contests/[id]/leaderboard` | 순위표 | 모든 사람 |

- `/login`은 두지 않음. 로그인 칸은 첫 화면에 둠(공고 2.6.1항)
- 로그인했으나 프로필이 없으면 `/role` 밖의 로그인 화면에서 `/role`로 보냄. 채점용 계정은 프로필을 미리 넣으므로 `/role`을 거치지 않음(PRD R-73)

### 6.2 한국 시각 입력

- 시각 칸은 `datetime-local`(`contest-starts`, `contest-ends`)로 둠
- 서버 함수 `toTimestamptz(value)`가 값을 바꿈: `Z`나 `±hh:mm`이 끝에 있으면 그대로 쓰고, `YYYY-MM-DDTHH:mm` 또는 `YYYY-MM-DDTHH:mm:ss`이면 초를 채워 `+09:00`을 붙임. 그 밖의 꼴은 「막힘: 시각 형식」으로 거절함
- 화면에 보이는 시각은 `Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul' })`로 바꿔 보임
- 시험: `2026-12-15T09:00`과 `2026-12-15T09:00:00+09:00`이 같은 `starts_at`(`2026-12-15 00:00:00+00`)으로 저장되는지 확인함(PRD R-59)

### 6.3 AI 초안

- `ai-draft`를 누르면 서버 경로 처리기가 `source-text`의 자료로 OpenRouter 무료 모델을 부르고, 받은 초안을 `qz_save_question(origin='ai')`로 저장함(PRD R-39)
- 실패(시간 초과, 429, 형식이 틀린 응답)하면 `result`에 「실패: <이유>. 아래 칸에 손으로 문항을 넣을 수 있습니다」를 보이고 문항 넣기 칸으로 초점을 옮김(PRD R-41)
- 모델과 대체 순서는 운영에서 정함(착수 계획 5.2절 C층). 경로 처리기에는 `export const maxDuration = 60`을 둠
- AI 초안도 승인 조건을 똑같이 거침(PRD R-47). 근거의 출처 칸이 비어 나오면 출제자가 초안을 고친 뒤 승인함(탐색 답 7번)

### 6.4 이탈 횟수 기록

- 응시 화면은 `document`의 `visibilitychange`(상태가 hidden이 됨)와 `window`의 `blur`를 받음(MDN visibilitychange_event, blur_event, 2026-11-29 읽음)
- 한 번 「벗어남」으로 센 뒤에는 화면이 다시 보이거나 초점을 되찾기 전까지 오는 이벤트를 버림. 탭을 바꿀 때 두 이벤트가 함께 와도 1번만 셈
- 기록은 `navigator.sendBeacon`으로 `/api/attempts/[id]/leave`에 POST로 보냄. 페이지가 가려지는 때에도 보낼 수 있는 방법으로 MDN이 소개함. 크기 한도는 64 KiB이며 이 요청의 본문은 비어 있음
- 서버는 `qz_record_leave`를 부르고, 이 함수가 1초 안의 중복을 한 번 더 버림
- 화면에는 「응시 화면을 n번 벗어났습니다. 이 횟수는 출제자에게 보입니다.」를 보임(PRD R-27)
- 한계: 이 횟수는 브라우저가 알려 주는 값이라, 응시자가 요청을 막거나 스크립트를 끄면 세어지지 않음. 탭을 그대로 둔 채 다른 앱으로 옮긴 경우와 두 이벤트의 순서는 MDN에 적혀 있지 않음. 막을 수 없는 것으로 기록함(설계 답 3장, 보고서 10장)

### 6.5 화면 사이의 이동과 표지(R-75)

- 결론: 채점 프로그램이 누르는 표지만으로 대회 개최부터 순위표까지 이어지며, 중간에 표지 없는 단추나 확인 창을 두지 않음

| 흐름 | 누르는 표지 | 다음에 보이는 것 |
|---|---|---|
| 로그인 | `login-email`, `login-password`, `login-submit` | 첫 화면(로그인 상태, `logout`, 출제자면 `contest-new`) |
| 깃허브 로그인 | `login-github` | 깃허브 인증 화면 → `/auth/callback` → 첫 화면 또는 `/role` |
| 대회 개최 | `contest-new` → `contest-title`, `contest-starts`, `contest-ends`, `source-text` → `contest-save` | 대회 화면(출제자) |
| 문항 넣기와 승인 | `question-body`, `question-choice-1`~`4`, `question-correct`, `question-criterion`, `question-evidence`, `question-evidence-source` → `question-save` → 초안의 `question-approve` | 같은 대회 화면, 승인한 문항 목록에 옮겨짐 |
| AI 초안 | `source-text` → `ai-draft` | 초안 목록에 초안이 생기거나 `result`에 「실패」 |
| 응시 | 첫 화면의 `contest-link` → `start-attempt` | 응시 화면(`attempt-question`, `answer-choice`) |
| 제출 | `answer-choice` → `submit-answers` | 같은 응시 화면의 `result`에 「제출」 또는 「지각」 |
| 내 답안 | 대회 화면의 `my-answers-link` | 내 답안(`my-answers`, `my-score`, `my-answer-row`) |
| 순위표 | 대회 화면의 `leaderboard-link` | 순위표(`leaderboard-row`) |
| 감독 | 대회 화면(출제자) | 같은 화면의 응시 목록과 `leave-count` |

- 제출 전 확인 창을 두지 않음. 대신 `submit-answers` 옆에 「답하지 않은 문항 n개」를 보임(검토_261129_05.md 3장)
- 응시 목록은 출제자의 대회 화면 안에 둠. 그래서 「응시 목록」 링크는 두지 않음(공고 2.6.1항)
- 이어 풀기 단추(「이어 풀기」)에는 `start-attempt`를 붙이지 않음(PRD R-55)

## 7. 요구사항별 지키는 곳

- 결론: PRD 4.2절의 요구사항 78개마다 화면, 서버, DB 가운데 지키는 곳과 수단을 정함. 금지한 요청은 모두 DB(함수, 제약, 트리거, RLS)에서 막음
- 「서버」는 Next.js 서버 코드, 「DB」는 4장의 함수, 제약, 정책, 트리거임. 이름은 4.3절과 4.4절의 이름을 그대로 씀

| 번호 | 화면 | 서버 | DB |
|---|---|---|---|
| R-01 | 역할에 따라 요소를 나눔(6.1절) | 로그인 정보와 프로필로 화면을 고름 | `qz_profiles.role` |
| R-02 | 외부인에게 목록, 대회, 순위표만 보임 | 로그인하지 않으면 다른 주소를 첫 화면으로 보냄 | `anon` 권한은 `qz_contests` 읽기와 `qz_leaderboard`뿐 |
| R-03 | `/role`의 역할 고르기 | `qz_choose_role` 호출 | `qz_choose_role`, `role` CHECK |
| R-04 | 표시 이름 칸과 「실명을 쓰지 않음」 안내 | 같은 호출 | `display_name` 1~30자 |
| R-05 | 역할 바꾸기 화면 없음 | 수정 경로 없음 | 권한 없음, `qz_profiles_lock_role` |
| R-06 | 자기 대회에서는 응시 단추를 숨김 | 같은 조건 검사 | `qz_start_attempt` |
| R-07 | 출제자에게만 `contest-new` | 역할 검사 | `qz_create_contest` |
| R-08 | 자기 대회에서만 문항 넣기 칸 | 소유 검사 | `qz_save_question` |
| R-09 | 시작 전 초안에만 수정·삭제 단추 | 같은 조건 | `qz_save_question`, `qz_delete_question` |
| R-10 | 초안과 승인 문항을 나눠 보임 | 없음 | `approved` 기본값 `false`, 응시는 승인 문항만 씀 |
| R-11 | 대회 화면에 시작과 종료 시각 | `toTimestamptz` | `qz_create_contest`(시작 > `now()`) |
| R-12 | 칸 아래에 6분~24시간 안내 | 없음 | `qz_contests` CHECK |
| R-13 | 시각 밖이면 응시 단추를 숨김 | 없음 | `qz_start_attempt` |
| R-14 | 문항 수가 모자라면 안내 | 없음 | `qz_start_attempt` |
| R-15 | 시작 뒤에는 편집 칸과 단추를 숨김 | 없음 | 편집 함수 5개가 `starts_at > now()` 검사 |
| R-16 | 응시 기록이 있으면 `start-attempt` 대신 이어 풀기 | 없음 | `unique (contest_id, player_id)`, `qz_start_attempt` |
| R-17 | 제출 뒤 선택지와 제출 단추를 누를 수 없게 함 | 없음 | `qz_save_response`, `qz_submit_attempt`, `qz_attempts_lock_result` |
| R-18 | 한 화면에 모든 문항, 고를 때마다 저장 | 서버 액션으로 저장 | `qz_get_attempt`, `qz_save_response` |
| R-19 | 남은 시간 표시(DB가 준 남은 초로 셈) | 없음 | `qz_submit_attempt`(`now()`) |
| R-20 | `result`에 「지각」 | 함수의 결과를 그대로 보임 | `qz_submit_attempt`(`is_late`, 점수 0) |
| R-21 | 종료 뒤에도 응시 화면 유지 | 없음 | `qz_submit_attempt`는 종료 시각을 보지 않음 |
| R-22 | 내 답안에 점수 | 없음 | `qz_submit_attempt` |
| R-23 | 순위표에 걸린 초 | 없음 | `qz_leaderboard`(floor, 정렬) |
| R-24 | 저장한 순서대로 보임 | 없음 | `qz_start_attempt`, `question_order` |
| R-25 | 이벤트 받기와 중복 버림(6.4절) | `/api/attempts/[id]/leave` | `qz_record_leave` |
| R-26 | 출제자 화면의 응시 목록에 `leave-count` | 없음 | `qz_setter_view` |
| R-27 | 응시 화면에 횟수와 안내 | 없음 | `qz_get_attempt` |
| R-28 | 공개 전에는 정답을 그리지 않음 | 없음 | `qz_questions` 직접 읽기 없음, `qz_get_attempt`, `qz_my_answers` |
| R-29 | 제출 직후 점수 | 없음 | `qz_submit_attempt`, `qz_my_answers` |
| R-30 | 공개 전 `my-answer-row`에 정답 낱말 없음 | 없음 | `qz_my_answers` |
| R-31 | 남의 답안 화면 없음 | 없음 | `qz_my_answers`는 `auth.uid()`의 응시만 |
| R-32 | 없음 | 없음 | `qz_leaderboard`(제출, 지각 아님) |
| R-33 | 순위표 열 4개 | 없음 | `qz_leaderboard`가 4개 값만 돌려줌 |
| R-34 | 같은 순위 표시 | 없음 | `rank()` |
| R-35 | 로그인 없이 순위표 | 없음 | `qz_leaderboard`를 `anon`에 줌 |
| R-36 | 수정 화면 없음 | 수정 경로 없음 | 권한 없음, 트리거 2개 |
| R-37 | 금지 동작은 숨기거나 누를 수 없게 하고, 직접 오면 `result`에 「막힘」 | 함수의 「막힘」 메시지를 보임 | 함수가 `막힘: …` 예외 |
| R-38 | 없음 | 없음 | 모든 쓰기를 함수로만, RLS 켬, 권한 회수 |
| R-39 | `ai-draft` | `/api/contests/[id]/ai-draft` | `qz_save_question(origin='ai')` |
| R-40 | 문항 넣기 칸 | 서버 액션 | `qz_save_question` |
| R-41 | `result`에 「실패」와 안내, 초점 이동 | 오류를 잡아 알림 | 없음 |
| R-42~R-45 | 조건을 못 채운 초안의 `question-approve`는 누를 수 없게 하고 이유를 보임 | 같은 검사로 미리 알림 | `qz_approve_question` |
| R-46 | 자료 칸, 근거 칸 | 없음 | `qz_sources`, `qz_questions`의 열 |
| R-47 | 초안 표시에 출처(손, AI)만 표시 | 없음 | `qz_approve_question`은 `origin`을 보지 않음 |
| R-48 | 8.6절과 9장의 표지 | 없음 | 없음 |
| R-49 | 6.1절의 배치 | 없음 | 없음 |
| R-50 | 대회 화면에 `leaderboard-link` | 없음 | `anon` 권한 |
| R-51 | 출제자 화면 안의 응시 목록 | 없음 | `qz_setter_view` |
| R-52 | 첫 화면의 로그인 칸, `logout` | 없음 | Supabase Auth |
| R-53 | `login-github` | `/auth/callback` | Supabase Auth GitHub 공급자 |
| R-54 | 초안에만 `question-approve` | 없음 | `qz_approve_question`(초안만) |
| R-55 | 이어 풀기 단추에 표지 없음 | 없음 | 없음 |
| R-56 | `result`의 첫 낱말 | 함수 결과를 첫 낱말로 씀 | `qz_submit_attempt` |
| R-57 | `rank`, `score`, `elapsed`에 숫자만 | 없음 | 숫자형 값 |
| R-58 | 모든 화면 아래 `build-sha`, `submitter` | `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` 앞 7자리 | 없음 |
| R-59 | `datetime-local` 칸 | `toTimestamptz`(6.2절) | `timestamptz` |
| R-60 | 양식 1개에 6개 칸 | 서버 액션 | `qz_save_question` |
| R-61 | 화면마다 표지 점검 코드 실행 | 없음 | 없음 |
| R-62 | 없음 | Next.js App Router, Vercel | 없음 |
| R-63 | 없음 | 서버가 사용자의 로그인 정보로 함수 호출(3장) | RLS, 함수, 권한(4장) |
| R-64 | 없음 | 키는 서버 환경 변수, `NEXT_PUBLIC_` 금지 | 비밀 키는 실행 중인 앱에서 쓰지 않음 |
| R-65 | 없음 | 없음 | `db/schema.sql` 내보내기 |
| R-66~R-72 | 없음 | 없음 | 4.2절의 테이블과 열 |
| R-73 | 없음 | `scripts/seed-grading-accounts`(비밀 키, 로컬) | `auth.users`, `qz_profiles` |
| R-74 | 없음 | `README.md` | 없음 |
| R-75 | 6.5절의 흐름 | 서버 액션 뒤 다음 화면으로 보냄 | 없음 |
| R-76~R-78 | 8장의 화면 설계 | 없음 | 없음 |

## 8. 화면 설계

### 8.1 디자인 원칙

- 결론: 원칙 5개로 「단순함, 고급스러운 분위기, 쓰기 편함」(PRD 7.4절)을 지킴. 공고의 표지와 부딪히면 공고를 따름

| 원칙 | 지키는 방법 | 출처 |
|---|---|---|
| 1. 한 화면에 주된 동작 1개 | 강조색으로 채운 단추는 화면마다 1개. 나머지는 테두리 단추나 글자 링크 | 닐슨 휴리스틱 8번(미적이고 최소화된 디자인) |
| 2. 회색이 기본, 강조색은 1개 | 글자, 테두리, 구분선은 회색 계열. 강조색은 주된 단추, 링크, 포커스 표시에만 씀. 상태색은 성공과 오류 2개 | Vercel Geist 색 원칙(글자와 테두리는 기본으로 회색) |
| 3. 정한 단계의 값만 씀 | 글자 크기 5단계, 간격 8단계, 모서리 2단계, 그림자 1단계. 다른 값을 쓰지 않음 | GOV.UK 디자인 시스템(정해진 간격과 글자 크기 단계, 줄 간격을 단위에 맞춤), 닐슨 4번(일관성) |
| 4. 상태를 글로 알림 | 빈 상태, 불러오는 중, 오류, 막힘을 화면에 글로 보임. 오류 글은 원인과 할 일을 함께 씀 | 닐슨 1번, 9번, WCAG 2.2 3.3.1, 4.1.3 |
| 5. 지금 위치와 돌아가는 길 | 화면마다 제목과 위쪽의 「대회 목록」, 「대회로 돌아가기」 링크 | 닐슨 3번, 6번, WCAG 2.2 2.4.2 |

### 8.2 참고 사례

- 결론: 공개 디자인 지침 2개에서 원칙만 가져오고, 화면의 모양, 그림, 문구는 옮기지 않음
- Vercel Geist(https://vercel.com/geist/introduction, colors, typography, materials, 2026-11-29 읽음): 고른 이유는 회색 단계를 중심에 두고 색을 아껴 쓰는 단순한 체계이기 때문임. 가져온 원칙: 색은 회색 계열을 기본으로 씀, 단계마다 쓰임(배경, 테두리, 보조 글자, 주 글자)을 정함, 모서리는 작은 요소 6px과 카드 12px의 2단계
- GOV.UK 디자인 시스템(https://design-system.service.gov.uk/styles/spacing/, type-scale/, 2026-11-29 읽음): 고른 이유는 많은 사람이 쓰는 공공 서비스의 쓰기 편함과 접근성을 시험해 정한 체계이기 때문임. 가져온 원칙: 간격과 글자 크기를 정해진 단계로만 씀, 줄 간격을 간격 단위에 맞춰 세로 리듬을 만듦, 상대 단위(rem)로 확대에 대응함
- Apple Human Interface Guidelines도 열었으나 본문이 읽히지 않아 쓰지 않음

### 8.3 색

- 결론: 밝은 화면과 남색 강조(안 A)를 권고함. 신 교수의 마지막 판정은 첫 배포의 화면으로 함
- 대비는 WCAG 2.2의 상대 휘도 공식으로 계산했음(파이썬, 2026-11-29). 글자는 4.5:1 이상, 입력 칸 테두리와 포커스 표시는 3:1 이상(1.4.3, 1.4.11)

| 쓰임 | 값 | 대비(바탕 `#FAFAF9` 기준) |
|---|---|---|
| 바탕 | `#FAFAF9` | 해당 없음 |
| 카드 면 | `#FFFFFF` | 해당 없음 |
| 주 글자 | `#1C1917` | 17 이상(계산 생략, 4.5 이상) |
| 보조 글자 | `#57534E` | 7.3 |
| 입력 칸 테두리 | `#78716C` | 4.59 |
| 장식 구분선(정보 없음) | `#E7E5E4` | 대비 기준 대상 아님 |
| 오류 | `#B91C1C` | 흰 글자와 6.47 |
| 성공 | `#15803D` | 흰 글자와 5.02 |

- `#A8A29E`는 바탕과 2.41이라 입력 칸 테두리로 쓰지 않음(1.4.11 미달)

| 안 | 바탕 | 강조색 | 강조색 위 흰 글자의 대비 | 분위기 |
|---|---|---|---|---|
| A(권고) | 밝은 화면(`#FAFAF9`) | 남색 `#1E3A5F` | 11.5 | 차분하고 단정함. 시험 앱의 신뢰감 |
| B | 밝은 화면(`#FAFAF9`) | 짙은 초록 `#065F46` | 7.68 | 부드럽고 자연스러움 |
| C | 어두운 화면(`#18181B`, 글자 `#E7E5E4` 14.11, 보조 `#A1A1AA` 6.91) | 금색 `#D4A72C`(바탕과 7.9, 단추 글자는 `#18181B`) | 7.9 | 화려하고 무게감 있음. 긴 글을 읽기에는 밝은 화면보다 피로함 |

- A를 권고하는 이유: 양식과 표가 많은 앱이라 밝은 화면이 읽기 편하고, 남색은 채도가 낮아 강조색 1개로 써도 화면이 시끄럽지 않음
- 색은 CSS 변수(`--color-accent` 등)로만 쓰므로, 신 교수가 B나 C를 고르면 변수 값만 바꿈

### 8.4 글꼴, 글자 크기, 간격, 모서리, 그림자

- 글꼴: Pretendard 1종(권고, npm 패키지로 자체 호스팅). 대안은 Noto Sans KR(`next/font/google`). 숫자 칸(`rank`, `score`, `elapsed`, 남은 시간)은 같은 글꼴의 고정폭 숫자(`font-variant-numeric: tabular-nums`)로 맞춤
- 글자 크기 5단계(줄 간격): 14px(20px), 16px(25px, 본문), 19px(25px), 24px(30px), 32px(40px). 줄 간격은 5px의 배수(GOV.UK의 원칙)
- 간격 8단계: 4, 8, 12, 16, 24, 32, 48, 64px(4px 단위)
- 모서리 2단계: 6px(단추, 입력 칸), 12px(카드)
- 그림자 1단계: 카드에만 `0 1px 2px rgb(0 0 0 / 0.06)`. 나머지는 1px 테두리로 구분함
- 움직임: 색과 테두리의 바뀜만 150ms로 둠. `prefers-reduced-motion`이면 없앰. 등장 효과는 두지 않음
- 최대 폭: 본문 720px, 순위표와 출제자 화면 960px. 폭 320px에서 가로 스크롤 없음(WCAG 1.4.10)

### 8.5 공통 요소

| 요소 | 모양 | 지킬 것 |
|---|---|---|
| 주된 단추 | 강조색으로 채움, 흰 글자 16px, 높이 44px, 모서리 6px | 화면마다 1개. 누르는 곳 24px 이상(WCAG 2.5.8) |
| 보조 단추 | 흰 면, 1px 테두리 `#78716C`, 주 글자색 | 금지된 동작이면 `disabled`와 이유 글 |
| 입력 칸 | 흰 면, 1px 테두리 `#78716C`, 높이 44px, 위에 보이는 이름표 | 자리 표시 글로 이름표를 대신하지 않음(WCAG 3.3.2) |
| 카드 | 흰 면, 모서리 12px, 그림자 1단계, 안쪽 여백 24px | 화면의 덩어리마다 1개 |
| 표 | 머리 행은 보조 글자 14px, 행 구분은 장식 구분선, 숫자 열은 오른쪽 맞춤 | 기본 표 모양을 남기지 않음 |
| 결과 안내(`result`) | 카드 안 위쪽, 첫 낱말을 굵게, 오류와 막힘은 오류색 왼쪽 띠 | `role="status"`로 화면을 바꾸지 않고 읽히게 함(WCAG 4.1.3). 첫 낱말은 공고 그대로 |
| 포커스 표시 | 강조색 2px 외곽선, 2px 띄움 | 지우지 않음(WCAG 2.4.7). 고정 머리글에 가리지 않음(2.4.11) |
| 화면 아래 | 보조 글자 14px, `build-sha`와 `submitter`를 한 줄에 | 모든 화면, 로그인하지 않은 첫 화면 포함 |

### 8.6 화면마다의 배치와 주된 동작

| 화면 | 배치(위에서 아래로) | 주된 동작 1개 | 표지 |
|---|---|---|---|
| 첫 화면(로그인 전) | 앱 이름과 한 줄 설명 → 로그인 카드(이메일, 비밀번호, 깃허브) → 대회 목록 카드 | `login-submit` | `login-email`, `login-password`, `login-submit`, `login-github`, `contest-link`, `build-sha`, `submitter` |
| 첫 화면(로그인 뒤) | 머리글(표시 이름, `logout`) → 대회 목록 카드(진행 중, 예정, 끝남으로 나눔) | 출제자: `contest-new`. 응시자: 없음(목록의 링크) | `logout`, `contest-new`, `contest-link` |
| 역할 선택 | 안내(1번만 고를 수 있음) → 역할 2개 카드 → 표시 이름 칸과 「실명을 쓰지 않음」 | 「정하기」 | 없음 |
| 대회 개최 | 「대회 목록」 링크 → 이름, 시작, 종료(6분~24시간 안내), 자료 칸 | `contest-save` | `contest-title`, `contest-starts`, `contest-ends`, `source-text`, `contest-save` |
| 대회 화면(출제자) | 머리 정보 → `result` → 자료 카드 → 문항 넣기 카드 → 초안 목록 → 승인한 문항 → 응시 목록 | `question-save` | `source-text`, `source-save`, `ai-draft`, `question-body`, `question-choice-1`, `question-choice-2`, `question-choice-3`, `question-choice-4`, `question-correct`, `question-criterion`, `question-evidence`, `question-evidence-source`, `question-save`, `question-approve`, `leave-count`, `result`, `leaderboard-link` |
| 대회 화면(응시자) | 머리 정보와 남은 시작 시각 → `result` → 응시 안내(5분, 1번) | `start-attempt` 또는 이어 풀기 | `start-attempt`, `my-answers-link`, `leaderboard-link`, `result` |
| 대회 화면(외부인) | 머리 정보 → 순위표 링크 | `leaderboard-link` | `leaderboard-link` |
| 응시 화면 | 고정 머리글(남은 시간, 벗어난 횟수) → 문항 카드들 → 답하지 않은 문항 수와 제출 | `submit-answers` | `attempt-question`, `answer-choice`, `submit-answers`, `result` |
| 내 답안 | 「대회로 돌아가기」 → 점수 카드 → 문항별 행 | 없음(읽는 화면) | `my-answers`, `my-score`, `my-answer-row`, `my-choice`, `correct-choice` |
| 순위표 | 「대회로 돌아가기」 → 표(순위, 이름, 점수, 걸린 초) | 없음(읽는 화면) | `leaderboard-row`, `rank`, `name`, `score`, `elapsed` |

- 응시 화면의 고정 머리글은 높이 56px 안팎이며, 포커스가 머리글 뒤에 가리지 않게 `scroll-padding-top`을 머리글 높이만큼 둠(WCAG 2.4.11)
- 대회 화면(출제자)의 주된 단추는 `question-save` 1개이고, `source-save`, `ai-draft`, `question-approve`는 보조 단추임

### 8.7 판정 기준

- 결론: 검토_261129_05.md 3장의 기준 9개로 판정하며, 판정은 만든 쪽이 아닌 검토·총괄 세션이 첫 배포 직후에 하고, 마지막 판정은 신 교수가 함
- 기준 9개와 출처(WCAG 2.2, 닐슨 휴리스틱 10개)는 그 문서의 표를 따름. 이 문서는 그 기준을 지키는 값(8.3절~8.6절)을 정함

### 8.8 쓴 스킬과 받아들인 제안

- 결론: `ui-ux-pro-max` 스킬로 디자인 시스템 안을 받았고, 원칙에 맞는 제안만 받아들임. frontend-developer 에이전트는 구현(5단계)에서 이 장을 입력으로 씀
- 맡긴 일: 「education quiz competition tool minimal premium clean」(변화 2, 움직임 2, 밀도 4)으로 디자인 시스템 안, 「korean sans serif readable」로 한글 글꼴 안(2026-11-29)

| 제안 | 받아들임 | 이유 |
|---|---|---|
| 한 단 배치와 넓은 여백 | 받아들임 | 원칙 1, 3 |
| 글자 대비 4.5:1, 포커스 표시, 이모지 대신 SVG 아이콘 | 받아들임 | WCAG 2.2, 원칙 2 |
| 전환 150~300ms, `prefers-reduced-motion` | 받아들임(150ms만 씀) | 원칙 3 |
| 폭 375, 768, 1024, 1440px 점검 | 받아들임(320px 더함) | WCAG 1.4.10 |
| 강조색 3개(파랑 `#2563EB`, 보라 `#7C3AED`, 금색 `#F59E0B`) | 받아들이지 않음 | 원칙 2(강조색 1개) |
| 글꼴 Satoshi, General Sans, DM Sans | 받아들이지 않음 | 한글 글자가 없음 |
| 아주 큰 글자(최대 12rem, 굵기 900) | 받아들이지 않음 | 양식과 표가 중심인 앱에 맞지 않음 |
| 스크롤에 따른 등장 효과(GSAP) | 받아들이지 않음 | 꾸밈일 뿐 정보를 주지 않음(원칙 1) |
| 한글 글꼴 Sunflower, Stylish, Nanum Gothic | 받아들이지 않음 | Pretendard가 화면용 본문 글꼴로 더 맞다고 판단함(확인하지 않았음: 글꼴을 나란히 띄워 비교하지 않았음) |

## 9. 채점용 표지의 배치

- 결론: PRD 4.3절의 표지 45개는 8.6절의 화면에 놓이며, 위치가 정해지지 않았던 2개는 아래처럼 정함
- `logout`: 로그인한 사용자가 보는 모든 화면의 머리글
- `result`: 대회 화면과 응시 화면의 위쪽 카드. 막힘, 실패, 제출, 지각을 같은 자리에 보임
- `contest-new`, `my-answers-link`, `leaderboard-link`는 링크로 둠(대회 개최, 내 답안, 순위표를 별도 화면으로 두었기 때문임)
- 「응시 목록」 링크는 두지 않음(응시 목록이 출제자의 대회 화면 안에 있음)

## 10. 막을 수 없는 것

- 응시자가 다른 기기로 하는 검색: 웹 앱이 알 수 없음. 5분 제한과 섞기로 기회를 줄임(공고 1.2절)
- 이탈 횟수의 누락: 브라우저가 알려 주는 값이라 요청을 막으면 세어지지 않음(6.4절)

## 11. 보안 리뷰

- security-reviewer 에이전트의 검토 결과와 지적마다의 수용 여부를 적음(검토 뒤에 채움)

## 12. 변경 기록

- 결론: 이 문서를 처음 커밋한 뒤 고칠 때마다 1개 행을 더하며, 행은 지우거나 고쳐 쓰지 않음(프로젝트 규칙 `CLAUDE.md` 8장)

| 날짜 | 발견한 단계 | 고친 곳 | 이유 | 영향받는 산출물 | 커밋 |
|---|---|---|---|---|---|
