"use client";

import { Dashboard } from "@/components/Dashboard";
import { useDashboardData } from "@/lib/chain/useDashboardData";
import { VERA_AGENT_ID } from "@/lib/fixtures";

export default function Page() {
  // === REAL INTEGRATION SEAM: live chain reads via useDashboardData ===
  const { data } = useDashboardData(VERA_AGENT_ID);
  // While loading or if RPC is unreachable, Dashboard renders fixtures.
  return <Dashboard data={data} />;
}
