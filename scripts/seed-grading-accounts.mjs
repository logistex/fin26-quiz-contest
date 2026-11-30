// 2026-11-30 14:51 KST
// Creates the 5 grading accounts (notice 4.2 item 1) and 2 test accounts without
// profiles (test plan N1, N2). Run once, locally, by the professor (plan H-05):
//   node --env-file=.env.local scripts/seed-grading-accounts.mjs
// Safe to run again: existing users are left as they are (passwords are never
// changed), and a missing grading profile row is added. Prints account labels and
// status only; never prints passwords, keys or tokens. Not part of the app.
import { createClient } from "@supabase/supabase-js";

const GRADING = [
  { label: "setter1", email: "haewoong150+setter1@gmail.com", name: "출제자1", role: "setter", env: "GRADING_SETTER1_PASSWORD" },
  { label: "setter2", email: "haewoong150+setter2@gmail.com", name: "출제자2", role: "setter", env: "GRADING_SETTER2_PASSWORD" },
  { label: "player1", email: "haewoong150+player1@gmail.com", name: "응시자1", role: "player", env: "GRADING_PLAYER1_PASSWORD" },
  { label: "player2", email: "haewoong150+player2@gmail.com", name: "응시자2", role: "player", env: "GRADING_PLAYER2_PASSWORD" },
  { label: "player3", email: "haewoong150+player3@gmail.com", name: "응시자3", role: "player", env: "GRADING_PLAYER3_PASSWORD" },
];
// Test accounts: addresses that do not exist (example.com), no profile row (DESIGN 3.5).
const TEST = [
  { label: "test-n1", email: "qz-test-n1@example.com", env: "TEST_N1_PASSWORD" },
  { label: "test-n2", email: "qz-test-n2@example.com", env: "TEST_N2_PASSWORD" },
];

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`환경 변수 ${name}이 비어 있음(.env.local을 확인함)`);
    process.exit(1);
  }
  return value;
}

const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const secretKey = requireEnv("SUPABASE_SECRET_KEY");
const passwords = Object.fromEntries([...GRADING, ...TEST].map((a) => [a.env, requireEnv(a.env)]));

const supabase = createClient(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUserIdByEmail(email) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`사용자 목록을 읽지 못함: ${error.message}`);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 1000) return null;
  }
}

async function ensureUser(account) {
  const existing = await findUserIdByEmail(account.email);
  if (existing) return { id: existing, created: false };
  const { data, error } = await supabase.auth.admin.createUser({
    email: account.email,
    password: passwords[account.env],
    email_confirm: true, // log in right away, no confirmation mail (notice 4.2 item 1)
  });
  if (error) throw new Error(`${account.label} 계정을 만들지 못함: ${error.message}`);
  return { id: data.user.id, created: true };
}

async function ensureProfile(account, userId) {
  const { data, error } = await supabase
    .from("qz_profiles")
    .select("role, display_name")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`${account.label} 프로필을 읽지 못함: ${error.message}`);
  if (data) {
    const same = data.role === account.role && data.display_name === account.name;
    return same ? "있음" : `있으나 다름(role=${data.role}, 이름=${data.display_name}). 고치지 않음`;
  }
  const { error: insertError } = await supabase
    .from("qz_profiles")
    .insert({ user_id: userId, display_name: account.name, role: account.role });
  if (insertError) throw new Error(`${account.label} 프로필을 넣지 못함: ${insertError.message}`);
  return "넣음";
}

async function main() {
  for (const account of GRADING) {
    const user = await ensureUser(account);
    const profile = await ensureProfile(account, user.id);
    console.log(`${account.label}: 계정 ${user.created ? "만듦" : "있음"}, 프로필 ${profile}`);
  }
  for (const account of TEST) {
    const user = await ensureUser(account);
    const { data } = await supabase.from("qz_profiles").select("user_id").eq("user_id", user.id).maybeSingle();
    console.log(`${account.label}: 계정 ${user.created ? "만듦" : "있음"}, 프로필 ${data ? "있음(시험 전에 확인 필요)" : "없음"}`);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
