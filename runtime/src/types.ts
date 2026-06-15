/** On-chain `uint8 side` encoding. Keep in lockstep with the Plan-1 Decision struct. */
export enum Side {
  LONG = 0,
  SHORT = 1,
}

/** Mirrors Solidity `struct Decision { bytes32 assetId; uint8 side; uint256 sizePct; uint256 leverageX; }`. */
export interface Decision {
  assetId: `0x${string}`;
  side: Side;
  /** Position size as basis points of allotted capital (1% = 100). uint256 → bigint. */
  sizePct: bigint;
  /** Integer leverage multiplier (3x → 3n). uint256 → bigint. */
  leverageX: bigint;
}

/** Mirrors Solidity `struct Mandate { uint256 maxLeverageX; uint256 maxPositionSizePct; uint256 maxDrawdownBps; uint256 maxDailyLossBps; bytes32[] allowedAssets; }`. */
export interface Mandate {
  maxLeverageX: bigint;
  maxPositionSizePct: bigint;
  maxDrawdownBps: bigint;
  maxDailyLossBps: bigint;
  allowedAssets: `0x${string}`[];
}

export interface Kline {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

/** Normalized market view passed to the reasoner. */
export interface MarketSnapshot {
  assetId: `0x${string}`;
  symbol: string;
  lastPrice: number;
  klines: Kline[];
  /** Unix seconds at fetch time. */
  fetchedAt: number;
}

/** Reasoner output: a validated/clamped Decision plus the natural-language thesis. */
export interface ReasonerResult {
  decision: Decision;
  thesis: string;
}

/** Result of placing + (eventually) closing a Bybit order. */
export interface ExecutionResult {
  orderId: string;
  filledQty: number;
  avgFillPrice: number;
  /** keccak256 over the canonical fill record — the "bybitProof" hash. */
  bybitProof: `0x${string}`;
}

/** Mirrors the args to `ReputationOracle.recordOutcome(agentId, int256 realizedPnlBps, weight, evidenceHash)`. */
export interface OutcomeRecord {
  /** int256 → bigint; may be negative. */
  realizedPnlBps: bigint;
  weight: bigint;
  evidenceHash: `0x${string}`;
}
