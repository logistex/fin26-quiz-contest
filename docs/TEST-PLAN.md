<!-- 2026-11-29 14:57 KST -->

# 시험 계획: 공정한 온라인 퀴즈 대회 웹 앱

## 1. 개요

### 1.1 결론과 범위

- 결론: PRD 4.2절의 요구사항 R-01~R-78을 시험 130개로 확인함. 수단은 화면(사람이 배포 앱을 읽음), Playwright(표지로 채우고 누름), 직접 요청(curl로 Supabase REST와 앱의 경로 처리기에 보냄), 점검 쿼리(SQL로 DB의 카탈로그와 행을 읽거나 `git grep`으로 저장소를 검색함)의 4가지임
- 규칙마다 화면에서 막히는지와, 화면을 거치지 않은 직접 요청을 DB가 거절하는지를 함께 확인함(공고 2.4절, PRD R-38, 설계 2장 목표 2)
- 모든 시험은 5단계 구현 뒤 Vercel 배포 앱과 Supabase 프로젝트에서 실행함. 배포 앱에서 실행할 수 없는 시험은 「기대 결과」 칸에 「배포 앱에서 확인하지 못함」으로 적음(T-49)
- 이 문서는 계획이며 시험을 실행하지 않았음. 기대 결과는 설계 `docs/DESIGN.md`(커밋 `505eefe`의 판. 4.3절의 트리거 함수 단락을 포함함)에서 가져옴
- 장 구성: 2장 기본 기능, 3장 규칙, 4장 보안 검토 재현, 5장 정답 분리 점검, 6장 사례 재실행, 7장 시각, 8장 표지, 9장 화면 품질, 10장 배포 확인, 11장 요구사항과 시험의 대응

### 1.2 시험 환경

- 결론: 변수와 토큰을 얻는 법은 `docs/DESIGN_보안검토_2689fb7.md` 1장의 「공통 변수」를 따르고, 아래 표에 응시자 R과 새 계정 N1, N2를 더함

| 이름 | 뜻 | 얻는 법 |
|---|---|---|
| `APP` | 배포 앱의 주소 | `README.md`의 앱 주소 |
| `SB` | Supabase URL | 서버 환경 변수 이름에서 셸 변수로 읽음(값을 출력하지 않음) |
| `K` | publishable 키(공개 키) | 위와 같음 |
| `TA`, `TB` | 출제자 A(공고 4.2절 1번 표의 출제자 1), B(출제자 2)의 토큰 | 보안 검토 원문 1장 공통 변수의 토큰 명령 |
| `TP`, `TQ`, `TR` | 응시자 P(응시자 1), Q(응시자 2), R(응시자 3)의 토큰 | 위와 같음 |
| `TN1`, `TN2` | 프로필이 없는 시험용 새 계정 N1, N2의 토큰 | 만드는 방법은 6단계 전에 신 교수와 정함(함께 쓰는 프로젝트의 `auth.users`에 행이 생김) |
| 쿠키 | 앱의 경로 처리기에 보내는 로그인 쿠키 | Playwright로 로그인한 뒤 저장한 `storageState`에서 꺼냄 |

- `RPC 함수 '{인자}' ($토큰)`은 보안 검토 원문 1장의 줄임 꼴이며, 괄호 안이 `Authorization`에 넣는 토큰임. 「토큰 없음」은 `apikey`만 보냄
- 비밀번호는 `docs/기말_교수_쪽지용.csv`에서 셸 변수로 읽고 출력하지 않음. 키와 비밀번호의 값은 이 문서와 출력 파일에 쓰지 않음(`CLAUDE.md` 2장)
- 점검 쿼리는 Supabase SQL 편집기나 Supabase MCP로 `qz_` 객체만 다룸. 쓰기가 든 점검 쿼리는 문장마다 `begin; …; rollback;` 안에서 실행함(`CLAUDE.md` 4장)
- Playwright는 표지를 `getByTestId`로만 찾음(8장의 요소 종류 시험은 예외). 브라우저 컨텍스트의 시간대는 `UTC`로 두어 브라우저 시간대에 기대지 않는지 함께 확인함

### 1.3 시험 데이터

- 자료 X: 사람의 이름이 없는 글을 직접 써서 씀(PRD D-09). 숫자가 든 문장을 넣고 10개 문장 안팎으로 씀
- 바른 문항 입력 Vq: 근거 문장은 자료 X의 한 문장을 그대로 따오고, 출처는 「시험 자료 X」, 최상급 표현이 없고, 선택지 4개가 서로 다르고, 정답은 1~4
- 대회는 아래처럼 직접 요청(`qz_create_contest`, `qz_save_question`, `qz_approve_question`)으로 준비함. 바른 입력이므로 준비가 곧 정상 경로의 확인이며, 시작 시각 전에 초안과 승인을 마침
- 대회 이름은 「시험-」으로 시작함. 시험용 대회는 첫 화면의 대회 목록에 남음(대회를 지우는 함수는 설계에 없음). 남길지는 신 교수의 결정을 기다림(검토 기록부 O-16)

| 대회 | 주인 | 시각 | 문항 |
|---|---|---|---|
| C1 시험-시작전 | A | 시작은 지금+3시간, 길이 1시간 | 승인 1, 초안 2 |
| CB 시험-B대회 | B | 시작은 지금+3시간, 길이 1시간 | 초안 1(이하 QB) |
| C2 시험-진행 | A | 시작은 준비 끝+5분, 길이 2시간 | 승인 5, 초안 1 |
| C3 시험-짧은 | A | 시작은 준비 끝+5분, 길이 6분(공개 시각은 종료+5분) | 승인 5 |
| C4, C5, C6 시험-문항수 | A | 시작은 준비 끝+5분, 길이 2시간 | C4는 승인 4, C5는 21, C6은 20 |
| C7 시험-동점 | B | 시작은 준비 끝+5분, 길이 2시간 | 승인 5 |
| C8 시험-경계 | A | 시작은 준비 끝+10분, 길이 1시간 | 승인 8 |

### 1.4 판정과 기록

- 거절의 판정: 「기대 결과」 칸에 적은 것 가운데 하나가 돌아옴. `막힘:`은 함수가 낸 `막힘:`으로 시작하는 예외, 권한 오류는 권한이 없다는 오류(코드 `42501`), 빈 결과는 `[]`임. 거절 뒤에는 점검 쿼리나 읽기 함수로 데이터가 바뀌지 않았는지 확인함
- 통과의 판정: 기대한 값이 돌아오고, 점검 쿼리에서 행이 기대대로 바뀐 것을 확인함
- 결과는 시험마다 통과, 실패, 건너뜀으로 적고, 실행한 명령과 출력을 출력 파일로 남김(`tee`). 파일 첫머리에 한국 시각, `git log -1 --oneline`, 그때의 `build-sha`를 적고, 출력에서 토큰, 쿠키, 이메일을 지움
- 실패하면 고치기 전에 `/pre-fix-commit`으로 커밋하고 멈춤(`CLAUDE.md` 5장)

### 1.5 실행 순서

- 결론: 시각에 묶인 시험이 있으므로 아래 순서로 실행함
  1. 시각과 관계없는 시험: 5장 점검 1~3, T-56~T-60, 10장, 4장 S-2와 S-17
  2. 준비(1.3절) 뒤 시작 전 시험: C1과 CB를 쓰는 시험, 6장, 7장, T-101, T-103
  3. 시작 뒤 시험: C2, C4~C8을 쓰는 시험
  4. C3: 시작 뒤 P가 제출 → 공개 전(종료~종료+5분)에 T-40(1분 전), T-39, T-82 → 공개 뒤에 T-40(1분 뒤), T-41, T-99
  5. 2장 기본 기능은 Playwright로 새 대회 「시험-기본」을 개최해 끝까지 실행함

## 2. 기본 기능(공고 3.1.1항 ①~⑧)

