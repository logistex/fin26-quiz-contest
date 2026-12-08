-- 2026-11-30 16:13 KST
--
-- db/schema.sql: 마감 판의 DB 정의(공고 2.7.2항, PRD R-65, 설계 4장)
--
-- 만든 방법
--   - db/migrations/0001~0010의 10개 파일을 합쳐 마지막 상태만 남김. 원격 DB에서 내보낸 것이 아님
--   - 뒤 파일이 앞 파일을 바꾼 것은 1개임: 0005가 qz_contests의 열 권한에 created_at을 더함.
--     이 파일의 4장 권한에는 더한 뒤의 열 목록을 적음
--   - 다시 실행하려고 둔 문장(if not exists, or replace, 정책을 먼저 지우는 문장)은 뺌.
--     함수의 본문(달러 인용 부호 사이)은 마이그레이션의 글자 그대로임
--   - 로컬 Postgres 17.11에서 마이그레이션 10개를 차례로 적용한 DB와 이 파일만 적용한 DB의
--     카탈로그를 비교함(db/checks/2026-11-30_P16_schema대조.txt)
--   - 2026-12-07에 0011(service_role이 쓰지 않는 테이블 권한의 회수)을 4장 끝에 더함
--   - 2026-12-08에 0012(service_role의 TRUNCATE 권한의 회수)를 4장 끝의 같은 문장에 합침
--
-- 적용 순서(빈 DB에 위에서 아래로 1번 적용함)
--   1장 스키마 qz_private
--   2장 테이블 8개와 제약
--   3장 RLS와 정책 2개
--   4장 테이블 권한
--   5장 도우미 함수 3개(qz_private)
--   6장 트리거 함수 6개(qz_private)와 트리거 6개
--   7장 규칙을 검사하는 함수 16개(public)와 실행 권한
--
-- 먼저 있어야 하는 것(Supabase가 제공함): 역할 anon, authenticated, service_role, 테이블 auth.users,
--   함수 auth.uid(), auth.jwt(), gen_random_uuid()
-- 회수 문장(revoke)을 둔 이유: Supabase는 public 스키마에 새로 만든 테이블과 함수에
--   anon, authenticated의 권한을 기본으로 붙임. 그래서 모두 회수한 뒤 필요한 것만 줌(설계 3.3절 조건 2)
-- 다루는 객체: qz_ 테이블, qz_ 정책, qz_ 트리거, qz_ 함수, 스키마 qz_private뿐임

-- ============================================================
-- 1장. 스키마 qz_private (설계 3.4절, 0001)
--   정답 테이블과 도우미 함수, 트리거 함수를 두며 API에 노출하지 않음
-- ============================================================

create schema qz_private;
revoke all on schema qz_private from public, anon, authenticated;

-- ============================================================
-- 2장. 테이블 8개와 제약 (설계 4.2절, 0001)
--   공고 2.7.3항에서 바꾼 것: 정답 correct_choice를 qz_questions에서 떼어
--   qz_private.qz_answer_keys로 옮김. 더한 테이블은 qz_sources, qz_ai_calls임(README.md 3장)
-- ============================================================

create table public.qz_profiles (
  user_id      uuid primary key references auth.users (id),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 30
           and position('@' in display_name) = 0),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()
);

