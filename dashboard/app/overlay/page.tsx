"use client";

import { Overlay } from "@/components/Overlay";
import { useDashboardData } from "@/lib/chain/useDashboardData";
import {
  VERA_AGENT_ID,
  mockAgentProfile,
  mockLeaderboard,
  mockDecisions,
  mockThesisByHash,
} from "@/lib/fixtures";

export default function OverlayPage() {
  // === REAL INTEGRATION SEAM: live chain reads via useDashboardData ===
  const { data } = useDashboardData(VERA_AGENT_ID);

  const profile = data?.profile ?? mockAgentProfile;
  const leaderboard = data?.leaderboard ?? mockLeaderboard;
  const decisions = data?.decisions ?? mockDecisions;
  const thesisByHash = data?.thesisByHash ?? mockThesisByHash;
  const latest =
    decisions
      .filter((d) => d.revealed)
      .slice()
      .sort((a, b) => Number(b.timestamp - a.timestamp))[0] ?? null;

  return (
    <Overlay
      score={profile.score}
      bond={profile.bond}
      coverageCap={profile.coverageCap}
      leaderboard={leaderboard}
      latest={latest}
      thesisByHash={thesisByHash}
    />
  );
}
