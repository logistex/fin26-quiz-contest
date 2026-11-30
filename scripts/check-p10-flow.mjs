// 2026-11-30 15:25 KST
// P-10 basic features at the DB-function level (same calls the screens make): ① create contest,
// ② save and approve 5 questions, ③ player1 starts, answers and submits → "제출",
// ④ my answers, ⑤ leaderboard, ⑥ leaderboard without a token, ⑧ AI precheck gate.
//   node --env-file=.env.local scripts/check-p10-flow.mjs > db/checks/<날짜>_P10_흐름확인.txt
// Takes about 80 seconds (waits for the contest to start). Prints results only (no tokens or keys).
// Leaves one contest whose title starts with "[시험용] ". ⑦ GitHub login is checked by hand in the browser.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
for (const n of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "GRADING_SETTER1_PASSWORD", "GRADING_PLAYER1_PASSWORD"]) {
  if (!process.env[n]) { console.error(`환경 변수 ${n}이 비어 있음`); process.exit(1); }
}
async function token(email, password) {
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`로그인 실패(HTTP ${r.status})`);
  return j.access_token;
}
async function rpc(fn, args, bearer) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify(args) });
  const text = await r.text();
  return { status: r.status, text, value: r.ok && text ? JSON.parse(text) : null };
}
const log = (label, res) => console.log(`${label}: HTTP ${res.status} ${res.text.slice(0, 200)}`);
const kst = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 16);

const A = await token("haewoong150+setter1@gmail.com", process.env.GRADING_SETTER1_PASSWORD);
const P = await token("haewoong150+player1@gmail.com", process.env.GRADING_PLAYER1_PASSWORD);
const start = new Date(Date.now() + 75_000);
start.setSeconds(0, 0); start.setMinutes(start.getMinutes() + 1);
const end = new Date(start.getTime() + 10 * 60_000);
const source = Array.from({ length: 5 }, (_, i) => `시험 문장 ${i + 1}번은 숫자 ${i + 11}을 담고 있다.`).join("\n");
console.log(`P-10 흐름 확인, ${new Date().toISOString()}, 시작 ${kst(start)} 한국 시각`);

const c = await rpc("qz_create_contest", { p_title: `[시험용] 시험-P10-${kst(new Date()).slice(11)}`, p_starts_at: kst(start), p_ends_at: kst(end), p_source: source }, A);
log("① 대회 개최", c);
for (let i = 1; i <= 5; i++) {
  const q = await rpc("qz_save_question", { p_contest_id: c.value, p_question_id: null, p_body: `${i}번 문장이 담은 숫자는?`, p_choices: [`${i + 9}`, `${i + 10}`, `${i + 11}`, `${i + 12}`], p_correct: 2, p_criterion: "", p_evidence: `시험 문장 ${i}번은 숫자 ${i + 10}을 담고 있다.`, p_evidence_source: "시험 자료", p_origin: "manual" }, A);
  log(`② 문항 ${i} 저장`, q);
  log(`② 문항 ${i} 승인`, await rpc("qz_approve_question", { p_question_id: q.value }, A));
}
log("⑧ AI 사전 검사(자료가 있는 자기 대회, 통과 기대)", await rpc("qz_ai_precheck", { p_contest_id: c.value }, A));
const wait = start.getTime() - Date.now() + 2000;
console.log(`시작까지 ${Math.round(wait / 1000)}초 기다림`);
await new Promise((r) => setTimeout(r, Math.max(0, wait)));
const s = await rpc("qz_start_attempt", { p_contest_id: c.value }, P);
log("③ 응시 시작", s);
const att = (await rpc("qz_get_attempt", { p_contest_id: c.value }, P)).value;
for (const q of att.questions) {
  const n = Number(q.body.match(/^(\d)/)[1]);
  const pos = q.choices.find((x) => x.text === String(n + 10)).position;
  await rpc("qz_save_response", { p_attempt_id: att.attempt_id, p_question_id: q.question_id, p_position: pos }, P);
}
log("③ 제출(result가 제출, 점수 5 기대)", await rpc("qz_submit_attempt", { p_attempt_id: att.attempt_id }, P));
log("④ 내 답안", await rpc("qz_my_answers", { p_contest_id: c.value }, P));
log("⑤ 순위표(응시자1)", await rpc("qz_leaderboard", { p_contest_id: c.value }, P));
log("⑥ 순위표(토큰 없음)", await rpc("qz_leaderboard", { p_contest_id: c.value }, null));
