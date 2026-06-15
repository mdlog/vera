import { scoreToPct, weiToToken, bpsToPct, sideLabel } from "@/lib/format";
import type { DecisionEntry, LeaderboardRow } from "@/lib/fixtures";

export interface OverlayProps {
  score: bigint;
  bond: bigint;
  coverageCap: bigint;
  leaderboard: LeaderboardRow[];
  latest: DecisionEntry | null;
  thesisByHash: Record<string, string>;
}

export function Overlay(props: OverlayProps) {
  const { score, bond, coverageCap, leaderboard, latest, thesisByHash } = props;
  const vera = leaderboard.find((r) => r.name === "VERA");
  const bench = leaderboard.find((r) => r.name !== "VERA");
  const thesis =
    latest?.revealed && latest.thesisHash
      ? (thesisByHash[latest.thesisHash] ?? "Resolving thesis…")
      : "Awaiting next decision…";

  return (
    <div
      data-testid="overlay-root"
      className="flex w-full items-stretch gap-3 bg-transparent p-3 font-mono text-sm text-white"
    >
      <div className="rounded-lg bg-black/70 px-4 py-2 backdrop-blur">
        <div className="text-[10px] uppercase tracking-widest text-[var(--accent)]">
          VERA
        </div>
        <div className="flex gap-4">
          <span>
            score{" "}
            <b data-testid="overlay-score" className="text-[var(--accent)]">
              {scoreToPct(score)}
            </b>
          </span>
          <span>
            bonded <b data-testid="overlay-bond">{weiToToken(bond)} MNT</b>
          </span>
          <span>
            insured <b>{weiToToken(coverageCap)} MNT</b>
          </span>
        </div>
      </div>

      <div className="rounded-lg bg-black/70 px-4 py-2 backdrop-blur">
        <div className="text-[10px] uppercase tracking-widest text-[var(--muted)]">
          PnL — Human vs VERA
        </div>
        <div className="flex gap-4">
          <span>
            VERA{" "}
            <b
              data-testid="overlay-vera-pnl"
              className={
                (vera?.pnlBps ?? 0n) >= 0n
                  ? "text-[var(--accent)]"
                  : "text-[var(--danger)]"
              }
            >
              {vera ? bpsToPct(vera.pnlBps) : "—"}
            </b>
          </span>
          <span>
            {bench?.name ?? "Benchmark"}{" "}
            <b data-testid="overlay-bench-pnl">
              {bench ? bpsToPct(bench.pnlBps) : "—"}
            </b>
          </span>
        </div>
      </div>

      <div className="flex-1 rounded-lg bg-black/70 px-4 py-2 backdrop-blur">
        <div className="text-[10px] uppercase tracking-widest text-[var(--muted)]">
          {latest?.revealed && latest.decision
            ? `${sideLabel(latest.decision.side)} ${latest.decision.leverageX}x · ${latest.decision.sizePct}% size`
            : "Latest thesis"}
        </div>
        <div data-testid="overlay-thesis" className="truncate">
          {thesis}
        </div>
      </div>
    </div>
  );
}
