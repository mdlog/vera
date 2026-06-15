import { formatUnits } from "viem";

export function bpsToPct(bps: bigint): string {
  const pct = Number(bps) / 100;
  return `${pct.toFixed(2)}%`;
}

export function weiToToken(wei: bigint, decimals = 18): string {
  return Number(formatUnits(wei, decimals)).toFixed(2);
}

export function scoreToPct(score: bigint): string {
  return `${(Number(score) / 10).toFixed(1)}%`;
}

export function shortHex(hex: string): string {
  if (hex.length <= 12) return hex;
  return `${hex.slice(0, 6)}…${hex.slice(-4)}`;
}

export function formatTime(unixSeconds: bigint): string {
  const d = new Date(Number(unixSeconds) * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function sideLabel(side: number): "LONG" | "SHORT" {
  return side === 0 ? "LONG" : "SHORT";
}
