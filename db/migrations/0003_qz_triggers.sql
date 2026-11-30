-- 2026-11-30 14:26 KST
--
-- 0003_qz_triggers.sql
-- 만드는 것(설계 4.3절, 구현 계획 P-11)
--   - 트리거 함수 6개(스키마 qz_private, 인자 없음, set search_path = '',
--     실행 권한을 public, anon, authenticated에서 회수)
--   - 트리거 6개
--       qz_profiles_lock_role            on public.qz_profiles       before update
--       qz_attempts_lock_result          on public.qz_attempts       before update
--       qz_contests_lock_after_start     on public.qz_contests       before update
--       qz_responses_lock_after_submit   on public.qz_responses      before insert, update, delete
--       qz_questions_lock_after_start    on public.qz_questions      before insert, update, delete
--       qz_answer_keys_lock_after_start  on qz_private.qz_answer_keys before insert, update, delete
--   - 거절은 '막힘: <이유>' 예외
-- 다루는 객체: 스키마 qz_private의 함수 6개와 qz_ 테이블의 트리거 6개뿐임
--
-- 설계 4.5절 점검 2: 트리거 함수의 본문(달러 인용 부호 사이)에는 정답 테이블의 이름을 쓰지 않음.
--   정답 테이블의 트리거 함수도 new, old와 public.qz_questions, public.qz_contests만 씀.
--   본문 안에는 주석도 두지 않음(prosrc에 들어가기 때문임)
--
-- 시작 전 문항 삭제와 on delete cascade: 문항을 지우면 FK가 정답 행을 함께 지우고,
--   그때 정답 테이블의 트리거가 돎. 이때 부모 문항은 이미 지워져 찾지 못하므로 통과함.
--   부모 문항을 찾더라도 qz_questions_lock_after_start가 먼저 통과시킨 시작 전 대회이므로 통과함.
--   시작 뒤의 문항 삭제는 qz_questions_lock_after_start가 먼저 거절함
--
-- 다시 실행: 함수는 create or replace, 트리거는 create or replace trigger(Postgres 14 이상)를 씀.
--   트리거 함수의 인자는 없으며, 이름이나 인자를 바꿀 때는 옛 판을 아래 drop 문장으로 먼저 지움
--
-- 되돌리는 문장(이 순서대로 실행함)
--   drop trigger if exists qz_answer_keys_lock_after_start on qz_private.qz_answer_keys;
--   drop trigger if exists qz_questions_lock_after_start on public.qz_questions;
--   drop trigger if exists qz_responses_lock_after_submit on public.qz_responses;
--   drop trigger if exists qz_contests_lock_after_start on public.qz_contests;
--   drop trigger if exists qz_attempts_lock_result on public.qz_attempts;
--   drop trigger if exists qz_profiles_lock_role on public.qz_profiles;
--   drop function if exists qz_private.qz_answer_keys_lock_after_start();
--   drop function if exists qz_private.qz_questions_lock_after_start();
--   drop function if exists qz_private.qz_responses_lock_after_submit();
--   drop function if exists qz_private.qz_contests_lock_after_start();
--   drop function if exists qz_private.qz_attempts_lock_result();
--   drop function if exists qz_private.qz_profiles_lock_role();

-- 1. qz_profiles_lock_role: role과 user_id가 바뀌는 update를 거절함(PRD R-05, R-36)
create or replace function qz_private.qz_profiles_lock_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.user_id, new.role) is distinct from (old.user_id, old.role) then
    raise exception '막힘: 역할은 바꿀 수 없음';
  end if;
  return new;
end;
$$;

revoke all on function qz_private.qz_profiles_lock_role() from public, anon, authenticated;

create or replace trigger qz_profiles_lock_role
  before update on public.qz_profiles
  for each row execute function qz_private.qz_profiles_lock_role();

-- 2. qz_attempts_lock_result: 모든 행의 started_at, question_order 변경과
--    제출한 행의 submitted_at, score, is_late 변경을 거절함(PRD R-17, R-24, R-36)
create or replace function qz_private.qz_attempts_lock_result()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.started_at, new.question_order) is distinct from (old.started_at, old.question_order) then
    raise exception '막힘: 응시의 시작 시각과 문항 순서는 바꿀 수 없음';
  end if;
  if old.submitted_at is not null
     and (new.submitted_at, new.score, new.is_late)
         is distinct from (old.submitted_at, old.score, old.is_late) then
    raise exception '막힘: 제출한 응시의 결과는 바꿀 수 없음';
  end if;
  return new;
end;
$$;

revoke all on function qz_private.qz_attempts_lock_result() from public, anon, authenticated;

create or replace trigger qz_attempts_lock_result
  before update on public.qz_attempts
  for each row execute function qz_private.qz_attempts_lock_result();

