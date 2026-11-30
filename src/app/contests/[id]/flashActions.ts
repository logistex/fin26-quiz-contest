"use server";
// Called once by the contest screen after it has shown a result message, so a reload does not show it again.
import { clearFlash } from "@/lib/flash";

const UUID = /^[0-9a-f-]{36}$/i;

export async function consumeFlash(contestId: string) {
  if (UUID.test(contestId)) await clearFlash(contestId);
}
