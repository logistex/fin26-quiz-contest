// 2026-11-30 15:12 KST
// P-05 completion checks that need a signed-in token (test plan T-86, T-89, T-17).
//   node --env-file=.env.local scripts/check-p05.mjs > db/checks/<날짜>_P05_완료확인.txt
// Signs in as setter1 and player1 with passwords from .env.local and prints results only
// (no tokens, keys or passwords). Creates contests whose titles start with "[시험용] ".
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
for (const [n, v] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key, GRADING_SETTER1_PASSWORD: process.env.GRADING_SETTER1_PASSWORD, GRADING_PLAYER1_PASSWORD: process.env.GRADING_PLAYER1_PASSWORD })) {
  if (!v) { console.error(`환경 변수 ${n}이 비어 있음`); process.exit(1); }
}

async function token(email, password) {
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`로그인 실패(HTTP ${r.status})`);
  return j.access_token;
}
async function rpc(fn, args, bearer) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  return `HTTP ${r.status} ${text.slice(0, 200)}`;
}
async function select(path) {
  const r = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key } });
  return `HTTP ${r.status} ${(await r.text()).slice(0, 400)}`;
}

const stamp = new Date().toISOString().slice(11, 19).replaceAll(":", "");
const setter = await token("haewoong150+setter1@gmail.com", process.env.GRADING_SETTER1_PASSWORD);
const player = await token("haewoong150+player1@gmail.com", process.env.GRADING_PLAYER1_PASSWORD);
console.log(`P-05 완료 확인, ${new Date().toISOString()}`);
console.log("\n== T-86(E02): 오프셋 없는 값, 출제자1");
console.log(await rpc("qz_create_contest", { p_title: `[시험용] 시험-E02-${stamp}`, p_starts_at: "2026-12-15T09:00", p_ends_at: "2026-12-15T09:10", p_source: "시험 자료" }, setter));
console.log("\n== T-89: +09:00과 Z");
console.log(await rpc("qz_create_contest", { p_title: `[시험용] 시험-T89a-${stamp}`, p_starts_at: "2026-12-15T09:00:00+09:00", p_ends_at: "2026-12-15T09:10:00+09:00", p_source: "" }, setter));
console.log(await rpc("qz_create_contest", { p_title: `[시험용] 시험-T89b-${stamp}`, p_starts_at: "2026-12-15T00:00:00Z", p_ends_at: "2026-12-15T00:10:00Z", p_source: "" }, setter));
console.log("\n== 저장값(공개 키, 토큰 없음): 세 대회의 starts_at이 모두 2026-12-15T00:00:00+00:00이어야 함");
console.log(await select(`qz_contests?select=title,starts_at,ends_at&title=like.*${stamp}&order=created_at.desc`));
console.log("\n== T-17: 응시자1의 qz_create_contest는 막힘");
console.log(await rpc("qz_create_contest", { p_title: `[시험용] 시험-권한-${stamp}`, p_starts_at: "2026-12-15T09:00", p_ends_at: "2026-12-15T09:10", p_source: "s" }, player));
console.log("\n== 토큰 없는 qz_create_contest는 권한 오류");
console.log(await rpc("qz_create_contest", { p_title: "x", p_starts_at: "2026-12-15T09:00", p_ends_at: "2026-12-15T09:10", p_source: "" }, null));
