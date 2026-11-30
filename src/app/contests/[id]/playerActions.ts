"use server";
// Player actions (PRD R-13, R-14, R-16~R-21, R-56). The DB functions decide; errors show as 「막힘: …」.
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toBlockedMessage } from "@/lib/errors";
import { clearFlash, setFlash } from "@/lib/flash";

const UUID = /^[0-9a-f-]{36}$/i;

export async function startAttempt(form: FormData) {
  const contestId = String(form.get("contest_id") ?? "");
  if (!UUID.test(contestId)) redirect("/");
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_start_attempt", { p_contest_id: contestId });
  if (error) {
    await setFlash(contestId, toBlockedMessage(error));
    redirect(`/contests/${contestId}`);
  }
  await clearFlash(contestId);
  redirect(`/contests/${contestId}/attempt`);
}

export async function saveResponse(attemptId: string, questionId: string, position: number): Promise<string> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_save_response", {
    p_attempt_id: attemptId, p_question_id: questionId, p_position: position,
  });
  return error ? toBlockedMessage(error) : "";
}

export async function submitAttempt(attemptId: string): Promise<{ result: string; submitted: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_submit_attempt", { p_attempt_id: attemptId });
  if (error) return { result: toBlockedMessage(error), submitted: false };
  const r = data as { result: "제출" | "지각"; score: number };
  return r.result === "지각"
    ? { result: "지각: 제한 시간 5분이 지나 제출되었습니다. 점수는 0점입니다", submitted: true }
    : { result: `제출: 답안을 냈습니다. 점수는 ${r.score}점입니다`, submitted: true };
}
