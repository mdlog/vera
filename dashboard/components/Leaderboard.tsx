import { bpsToPct, scoreToPct } from "@/lib/format";
import type { LeaderboardRow } from "@/lib/fixtures";

export interface LeaderboardProps {
  rows: LeaderboardRow[];
}

function yesNo(v: boolean): "Yes" | "No" {
  return v ? "Yes" : "No";
}

export function Leaderboard({ rows }: LeaderboardProps) {
  return (
    <section
      data-testid="leaderboard"
      className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5"
    >
      <h2 className="mb-4 text-lg font-semibold">Human vs VERA</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-[var(--muted)]">
            <th className="pb-2">Competitor</th>
            <th className="pb-2">PnL</th>
            <th className="pb-2">Bonded</th>
            <th className="pb-2">Score</th>
            <th className="pb-2">Insured</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pnlPositive = r.pnlBps >= 0n;
            return (
              <tr
                key={r.name}
                data-testid={`row-${r.name}`}
                className="border-t border-white/5"
              >
                <td className="py-2 font-medium">{r.name}</td>
                <td
                  data-testid="pnl"
                  className={`py-2 font-mono ${
                    pnlPositive ? "text-[var(--accent)]" : "text-[var(--danger)]"
                  }`}
                >
                  {bpsToPct(r.pnlBps)}
                </td>
                <td data-testid="bonded" className="py-2">
                  {yesNo(r.bonded)}
                </td>
                <td data-testid="score" className="py-2 font-mono">
                  {r.score === null ? "—" : scoreToPct(r.score)}
                </td>
                <td data-testid="insured" className="py-2">
                  {yesNo(r.insured)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
