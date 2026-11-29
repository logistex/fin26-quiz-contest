<!-- 2026-11-29 12:38 KST -->

# 설계 보안 검토 원문(커밋 2689fb7)

## 0. 이 파일에 대해

- 결론: 설계 초안(커밋 `2689fb7`)을 검토한 보안 리뷰어의 보고와, 그 지적을 공식 문서로 확인한 결과를 고치지 않고 보관함. 다시 만들 수 없는 출력이기 때문임(검토·총괄 세션 지시, 2026-11-29)
- 검토한 세션: 「[에어] 기말과제 수행00」, 2026-11-29 12:30 전후
- 검토자: general-purpose 에이전트에게 `.claude/agents/security-reviewer.md`를 읽고 그 역할과 보고 형식을 따르게 했음. 이 세션은 그 파일을 만들기 전에 시작되어 Agent 도구가 「Agent type 'security-reviewer' not found」를 냈기 때문임
- 1장은 리뷰어의 보고 원문, 2장은 지적 4건(S-2, S-4, S-13, S-15)을 공식 문서로 확인한 web-fetch 에이전트의 보고 원문, 3장은 Q-06(이탈 횟수)에 쓴 MDN 확인 보고 원문임
- 원문은 이 세션의 하위 에이전트 기록에서 마지막 응답을 기계로 뽑아 옮겼음. 원문 안의 제목은 이 파일의 장과 섞이지 않게 2단계 낮췄고(`##` → `####`), 그 밖의 글자는 바꾸지 않았음. 지적마다의 수용 여부는 `docs/DESIGN.md` 11장에 적음

## 1. 보안 리뷰어의 보고 원문

목적에 비추어 된 것: DESIGN.md(커밋 2689fb7, 작업 트리와 차이 없음을 `git diff`로 확인함)를 공고 2장, 3.1.1항, PRD, 설계 답 2장과 대조해 지적 17건(상 1, 중 4, 하 12)을 찾았음. 안 된 것: 코드와 DB가 없어서 재현 명령은 모두 실행하지 않았음. 설계 문서 11장에 수용 여부를 적는 일은 수행 세션이 맡음.

공통 변수(재현 명령에 씀): `SB`=Supabase URL, `K`=publishable 키, `TA`/`TB`=출제자 A/B 토큰, `TP`/`TQ`=응시자 P/Q 토큰, `APP`=배포 주소. 토큰은 `curl -s "$SB/auth/v1/token?grant_type=password" -H "apikey: $K" -H 'Content-Type: application/json' -d '{"email":"<시험 계정>","password":"<시험 비밀번호>"}' | jq -r .access_token`로 얻음. 아래에서 `RPC 함수 '{인자}'`는 `curl -s "$SB/rest/v1/rpc/함수" -H "apikey: $K" -H "Authorization: Bearer $토큰" -H 'Content-Type: application/json' -d '{인자}'`를 줄여 쓴 것임.

#### 지적

**S-1 (상) `qz_save_question`이 남의 대회 문항을 고칠 수 있게 구현될 여지가 있음**
- 공고: 2.2절 1번(자기 대회의 문항만 등록하거나 수정함)
- DESIGN.md: 4.4절 표(178~180줄). 검사하는 것이 「자기 대회」라고만 적혀 있음
- 시나리오: 출제자 A가 자기 대회 id(시작 전)와 출제자 B의 초안 id를 함께 보냄. 함수가 `p_contest_id`의 주인만 검사하고 `update ... where id = p_question_id`로 고치면, B의 초안이 바뀌거나 A의 대회로 옮겨짐. `qz_delete_question`과 `qz_approve_question`도 문항 행에서 대회를 찾지 않고 다른 경로로 주인을 판정하면 같은 문제가 생김. 승인할 때 근거 문장을 다른 대회의 자료와 대조하는 실수도 같은 데서 나옴
- 고칠 방법: 문항 id를 받는 함수 3개는 모두 `qz_questions.contest_id`에서 대회를 찾아 `setter_id = auth.uid()`, `starts_at > now()`를 검사함. `qz_save_question`은 `where id = p_question_id and contest_id = p_contest_id and approved = false`로 고치고, `contest_id` 열은 바꾸지 않음. 이 조건을 4.4절 표에 적음
- 재현(실행하지 않았음): `RPC qz_save_question '{"p_contest_id":"<A의 대회>","p_question_id":"<B의 초안>","p_body":"바뀜","p_choices":["a","b","c","d"],"p_correct":1,"p_criterion":"","p_evidence":"x","p_evidence_source":"x","p_origin":"manual"}'`를 `$TA`로 보냄. 기대 결과는 `막힘`이며, 이어 `$TB`로 `RPC qz_setter_view '{"p_contest_id":"<B의 대회>"}'`를 불러 본문이 그대로인지 확인함

