-- 2026-11-30 19:15 KST
-- 6단계(시험 실행)의 점검 쿼리. 시험 계획(docs/2_단계문서/5_시험계획.md)의 「점검 쿼리」 가운데 실행 기록이 없는 부분을 모았음
-- 다루는 객체: qz_ 테이블과 함수, auth.users(읽기만, 이메일은 조건에만 쓰고 출력하지 않음)
-- 실행하는 때: scripts/check-rules-2.mjs와 tests/e2e/stage6-*.spec.ts를 실행한 뒤(대회를 이름의 꼴로 찾음)
--
-- 1부(읽기만 함): 문장 1개이며 결과는 (시험, 항목, 값, 기대)의 행임. 그대로 붙여 넣어 실행함
-- 2부(쓰기를 시도하고 되돌림): 1부와 따로, 2부 전체(do 블록과 마지막 select)를 한 번에 실행함. 문장마다 안쪽 블록에서
--   실행한 뒤 그 블록을 예외로 되돌리므로 거절되지 않은 쓰기도 남지 않음. 테이블을 만들지 않고, 결과는 세션 변수
--   qz.check_results에 담아 마지막 select가 행으로 돌려줌
-- 대회를 찾는 법: scripts/check-rules-2.mjs가 만든 대회는 이름이 '[시험용] 시험2-<종류>-<시각>'이며 종류마다 가장 새 것을 씀

-- ===== 1부: 읽기 =====
with k as (
  select distinct on (split_part(title, '-', 2)) split_part(title, '-', 2) as kind, id, title, starts_at, ends_at
    from public.qz_contests where title like '[시험용] 시험2-%'
   order by split_part(title, '-', 2), created_at desc
), basic as (
  select id, title from public.qz_contests where title like '[시험용] 시험-기본-%' order by created_at desc limit 1
), fixed as (
  select id, title, starts_at, ends_at from public.qz_contests where title like '[시험용] 시험-시각-%' order by created_at desc limit 1
), att as (
  select k.kind, p.display_name, a.*, k.ends_at as contest_ends
    from public.qz_attempts a join k on k.id = a.contest_id join public.qz_profiles p on p.user_id = a.player_id
), rows(test, item, value, expected) as (
  select 'T-09', p.display_name, p.role || ', 확인 메일 ' || case when u.email_confirmed_at is not null then '필요 없음' else '확인 전' end,
         '출제자1·2는 setter, 응시자1·2·3은 player, 5행'
    from auth.users u join public.qz_profiles p on p.user_id = u.id where u.email like 'haewoong150+%@gmail.com'
  union all
  select 'T-13', case u.email when 'qz-test-n1@example.com' then 'N1' else 'N2' end, coalesce(p.role || ' ' || p.display_name, '프로필 없음'),
         'N1은 프로필 없음. N2는 RUN_ROLE_ONCE=1의 실행 전에는 프로필 없음, 뒤에는 player 시험응시자'
    from auth.users u left join public.qz_profiles p on p.user_id = u.id where u.email in ('qz-test-n1@example.com', 'qz-test-n2@example.com')
  union all
  select 'T-08', 'origin이 ai인 문항 수', count(*)::text, '1개 이상(배포 앱에서 ai-draft로 생긴 초안)' from public.qz_questions where origin = 'ai'
  union all
  select 'T-48, T-64, T-125', p.display_name || '의 qz_ai_calls', c.day::text || ', day_count ' || c.day_count || ', 마지막 ' || to_char(c.last_called_at at time zone 'Asia/Seoul', 'HH24:MI:SS'),
         '시험의 앞뒤로 실행해 비교함: T-48은 출제자1이 1만 늘고, T-64와 T-125는 그대로'
    from public.qz_ai_calls c join public.qz_profiles p on p.user_id = c.user_id
  union all
  select 'T-28', '응시자1의 문항20 대회 응시 수', count(*)::text, '1' from att where kind = '문항20' and display_name = '응시자1'
  union all
  select 'T-30', display_name || '의 진행 대회 응시', '시작 ' || to_char(started_at at time zone 'Asia/Seoul', 'HH24:MI:SS') || ', 응시 수 ' || count(*) over (partition by player_id),
         '사람마다 1행(새로 고침과 이어 풀기 뒤에도 started_at이 그대로)' from att where kind = '진행'
  union all
  select 'T-31, T-42', kind || ' ' || display_name, case when submitted_at is null then '내지 않음' else '제출, is_late ' || is_late || ', score ' || score end,
         '진행: 응시자1 3점, 응시자2 지각 0점, 응시자3 5점, 출제자2 내지 않음. 경계: 응시자3 지각 0점, 응시자2 기한 안의 제출(점수는 남은 문항 수), 응시자1 내지 않음'
    from att where kind in ('진행', '경계')
  union all
  select 'T-33', kind || ' ' || display_name, 'submitted_at이 종료 ' || case when submitted_at > contest_ends then '뒤' else '전' end || ', is_late ' || is_late,
         '짧은 대회의 출제자2와 짧은화면 대회의 응시자2: 종료 뒤, is_late false'
    from att where (kind = '짧은' and display_name = '출제자2') or (kind = '짧은화면' and display_name = '응시자2')
  union all
  select 'T-35', display_name, 'score ' || score || ', floor(extract(epoch from submitted_at - started_at)) = ' || floor(extract(epoch from submitted_at - started_at)),
         '응시자1과 응시자2는 같은 초, 응시자3은 10초쯤 더 큼. 순위표의 elapsed와 같음' from att where kind = '동점'
  union all
  select 'T-36', '진행 대회의 응시 수와 서로 다른 question_order의 수', count(*) || ', ' || count(distinct question_order::text), '서로 다른 수가 2 이상' from att where kind = '진행'
  union all
  select 'T-37, T-38', '응시자1의 문항20 대회 leave_count', leave_count::text, '출제자 화면의 leave-count와 같음' from att where kind = '문항20' and display_name = '응시자1'
  union all
  select 'T-69', '응시자1의 경계 대회 question_order 가운데 qz_questions에 없는 문항 수', count(*) filter (where q.id is null)::text || '(응시 문항 ' || count(*) || '개)', '0'
    from att cross join lateral jsonb_array_elements(att.question_order) o(item) left join public.qz_questions q on q.id = (o.item ->> 'question_id')::uuid
   where att.kind = '경계' and att.display_name = '응시자1'
  union all
  select 'T-54', left(q.body, 12), '판단 기준 「' || q.criterion || '」, 근거 「' || q.evidence || '」, 출처 「' || q.evidence_source || '」',
         '화면에 넣은 값: 판단 기준 n, 기본 흐름 문장 n번은 숫자 60+n을 담고 있다., 기본 흐름 자료 n' from public.qz_questions q join basic on basic.id = q.contest_id
  union all
  select 'T-54', '시험-기본 대회의 qz_sources 행 수', count(*)::text, '1' from public.qz_sources s join basic on basic.id = s.contest_id
  union all
  select 'T-58', table_schema || '.' || table_name, string_agg(column_name, ', ' order by ordinal_position),
         '공고 2.7.3항의 열이 모두 있고 correct_choice는 qz_private.qz_answer_keys에만, role은 qz_profiles에 있음'
    from information_schema.columns where table_name like 'qz\_%' group by table_schema, table_name
  union all
  select 'T-88', title, to_char(starts_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS+00') || ' ~ ' || to_char(ends_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS+00'),
         '2026-12-15 00:00:00+00 ~ 2026-12-15 00:10:00+00' from fixed
  union all
  select 'T-101', q.body, 'correct_choice ' || ak.correct_choice, 'fill로 넣은 문항(화면에서 「T-19 화면에서 고친 초안」으로 고침)은 2. press로 넣은 문항은 화면에서 3을 확인한 뒤 T-19에서 지움'
    from public.qz_questions q join k on k.id = q.contest_id and k.kind = '시작전' join qz_private.qz_answer_keys ak on ak.question_id = q.id where q.body like 'T-%'
  union all
  select 'T-130', '본문에 for update가 있는 함수', string_agg(proname, ', ' order by proname), 'qz_approve_question, qz_delete_question, qz_save_question, qz_save_source, qz_start_attempt'
    from pg_proc where proname in ('qz_save_source', 'qz_save_question', 'qz_delete_question', 'qz_approve_question', 'qz_start_attempt') and prosrc ~* 'for\s+update'
)
select * from rows order by test, item;

