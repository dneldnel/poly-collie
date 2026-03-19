import { loadConfig } from "./config";
import { runActivityStream, logTrade, runPositionPolling, runPositionsUiPoll } from "./realtime";
import { copyTrade, shouldCopyTrade, recordEntry, runExitLoop } from "./trading";
import { runStartupPreflight, runStartupSync } from "./startup";
import {
  captureError,
  recordOrderAttempt,
  recordOrderFailure,
  recordOrderSuccess,
  recordTradeEligible,
  recordTradeSeen,
  recordTradeSimulated,
  setStatus,
  setTransportMode,
  setUiConfig,
  startWebServer,
} from "./web";

async function run() {
  const config = loadConfig();
  const targets = config.copy.targetAddresses;
  if (!targets.length) {
    captureError("startup", "No targets. Set copy.target_address in trade.toml");
    console.error("No targets. Set copy.target_address in trade.toml");
    process.exit(1);
  }
  const { client } = await runStartupPreflight(config);

  setStatus(config.simulationMode ? "Sim" : "Live", targets.length, config.walletAddress, targets, {
    port: config.port,
    host: config.web.host,
    publicAccess: config.web.publicAccess,
    authEnabled: Boolean(config.web.accessToken),
  });
  if (config.ui) setUiConfig(config.ui);
  const { leaderSnapshots } = await runStartupSync(config);
  startWebServer({
    port: config.port,
    host: config.web.host,
    accessToken: config.web.accessToken,
    corsOrigin: config.web.corsOrigin,
  });

  if (client && (config.exit.takeProfit > 0 || config.exit.stopLoss > 0 || config.exit.trailingStop > 0)) {
    runExitLoop(client, config);
  }

  if (targets.length === 1) {
    setTransportMode("websocket");
    console.log(config.simulationMode ? "Simulation" : "Subscribe", "| 1 target");
    runActivityStream(client, config);
    runPositionsUiPoll(config);
  } else {
    setTransportMode("polling");
    console.log(config.simulationMode ? "Simulation" : "Polling", `| ${targets.length} targets`);
    runPositionPolling(config, (trade, fromUser) => {
      recordTradeSeen();
      if (!shouldCopyTrade(config, trade)) return;
      recordTradeEligible();
      if (config.simulationMode) {
        recordTradeSimulated();
        logTrade("SIM", trade, { targetAddress: fromUser, copyStatus: "skipped" });
      } else if (client) {
        recordOrderAttempt();
        copyTrade(
          client,
          trade,
          config.copy.sizeMultiplier,
          config.chainId,
          config.filter.buyAmountLimitInUsd
        )
          .then((filled) => {
            recordOrderSuccess();
            if (filled && trade.side === "BUY") recordEntry(trade.asset_id, filled.size, filled.price);
            logTrade("LIVE", trade, { targetAddress: fromUser, copyStatus: "ok" });
          })
          .catch((e) => {
            recordOrderFailure(e);
            logTrade("LIVE", trade, { targetAddress: fromUser, copyStatus: "FAILED" });
            console.error("  ", e?.message ?? e);
          });
      }
    }, leaderSnapshots);
  }
}

run().catch((e) => {
  captureError("runtime", e);
  console.error(e);
  process.exit(1);
});
