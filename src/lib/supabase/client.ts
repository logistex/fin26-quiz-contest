// Supabase client for the browser. Used only for Supabase Auth
// (email sign-in, GitHub sign-in, sign-out); data goes through the server (DESIGN 3.1).
import { createBrowserClient } from "@supabase/ssr";

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
