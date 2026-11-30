// 2026-11-30 15:50 KST
// Token-based rejection tests from the test plan, chapters 3 and 4 (the ones not already covered by
// check-p05/p06/p10-flow and 총괄02's boundary runs). One line per test: id | expected | actual | 통과/실패.
//
// Remote (grading accounts, passwords from .env.local, values never printed):
//   node --env-file=.env.local scripts/check-rules.mjs > db/checks/<날짜>_규칙시험.txt
// Local dry run (PostgREST on a local Postgres with migrations 0001~0010; tokens are minted locally):
//   CHECK_LOCAL_JWT_SECRET=<secret> NEXT_PUBLIC_SUPABASE_URL=http://localhost:3125 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=x \
//     node scripts/check-rules.mjs
// Creates two contests whose titles start with "[시험용] " and waits about 80 seconds for one to start.
// Uses 2 of setter1's 20 AI prechecks for the day.
import crypto from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const localSecret = process.env.CHECK_LOCAL_JWT_SECRET;
const rest = localSecret ? url : `${url}/rest/v1`;

const ACCOUNTS = {
  A: { email: "haewoong150+setter1@gmail.com", env: "GRADING_SETTER1_PASSWORD", local: "00000000-0000-0000-0000-0000000000b1" },
  B: { email: "haewoong150+setter2@gmail.com", env: "GRADING_SETTER2_PASSWORD", local: "00000000-0000-0000-0000-0000000000b2" },
  P: { email: "haewoong150+player1@gmail.com", env: "GRADING_PLAYER1_PASSWORD", local: "00000000-0000-0000-0000-0000000000a1" },
  Q: { email: "haewoong150+player2@gmail.com", env: "GRADING_PLAYER2_PASSWORD", local: "00000000-0000-0000-0000-0000000000a2" },
  N1: { email: "qz-test-n1@example.com", env: "TEST_N1_PASSWORD", local: "00000000-0000-0000-0000-0000000000c1" },
};
for (const n of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", ...(localSecret ? [] : Object.values(ACCOUNTS).map((a) => a.env))]) {
  if (!process.env[n]) { console.error(`환경 변수 ${n}이 비어 있음`); process.exit(1); }
}

function mint(sub) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${body}.${crypto.createHmac("sha256", localSecret).update(body).digest("base64url")}`;
}
async function token(name) {
  const a = ACCOUNTS[name];
  if (localSecret) return mint(a.local);
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email: a.email, password: process.env[a.env] }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`${name} 로그인 실패(HTTP ${r.status})`);
  return j.access_token;
}
async function call(method, path, body, bearer, extra = {}) {
  const headers = { apikey: key, "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...extra };
  const r = await fetch(`${rest}/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  let value = null;
  try { value = text ? JSON.parse(text) : null; } catch { value = null; }
  return { status: r.status, text, value };
}
const rpc = (fn, args, bearer) => call("POST", `rpc/${fn}`, args, bearer);
const summary = (res) => {
  const m = res.value && typeof res.value === "object" && !Array.isArray(res.value) && res.value.message;
  return `HTTP ${res.status}${m ? ` ${res.value.code ?? ""} ${String(m).slice(0, 70)}` : ` ${res.text.slice(0, 70)}`}`;
};
let pass = 0, fail = 0;
function check(id, expected, res, mode) {
  const ok = mode === null ? blocked(res)
    : mode === "ok" ? ok200(res)
    : mode === "denied" ? denied(res)
    : mode === "rejected" ? res.status >= 400
    : mode === "fail" ? false
    : typeof mode === "function" ? (blocked(res) || denied(res))
    : Boolean(mode);
  if (ok) pass++; else fail++;
  console.log(`${id} | 기대: ${expected} | 실제: ${summary(res)} | ${ok ? "통과" : "실패"}`);
}
const blocked = (r) => r.status >= 400 && r.value?.message?.startsWith?.("막힘:");
const denied = (r) => r.status >= 400 && r.value?.code === "42501";
const ok200 = (r) => r.status >= 200 && r.status < 300;
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 16);

