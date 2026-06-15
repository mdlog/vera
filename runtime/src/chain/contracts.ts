import {
  createPublicClient,
  createWalletClient,
  http,
  defineChain,
  type PublicClient,
  type WalletClient,
  type Account,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

/**
 * The Decision struct as a reusable viem ABI tuple param. The component order
 * (assetId, side, sizePct, leverageX) MUST match the Solidity struct exactly —
 * abi.encode order is positional, and the on-chain commitHash check depends on it.
 */
export const decisionStructAbiParam = {
  name: "d",
  type: "tuple",
  internalType: "struct Decision",
  components: [
    { name: "assetId", type: "bytes32", internalType: "bytes32" },
    { name: "side", type: "uint8", internalType: "uint8" },
    { name: "sizePct", type: "uint256", internalType: "uint256" },
    { name: "leverageX", type: "uint256", internalType: "uint256" },
  ],
} as const;

export const mandateStructAbiParam = {
  name: "m",
  type: "tuple",
  internalType: "struct Mandate",
  components: [
    { name: "maxLeverageX", type: "uint256", internalType: "uint256" },
    { name: "maxPositionSizePct", type: "uint256", internalType: "uint256" },
    { name: "maxDrawdownBps", type: "uint256", internalType: "uint256" },
    { name: "maxDailyLossBps", type: "uint256", internalType: "uint256" },
    { name: "allowedAssets", type: "bytes32[]", internalType: "bytes32[]" },
  ],
} as const;

export const decisionLogAbi = [
  {
    type: "function",
    name: "commitDecision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "commitHash", type: "bytes32" },
      { name: "mandateVersion", type: "uint256" },
    ],
    outputs: [{ name: "commitId", type: "uint256" }],
  },
  {
    type: "function",
    name: "revealDecision",
    stateMutability: "nonpayable",
    inputs: [
      { name: "commitId", type: "uint256" },
      decisionStructAbiParam,
      { name: "nonce", type: "bytes32" },
      { name: "thesisHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "getCommit",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { name: "agentId", type: "bytes32" },
      { name: "commitHash", type: "bytes32" },
      { name: "mandateVersion", type: "uint256" },
      { name: "revealed", type: "bool" },
      { name: "timestamp", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "getReveal",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { ...decisionStructAbiParam, name: "d" },
      { name: "thesisHash", type: "bytes32" },
    ],
  },
  {
    type: "event",
    name: "DecisionCommitted",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "commitHash", type: "bytes32", indexed: false },
      { name: "mandateVersion", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "DecisionRevealed",
    inputs: [
      { name: "commitId", type: "uint256", indexed: true },
      { name: "thesisHash", type: "bytes32", indexed: false },
    ],
  },
] as const;

export const riskMandateAbi = [
  {
    type: "function",
    name: "publishMandate",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentId", type: "bytes32" }, mandateStructAbiParam],
    outputs: [{ name: "version", type: "uint256" }],
  },
  {
    type: "function",
    name: "amendStrategy",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      mandateStructAbiParam,
      { name: "postmortemURI", type: "string" },
    ],
    outputs: [{ name: "newVersion", type: "uint256" }],
  },
  {
    type: "function",
    name: "currentVersion",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "version", type: "uint256" }],
  },
  {
    type: "function",
    name: "mandateOf",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "version", type: "uint256" },
    ],
    outputs: [{ ...mandateStructAbiParam, name: "m" }],
  },
  {
    type: "event",
    name: "MandatePublished",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "version", type: "uint256", indexed: false },
    ],
  },
  {
    type: "event",
    name: "StrategyAmended",
    inputs: [
      { name: "agentId", type: "bytes32", indexed: true },
      { name: "newVersion", type: "uint256", indexed: false },
      { name: "postmortemURI", type: "string", indexed: false },
    ],
  },
] as const;

export const reputationOracleAbi = [
  {
    type: "function",
    name: "recordOutcome",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "realizedPnlBps", type: "int256" },
      { name: "weight", type: "uint256" },
      { name: "evidenceHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "scoreOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "score", type: "uint256" }],
  },
] as const;

export const mandateMonitorAbi = [
  {
    type: "function",
    name: "checkAndEnforce",
    stateMutability: "nonpayable",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "isViolation",
    stateMutability: "view",
    inputs: [{ name: "commitId", type: "uint256" }],
    outputs: [
      { name: "violated", type: "bool" },
      { name: "reasonHash", type: "bytes32" },
    ],
  },
] as const;

export const bondVaultAbi = [
  {
    type: "function",
    name: "bondOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "amount", type: "uint256" }],
  },
  {
    type: "function",
    name: "isLocked",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "locked", type: "bool" }],
  },
] as const;

export const proofStakeRegistryAbi = [
  {
    type: "function",
    name: "isEligible",
    stateMutability: "view",
    inputs: [
      { name: "agentId", type: "bytes32" },
      { name: "minBond", type: "uint256" },
      { name: "minScore", type: "uint256" },
    ],
    outputs: [{ name: "eligible", type: "bool" }],
  },
  {
    type: "function",
    name: "getAgentProfile",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [
      { name: "bond", type: "uint256" },
      { name: "score", type: "uint256" },
      { name: "activeClaimsCount", type: "uint256" },
      { name: "coverageCapValue", type: "uint256" },
      { name: "identityURI", type: "string" },
    ],
  },
  {
    type: "function",
    name: "feeBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "bps", type: "uint256" }],
  },
] as const;

export const erc8004IdentityAbi = [
  {
    type: "function",
    name: "ownerOf",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "owner", type: "address" }],
  },
  {
    type: "function",
    name: "identityURI",
    stateMutability: "view",
    inputs: [{ name: "agentId", type: "bytes32" }],
    outputs: [{ name: "uri", type: "string" }],
  },
] as const;

export interface ChainClients {
  publicClient: PublicClient;
  walletClient: WalletClient;
  account: Account;
}

/**
 * REAL INTEGRATION: builds live viem clients pointed at Mantle testnet.
 * Tests never call this — they inject FakePublicClient / FakeWalletClient instead.
 */
export function makeChainClients(opts: {
  rpcUrl: string;
  chainId: number;
  privateKey: `0x${string}`;
}): ChainClients {
  const chain = defineChain({
    id: opts.chainId,
    name: "mantle-testnet",
    nativeCurrency: { name: "MNT", symbol: "MNT", decimals: 18 },
    rpcUrls: { default: { http: [opts.rpcUrl] } },
  });
  const account = privateKeyToAccount(opts.privateKey);
  const publicClient = createPublicClient({ chain, transport: http(opts.rpcUrl) });
  const walletClient = createWalletClient({ account, chain, transport: http(opts.rpcUrl) });
  return { publicClient, walletClient, account };
}