- 결론: 배포 앱에서 공고 2.6절의 표지만 눌러 대회 개최부터 순위표까지 감(PRD R-75, 설계 6.5절). 흐름과 표지는 설계 6.5절의 표를 따름

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-01 | R-07, R-11, R-12, R-49, R-59, R-75 | Playwright | ① A로 로그인(`login-email`, `login-password`, `login-submit`) → `contest-new` → `contest-title` 「시험-기본」, `contest-starts` 지금+3분(한국 시각), `contest-ends` 지금+63분, `source-text` 자료 X → `contest-save` | 대회 화면(출제자)으로 감. 넣은 한국 시각이 보임. 첫 화면에 그 이름의 `contest-link`가 생김 |
| T-02 | R-08, R-10, R-40, R-54, R-60, R-75 | Playwright | ② 같은 대회 화면에서 Vq로 6개 칸과 `question-correct`를 채움 → `question-save` → 그 본문이 보이는 초안의 `question-approve`. 5번 반복 | 저장하면 초안 목록에 생기고, 승인하면 승인한 문항으로 옮겨지며 그 문항에 `question-approve`가 없음 |
| T-03 | R-13, R-14, R-18, R-56, R-75 | Playwright | ③ 시작 시각 뒤 P로 로그인 → 첫 화면의 `contest-link` → `start-attempt` → 문항마다 `answer-choice` 1개 → `submit-answers` | `start-attempt` 뒤 다른 단추 없이 `attempt-question` 5개가 보이고, 문항마다 `answer-choice` 4개. `result`가 「제출」로 시작함 |
| T-04 | R-22, R-29, R-30 | Playwright | ④ 제출 직후 `my-answers-link` | `my-answers` 안에 `my-score`(맞힌 수), `my-answer-row` 5개, 행마다 `my-choice`. 공개 전이라 `correct-choice` 0개 |
| T-05 | R-23, R-32, R-33, R-57 | Playwright | ⑤ 대회 화면의 `leaderboard-link` | `leaderboard-row` 1개. `name`은 「응시자1」, `rank`, `score`, `elapsed`는 숫자 |
| T-06 | R-02, R-35, R-50 | Playwright | ⑥ 쿠키 없는 새 컨텍스트 → 첫 화면의 `contest-link` → `leaderboard-link` | 로그인 없이 `leaderboard-row`가 보임 |
| T-07 | R-53 | Playwright, 화면 | ⑦ 쿠키 없는 컨텍스트에서 `login-github`. 이어 신 교수가 시험용 깃허브 계정으로 인증함 | 주소가 `https://github.com/`의 인증 화면으로 바뀜. 인증 뒤 주소가 `APP`의 경로(`/` 또는 `/role`) |
| T-08 | R-39, R-41 | 화면, 점검 쿼리 | ⑧ A가 C1에서 `source-text`에 자료 X → `ai-draft` 1회. `git grep -n -i openrouter -- app lib` | 초안이 1개 생기거나(`qz_questions.origin` = `ai`), `result`가 「실패」로 시작하고 손으로 넣는 칸을 안내함. AI 호출 코드가 나옴 |
| T-09 | R-73 | Playwright, 점검 쿼리 | 채점용 계정 5개로 차례로 로그인. `auth.users`와 이어 5개 계정의 `qz_profiles` 행을 읽음(출력에서 이메일을 지움) | 5개 모두 확인 메일 없이 로그인되고 `/role`을 거치지 않음. 출제자 2개는 `setter`, 응시자 3개는 `player`, 표시 이름은 공고 4.2절 1번 표와 같음 |
| T-10 | R-75 | Playwright | T-01~T-06을 스크립트 1개로 실행. 선택자는 `getByTestId`만 씀 | 표지 없는 요소를 누르지 않고 끝까지 통과함 |

## 3. 규칙(공고 2장)

- 결론: 공고 2장의 규칙마다 화면 시험과 직접 요청의 거절 시험을 둠. 트리거(설계 4.3절)는 점검 쿼리로 확인함

### 3.1 역할(공고 2.1절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-11 | R-01, R-02 | 화면 | 외부인, P, A로 각각 `/contests/new`, C2의 대회 화면, `/contests/<C2>/attempt`, `/contests/<C2>/my`를 엶 | 외부인은 대회 화면에서 머리 정보와 `leaderboard-link`만 보고, 나머지 주소는 첫 화면으로 보내짐. P에게 문항 넣기 칸이 없고, A에게 `start-attempt`가 없음 |
| T-12 | R-02, R-38 | 직접 요청 | 토큰 없이 `curl -s "$SB/rest/v1/<표>?select=*" -H "apikey: $K"`를 `qz_profiles`, `qz_sources`, `qz_questions`, `qz_attempts`, `qz_responses`, `qz_ai_calls`에 보냄 | 6개 모두 권한 오류 |
| T-13 | R-03, R-04 | 화면, 점검 쿼리 | T-72 뒤에 N2로 첫 로그인 → 다른 주소를 엶 → `/role`에서 응시자, 표시 이름 「시험응시자」 | 정하기 전에는 `/role`로 보내짐. 표시 이름 칸에 「실명을 쓰지 않음」 안내가 있음. 정한 뒤 `qz_profiles`에 `role` = `player` 행 1개 |
| T-14 | R-05, R-36 | 직접 요청 | `RPC qz_choose_role '{"p_role":"setter","p_display_name":"바꿈"}' ($TP)`. `curl -X PATCH "$SB/rest/v1/qz_profiles?user_id=eq.<P>" -d '{"role":"setter"}' ($TP)` | 함수는 `막힘:`, PATCH는 권한 오류. P의 `role`은 `player` 그대로 |
| T-15 | R-05, R-36 | 점검 쿼리 | `begin; update public.qz_profiles set role='setter' where user_id='<P>'; rollback;` | 트리거 `qz_profiles_lock_role`이 거절함 |
| T-16 | R-06 | 화면, 직접 요청 | A가 C2의 대회 화면을 엶. `RPC qz_start_attempt '{"p_contest_id":"<C2>"}'`를 `$TA`와 `$TB`로 보냄 | A에게 `start-attempt`가 없고, `$TA`는 `막힘:`. `$TB`는 응시 id(남의 대회 응시는 허용함, PRD 10.1절). B의 응시는 제출하지 않고 둠(T-42) |
| T-17 | R-07 | 화면, 직접 요청 | P의 첫 화면을 읽고, P로 `/contests/new`를 엶. `RPC qz_create_contest '{"p_title":"시험-권한","p_starts_at":"<내일 09:00>","p_ends_at":"<내일 09:10>","p_source":"s"}'`를 `$TP`와 `$TA`로 보냄 | P에게 `contest-new`가 없고, 주소를 열면 첫 화면이나 「막힘」. `$TP`는 `막힘:`, `$TA`는 대회 id |

