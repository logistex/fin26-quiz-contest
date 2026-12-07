-- 2026-12-07 21:56 KST
--
-- 0011_qz_revoke_unused_service_role_privileges.sql
-- 하는 일(설계 4.3절의 service_role 불릿): public의 qz_ 테이블 7개에서 service_role이 쓰지 않는
--   권한 3개(REFERENCES, TRIGGER, MAINTAIN)를 회수함. 남는 권한은 SELECT, INSERT, UPDATE, DELETE, TRUNCATE임
-- 이유: service_role 키를 쓰는 곳은 scripts/seed-grading-accounts.mjs 1개이며 qz_profiles의 조회, 추가,
--   수정만 함(최소 권한). 이 권한들은 Supabase가 public 스키마의 새 테이블에 기본으로 붙인 것임
-- 원격 DB: 총괄이 2026-12-07 21:53에 Supabase MCP apply_migration으로 같은 문장을 적용함
--   (이름 qz_revoke_unused_service_role_privileges)
-- 다루는 객체: public.qz_ 테이블 7개의 service_role 권한뿐임. qz_private.qz_answer_keys는 넣지 않음
-- MAINTAIN은 Postgres 17부터 있는 권한임
--
-- 되돌리는 문장: grant references, trigger, maintain on table public.qz_ai_calls, public.qz_attempts,
--   public.qz_contests, public.qz_profiles, public.qz_questions, public.qz_responses, public.qz_sources
--   to service_role;

revoke references, trigger, maintain on table public.qz_ai_calls, public.qz_attempts, public.qz_contests, public.qz_profiles, public.qz_questions, public.qz_responses, public.qz_sources from service_role;
