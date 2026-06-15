import { sideLabel, formatTime } from "@/lib/format";
import type { DecisionEntry } from "@/lib/fixtures";

export interface DecisionFeedProps {
  entries: DecisionEntry[];
  // thesisHash -> resolved natural-language text (resolved upstream from IPFS).
  thesisByHash: Record<string, string>;
}

export function DecisionFeed({ entries, thesisByHash }: DecisionFeedProps) {
  const ordered = entries
    .slice()
    .sort((a, b) => Number(b.timestamp - a.timestamp));

  return (
    <section
      data-testid="decision-feed"
      className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5"
    >
      <h2 className="mb-4 text-lg font-semibold">Decision Feed</h2>
      <ul className="space-y-3">
        {ordered.map((e) => {
          const thesis = e.revealed
            ? e.thesisHash && thesisByHash[e.thesisHash]
              ? thesisByHash[e.thesisHash]
              : "Resolving thesis from IPFS…"
            : "Committed on-chain before outcome — awaiting reveal.";
          return (
            <li
              key={e.commitId.toString()}
              data-testid={`decision-${e.commitId}`}
              className="rounded-lg border border-white/5 p-3"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--muted)]">
                  #{e.commitId.toString()} · {formatTime(e.timestamp)} · mandate v
                  {e.mandateVersion.toString()}
                </span>
                <span
                  data-testid="status"
                  className={`rounded px-2 py-0.5 font-medium ${
                    e.revealed
                      ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                      : "bg-white/10 text-[var(--muted)]"
                  }`}
                >
                  {e.revealed ? "REVEALED" : "COMMITTED"}
                </span>
              </div>
              {e.revealed && e.decision && (
                <div className="mt-2 flex gap-2 font-mono text-sm">
                  <span
                    className={
                      e.decision.side === 0
                        ? "text-[var(--accent)]"
                        : "text-[var(--danger)]"
                    }
                  >
                    {sideLabel(e.decision.side)}
                  </span>
                  <span>{e.decision.sizePct.toString()}% size</span>
                  <span>{e.decision.leverageX.toString()}x</span>
                </div>
              )}
              <p data-testid="thesis" className="mt-2 text-sm text-[var(--text)]">
                {thesis}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