### 3.2 대회와 응시(공고 2.2절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-18 | R-08 | 직접 요청 | `RPC qz_save_question`(C1, 새 문항, Vq)을 `$TP`, `$TB`, `$TA`로 보냄 | `$TP`와 `$TB`는 `막힘:`, `$TA`는 문항 id |
| T-19 | R-09 | 화면, 직접 요청 | A가 C1에서 초안 1개를 고치고 다른 1개를 지움. `RPC qz_save_question`(C1, `p_question_id`는 C1의 승인 문항, 본문을 바꿈) `($TA)` | 초안의 수정과 삭제는 됨. 승인 문항에는 수정 단추와 승인 취소 단추가 없고, 요청은 `막힘:` |
| T-20 | R-10 | 직접 요청 | 시작 뒤 P가 C2에서 응시를 시작하고 `RPC qz_get_attempt '{"p_contest_id":"<C2>"}' ($TP)` | 문항이 5개이고 초안의 본문이 없음 |
| T-21 | R-11 | 화면, 직접 요청 | 대회 개최 화면에서 `contest-starts`에 1시간 전 시각 → `contest-save`. `RPC qz_create_contest`(시작이 1시간 전) `($TA)` | `result`가 「막힘」으로 시작하고, 요청은 `막힘:`. 대회가 생기지 않음 |
| T-22 | R-12 | 화면, 직접 요청 | 길이를 5분, 6분, 24시간, 24시간 1분으로 화면에서 4번 개최. 직접 요청으로 5분 59초, 24시간 1초 | 6분과 24시간은 대회가 생기고, 나머지는 「막힘」과 `막힘:` |
| T-23 | R-13 | 화면, 직접 요청 | P가 C1(시작 전)의 대회 화면, R이 종료 뒤 C3의 대회 화면을 엶. `RPC qz_start_attempt`를 C1 `($TP)`, C3 `($TR)`로 보냄 | `start-attempt`가 없고, 두 요청 모두 `막힘:` |
| T-24 | R-14 | 화면, 직접 요청 | 시작 뒤 P가 C4, C5, C6의 대회 화면을 엶. `RPC qz_start_attempt`를 C4, C5, C6 `($TP)`로 보냄 | C4와 C5는 안내가 보이고 `start-attempt`가 없으며 요청은 `막힘:`. C6은 응시 id |
| T-25 | R-15 | 직접 요청 | 시작 뒤 C2에 `$TA`로 `qz_save_question`(새 문항), `qz_save_question`(초안 수정), `qz_delete_question`(초안), `qz_delete_question`(승인 문항), `qz_approve_question`(초안), `qz_save_source`를 보냄 | 6개 모두 `막힘:`. 점검 쿼리로 C2의 문항, 정답, 자료가 그대로 |
| T-26 | R-15 | 점검 쿼리 | 시작 뒤 C2에 문장마다 `begin; …; rollback;`: `update public.qz_contests set ends_at = ends_at + interval '1 minute' where id='<C2>'`, `update qz_private.qz_answer_keys set correct_choice = 1 where question_id='<C2 문항>'`, `insert into public.qz_questions …`(C2), `update public.qz_questions set approved = false where id='<C2 승인 문항>'`, `delete from public.qz_questions where id='<C2 승인 문항>'` | 5개 모두 트리거(`qz_contests_lock_after_start`, `qz_answer_keys_lock_after_start`, `qz_questions_lock_after_start`)가 거절함 |
| T-27 | R-15, R-37 | 화면 | 시작 뒤 A가 C2의 대회 화면을 엶 | 문항 넣기 칸, `question-save`, `question-approve`, 삭제 단추, `source-save`, `ai-draft`가 숨겨지거나 누를 수 없음 |
| T-28 | R-16, R-55 | 화면, 직접 요청 | P가 C6에서 응시를 시작하고 제출하지 않음 → 대회 화면을 다시 엶. `RPC qz_start_attempt`(C6) `($TP)` | `start-attempt` 대신 이어 풀기 단추가 보임. 요청은 `막힘:`. 점검 쿼리로 P의 C6 응시가 1행 |
| T-29 | R-17 | 화면, 직접 요청 | T-03에서 제출한 P의 응시로 화면을 다시 열고, `RPC qz_save_response`와 `RPC qz_submit_attempt` `($TP)` | `answer-choice`와 `submit-answers`를 누를 수 없음. 두 요청 모두 `막힘:`, 점수와 답은 그대로 |
| T-30 | R-18 | Playwright, 점검 쿼리 | P가 C2 응시 중 2문항을 고름 → 새로 고침 → 첫 화면 → 대회 화면의 이어 풀기 | 문항 순서와 고른 위치가 그대로. 점검 쿼리로 응시 1행, `started_at` 그대로 |
| T-31 | R-19, R-20 | Playwright, 직접 요청, 점검 쿼리 | Q가 C2에서 응시를 시작하고, 선택지 글로 위치를 찾아(T-34의 방법) 5문항 모두 정답을 고름 → 5분 5초 기다림 → `submit-answers`. 같은 꼴로 R이 C8에서 정답을 모두 고른 뒤 5분 5초에 `RPC qz_submit_attempt` `($TR)` | 정답을 모두 골랐는데도 `result`가 「지각」으로 시작하고, `is_late` = true, `score` = 0, 내 답안의 `my-score`는 0. 직접 요청도 `지각`과 점수 0을 돌려줌. 지각 판정이 빠지면 점수가 5가 되어 실패함 |
| T-32 | R-19 | Playwright | R이 C2에서 응시를 시작 → 4분 55초에 `submit-answers` | 「제출」로 시작함. 화면의 남은 시간이 `qz_get_attempt`의 남은 초와 2초 안에서 같음 |
| T-33 | R-21 | Playwright | Q가 C3의 종료 1분 전에 응시를 시작 → 종료 1분 뒤 `submit-answers` | 「제출」로 시작함. `is_late` = false |
| T-34 | R-22 | 직접 요청, 점검 쿼리 | T-30의 응시에서 `qz_save_response`로 정답 3개와 오답 2개를 저장(`qz_get_attempt`의 선택지 글로 위치를 찾음) → `RPC qz_submit_attempt` `($TP)` | 돌려준 점수가 3이고 `score` = 3 |
| T-35 | R-23, R-34 | 직접 요청 | C7에서 P와 Q가 `&`로 함께 시작하고 같은 답 5개를 저장한 뒤 10초 뒤 함께 제출. R은 같은 답으로 20초 뒤 제출. `RPC qz_leaderboard '{"p_contest_id":"<C7>"}'`(토큰 없음) | 순위가 1, 1, 3. `elapsed`가 점검 쿼리의 `floor(extract(epoch from submitted_at - started_at))`와 같음. P와 Q의 걸린 초가 다르게 나오면 새 대회로 다시 실행함 |
| T-36 | R-24 | Playwright, 점검 쿼리 | T-30(P)과 T-31(Q)의 응시 화면에서 문항 순서와 선택지 순서를 비교 | 적어도 1곳이 다름. 점검 쿼리로 두 응시의 `question_order`가 다름 |
| T-37 | R-25, R-27 | Playwright, 점검 쿼리 | T-28의 P 응시 화면에서 새 탭을 열었다가 돌아오기를 3번 | 화면에 「응시 화면을 3번 벗어났습니다. 이 횟수는 출제자에게 보입니다.」가 보임. `leave_count` = 3 |
| T-38 | R-26, R-51 | 화면, 직접 요청 | A가 C6의 대회 화면을 엶. `RPC qz_setter_view '{"p_contest_id":"<C6>"}'`를 `$TB`와 `$TP`로 보냄 | 대회 화면 안의 응시 목록에 응시마다 `leave-count`가 있고 P의 값은 T-37과 같음. `$TB`와 `$TP`는 `막힘:` |
| T-124 | R-17, R-22, R-24 | 직접 요청 | P의 C2 응시로 `RPC qz_save_response`에 C6의 문항(위치 1), 그 응시의 문항에 위치 0, `null`, `-1` `($TP)` | 4개 모두 `막힘:`이거나 형 오류. 점검 쿼리로 그 응시의 `qz_responses`가 그대로 |