**S-2 (중) 함수 실행 권한이 다시 열리는 경로가 3.3절에 없음**
- 공고: 2.4절, 3.1.1항(허점 점검)
- DESIGN.md: 3.3절 조건 2(48줄), 4.4절(171줄)
- 시나리오: Supabase의 public 스키마에는 기본 권한(default privileges)이 걸려 있어서, 새로 만든 함수에 `anon`과 `authenticated`의 실행 권한이 붙는 것으로 알고 있음(문서로 확인하지 않았음: context7이 인증되지 않아 조회하지 못했음). 그래서 `drop function` 뒤 `create`로 다시 만들거나, 인자를 바꿔 오버로드가 남거나, 도우미 함수(예: `qz_is_owner`, `qz_score`)를 `security definer`로 더하면, 그 함수를 외부인이 `/rest/v1/rpc/`로 부를 수 있음
- 고칠 방법: 조건 2를 「모든 `qz_` 함수(도우미 함수 포함). 다시 만들 때마다 회수를 다시 실행함. 인자를 바꿀 때는 옛 판을 `drop`함」으로 넓힘. 도우미 함수는 `security invoker`로 두거나 실행 권한을 주지 않음. 아래 점검 쿼리를 시험 계획에 넣음
- 재현(실행하지 않았음): SQL `select p.proname, pg_get_function_identity_arguments(p.oid), coalesce(r.rolname,'PUBLIC') from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl, acldefault('f',p.proowner))) a left join pg_roles r on r.oid=a.grantee where n.nspname='public' and p.proname like 'qz\_%' and a.privilege_type='EXECUTE' and coalesce(r.rolname,'PUBLIC') in ('PUBLIC','anon','authenticated');`의 결과가 4.4절 표와 같은지 판정함. 함수마다 `curl -s "$SB/rest/v1/rpc/qz_setter_view" -H "apikey: $K" -H 'Content-Type: application/json' -d '{"p_contest_id":"<id>"}'`(토큰 없음)를 보내 거절되는지 확인함

**S-3 (중) AI 초안 경로가 권한을 확인하기 전에 OpenRouter를 부름**
- 공고: 2.7.1항(키), 3.1.1항(대량 요청 같은 일반 보안 수칙), 2.5절 2번
- DESIGN.md: 3.4절(62줄), 6.3절(239~241줄)
- 시나리오: 흐름이 「OpenRouter 호출 → `qz_save_question`」이므로, 대회 주인이 맞는지는 OpenRouter를 부른 뒤에야 판정됨. 응시자나 로그인하지 않은 사람이 남의 대회 id로 이 경로에 POST를 반복하면, 무료 모델의 한도가 바닥나고(유료 크레딧이 있으면 비용이 나감) 출제자의 초안이 「실패」가 됨. 자료 본문의 길이 한도도 경로에 정해져 있지 않음. 덧붙여, 사용자의 토큰으로는 `qz_sources`를 읽을 수 없으므로(4.3절) 자료를 어디서 가져오는지가 설계에 빠져 있음
- 고칠 방법: 경로의 첫 단계에서 로그인을 확인하고, `qz_setter_view(id)`(또는 시작 전 여부까지 돌려주는 검사 함수)로 주인 여부와 시작 전 여부를 확인한 뒤, DB의 자료를 써서 OpenRouter를 부름. 사용자마다 호출 간격 제한(예: `qz_ai_calls` 테이블에 마지막 호출 시각을 둠)과 자료 길이 20,000자 상한을 둠. 상류(OpenRouter)의 오류 본문은 그대로 넘기지 않고 「실패: <요약>」으로 바꿈
- 재현(실행하지 않았음): `for i in $(seq 5); do curl -s -X POST "$APP/api/contests/<남의 대회 id>/ai-draft" -H 'Content-Type: application/json' -d '{"source":"시험"}' -o /dev/null -w '%{http_code}\n'; done`(쿠키 없음, 본문의 꼴은 구현에 맞춤)을 보낸 뒤, OpenRouter Activity의 호출 수가 늘지 않았는지 확인함

**S-4 (중) 정답이 든 출제자 화면이 캐시되면 다른 사람에게 갈 수 있음**
- 공고: 2.3절 1번
- DESIGN.md: 3.1절(30줄), 6.1절(222줄: 역할마다 요소가 다른 대회 화면 1개)
- 시나리오: 대회 화면 1개가 역할에 따라 다르게 그려짐. 이 페이지나 그 데이터가 Next.js 데이터 캐시, 전체 경로 캐시, Vercel CDN에 공유 캐시로 남으면, 출제자에게 그린 결과(정답 포함 RSC 페이로드)가 응시자나 외부인에게 갈 수 있음. 판에 따라 기본 캐시 동작이 다름(문서로 확인하지 않았음)
- 고칠 방법: 사용자에 따라 내용이 다른 페이지(`/contests/[id]`, `/attempt`, `/my`)에는 `export const dynamic = 'force-dynamic'`을 두고, 응답이 `Cache-Control: private, no-store`인지 확인함. 구현 전에 Context7로 지금 판의 캐시 기본값을 확인함
- 재현(실행하지 않았음): 출제자로 대회 화면을 연 뒤 `curl -sI "$APP/contests/<id>" | grep -i -E 'cache-control|x-vercel-cache'`와 `curl -s "$APP/contests/<id>" | grep -c '<그 대회 정답 선택지의 글>'`(쿠키 없음)을 실행함. 기대 결과는 `private`/`no-store`와 0임

