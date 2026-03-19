import { getAddress } from "ethers/lib/utils";
import { DATA_API, MAX_SEEN } from "./constant";
import type { ActivityTradePayload, LeaderTrade } from "./types";

const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_ACTIVITY_LIMIT = 20;
const ET_TIMEZONE = "America/New_York";
const HEADER_REPEAT_EVERY = 20;

const TABLE_COLUMNS = {
  time: 22,
  side: 6,
  outcome: 10,
  size: 12,
  price: 10,
  market: 38,
} as const;

const ET_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: ET_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  hourCycle: "h23",
});

let rowsPrinted = 0;

function usage(): never {
  console.error("Usage: npm run watch:activity -- <address> [poll_interval_ms]");
  process.exit(1);
}

function normalizeAddress(input?: string): string {
  if (!input) usage();
  try {
    return getAddress(input).toLowerCase();
  } catch {
    console.error(`Invalid address: ${input}`);
    process.exit(1);
  }
}

function parsePollInterval(input?: string): number {
  if (!input) return DEFAULT_POLL_INTERVAL_MS;
  const interval = Number(input);
  if (!Number.isFinite(interval) || interval < 500) {
    console.error(`Invalid poll interval: ${input}`);
    process.exit(1);
  }
  return Math.floor(interval);
}

function pruneSeen(seen: Set<string>): void {
  if (seen.size <= MAX_SEEN) return;
  const arr = [...seen].slice(-MAX_SEEN / 2);
  seen.clear();
  arr.forEach((id) => seen.add(id));
}

function fmtTime(ts?: number): string {
  const date = ts ? new Date(ts * 1000) : new Date();
  const parts = Object.fromEntries(ET_FORMATTER.formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} ET`;
}

function activityPayloadToLeaderTrade(payload: ActivityTradePayload): LeaderTrade | null {
  if (!payload.asset || !payload.side || payload.size == null || payload.price == null) {
    return null;
  }

  return {
    id: makeActivityId(payload),
    asset_id: payload.asset,
    market: payload.conditionId ?? "",
    side: payload.side,
    size: String(payload.size),
    price: String(payload.price),
    match_time: String(payload.timestamp ?? 0),
    slug: payload.slug,
    eventSlug: payload.eventSlug,
    outcome: payload.outcome,
    title: payload.title,
  };
}

function makeActivityId(payload: ActivityTradePayload): string {
  return [
    payload.transactionHash ?? "",
    payload.timestamp ?? 0,
    payload.asset ?? "",
    payload.side ?? "",
    payload.price ?? "",
    payload.size ?? "",
    payload.outcome ?? "",
  ].join(":");
}

async function fetchLatestActivities(target: string): Promise<ActivityTradePayload[]> {
  const url = `${DATA_API}/activity?user=${encodeURIComponent(target)}&limit=${DEFAULT_ACTIVITY_LIMIT}`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  return Array.isArray(data) ? (data as ActivityTradePayload[]) : [];
}

function formatNumber(value: string, maxDecimals: number): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return num.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  });
}

function fitCell(value: string, width: number, align: "left" | "right" = "left"): string {
  const text = value.length > width ? `${value.slice(0, width - 1)}…` : value;
  return align === "right" ? text.padStart(width) : text.padEnd(width);
}

function buildHeaderRow(): string {
  return [
    fitCell("ET Time", TABLE_COLUMNS.time),
    fitCell("Side", TABLE_COLUMNS.side),
    fitCell("Outcome", TABLE_COLUMNS.outcome),
    fitCell("Size", TABLE_COLUMNS.size, "right"),
    fitCell("Price", TABLE_COLUMNS.price, "right"),
    fitCell("Market", TABLE_COLUMNS.market),
  ].join(" | ");
}

function printTableHeader(): void {
  const header = buildHeaderRow();
  console.log("-".repeat(header.length));
  console.log(header);
  console.log("-".repeat(header.length));
}

function maybePrintTableHeader(): void {
  if (rowsPrinted === 0 || rowsPrinted % HEADER_REPEAT_EVERY === 0) {
    printTableHeader();
  }
}

function printActivity(target: string, payload: ActivityTradePayload): void {
  const trade = activityPayloadToLeaderTrade(payload);
  if (!trade) return;

  maybePrintTableHeader();

  const market = trade.title ?? trade.slug ?? trade.eventSlug ?? trade.asset_id ?? "-";
  const row = [
    fitCell(fmtTime(payload.timestamp), TABLE_COLUMNS.time),
    fitCell(trade.side || "-", TABLE_COLUMNS.side),
    fitCell(trade.outcome ?? "-", TABLE_COLUMNS.outcome),
    fitCell(formatNumber(trade.size, 6), TABLE_COLUMNS.size, "right"),
    fitCell(formatNumber(trade.price, 6), TABLE_COLUMNS.price, "right"),
    fitCell(market, TABLE_COLUMNS.market),
  ].join(" | ");

  console.log(row);
  rowsPrinted += 1;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void> {
  const target = normalizeAddress(process.argv[2]);
  const pollIntervalMs = parsePollInterval(process.argv[3]);
  const seen = new Set<string>();
  let stopped = false;

  console.log("Leader Activity Watcher");
  console.log(`Leader   : ${target}`);
  console.log(`Poll     : ${pollIntervalMs}ms`);
  console.log(`Timezone : ${ET_TIMEZONE} (ET)`);
  console.log(`Started  : ${fmtTime()}`);
  console.log("");

  process.on("SIGINT", () => {
    console.log("");
    console.log(`${fmtTime()} | stopping`);
    stopped = true;
  });

  while (!stopped) {
    try {
      const activities = await fetchLatestActivities(target);
      const ordered = [...activities].sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));

      for (const payload of ordered) {
        const activityType = (payload as ActivityTradePayload & { type?: string }).type;
        if (activityType && activityType !== "TRADE") continue;

        const proxy = payload.proxyWallet?.toLowerCase();
        if (proxy && proxy !== target) continue;

        const id = makeActivityId(payload);
        if (seen.has(id)) continue;

        seen.add(id);
        pruneSeen(seen);
        printActivity(target, payload);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`${fmtTime()} | poll failed | ${message}`);
    }

    if (!stopped) {
      await sleep(pollIntervalMs);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