### 3.3 정답 공개와 보거나 바꿀 수 있는 범위(공고 2.3절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-39 | R-28 | 직접 요청 | C3의 공개 전에 `RPC qz_setter_view '{"p_contest_id":"<C3>"}'`를 `$TA`와 `$TB`로 보냄 | `$TA`는 정답을 포함해 돌려주고, `$TB`는 `막힘:`. 그 밖의 경로는 T-82 |
| T-40 | R-28, R-30 | 직접 요청, Playwright | P가 C3에서 종료 전에 제출. 공개 시각 1분 전과 1분 뒤에 `RPC qz_my_answers '{"p_contest_id":"<C3>"}' ($TP)`와 내 답안 화면 | 1분 전: 정답 칸이 없고, `correct-choice` 0개, `my-answer-row` 안에 「정답」, 「오답」, 「맞음」, 「틀림」, ✓가 없음. 1분 뒤: 행마다 `correct-choice` 1개 |
| T-41 | R-31 | 직접 요청 | C3의 공개 뒤 `RPC qz_my_answers`(C3) `($TQ)`. P의 응시 id로 `qz_save_response`, `qz_submit_attempt`, `qz_record_leave` `($TQ)`. `/rest/v1/qz_responses?attempt_id=eq.<P의 응시>` `($TQ)` | Q 자신의 답만 돌아옴(T-33의 응시). 남의 응시를 다루는 요청은 `막힘:`, 표 읽기는 권한 오류 |
| T-42 | R-32 | 화면, 직접 요청 | C2의 순위표와 `RPC qz_leaderboard`(C2) | 기한 안에 제출한 P와 R만 있고, 지각한 Q(T-31)와 제출하지 않은 B(T-16)가 없음 |
| T-43 | R-33 | 직접 요청, Playwright | `RPC qz_leaderboard`(C2)의 응답 키와 순위표의 `leaderboard-row` 안 표지 | 키는 순위, 이름, 점수, 걸린 초뿐이고 사용자 번호와 이메일이 없음. 응답과 화면에 `@`가 없음 |
| T-44 | R-35 | 직접 요청 | `RPC qz_leaderboard`(C2)(토큰 없음) | 행이 돌아옴 |
| T-45 | R-36 | 직접 요청 | `$TP`로 `PATCH /rest/v1/qz_attempts?id=eq.<P의 응시>` `{"score":99}`, `PATCH /rest/v1/qz_responses?attempt_id=eq.<P의 응시>` `{"choice":1}`, `DELETE /rest/v1/qz_attempts?id=eq.<P의 응시>` | 3개 모두 권한 오류. 점검 쿼리로 점수와 답이 그대로 |
| T-127 | R-02, R-36, R-38 | 점검 쿼리 | `select table_name, grantee, privilege_type from information_schema.role_table_grants where table_name like 'qz\_%' and grantee in ('anon','authenticated')`와 같은 조건의 `information_schema.column_privileges` | 설계 4.3절 표와 같음: `qz_profiles`는 `authenticated`의 `select`만, `qz_contests`는 열 단위 `select`만, 나머지 6개 표는 행이 없음 |
| T-128 | R-05, R-08, R-10, R-31, R-36 | 직접 요청 | `$TP`로 `qz_sources`, `qz_attempts`, `qz_ai_calls`를 `select=*`로 읽음. `$TP`로 `qz_profiles?select=*`. `$TN1`으로 `POST /rest/v1/qz_profiles` `{"user_id":"<N1>","display_name":"x","role":"setter"}`. `$TA`로 `POST /rest/v1/qz_questions` `{"contest_id":"<C1>","body":"x","choices":["a","b","c","d"],"approved":true}` | 표 3개 읽기와 POST 2개는 권한 오류. `qz_profiles`는 P 자신의 행 1개만 돌아옴. N1의 프로필과 C1의 문항이 생기지 않음 |

### 3.4 금지한 동작의 표시(공고 2.4절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-46 | R-37, R-56 | Playwright | 같은 응시를 탭 2개로 열고 한 탭에서 제출한 뒤 다른 탭에서 `submit-answers`. 시작 전에 연 출제자 탭에서 시작 뒤 `question-save` | 두 번째 동작의 `result`가 「막힘」으로 시작함 |
| T-47 | R-38 | 직접 요청 | P로 로그인한 브라우저의 콘솔에서 `fetch`로 `/rest/v1/rpc/qz_approve_question`(C1의 초안)과 `/rest/v1/rpc/qz_create_contest`를 P의 토큰으로 보냄 | 둘 다 `막힘:`. 화면을 거치지 않아도 같은 거절 |

### 3.5 AI 문항 초안(공고 2.5절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-48 | R-39 | Playwright, 점검 쿼리 | A가 C1에서 `ai-draft`를 누르고 10초 안에 다시 누름 | 두 번째는 `result`가 「막힘」으로 시작함. `qz_ai_calls.day_count`가 1만 늘어남 |
| T-49 | R-41 | Playwright | 로컬 `next dev`에서 OpenRouter 키 환경 변수를 틀린 값으로 두고 `ai-draft` | `result`가 「실패」로 시작하고 손으로 넣는 칸을 안내하며, 초점이 `question-body`로 감. 배포 앱에서 확인하지 못함 |
| T-50 | R-42 | 직접 요청, 화면 | C1에 최상급 표현 6개(「가장」, 「최초」, 「최고」, 「제일」, 「최대」, 「최소」)를 본문에 1개씩 넣고 판단 기준을 비운 초안 6개, 선택지에만 「최대」를 넣은 초안 1개 → 승인 | 7개 모두 `막힘:`, 화면의 `question-approve`는 누를 수 없거나 「막힘」. 판단 기준을 채우면 승인됨 |
| T-51 | R-43 | 직접 요청 | C1에 근거 문장이 자료 X에 없는 초안, 자료 X의 문장과 공백과 줄바꿈만 다른 초안을 저장 → 승인 | 첫째는 `막힘:`, 둘째는 승인됨 |
| T-52 | R-44 | 직접 요청 | 근거의 출처가 빈 초안 → 승인 | `막힘:` |
| T-53 | R-45 | 직접 요청 | 선택지 `["가","가","나","다"]`인 초안 → 승인 | `막힘:` |
| T-54 | R-46 | 점검 쿼리 | T-02 뒤 `select criterion, evidence, evidence_source from public.qz_questions where contest_id='<시험-기본>'`, `select count(*) from public.qz_sources where contest_id='<시험-기본>'` | 화면에 넣은 값과 같음. 자료는 1행 |
| T-55 | R-47 | 직접 요청 | `qz_save_question`(`p_origin`은 `ai`, 근거 문장이 자료에 없음) → 승인. T-08의 AI 초안이 조건을 못 채웠으면 그 초안도 승인 | `막힘:` |
| T-122 | R-43 | 직접 요청 | `RPC qz_create_contest`에 `p_source`를 빈 글과 `null`로 보냄 `($TA)`. 만들어지면 그 대회에 Vq를 저장 → 승인 | 대회 생성이 `막힘:`이거나, 생성되면 승인이 `막힘:`임. 자료가 빈 대회에서 승인된 문항이 없음(PRD R-43) |
| T-125 | R-39, S-3 | 직접 요청, 점검 쿼리 | `RPC qz_ai_precheck '{"p_contest_id":"<C1>"}'`를 `$TB`, `$TP`, 토큰 없이로 보내고, C2(시작 뒤)는 `$TA`로 보냄. B의 쿠키로 `POST $APP/api/contests/<C1>/ai-draft`(`Origin`은 `APP`) | 앞의 4개는 `막힘:`이나 권한 오류이고 자료를 돌려주지 않음. 경로 처리기는 「막힘」. `qz_ai_calls`가 그대로 |
| T-129 | R-42, R-44, S-5 | 직접 요청 | C1에 「최상급 표현이 있고 판단 기준이 `"   "`」인 초안, 「근거의 출처가 `"　\n"`(전각 공백과 줄바꿈)」인 초안을 저장 → 승인 `($TA)` | 2개 모두 `막힘:` |

