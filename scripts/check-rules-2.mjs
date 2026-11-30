// 2026-11-30 18:43 KST
// Stage 6: the token-based direct requests that check-rules.mjs did not run (test plan 5_시험계획.md;
// what is left per test is in docs/2_단계문서/7_시험실적_남은시험.md).
// One line per check: id | 기대 | 실제 | 통과/실패(건너뜀). Last line: 합계.
//
// Remote (grading accounts, passwords from .env.local, values never printed):
//   node --env-file=.env.local scripts/check-rules-2.mjs | tee db/checks/<날짜>_규칙시험2.txt
// Local dry run (PostgREST on a local Postgres with migrations 0001~0010; tokens are minted locally):
//   CHECK_LOCAL_JWT_SECRET=<secret> NEXT_PUBLIC_SUPABASE_URL=http://localhost:3125 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=x \
//     node scripts/check-rules-2.mjs
//
// Takes about 15 minutes: contests start 150 seconds after the script begins, one contest lasts 6 minutes and its
// answers open 5 minutes after it ends (T-33, T-40), and one attempt is handed in after 5 minutes 5 seconds (T-31).
// Leaves 9 or 10 contests whose titles start with "[시험용] 시험2-" (10 when qz_create_contest accepts a null source).
// Does not call qz_ai_precheck as a setter, so it uses none of setter1's 20 AI calls for the day.
// Writes the contest ids to screens-out/stage6-contests.json (ignored by git) for tests/e2e/stage6-*.spec.ts.
// T-73 (anonymous sign-up) runs only with RUN_T73=1 because it may leave an anonymous user in the shared project.
import crypto from "node:crypto";
import fs from "node:fs";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const localSecret = process.env.CHECK_LOCAL_JWT_SECRET;
const rest = localSecret ? url : `${url}/rest/v1`;

const ACCOUNTS = {
  A: { email: "haewoong150+setter1@gmail.com", env: "GRADING_SETTER1_PASSWORD", local: "00000000-0000-0000-0000-0000000000b1" },
  B: { email: "haewoong150+setter2@gmail.com", env: "GRADING_SETTER2_PASSWORD", local: "00000000-0000-0000-0000-0000000000b2" },
  P: { email: "haewoong150+player1@gmail.com", env: "GRADING_PLAYER1_PASSWORD", local: "00000000-0000-0000-0000-0000000000a1" },
  Q: { email: "haewoong150+player2@gmail.com", env: "GRADING_PLAYER2_PASSWORD", local: "00000000-0000-0000-0000-0000000000a2" },
  R: { email: "haewoong150+player3@gmail.com", env: "GRADING_PLAYER3_PASSWORD", local: "00000000-0000-0000-0000-0000000000a3" },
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
const blocked = (r) => r.status >= 400 && r.value?.message?.startsWith?.("막힘:");
const denied = (r) => r.status >= 400 && r.value?.code === "42501";
const ok200 = (r) => r.status >= 200 && r.status < 300;
const summary = (res) => {
  const m = res.value && typeof res.value === "object" && !Array.isArray(res.value) && res.value.message;
  return `HTTP ${res.status}${m ? ` ${res.value.code ?? ""} ${String(m).slice(0, 70)}` : ` ${res.text.slice(0, 70).replace(/\s+/g, " ")}`}`;
};
let pass = 0, fail = 0, skipped = 0;
// ok: true/false, or "blocked" | "denied" | "ok" | "rejected" judged from the response
function check(id, expected, res, ok, actual) {
  const good = ok === "blocked" ? blocked(res) : ok === "denied" ? denied(res) : ok === "ok" ? ok200(res) : ok === "rejected" ? res.status >= 400 : Boolean(ok);
  if (good) pass++; else fail++;
  console.log(`${id} | 기대: ${expected} | 실제: ${actual ?? summary(res)} | ${good ? "통과" : "실패"}`);
  return good;
}
function skip(id, expected, why) {
  skipped++;
  console.log(`${id} | 기대: ${expected} | 실제: ${why} | 건너뜀`);
}
const sleepUntil = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms - Date.now())));
// Korean time with seconds and no offset: the DB reads a value without an offset as +09:00 (DESIGN 6.2)
const kst = (ms) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 19);
const clock = (ms) => kst(ms).slice(11);

