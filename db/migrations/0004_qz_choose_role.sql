-- 2026-11-30 14:54 KST
--
-- 0004_qz_choose_role.sql
-- 만드는 것(설계 4.4절 qz_choose_role, 구현 계획 P-03, PRD R-03, R-04, R-05, R-33)
--   - public.qz_choose_role(p_role text, p_display_name text) returns void
--     security definer, search_path = ''. 프로필 행이 없을 때만 1번 넣음
--   - 실행 권한: public, anon, authenticated에서 회수한 뒤 authenticated에만 줌(설계 3.3절 조건 2)
-- 다루는 객체: public.qz_choose_role, public.qz_profiles(행 추가)뿐임
--
-- 검사(실패하면 '막힘: <이유>' 예외)
--   - 부른 사람: auth.uid()로 정함. 로그인하지 않았거나 익명 로그인 토큰이면 거절(설계 3.3절 조건 3)
--   - 이미 프로필이 있으면 거절(역할은 1번만 정함, R-05)
--   - 역할은 setter 또는 player
--   - 표시 이름은 btrim 뒤 1~30자, '@'를 넣지 못함(R-04, R-33, 보안 검토 S-11)
--
-- 인자를 바꿀 때는 옛 판을 drop한 뒤 만듦(오버로드가 남지 않게 함, 보안 검토 S-2)
-- 되돌리는 문장: drop function if exists public.qz_choose_role(text, text);

create or replace function public.qz_choose_role(p_role text, p_display_name text)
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