create table public.qz_contests (
  id         uuid primary key default gen_random_uuid(),
  setter_id  uuid not null references public.qz_profiles (user_id),
  title      text not null check (char_length(title) between 1 and 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  constraint qz_contests_duration_check
    check (ends_at - starts_at between interval '6 minutes' and interval '24 hours')
);

create table public.qz_sources (
  contest_id uuid primary key references public.qz_contests (id),
  body       text not null check (char_length(body) between 1 and 20000),
  updated_at timestamptz not null default now()
);

-- choices: 빈 배열('{}')은 array_ndims 등이 null을 내어 CHECK를 통과하므로 전체를 "is true"로 감쌈.
-- 하한이 1이 아닌 배열('[0:3]={...}')은 choices[4]가 null이 되므로 array_lower = 1도 검사함
create table public.qz_questions (
  id              uuid primary key default gen_random_uuid(),
  contest_id      uuid not null references public.qz_contests (id),
  body            text not null check (char_length(body) between 1 and 1000),
  choices         text[] not null,
  approved        boolean not null default false,
  criterion       text not null default '' check (char_length(criterion) <= 1000),
  evidence        text not null default '' check (char_length(evidence) <= 1000),
  evidence_source text not null default '' check (char_length(evidence_source) <= 1000),
  origin          text not null default 'manual' check (origin in ('manual', 'ai')),
  created_at      timestamptz not null default now(),
  constraint qz_questions_choices_check check ((
        array_ndims(choices) = 1
    and array_lower(choices, 1) = 1
    and array_length(choices, 1) = 4
    and array_position(choices, null) is null
    and char_length(choices[1]) between 1 and 200
    and char_length(choices[2]) between 1 and 200
    and char_length(choices[3]) between 1 and 200
    and char_length(choices[4]) between 1 and 200
  ) is true)
);

create table public.qz_attempts (
  id             uuid primary key default gen_random_uuid(),
  contest_id     uuid not null references public.qz_contests (id),
  player_id      uuid not null references public.qz_profiles (user_id),
  started_at     timestamptz not null default now(),
  submitted_at   timestamptz,
  score          integer,
  is_late        boolean not null default false,
  question_order jsonb not null,
  leave_count    integer not null default 0 check (leave_count >= 0),
  last_leave_at  timestamptz,
  constraint qz_attempts_contest_player_key unique (contest_id, player_id)
);

create table public.qz_responses (
  attempt_id  uuid not null references public.qz_attempts (id),
  question_id uuid not null references public.qz_questions (id),
  choice      smallint not null check (choice between 1 and 4),
  saved_at    timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table public.qz_ai_calls (
  user_id        uuid primary key references public.qz_profiles (user_id),
  last_called_at timestamptz not null default now(),
  day            date not null,
  day_count      integer not null default 0 check (day_count >= 0)
);

create table qz_private.qz_answer_keys (
  question_id    uuid primary key references public.qz_questions (id) on delete cascade,
  correct_choice smallint not null check (correct_choice between 1 and 4)
);

-- ============================================================
-- 3장. RLS와 정책 2개 (설계 4.3절, 0001)
--   8개 테이블 모두 RLS를 켜고 읽기 정책 2개만 둠. 쓰기 정책은 없음(쓰기는 7장의 함수로만 함)
-- ============================================================

alter table public.qz_profiles       enable row level security;
alter table public.qz_contests       enable row level security;
alter table public.qz_sources        enable row level security;
alter table public.qz_questions      enable row level security;
alter table public.qz_attempts       enable row level security;
alter table public.qz_responses      enable row level security;
alter table public.qz_ai_calls       enable row level security;
alter table qz_private.qz_answer_keys enable row level security;

create policy qz_profiles_select_own on public.qz_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy qz_contests_select_all on public.qz_contests
  for select to anon, authenticated
  using (true);

-- ============================================================
-- 4장. 테이블 권한 (설계 4.3절 표, 0001과 0005와 0011과 0012)
--   테이블 권한을 회수하면 열 단위 권한도 함께 회수됨.
--   qz_contests는 열 단위로 줌. created_at은 0005가 더함(대회 목록의 정렬, 검토 기록부 F-29)
-- ============================================================

revoke all on table public.qz_profiles from anon, authenticated, public;
grant select on table public.qz_profiles to authenticated;

revoke all on table public.qz_contests from anon, authenticated, public;
grant select (id, title, starts_at, ends_at, created_at) on table public.qz_contests to anon;
grant select (id, title, starts_at, ends_at, created_at, setter_id) on table public.qz_contests to authenticated;

revoke all on table public.qz_sources        from anon, authenticated, public;
revoke all on table public.qz_questions      from anon, authenticated, public;
revoke all on table public.qz_attempts       from anon, authenticated, public;
revoke all on table public.qz_responses      from anon, authenticated, public;
revoke all on table public.qz_ai_calls       from anon, authenticated, public;
revoke all on table qz_private.qz_answer_keys from anon, authenticated, public;

-- service_role (0011과 0012): Supabase가 public 스키마의 새 테이블에 기본으로 붙인 권한 가운데 쓰지 않는
-- REFERENCES, TRIGGER, MAINTAIN(0011)과 TRUNCATE(0012)를 회수함. 남는 것은 SELECT, INSERT, UPDATE, DELETE임.
-- service_role 키는 scripts/seed-grading-accounts.mjs만 쓰며 qz_profiles의 조회, 추가, 수정만 함
revoke references, trigger, maintain, truncate on table public.qz_ai_calls, public.qz_attempts, public.qz_contests, public.qz_profiles, public.qz_questions, public.qz_responses, public.qz_sources from service_role;

-- ============================================================
-- 5장. 도우미 함수 3개 (qz_private, 설계 4.4절과 6.2절, 0002)
--   모두 set search_path = ''이며 실행 권한을 public, anon, authenticated에서 회수함
-- ============================================================

-- parse_kst (설계 6.2절)
--   - 받는 꼴: YYYY-MM-DDTHH:mm 또는 YYYY-MM-DDTHH:mm:ss, 그 뒤에 선택으로 Z 또는 +/-hh:mm
--   - 오프셋이 있으면 그대로, 없으면 +09:00을 붙임
--   - 그 밖의 꼴(소수 초, 공백 구분, 날짜만 등), null, 실제로 없는 날짜(2026-02-30 등)는
--     '막힘: 시각 형식' 예외
--   - 시는 00~23, 분과 초는 00~59만 받음(Postgres가 받는 24:00과 60초를 막음)
create function qz_private.parse_kst(p_value text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_value is null
     or p_value !~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?(Z|[+-]\d{2}:\d{2})?$' then
    raise exception '막힘: 시각 형식';
  end if;

  if p_value ~ '(Z|[+-]\d{2}:\d{2})$' then
    return p_value::timestamptz;
  end if;
  return (p_value || '+09:00')::timestamptz;
exception
  when data_exception then
    raise exception '막힘: 시각 형식';
end;
$$;

revoke all on function qz_private.parse_kst(text) from public, anon, authenticated;

-- norm (설계 4.4절 「승인 조건의 판정 방식」)
--   순서: NFC \u2192 형식 문자(Unicode Cf) 제거 \u2192 연속한 공백과 줄바꿈을 공백 1개로 \u2192 앞뒤 공백 제거
--   - 형식 문자: U+00AD, U+061C, U+180E, U+200B~U+200F, U+202A~U+202E, U+2060~U+2064,
--     U+2066~U+206F, U+FEFF (Postgres 정규식에 \p{Cf}가 없어 목록으로 씀)
--   - 공백: \s(공백, 탭, 줄바꿈 등)와 U+0085, U+00A0, U+1680, U+2000~U+200A, U+2028, U+2029,
--     U+202F, U+205F, U+3000(전각 공백)
--   - null을 받으면 null을 돌려줌
create function qz_private.norm(p_text text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        normalize(p_text, NFC),
        '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]',
        '', 'g'),
      '[\s\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
      ' ', 'g'),
    ' ');
$$;

revoke all on function qz_private.norm(text) from public, anon, authenticated;

-- has_superlative (공고 2.5절 3번, 설계 4.4절)
--   정규화한 글에 「가장」, 「최초」, 「최고」, 「제일」, 「최대」, 「최소」 가운데 하나가 있으면 true.
--   본문과 선택지 4개에 1번씩 부름. 안에서 norm을 다시 적용함(정규화한 글을 받아도 결과가 같음).
--   null을 받으면 false
create function qz_private.has_superlative(p_text text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(qz_private.norm(p_text) ~ '(가장|최초|최고|제일|최대|최소)', false);
$$;

revoke all on function qz_private.has_superlative(text) from public, anon, authenticated;

-- ============================================================
-- 6장. 트리거 함수 6개와 트리거 6개 (설계 4.3절, 0003)
--   함수가 규칙을 검사한 뒤의 두 번째 벽임. 거절은 '막힘: <이유>' 예외.
--   트리거 함수의 본문에는 정답 테이블의 이름을 쓰지 않음(설계 4.5절 점검 2)
-- ============================================================

-- qz_profiles_lock_role: role과 user_id가 바뀌는 update를 거절함(PRD R-05, R-36)
create function qz_private.qz_profiles_lock_role()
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

create trigger qz_profiles_lock_role
  before update on public.qz_profiles
  for each row execute function qz_private.qz_profiles_lock_role();

-- qz_attempts_lock_result: 모든 행의 started_at, question_order 변경과
--    제출한 행의 submitted_at, score, is_late 변경을 거절함(PRD R-17, R-24, R-36)
create function qz_private.qz_attempts_lock_result()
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

create trigger qz_attempts_lock_result
  before update on public.qz_attempts
  for each row execute function qz_private.qz_attempts_lock_result();

-- qz_contests_lock_after_start: 시작 시각 뒤 starts_at, ends_at, setter_id 변경을 거절함(PRD R-15)
--    「시작 뒤」는 old.starts_at <= now()로 판정함(편집 함수의 starts_at > now()와 맞물림)
create function qz_private.qz_contests_lock_after_start()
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

create trigger qz_contests_lock_after_start
  before update on public.qz_contests
  for each row execute function qz_private.qz_contests_lock_after_start();

-- qz_responses_lock_after_submit: 제출한 응시의 qz_responses 쓰기(insert, update, delete)를 거절함
--    (PRD R-17). update는 바뀌기 전과 뒤의 응시를 모두 검사함
create function qz_private.qz_responses_lock_after_submit()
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

create trigger qz_responses_lock_after_submit
  before insert or update or delete on public.qz_responses
  for each row execute function qz_private.qz_responses_lock_after_submit();

-- qz_questions_lock_after_start: 시작한 대회의 qz_questions 쓰기(insert, update, delete)와
--    승인한 행의 body, choices, criterion, evidence, evidence_source 수정을 거절함(PRD R-09, R-15)
--    update는 바뀌기 전과 뒤의 대회를 모두 검사함
create function qz_private.qz_questions_lock_after_start()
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

create trigger qz_questions_lock_after_start
  before insert or update or delete on public.qz_questions
  for each row execute function qz_private.qz_questions_lock_after_start();

-- qz_answer_keys_lock_after_start: 문항이 속한 대회의 시작 뒤 정답 행 쓰기(insert, update, delete)와
--    승인한 문항의 정답(correct_choice) 수정을 거절함(공고 2.2절 3번, PRD R-15)
--    부모 문항을 찾지 못하면(on delete cascade로 지워지는 중) 검사할 대회가 없어 통과함
create function qz_private.qz_answer_keys_lock_after_start()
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

create trigger qz_answer_keys_lock_after_start
  before insert or update or delete on qz_private.qz_answer_keys
  for each row execute function qz_private.qz_answer_keys_lock_after_start();

-- ============================================================
-- 7장. 규칙을 검사하는 함수 16개 (public, 설계 4.4절, 0004~0010)
--   모두 security definer, set search_path = ''. 부른 사람은 auth.uid()로 정하고
--   익명 로그인 토큰을 거절함(설계 3.3절 조건 3). 실패는 '막힘: <이유>' 예외.
--   실행 권한은 public, anon, authenticated에서 회수한 뒤 설계 4.4절 표의 역할에만 줌
-- ============================================================

-- 7.1 역할 정하기 (0004, PRD R-03, R-04, R-05, R-33)

create function public.qz_choose_role(p_role text, p_display_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := btrim(coalesce(p_display_name, ''));
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 역할을 정할 수 없음';
  end if;
  if exists (select 1 from public.qz_profiles where user_id = v_uid) then
    raise exception '막힘: 역할은 이미 정했으며 바꿀 수 없음';
  end if;
  if p_role is null or p_role not in ('setter', 'player') then
    raise exception '막힘: 역할은 출제자 또는 응시자 가운데 하나임';
  end if;
  if char_length(v_name) < 1 or char_length(v_name) > 30 then
    raise exception '막힘: 표시 이름은 1~30자임';
  end if;
  if position('@' in v_name) > 0 then
    raise exception '막힘: 표시 이름에 이메일을 쓰지 않음';
  end if;

  insert into public.qz_profiles (user_id, display_name, role)
  values (v_uid, v_name, p_role);
exception
  when unique_violation then
    raise exception '막힘: 역할은 이미 정했으며 바꿀 수 없음';
end;
$$;

revoke all on function public.qz_choose_role(text, text) from public, anon, authenticated;
grant execute on function public.qz_choose_role(text, text) to authenticated;

-- 7.2 대회 개최 (0005, PRD R-07, R-11, R-12, R-49, R-59)
create function public.qz_create_contest(
  p_title text, p_starts_at text, p_ends_at text, p_source text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_title  text := btrim(coalesce(p_title, ''));
  v_source text := coalesce(p_source, '');
  v_start  timestamptz;
  v_end    timestamptz;
  v_id     uuid;
begin
  if v_uid is null then
    raise exception '막힘: 로그인이 필요함';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 대회를 열 수 없음';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = v_uid and role = 'setter') then
    raise exception '막힘: 출제자만 대회를 열 수 있음';
  end if;
  if char_length(v_title) < 1 or char_length(v_title) > 100 then
    raise exception '막힘: 대회 이름은 1~100자임';
  end if;

  v_start := qz_private.parse_kst(p_starts_at);
  v_end   := qz_private.parse_kst(p_ends_at);
  if v_start <= now() then
    raise exception '막힘: 시작 시각은 지금 이후여야 함';
  end if;
  if v_end - v_start < interval '6 minutes' or v_end - v_start > interval '24 hours' then
    raise exception '막힘: 대회 길이는 6분 이상 24시간 이하임';
  end if;
  if char_length(v_source) > 20000 then
    raise exception '막힘: 자료는 20,000자 이하임';
  end if;

  insert into public.qz_contests (setter_id, title, starts_at, ends_at)
  values (v_uid, v_title, v_start, v_end)
  returning id into v_id;

  if btrim(v_source) <> '' then
    insert into public.qz_sources (contest_id, body) values (v_id, v_source);
  end if;

  return v_id;
end;
$$;

revoke all on function public.qz_create_contest(text, text, text, text) from public, anon, authenticated;
grant execute on function public.qz_create_contest(text, text, text, text) to authenticated;

-- 7.3 자료와 문항, 승인, 출제자 화면 (0006)
-- 자료 저장(R-15, R-43, R-46, 보안 검토 S-6)
create function public.qz_save_source(p_contest_id uuid, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_c    record;
  v_body text := coalesce(p_body, '');
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select setter_id, starts_at into v_c from public.qz_contests where id = p_contest_id for update;
  if not found or v_c.setter_id <> v_uid then raise exception '막힘: 자기 대회의 자료만 고칠 수 있음'; end if;
  if v_c.starts_at <= now() then raise exception '막힘: 시작한 대회의 자료는 고칠 수 없음'; end if;
  if char_length(btrim(v_body)) < 1 or char_length(v_body) > 20000 then
    raise exception '막힘: 자료는 1~20,000자임';
  end if;
  if exists (
    select 1 from public.qz_questions q
    where q.contest_id = p_contest_id and q.approved
      and strpos(qz_private.norm(v_body), qz_private.norm(q.evidence)) = 0
  ) then
    raise exception '막힘: 승인한 문항의 근거 문장이 새 자료에 없음';
  end if;
  insert into public.qz_sources (contest_id, body, updated_at)
  values (p_contest_id, v_body, now())
  on conflict (contest_id) do update set body = excluded.body, updated_at = excluded.updated_at;
end;
$$;

-- 문항 저장(새 문항이거나 같은 대회의 초안 수정)(R-08, R-09, R-10, R-15, R-40, R-60)
create function public.qz_save_question(
  p_contest_id uuid, p_question_id uuid, p_body text, p_choices text[], p_correct integer,
  p_criterion text, p_evidence text, p_evidence_source text, p_origin text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c   record;
  v_id  uuid;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select setter_id, starts_at into v_c from public.qz_contests where id = p_contest_id for update;
  if not found or v_c.setter_id <> v_uid then raise exception '막힘: 자기 대회에만 문항을 넣을 수 있음'; end if;
  if v_c.starts_at <= now() then raise exception '막힘: 시작한 대회에는 문항을 넣거나 고칠 수 없음'; end if;
  if char_length(btrim(coalesce(p_body, ''))) < 1 or char_length(p_body) > 1000 then
    raise exception '막힘: 본문은 1~1,000자임';
  end if;
  if p_choices is null or array_ndims(p_choices) is distinct from 1 or array_lower(p_choices, 1) is distinct from 1
     or array_length(p_choices, 1) is distinct from 4 or array_position(p_choices, null) is not null then
    raise exception '막힘: 선택지는 4개임';
  end if;
  if exists (select 1 from unnest(p_choices) x where char_length(btrim(x)) < 1 or char_length(x) > 200) then
    raise exception '막힘: 선택지는 1~200자임';
  end if;
  if p_correct is null or p_correct not between 1 and 4 then
    raise exception '막힘: 정답은 1~4 가운데 하나임';
  end if;
  if char_length(coalesce(p_criterion, '')) > 1000 or char_length(coalesce(p_evidence, '')) > 1000
     or char_length(coalesce(p_evidence_source, '')) > 1000 then
    raise exception '막힘: 판단 기준, 근거 문장, 근거의 출처는 1,000자 이하임';
  end if;
  if coalesce(p_origin, 'manual') not in ('manual', 'ai') then
    raise exception '막힘: 문항의 출처 값이 틀림';
  end if;

  if p_question_id is null then
    insert into public.qz_questions (contest_id, body, choices, criterion, evidence, evidence_source, origin)
    values (p_contest_id, p_body, p_choices, coalesce(p_criterion, ''), coalesce(p_evidence, ''),
            coalesce(p_evidence_source, ''), coalesce(p_origin, 'manual'))
    returning id into v_id;
    insert into qz_private.qz_answer_keys (question_id, correct_choice) values (v_id, p_correct);
  else
    update public.qz_questions
       set body = p_body, choices = p_choices, criterion = coalesce(p_criterion, ''),
           evidence = coalesce(p_evidence, ''), evidence_source = coalesce(p_evidence_source, '')
     where id = p_question_id and contest_id = p_contest_id and approved = false
    returning id into v_id;
    if v_id is null then raise exception '막힘: 같은 대회의 초안만 고칠 수 있음'; end if;
    insert into qz_private.qz_answer_keys (question_id, correct_choice) values (v_id, p_correct)
    on conflict (question_id) do update set correct_choice = excluded.correct_choice;
  end if;
  return v_id;
end;
$$;

-- 문항 삭제(시작 전, 자기 대회)(R-09, R-15). 정답 행은 on delete cascade로 함께 지워짐
create function public.qz_delete_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_c   record;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select c.id, c.setter_id, c.starts_at into v_c
    from public.qz_contests c
   where c.id = (select q.contest_id from public.qz_questions q where q.id = p_question_id)
     for update;
  if not found or v_c.setter_id <> v_uid then raise exception '막힘: 자기 대회의 문항만 지울 수 있음'; end if;
  if v_c.starts_at <= now() then raise exception '막힘: 시작한 대회의 문항은 지울 수 없음'; end if;
  delete from public.qz_questions where id = p_question_id and contest_id = v_c.id;
end;
$$;

-- 승인(초안만, 승인 조건 4개)(R-15, R-42~R-45, R-47, R-54). origin은 보지 않음(R-47)
create function public.qz_approve_question(p_question_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_c      record;
  v_q      record;
  v_source text;
  v_ev     text;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select c.id, c.setter_id, c.starts_at into v_c
    from public.qz_contests c
   where c.id = (select q.contest_id from public.qz_questions q where q.id = p_question_id)
     for update;
  if not found or v_c.setter_id <> v_uid then raise exception '막힘: 자기 대회의 문항만 승인할 수 있음'; end if;
  if v_c.starts_at <= now() then raise exception '막힘: 시작한 대회의 문항은 승인할 수 없음'; end if;
  select * into v_q from public.qz_questions where id = p_question_id and contest_id = v_c.id;
  if v_q.approved then raise exception '막힘: 이미 승인한 문항임'; end if;
  if not exists (select 1 from qz_private.qz_answer_keys k where k.question_id = p_question_id) then
    raise exception '막힘: 정답이 없음';
  end if;

  -- 최상급 표현이 본문이나 선택지에 있으면 판단 기준이 있어야 함(R-42)
  if (qz_private.has_superlative(v_q.body)
      or exists (select 1 from unnest(v_q.choices) x where qz_private.has_superlative(x)))
     and char_length(coalesce(qz_private.norm(v_q.criterion), '')) = 0 then
    raise exception '막힘: 최상급 표현이 있어 판단 기준을 적어야 함';
  end if;
  -- 근거 문장: 길이를 먼저 보고, 정규화한 자료의 부분 문자열인지 대조함(R-43)
  v_ev := coalesce(qz_private.norm(v_q.evidence), '');
  if char_length(v_ev) = 0 then raise exception '막힘: 근거 문장을 적어야 함'; end if;
  select body into v_source from public.qz_sources where contest_id = v_c.id;
  if v_source is null or char_length(coalesce(qz_private.norm(v_source), '')) = 0 then
    raise exception '막힘: 대회의 자료가 없음';
  end if;
  if strpos(qz_private.norm(v_source), v_ev) = 0 then
    raise exception '막힘: 근거 문장이 자료에 없음';
  end if;
  -- 근거의 출처(R-44)
  if char_length(coalesce(qz_private.norm(v_q.evidence_source), '')) = 0 then
    raise exception '막힘: 근거의 출처를 적어야 함';
  end if;
  -- 선택지 4개가 서로 다름(R-45)
  if (select count(distinct qz_private.norm(x)) from unnest(v_q.choices) x) <> 4 then
    raise exception '막힘: 선택지 4개가 서로 달라야 함';
  end if;

  update public.qz_questions set approved = true where id = p_question_id;
end;
$$;

-- 출제자 화면(자기 대회만)(R-26, R-28, R-51)
create function public.qz_setter_view(p_contest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  if not exists (select 1 from public.qz_contests where id = p_contest_id and setter_id = v_uid) then
    raise exception '막힘: 자기 대회만 볼 수 있음';
  end if;
  return jsonb_build_object(
    'source', (select body from public.qz_sources where contest_id = p_contest_id),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'body', q.body, 'choices', to_jsonb(q.choices), 'correct_choice', k.correct_choice,
               'approved', q.approved, 'criterion', q.criterion, 'evidence', q.evidence,
               'evidence_source', q.evidence_source, 'origin', q.origin, 'created_at', q.created_at)
             order by q.created_at)
        from public.qz_questions q
        left join qz_private.qz_answer_keys k on k.question_id = q.id
       where q.contest_id = p_contest_id), '[]'::jsonb),
    'attempts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'display_name', p.display_name, 'started_at', a.started_at, 'submitted_at', a.submitted_at,
               'score', a.score, 'is_late', a.is_late, 'leave_count', a.leave_count)
             order by a.started_at)
        from public.qz_attempts a
        join public.qz_profiles p on p.user_id = a.player_id
       where a.contest_id = p_contest_id), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.qz_save_source(uuid, text) from public, anon, authenticated;
revoke all on function public.qz_save_question(uuid, uuid, text, text[], integer, text, text, text, text) from public, anon, authenticated;
revoke all on function public.qz_delete_question(uuid) from public, anon, authenticated;
revoke all on function public.qz_approve_question(uuid) from public, anon, authenticated;
revoke all on function public.qz_setter_view(uuid) from public, anon, authenticated;
grant execute on function public.qz_save_source(uuid, text) to authenticated;
grant execute on function public.qz_save_question(uuid, uuid, text, text[], integer, text, text, text, text) to authenticated;
grant execute on function public.qz_delete_question(uuid) to authenticated;
grant execute on function public.qz_approve_question(uuid) to authenticated;
grant execute on function public.qz_setter_view(uuid) to authenticated;

-- 7.4 대회 상태, 응시 시작, 응시 내용, 답 저장, 제출 (0007)
-- 대회 상태(읽기만 함. 정답과 남의 응시를 돌려주지 않음)(R-13, R-14, R-16, R-55)
create function public.qz_contest_status(p_contest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid       uuid := auth.uid();
  v_c         record;
  v_has       boolean := false;
  v_submitted timestamptz;
begin
  select id, setter_id, starts_at, ends_at into v_c from public.qz_contests where id = p_contest_id;
  if not found then raise exception '막힘: 대회가 없음'; end if;
  if v_uid is not null then
    select submitted_at into v_submitted from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid;
    v_has := found;
  end if;
  return jsonb_build_object(
    'approved_count', (select count(*) from public.qz_questions where contest_id = p_contest_id and approved),
    'started', now() >= v_c.starts_at,
    'ended', now() >= v_c.ends_at,
    'revealed', now() >= v_c.ends_at + interval '5 minutes',
    'attempt', case when not v_has then 'none'
                    when v_submitted is null then 'in_progress'
                    else 'submitted' end,
    'is_setter', v_uid is not null and v_c.setter_id = v_uid
  );
end;
$$;

-- 응시 시작(R-06, R-13, R-14, R-16, R-24). 대회 행을 잠근 뒤 시각을 검사함(보안 검토 S-8)
create function public.qz_start_attempt(p_contest_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_c     record;
  v_count integer;
  v_order jsonb;
  v_id    uuid;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 응시할 수 없음';
  end if;
  if not exists (select 1 from public.qz_profiles where user_id = v_uid) then
    raise exception '막힘: 역할을 먼저 정해야 함';
  end if;
  select id, setter_id, starts_at, ends_at into v_c from public.qz_contests where id = p_contest_id for update;
  if not found then raise exception '막힘: 대회가 없음'; end if;
  if v_c.setter_id = v_uid then raise exception '막힘: 자기가 만든 대회에는 응시할 수 없음'; end if;
  if not (v_c.starts_at <= now() and now() < v_c.ends_at) then
    raise exception '막힘: 대회 시간이 아님';
  end if;
  select count(*) into v_count from public.qz_questions where contest_id = p_contest_id and approved;
  if v_count < 5 or v_count > 20 then
    raise exception '막힘: 승인한 문항이 5개 이상 20개 이하여야 응시할 수 있음';
  end if;
  if exists (select 1 from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid) then
    raise exception '막힘: 이미 응시했음';
  end if;

  -- 문항 순서와 문항마다 선택지 순서를 섞음(R-24)
  select jsonb_agg(jsonb_build_object(
           'question_id', q.id,
           'choice_order', (select jsonb_agg(n order by random()) from generate_series(1, 4) n))
         order by random())
    into v_order
    from public.qz_questions q
   where q.contest_id = p_contest_id and q.approved;

  insert into public.qz_attempts (contest_id, player_id, question_order)
  values (p_contest_id, v_uid, v_order)
  returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception '막힘: 이미 응시했음';
end;
$$;

-- 응시 내용(자기 응시만). 섞기 전 번호와 정답은 돌려주지 않음(R-18, R-24, R-27, 보안 검토 S-7)
create function public.qz_get_attempt(p_contest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a   record;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  select * into v_a from public.qz_attempts where contest_id = p_contest_id and player_id = v_uid;
  if not found then raise exception '막힘: 응시 기록이 없음'; end if;
  return jsonb_build_object(
    'attempt_id', v_a.id,
    'submitted', v_a.submitted_at is not null,
    'is_late', v_a.is_late,
    'score', v_a.score,
    'leave_count', v_a.leave_count,
    'remaining_seconds', greatest(0, floor(extract(epoch from (v_a.started_at + interval '5 minutes' - now()))))::integer,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
               'question_id', q.id,
               'body', q.body,
               'choices', (select jsonb_agg(jsonb_build_object('position', pos, 'text', q.choices[(o.item -> 'choice_order' ->> (pos - 1))::integer])
                                            order by pos)
                             from generate_series(1, 4) pos),
               'chosen_position', (select pos from generate_series(1, 4) pos
                                    where (o.item -> 'choice_order' ->> (pos - 1))::integer = r.choice))
             order by o.idx)
        from jsonb_array_elements(v_a.question_order) with ordinality as o(item, idx)
        join public.qz_questions q on q.id = (o.item ->> 'question_id')::uuid
        left join public.qz_responses r on r.attempt_id = v_a.id and r.question_id = q.id), '[]'::jsonb)
  );
end;
$$;

-- 답 저장(자기 응시, 제출 전, 그 응시의 문항, 위치 1~4)(R-17, R-18, R-24)
create function public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_position integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_a      record;
  v_item   jsonb;
  v_choice integer;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select id, player_id, submitted_at, question_order into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found or v_a.player_id <> v_uid then raise exception '막힘: 자기 응시에만 답할 수 있음'; end if;
  if v_a.submitted_at is not null then raise exception '막힘: 제출한 답안은 바꿀 수 없음'; end if;
  if p_position is null or p_position not between 1 and 4 then raise exception '막힘: 선택지 위치는 1~4임'; end if;
  select item into v_item from jsonb_array_elements(v_a.question_order) item
   where item ->> 'question_id' = p_question_id::text;
  if v_item is null then raise exception '막힘: 이 응시의 문항이 아님'; end if;
  v_choice := (v_item -> 'choice_order' ->> (p_position - 1))::integer;
  insert into public.qz_responses (attempt_id, question_id, choice, saved_at)
  values (p_attempt_id, p_question_id, v_choice, now())
  on conflict (attempt_id, question_id) do update set choice = excluded.choice, saved_at = excluded.saved_at;
end;
$$;

-- 제출(자기 응시, 제출 전). 지각이면 0점(R-17, R-19~R-22, R-36, R-56)
create function public.qz_submit_attempt(p_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_a     record;
  v_late  boolean;
  v_score integer;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select id, player_id, started_at, submitted_at into v_a from public.qz_attempts where id = p_attempt_id for update;
  if not found or v_a.player_id <> v_uid then raise exception '막힘: 자기 응시만 제출할 수 있음'; end if;
  if v_a.submitted_at is not null then raise exception '막힘: 이미 제출했음'; end if;
  v_late := now() > v_a.started_at + interval '5 minutes';
  if v_late then
    v_score := 0;
  else
    select count(*) into v_score
      from public.qz_responses r
      join qz_private.qz_answer_keys k on k.question_id = r.question_id
     where r.attempt_id = p_attempt_id and r.choice = k.correct_choice;
  end if;
  update public.qz_attempts set submitted_at = now(), is_late = v_late, score = v_score where id = p_attempt_id;
  return jsonb_build_object('result', case when v_late then '지각' else '제출' end, 'score', v_score);
end;
$$;

revoke all on function public.qz_contest_status(uuid) from public, anon, authenticated;
revoke all on function public.qz_start_attempt(uuid) from public, anon, authenticated;
revoke all on function public.qz_get_attempt(uuid) from public, anon, authenticated;
revoke all on function public.qz_save_response(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.qz_submit_attempt(uuid) from public, anon, authenticated;
grant execute on function public.qz_contest_status(uuid) to anon, authenticated;
grant execute on function public.qz_start_attempt(uuid) to authenticated;
grant execute on function public.qz_get_attempt(uuid) to authenticated;
grant execute on function public.qz_save_response(uuid, uuid, integer) to authenticated;
grant execute on function public.qz_submit_attempt(uuid) to authenticated;

-- 7.5 내 답안과 순위표 (0008, PRD R-22, R-23, R-28~R-35, R-57)
create function public.qz_my_answers(p_contest_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_a        record;
  v_revealed boolean;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  select a.id, a.score, a.is_late, a.submitted_at, a.question_order, c.ends_at into v_a
    from public.qz_attempts a join public.qz_contests c on c.id = a.contest_id
   where a.contest_id = p_contest_id and a.player_id = v_uid;
  if not found then raise exception '막힘: 응시 기록이 없음'; end if;
  if v_a.submitted_at is null then raise exception '막힘: 제출한 뒤에 볼 수 있음'; end if;
  v_revealed := now() >= v_a.ends_at + interval '5 minutes';
  return jsonb_build_object(
    'score', v_a.score,
    'is_late', v_a.is_late,
    'revealed', v_revealed,
    'reveal_at', v_a.ends_at + interval '5 minutes',
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'body', q.body,
               'my_choice', case when r.choice is null then null else q.choices[r.choice] end,
               'correct_choice', case when v_revealed then q.choices[k.correct_choice] else null end)
             order by o.idx)
        from jsonb_array_elements(v_a.question_order) with ordinality as o(item, idx)
        join public.qz_questions q on q.id = (o.item ->> 'question_id')::uuid
        left join public.qz_responses r on r.attempt_id = v_a.id and r.question_id = q.id
        left join qz_private.qz_answer_keys k on k.question_id = q.id), '[]'::jsonb)
  );