const T = {};
for (const n of Object.keys(ACCOUNTS)) T[n] = await token(n);
const stamp = kst(Date.now()).slice(5, 16).replace(/[-:T]/g, "");
const SENTENCES = Array.from({ length: 25 }, (_, i) => `6단계 시험 문장 ${i + 1}번은 숫자 ${i + 101}을 담고 있다.`);
const source = SENTENCES.join("\n");
// question i: the correct choice is always the one whose text ends with "-나" (choice 2)
const q = (contest, i, fields = {}) => ({
  p_contest_id: contest, p_question_id: null, p_body: `${i}번 문장이 담은 숫자는?`, p_choices: [`${i}-가`, `${i}-나`, `${i}-다`, `${i}-라`],
  p_correct: 2, p_criterion: "", p_evidence: SENTENCES[i - 1], p_evidence_source: "6단계 시험 자료", p_origin: "manual", ...fields,
});
async function contest(name, startMs, minutes, approved, drafts = 0, owner = T.A) {
  const title = `[시험용] 시험2-${name}-${stamp}`;
  const res = await rpc("qz_create_contest", { p_title: title, p_starts_at: kst(startMs), p_ends_at: kst(startMs + minutes * 60_000), p_source: source }, owner);
  if (!ok200(res)) throw new Error(`준비 실패: ${name} 대회 ${summary(res)}`);
  const ids = [];
  for (let i = 1; i <= approved + drafts; i++) {
    const s = await rpc("qz_save_question", q(res.value, i), owner);
    if (!ok200(s)) throw new Error(`준비 실패: ${name} 문항 ${i} ${summary(s)}`);
    if (i <= approved) {
      const a = await rpc("qz_approve_question", { p_question_id: s.value }, owner);
      if (!ok200(a)) throw new Error(`준비 실패: ${name} 승인 ${i} ${summary(a)}`);
    }
    ids.push(s.value);
  }
  return { id: res.value, title, questions: ids, approved: ids.slice(0, approved), drafts: ids.slice(approved) };
}
// picks the choice whose text ends with the given suffix for every question (or the first n questions)
async function answer(attempt, bearer, suffixOf) {
  for (const [i, qq] of attempt.questions.entries()) {
    const want = suffixOf(i);
    if (!want) continue;
    const pos = qq.choices.find((c) => c.text.endsWith(want)).position;
    const r = await rpc("qz_save_response", { p_attempt_id: attempt.attempt_id, p_question_id: qq.question_id, p_position: pos }, bearer);
    if (!ok200(r)) throw new Error(`답 저장 실패 ${summary(r)}`);
  }
}

console.log(`규칙 시험 2(6단계), ${new Date().toISOString()}, ${localSecret ? "로컬 드라이런" : "원격"}`);
const T0 = Math.ceil((Date.now() + 150_000) / 1000) * 1000; // K2~K7 start, on a whole second (starts_at is sent to the second)
const T8 = T0 + 60_000;                   // K8 starts one minute later (start-boundary checks)
const K3END = T0 + 6 * 60_000;            // K3 lasts 6 minutes; answers open at K3END + 5 minutes
const REVEAL = K3END + 5 * 60_000;
const H3 = Math.ceil((Date.now() + 3 * 3600e3) / 1000) * 1000;

const [K1, K2, K3, K4, K5, K6, K7, K8] = await Promise.all([
  contest("시작전", H3, 60, 1, 2),
  contest("진행", T0, 120, 5, 1),
  contest("짧은", T0, 6, 5),
  contest("문항4", T0, 120, 4),
  contest("문항21", T0, 120, 21),
  contest("문항20", T0, 120, 20),
  contest("동점", T0, 120, 5, 0, T.B),
  contest("경계", T8, 60, 8),
]);
const out = { stamp, startsAt: new Date(T0).toISOString(), K1, K2, K3, K4, K5, K6, K7, K8, attempts: {} };
for (const [n, k] of Object.entries({ K1, K2, K3, K4, K5, K6, K7, K8 })) console.log(`준비: ${n} ${k.title} (${k.id}) 승인 ${k.approved.length}, 초안 ${k.drafts.length}`);
console.log(`준비 끝 ${clock(Date.now())}, 시작 시각 ${clock(T0)}(한국 시각), K8은 ${clock(T8)}, K3의 종료 ${clock(K3END)}, 공개 ${clock(REVEAL)}`);
if (Date.now() > T0 - 15_000) { console.error("준비가 시작 시각까지 끝나지 않았음. 다시 실행함"); process.exit(1); }

