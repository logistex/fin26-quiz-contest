// Korean-time handling (DESIGN 6.2, PRD R-59). Same rules as qz_private.parse_kst:
// YYYY-MM-DDTHH:mm or :ss, optional Z or +hh:mm/-hh:mm; no offset means +09:00.
const PATTERN = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(Z|[+-]\d{2}:\d{2})?$/;

export function toTimestamptz(value: string): string {
  const m = PATTERN.exec(value.trim());
  if (!m) throw new Error("막힘: 시각 형식");
  const [, y, mo, d, h, mi, s = "00", offset] = m;
  const day = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (day.getUTCFullYear() !== Number(y) || day.getUTCMonth() !== Number(mo) - 1 || day.getUTCDate() !== Number(d)) {
    throw new Error("막힘: 시각 형식"); // e.g. 2026-02-30
  }
  return `${y}-${mo}-${d}T${h}:${mi}:${s}${offset ?? "+09:00"}`;
}

const KST = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "long",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatKst(iso: string): string {
  return KST.format(new Date(iso));
}
