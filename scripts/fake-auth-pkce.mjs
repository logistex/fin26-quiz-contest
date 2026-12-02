// 2026-12-02 10:30 KST
// Fake Supabase Auth for the local run of the GitHub callback's success branch (test plan T-134).
// It answers POST /auth/v1/token?grant_type=pkce with a made-up session, so exchangeCodeForSession succeeds
// without GitHub and without the real Supabase project. Nothing here reaches the network.
//   node scripts/fake-auth-pkce.mjs            (port 3201, or FAKE_AUTH_PORT)
// The app is then started against it:
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:3201 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=fake npx next dev -p 3200
// GET /calls returns how many pkce exchanges it has answered (the test reads it to prove the success branch ran).
// Request bodies, cookies and the made-up tokens are never printed.
import http from "node:http";

const port = Number(process.env.FAKE_AUTH_PORT ?? 3201);
let pkceCalls = 0;

const b64url = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
// Unsigned token in the JWT shape; only its expiry and subject are read by auth-js. Not a real key or session.
function fakeToken(sub) {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ sub, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600 })}.fake`;
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

http
  .createServer((req, res) => {
    const url = new URL(req.url ?? "/", `http://localhost:${port}`);
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      console.log(`fake-auth: ${req.method} ${url.pathname}${url.searchParams.has("grant_type") ? `?grant_type=${url.searchParams.get("grant_type")}` : ""}`);
      if (req.method === "GET" && url.pathname === "/calls") return send(res, 200, { pkce: pkceCalls });
      if (req.method === "POST" && url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
        let body = {};
        try {
          body = JSON.parse(raw);
        } catch {}
        // A real server refuses an exchange without both values; so does this one.
        if (!body.auth_code || !body.code_verifier) return send(res, 400, { error: "invalid_request", error_description: "missing code or verifier" });
        pkceCalls += 1;
        const sub = "00000000-0000-4000-8000-00000000c0de";
        return send(res, 200, {
          access_token: fakeToken(sub), token_type: "bearer", expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: "fake-refresh",
          user: { id: sub, aud: "authenticated", role: "authenticated", email: "qz-fake@example.com", app_metadata: { provider: "github" }, user_metadata: {}, created_at: new Date().toISOString() },
        });
      }
      // getUser, refresh and anything else: the made-up session is not accepted, as the real server would do.
      return send(res, 401, { code: 401, error_code: "bad_jwt", msg: "fake auth server: not a real session" });
    });
  })
  .listen(port, () => console.log(`fake-auth: listening on http://localhost:${port}`));