console.log("\n== 시작 전(K1과 대회 개최)");
check("T-47", "응시자가 초안 승인을 직접 요청 → 막힘", await rpc("qz_approve_question", { p_question_id: K1.drafts[0] }, T.P), "blocked");
check("T-47", "응시자가 대회 개최를 직접 요청 → 막힘", await rpc("qz_create_contest", { p_title: "[시험용] x", p_starts_at: kst(H3), p_ends_at: kst(H3 + 3600e3), p_source: "s" }, T.P), "blocked");
{
  const d = await rpc("qz_save_question", q(K1.id, 4, { p_body: "T-52", p_evidence_source: "" }), T.A);
  check("T-52", "근거의 출처가 빈 초안 → 승인 막힘", await rpc("qz_approve_question", { p_question_id: d.value }, T.A), "blocked");
  check("T-19", "초안 삭제는 됨(직접 요청)", await rpc("qz_delete_question", { p_question_id: d.value }, T.A), "ok");
}
{
  const r = await rpc("qz_create_contest", { p_title: "[시험용] x", p_starts_at: "2026-02-30T09:00", p_ends_at: "2026-02-30T09:10", p_source: "s" }, T.A);
  check("T-75", "없는 날짜 2026-02-30 → 막힘: 시각 형식", r, blocked(r) && r.value.message.startsWith("막힘: 시각 형식"));
  const five = await rpc("qz_save_question", q(K1.id, 4, { p_choices: ["1", "2", "3", "4", "5"] }), T.A);
  check("T-75", "선택지 5개의 오류 글에 제약 이름(_check, _key, _pkey)이 없음", five, five.status >= 400 && !/_check|_key|_pkey/.test(five.text));
}
check("T-22", "길이 5분 59초 → 막힘", await rpc("qz_create_contest", { p_title: "[시험용] x", p_starts_at: kst(H3), p_ends_at: kst(H3 + 359_000), p_source: "s" }, T.A), "blocked");
check("T-22", "길이 24시간 1초 → 막힘", await rpc("qz_create_contest", { p_title: "[시험용] x", p_starts_at: kst(H3), p_ends_at: kst(H3 + 24 * 3600e3 + 1000), p_source: "s" }, T.A), "blocked");
{
  const made = await rpc("qz_create_contest", { p_title: `[시험용] 시험2-T89-${stamp}`, p_starts_at: "2026-12-15T09:00:00", p_ends_at: "2026-12-15T09:10:00", p_source: "s" }, T.A);
  const row = ok200(made) ? await call("GET", `qz_contests?id=eq.${made.value}&select=starts_at,ends_at`, undefined, null) : made;
  const got = row.value?.[0];
  check("T-89", "초가 붙고 오프셋이 없는 2026-12-15T09:00:00 → starts_at이 2026-12-15 00:00:00+00", row,
    got && Date.parse(got.starts_at) === Date.parse("2026-12-15T00:00:00Z") && Date.parse(got.ends_at) === Date.parse("2026-12-15T00:10:00Z"),
    got ? `starts_at ${got.starts_at}, ends_at ${got.ends_at}` : undefined);
  out.T89 = made.value; // 2026-12-15 09:00~09:10 in Korean time: the screen test T-90 reads this contest in two time zones
}
{
  const made = await rpc("qz_create_contest", { p_title: `[시험용] 시험2-자료null-${stamp}`, p_starts_at: kst(H3), p_ends_at: kst(H3 + 3600e3), p_source: null }, T.A);
  if (blocked(made)) check("T-122", "자료 null의 대회 개최 → 막힘이거나, 생기면 승인이 막힘", made, true);
  else {
    const d = await rpc("qz_save_question", q(made.value, 1), T.A);
    const a = await rpc("qz_approve_question", { p_question_id: d.value }, T.A);
    check("T-122", "자료 null의 대회 개최 → 막힘이거나, 생기면 승인이 막힘", a, ok200(made) && blocked(a), `대회 ${summary(made).slice(0, 8)} 생김, 승인 ${summary(a)}`);
  }
}
{
  const r = await rpc("qz_save_question", q(K1.id, 4, { p_choices: "[0:3]={a,b,c,d}" }), T.A);
  check("T-131", "하한이 0인 배열의 선택지 → 거절", r, "rejected");
  const view = await rpc("qz_setter_view", { p_contest_id: K1.id }, T.A);
  check("T-131", "K1의 문항 수가 그대로(승인 1, 초안 2)", view, view.value?.questions?.length === 3, `문항 ${view.value?.questions?.length}개`);
}
check("T-63", "토큰 없는 qz_record_leave → 권한 오류(막힘이 아님)", await rpc("qz_record_leave", { p_attempt_id: K1.id }, null), "denied");
check("T-63", "토큰 없는 qz_ai_precheck → 권한 오류(막힘이 아님)", await rpc("qz_ai_precheck", { p_contest_id: K1.id }, null), "denied");
{
  const r = await call("POST", "rpc/parse_kst", { p_value: "2026-12-15T09:00" }, T.P, { "Content-Profile": "qz_private" });
  check("T-63", "Content-Profile: qz_private의 parse_kst → 노출하지 않은 스키마라는 오류", r, r.status >= 400 && r.value?.code === "PGRST106");
}
{
  const r = await call("GET", "qz_contests?select=setter_id&limit=1", undefined, T.P);
  check("T-77", "응시자의 토큰으로 setter_id 읽기 → 행이 돌아옴", r, ok200(r) && Array.isArray(r.value) && r.value.length === 1 && "setter_id" in r.value[0], `HTTP ${r.status}, 행 ${r.value?.length ?? 0}개`);
}
check("T-23", "시작 전 대회(K1)의 응시 → 막힘", await rpc("qz_start_attempt", { p_contest_id: K1.id }, T.P), "blocked");
{
  const before = await rpc("qz_start_attempt", { p_contest_id: K2.id }, T.Q);
  check("T-130", "시작 시각 전의 응시(K2) → 막힘", before, "blocked");
}

