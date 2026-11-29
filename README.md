<!-- 2026-11-29 12:23 KST -->

# 공정한 온라인 퀴즈 대회 웹 앱

기말 과제(공고 `docs/기말 과제 공고 261126.md`)로 만드는 퀴즈 대회 웹 앱의 저장소임. 출제자가 대회를 열고, 응시자가 5분 안에 풀며, 외부인도 순위표를 읽을 수 있음.

- 제출자: 9999 신해웅

## 1. 앱 주소와 쓰는 법

- 앱 주소: 배포 뒤에 채움
- 쓰는 법(출제자, 응시자, 외부인): 배포 뒤에 채움
- 접근 제한 방식: 2가지 방식을 함께 씀(강의 7장 방식과 강의 8장 방식, 공고 4.2절 2번, 신 교수 결정 2026-11-29)

## 2. 단계별 문서

| 문서 | 경로 | 변경 기록 |
|---|---|---|
| PRD | `docs/PRD.md` | 13장 |
| 설계 | `docs/DESIGN.md` | 12장 |
| 구현 계획 | `docs/PLAN.md` | 7장 |
| 시험 계획 | `docs/TEST-PLAN.md` | 12장 |
| 프로젝트 규칙 | `CLAUDE.md` | 9장 |
| 커스텀 명령어 | `.claude/commands/` | 없음 |
| 스킬 | `.claude/skills/` | 없음 |
| 서브에이전트 | `.claude/agents/` | 없음 |

## 3. DB 구조의 변경

- 공고 2.7.3항의 목록에서 바꾼 테이블과 열(설계 `docs/DESIGN.md` 4.2절, 구현 뒤 다시 대조함)
  - 더한 테이블: `qz_sources`(대회마다 자료 1개), `qz_ai_calls`(AI 초안의 호출 간격과 횟수)
  - `qz_profiles`에 더한 열: `created_at`
  - `qz_contests`에 더한 열: `created_at`
  - `qz_questions`에 더한 열: `criterion`, `evidence`, `evidence_source`, `origin`, `created_at`
  - 옮긴 열: 정답 `correct_choice`
    - 원래 자리: `qz_questions.correct_choice`(공고 2.7.3항)
    - 옮긴 자리: 스키마 `qz_private`, 테이블 `qz_answer_keys`, 열 `correct_choice`(섞기 전 순서의 번호 1~4)
    - 옮긴 테이블에서 원래 문항을 가리키는 열: `question_id`(`qz_questions.id`를 참조하며, 문항을 지우면 함께 지워짐)
    - 스키마 `qz_private`는 API에 노출하지 않으며, `anon`과 `authenticated`에 사용 권한이 없음. 정답은 정해 둔 DB 함수 5개(`qz_save_question`, `qz_approve_question`, `qz_setter_view`, `qz_submit_attempt`, `qz_my_answers`)만 다룸
    - 옮긴 이유: 정답이 문항과 같은 테이블에 있으면, 문항 행 전체를 돌려주는 함수의 실수 1개로 정답이 응답에 섞여 나감. 테이블을 나누고 노출하지 않는 스키마에 두면 그런 실수가 겹쳐도 정답이 새지 않음(`docs/review/검토_261129_10.md` 3장의 실행 결과, 공고 2.7.2항이 허용한 구조 변경)
  - `qz_questions`에서 없앤 열: `correct_choice`(위로 옮김)
  - `qz_attempts`에 더한 열: `is_late`, `question_order`, `leave_count`, `last_leave_at`
  - `qz_responses`에 더한 열: `saved_at`

## 4. 변경 이력

- 태그를 붙이는 커밋마다 1개 행을 더하며, 행은 지우거나 고쳐 쓰지 않음(`CLAUDE.md` 8장)
- 단계별 문서 안의 변경은 2장 표의 「변경 기록」에 있음

| 날짜 | 태그 | 커밋 | 바뀐 것 |
|---|---|---|---|
| 2026-11-29 | `FIN_00_01` | 754641e | 공고 파일(MD, PDF)과 `.gitignore`를 첫 커밋으로 넣음 |
| 2026-11-29 | 없음 | 07ba718 | 0단계: `CLAUDE.md`, 서브에이전트 6개, 스킬 `rule-check`, 명령어 `/pre-fix-commit` |
| 2026-11-29 | `FIN_01_01` | a50aff2 | PRD(요구사항 75개)와 검토 의견 반영 |
| 2026-11-29 | 없음 | 8347ac5 | PRD에 화면의 품질 요구(R-76~R-78)를 더함 |
| 2026-11-29 | 없음 | c12b0ed | 변경 기록 체계: `CLAUDE.md` 7장~9장, PRD 13장, 이 `README.md`, 명령어 `/doc-change` |
| 2026-11-29 | 없음 | 2689fb7 | 설계 초안(보안 검토 전) |
| 2026-11-29 | 없음 | 3262b9a | 설계 보안 검토 원문 보관(`docs/DESIGN_보안검토_2689fb7.md`) |
| 2026-11-29 | `FIN_03_01` | 5600b0b | 설계(`docs/DESIGN.md`): 접근 제한 A안, DB 함수 15개, 보안 검토 지적 17건 반영, 화면 설계 |
| 2026-11-29 | 없음 | 505eefe | 구현 계획과 시험 계획의 고치기 전 판, 보안 검토 원문(`docs/PLAN_보안검토_초안.md`), 설계 4.3절의 트리거 함수 자리 |
| 2026-11-29 | `FIN_04_01` | a579c54 | 구현 계획(`docs/PLAN.md`, 태스크 16개)과 시험 계획(`docs/TEST-PLAN.md`, 시험 130개): 보안 검토 지적 22건 반영 |
