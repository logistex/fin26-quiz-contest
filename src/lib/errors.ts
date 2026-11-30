// Turns a DB error into the text shown in `result` (DESIGN 6.1, security review S-14).
// Only messages that start with "막힘:" reach the screen; anything else (constraint
// names, type errors) is logged on the server and replaced with a generic message.
export function toBlockedMessage(error: { message?: string } | null | undefined): string {
  const message = error?.message ?? "";
  if (message.startsWith("막힘:")) return message;
  console.error("db error:", message);
  return "막힘: 입력을 확인하십시오";
}
