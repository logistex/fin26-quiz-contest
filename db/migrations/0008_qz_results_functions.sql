-- 2026-11-30 15:18 KST
--
-- 0008_qz_results_functions.sql
-- 만드는 것(설계 4.4절, 구현 계획 P-08, PRD R-22, R-23, R-28~R-35, R-57)
--   public.qz_my_answers(p_contest_id uuid) returns jsonb    -- authenticated
--   public.qz_leaderboard(p_contest_id uuid) returns jsonb   -- anon, authenticated
--   모두 security definer, search_path = ''
-- 정답 공개 시각: 종료 시각 + 5분(R-28). qz_my_answers는 그 전에는 정답 선택지의 글을 돌려주지 않음
-- 순위: 제출했고 지각이 아닌 응시만, rank() over (order by score desc, elapsed asc)(R-23, R-32, R-34)
-- 순위표는 순위, display_name, 점수, 걸린 초만 돌려줌. 이메일과 사용자 번호는 돌려주지 않음(R-33)
--
-- 인자를 바꿀 때는 옛 판을 drop한 뒤 만듦(보안 검토 S-2)
-- 되돌리는 문장:
--   drop function if exists public.qz_leaderboard(uuid);
--   drop function if exists public.qz_my_answers(uuid);

create or replace function public.qz_my_answers(p_contest_id uuid)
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

create or replace function public.qz_leaderboard(p_contest_id uuid)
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