**S-5 (중) 승인 조건 4개의 빈 값과 같은 값을 판정하는 방식이 정해져 있지 않음**
- 공고: 2.5절 3번
- DESIGN.md: 4.4절(180줄), 5장 Q-07(204줄), 4.2절(143줄)
- 시나리오:
  - 근거 문장이 `"   "`이면 공백을 정규화한 결과가 빈 문자열이 됨. 빈 문자열은 어느 자료에서나 부분 문자열이므로 일치 검사를 통과함. 판단 기준과 출처도 공백만으로 채울 수 있음
  - 선택지 `"A"`와 `"A "`는 다른 값으로 판정됨. `{a,b,c,NULL}`처럼 NULL이 든 배열, `{{a},{b},{c},{d}}`처럼 2차원 배열도 `array_length(choices,1)=4`를 통과함
  - 맥에서 붙여 넣은 NFD 한글이나 폭 없는 공백(U+200B)이 들어간 「가장」은 최상급 표현 검사에서 빠지고, 근거 문장 대조에서도 잘못 판정됨
- 고칠 방법: 판정 전에 `normalize(x, NFC)`를 적용하고, 형식 문자를 지우고, 공백을 정규화하고, `trim`함. 그다음 「길이 > 0」을 먼저 검사한 뒤 부분 문자열을 대조함. 선택지는 정규화한 값으로 `count(distinct) = 4`를 검사하고, 제약에 `array_ndims(choices) = 1`과 `array_position(choices, null) is null`을 더함
- 재현(실행하지 않았음): `$TA`로 `qz_save_question`에 `"p_evidence":"   "`(나머지는 정상 값)를 넣어 초안을 저장한 뒤 `RPC qz_approve_question '{"p_question_id":"<그 초안>"}'`를 보냄. 기대 결과는 `막힘`임. 선택지 `["A","A ","B","C"]`, 본문 `"가\u200b장 큰"`으로도 같은 시험을 함

**S-6 (하) 승인한 뒤 자료를 바꾸면 근거 문장이 자료에 없게 됨**
- 공고: 2.5절 3번(근거 문장은 자료에서 그대로 따옴)
- DESIGN.md: 4.4절 `qz_save_source`(177줄)
- 시나리오: 출제자가 자료로 승인을 받은 뒤, 시작 전에 `qz_save_source`로 자료를 바꿈. 그러면 승인한 문항의 근거 문장이 자료에 없는 상태가 됨. 자료는 출제자가 정하는 값이라 피해는 작지만, DB 안에서 근거와 자료가 어긋남
- 고칠 방법: `qz_save_source`가 승인한 문항의 근거 문장이 모두 새 자료에 있는지 검사하고, 없으면 `막힘`을 냄
- 재현(실행하지 않았음): 문항을 승인한 뒤 `RPC qz_save_source '{"p_contest_id":"<id>","p_body":"전혀 다른 글"}'`를 `$TA`로 보냄. 기대 결과는 `막힘`임

**S-7 (하) `qz_get_attempt`가 섞기 전 번호를 돌려줌: 정답은 드러나지 않으나 섞기의 효과가 줄어듦**
- 공고: 2.2절 7번, 2.3절 1번
- DESIGN.md: 4.4절(183줄), 4.2절(148줄)
- 판단: `correct_choice`를 돌려주지 않으므로, 섞기 전 번호만으로는 정답을 알 수 없음(정답이 새는 것은 아님). 다만 응시자끼리 「원래 3번」이라고 주고받으면 섞은 순서와 관계없이 답을 맞출 수 있음. 선택지의 글로도 주고받을 수 있으므로 효과는 작음
- 고칠 방법(선택): 화면에는 보이는 위치(1~4)만 보내고, `qz_save_response`가 `question_order`로 섞기 전 번호로 바꿈. 바꾸지 않으면 이 한계를 10장에 적음
- 재현(실행하지 않았음): `RPC qz_get_attempt '{"p_contest_id":"<id>"}'`를 `$TP`와 `$TQ`로 각각 보내고, 결과에 `correct` 같은 키가 없는지와 원래 번호가 같은지 확인함

**S-8 (하) 시각 경계와 동시 요청**
- 공고: 2.2절 3번, 2.2절 5번
- DESIGN.md: 4.4절(176~182줄), 6.2절(233줄)
- 시나리오:
  - 「시작~종료 사이」에서 양 끝을 포함하는지가 정해져 있지 않음
  - `now()`는 트랜잭션이 시작한 시각이므로, `starts_at` 직전에 시작한 삭제가 직후에 시작한 `qz_start_attempt`보다 늦게 커밋되면, 응시가 이미 없어진 문항을 가리킬 수 있음
  - `p_starts_at`이 `timestamptz` 인자이므로, RPC로 오프셋 없는 값을 직접 보내면 DB 세션의 시간대(UTC)로 읽혀 9시간이 어긋남
- 고칠 방법: 조건을 `starts_at <= now() and now() < ends_at`로 명시함. 편집 함수 5개와 `qz_start_attempt`가 `select ... from qz_contests ... for update`로 대회 행을 잠그게 함. 시각 인자는 `text`로 받아 DB에서도 6.2절과 같은 규칙(오프셋이 없으면 +09:00)으로 바꾸거나, 오프셋이 없는 값을 거절함
- 재현(실행하지 않았음): `RPC qz_create_contest '{"p_title":"t","p_starts_at":"2026-12-15T09:00","p_ends_at":"2026-12-15T09:10","p_source":"s"}'`를 `$TA`로 보낸 뒤, 저장된 `starts_at`이 `2026-12-15 00:00:00+00`인지 확인함. 동시 요청은 `starts_at` 1초 전부터 삭제와 응시 시작을 `&`로 반복해 보낸 뒤 `question_order`와 문항을 대조함

