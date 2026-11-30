-- 2026-11-30 15:04 KST
--
-- 0005_qz_create_contest.sql
-- 만드는 것(설계 4.3절, 4.4절 qz_create_contest, 6.2절, 구현 계획 P-05, PRD R-07, R-11, R-12, R-49, R-59)
--   1. qz_contests의 열 권한에 created_at을 더함(anon, authenticated). 대회 목록을 새 대회가 위에 오게
--      정렬하는 데 씀(검토 기록부 F-29, 고치기 전 커밋 13b8bc5)
--   2. public.qz_create_contest(p_title text, p_starts_at text, p_ends_at text, p_source text) returns uuid
--      security definer, search_path = ''. 실행 권한은 authenticated에만 줌
-- 다루는 객체: public.qz_contests(열 권한, 행 추가), public.qz_sources(행 추가), public.qz_create_contest
--
-- 검사(실패하면 '막힘: <이유>' 예외)
--   - 부른 사람: auth.uid(). 로그인하지 않았거나 익명 토큰이면 거절. 역할이 setter여야 함(R-07)
--   - 대회 이름: btrim 뒤 1~100자
--   - 시각: qz_private.parse_kst로 바꿈(오프셋이 없으면 +09:00, 설계 6.2절, R-59)
--   - 시작 시각 > now()(R-11), 길이 6분 이상 24시간 이하(R-12)
--   - 자료: 20,000자 이하. 공백만이거나 비어 있으면 qz_sources 행을 넣지 않음(그 대회의 문항은
--     자료가 저장될 때까지 승인되지 않음, R-43)
--
-- 인자를 바꿀 때는 옛 판을 drop한 뒤 만듦(보안 검토 S-2)
-- 되돌리는 문장:
--   drop function if exists public.qz_create_contest(text, text, text, text);
--   revoke select (created_at) on table public.qz_contests from anon, authenticated;

grant select (created_at) on table public.qz_contests to anon, authenticated;

create or replace function public.qz_create_contest(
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