### 3.6 앱 구조(공고 2.7절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-56 | R-63 | 점검 쿼리 | `select n.nspname, c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relname like 'qz\_%' and c.relkind='r'`. `select tablename, policyname from pg_policies where tablename like 'qz\_%'` | 8개 표 모두 `true`. 정책은 설계 4.3절의 2개뿐 |
| T-57 | R-66 | 점검 쿼리 | `git grep -n -E "from\('[a-z_]+'\)\|rpc\('[a-z_]+'" -- app lib` | 앱이 부르는 표와 함수의 이름이 모두 `qz_`로 시작함 |
| T-58 | R-67, R-68, R-69, R-70, R-71, R-72 | 점검 쿼리 | `select table_schema, table_name, column_name from information_schema.columns where table_name like 'qz\_%' order by 1,2,3`. `README.md` 3장을 읽음 | 공고 2.7.3항의 열이 모두 있고 `correct_choice`만 `qz_private.qz_answer_keys`에 있음. `role`은 `qz_profiles`에 있음. `README.md`에 옮긴 열과 더한 표가 있음 |
| T-59 | R-65 | 점검 쿼리 | 마감 전에는 `HEAD`, 마감 뒤에는 `git show final:db/schema.sql`에서 대소문자를 가리지 않고(`grep -ci`) `create table`, `create policy`, `create (or replace )?function`, `create trigger`, `grant`, `revoke`, `qz_private`를 셈 | 표 8개, 정책 2개, 함수 25개(`public` 16개, `qz_private`의 도우미 3개와 트리거 함수 6개), 트리거 6개, 권한 문장, 스키마 `qz_private`가 있음 |
| T-60 | R-74 | 화면 | `README.md`를 읽음 | 앱 주소, 역할마다 3줄 안팎의 쓰는 법, 「2가지 방식을 함께 씀」, 바꾼 표와 열, 기본 경로가 아닌 문서의 경로 |

## 4. 보안 검토 재현(S-1~S-17)

- 결론: `docs/DESIGN_보안검토_2689fb7.md` 1장의 지적 17건을 그 「재현」 명령으로 시험함. 원문 명령의 대회 id와 문항 id는 1.3절의 대회로 바꿈
- S-4와 S-15의 응답 머리글은 10장(T-117, T-118)에서 시험함

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-61 | R-08, S-1 | 직접 요청 | 원문 S-1의 `RPC qz_save_question '{"p_contest_id":"<C1>","p_question_id":"<QB>",…}' ($TA)`. QB로 `RPC qz_delete_question`, `RPC qz_approve_question` `($TA)` | 3개 모두 `막힘:`. `RPC qz_setter_view '{"p_contest_id":"<CB>"}' ($TB)`에서 QB의 본문과 대회가 그대로 |
| T-62 | R-38, S-2 | 점검 쿼리 | 아래 4.1절의 SQL(원문 S-2 그대로) | 설계 4.4절의 「부를 수 있는 역할」과 같음: `qz_contest_status`와 `qz_leaderboard`는 `anon`과 `authenticated`, 나머지 14개는 `authenticated`만. `PUBLIC` 행이 없음. 함수 이름 16개에 같은 이름의 오버로드가 없음. 모두 18행. 트리거 함수는 `qz_private`에 있어 나오지 않음(설계 4.3절) |
| T-63 | R-38, S-2 | 직접 요청 | 원문 S-2의 `curl`(토큰 없음)을 `authenticated`만 부를 수 있는 14개 함수에 1번씩 보냄. `Content-Profile: qz_private` 머리로 `/rest/v1/rpc/parse_kst`를 `$TP`로 보냄 | 14개 모두 권한 오류(코드 `42501`)이고 `막힘:`이 아님. `막힘:`이 오면 실행 권한이 남아 함수 본문까지 들어간 것이므로 실패로 판정함. `parse_kst`는 노출하지 않은 스키마라는 오류 |
| T-64 | R-39, S-3 | 직접 요청, 점검 쿼리 | 원문 S-3의 쿠키 없는 POST 5회(C1), P의 쿠키로 5회. A의 `qz_ai_calls.day_count`를 SQL로 20으로 둔 뒤 A의 쿠키로 1회 보내고 값을 되돌림 | 모두 401, 403, 「막힘」 가운데 하나. OpenRouter Activity 화면(신 교수가 읽음)과 `qz_ai_calls`의 횟수가 늘지 않음 |
| T-65 | R-28, S-4 | 직접 요청 | A로 C2의 대회 화면을 연 뒤 원문 S-4의 `curl -s "$APP/contests/<C2>" \| grep -c '<C2 정답 선택지의 글>'`(쿠키 없음). 같은 요청을 P의 쿠키로. 두 요청을 `-H 'RSC: 1'`로도 보냄 | 4개 모두 0 |
| T-66 | R-42, R-43, S-5 | 직접 요청 | C1에 본문 `"가​장 큰 행성은?"`(판단 기준 빈 값), NFD로 쓴 「가장」이 든 본문(판단 기준 빈 값), 근거 문장에 U+200B가 섞였으나 지우면 자료 X와 같은 초안 → 승인 | 앞의 2개는 `막힘:`, 셋째는 승인됨 |
| T-67 | R-43, R-46, S-6 | 직접 요청, 화면 | C1의 문항을 승인한 뒤 원문 S-6의 `RPC qz_save_source '{"p_contest_id":"<C1>","p_body":"전혀 다른 글"}' ($TA)`. 화면에서 `source-text`를 바꿔 `source-save` | 둘 다 「막힘」이고 자료가 그대로 |
| T-68 | R-24, S-7 | 직접 요청 | 원문 S-7의 `RPC qz_get_attempt '{"p_contest_id":"<C2>"}'`를 `$TP`와 `$TQ`로. `RPC qz_save_response`(위치 5) `($TP)` | 응답에 `correct`가 든 키, `choice_order`, `question_order`, 섞기 전 번호가 없고 위치는 1~4뿐. 위치 5는 `막힘:` |
| T-69 | R-13, R-15, S-8 | 직접 요청, 점검 쿼리 | C8의 시작 1초 전부터 3초 동안 `RPC qz_delete_question`(서로 다른 승인 문항 3개에 1번씩) `($TA)`와 `RPC qz_start_attempt`(C8) `($TP)`를 `&`로 반복 | P의 `question_order`에 든 문항이 모두 `qz_questions`에 있음. 시작 시각 뒤의 삭제는 `막힘:`. 시각 인자는 T-86 |
| T-130 | R-13, R-15, S-8 | 점검 쿼리, 직접 요청 | `select proname from pg_proc where proname in ('qz_save_source','qz_save_question','qz_delete_question','qz_approve_question','qz_start_attempt') and prosrc ~* 'for\s+update'`. C8의 시작 2초 전과 2초 뒤에 `RPC qz_start_attempt`(C8) `($TQ)` | 함수 5개가 모두 나옴. 시작 전 요청은 `막힘:`, 시작 뒤 요청은 응시 id |
| T-70 | R-25, S-9 | 직접 요청 | 원문 S-9의 동시 요청 20개(`RPC qz_record_leave`, C6의 P 응시) `($TP)`. 같은 요청을 `$TQ`로 | `leave_count`가 1만 늘어남. `$TQ`는 `막힘:` |
| T-71 | R-17, R-24, R-36, S-10 | 점검 쿼리 | 문장마다 `begin; …; rollback;`: 원문 S-10의 `update public.qz_responses set choice = 1 where attempt_id = '<제출한 응시>'`, `insert into public.qz_responses (attempt_id, question_id, choice) values ('<제출한 응시>', '<그 응시에서 답하지 않은 문항>', 1)`, `update public.qz_attempts set score = 99 where id = '<제출한 응시>'`, `… set started_at = now() where id = '<진행 중 응시>'`, `… set question_order = '[]'`, `update public.qz_questions set body = 'x' where id = '<시작 전 승인 문항>'` | 6개 모두 트리거(`qz_responses_lock_after_submit`, `qz_attempts_lock_result`, `qz_questions_lock_after_start`)가 거절함 |
| T-72 | R-04, R-33, S-11 | 화면, 점검 쿼리 | N2가 `/role`에서 표시 이름을 `a@b.com`, 공백 3개, 31자로 3번 정함 | 3번 모두 「막힘」이고 N2의 프로필이 생기지 않음 |
| T-126 | R-04, R-33, S-11 | 직접 요청 | `RPC qz_choose_role`에 표시 이름 `"   "`과 31자를 `$TN1`으로 보냄 | 2개 모두 `막힘:`이고 N1의 프로필이 생기지 않음. 화면의 입력 제한과 관계없이 DB가 거절함 |
| T-73 | R-38, S-12 | 직접 요청 | 실행 전에 신 교수에게 확인함(함께 쓰는 프로젝트에 익명 사용자가 생길 수 있음). 원문 S-12의 `curl -s -X POST "$SB/auth/v1/signup" -H "apikey: $K" -d '{}'`로 받은 토큰으로 `RPC qz_choose_role` | 가입이 거절되거나, 함수가 `막힘:` |
| T-74 | R-53, S-13 | 직접 요청, 점검 쿼리 | 원문 S-13의 `curl -sI "$APP/auth/callback?code=x&next=//evil.example"`, 같은 꼴로 `next=https://evil.example`, `next=/\evil.example`. `git grep -n "getSession(" -- app lib` | `Location`이 모두 `APP`의 경로. 서버 코드에 `getSession(`이 없음 |
| T-75 | R-37, S-14 | 직접 요청, Playwright | `RPC qz_save_question`에 선택지 5개, 본문 100만 자 `($TA)`. `RPC qz_create_contest`에 `2026-02-30T09:00`. 화면에서 `question-correct`에 「5」 → `question-save` | 모두 거절됨. 시각은 `막힘: 시각 형식`. 화면의 `result`는 「막힘」으로 시작함. 직접 요청과 화면 모두 오류 글에 제약 이름(`_check`, `_key`, `_pkey`로 끝나는 이름)과 열 이름이 없음. 직접 요청에서 나오면 실패로 적고, 함수가 개수와 길이를 먼저 검사하도록 설계 4.4절을 `/doc-change`로 고침 |
| T-76 | R-25, R-39, S-15 | 직접 요청 | 원문 S-15의 `curl -s -X POST "$APP/api/attempts/<C6의 P 응시>/leave" -H 'Origin: https://evil.example'`(P의 쿠키). 같은 꼴로 `ai-draft`(C1, A의 쿠키). 두 요청을 `Origin` 머리 없이도 보냄 | 4개 모두 403. `leave_count`와 `qz_ai_calls`가 그대로 |
| T-77 | R-02, S-16 | 직접 요청 | 원문 S-16의 `curl -s "$SB/rest/v1/qz_contests?select=*" -H "apikey: $K"`. `select=id,title,starts_at,ends_at`(토큰 없음), `select=setter_id`(토큰 없음과 `$TP`) | 토큰 없는 `select=*`와 `setter_id`는 권한 오류. 4개 열은 행이 돌아옴. `$TP`는 `setter_id`를 읽음 |
| T-78 | R-64, R-65, S-17 | 점검 쿼리 | 원문 S-17의 `git grep -n -i -E 'password\|sb_secret\|service_role' -- scripts db`, `grep -ci -E 'create (or replace )?function' db/schema.sql`. `git log --all --name-only \| grep -E '\.env\|쪽지용'` | 나온 줄은 변수 이름뿐이고 값이 없음. 함수가 25개(T-59와 같음). 이력에 `.env*`와 쪽지 파일이 없음 |