const T = { A: await token("A"), B: await token("B"), P: await token("P"), Q: await token("Q"), N1: await token("N1") };
const stamp = kst(new Date()).slice(11).replace(":", "");
const source = "규칙 시험 문장 1번은 하나다.\n규칙 시험 문장 2번은 둘이다.\n규칙 시험 문장 3번은 셋이다.\n규칙 시험 문장 4번은 넷이다.\n규칙 시험 문장 5번은 다섯이다.\n태양계에서 가장 큰 행성은 목성이다.";
const q = (contest, fields = {}) => ({ p_contest_id: contest, p_question_id: null, p_body: "질문", p_choices: ["가", "나", "다", "라"], p_correct: 1, p_criterion: "", p_evidence: "규칙 시험 문장 1번은 하나다.", p_evidence_source: "시험 자료", p_origin: "manual", ...fields });
console.log(`규칙 시험, ${new Date().toISOString()}, ${localSecret ? "로컬 드라이런" : "원격"}`);

// C1: starts in 3 hours (before-start tests). C2: starts in about a minute (after-start tests).
const c1 = (await rpc("qz_create_contest", { p_title: `[시험용] 시험-규칙1-${stamp}`, p_starts_at: kst(new Date(Date.now() + 3 * 3600e3)), p_ends_at: kst(new Date(Date.now() + 4 * 3600e3)), p_source: source }, T.A)).value;
const startAt = new Date(Date.now() + 75_000); startAt.setUTCSeconds(0, 0); startAt.setUTCMinutes(startAt.getUTCMinutes() + 1);
const c2 = (await rpc("qz_create_contest", { p_title: `[시험용] 시험-규칙2-${stamp}`, p_starts_at: kst(startAt), p_ends_at: kst(new Date(startAt.getTime() + 60 * 60_000)), p_source: source }, T.A)).value;
const approvedIds = [];
for (let i = 1; i <= 5; i++) {
  const id = (await rpc("qz_save_question", q(c2, { p_body: `${i}번 문장은?`, p_choices: [`${i}-가`, `${i}-나`, `${i}-다`, `${i}-라`], p_correct: 2, p_evidence: `규칙 시험 문장 ${i}번은 ${["하나", "둘", "셋", "넷", "다섯"][i - 1]}${i === 1 ? "다" : "이다"}.` }), T.A)).value;
  await rpc("qz_approve_question", { p_question_id: id }, T.A);
  approvedIds.push(id);
}
const c2draft = (await rpc("qz_save_question", q(c2, { p_body: "초안" }), T.A)).value;
const c1approved = (await rpc("qz_save_question", q(c1, { p_body: "C1 승인" }), T.A)).value;
await rpc("qz_approve_question", { p_question_id: c1approved }, T.A);