**S-9 (하) `qz_record_leave`의 1초 중복 제거가 동시 요청에서 깨질 수 있음**
- 공고: 2.2절 8번
- DESIGN.md: 4.4절(185줄), 6.4절(249줄)
- 판단: 남의 응시에 횟수를 더하는 경로는 `auth.uid()` 검사로 막힘. 자기 횟수를 부풀리는 것은 점수와 관계없으므로 해가 없음. 다만 「읽고 비교한 뒤 쓰기」로 구현하면 동시에 보낸 요청 2개가 모두 셈에 들어감
- 고칠 방법: `update ... set leave_count = leave_count + 1, last_leave_at = now() where id = p_attempt_id and player_id = auth.uid() and submitted_at is null and (last_leave_at is null or last_leave_at < now() - interval '1 second') returning leave_count`처럼 문장 1개로 처리함
- 재현(실행하지 않았음): `for i in $(seq 20); do curl -s -X POST "$SB/rest/v1/rpc/qz_record_leave" -H "apikey: $K" -H "Authorization: Bearer $TP" -H 'Content-Type: application/json' -d '{"p_attempt_id":"<P의 응시>"}' & done; wait`를 실행한 뒤 `leave_count`가 1만 늘었는지 확인함. `$TQ`로 같은 요청을 보내 `막힘`이 나오는지도 확인함

**S-10 (하) 두 번째 벽(트리거)이 답안과 문항에는 없음**
- 공고: 2.2절 3번, 2.3절 5번
- DESIGN.md: 4.3절(166~167줄)
- 시나리오: 함수에 조건이 하나 빠지거나 관리자 화면에서 실수하면, 제출한 응시의 `qz_responses`, 시작한 대회의 `qz_questions`, 응시의 `started_at`과 `question_order`가 바뀔 수 있음
- 고칠 방법: `qz_responses_lock_after_submit`(응시를 제출했으면 쓰기를 거절함), `qz_questions_lock_after_start`(시작 뒤의 쓰기와 승인한 행의 내용 수정을 거절함)를 더하고, `qz_attempts_lock_result`에 `started_at`과 `question_order`를 더함
- 재현(실행하지 않았음): SQL 편집기에서 `update public.qz_responses set choice = 1 where attempt_id = '<제출한 응시>';`를 실행해 거절되는지 확인함

**S-11 (하) 표시 이름에 이메일을 넣으면 순위표에 이메일이 보임**
- 공고: 2.3절 4번(순위표에 이메일을 보이지 않음)
- DESIGN.md: 4.2절(140줄), 4.4절 `qz_choose_role`(175줄)
- 시나리오: 깃허브로 가입한 사용자가 표시 이름을 `someone@example.com`으로 정하면 순위표에 이메일이 그대로 보임. 공백만으로 된 이름도 막지 않음
- 고칠 방법: `display_name`에 `@`를 넣지 못하게 하고 `btrim(display_name) <> ''`를 검사함(CHECK 제약과 함수 모두)
- 재현(실행하지 않았음): 새 계정으로 `RPC qz_choose_role '{"p_role":"player","p_display_name":"a@b.com"}'`를 보냄. 기대 결과는 `막힘`임

**S-12 (하) 함께 쓰는 프로젝트의 익명 로그인과 공개 가입**
- 공고: 2.7.1항(깃허브 로그인과 채점용 로그인), 2.1절
- DESIGN.md: 2장 제약(23줄), 10장(468~471줄)
- 시나리오: Auth 설정은 다른 앱과 함께 쓰므로, 익명 로그인이 켜져 있으면 `/auth/v1/signup`(빈 본문)으로 받은 토큰이 `authenticated`가 되어 `qz_choose_role`을 부를 수 있음. 이메일 가입이 열려 있으면 계정을 얼마든지 만들 수 있고, 계정마다 받는 점수로 정답을 짐작할 수 있음. 프로젝트 설정은 `qz_` 밖이므로 바꾸자고 하지 않음
- 고칠 방법: `authenticated` 함수의 첫머리에서 `coalesce((auth.jwt()->>'is_anonymous')::boolean, false) = false`를 검사함. 여러 계정으로 점수를 받아 정답을 짐작하는 것은 10장 「막을 수 없는 것」에 적음
- 재현(실행하지 않았음): `curl -s -X POST "$SB/auth/v1/signup" -H "apikey: $K" -H 'Content-Type: application/json' -d '{}'`로 받은 토큰으로 `qz_choose_role`을 부름. 기대 결과는 가입이 거절되거나 함수가 `막힘`을 내는 것임

