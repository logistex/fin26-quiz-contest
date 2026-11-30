// One-time result message for the contest screen (review log O-52). The server writes it to a short-lived
// httpOnly cookie scoped to that contest's path, so a link made by someone else cannot put text into `result`.
import { cookies } from "next/headers";

const NAME = "qz_result";
const MAX_AGE = 20; // seconds: long enough for the redirect, short enough not to linger

export function flashCookie(contestId: string, message: string) {
  return {
    name: NAME,
    value: encodeURIComponent(message.slice(0, 300)),
    options: { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: `/contests/${contestId}`, maxAge: MAX_AGE },
  };
}

// For Server Actions.
export async function setFlash(contestId: string, message: string) {
  const c = flashCookie(contestId, message);
  (await cookies()).set(c.name, c.value, c.options);
}

// For the contest page. Shows only 「막힘:」 or 「실패:」 messages written by this app's server.
export async function readFlash(): Promise<string> {
  const raw = (await cookies()).get(NAME)?.value;
  if (!raw) return "";
  let text = "";
  try {
    text = decodeURIComponent(raw);
  } catch {
    return "";
  }
  return /^(막힘|실패):/.test(text) ? text : "";
}