console.log("\n== 시작 전(C1)");
check("T-14", "역할 다시 정하기 막힘", await rpc("qz_choose_role", { p_role: "setter", p_display_name: "바꿈" }, T.P), (r) => r);
check("T-14", "PATCH qz_profiles 권한 오류", await call("PATCH", `qz_profiles?user_id=eq.${localSecret ? ACCOUNTS.P.local : "00000000-0000-0000-0000-000000000000"}`, { role: "setter" }, T.P), (r) => r);
check("T-18", "응시자의 문항 저장 막힘", await rpc("qz_save_question", q(c1), T.P), null);
check("T-18", "다른 출제자의 문항 저장 막힘", await rpc("qz_save_question", q(c1), T.B), null);
check("T-19", "승인한 문항 수정 막힘", await rpc("qz_save_question", q(c1, { p_question_id: c1approved, p_body: "바꿈" }), T.A), null);
check("T-21", "지난 시각 시작 막힘", await rpc("qz_create_contest", { p_title: "[시험용] x", p_starts_at: kst(new Date(Date.now() - 3600e3)), p_ends_at: kst(new Date(Date.now() + 3600e3)), p_source: "" }, T.A), null);
check("T-23", "시작 전 응시 막힘", await rpc("qz_start_attempt", { p_contest_id: c1 }, T.P), null);
for (const [label, body] of [["가장", "가장 큰 것은?"], ["최초", "최초의 것은?"], ["최고", "최고의 것은?"], ["제일", "제일 큰 것은?"], ["최대", "최대인 것은?"], ["최소", "최소인 것은?"]]) {
  const id = (await rpc("qz_save_question", q(c1, { p_body: body }), T.A)).value;
  check("T-50", `「${label}」에 판단 기준 없음 → 승인 막힘`, await rpc("qz_approve_question", { p_question_id: id }, T.A), null);
}
{
  const id = (await rpc("qz_save_question", q(c1, { p_choices: ["가", "나", "다", "최대"] }), T.A)).value;
  check("T-50", "선택지의 「최대」 → 승인 막힘", await rpc("qz_approve_question", { p_question_id: id }, T.A), null);
  const ok = (await rpc("qz_save_question", q(c1, { p_body: "가장 큰 행성은?", p_choices: ["목성", "토성", "지구", "화성"], p_criterion: "지름, 2026년 기준", p_evidence: "태양계에서 가장 큰 행성은 목성이다." }), T.A)).value;
  check("T-50", "판단 기준을 채우면 승인", await rpc("qz_approve_question", { p_question_id: ok }, T.A), "ok");
}
{
  const bad = (await rpc("qz_save_question", q(c1, { p_body: "T-51a", p_evidence: "자료에 없는 문장" }), T.A)).value;
  check("T-51", "자료에 없는 근거 → 막힘", await rpc("qz_approve_question", { p_question_id: bad }, T.A), null);
  const good = (await rpc("qz_save_question", q(c1, { p_body: "T-51b", p_evidence: "규칙 시험   문장\n2번은 둘이다." }), T.A)).value;
  check("T-51", "공백과 줄바꿈만 다른 근거 → 승인", await rpc("qz_approve_question", { p_question_id: good }, T.A), "ok");
  const dup = (await rpc("qz_save_question", q(c1, { p_body: "T-53", p_choices: ["가", "가", "나", "다"] }), T.A)).value;
  check("T-53", "같은 선택지 → 막힘", await rpc("qz_approve_question", { p_question_id: dup }, T.A), null);
  const ai = (await rpc("qz_save_question", q(c1, { p_body: "T-55", p_origin: "ai", p_evidence: "없는 문장" }), T.A)).value;
  check("T-55", "AI 초안도 같은 조건 → 막힘", await rpc("qz_approve_question", { p_question_id: ai }, T.A), null);
  const zw = (await rpc("qz_save_question", q(c1, { p_body: "가\u200B장 큰 것은?" }), T.A)).value;
  check("T-66", "폭 없는 공백이 낀 「가장」 → 막힘", await rpc("qz_approve_question", { p_question_id: zw }, T.A), null);
  const nfd = (await rpc("qz_save_question", q(c1, { p_body: "가장 큰 것은?".normalize("NFD") }), T.A)).value;
  check("T-66", "NFD로 쓴 「가장」 → 막힘", await rpc("qz_approve_question", { p_question_id: nfd }, T.A), null);
  const zwev = (await rpc("qz_save_question", q(c1, { p_body: "T-66c", p_evidence: "규칙 시험 문장 3번은\u200B 셋이다." }), T.A)).value;
  check("T-66", "근거의 폭 없는 공백은 지우고 대조 → 승인", await rpc("qz_approve_question", { p_question_id: zwev }, T.A), "ok");
}
check("T-67", "승인한 근거가 없는 새 자료 → 막힘", await rpc("qz_save_source", { p_contest_id: c1, p_body: "전혀 다른 글" }, T.A), null);
check("T-75", "선택지 5개 → 막힘(제약 이름이 보이지 않음)", await rpc("qz_save_question", q(c1, { p_choices: ["1", "2", "3", "4", "5"] }), T.A), null);
check("T-75", "본문 100만 자 → 막힘", await rpc("qz_save_question", q(c1, { p_body: "가".repeat(1_000_000) }), T.A), null);
{
  const e = (await rpc("qz_create_contest", { p_title: `[시험용] 시험-빈자료-${stamp}`, p_starts_at: kst(new Date(Date.now() + 3 * 3600e3)), p_ends_at: kst(new Date(Date.now() + 4 * 3600e3)), p_source: "" }, T.A)).value;
  const id = (await rpc("qz_save_question", q(e), T.A)).value;
  check("T-122", "자료가 빈 대회 → 승인 막힘", await rpc("qz_approve_question", { p_question_id: id }, T.A), null);
}
check("T-48", "AI 사전 검사 첫 호출 → 자료", await rpc("qz_ai_precheck", { p_contest_id: c1 }, T.A), "ok");
check("T-48", "10초 안의 두 번째 → 막힘", await rpc("qz_ai_precheck", { p_contest_id: c1 }, T.A), null);
check("T-125", "다른 출제자의 사전 검사 → 막힘", await rpc("qz_ai_precheck", { p_contest_id: c1 }, T.B), null);
check("T-125", "응시자의 사전 검사 → 막힘", await rpc("qz_ai_precheck", { p_contest_id: c1 }, T.P), null);
check("T-125", "토큰 없는 사전 검사 → 권한 오류", await rpc("qz_ai_precheck", { p_contest_id: c1 }, null), "denied");
check("T-126", "표시 이름 공백 3개 → 막힘", await rpc("qz_choose_role", { p_role: "player", p_display_name: "   " }, T.N1), null);
check("T-126", "표시 이름 31자 → 막힘", await rpc("qz_choose_role", { p_role: "player", p_display_name: "가".repeat(31) }, T.N1), null);
check("T-87", "표시 이름에 @ → 막힘", await rpc("qz_choose_role", { p_role: "player", p_display_name: "a@b.com" }, T.N1), null);
check("T-128", "N1이 qz_profiles에 직접 넣기 → 권한 오류", await call("POST", "qz_profiles", { user_id: localSecret ? ACCOUNTS.N1.local : "00000000-0000-0000-0000-000000000000", display_name: "x", role: "setter" }, T.N1), "denied");
check("T-128", "출제자가 qz_questions에 직접 넣기 → 권한 오류", await call("POST", "qz_questions", { contest_id: c1, body: "x", choices: ["a", "b", "c", "d"], approved: true }, T.A), "denied");
for (const t of ["qz_sources", "qz_attempts", "qz_ai_calls"]) check("T-128", `응시자의 ${t} 읽기 → 권한 오류`, await call("GET", `${t}?select=*`, undefined, T.P), "denied");
{
  const r = await call("GET", "qz_profiles?select=user_id", undefined, T.P);
  check("T-128", "응시자의 qz_profiles 읽기 → 자기 행 1개", r, Array.isArray(r.value) && r.value.length === 1 ? "ok" : "fail");
}

