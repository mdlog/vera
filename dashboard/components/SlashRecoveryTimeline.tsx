import { formatTime } from "@/lib/format";
import type { TimelineStep, TimelineKind } from "@/lib/fixtures";

export interface SlashRecoveryTimelineProps {
  steps: TimelineStep[];
}

type Tone = "neutral" | "danger" | "accent";

function toneFor(kind: TimelineKind): Tone {
  if (kind === "violation" || kind === "slash") return "danger";
  if (kind === "recover" || kind === "payout") return "accent";
  return "neutral";
}

const dotColor: Record<Tone, string> = {
  neutral: "bg-[var(--muted)]",
  danger: "bg-[var(--danger)]",
  accent: "bg-[var(--accent)]",
};

export function SlashRecoveryTimeline({ steps }: SlashRecoveryTimelineProps) {
  if (steps.length === 0) {
    return (
      <section
        data-testid="timeline-empty"
        className="rounded-xl bg-[var(--panel)] p-5 text-sm text-[var(--muted)] ring-1 ring-white/5"
      >
        No slash/recovery events yet.
      </section>
    );
  }

  const ordered = steps
    .slice()
    .sort((a, b) => Number(a.timestamp - b.timestamp));

  return (
    <section className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5">
      <h2 className="mb-4 text-lg font-semibold">Slash → Recovery</h2>
      <ol className="relative border-l border-white/10 pl-6">
        {ordered.map((s) => {
          const tone = toneFor(s.kind);
          return (
            <li
              key={s.kind}
              data-testid={`timeline-step-${s.kind}`}
              data-kind={s.kind}
              data-tone={tone}
              className="mb-5 last:mb-0"
            >
              <span
                className={`absolute -left-[7px] mt-1 h-3 w-3 rounded-full ${dotColor[tone]}`}
              />
              <div className="text-xs text-[var(--muted)]">
                {formatTime(s.timestamp)}
              </div>
              <div
                className={`font-medium ${
                  tone === "danger"
                    ? "text-[var(--danger)]"
                    : tone === "accent"
                      ? "text-[var(--accent)]"
                      : "text-[var(--text)]"
                }`}
              >
                {s.label}
              </div>
              <div className="text-sm text-[var(--text)]">{s.detail}</div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
