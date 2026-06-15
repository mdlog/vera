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
      <div className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -8 }}>
            <defs>
              <linearGradient id="repLine" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#00e5a8" />
                <stop offset="100%" stopColor="#3bdcff" />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#ffffff12" vertical={false} />
            <XAxis
              dataKey="t"
              stroke="#6b7280"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              minTickGap={24}
            />
            <YAxis
              domain={[0, 1000]}
              ticks={[0, 250, 500, 750, 1000]}
              stroke="#6b7280"
              fontSize={11}
              tickLine={false}
              axisLine={false}
              width={32}
            />
            <Tooltip
              contentStyle={{
                background: "#0b0f14",
                border: "1px solid #ffffff14",
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: "#9ca3af" }}
            />
            <Line
              type="monotone"
              dataKey="score"
              stroke="url(#repLine)"
              strokeWidth={2.5}
              dot={{ r: 2, fill: "#00e5a8", strokeWidth: 0 }}
              activeDot={{ r: 4 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
