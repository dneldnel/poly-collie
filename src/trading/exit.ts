import type { ClobClient } from "@polymarket/clob-client";
import { OrderType, Side } from "@polymarket/clob-client";
import Big = require("big.js");
import type { AppConfig } from "../types";
import { EXIT_INTERVAL_MS } from "../constant";
import { fetchOpenPositions } from "../realtime/positions";

interface Entry {
  entryPrice: Big;
  size: Big;
  maxPrice: Big;
}

const entries = new Map<string, Entry>();

export function recordEntry(assetId: string, size: number, price: number): void {
  const sizeB = new Big(size);
  const priceB = new Big(price);
  const cur = entries.get(assetId);
  if (cur) {
    const newSize = cur.size.plus(sizeB);
    cur.entryPrice = cur.entryPrice.times(cur.size).plus(priceB.times(sizeB)).div(newSize);
    cur.size = newSize;
  } else {
    entries.set(assetId, { entryPrice: priceB, size: sizeB, maxPrice: priceB });
  }
}

export function runExitLoop(client: ClobClient, config: AppConfig): void {
  const { exit: exitConfig, walletAddress } = config;
  if (!walletAddress) return;
  const hasExit = exitConfig.takeProfit > 0 || exitConfig.stopLoss > 0 || exitConfig.trailingStop > 0;
  if (!hasExit) return;

  const takeProfit = exitConfig.takeProfit;
  const stopLoss = exitConfig.stopLoss;
  const trailingStop = exitConfig.trailingStop;

  async function check(): Promise<void> {
    try {
      const positions = await fetchOpenPositions(walletAddress);
      for (const p of positions) {
        const entry = entries.get(p.asset);
        if (!entry || entry.size.lte(0)) continue;
        const curPriceB = new Big(p.curPrice);
        const posSizeB = new Big(p.size);
        const sizeB = entry.size.lte(posSizeB) ? entry.size : posSizeB;
        if (sizeB.lte(0)) continue;
        const pnlPctB = curPriceB.minus(entry.entryPrice).div(entry.entryPrice).times(100);
        const pnlPct = pnlPctB.toNumber();
        const e = entries.get(p.asset)!;
        if (curPriceB.gt(e.maxPrice)) e.maxPrice = curPriceB;
        const trailPctB = e.maxPrice.gt(0)
          ? e.maxPrice.minus(curPriceB).div(e.maxPrice).times(100)
          : new Big(0);
        const trailPct = trailPctB.toNumber();

        let shouldSell = false;
        if (takeProfit > 0 && pnlPct >= takeProfit) shouldSell = true;
        if (stopLoss > 0 && pnlPct <= -stopLoss) shouldSell = true;
        if (trailingStop > 0 && trailPct >= trailingStop) shouldSell = true;
        if (!shouldSell) continue;

        const amount = sizeB.times(curPriceB).toNumber();
        const tickSize = await client.getTickSize(p.asset);
        const negRisk = await client.getNegRisk(p.asset);
        await client.createAndPostMarketOrder(
          { tokenID: p.asset, amount, side: Side.SELL, orderType: OrderType.FOK },
          { tickSize, negRisk },
          OrderType.FOK
        );
        e.size = e.size.minus(sizeB);
        if (e.size.lte(0)) entries.delete(p.asset);
      }
    } catch (e) {
      console.error("exit check", e?.message ?? e);
    }
  }

  setInterval(check, EXIT_INTERVAL_MS);
  check();
}