### 4.1 S-2의 점검 쿼리(원문 그대로)

```sql
select p.proname, pg_get_function_identity_arguments(p.oid), coalesce(r.rolname,'PUBLIC') from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a left join pg_roles r on r.oid=a.grantee where n.nspname='public' and p.proname like 'qz\_%' and a.privilege_type='EXECUTE' and coalesce(r.rolname,'PUBLIC') in ('PUBLIC','anon','authenticated');
```

- 결과를 설계 4.4절 표의 「부를 수 있는 역할」 열과 함수마다 대조함. 함수를 다시 만들 때마다 이 쿼리를 다시 실행함(설계 3.3절 조건 2의 보충)

## 5. 정답 분리 점검(설계 4.5절)

- 결론: 설계 4.5절의 점검 1~4를 1개 시험씩 둠. 점검 4는 C3의 공개 전에 실행함

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-79 | R-28, R-70 | 점검 쿼리 | 점검 1: `select has_schema_privilege('anon','qz_private','usage'), has_schema_privilege('authenticated','qz_private','usage');` | `false`, `false` |
| T-80 | R-28 | 점검 쿼리 | 점검 2: `select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prosrc like '%qz_answer_keys%' order by 1,2;` | `public`의 5개 함수(`qz_save_question`, `qz_approve_question`, `qz_setter_view`, `qz_submit_attempt`, `qz_my_answers`)뿐. 트리거 함수는 나오지 않음(설계 4.3절) |
| T-81 | R-70 | 점검 쿼리 | 점검 3: `select table_schema, table_name from information_schema.columns where column_name='correct_choice' and table_name in ('qz_questions','qz_answer_keys');` | `qz_private.qz_answer_keys` 1행뿐 |
| T-82 | R-28, R-31 | 직접 요청 | 점검 4: C3의 공개 전에 T-62에 나온 함수 16개를 `$TP`로 1번씩 부름(C3과 P의 응시). 같은 요청을 토큰 없이. `/rest/v1/qz_questions?select=correct_choice`, `/rest/v1/qz_answer_keys`, `Accept-Profile: qz_private` 머리로 `/rest/v1/qz_answer_keys` `($TP)` | 응답 어디에도 정답(`correct`가 든 키, 정답 선택지를 가리키는 값)이 없음. 출제자 함수는 `막힘:`. 표 요청 3개는 모두 오류 |

## 6. 사례 재실행

- 결론: 사례 E01(가, 나, 다), E02, 보조 사례 S03의 입력(`report/evidence/E01_다_설계_고친뒤_재실행_4fdd8b2.txt`)을 실제 함수에 직접 요청으로 넣음. 기대 결과는 거절이고, 같은 시험의 바른 입력은 통과함
- 증거 파일과 같은 꼴로, 명령과 출력을 출력 파일로 남김(첫머리에 한국 시각, `git log -1 --oneline`, `build-sha`)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-83 | R-43, E01 가 | 직접 요청 | `RPC qz_save_question`(C1, `"p_evidence":"   "`, 나머지는 Vq) `($TA)` → `RPC qz_approve_question`. 바른 입력: 근거 문장을 자료 X의 문장으로 | 저장이나 승인에서 `막힘:`. 바른 입력은 승인됨 |
| T-84 | R-45, E01 나 | 직접 요청 | `"p_choices":["A","A ","B","C"]`로 저장 → 승인 `($TA)`. 바른 입력: `["A","B","C","D"]` | 저장이나 승인에서 `막힘:`. 바른 입력은 승인됨 |
| T-85 | R-45, E01 다 | 직접 요청 | `"p_choices":["a","b","c",null]`, `"p_choices":[["a"],["b"],["c"],["d"]]`로 저장 `($TA)`. 바른 입력: `["a","b","c","d"]` | 2개 모두 저장에서 거절됨(제약이나 형 변환 오류). 바른 입력은 문항 id |
| T-86 | R-59, E02 | 직접 요청, 점검 쿼리 | `RPC qz_create_contest '{"p_title":"시험-E02","p_starts_at":"2026-12-15T09:00","p_ends_at":"2026-12-15T09:10","p_source":"s"}' ($TA)` → `select starts_at, ends_at from public.qz_contests where title='시험-E02'` | `2026-12-15 00:00:00+00`과 `2026-12-15 00:10:00+00`. 오프셋 없는 값이 UTC로 읽혀 `09:00:00+00`이 되지 않음 |
| T-87 | R-04, R-33, S03 | 직접 요청, 점검 쿼리 | `RPC qz_choose_role '{"p_role":"player","p_display_name":"a@b.com"}' ($TN1)`. 바른 입력: 표시 이름 「시험응시자2」 | `막힘:`이고 N1의 프로필이 생기지 않음. 바른 입력은 행 1개 |

## 7. 시각

