import Link from "next/link";
import { contestState, type ContestRow } from "@/lib/contests";
import { formatKst } from "@/lib/time";

export function ContestList({ rows }: { rows: ContestRow[] }) {
  if (rows.length === 0) return <p>아직 대회가 없습니다.</p>;
  return (
    <ul>
      {rows.map((c) => (
        <li key={c.id}>
          <Link data-testid="contest-link" href={`/contests/${c.id}`}>
            {c.title}
          </Link>{" "}
          <span>
            {contestState(c)} · {formatKst(c.starts_at)} ~ {formatKst(c.ends_at)}
          </span>
        </li>
      ))}
    </ul>
  );
}
