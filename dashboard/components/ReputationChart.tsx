"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { scoreToPct, formatTime } from "@/lib/format";
import type { ScorePoint } from "@/lib/fixtures";

export interface ReputationChartProps {
  history: ScorePoint[];
}

export function ReputationChart({ history }: ReputationChartProps) {
  if (history.length === 0) {
    return (
      <section
        data-testid="reputation-empty"
        className="rounded-xl bg-[var(--panel)] p-5 text-sm text-[var(--muted)] ring-1 ring-white/5"
      >
        No reputation history yet.
      </section>
    );
  }

  const last = history[history.length - 1]!;
  const data = history.map((p) => ({
    t: formatTime(p.timestamp),
    score: Number(p.score),
  }));

  return (
    <section className="rounded-xl bg-[var(--panel)] p-5 ring-1 ring-white/5">
      <header className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Reputation</h2>
        <span data-testid="current-score" className="font-mono text-[var(--accent)]">
          {scoreToPct(last.score)}
        </span>
      </header>
      <div className="h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff10" />
            <XAxis dataKey="t" stroke="#6b7280" fontSize={11} />
            <YAxis domain={[0, 1000]} stroke="#6b7280" fontSize={11} />
            <Tooltip />
            <Line
              type="monotone"
              dataKey="score"
              stroke="#00e5a8"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