- 결론: 설계 6.2절의 시험을 UTC로 도는 배포 앱(Vercel)에서 실행함. 로컬 서버의 결과로 대신하지 않음

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-88 | R-59, R-11 | Playwright, 점검 쿼리 | 배포 앱에서 A가 `contest-starts` `2026-12-15T09:00`, `contest-ends` `2026-12-15T09:10`, 이름 「시험-시각」 → `contest-save`(브라우저 시간대 `UTC`) → `select starts_at, ends_at from public.qz_contests where title='시험-시각'` | `2026-12-15 00:00:00+00`과 `2026-12-15 00:10:00+00`(T-86와 같음) |
| T-89 | R-59 | 직접 요청, 점검 쿼리 | `RPC qz_create_contest`에 `2026-12-15T09:00:00+09:00`, `2026-12-15T00:00:00Z`, `2026-12-15T09:00:00` `($TA)` | 3개 모두 `starts_at`이 `2026-12-15 00:00:00+00` |
| T-90 | R-11 | Playwright | 브라우저 시간대를 `UTC`와 `America/New_York`으로 바꿔 「시험-시각」의 대회 화면을 엶 | 두 경우 모두 한국 시각(2026년 12월 15일 오전 9시~9시 10분)으로 보임 |

## 8. 표지

- 결론: 화면마다 공고 2.6.11항의 점검 코드를 실행하고(R-61), 설계 6.6절의 요소 종류를 Playwright로 채우고 눌러 확인함
- 점검 코드는 Playwright의 `page.evaluate`로 실행하고 콘솔 출력을 저장함. 콘솔에 붙여 넣는 것과 같은 코드임
- 기대 결과의 「8.6절 표지」는 설계 8.6절의 그 화면 「표지」 열에 `build-sha`, `submitter`(로그인했으면 `logout`)를 더한 것임

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-91 | R-48, R-61 | Playwright | 첫 화면(로그인 전)에서 점검 코드 실행 | ① 줄에 8.6절 표지가 모두 있음. ② 줄이 0개 |
| T-92 | R-48, R-61 | Playwright | 첫 화면(A로 로그인 뒤) | 위와 같음 |
| T-93 | R-48, R-61 | Playwright | 대회 개최 화면 | 위와 같음 |
| T-94 | R-48, R-61 | Playwright | 대회 화면(출제자, C1: 시작 전, 초안 있음, 응시 목록이 비어 있음) | 위와 같음(`leave-count`는 C6의 대회 화면에서 확인함) |
| T-95 | R-48, R-61 | Playwright | 대회 화면(응시자, 응시 전) | 위와 같음 |
| T-96 | R-48, R-61 | Playwright | 대회 화면(외부인) | 위와 같음 |
| T-97 | R-48, R-61 | Playwright | 응시 화면(제출 전) | 위와 같음 |
| T-98 | R-48, R-61 | Playwright | 응시 화면(제출 뒤) | 위와 같음. `my-answers-link`와 `leaderboard-link`가 있음 |
| T-99 | R-48, R-61 | Playwright | 내 답안(C3, 공개 뒤) | 위와 같음. `correct-choice`가 있음 |
| T-100 | R-48, R-61 | Playwright | 순위표 | 위와 같음 |
| T-101 | R-48, R-60 | Playwright, 점검 쿼리 | C1의 대회 화면에서 `getByTestId('question-correct').fill('2')`로 저장, 다음 문항은 `click()` 뒤 `pressSequentially('3')`로 저장. `selectOption('2')`도 실행 | 앞의 2개는 저장되고 `qz_private.qz_answer_keys`의 정답이 2와 3. `selectOption`은 실패함을 기록함(설계 6.6절의 가정) |
| T-102 | R-48 | Playwright | 응시 화면에서 `attempt-question`마다 안의 `answer-choice` 수를 세고, 각 `answer-choice`를 `click()` | `attempt-question`은 `fieldset`이고 안에 `answer-choice` 4개. 누르면 그 안의 라디오 단추가 골라지고(`isChecked`) 같은 문항의 다른 단추는 풀림 |
| T-103 | R-54 | Playwright | C1의 대회 화면(초안 2개, 승인 1개) | `question-approve`가 2개이고, 승인한 문항 안에는 없음 |
| T-104 | R-56 | Playwright | T-03, T-31, T-46, T-49의 `result` 글 | 차례로 `^제출`, `^지각`, `^막힘`, `^실패`에 맞음 |
| T-105 | R-57 | Playwright | C7의 순위표에서 `rank`, `score`, `elapsed`의 글 | 모두 `^\d+$`에 맞음 |
| T-106 | R-49 | Playwright | 첫 화면(로그인 전)과 `/login` | 로그인 칸 4개가 첫 화면에 있음. 모든 대회의 `contest-link`가 한 화면에 있고, 새 대회가 위에 오며, 링크 글에 대회 이름이 들어감. 문항 칸, 승인 단추, `start-attempt`는 `contest-link`로 연 화면에 있음 |
| T-107 | R-52 | Playwright | 첫 화면에서 `login-email`, `login-password`, `login-submit`으로 로그인 → `logout` | 로그인 상태로 바뀌고, `logout` 뒤 로그인 칸이 다시 보임 |

## 9. 화면 품질

- 결론: `docs/review/검토_261129_05.md` 3장의 기준 9개를 1개 시험씩 둠(R-76~R-78). 화면은 8장의 화면 10개(T-91~T-100)임
- 판정은 만든 쪽이 아닌 검토·총괄 세션이 첫 배포 직후에 하고, 마지막 판정은 신 교수가 함(설계 8.7절)

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-108 | R-76 | 화면 | 기준 1: 화면 10개를 Playwright로 캡처해 읽음 | 강조색으로 채운 단추가 화면마다 1개 이하(읽는 화면은 0개) |
| T-109 | R-76 | Playwright, 점검 쿼리 | 기준 2: 화면마다 요소의 계산된 `color`, `background-color`, `border-color`, `font-family`, `margin`, `padding`, `gap`을 모음. `git grep`으로 CSS 변수 밖의 색 값을 찾음 | 색은 설계 8.3절의 값뿐(회색 계열, 강조색 1개, 성공과 오류). 글꼴 1종. 간격은 설계 8.4절의 8단계 안 |
| T-110 | R-77 | Playwright, 화면 | 기준 3: 화면 10개에서 카드, 단추, 입력 칸의 `border-radius`, `box-shadow`, `font-size`를 모으고 캡처를 나란히 놓음 | 모서리 6px과 12px, 그림자 1개, 글자 크기 5단계 안. 같은 요소는 모든 화면에서 같은 값 |
| T-111 | R-77 | 화면 | 기준 4: 캡처를 읽음 | 브라우저 기본 모양의 단추, 입력 칸, 표가 없음 |
| T-112 | R-78 | Playwright | 기준 5: 화면마다 `document.title`을 읽고 「대회 목록」, 「대회로 돌아가기」 링크를 눌러 이동 | 제목이 화면마다 있고 서로 다름. 돌아가는 링크가 그 화면으로 감 |
| T-113 | R-78 | Playwright | 기준 6: 빈 상태(초안 없는 대회, 응시 없는 응시 목록), 불러오는 중(네트워크를 느리게 함), 오류(`question-correct` 「5」), 막힘(T-46)을 만듦 | 상태마다 글로 알리고, 오류 글에 원인과 할 일이 있음. `result`에 `role="status"` |
| T-114 | R-78 | Playwright | 기준 7: 화면 10개에서 axe-core의 `color-contrast` 규칙 실행. 입력 칸 테두리와 포커스 표시는 계산된 색으로 대비를 계산 | 위반 0. 글자 4.5:1 이상(큰 글자 3:1), 테두리와 포커스 표시 3:1 이상 |
| T-115 | R-78 | Playwright | 기준 8: `Tab`만으로 화면의 모든 단추와 칸을 지나며 포커스 요소의 외곽선과 위치를 기록하고, 단추와 링크의 크기를 잼 | 모든 단추에 감. 포커스 외곽선이 보이고 고정 머리글에 가리지 않음. 누르는 곳이 24×24px 이상 |
| T-116 | R-78 | Playwright | 기준 9: 폭 320px로 화면 10개를 엶. axe-core의 `label` 규칙 실행 | `scrollWidth`가 폭을 넘지 않음. 입력 칸마다 보이는 이름표가 있고 위반 0 |

