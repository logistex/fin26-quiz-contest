"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toBlockedMessage } from "@/lib/errors";
import { toTimestamptz } from "@/lib/time";

export type NewContestState = { result: string };

export async function createContest(_prev: NewContestState, form: FormData): Promise<NewContestState> {
  let startsAt: string;
  let endsAt: string;
  try {
    startsAt = toTimestamptz(String(form.get("starts_at") ?? ""));
    endsAt = toTimestamptz(String(form.get("ends_at") ?? ""));
  } catch (e) {
    return { result: (e as Error).message };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_create_contest", {
    p_title: String(form.get("title") ?? ""),
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_source: String(form.get("source") ?? ""),
  });
  if (error) return { result: toBlockedMessage(error) };
  redirect(`/contests/${data as string}`);
}