console.log(`\n== 시작(${clock(T0)})을 기다림`);
await sleepUntil(T0 + 2000);
console.log(`== 시작 뒤 ${clock(Date.now())}`);
check("T-24", "승인 4개인 대회(K4)의 응시 → 막힘", await rpc("qz_start_attempt", { p_contest_id: K4.id }, T.P), "blocked");
check("T-24", "승인 21개인 대회(K5)의 응시 → 막힘", await rpc("qz_start_attempt", { p_contest_id: K5.id }, T.P), "blocked");
{
  const s = await rpc("qz_start_attempt", { p_contest_id: K6.id }, T.P);
  check("T-24", "승인 20개인 대회(K6)의 응시 → 응시 id", s, ok200(s) && typeof s.value === "string");
  out.attempts.P_K6 = s.value; // left unsubmitted for the screen tests (T-28, T-38, T-76)
  const g = await rpc("qz_get_attempt", { p_contest_id: K6.id }, T.P);
  check("T-24", "K6의 응시 문항이 20개", g, g.value?.questions?.length === 20, `문항 ${g.value?.questions?.length}개`);
}
// K3 (6 minutes): P and Q hand in before the end; B and R come later
const p3 = (await rpc("qz_start_attempt", { p_contest_id: K3.id }, T.P)).value;
const q3 = (await rpc("qz_start_attempt", { p_contest_id: K3.id }, T.Q)).value;
// P answers 4 of the 5 questions (1 wrong, 1 left blank: T-71 needs a handed-in attempt with an unanswered question); Q gets 2 wrong
for (const [who, wrong, blank] of [["P", 1, 1], ["Q", 2, 0]]) {
  const a = (await rpc("qz_get_attempt", { p_contest_id: K3.id }, T[who])).value;
  await answer(a, T[who], (i) => (i < wrong ? "-가" : i >= 5 - blank ? null : "-나"));
  const s = await rpc("qz_submit_attempt", { p_attempt_id: a.attempt_id }, T[who]);
  if (s.value?.result !== "제출") throw new Error(`준비 실패: K3 ${who} 제출 ${summary(s)}`);
}
out.attempts.P_K3 = p3; out.attempts.Q_K3 = q3;
// K2: T-20, T-34; B starts and never hands in (T-42 on screen)
{
  await rpc("qz_start_attempt", { p_contest_id: K2.id }, T.P);
  const a = (await rpc("qz_get_attempt", { p_contest_id: K2.id }, T.P)).value;
  const bodies = a.questions.map((x) => x.body);
  check("T-20", "응시 문항은 승인한 5개뿐이고 초안(6번)의 본문이 없음", { status: 200, text: "", value: null }, a.questions.length === 5 && !bodies.some((b) => b.startsWith("6번")), `문항 ${a.questions.length}개, 6번 본문 ${bodies.some((b) => b.startsWith("6번")) ? "있음" : "없음"}`);
  await answer(a, T.P, (i) => (i < 3 ? "-나" : "-다"));
  const s = await rpc("qz_submit_attempt", { p_attempt_id: a.attempt_id }, T.P);
  check("T-34", "정답 3개와 오답 2개 → 제출, 3점", s, s.value?.result === "제출" && s.value?.score === 3, `${s.value?.result}, ${s.value?.score}점`);
  const my = await rpc("qz_my_answers", { p_contest_id: K2.id }, T.P);
  check("T-34", "내 답안의 점수가 3", my, my.value?.score === 3, `score ${my.value?.score}`);
  const b = await rpc("qz_start_attempt", { p_contest_id: K2.id }, T.B);
  out.attempts.B_K2 = b.value;
}
// K7: tie (T-35), keys of the leaderboard (T-43)
{
  const [sp, sq] = await Promise.all([rpc("qz_start_attempt", { p_contest_id: K7.id }, T.P), rpc("qz_start_attempt", { p_contest_id: K7.id }, T.Q)]);
  const sr = await rpc("qz_start_attempt", { p_contest_id: K7.id }, T.R);
  const began = Date.now();
  if (![sp, sq, sr].every(ok200)) throw new Error(`준비 실패: K7 응시 시작 ${summary(sp)} ${summary(sq)} ${summary(sr)}`);
  for (const who of ["P", "Q", "R"]) await answer((await rpc("qz_get_attempt", { p_contest_id: K7.id }, T[who])).value, T[who], () => "-나");
  await sleepUntil(began + 10_000);
  await Promise.all([rpc("qz_submit_attempt", { p_attempt_id: sp.value }, T.P), rpc("qz_submit_attempt", { p_attempt_id: sq.value }, T.Q)]);
  await sleepUntil(began + 20_000);
  await rpc("qz_submit_attempt", { p_attempt_id: sr.value }, T.R);
  const lb = await rpc("qz_leaderboard", { p_contest_id: K7.id }, null);
  const rows = lb.value ?? [];
  const line = rows.map((x) => `${x.rank}위 ${x.name} ${x.score}점 ${x.elapsed}초`).join(", ");
  const byName = Object.fromEntries(rows.map((x) => [x.name, x]));
  if (byName["응시자1"] && byName["응시자2"] && byName["응시자1"].elapsed !== byName["응시자2"].elapsed) {
    skip("T-35", "순위 1, 1, 3", `응시자1과 응시자2의 걸린 초가 다름(${line}). 새 대회로 다시 실행함`);
  } else {
    check("T-35", "같은 점수와 같은 걸린 초 2명은 1위, 10초 늦은 1명은 3위", lb, rows.map((x) => x.rank).join(",") === "1,1,3" && rows[2]?.name === "응시자3", line);
  }
  const keys = [...new Set(rows.flatMap((x) => Object.keys(x)))].sort().join(",");
  check("T-43", "순위표 응답의 키는 rank, name, score, elapsed뿐이고 @가 없음", lb, keys === "elapsed,name,rank,score" && !lb.text.includes("@"), `키 ${keys}, @ ${lb.text.includes("@") ? "있음" : "없음"}`);
  check("T-105", "순위표 응답의 rank, score, elapsed가 정수", lb, rows.length === 3 && rows.every((x) => [x.rank, x.score, x.elapsed].every(Number.isInteger)), line);
}

