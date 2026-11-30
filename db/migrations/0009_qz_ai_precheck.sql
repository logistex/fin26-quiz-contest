-- 2026-11-30 15:19 KST
--
-- 0009_qz_ai_precheck.sql
-- 만드는 것(설계 4.4절 qz_ai_precheck, 6.3절, 구현 계획 P-09, PRD R-39, 보안 검토 S-3)
--   public.qz_ai_precheck(p_contest_id uuid) returns text   -- authenticated
--   security definer, search_path = ''. OpenRouter를 부르기 전에 서버가 부름
-- 검사(실패하면 '막힘: <이유>' 예외): 로그인, 익명 아님, 자기 대회, 시작 전, 자료가 있음,
--   마지막 호출에서 10초가 지남, 오늘(한국 날짜) 호출이 20회 미만. 통과하면 qz_ai_calls를 갱신하고 자료를 돌려줌
-- 다루는 객체: public.qz_ai_calls(행 추가와 갱신), public.qz_ai_precheck
--
-- 되돌리는 문장: drop function if exists public.qz_ai_precheck(uuid);

create or replace function public.qz_ai_precheck(p_contest_id uuid)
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
