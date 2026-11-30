"use client";
// Email/password login for grading accounts and GitHub login (notice 2.6.2, PRD R-52, R-53).
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function LoginForm() {
  const router = useRouter();
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setResult("");
    const { error } = await createClient().auth.signInWithPassword({
      email: String(form.get("email") ?? ""),
      password: String(form.get("password") ?? ""),
    });
    setBusy(false);
    if (error) {
      setResult("막힘: 이메일이나 비밀번호를 확인하십시오");
      return;
    }
    router.refresh();
  }

  async function onGithub() {
    setResult("");
    // Site URL stays localhost, so the deployed origin is passed explicitly (review log O-41).
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "github",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setResult("실패: 깃허브 로그인을 시작하지 못했습니다. 잠시 뒤 다시 누르십시오");
  }

  return (
    <section className="card" aria-labelledby="login-title">
      <h2 id="login-title">로그인</h2>
      <form onSubmit={onSubmit}>
        <label>
          이메일
          <input data-testid="login-email" name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          비밀번호
          <input data-testid="login-password" name="password" type="password" autoComplete="current-password" required />
        </label>
        <button data-testid="login-submit" className="btn-primary" type="submit" disabled={busy}>
          {busy ? "로그인하는 중" : "로그인"}
        </button>
      </form>
      <div className="actions">
        <button data-testid="login-github" type="button" onClick={onGithub}>
          깃허브로 로그인
        </button>
      </div>
      <p data-testid="result" role="status" className={`result${/^(막힘|실패):/.test(result) ? " is-error" : ""}`}>{result}</p>
    </section>
  );
}