// K8: start boundary (T-69, T-130), then R answers everything right and hands in late (T-31)
console.log(`\n== K8의 시작(${clock(T8)}) 경계`);
await sleepUntil(T8 - 2000);
check("T-130", "시작 2초 전의 응시(K8) → 막힘", await rpc("qz_start_attempt", { p_contest_id: K8.id }, T.Q), "blocked");
{
  const calls = [];
  // three rounds: 1000 ms and 400 ms before the start, 1000 ms after it (sent = when the request left, relative to the start)
  const fire = (label, make) => { const sent = Date.now() - T8; calls.push(make().then((r) => ({ label, sent, r }))); };
  for (const [i, offset] of [[0, -1000], [1, -400], [2, 1000]]) {
    await sleepUntil(T8 + offset);
    fire(`삭제${i + 1}`, () => rpc("qz_delete_question", { p_question_id: K8.approved[i] }, T.A));
    fire(`응시${i + 1}`, () => rpc("qz_start_attempt", { p_contest_id: K8.id }, T.P));
  }
  const done = await Promise.all(calls);
  const trace = done.map((d) => `${d.label}(${d.sent}ms) ${ok200(d.r) ? "됨" : "막힘"}`).join(", ");
  const lateDelete = done.filter((d) => d.label.startsWith("삭제") && d.sent > 0);
  check("T-69", "시작 시각 뒤에 보낸 삭제는 막힘", { status: 200, text: "", value: null }, lateDelete.length === 1 && lateDelete.every((d) => blocked(d.r)), trace);
  await sleepUntil(T8 + 2000);
  const sq = await rpc("qz_start_attempt", { p_contest_id: K8.id }, T.Q);
  check("T-130", "시작 2초 뒤의 응시(K8) → 응시 id", sq, ok200(sq) && typeof sq.value === "string");
  const started = done.filter((d) => d.label.startsWith("응시") && ok200(d.r));
  if (started.length === 0) await rpc("qz_start_attempt", { p_contest_id: K8.id }, T.P);
  const pa = await rpc("qz_get_attempt", { p_contest_id: K8.id }, T.P);
  const view = await rpc("qz_setter_view", { p_contest_id: K8.id }, T.A);
  const live = new Set((view.value?.questions ?? []).filter((x) => x.approved).map((x) => x.id));
  const mine = (pa.value?.questions ?? []).map((x) => x.question_id);
  check("T-69", "응시자1의 응시 문항이 모두 남아 있는 승인 문항임", pa, mine.length >= 5 && mine.every((id) => live.has(id)), `응시 문항 ${mine.length}개, 남은 승인 문항 ${live.size}개, 없는 문항 ${mine.filter((id) => !live.has(id)).length}개`);
  out.attempts.P_K8 = pa.value?.attempt_id; // never handed in: must not be on the leaderboard (T-42)
}
const r8 = await rpc("qz_start_attempt", { p_contest_id: K8.id }, T.R);
const r8start = Date.now();
{
  const a = (await rpc("qz_get_attempt", { p_contest_id: K8.id }, T.R)).value;
  await answer(a, T.R, () => "-나");
  const qa = (await rpc("qz_get_attempt", { p_contest_id: K8.id }, T.Q)).value;
  await answer(qa, T.Q, () => "-나");
  const s = await rpc("qz_submit_attempt", { p_attempt_id: qa.attempt_id }, T.Q);
  if (s.value?.result !== "제출") throw new Error(`준비 실패: K8 응시자2 제출 ${summary(s)}`);
}

