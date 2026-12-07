// Contest list for the first screen (PRD R-49, DESIGN 6.1, review log O-16).
import { createClient } from "@/lib/supabase/server";

export const TEST_PREFIX = "[시험용] ";

export type ContestRow = { id: string; title: string; starts_at: string; ends_at: string };

export async function listContests(): Promise<{ main: ContestRow[]; tests: ContestRow[] }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("qz_contests")
    .select("id, title, starts_at, ends_at")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("contest list:", error.message);
    return { main: [], tests: [] };
  }
  const rows = (data ?? []) as ContestRow[];
  return {
    main: rows.filter((c) => !c.title.startsWith(TEST_PREFIX)),
    tests: rows.filter((c) => c.title.startsWith(TEST_PREFIX)),
  };
}

export function contestState(c: ContestRow, now = Date.now()): "예정" | "진행 중" | "끝남" {
  if (now < Date.parse(c.starts_at)) return "예정";
  if (now < Date.parse(c.ends_at)) return "진행 중";
  return "끝남";
}

// Display only: the DB functions decide with now() (DESIGN 4.4).
export function hasStarted(c: ContestRow, now = Date.now()): boolean {
  return now >= Date.parse(c.starts_at);
}

// Milliseconds left until the start and the end by the server clock, for RefreshAtBoundary (display only).
export function msUntilBounds(c: ContestRow, now = Date.now()): { startsInMs: number; endsInMs: number } {
  return { startsInMs: Date.parse(c.starts_at) - now, endsInMs: Date.parse(c.ends_at) - now };
}
