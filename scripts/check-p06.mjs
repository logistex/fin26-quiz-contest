// 2026-11-30 15:11 KST
// P-06 completion checks that need signed-in tokens (test plan T-83~T-85, T-129, T-131, T-61, R-60 flow).
//   node --env-file=.env.local scripts/check-p06.mjs > db/checks/<날짜>_P06_완료확인.txt
// Signs in as setter1 and setter2 with passwords from .env.local; prints results only (no tokens or keys).
// Creates one contest per setter whose title starts with "[시험용] " (start 2027-01-01, so it stays editable).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
for (const n of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "GRADING_SETTER1_PASSWORD", "GRADING_SETTER2_PASSWORD"]) {
  if (!process.env[n]) { console.error(`환경 변수 ${n}이 비어 있음`); process.exit(1); }
}
async function token(email, password) {
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const j = await r.json();
  if (!j.access_token) throw new Error(`로그인 실패(HTTP ${r.status})`);
  return j.access_token;
}
async function rpc(fn, args, bearer) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json", Authorization: `Bearer ${bearer}` }, body: JSON.stringify(args) });
  const text = await r.text();
  return { status: r.status, text, value: r.ok && text ? JSON.parse(text) : null };
}
const show = (label, res) => console.log(`${label}: HTTP ${res.status} ${res.text.slice(0, 160)}`);

const A = await token("haewoong150+setter1@gmail.com", process.env.GRADING_SETTER1_PASSWORD);
const B = await token("haewoong150+setter2@gmail.com", process.env.GRADING_SETTER2_PASSWORD);
const stamp = new Date().toISOString().slice(11, 19).replaceAll(":", "");
const source = "태양계에서 가장 큰 행성은 목성이다.\n지구는 태양에서 세 번째 행성이다.";
console.log(`P-06 완료 확인, ${new Date().toISOString()}`);
const c1 = (await rpc("qz_create_contest", { p_title: `[시험용] 시험-P06-${stamp}`, p_starts_at: "2027-01-01T09:00", p_ends_at: "2027-01-01T10:00", p_source: source }, A)).value;
const q = (fields) => ({ p_contest_id: c1, p_question_id: null, p_body: "질문", p_choices: ["a", "b", "c", "d"], p_correct: 1, p_criterion: "", p_evidence: "지구는 태양에서 세 번째 행성이다.", p_evidence_source: "시험 자료", p_origin: "manual", ...fields });
async function saveThenApprove(label, fields) {
  const s = await rpc("qz_save_question", q(fields), A);
  if (!s.value) return show(`${label}(저장)`, s);
  show(`${label}(승인)`, await rpc("qz_approve_question", { p_question_id: s.value }, A));
}

console.log("\n== 바른 문항(R-60): 줄바꿈과 전각 공백이 섞인 근거. 승인이 HTTP 204이어야 함");
await saveThenApprove("바른 문항", { p_evidence: "지구는  태양에서\n세 번째\u3000행성이다." });
console.log("\n== E01 가(T-83): 공백만 든 근거 → 막힘");
await saveThenApprove("E01 가", { p_evidence: "   " });
console.log("\n== E01 나(T-84): 끝에 공백이 붙은 같은 선택지 → 막힘");
await saveThenApprove("E01 나", { p_choices: ["A", "A ", "B", "C"] });
console.log("\n== E01 다(T-85): null이 든 배열, 2차원 배열 → 막힘이나 형 오류");
show("null 원소", await rpc("qz_save_question", q({ p_choices: ["a", "b", "c", null] }), A));
show("2차원", await rpc("qz_save_question", q({ p_choices: [["a"], ["b"], ["c"], ["d"]] }), A));
console.log("\n== T-131: 빈 배열 → 막힘");
show("빈 배열", await rpc("qz_save_question", q({ p_choices: [] }), A));
console.log("\n== T-129: 최상급 + 공백만 든 판단 기준, 전각 공백과 줄바꿈만 든 출처 → 막힘");
await saveThenApprove("판단 기준 공백", { p_body: "가장 큰 행성은", p_choices: ["목성", "토성", "지구", "화성"], p_criterion: "   ", p_evidence: "태양계에서 가장 큰 행성은 목성이다." });
await saveThenApprove("출처 공백", { p_evidence_source: "\u3000\n" });
console.log("\n== T-61(S-1): 출제자2가 출제자1의 문항을 자기 대회 id로 고침, 지움, 승인, 출제자 화면 → 모두 막힘");
const cb = (await rpc("qz_create_contest", { p_title: `[시험용] 시험-P06B-${stamp}`, p_starts_at: "2027-01-01T09:00", p_ends_at: "2027-01-01T10:00", p_source: "자료B" }, B)).value;
const victim = (await rpc("qz_save_question", q({}), A)).value;
show("고침", await rpc("qz_save_question", { ...q({ p_body: "탈취" }), p_contest_id: cb, p_question_id: victim }, B));
show("지움", await rpc("qz_delete_question", { p_question_id: victim }, B));
show("승인", await rpc("qz_approve_question", { p_question_id: victim }, B));
show("출제자 화면", await rpc("qz_setter_view", { p_contest_id: c1 }, B));
console.log("\n== 출제자1의 출제자 화면: 문항 수와 승인 수");
const view = (await rpc("qz_setter_view", { p_contest_id: c1 }, A)).value;
console.log(`문항 ${view.questions.length}개, 승인 ${view.questions.filter((x) => x.approved).length}개(1개여야 함)`);
