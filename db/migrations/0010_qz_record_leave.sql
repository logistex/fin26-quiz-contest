-- 2026-11-30 15:37 KST
--
-- 0010_qz_record_leave.sql
-- 만드는 것(설계 4.4절 qz_record_leave, 6.4절, 구현 계획 P-12, PRD R-25, 보안 검토 S-9)
--   public.qz_record_leave(p_attempt_id uuid) returns integer   -- authenticated
--   security definer, search_path = ''. 지금 leave_count를 돌려줌
-- 검사: 로그인, 익명 아님, 자기 응시, 제출 전. 실패는 '막힘: <이유>' 예외
-- 1초 안의 중복은 세지 않음. 문장 1개(update ... where ... and (last_leave_at is null or
--   last_leave_at < now() - interval '1 second') returning)로 처리해 동시 요청에서도 1번만 셈(S-9)
-- 이 횟수는 점수에 영향을 주지 않음(R-25)
--
-- 되돌리는 문장: drop function if exists public.qz_record_leave(uuid);

create or replace function public.qz_record_leave(p_attempt_id uuid)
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
