-- 2026-11-30 14:26 KST
--
-- 0002_qz_private_helpers.sql
-- 만드는 것(설계 3.4절, 4.4절 「승인 조건의 판정 방식」, 6.2절, 구현 계획 P-02)
--   - qz_private.parse_kst(text) returns timestamptz: 시각 글을 한국 시각 기준으로 바꿈
--   - qz_private.norm(text) returns text: 승인 조건을 판정하기 전의 글 정규화
--   - qz_private.has_superlative(text) returns boolean: 최상급 표현이 있는지
--   - 3개 모두 set search_path = '', 실행 권한을 public, anon, authenticated에서 회수
-- 다루는 객체: 스키마 qz_private의 함수 3개뿐임(0001이 만든 스키마가 있어야 함)
--
-- 다시 실행: create or replace라 같은 인자의 함수는 본문만 바뀜. 실행 권한 회수도 다시 실행됨.
--   인자(형이나 개수)를 바꿀 때는 create or replace가 새 오버로드를 만들므로,
--   옛 판을 아래 drop 문장으로 먼저 지운 뒤 새 판을 만듦(설계 3.3절 조건 2)
--
-- 되돌리는 문장(0003을 먼저 되돌린 뒤 이 순서대로 실행함)
--   drop function if exists qz_private.has_superlative(text);
--   drop function if exists qz_private.norm(text);
--   drop function if exists qz_private.parse_kst(text);

-- 1. parse_kst (설계 6.2절)
--   - 받는 꼴: YYYY-MM-DDTHH:mm 또는 YYYY-MM-DDTHH:mm:ss, 그 뒤에 선택으로 Z 또는 +/-hh:mm
--   - 오프셋이 있으면 그대로, 없으면 +09:00을 붙임
--   - 그 밖의 꼴(소수 초, 공백 구분, 날짜만 등), null, 실제로 없는 날짜(2026-02-30 등)는
--     '막힘: 시각 형식' 예외
--   - 시는 00~23, 분과 초는 00~59만 받음(Postgres가 받는 24:00과 60초를 막음)
create or replace function qz_private.parse_kst(p_value text)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_value is null
     or p_value !~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?(Z|[+-]\d{2}:\d{2})?$' then
    raise exception '막힘: 시각 형식';
  end if;

  if p_value ~ '(Z|[+-]\d{2}:\d{2})$' then
    return p_value::timestamptz;
  end if;
  return (p_value || '+09:00')::timestamptz;
exception
  when data_exception then
    raise exception '막힘: 시각 형식';
end;
$$;

revoke all on function qz_private.parse_kst(text) from public, anon, authenticated;

-- 2. norm (설계 4.4절 「승인 조건의 판정 방식」)
--   순서: NFC \u2192 형식 문자(Unicode Cf) 제거 \u2192 연속한 공백과 줄바꿈을 공백 1개로 \u2192 앞뒤 공백 제거
--   - 형식 문자: U+00AD, U+061C, U+180E, U+200B~U+200F, U+202A~U+202E, U+2060~U+2064,
--     U+2066~U+206F, U+FEFF (Postgres 정규식에 \p{Cf}가 없어 목록으로 씀)
--   - 공백: \s(공백, 탭, 줄바꿈 등)와 U+0085, U+00A0, U+1680, U+2000~U+200A, U+2028, U+2029,
--     U+202F, U+205F, U+3000(전각 공백)
--   - null을 받으면 null을 돌려줌
create or replace function qz_private.norm(p_text text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select btrim(
    regexp_replace(
      regexp_replace(
        normalize(p_text, NFC),
        '[\u00AD\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]',
        '', 'g'),
      '[\s\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+',
      ' ', 'g'),
    ' ');
$$;

revoke all on function qz_private.norm(text) from public, anon, authenticated;

-- 3. has_superlative (공고 2.5절 3번, 설계 4.4절)
--   정규화한 글에 「가장」, 「최초」, 「최고」, 「제일」, 「최대」, 「최소」 가운데 하나가 있으면 true.
--   본문과 선택지 4개에 1번씩 부름. 안에서 norm을 다시 적용함(정규화한 글을 받아도 결과가 같음).
--   null을 받으면 false
create or replace function qz_private.has_superlative(p_text text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(qz_private.norm(p_text) ~ '(가장|최초|최고|제일|최대|최소)', false);
$$;

revoke all on function qz_private.has_superlative(text) from public, anon, authenticated;
