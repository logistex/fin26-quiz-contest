-- 2026-11-30 15:08 KST
--
-- 0006_qz_question_functions.sql
-- 만드는 것(설계 4.4절, 구현 계획 P-06, PRD R-08~R-10, R-15, R-26, R-28, R-40, R-42~R-47, R-51, R-54, R-60)
--   public.qz_save_source(p_contest_id uuid, p_body text) returns void
--   public.qz_save_question(p_contest_id uuid, p_question_id uuid, p_body text, p_choices text[],
--     p_correct integer, p_criterion text, p_evidence text, p_evidence_source text, p_origin text) returns uuid
--   public.qz_delete_question(p_question_id uuid) returns void
--   public.qz_approve_question(p_question_id uuid) returns void
--   public.qz_setter_view(p_contest_id uuid) returns jsonb
--   모두 security definer, search_path = ''. 실행 권한은 authenticated에만 줌(설계 3.3절)
-- 공통 검사: auth.uid()가 있고 익명 토큰이 아님(설계 3.3절 조건 3). 실패는 '막힘: <이유>' 예외
-- 편집 함수 4개는 대회 행을 select ... for update로 잠근 뒤 starts_at > now()를 검사함(보안 검토 S-8)
-- 문항 id를 받는 함수는 qz_questions.contest_id에서 대회를 찾음(보안 검토 S-1)
-- 정답 테이블 qz_private.qz_answer_keys를 다루는 함수: qz_save_question(씀), qz_approve_question,
--   qz_setter_view(읽음). 설계 4.4절의 5개 가운데 3개임
--
-- 인자를 바꿀 때는 옛 판을 drop한 뒤 만듦(보안 검토 S-2)
-- 되돌리는 문장:
--   drop function if exists public.qz_setter_view(uuid);
--   drop function if exists public.qz_approve_question(uuid);
--   drop function if exists public.qz_delete_question(uuid);
--   drop function if exists public.qz_save_question(uuid, uuid, text, text[], integer, text, text, text, text);
--   drop function if exists public.qz_save_source(uuid, text);

-- 1. 자료 저장(R-15, R-43, R-46, 보안 검토 S-6)
create or replace function public.qz_save_source(p_contest_id uuid, p_body text)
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

-- 2. 문항 저장(새 문항이거나 같은 대회의 초안 수정)(R-08, R-09, R-10, R-15, R-40, R-60)
create or replace function public.qz_save_question(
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

-- 3. 문항 삭제(시작 전, 자기 대회)(R-09, R-15). 정답 행은 on delete cascade로 함께 지워짐
create or replace function public.qz_delete_question(p_question_id uuid)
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

-- 4. 승인(초안만, 승인 조건 4개)(R-15, R-42~R-45, R-47, R-54). origin은 보지 않음(R-47)
create or replace function public.qz_approve_question(p_question_id uuid)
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

-- 5. 출제자 화면(자기 대회만)(R-26, R-28, R-51)
create or replace function public.qz_setter_view(p_contest_id uuid)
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