end;
$$;

create function public.qz_leaderboard(p_contest_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('rank', rnk, 'name', display_name, 'score', score, 'elapsed', elapsed)
                            order by rnk, display_name), '[]'::jsonb)
    from (
      select rank() over (order by a.score desc, floor(extract(epoch from (a.submitted_at - a.started_at)))::integer asc) as rnk,
             p.display_name,
             a.score,
             floor(extract(epoch from (a.submitted_at - a.started_at)))::integer as elapsed
        from public.qz_attempts a
        join public.qz_profiles p on p.user_id = a.player_id
       where a.contest_id = p_contest_id and a.submitted_at is not null and not a.is_late
    ) t;
$$;

revoke all on function public.qz_my_answers(uuid) from public, anon, authenticated;
revoke all on function public.qz_leaderboard(uuid) from public, anon, authenticated;
grant execute on function public.qz_my_answers(uuid) to authenticated;
grant execute on function public.qz_leaderboard(uuid) to anon, authenticated;

-- 7.6 AI 초안의 사전 검사 (0009, PRD R-39)
create function public.qz_ai_precheck(p_contest_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_c      record;
  v_source text;
  v_call   record;
  v_today  date := (now() at time zone 'Asia/Seoul')::date;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;
  select setter_id, starts_at into v_c from public.qz_contests where id = p_contest_id;
  if not found or v_c.setter_id <> v_uid then raise exception '막힘: 자기 대회에서만 AI 초안을 만들 수 있음'; end if;
  if v_c.starts_at <= now() then raise exception '막힘: 시작한 대회에는 문항을 넣을 수 없음'; end if;
  select body into v_source from public.qz_sources where contest_id = p_contest_id;
  if v_source is null or btrim(v_source) = '' then raise exception '막힘: 자료를 먼저 저장해야 함'; end if;

  select last_called_at, day, day_count into v_call from public.qz_ai_calls where user_id = v_uid for update;
  if found then
    if v_call.last_called_at > now() - interval '10 seconds' then
      raise exception '막힘: AI 초안은 10초에 1번만 만들 수 있음';
    end if;
    if v_call.day = v_today and v_call.day_count >= 20 then
      raise exception '막힘: AI 초안은 하루 20번까지임';
    end if;
    update public.qz_ai_calls
       set last_called_at = now(),
           day_count = case when day = v_today then day_count + 1 else 1 end,
           day = v_today
     where user_id = v_uid;
  else
    insert into public.qz_ai_calls (user_id, last_called_at, day, day_count) values (v_uid, now(), v_today, 1);
  end if;
  return v_source;
end;
$$;

revoke all on function public.qz_ai_precheck(uuid) from public, anon, authenticated;
grant execute on function public.qz_ai_precheck(uuid) to authenticated;

-- 7.7 화면 이탈 기록 (0010, PRD R-25)
create function public.qz_record_leave(p_attempt_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_count integer;
  v_a     record;
begin
  if v_uid is null then raise exception '막힘: 로그인이 필요함'; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception '막힘: 익명 로그인으로는 할 수 없음';
  end if;

  update public.qz_attempts
     set leave_count = leave_count + 1, last_leave_at = now()
   where id = p_attempt_id and player_id = v_uid and submitted_at is null
     and (last_leave_at is null or last_leave_at < now() - interval '1 second')
  returning leave_count into v_count;
  if found then return v_count; end if;

  select player_id, submitted_at, leave_count into v_a from public.qz_attempts where id = p_attempt_id;
  if not found or v_a.player_id <> v_uid then raise exception '막힘: 자기 응시만 기록할 수 있음'; end if;
  if v_a.submitted_at is not null then raise exception '막힘: 제출한 응시는 기록하지 않음'; end if;
  return v_a.leave_count;  -- 1초 안의 중복: 세지 않고 지금 값을 돌려줌
end;
$$;

revoke all on function public.qz_record_leave(uuid) from public, anon, authenticated;
grant execute on function public.qz_record_leave(uuid) to authenticated;
