import { AppConfig, LeaderTrade } from "../types";
import { recordPollFailure, recordPollSuccess } from "../web";
import { setPositions } from "../web/state";
import { fetchOpenPositions, toPositionSnapshot, toUiPositions, type PositionSnapshot } from "./positions";

export function fmtTime(): string {
  return new Date().toISOString();
}

function logPositionsAll(user: string, curr: PositionSnapshot): void {
  const prefix = `${fmtTime()} | INIT | ${user}`;
  const entries = Object.entries(curr).map(
    ([asset, c]) => `  ${c.slug ?? asset.slice(0, 12) + "…"} ${c.outcome ?? "?"} size ${Number(c.size).toFixed(2)} @ ${c.curPrice}`
  );
  console.log(entries.length ? `${prefix}\n${entries.join("\n")}` : `${prefix} | (none)`);
}

function logPositionChanges(user: string, curr: PositionSnapshot, prev: PositionSnapshot): void {
  const prefix = `${fmtTime()} | POS | ${user}`;
  const lines: string[] = [];
  for (const [asset, c] of Object.entries(curr)) {
    const p = prev[asset];
    const prevSize = p?.size ?? 0;
    const delta = c.size - prevSize;
    if (delta !== 0) {
      const sign = delta > 0 ? "+" : "";
      const slug = c.slug ?? asset.slice(0, 12) + "…";
      const outcome = c.outcome ?? "?";
      lines.push(`  ${slug} ${outcome} ${sign}${Number(delta).toFixed(2)} size ${c.size} @ ${c.curPrice}`);
    }
  }
  for (const asset of Object.keys(prev)) {
    if (!(asset in curr)) {
      const p = prev[asset];
      const slug = p?.slug ?? asset.slice(0, 12) + "…";
      const outcome = p?.outcome ?? "?";
      lines.push(`  ${slug} ${outcome} -${Number(p.size).toFixed(2)} size 0 @ ${p.curPrice}`);
    }
  }
  if (lines.length) console.log(`${prefix}\n${lines.join("\n")}`);
}

export function runPositionPolling(
  config: AppConfig,
  onTrade: (trade: LeaderTrade, fromUser: string) => void,
  initialSnapshots?: Record<string, PositionSnapshot>
): void {
  const targets = config.copy.targetAddresses.map((a) => a.toLowerCase());
  const prev: Record<string, PositionSnapshot> = { ...(initialSnapshots ?? {}) };
  const intervalMs = Math.max(5000, config.copy.pollIntervalSec * 1000);

  async function poll() {
    for (const user of targets) {
      const startedAt = Date.now();
      try {
        const positions = await fetchOpenPositions(user);
        const curr = toPositionSnapshot(positions);

        const pprev = prev[user];
        setPositions(user, toUiPositions(positions));
        if (!pprev) {
          prev[user] = curr;
          logPositionsAll(user, curr);
          recordPollSuccess(Date.now() - startedAt, "copy");
          continue;
        }
        logPositionChanges(user, curr, pprev);
        for (const [asset, c] of Object.entries(curr)) {
          const s = pprev[asset]?.size ?? 0;
          const delta = c.size - s;
          if (delta > 0) {
            const trade: LeaderTrade = {
              id: `${user}-${asset}-${Date.now()}`,
              asset_id: asset,
              market: c.conditionId,
              side: "BUY",
              size: String(delta),
              price: String(c.curPrice),
              match_time: String(Date.now()),
              slug: c.slug,
              outcome: c.outcome,
              endDate: c.endDate,
            };
            onTrade(trade, user);
          } else if (delta < 0 && s > 0) {
            const trade: LeaderTrade = {
              id: `${user}-${asset}-${Date.now()}`,
              asset_id: asset,
              market: c.conditionId,
              side: "SELL",
              size: String(-delta),
              price: String(c.curPrice),
              match_time: String(Date.now()),
              slug: c.slug,
              outcome: c.outcome,
              endDate: c.endDate,
            };
            onTrade(trade, user);
          }
        }
        for (const asset of Object.keys(pprev)) {
          if (!(asset in curr)) {
            const s = pprev[asset];
            const trade: LeaderTrade = {
              id: `${user}-${asset}-${Date.now()}`,
              asset_id: asset,
              market: s.conditionId,
              side: "SELL",
              size: String(s.size),
              price: String(s.curPrice),
              match_time: String(Date.now()),
              slug: s.slug,
              outcome: s.outcome,
              endDate: s.endDate,
            };
            onTrade(trade, user);
          }
        }
        prev[user] = curr;
        recordPollSuccess(Date.now() - startedAt, "copy");
      } catch (e) {
        recordPollFailure(e, Date.now() - startedAt, "copy");
        console.error(`${fmtTime()} | poll ${user}`, e?.message ?? e);
      }
    }
  }

  console.log(`${fmtTime()} | polling ${targets.length} targets every ${config.copy.pollIntervalSec}s`);
  poll();
  setInterval(poll, intervalMs);
}

/** Fetches positions for UI only (no trade callbacks). Use for single-target websocket mode. */
export function runPositionsUiPoll(config: AppConfig): void {
  const targets = config.copy.targetAddresses.map((a) => a.toLowerCase());
  const intervalMs = Math.max(10000, config.copy.pollIntervalSec * 1000);
  async function poll() {
    for (const user of targets) {
      const startedAt = Date.now();
      try {
        const positions = await fetchOpenPositions(user);
        setPositions(user, toUiPositions(positions));
        recordPollSuccess(Date.now() - startedAt, "ui");
      } catch (e) {
        recordPollFailure(e, Date.now() - startedAt, "ui");
      }
    }
  }
  poll();
  setInterval(poll, intervalMs);
}
