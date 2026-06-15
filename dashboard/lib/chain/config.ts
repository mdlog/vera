import { defineChain } from "viem";

// Mantle Sepolia testnet (chain id 5003). RPC + chain id overridable via env for
// the live seam (e.g. set NEXT_PUBLIC_CHAIN_ID=31337 to point at a local anvil).
export const mantleTestnet = defineChain({
  id: Number(process.env.NEXT_PUBLIC_CHAIN_ID ?? 5003),
  name: "Mantle Sepolia Testnet",
  nativeCurrency: { name: "Mantle", symbol: "MNT", decimals: 18 },
  rpcUrls: {
    default: {
      http: [
        process.env.NEXT_PUBLIC_MANTLE_RPC_URL ??
          "https://rpc.sepolia.mantle.xyz",
      ],
    },
  },
  blockExplorers: {
    default: {
      name: "Mantle Sepolia Explorer",
      url: "https://explorer.sepolia.mantle.xyz",
    },
  },
  testnet: true,
});

export type Address = `0x${string}`;

function envAddr(key: string): Address {
  const v = process.env[key];
  // Zero address fallback keeps the app renderable offline; real deploy sets env.
  return (v ?? "0x0000000000000000000000000000000000000000") as Address;
}

export const CONTRACTS = {
  registry: envAddr("NEXT_PUBLIC_REGISTRY_ADDR"),
  reputationOracle: envAddr("NEXT_PUBLIC_REPUTATION_ADDR"),
  bondVault: envAddr("NEXT_PUBLIC_BONDVAULT_ADDR"),
  insurancePool: envAddr("NEXT_PUBLIC_INSURANCE_ADDR"),
  decisionLog: envAddr("NEXT_PUBLIC_DECISIONLOG_ADDR"),
  riskMandate: envAddr("NEXT_PUBLIC_RISKMANDATE_ADDR"),
  mandateMonitor: envAddr("NEXT_PUBLIC_MANDATEMONITOR_ADDR"),
  identity: envAddr("NEXT_PUBLIC_IDENTITY_ADDR"),
} as const;
