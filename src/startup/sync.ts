import { fetchOpenPositions, toPositionSnapshot, toUiPositions, type OpenPosition, type PositionSnapshot } from "../realtime/positions";
import type { AppConfig } from "../types";
import { setPositions } from "../web/state";

export interface StartupSyncResult {
  leaderSnapshots: Record<string, PositionSnapshot>;
}

interface AggregatePosition {
  slug?: string;
  outcome?: string;
  size: number;
}

function formatNumber(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

function compactAddress(value: string): string {
  if (value.length <= 14) return value;
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
}

function aggregatePositions(positions: OpenPosition[]): Map<string, AggregatePosition> {
  const map = new Map<string, AggregatePosition>();
  for (const position of positions) {
    const current = map.get(position.asset);
    if (current) {
      current.size += position.size;
      continue;
    }
    map.set(position.asset, {
      slug: position.slug,
      outcome: position.outcome,
      size: position.size,
    });
  }
  return map;
}

function renderDiffExamples(
  leaders: Map<string, AggregatePosition>,
  follower: Map<string, AggregatePosition>,
  limit = 8
): string[] {
  const lines: string[] = [];

  for (const [asset, leaderPosition] of leaders) {
    const followerPosition = follower.get(asset);
    const label = `${leaderPosition.slug ?? asset.slice(0, 12) + "…"} ${leaderPosition.outcome ?? "?"}`.trim();
    if (!followerPosition) {
      lines.push(`  leader-only | ${label} | leader ${formatNumber(leaderPosition.size)} | follower 0`);
    } else if (Math.abs(leaderPosition.size - followerPosition.size) > 1e-9) {
      lines.push(
        `  size-diff   | ${label} | leader ${formatNumber(leaderPosition.size)} | follower ${formatNumber(followerPosition.size)}`
      );
    }
    if (lines.length >= limit) return lines;
  }

  for (const [asset, followerPosition] of follower) {
    if (leaders.has(asset)) continue;
    const label = `${followerPosition.slug ?? asset.slice(0, 12) + "…"} ${followerPosition.outcome ?? "?"}`.trim();
    lines.push(`  follower-only | ${label} | leader 0 | follower ${formatNumber(followerPosition.size)}`);
    if (lines.length >= limit) return lines;
  }

  return lines;
}

export async function runStartupSync(config: AppConfig): Promise<StartupSyncResult> {
  const leaderUsers = config.copy.targetAddresses.map((address) => address.toLowerCase());
  const followerUser = config.walletAddress.toLowerCase();

  console.log("[startup sync] syncing leader/follower positions...");

  const leaderResults = await Promise.all(
    leaderUsers.map(async (user) => ({
      user,
      positions: await fetchOpenPositions(user),
    }))
  );
  const followerPositions = await fetchOpenPositions(followerUser);

  const leaderSnapshots: Record<string, PositionSnapshot> = {};
  const combinedLeaderPositions: OpenPosition[] = [];

  for (const result of leaderResults) {
    leaderSnapshots[result.user] = toPositionSnapshot(result.positions);
    combinedLeaderPositions.push(...result.positions);
    setPositions(result.user, toUiPositions(result.positions));
  }
  setPositions(followerUser, toUiPositions(followerPositions));

  const leaderAggregate = aggregatePositions(combinedLeaderPositions);
  const followerAggregate = aggregatePositions(followerPositions);
  const overlap = [...leaderAggregate.keys()].filter((asset) => followerAggregate.has(asset)).length;
  const leaderOnly = [...leaderAggregate.keys()].filter((asset) => !followerAggregate.has(asset)).length;
  const followerOnly = [...followerAggregate.keys()].filter((asset) => !leaderAggregate.has(asset)).length;
  const sizeMismatches = [...leaderAggregate.entries()].filter(([asset, leaderPosition]) => {
    const followerPosition = followerAggregate.get(asset);
    return followerPosition && Math.abs(leaderPosition.size - followerPosition.size) > 1e-9;
  }).length;

  console.log(
    `[startup sync] leaders=${leaderUsers.length} wallets | open positions=${combinedLeaderPositions.length} | unique assets=${leaderAggregate.size}`
  );
  for (const result of leaderResults) {
    console.log(`  leader ${compactAddress(result.user)} | ${result.positions.length} position(s)`);
  }
  console.log(`  follower ${compactAddress(followerUser)} | ${followerPositions.length} position(s)`);
  console.log(
    `[startup sync] overlap=${overlap} | leader-only=${leaderOnly} | follower-only=${followerOnly} | size-mismatches=${sizeMismatches}`
  );

  const examples = renderDiffExamples(leaderAggregate, followerAggregate);
  if (examples.length) {
    console.log("[startup sync] diff samples");
    for (const line of examples) console.log(line);
  } else {
    console.log("[startup sync] no startup position diff");
  }

  return { leaderSnapshots };
}