console.log(`\n== K3의 종료 1분 전(${clock(K3END - 60_000)})을 기다림`);
await sleepUntil(K3END - 60_000);
const b3 = await rpc("qz_start_attempt", { p_contest_id: K3.id }, T.B);
check("T-33", "종료 1분 전의 응시 시작(K3, 출제자2) → 응시 id", b3, ok200(b3) && typeof b3.value === "string");
out.attempts.B_K3 = b3.value;

console.log(`== K3의 종료(${clock(K3END)}) 뒤, 공개 전`);
await sleepUntil(K3END + 3000);
check("T-23", "끝난 대회(K3)의 응시 → 막힘", await rpc("qz_start_attempt", { p_contest_id: K3.id }, T.R), "blocked");
{
  const a = await rpc("qz_setter_view", { p_contest_id: K3.id }, T.A);
  const withKey = (a.value?.questions ?? []).filter((x) => x.correct_choice === 2).length;
  check("T-39", "공개 전 출제자 본인의 qz_setter_view → 정답을 포함함", a, ok200(a) && withKey === 5, `정답이 든 문항 ${withKey}개`);
  check("T-39", "공개 전 다른 출제자의 qz_setter_view → 막힘", await rpc("qz_setter_view", { p_contest_id: K3.id }, T.B), "blocked");
}
{
  // T-82: every public function once, as player P and without a token, before the reveal time.
  // Answer leaks: a key containing "correct" with a non-null value, or the setter-only fields.
  const leak = (res) => {
    let found = false;
    JSON.stringify(res.value ?? null, (k, v) => { if (/correct/i.test(k) && v !== null) found = true; return v; });
    return found;
  };
  const args = {
    qz_choose_role: { p_role: "player", p_display_name: "x" },
    qz_create_contest: { p_title: "[시험용] x", p_starts_at: kst(H3), p_ends_at: kst(H3 + 3600e3), p_source: "s" },
    qz_save_source: { p_contest_id: K3.id, p_body: "x" },
    qz_save_question: q(K3.id, 1),
    qz_delete_question: { p_question_id: K3.approved[0] },
    qz_approve_question: { p_question_id: K3.approved[0] },
    qz_setter_view: { p_contest_id: K3.id },
    qz_ai_precheck: { p_contest_id: K3.id },
    qz_contest_status: { p_contest_id: K3.id },
    qz_start_attempt: { p_contest_id: K3.id },
    qz_get_attempt: { p_contest_id: K3.id },
    qz_save_response: { p_attempt_id: p3, p_question_id: K3.approved[0], p_position: 1 },
    qz_submit_attempt: { p_attempt_id: p3 },
    qz_record_leave: { p_attempt_id: p3 },
    qz_my_answers: { p_contest_id: K3.id },
    qz_leaderboard: { p_contest_id: K3.id },
  };
  const readers = ["qz_contest_status", "qz_get_attempt", "qz_my_answers", "qz_leaderboard"];
  const open = ["qz_contest_status", "qz_leaderboard"];
  let leaks = [], wrong = [];
  for (const [fn, a] of Object.entries(args)) {
    const asP = await rpc(fn, a, T.P);
    const asAnon = await rpc(fn, a, null);
    if (leak(asP) || leak(asAnon)) leaks.push(fn);
    if (readers.includes(fn) ? !ok200(asP) : !blocked(asP)) wrong.push(`${fn}(응시자 ${asP.status})`);
    if (open.includes(fn) ? !ok200(asAnon) : !denied(asAnon)) wrong.push(`${fn}(토큰 없음 ${asAnon.status})`);
  }
  check("T-82", "공개 전 함수 16개(응시자와 토큰 없음)의 응답에 정답이 없음", { status: 200, text: "", value: null }, leaks.length === 0, leaks.length ? `정답이 든 응답: ${leaks.join(", ")}` : "함수 16개 × 2, 정답이 든 응답 0개");
  check("T-82", "읽기 함수 4개는 돌려주고, 나머지는 응시자에게 막힘, 토큰 없으면 권한 오류(공개 함수 2개는 돌려줌)", { status: 200, text: "", value: null }, wrong.length === 0, wrong.length ? `기대와 다름: ${wrong.join(", ")}` : "기대와 다른 응답 0개");
  const t1 = await call("GET", "qz_questions?select=correct_choice", undefined, T.P);
  const t2 = await call("GET", "qz_answer_keys?select=*", undefined, T.P);
  const t3 = await call("GET", "qz_answer_keys?select=*", undefined, T.P, { "Accept-Profile": "qz_private" });
  check("T-82", "표 요청 3개(qz_questions의 correct_choice, qz_answer_keys, qz_private의 qz_answer_keys)는 모두 오류", t1, [t1, t2, t3].every((r) => r.status >= 400), `HTTP ${t1.status}, ${t2.status}, ${t3.status}`);
}