-- 3. qz_contests_lock_after_start: 시작 시각 뒤 starts_at, ends_at, setter_id 변경을 거절함(PRD R-15)
--    「시작 뒤」는 old.starts_at <= now()로 판정함(편집 함수의 starts_at > now()와 맞물림)
create or replace function qz_private.qz_contests_lock_after_start()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.starts_at <= now()
     and (new.starts_at, new.ends_at, new.setter_id)
         is distinct from (old.starts_at, old.ends_at, old.setter_id) then
    raise exception '막힘: 시작한 대회의 시각과 출제자는 바꿀 수 없음';
  end if;
  return new;
end;
$$;

revoke all on function qz_private.qz_contests_lock_after_start() from public, anon, authenticated;

create or replace trigger qz_contests_lock_after_start
  before update on public.qz_contests
  for each row execute function qz_private.qz_contests_lock_after_start();

-- 4. qz_responses_lock_after_submit: 제출한 응시의 qz_responses 쓰기(insert, update, delete)를 거절함
--    (PRD R-17). update는 바뀌기 전과 뒤의 응시를 모두 검사함
create or replace function qz_private.qz_responses_lock_after_submit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE')
     and exists (select 1 from public.qz_attempts a
                 where a.id = old.attempt_id and a.submitted_at is not null) then
    raise exception '막힘: 제출한 답안은 바꿀 수 없음';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and exists (select 1 from public.qz_attempts a
                 where a.id = new.attempt_id and a.submitted_at is not null) then
    raise exception '막힘: 제출한 답안은 바꿀 수 없음';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function qz_private.qz_responses_lock_after_submit() from public, anon, authenticated;

create or replace trigger qz_responses_lock_after_submit
  before insert or update or delete on public.qz_responses
  for each row execute function qz_private.qz_responses_lock_after_submit();

-- 5. qz_questions_lock_after_start: 시작한 대회의 qz_questions 쓰기(insert, update, delete)와
--    승인한 행의 body, choices, criterion, evidence, evidence_source 수정을 거절함(PRD R-09, R-15)
--    update는 바뀌기 전과 뒤의 대회를 모두 검사함
create or replace function qz_private.qz_questions_lock_after_start()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE')
     and exists (select 1 from public.qz_contests c
                 where c.id = old.contest_id and c.starts_at <= now()) then
    raise exception '막힘: 시작한 대회의 문항은 바꿀 수 없음';
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and exists (select 1 from public.qz_contests c
                 where c.id = new.contest_id and c.starts_at <= now()) then
    raise exception '막힘: 시작한 대회의 문항은 바꿀 수 없음';
  end if;
  if tg_op = 'UPDATE'
     and old.approved
     and (new.body, new.choices, new.criterion, new.evidence, new.evidence_source)
         is distinct from (old.body, old.choices, old.criterion, old.evidence, old.evidence_source) then
    raise exception '막힘: 승인한 문항은 고칠 수 없음';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function qz_private.qz_questions_lock_after_start() from public, anon, authenticated;

create or replace trigger qz_questions_lock_after_start
  before insert or update or delete on public.qz_questions
  for each row execute function qz_private.qz_questions_lock_after_start();

-- 6. qz_answer_keys_lock_after_start: 문항이 속한 대회의 시작 뒤 정답 행 쓰기(insert, update, delete)와
--    승인한 문항의 정답(correct_choice) 수정을 거절함(공고 2.2절 3번, PRD R-15)
--    부모 문항을 찾지 못하면(on delete cascade로 지워지는 중) 검사할 대회가 없어 통과함
create or replace function qz_private.qz_answer_keys_lock_after_start()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    if exists (select 1
               from public.qz_questions q
               join public.qz_contests c on c.id = q.contest_id
               where q.id = old.question_id and c.starts_at <= now()) then
      raise exception '막힘: 시작한 대회의 정답은 바꿀 수 없음';
    end if;
    if tg_op = 'UPDATE'
       and new.correct_choice is distinct from old.correct_choice
       and exists (select 1 from public.qz_questions q
                   where q.id = old.question_id and q.approved) then
      raise exception '막힘: 승인한 문항의 정답은 고칠 수 없음';
    end if;
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and exists (select 1
                 from public.qz_questions q
                 join public.qz_contests c on c.id = q.contest_id
                 where q.id = new.question_id and c.starts_at <= now()) then
    raise exception '막힘: 시작한 대회의 정답은 바꿀 수 없음';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function qz_private.qz_answer_keys_lock_after_start() from public, anon, authenticated;

create or replace trigger qz_answer_keys_lock_after_start
  before insert or update or delete on qz_private.qz_answer_keys
  for each row execute function qz_private.qz_answer_keys_lock_after_start();
