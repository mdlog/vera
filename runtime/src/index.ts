import { loadConfig, type VeraConfig } from "./config/env.js";
import { makeChainClients } from "./chain/contracts.js";
import { LiveBybitHttp } from "./marketData.js";
import { AnthropicLlmClient } from "./reasoner.js";
import { LiveBybitTradeClient } from "./executor.js";
import { runRound, type RoundClients, type RoundConfig } from "./orchestrator.js";

/**
 * MVP exit-price provider: re-fetches the ticker last price as the settlement
 * mark. Production would track the actual closing fill of the round's position.
 */
export function buildExitPriceProvider(http: LiveBybitHttp, symbol: string, category: "linear" | "spot") {
  return async (): Promise<number> => {
    const env = (await http.get("/v5/market/tickers", { category, symbol })) as {
      result?: { list?: { lastPrice?: string }[] };
    };
    return Number(env.result?.list?.[0]?.lastPrice ?? "0");
  };
}

export async function main(cfg: VeraConfig = loadConfig()): Promise<void> {
  // REAL INTEGRATION: live clients (chain RPC, Bybit testnet, Anthropic).
  const { publicClient, walletClient } = makeChainClients({
    rpcUrl: cfg.chain.rpcUrl,
    chainId: cfg.chain.chainId,
    privateKey: cfg.agentPrivateKey,
  });
  const bybitHttp = new LiveBybitHttp(cfg.bybit.baseUrl, cfg.bybit.apiKey, cfg.bybit.apiSecret);
  const tradeClient = new LiveBybitTradeClient(cfg.bybit.baseUrl, cfg.bybit.apiKey, cfg.bybit.apiSecret);
  const llm = new AnthropicLlmClient(cfg.anthropicApiKey);

  const clients: RoundClients = {
    market: bybitHttp,
    llm,
    trade: tradeClient,
    wallet: walletClient,
    publicClient,
  };

  const roundCfg: RoundConfig = {
    agentId: cfg.agentId,
    trade: { symbol: cfg.trade.symbol, assetId: cfg.trade.assetId, category: "linear", interval: "1", limit: 60 },
    accountEquityUsd: 1000,
    exitPriceProvider: buildExitPriceProvider(bybitHttp, cfg.trade.symbol, "linear"),
    triggerKeeper: false, // enforcement is on-chain; keeper trigger is opt-in
    contracts: {
      decisionLog: cfg.contracts.decisionLog,
      riskMandate: cfg.contracts.riskMandate,
      reputationOracle: cfg.contracts.reputationOracle,
      mandateMonitor: cfg.contracts.mandateMonitor,
    },
    now: () => Math.floor(Date.now() / 1000),
  };

  // Long-running loop: one round per tick.
  for (;;) {
    try {
      const trace = await runRound(clients, roundCfg);
      console.log(
        JSON.stringify({
          at: new Date().toISOString(),
          commitId: trace.commitId.toString(),
          pnlBps: trace.realizedPnlBps.toString(),
          amended: trace.amended,
          steps: trace.steps,
        }),
      );
    } catch (err) {
      console.error("round failed:", err instanceof Error ? err.message : err);
    }
    await new Promise((r) => setTimeout(r, cfg.tickIntervalMs));
  }
}

// Run only when executed directly (not when imported by tests).
const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] !== undefined &&
  import.meta.url === `file://${process.argv[1]}`;
if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