**S-13 (하) `/auth/callback`의 이동 주소와 서버의 로그인 판정**
- 공고: 2.6.2항(인증 뒤 이 앱의 배포 주소로 복귀함), 3.1.1항
- DESIGN.md: 3.4절(59줄), 6.5절(260줄)
- 시나리오: 흔한 예제처럼 `next` 인자를 그대로 `redirect`하면, `?next=//evil.example`이나 `https://evil.example`로 다른 사이트에 보낼 수 있음(열린 리디렉션)
- 고칠 방법: `next`는 `/`로 시작하고 `//`나 `/\`로 시작하지 않는 경로만 받고, 나머지는 `/`로 보냄. 서버의 로그인 판정에는 `getSession()` 대신 토큰을 검증하는 `getUser()`(또는 `getClaims()`)를 씀(Context7로 확인할 것)
- 재현(실행하지 않았음): `curl -sI "$APP/auth/callback?code=x&next=//evil.example" | grep -i location`을 실행함. 기대 결과는 `Location`이 `$APP`의 경로인 것임

**S-14 (하) 오류 메시지를 그대로 보이는 것과 입력 길이**
- 공고: 3.1.1항(일반 보안 수칙)
- DESIGN.md: 4.4절(171줄: 메시지를 `result`에 그대로 보임), 4.2절(143줄), 6.2절(233줄)
- 시나리오: `막힘:`으로 시작하지 않는 Postgres 오류(CHECK 제약 이름, 열 이름, 형 변환 오류)도 `result`에 그대로 나감. `qz_questions`의 본문, 선택지, 기준, 근거, 출처에는 길이 상한이 없음. `2026-02-30T09:00`은 6.2절의 정규식을 통과함
- 고칠 방법: `막힘:`으로 시작하는 메시지만 넘기고, 나머지는 「막힘: 입력을 확인하십시오」로 바꾸고 서버 로그에만 남김. 문항의 글 열마다 길이 CHECK를 둠. 날짜는 형식과 함께 실제로 있는 날인지도 검사함
- 재현(실행하지 않았음): `qz_save_question`에 선택지 5개를 보내 응답에 제약 이름이 보이지 않는지 확인함. 본문 100만 자를 보내 거절되는지 확인함

**S-15 (하) 경로 처리기의 출처 확인과 보안 헤더**
- 공고: 3.1.1항(일반 보안 수칙)
- DESIGN.md: 3.4절(61~62줄)
- 시나리오: 서버 액션은 Next.js가 Origin을 확인하지만, 경로 처리기(`leave`, `ai-draft`)는 직접 확인해야 하는 것으로 알고 있음(문서로 확인하지 않았음). 다른 사이트가 iframe으로 앱을 띄워 `submit-answers`나 `question-approve`를 누르게 하는 클릭재킹도 막는 장치가 없음
- 고칠 방법: 두 경로에서 `Origin`이 `$APP`이 아니면 403을 돌려줌. `next.config`의 headers에 `Content-Security-Policy: frame-ancestors 'none'`과 `X-Content-Type-Options: nosniff`를 둠. 사용자가 넣은 글(AI 초안 포함)은 `dangerouslySetInnerHTML`로 그리지 않음
- 재현(실행하지 않았음): `curl -s -X POST "$APP/api/attempts/<id>/leave" -H 'Origin: https://evil.example' -H "Cookie: <P의 쿠키>" -w '%{http_code}'`를 보냄. 기대 결과는 403임. `curl -sI "$APP" | grep -i frame-ancestors`도 실행함

**S-16 (하) `qz_contests`를 누구나 읽게 한 것의 위험**
- 공고: 2.1절(외부인은 대회 목록, 대회 화면, 순위표만 봄)
- DESIGN.md: 4.3절(158줄, 165줄)
- 판단: 지금 열에는 정답과 답안이 없으므로 규칙 위반은 아님. 다만 표 단위 `select` 권한이므로 나중에 이 테이블에 열을 더하면(예: 자료나 설정) 그 열도 바로 외부인에게 열림. `setter_id`(auth 사용자 번호)도 화면에 필요하지 않은데 열려 있음
- 고칠 방법: `anon`에는 `grant select (id, title, starts_at, ends_at)`로 열 단위 권한만 줌. 「내 대회」 판정은 함수나 `authenticated`의 권한으로 함
- 재현(실행하지 않았음): `curl -s "$SB/rest/v1/qz_contests?select=*" -H "apikey: $K"`의 결과에 `setter_id`가 없는지 확인함

**S-17 (하) 저장소 점검에 대비한 것: `schema.sql`의 범위와 계정 스크립트**
- 공고: 2.7.2항, 3.1.1항(저장소 점검), 2.7.1항
- DESIGN.md: 1장(11줄), 3.4절(63줄)
- 판단: 규칙을 지키는 곳이 함수와 트리거인데, `db/schema.sql`에 「테이블, 제약, 정책」만 내보내면 저장소를 점검하는 사람이 막는 장치를 확인할 수 없음. 저장소는 12/15에 공개되므로(PRD 321줄), `scripts/seed-grading-accounts`에 비밀번호가 들어가면 안 됨
- 고칠 방법: `schema.sql`에 함수, 트리거, 권한(`grant`/`revoke`)을 함께 내보냄. 계정 스크립트는 비밀번호를 무시 목록에 든 파일(`*쪽지용*.csv`나 `.env.local`)에서 읽고, 출력하지 않음
- 재현(실행하지 않았음): `git grep -n -i -E 'password|sb_secret|service_role' -- scripts db`와 `grep -c 'create or replace function' db/schema.sql`을 실행함

#### 지적 없음으로 판정한 항목(설계 문서를 읽고 판정함)

- 역할을 두 번 정하거나 남의 프로필을 만드는 것: `qz_choose_role`이 `auth.uid()`만 쓰고, PK와 수정 권한 없음과 `qz_profiles_lock_role`이 막음
- 남의 attempt_id로 `qz_save_response`, `qz_submit_attempt`, `qz_record_leave`를 부르는 것: 모두 「자기 응시」를 검사함. `qz_get_attempt`와 `qz_my_answers`는 `auth.uid()`로 응시를 찾음
- 다른 대회의 question_id로 답을 저장하는 것: 「그 응시의 문항」을 검사함. 이미 있는 응시: `unique (contest_id, player_id)`가 막음
- 승인 뒤 수정과 시작 뒤 편집: 「초안만」과 함수 5개의 `starts_at > now()`가 막음. 시각을 고치는 함수는 없음
- 5분 제한, 지각 0점, 종료 뒤 제출, 정답 공개 시각: 모두 DB의 `now()`로 판정하며, 식이 공고 2.2절 5번과 2.3절 1번과 같음. 화면 경로의 한국 시각 해석(6.2절)은 공고 2.6.10항의 두 형식을 모두 다룸
- 직접 REST 요청: `qz_sources`, `qz_questions`, `qz_attempts`, `qz_responses`에는 권한과 정책이 없음. pg_graphql도 같은 권한을 따름(확인하지 않았음)
- 정답 숨김: `qz_get_attempt`에는 정답이 없고, `qz_my_answers`는 공개 뒤에만 정답을 돌려주고, `qz_leaderboard`는 이메일과 사용자 번호를 돌려주지 않음. `qz_setter_view`는 자기 대회만 다룸. AI 경로는 S-3과 S-4를 고치는 것을 조건으로 함
- 점수 조작: 점수는 `qz_submit_attempt`만 DB에서 계산하며, 제출 뒤에는 트리거가 막음
- 비밀 값: `.gitignore`에 `.env*`, `*쪽지용*.csv`, `docs/착수계획/`이 들어 있고, 이 파일들이 커밋된 적이 없음(`git log --all --name-only`와 `git check-ignore`로 확인함). 실행 중인 앱은 비밀 키를 쓰지 않고, OpenRouter 키는 서버 환경 변수에만 둠
- 공고 2장과의 대조(빠진 규칙): 2.1절~2.5절, 2.7.1항의 규칙마다 막는 곳이 설계에 있음. 다만 S-11(2.3절 4번의 이메일)과 S-5(2.5절 3번의 판정 방식)는 보완해야 함

참고: CLAUDE.md 10장에 따라 context7을 불러야 했으나, 인증이 필요해 부르지 못했음(`/mcp`에서 인증해야 쓸 수 있음). 그래서 S-2의 Supabase 기본 권한, S-4의 Next.js 캐시, S-13의 `getUser()`, S-15의 서버 액션 Origin 확인은 문서로 확인하지 않은 내용이며, 구현 전에 확인해야 함. 파일은 만들거나 고치지 않았고, Supabase와 외부 서비스에도 접속하지 않았음. `docs/기말_교수_쪽지용.csv`는 무시 목록에 들어 있는지 확인하려고 첫 줄(열 이름)만 읽었음.

## 2. 지적 4건의 공식 문서 확인(web-fetch 에이전트) 원문

#### 요약

네 질문 모두 공식 문서를 읽었고 페이지는 모두 정상 로드됐습니다(HTTP 200). 일부 답은 페이지에 직접 명시되지 않아 "페이지에 없음"으로 표시했습니다. Supabase functions 페이지에는 "AI 에이전트 참고"라는 문구가 들어 있었는데, 페이지 내용으로 취급해 따르지 않았습니다.

---

#### Q1. Supabase: 함수 기본 실행 권한과 SECURITY DEFINER 권장사항

**읽은 URL**
- https://supabase.com/docs/guides/database/functions (로드됨, 200)
- https://supabase.com/docs/guides/database/postgres/row-level-security (로드됨, 200)
- https://supabase.com/docs/guides/api/securing-your-api (로드됨, 200, "securing your API" 페이지 링크 확인)

**답**
- **기본 권한: 부여됨.** functions 페이지는 기본적으로 모든 role이 데이터베이스 함수를 실행할 수 있다고 설명합니다. securing-your-api 페이지의 기본 권한 표에 따르면, 기존 프로젝트에서 `public` 스키마에 새로 만든 함수는 `anon`, `authenticated`, `service_role`에 `execute`가 부여됩니다. 또 Postgres 전역 기본값으로 `PUBLIC`에도 `execute`가 주어지며, 스키마 단위 revoke로는 제거되지 않는다고 합니다. 이 기본값은 프로젝트 생성 시점과 Data API 설정에 따라 다를 수 있고, Supabase가 플랫폼 기본값을 자동 부여 해제 방향으로 바꾸는 중이라고 적혀 있습니다.
- **기본값 해제 방법(securing-your-api, "Revoke default privileges"):** `alter default privileges for role postgres revoke execute on functions from public;`처럼 전역 기본값을 취소하고, `in schema public`으로 `anon`, `authenticated`, `service_role`의 함수 권한도 취소하라고 안내합니다.
- **SECURITY DEFINER 권장사항:**
  - functions 페이지는 `security invoker`를 권장하며 이것이 기본값이라고 합니다. definer를 쓸 때는 `search_path`를 반드시 설정해야 합니다.
  - RLS 페이지는 definer 함수마다 `set search_path = ''`를 두고, 본문의 모든 이름을 스키마로 한정(예: `public.table`)하라고 합니다.
  - 실행 권한을 좁히라고 합니다. `PUBLIC`과 `anon` 등에서 `execute`를 revoke한 뒤 필요한 role에만 grant합니다(functions 페이지의 "Function privileges").
  - execute grant는 반환 행을 제한하지 않으므로, definer 함수 본문에서 사용자 소유 여부를 직접 확인하라고 합니다(functions 페이지).
  - definer 함수를 API에 노출된 스키마에 두지 말라고 합니다(RLS 페이지). RLS 헬퍼는 `private` 같은 비노출 스키마에 두는 예시가 나옵니다.
  - securing-your-api 페이지는 `revoke execute on functions from public`을 적용하면 RLS 정책이 쓰는 헬퍼 함수에도 영향이 가므로, 해당 함수에 `execute`를 다시 grant해야 한다고 경고합니다.

---

#### Q2. Next.js App Router: 쿠키 읽는 페이지의 동적 렌더링과 캐시 기본값

**읽은 URL**
- https://nextjs.org/docs/app/guides/caching (로드됨, 200). 메타데이터상 실제 내용은 "Caching and Revalidating (Previous Model)" 페이지이며, 최종 수정일 2026-08-18입니다. Cache Components를 쓰지 않는 프로젝트를 대상으로 합니다. 리다이렉트가 없었으므로 대체 URL은 읽지 않았습니다.
- https://nextjs.org/docs/app/api-reference/file-conventions/route-segment-config (로드됨, 200, 최종 수정일 2026-10-01)

**답**
- **쿠키를 읽는 페이지가 요청마다 동적 렌더링되고 Full Route Cache에 저장되지 않는지:** 페이지에 직접 명시되어 있지 않습니다. 간접적으로만 나옵니다. fetchCache 설명에 "요청 시점 API(Request-time API) 뒤에서 발견된 fetch는 매 요청마다 실행된다"는 내용이 있고, `force-static`은 `cookies`와 `headers()`를 빈 값으로 만든다고 설명합니다. Full Route Cache 동작 자체에 대한 설명은 이 두 페이지에 없습니다.
- **fetch 기본 캐시 동작:** 기본적으로 `fetch` 요청은 캐시되지 않는다고 나옵니다. `cache: 'force-cache'`를 지정하면 캐시됩니다. 라우트 수준 `revalidate`의 기본값은 `false`이며, 이는 `force-cache`로 지정되었거나 요청 시점 API 이전에 발견된 fetch를 캐시하는 휴리스틱입니다.
- **`export const dynamic = 'force-dynamic'`:** 라우트를 요청마다 동적으로 렌더링합니다. 페이지는 이것이 레이아웃·페이지의 모든 `fetch`를 `{ cache: 'no-store', next: { revalidate: 0 } }`로 설정하는 것과 같고, `fetchCache = 'force-no-store'`와도 같다고 설명합니다. 허용 값은 `'auto' | 'force-dynamic' | 'error' | 'force-static'`입니다.
- **주의(route-segment-config 페이지):** v16.0.0부터 Cache Components가 켜지면 `dynamic`, `dynamicParams`, `revalidate`, `fetchCache`가 제거된다고 나옵니다. 현재 버전에서 Cache Components를 쓰는지 확인해야 합니다. 이 페이지 표에는 `dynamic` 옵션이 나열되어 있지 않습니다.

---

#### Q3. Supabase SSR: 서버 코드에서 getUser/getClaims와 getSession 중 무엇을 쓸지

**읽은 URL**
- https://supabase.com/docs/guides/auth/server-side/nextjs (로드됨, 200)

**답**
- 서버 코드에서 사용자를 신뢰하려면 `getSession()`이 아니라 `getClaims()`를 써야 합니다.
- **이유:** 페이지는 쿠키의 세션을 누구나 위조할 수 있다고 경고합니다. `getSession()`은 쿠키에서 세션을 읽을 뿐 재검증하지 않으므로, Proxy 같은 서버 코드에서 신뢰하면 다른 사용자의 페이지가 렌더링될 수 있습니다. 페이지는 "Never trust getSession() inside server code"라는 취지로 설명합니다.
- **`getClaims()`의 동작:** 호출할 때마다 토큰 서명을 검증합니다. 비대칭 서명 키 프로젝트(신규 프로젝트 기본값)에서는 캐시된 공개키(JWKS)로 로컬 검증하고, 대칭 키를 쓰는 프로젝트에서는 Auth 서버를 호출해 검증합니다. 토큰이 곧 만료되면 세션을 갱신한 뒤 검증합니다.
- **역할 구분(Choosing an auth method 섹션):** 페이지와 Proxy 예제에서는 `getClaims()`로 페이지와 사용자 데이터를 보호하라고 합니다. `getUser()`는 최신 사용자 레코드가 필요할 때 Auth 서버를 호출합니다. `getSession()`은 액세스·리프레시 토큰이 직접 필요할 때만 쓰고, 그 안의 user 객체로 권한을 판단하지 말라고 합니다.

---

#### Q4. Next.js: Server Actions의 Origin/Host 검사와 Route Handlers

**읽은 URL**
- https://nextjs.org/docs/app/guides/data-security (로드됨, 200, 최종 수정일 2026-11-18)
- https://nextjs.org/docs/app/api-reference/config/next-config-js/serverActions (로드됨, 200, 최종 수정일 2026-11-18)

**답**
- **Server Actions의 CSRF 방어: 있음.** data-security 페이지는 Server Actions가 `Origin` 헤더를 `Host` 헤더(또는 `X-Forwarded-Host`)와 비교하며, 일치하지 않으면 요청을 중단한다고 설명합니다. 따라서 Server Actions는 해당 페이지를 호스팅하는 같은 호스트에서만 호출할 수 있습니다. 보조 방어로, Server Actions는 POST만 허용되고 SameSite 쿠키가 기본이라고 설명합니다.
- **serverActions 설정 페이지:** `experimental.serverActions.allowedOrigins`에 신뢰할 추가 호스트를 적을 수 있다고 합니다. 이 검사는 개발 환경뿐 아니라 프로덕션에도 적용되고, `Origin` 헤더가 없는 요청은 이 비교를 건너뛴다고 나옵니다.
- **Route Handlers: 같은 보호가 자동 적용되는지는 두 페이지에 없습니다.** 확인한 두 페이지 어디에도 Route Handlers에 Origin/Host 검사가 적용된다는 내용이나 적용되지 않는다는 내용이 없습니다. data-security 페이지는 `proxy.ts`와 `route.ts`를 "많은 권한을 가지므로 감사에서 추가로 봐야 한다"고만 언급합니다. 따라서 Route Handlers를 CSRF로부터 보호해야 한다면 직접 검사하거나 다른 방어를 구현해야 한다고 판단하는 편이 안전합니다. 이 결론은 문서에 근거한 것이 아니라 문서에 명시가 없다는 사실에 근거합니다.

## 3. Q-06 이탈 이벤트의 MDN 확인(web-fetch 에이전트) 원문

세 페이지 모두 정상적으로 열렸습니다(HTTP 200 OK).
- https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event
- https://developer.mozilla.org/en-US/docs/Web/API/Window/blur_event
- https://developer.mozilla.org/en-US/docs/Web/API/Navigator/sendBeacon

**(a) visibilitychange는 언제 발생하나요?**
문서에 따르면 문서의 가시성 상태(visibilityState)가 바뀔 때 발생합니다. 브라우저 탭을 전환할 때, 새 페이지로 이동할 때, 브라우저를 최소화하거나 닫을 때, 모바일에서 다른 앱으로 전환할 때가 예시로 나옵니다. 상태가 hidden으로 바뀔 때는 페이지가 안정적으로 관찰할 수 있는 마지막 이벤트이므로 세션 종료로 간주하라고 권장합니다. 탭은 보인 채 다른 데스크톱 앱으로 포커스만 옮기는 경우는 페이지에 없음입니다.

**(b) window blur는 언제 발생하나요?**
창이 포커스를 잃을 때 발생합니다. 예시는 사용자가 페이지에서 주소창으로 포커스를 옮기는 경우입니다. iframe으로 포커스가 이동할 때 발생하는지, 개발자 도구(devtools)로 포커스가 갈 때 발생하는지는 페이지에 없음입니다. visibilitychange와의 순서에 대한 설명도 페이지에 없음입니다.

**(c) 탭을 전환하면 blur와 visibilitychange(hidden)가 둘 다 발생하나요?**
visibilitychange(hidden)은 탭 전환 시 발생한다고 명시되어 있습니다. 반면 blur 페이지에는 탭 전환 이야기가 없어서, 탭 전환 시 blur가 함께 발생하는지는 페이지에 없음입니다. 두 이벤트의 발생 순서도 페이지에 없음입니다.

**(d) sendBeacon은 페이지가 숨겨질 때도 동작하나요? 제한은 무엇인가요?**
- 동작 여부: 문서는 visibilitychange에서 hidden일 때 sendBeacon을 호출하는 방식을 "가장 신뢰할 수 있는" 방법으로 소개하고 예제도 그렇게 씁니다. 다만 hidden 상태에서 동작한다고 명시적으로 보장하는 문장은 찾지 못했습니다. 반면 unload, beforeunload, pagehide는 모바일 등에서 발생하지 않을 수 있어 신뢰하기 어렵다고 설명합니다.
- 메서드: HTTP POST만 사용합니다. 다른 메서드나 요청 속성 변경, 서버 응답 확인이 필요하면 keepalive를 true로 설정한 fetch()를 쓰라고 안내합니다.
- 크기: 대기열에 쌓인 전체 데이터는 64 KiB(65,536바이트)로 제한됩니다. 더 큰 데이터는 fetch()를 사용하라고 합니다.
- 기타: 전송은 비동기로 이루어지며 unload나 다음 페이지 이동을 지연시키지 않습니다. 반환값은 브라우저가 전송을 대기열에 넣었으면 true, 아니면 false입니다. 데이터 타입으로는 ArrayBuffer, TypedArray, DataView, Blob, 문자열, 객체, FormData, URLSearchParams를 쓸 수 있습니다.
