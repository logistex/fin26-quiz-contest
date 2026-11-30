-- 2026-11-30 14:26 KST
--
-- 0001_qz_tables.sql
-- 만드는 것(설계 4.1절~4.3절, 구현 계획 P-02)
--   - 스키마 qz_private, 그리고 public, anon, authenticated에서 그 스키마의 권한 회수
--   - 테이블 8개: public.qz_profiles, public.qz_contests, public.qz_sources,
--     public.qz_questions, public.qz_attempts, public.qz_responses,
--     public.qz_ai_calls, qz_private.qz_answer_keys
--   - 설계 4.2절의 제약(CHECK, FK, unique, 기본값)
--   - 8개 테이블의 RLS, 정책 2개(qz_profiles_select_own, qz_contests_select_all)
--   - 테이블마다 권한 회수 뒤 설계 4.3절 표의 권한만 부여
-- 다루는 객체: qz_ 테이블, qz_ 정책, 스키마 qz_private뿐임. auth.users는 FK로 참조만 함
--
-- 다시 실행: create ... if not exists라 테이블이 이미 있으면 정의를 바꾸지 않음.
--   열이나 제약을 바꾸려면 alter table 문장을 새 마이그레이션 파일에 씀
--
-- 되돌리는 문장(0003, 0002를 먼저 되돌린 뒤 이 순서대로 실행함.
--   테이블을 지우면 그 테이블의 정책, 트리거, 권한도 함께 지워짐)
--   drop table if exists qz_private.qz_answer_keys;
--   drop table if exists public.qz_responses;
--   drop table if exists public.qz_attempts;
--   drop table if exists public.qz_ai_calls;
--   drop table if exists public.qz_questions;
--   drop table if exists public.qz_sources;
--   drop table if exists public.qz_contests;
--   drop table if exists public.qz_profiles;
--   drop schema if exists qz_private;

-- 1. 스키마 qz_private (설계 3.4절)
create schema if not exists qz_private;
revoke all on schema qz_private from public, anon, authenticated;

-- 2. 테이블과 제약 (설계 4.2절)

create table if not exists public.qz_profiles (
  user_id      uuid primary key references auth.users (id),
  display_name text not null
    check (char_length(btrim(display_name)) between 1 and 30
           and position('@' in display_name) = 0),
  role         text not null check (role in ('setter', 'player')),
  created_at   timestamptz not null default now()
);

create table if not exists public.qz_contests (
  id         uuid primary key default gen_random_uuid(),
  setter_id  uuid not null references public.qz_profiles (user_id),
  title      text not null check (char_length(title) between 1 and 100),
  starts_at  timestamptz not null,
  ends_at    timestamptz not null,
  created_at timestamptz not null default now(),
  constraint qz_contests_duration_check
    check (ends_at - starts_at between interval '6 minutes' and interval '24 hours')
);

create table if not exists public.qz_sources (
  contest_id uuid primary key references public.qz_contests (id),
  body       text not null check (char_length(body) between 1 and 20000),
  updated_at timestamptz not null default now()
);

-- choices: 빈 배열('{}')은 array_ndims 등이 null을 내어 CHECK를 통과하므로 전체를 "is true"로 감쌈.
-- 하한이 1이 아닌 배열('[0:3]={...}')은 choices[4]가 null이 되므로 array_lower = 1도 검사함
create table if not exists public.qz_questions (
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

create table if not exists public.qz_attempts (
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

create table if not exists public.qz_responses (
  attempt_id  uuid not null references public.qz_attempts (id),
  question_id uuid not null references public.qz_questions (id),
  choice      smallint not null check (choice between 1 and 4),
  saved_at    timestamptz not null default now(),
  primary key (attempt_id, question_id)
);

create table if not exists public.qz_ai_calls (
  user_id        uuid primary key references public.qz_profiles (user_id),
  last_called_at timestamptz not null default now(),
  day            date not null,
  day_count      integer not null default 0 check (day_count >= 0)
);

create table if not exists qz_private.qz_answer_keys (
  question_id    uuid primary key references public.qz_questions (id) on delete cascade,
  correct_choice smallint not null check (correct_choice between 1 and 4)
);

-- 3. RLS (설계 4.3절: 8개 모두 켬)
alter table public.qz_profiles       enable row level security;
alter table public.qz_contests       enable row level security;
alter table public.qz_sources        enable row level security;
alter table public.qz_questions      enable row level security;
alter table public.qz_attempts       enable row level security;
alter table public.qz_responses      enable row level security;
alter table public.qz_ai_calls       enable row level security;
alter table qz_private.qz_answer_keys enable row level security;

-- 4. 정책 2개 (설계 4.3절 표). create policy에는 if not exists가 없어 먼저 지움
drop policy if exists qz_profiles_select_own on public.qz_profiles;
create policy qz_profiles_select_own on public.qz_profiles
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists qz_contests_select_all on public.qz_contests;
create policy qz_contests_select_all on public.qz_contests
  for select to anon, authenticated
  using (true);

-- 5. 권한 (설계 4.3절 표). 테이블 권한을 회수하면 열 단위 권한도 함께 회수됨
revoke all on table public.qz_profiles from anon, authenticated, public;
grant select on table public.qz_profiles to authenticated;

revoke all on table public.qz_contests from anon, authenticated, public;
grant select (id, title, starts_at, ends_at) on table public.qz_contests to anon;
grant select (id, title, starts_at, ends_at, setter_id) on table public.qz_contests to authenticated;

revoke all on table public.qz_sources        from anon, authenticated, public;
revoke all on table public.qz_questions      from anon, authenticated, public;
revoke all on table public.qz_attempts       from anon, authenticated, public;
revoke all on table public.qz_responses      from anon, authenticated, public;
revoke all on table public.qz_ai_calls       from anon, authenticated, public;
revoke all on table qz_private.qz_answer_keys from anon, authenticated, public;
