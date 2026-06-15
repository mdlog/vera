"use client";

import { AgentProfileCard } from "@/components/AgentProfileCard";
import { Leaderboard } from "@/components/Leaderboard";
import { DecisionFeed } from "@/components/DecisionFeed";
import { ReputationChart } from "@/components/ReputationChart";
import { SlashRecoveryTimeline } from "@/components/SlashRecoveryTimeline";
import {
  mockAgentProfile,
  mockLeaderboard,
  mockDecisions,
  mockThesisByHash,
  mockScoreHistory,
  mockTimeline,
  type LeaderboardRow,
  type DecisionEntry,
  type ScorePoint,
  type TimelineStep,
  type AgentProfile,
} from "@/lib/fixtures";

export interface DashboardData {
  profile: AgentProfile;
  leaderboard: LeaderboardRow[];
  decisions: DecisionEntry[];
  thesisByHash: Record<string, string>;
  scoreHistory: ScorePoint[];
  timeline: TimelineStep[];
}

const FALLBACK: DashboardData = {
  profile: mockAgentProfile,
  leaderboard: mockLeaderboard,
  decisions: mockDecisions,
  thesisByHash: mockThesisByHash,
  scoreHistory: mockScoreHistory,
  timeline: mockTimeline,
};

export interface DashboardProps {
  data?: DashboardData;
}

export function Dashboard({ data = FALLBACK }: DashboardProps) {
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">
          VERA — The Accountable Trader
        </h1>
        <span className="text-sm text-[var(--muted)]">Mantle Testnet · Live</span>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <AgentProfileCard
            name="VERA"
            bond={data.profile.bond}
            score={data.profile.score}
            coverageCap={data.profile.coverageCap}
            identityURI={data.profile.identityURI}
            owner={data.profile.owner}
          />
        </div>
        <div className="lg:col-span-2">
          <Leaderboard rows={data.leaderboard} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DecisionFeed
          entries={data.decisions}
          thesisByHash={data.thesisByHash}
        />
        <div className="space-y-6">
          <ReputationChart history={data.scoreHistory} />
          <SlashRecoveryTimeline steps={data.timeline} />
        </div>
      </div>
    </main>
  );
}