console.log(`\n== C2가 시작하기를 기다림(${kst(startAt)} 한국 시각)`);
await new Promise((r) => setTimeout(r, Math.max(0, startAt.getTime() - Date.now() + 2000)));
check("T-16", "출제자의 자기 대회 응시 → 막힘", await rpc("qz_start_attempt", { p_contest_id: c2 }, T.A), null);
check("T-16", "다른 출제자의 응시 → 허용", await rpc("qz_start_attempt", { p_contest_id: c2 }, T.B), "ok");
const startP = await rpc("qz_start_attempt", { p_contest_id: c2 }, T.P);
check("T-30", "응시자1 시작", startP, "ok");
check("T-28", "두 번째 시작 → 막힘", await rpc("qz_start_attempt", { p_contest_id: c2 }, T.P), null);
for (const [label, res] of [
  ["새 문항", await rpc("qz_save_question", q(c2), T.A)],
  ["초안 수정", await rpc("qz_save_question", q(c2, { p_question_id: c2draft, p_body: "바꿈" }), T.A)],
  ["초안 삭제", await rpc("qz_delete_question", { p_question_id: c2draft }, T.A)],
  ["승인 문항 삭제", await rpc("qz_delete_question", { p_question_id: approvedIds[0] }, T.A)],
  ["초안 승인", await rpc("qz_approve_question", { p_question_id: c2draft }, T.A)],
  ["자료 저장", await rpc("qz_save_source", { p_contest_id: c2, p_body: source + "\n더함" }, T.A)],
]) check("T-25", `시작 뒤 ${label} → 막힘`, res, null);
check("T-125", "시작한 대회의 사전 검사 → 막힘", await rpc("qz_ai_precheck", { p_contest_id: c2 }, T.A), null);
check("T-38", "다른 출제자의 출제자 화면 → 막힘", await rpc("qz_setter_view", { p_contest_id: c2 }, T.B), null);
check("T-38", "응시자의 출제자 화면 → 막힘", await rpc("qz_setter_view", { p_contest_id: c2 }, T.P), null);
const att = (await rpc("qz_get_attempt", { p_contest_id: c2 }, T.P)).value;
{
  const keys = JSON.stringify(att);
  const leak = /correct|choice_order|question_order/.test(keys);
  check("T-68", "응시 응답에 정답, choice_order, question_order 없음", { status: 200, text: leak ? "새는 키 있음" : "없음", value: null }, leak ? false : true);
}
const q0 = att.questions[0].question_id;
check("T-68", "위치 5 → 막힘", await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: q0, p_position: 5 }, T.P), null);
for (const pos of [0, -1, null]) check("T-124", `위치 ${pos} → 막힘이나 형 오류`, await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: q0, p_position: pos }, T.P), "rejected");
check("T-124", "다른 대회의 문항 → 막힘", await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: c1approved, p_position: 1 }, T.P), null);
check("T-41", "남의 응시에 답하기 → 막힘", await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: q0, p_position: 1 }, T.Q), null);
check("T-41", "남의 응시 제출 → 막힘", await rpc("qz_submit_attempt", { p_attempt_id: att.attempt_id }, T.Q), null);
check("T-41", "남의 응시 이탈 기록 → 막힘", await rpc("qz_record_leave", { p_attempt_id: att.attempt_id }, T.Q), null);
check("T-41", "남의 qz_responses 읽기 → 권한 오류", await call("GET", `qz_responses?attempt_id=eq.${att.attempt_id}`, undefined, T.Q), "denied");
{
  const rs = await Promise.all(Array.from({ length: 20 }, () => rpc("qz_record_leave", { p_attempt_id: att.attempt_id }, T.P)));
  const counts = rs.map((r) => r.value).filter((v) => typeof v === "number");
  check("T-70", "동시 요청 20개 → leave_count 1", { status: 200, text: `돌아온 값의 최댓값 ${Math.max(...counts)}`, value: null }, Math.max(...counts) === 1);
}
for (const qq of att.questions) {
  const pos = qq.choices.find((c) => c.text.endsWith("-나")).position;
  await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: qq.question_id, p_position: pos }, T.P);
}
const sub = await rpc("qz_submit_attempt", { p_attempt_id: att.attempt_id }, T.P);
check("T-34", "정답 5개 제출 → 제출, 5점", sub, sub.value?.result === "제출" && sub.value?.score === 5 ? "ok" : "fail");
check("T-29", "제출 뒤 답 저장 → 막힘", await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: q0, p_position: 1 }, T.P), null);
check("T-29", "제출 뒤 다시 제출 → 막힘", await rpc("qz_submit_attempt", { p_attempt_id: att.attempt_id }, T.P), null);
check("T-45", "PATCH qz_attempts 점수 → 권한 오류", await call("PATCH", `qz_attempts?id=eq.${att.attempt_id}`, { score: 99 }, T.P), "denied");
check("T-45", "DELETE qz_attempts → 권한 오류", await call("DELETE", `qz_attempts?id=eq.${att.attempt_id}`, undefined, T.P), "denied");
check("T-45", "PATCH qz_responses → 권한 오류", await call("PATCH", `qz_responses?attempt_id=eq.${att.attempt_id}`, { choice: 1 }, T.P), "denied");
{
  const my = await rpc("qz_my_answers", { p_contest_id: c2 }, T.P);
  const leaked = (my.value?.answers ?? []).filter((a) => a.correct_choice !== null).length;
  check("T-82", "공개 전 내 답안에 정답 없음", my, my.status === 200 && leaked === 0 ? "ok" : "fail");
}
console.log(`\n합계: 통과 ${pass}, 실패 ${fail}`);