-- ===== 2부: 쓰기를 시도하고 되돌림(전체를 한 번에 실행함) =====
do $$
declare
  r       record;
  v_out   text;
  v_all   jsonb := '[]';
  k_run   uuid := (select id from public.qz_contests where title like '[시험용] 시험2-진행-%' order by created_at desc limit 1);
  k_pre   uuid := (select id from public.qz_contests where title like '[시험용] 시험2-시작전-%' order by created_at desc limit 1);
  k_short uuid := (select id from public.qz_contests where title like '[시험용] 시험2-짧은-%' order by created_at desc limit 1);
  k_20    uuid := (select id from public.qz_contests where title like '[시험용] 시험2-문항20-%' order by created_at desc limit 1);
  uid_p   uuid := (select id from auth.users where email = 'haewoong150+player1@gmail.com');
  uid_a   uuid := (select id from auth.users where email = 'haewoong150+setter1@gmail.com');
  uid_n1  uuid := (select id from auth.users where email = 'qz-test-n1@example.com');
  q_run   uuid := (select id from public.qz_questions where contest_id = k_run and approved order by created_at limit 1);
  q_pre   uuid := (select id from public.qz_questions where contest_id = k_pre and approved order by created_at limit 1);
  a_done  uuid := (select id from public.qz_attempts where contest_id = k_short and player_id = uid_p and submitted_at is not null);
  a_open  uuid := (select id from public.qz_attempts where contest_id = k_20 and player_id = uid_p and submitted_at is null);
  q_blank uuid := (select (o.item ->> 'question_id')::uuid from public.qz_attempts a cross join lateral jsonb_array_elements(a.question_order) o(item)
                    where a.id = a_done and not exists (select 1 from public.qz_responses x where x.attempt_id = a.id and x.question_id = (o.item ->> 'question_id')::uuid) limit 1);
