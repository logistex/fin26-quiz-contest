// Supabase client for Server Components, Server Actions and Route Handlers.
// Uses the publishable key and the user's session cookie, so RLS and the qz_ DB
// functions apply on the server path as well (DESIGN 3.1, 3.5). No secret key here.
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component: cookies cannot be written here.
            // src/proxy.ts refreshes the session on every request instead.
          }
        },
      },
    },
  );
}

// Returns the verified user id, or null. getClaims() verifies the JWT signature;
// The cookie session (getSession) is not trusted on the server (DESIGN 3.5, security review S-13).
export async function getUserId(): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  return data.claims.sub;
}
