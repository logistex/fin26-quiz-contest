-- 2026-12-08 18:20 KST
--
-- 0012_qz_revoke_truncate_from_service_role.sql
-- 하는 일(설계 4.3절의 service_role 불릿): public의 qz_ 테이블 7개에서 service_role이 쓰지 않는
--   권한 1개(TRUNCATE)를 회수함. 남는 권한은 SELECT, INSERT, UPDATE, DELETE임
-- 이유: service_role 키를 쓰는 곳은 scripts/seed-grading-accounts.mjs 1개이며 qz_profiles의 조회, 추가,
--   수정만 함(최소 권한). 0011에서는 TRUNCATE의 회수를 정하지 않고 남겼으며, 저자가 2026-12-08에
--   승인함(docs/3_review/저자의견_261208.md 2장의 43번과 43(승인) 행)
-- 원격 DB: 총괄08이 2026-12-08 18:19에 Supabase MCP apply_migration으로 같은 문장을 적용함
--   (이름 qz_revoke_truncate_from_service_role). 적용한 뒤 18:19:52에 조회한 service_role의 권한은
--   7개 테이블 모두 DELETE, INSERT, SELECT, UPDATE였음. 행은 지우지 않았음
-- 다루는 객체: public.qz_ 테이블 7개의 service_role 권한뿐임. qz_private.qz_answer_keys는 넣지 않음
--
-- 되돌리는 문장: grant truncate on table public.qz_ai_calls, public.qz_attempts,
--   public.qz_contests, public.qz_profiles, public.qz_questions, public.qz_responses, public.qz_sources
--   to service_role;

revoke truncate on table public.qz_ai_calls, public.qz_attempts, public.qz_contests, public.qz_profiles, public.qz_questions, public.qz_responses, public.qz_sources from service_role;
