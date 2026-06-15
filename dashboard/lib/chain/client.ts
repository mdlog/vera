import { createPublicClient, http, type PublicClient } from "viem";
import { mantleTestnet } from "@/lib/chain/config";

// === REAL INTEGRATION SEAM: Mantle testnet RPC ===
// In production this connects to NEXT_PUBLIC_MANTLE_RPC_URL. In tests, call
// __setPublicClientForTest(fakeClient) to inject canned reads/logs offline.
let override: PublicClient | null = null;
let cached: PublicClient | null = null;

export function getPublicClient(): PublicClient {
  if (override) return override;
  if (!cached) {
    cached = createPublicClient({
      chain: mantleTestnet,
      transport: http(),
    });
  }
  return cached;
}

export function __setPublicClientForTest(client: PublicClient | null): void {
  override = client;
}