console.log(`== 응시자3의 지각 제출(K8, 시작 뒤 5분 5초)을 기다림`);
await sleepUntil(r8start + 305_000);
{
  const s = await rpc("qz_submit_attempt", { p_attempt_id: r8.value }, T.R);
  check("T-31", "정답을 모두 고르고 5분 5초에 직접 제출 → 지각, 0점", s, s.value?.result === "지각" && s.value?.score === 0, `${s.value?.result}, ${s.value?.score}점`);
  const my = await rpc("qz_my_answers", { p_contest_id: K8.id }, T.R);
  check("T-31", "내 답안의 is_late가 true이고 점수가 0", my, my.value?.is_late === true && my.value?.score === 0, `is_late ${my.value?.is_late}, score ${my.value?.score}`);
  const lb = await rpc("qz_leaderboard", { p_contest_id: K8.id }, null);
  const names = (lb.value ?? []).map((x) => x.name).join(", ");
  check("T-42", "K8의 순위표에 기한 안에 낸 응시자2만 있음(지각한 응시자3, 내지 않은 응시자1이 없음)", lb, names === "응시자2", `순위표: ${names || "(빈 표)"}`);
}

console.log(`== K3의 종료 1분 뒤(${clock(K3END + 60_000)})`);
await sleepUntil(K3END + 60_000);
{
  const s = await rpc("qz_submit_attempt", { p_attempt_id: b3.value }, T.B);
  check("T-33", "종료 1분 뒤의 직접 제출 → 제출(지각 아님)", s, s.value?.result === "제출", `${s.value?.result}, ${s.value?.score}점`);
  const my = await rpc("qz_my_answers", { p_contest_id: K3.id }, T.B);
  check("T-33", "그 응시의 is_late가 false", my, my.value?.is_late === false, `is_late ${my.value?.is_late}`);
}

