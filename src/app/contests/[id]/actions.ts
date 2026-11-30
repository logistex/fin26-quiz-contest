"use server";
// Setter actions on the contest screen (PRD R-08~R-10, R-40, R-60, DESIGN 6.5).
// Every check is done again by the DB functions; errors are shown through a one-time cookie (lib/flash).
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toBlockedMessage } from "@/lib/errors";
import { clearFlash, setFlash } from "@/lib/flash";

const UUID = /^[0-9a-f-]{36}$/i;

async function back(contestId: string, message?: string): Promise<never> {
  if (message) await setFlash(contestId, message);
  else await clearFlash(contestId);
  redirect(`/contests/${contestId}`);
}
function field(form: FormData, name: string): string {
  return String(form.get(name) ?? "");
}
function contestIdOf(form: FormData): string {
  const id = field(form, "contest_id");
  if (!UUID.test(id)) redirect("/");
  return id;
}

// Saves the source only when it differs from the stored one (DESIGN 6.5).
async function saveSourceIfChanged(contestId: string, source: string): Promise<string | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_setter_view", { p_contest_id: contestId });
  if (error) return toBlockedMessage(error);
  const stored = ((data as { source: string | null }).source ?? "") as string;
  if (stored === source) return null;
  if (source.trim() === "" && stored === "") return null;
  const { error: saveError } = await supabase.rpc("qz_save_source", { p_contest_id: contestId, p_body: source });
  return saveError ? toBlockedMessage(saveError) : null;
}

export async function saveSource(form: FormData) {
  const contestId = contestIdOf(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_save_source", { p_contest_id: contestId, p_body: field(form, "source") });
  await back(contestId, error ? toBlockedMessage(error) : undefined);
}

export async function saveQuestion(form: FormData) {
  const contestId = contestIdOf(form);
  const sourceError = await saveSourceIfChanged(contestId, field(form, "source"));
  if (sourceError) await back(contestId, sourceError); // stop here: the question is not saved when the source was refused
  const questionId = field(form, "question_id");
  const correctText = field(form, "correct").trim();
  const correct = /^[1-4]$/.test(correctText) ? Number(correctText) : null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_save_question", {
    p_contest_id: contestId,
    p_question_id: UUID.test(questionId) ? questionId : null,
    p_body: field(form, "body"),
    p_choices: [1, 2, 3, 4].map((n) => field(form, `choice_${n}`)),
    p_correct: correct,
    p_criterion: field(form, "criterion"),
    p_evidence: field(form, "evidence"),
    p_evidence_source: field(form, "evidence_source"),
    p_origin: "manual",
  });
  await back(contestId, error ? toBlockedMessage(error) : undefined);
}

export async function approveQuestion(form: FormData) {
  const contestId = contestIdOf(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_approve_question", { p_question_id: field(form, "question_id") });
  await back(contestId, error ? toBlockedMessage(error) : undefined);
}

export async function deleteQuestion(form: FormData) {
  const contestId = contestIdOf(form);
  const supabase = await createClient();
  const { error } = await supabase.rpc("qz_delete_question", { p_question_id: field(form, "question_id") });
  await back(contestId, error ? toBlockedMessage(error) : undefined);
}