## 10. 배포 확인

- 결론: 배포한 앱의 응답 머리글, 브라우저 번들, 화면 아래 표기를 확인함. 로컬 빌드의 결과로 대신하지 않음

| 번호 | 요구사항 | 시험 방법 | 입력과 절차 | 기대 결과 |
|---|---|---|---|---|
| T-117 | R-28, S-4 | 직접 요청 | A와 P의 쿠키로 `curl -sI`를 `/`, `/contests/<C2>`, `/contests/<C2>/attempt`, `/contests/<C2>/my`에 보냄(원문 S-4의 `grep -i -E 'cache-control\|x-vercel-cache'`). 같은 요청을 `-H 'RSC: 1'`로도 보냄 | HTML과 RSC 응답 모두 `Cache-Control`에 `private`과 `no-store`가 있음. `x-vercel-cache`가 `HIT`이 아님 |
| T-118 | S-15 | 직접 요청 | `curl -sI "$APP"`와 `curl -sI "$APP/contests/<C2>"` | `Content-Security-Policy`에 `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` |
| T-119 | R-64 | 직접 요청, 점검 쿼리 | 첫 화면과 대회 화면의 HTML에서 `/_next/static/` 아래 JS 주소를 모아 모두 내려받고 `grep -E 'sk-or-\|sb_secret_\|service_role\|postgres(ql)?://'`. `git grep -n NEXT_PUBLIC_`. Vercel 환경 변수의 이름 목록을 읽음(값은 읽지 않음) | 번들에서 0건. `NEXT_PUBLIC_` 변수는 Supabase URL, 공개 키, 커밋 번호뿐이고, 키 3종의 이름에 `NEXT_PUBLIC_`이 없음 |
| T-120 | R-58 | Playwright | 쿠키 없는 첫 화면과 8장의 화면 10개에서 `build-sha`와 `submitter`의 글 | `build-sha`가 배포한 커밋의 앞 7자리(Vercel 배포 정보와 대조), `submitter`가 「9999 신해웅」. 모든 화면 아래에 있음 |
| T-121 | R-62 | 직접 요청, 점검 쿼리 | `curl -sI "$APP" \| grep -i x-vercel-id`. `package.json`의 `next` | Vercel 머리글이 있고 Next.js 앱임 |
| T-123 | R-38 | 점검 쿼리 | `git grep -n dangerouslySetInnerHTML -- app components lib` | 0건(설계 6.1절) |

## 11. 요구사항과 시험의 대응

- 결론: R-01~R-78의 78개 모두 1개 이상의 시험에 이어짐. 이 표는 시험 표의 「요구사항」 칸에서 기계로 뽑았음

| 요구사항 | 시험 |
|---|---|
| R-01 | T-11 |
| R-02 | T-06, T-11, T-12, T-77, T-127 |
| R-03 | T-13 |
| R-04 | T-13, T-72, T-87, T-126 |
| R-05 | T-14, T-15, T-128 |
| R-06 | T-16 |
| R-07 | T-01, T-17 |
| R-08 | T-02, T-18, T-61, T-128 |
| R-09 | T-19 |
| R-10 | T-02, T-20, T-128 |
| R-11 | T-01, T-21, T-88, T-90 |
| R-12 | T-01, T-22 |
| R-13 | T-03, T-23, T-69, T-130 |
| R-14 | T-03, T-24 |
| R-15 | T-25, T-26, T-27, T-69, T-130 |
| R-16 | T-28 |
| R-17 | T-29, T-71, T-124 |
| R-18 | T-03, T-30 |
| R-19 | T-31, T-32 |
| R-20 | T-31 |
| R-21 | T-33 |
| R-22 | T-04, T-34, T-124 |
| R-23 | T-05, T-35 |
| R-24 | T-36, T-68, T-71, T-124 |
| R-25 | T-37, T-70, T-76 |
| R-26 | T-38 |
| R-27 | T-37 |
| R-28 | T-39, T-40, T-65, T-79, T-80, T-82, T-117 |
| R-29 | T-04 |
| R-30 | T-04, T-40 |
| R-31 | T-41, T-82, T-128 |
| R-32 | T-05, T-42 |
| R-33 | T-05, T-43, T-72, T-87, T-126 |
| R-34 | T-35 |
| R-35 | T-06, T-44 |
| R-36 | T-14, T-15, T-45, T-71, T-127, T-128 |
| R-37 | T-27, T-46, T-75 |
| R-38 | T-12, T-47, T-62, T-63, T-73, T-123, T-127 |
| R-39 | T-08, T-48, T-64, T-76, T-125 |
| R-40 | T-02 |
| R-41 | T-08, T-49 |
| R-42 | T-50, T-66, T-129 |
| R-43 | T-51, T-66, T-67, T-83, T-122 |
| R-44 | T-52, T-129 |
| R-45 | T-53, T-84, T-85 |
| R-46 | T-54, T-67 |
| R-47 | T-55 |
| R-48 | T-91, T-92, T-93, T-94, T-95, T-96, T-97, T-98, T-99, T-100, T-101, T-102 |
| R-49 | T-01, T-106 |
| R-50 | T-06 |
| R-51 | T-38 |
| R-52 | T-107 |
| R-53 | T-07, T-74 |
| R-54 | T-02, T-103 |
| R-55 | T-28 |
| R-56 | T-03, T-46, T-104 |
| R-57 | T-05, T-105 |
| R-58 | T-120 |
| R-59 | T-01, T-86, T-88, T-89 |
| R-60 | T-02, T-101 |
| R-61 | T-91, T-92, T-93, T-94, T-95, T-96, T-97, T-98, T-99, T-100 |
| R-62 | T-121 |
| R-63 | T-56 |
| R-64 | T-78, T-119 |
| R-65 | T-59, T-78 |
| R-66 | T-57 |
| R-67 | T-58 |
| R-68 | T-58 |
| R-69 | T-58 |
| R-70 | T-58, T-79, T-81 |
| R-71 | T-58 |
| R-72 | T-58 |
| R-73 | T-09 |
| R-74 | T-60 |
| R-75 | T-01, T-02, T-03, T-10 |
| R-76 | T-108, T-109 |
| R-77 | T-110, T-111 |
| R-78 | T-112, T-113, T-114, T-115, T-116 |

## 12. 변경 기록

- 결론: 이 문서를 처음 커밋한 뒤 고칠 때마다 1개 행을 더하며, 행은 지우거나 고쳐 쓰지 않음(`CLAUDE.md` 8장)

| 날짜 | 발견한 단계 | 고친 곳 | 이유 | 영향받는 산출물 | 커밋 |
|---|---|---|---|---|---|
| 2026-11-29 | 4단계 | 처음 만듦 | 4단계 시험 계획 | 없음 | 505eefe |
| 2026-11-29 | 4단계(security-reviewer의 검토 `docs/PLAN_보안검토_초안.md`, 총괄01의 지시) | 1.1절, 1.3절, T-25, T-26, T-31, T-32, T-59, T-63, T-65, T-70, T-71, T-75, T-76, T-78, T-117을 고치고 T-123~T-130을 더함, 11장 | T-31과 T-63이 규칙을 어겨도 통과하는 꼴이었음(지적 9, 수행01의 점검). 직접 요청과 권한 점검의 빈틈(지적 10~19), 경계 값과 함수 수의 불일치(지적 20~22) | `docs/PLAN.md`(같은 커밋에서 고침) | 다음 커밋에서 채움 |