begin
  if k_run is null or k_pre is null or a_done is null or a_open is null or q_blank is null then
    perform set_config('qz.check_results', jsonb_build_array(jsonb_build_object('test', '준비', 'statement', '대회와 응시를 찾음', 'expected', 'scripts/check-rules-2.mjs를 먼저 실행함', 'outcome', '찾지 못한 것이 있음'))::text, false);
    return;
  end if;
  for r in
    select * from (values
      ('T-26', '시작한 대회의 승인 문항 delete', '트리거가 거절함', format('delete from public.qz_questions where id = %L', q_run)),
      ('T-71', '제출한 응시에 답 insert(답하지 않은 문항)', '트리거가 거절함', format('insert into public.qz_responses (attempt_id, question_id, choice) values (%L, %L, 1)', a_done, q_blank)),
      ('T-71', '진행 중 응시의 started_at update', '트리거가 거절함', format('update public.qz_attempts set started_at = now() where id = %L', a_open)),
      ('T-71', '진행 중 응시의 question_order update', '트리거가 거절함', format('update public.qz_attempts set question_order = ''[]'' where id = %L', a_open)),
      ('T-71', '시작 전 승인 문항의 body update', '트리거가 거절함', format('update public.qz_questions set body = ''x'' where id = %L', q_pre)),
      ('T-131', '빈 배열의 선택지를 직접 insert', '제약이 거절함', format('insert into public.qz_questions (contest_id, body, choices) values (%L, ''x'', ''{}''::text[])', k_pre)),
      ('T-131', '하한이 0인 배열의 선택지를 직접 insert', '제약이 거절함', format('insert into public.qz_questions (contest_id, body, choices) values (%L, ''x'', ''[0:3]={a,b,c,d}''::text[])', k_pre)),
      ('T-64', '출제자1의 day_count를 20으로 둔 뒤 qz_ai_precheck', '막힘: AI 초안은 하루 20번까지임',
        format('with s as (select set_config(''request.jwt.claims'', %L, true)), u as (insert into public.qz_ai_calls (user_id, last_called_at, day, day_count) values (%L, now() - interval ''1 minute'', (now() at time zone ''Asia/Seoul'')::date, 20) on conflict (user_id) do update set last_called_at = excluded.last_called_at, day = excluded.day, day_count = 20 returning 1) select count(*) from s, u', json_build_object('sub', uid_a, 'role', 'authenticated')::text, uid_a)
          || format('; select public.qz_ai_precheck(%L)', k_pre)),
      ('T-87', 'N1이 바른 표시 이름 「시험응시자2」로 qz_choose_role', '거절되지 않음(프로필 1행이 생김. 이 블록이 되돌림)',
        format('select set_config(''request.jwt.claims'', %L, true); select public.qz_choose_role(''player'', ''시험응시자2'')', json_build_object('sub', uid_n1, 'role', 'authenticated')::text))
    ) as t(test, statement, expected, sql)
  loop
    begin
      execute split_part(r.sql, '; ', 1);
      if split_part(r.sql, '; ', 2) <> '' then execute split_part(r.sql, '; ', 2); end if;
      v_out := '거절되지 않음';
      if r.test = 'T-87' then
        v_out := v_out || '(N1의 프로필 ' || (select count(*) from public.qz_profiles where user_id = uid_n1) || '행)';
      end if;
      raise exception using errcode = 'QZ000', message = '되돌림';
    exception
      when sqlstate 'QZ000' then null;
      when others then v_out := sqlerrm;
    end;
    perform set_config('request.jwt.claims', '', true);
    v_all := v_all || jsonb_build_object('test', r.test, 'statement', r.statement, 'expected', r.expected, 'outcome', v_out);
  end loop;
  v_all := v_all || jsonb_build_object('test', '되돌림 확인', 'statement', 'N1의 프로필 수, 방금 넣은 출제자1의 day_count 20인 행 수', 'expected', '0, 0',
    'outcome', (select count(*) from public.qz_profiles where user_id = uid_n1) || ', ' || (select count(*) from public.qz_ai_calls where user_id = uid_a and day_count = 20 and last_called_at between now() - interval '70 seconds' and now() - interval '50 seconds'));
  perform set_config('qz.check_results', v_all::text, false);
end $$;
select test, statement, expected, outcome,
       case when test = '준비' then '실패'
            when expected like '거절되지 않음%' then case when outcome like '거절되지 않음(N1의 프로필 1행)' then '통과' else '실패' end
            when expected = '0, 0' then case when outcome = '0, 0' then '통과' else '실패' end
            when expected like '막힘:%' then case when outcome = expected then '통과' else '실패' end
            else case when outcome <> '거절되지 않음' then '통과' else '실패' end end as 판정
  from jsonb_to_recordset(current_setting('qz.check_results')::jsonb) as t(test text, statement text, expected text, outcome text);
