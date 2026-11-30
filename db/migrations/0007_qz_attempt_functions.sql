-- 2026-11-30 15:15 KST
--
-- 0007_qz_attempt_functions.sql
-- 만드는 것(설계 4.4절, 구현 계획 P-07, PRD R-06, R-13, R-14, R-16~R-24, R-27, R-55, R-56)
--   public.qz_contest_status(p_contest_id uuid) returns jsonb          -- anon, authenticated
--   public.qz_start_attempt(p_contest_id uuid) returns uuid             -- authenticated
--   public.qz_get_attempt(p_contest_id uuid) returns jsonb              -- authenticated
--   public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_position integer) returns void
--   public.qz_submit_attempt(p_attempt_id uuid) returns jsonb           -- authenticated
--   모두 security definer, search_path = ''. 실패는 '막힘: <이유>' 예외
-- 정답 테이블을 읽는 함수는 qz_submit_attempt뿐임(채점). qz_get_attempt와 qz_contest_status는 읽지 않음(설계 4.4절)
-- question_order: [{"question_id": "...", "choice_order": [3,1,4,2]}, ...] 배열. choice_order[위치] = 섞기 전 번호.
--   화면으로 보내지 않음(보안 검토 S-7)
--
-- 인자를 바꿀 때는 옛 판을 drop한 뒤 만듦(보안 검토 S-2)
-- 되돌리는 문장:
--   drop function if exists public.qz_submit_attempt(uuid);
--   drop function if exists public.qz_save_response(uuid, uuid, integer);
--   drop function if exists public.qz_get_attempt(uuid);
--   drop function if exists public.qz_start_attempt(uuid);
--   drop function if exists public.qz_contest_status(uuid);

-- 1. 대회 상태(읽기만 함. 정답과 남의 응시를 돌려주지 않음)(R-13, R-14, R-16, R-55)
create or replace function public.qz_contest_status(p_contest_id uuid)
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

-- 2. 응시 시작(R-06, R-13, R-14, R-16, R-24). 대회 행을 잠근 뒤 시각을 검사함(보안 검토 S-8)
create or replace function public.qz_start_attempt(p_contest_id uuid)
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

-- 3. 응시 내용(자기 응시만). 섞기 전 번호와 정답은 돌려주지 않음(R-18, R-24, R-27, 보안 검토 S-7)
create or replace function public.qz_get_attempt(p_contest_id uuid)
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

-- 4. 답 저장(자기 응시, 제출 전, 그 응시의 문항, 위치 1~4)(R-17, R-18, R-24)
create or replace function public.qz_save_response(p_attempt_id uuid, p_question_id uuid, p_position integer)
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

-- 5. 제출(자기 응시, 제출 전). 지각이면 0점(R-17, R-19~R-22, R-36, R-56)
create or replace function public.qz_submit_attempt(p_attempt_id uuid)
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