console.log(`== 공개 1분 전(${clock(REVEAL - 60_000)})을 기다림`);
await sleepUntil(REVEAL - 60_000);
{
  const my = await rpc("qz_my_answers", { p_contest_id: K3.id }, T.P);
  const n = (my.value?.answers ?? []).filter((a) => a.correct_choice !== null).length;
  check("T-40", "공개 1분 전의 내 답안에 정답이 없음", my, ok200(my) && my.value?.revealed === false && n === 0, `revealed ${my.value?.revealed}, 정답이 든 행 ${n}개`);
}
console.log(`== 공개 1분 뒤(${clock(REVEAL + 60_000)})를 기다림`);
await sleepUntil(REVEAL + 60_000);
{
  const my = await rpc("qz_my_answers", { p_contest_id: K3.id }, T.P);
  const n = (my.value?.answers ?? []).filter((a) => typeof a.correct_choice === "string" && a.correct_choice.endsWith("-나")).length;
  check("T-40", "공개 1분 뒤의 내 답안에 행마다 정답이 있음", my, my.value?.revealed === true && n === 5, `revealed ${my.value?.revealed}, 정답이 든 행 ${n}개`);
  const mine = await rpc("qz_my_answers", { p_contest_id: K3.id }, T.Q);
  const wrongs = (mine.value?.answers ?? []).filter((a) => a.my_choice?.endsWith("-가")).length;
  check("T-41", "공개 뒤 응시자2의 qz_my_answers → 자기 답만(오답 2개, 3점)", mine, mine.value?.score === 3 && wrongs === 2 && mine.value?.answers?.length === 5, `score ${mine.value?.score}, 오답으로 고른 행 ${wrongs}개`);
  check("T-41", "공개 뒤에도 남의 응시에 답하기 → 막힘", await rpc("qz_save_response", { p_attempt_id: p3, p_question_id: K3.approved[0], p_position: 1 }, T.Q), "blocked");
}

if (process.env.RUN_T73 === "1" && !localSecret) {
  const r = await fetch(`${url}/auth/v1/signup`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: "{}" });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) check("T-73", "익명 가입이 거절되거나, 함수가 막힘", { status: r.status, text: "", value: null }, r.status >= 400, `가입 HTTP ${r.status}`);
  else check("T-73", "익명 가입이 거절되거나, 함수가 막힘", await rpc("qz_choose_role", { p_role: "player", p_display_name: "익명" }, j.access_token), "blocked");
} else {
  skip("T-73", "익명 가입이 거절되거나, 함수가 막힘", localSecret ? "로컬에는 인증 서버가 없음" : "RUN_T73=1일 때만 실행함(함께 쓰는 프로젝트에 익명 사용자가 생길 수 있어 신 교수의 확인이 필요함)");
}

fs.mkdirSync("screens-out", { recursive: true });
fs.writeFileSync("screens-out/stage6-contests.json", JSON.stringify(out, null, 2));
console.log(`\n대회와 응시의 id를 screens-out/stage6-contests.json에 적음(끝 ${clock(Date.now())})`);
console.log(`합계: 통과 ${pass}, 실패 ${fail}, 건너뜀 ${skipped}`);
