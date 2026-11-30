// Who is viewing: verified user id (getClaims) and their own profile row (RLS: own row only).
import { createClient } from "@/lib/supabase/server";

export type Profile = { display_name: string; role: "setter" | "player" };
export type Viewer = { userId: string | null; profile: Profile | null };

export async function getViewer(): Promise<Viewer> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = !error && data?.claims?.sub ? data.claims.sub : null;
  if (!userId) return { userId: null, profile: null };
  const { data: profile } = await supabase
    .from("qz_profiles")
    .select("display_name, role")
    .eq("user_id", userId)
    .maybeSingle();
  return { userId, profile: (profile as Profile | null) ?? null };
}
