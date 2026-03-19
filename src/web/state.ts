export interface TradeLog {
  time: string;
  tag: string;
  side: string;
  outcome: string;
  size: string;
  price: string;
  slug: string;
  extra?: string;
  targetAddress?: string;
  copyStatus?: string;
}

export interface PositionSummary {
  slug: string;
  outcome: string;
  size: number;
  curPrice: number;
  /** Size change since last poll (+ / -) for UI highlight */
  delta?: number;
  /** ISO timestamp when delta was first observed (for sort-to-top duration) */
  deltaAt?: string;
}

export interface SystemError {
  time: string;
  scope: string;
  message: string;
}

export interface MonitorState {
  process: {
    startedAt: string;
    pid: number;
    uptimeSec: number;
    memoryRss: number;
    memoryHeapUsed: number;
  };
  stream: {
    mode: "idle" | "websocket" | "polling";
    connected: boolean;
    lastConnectAt?: string;
    lastMessageAt?: string;
    reconnectCount: number;
  };
  polling: {
    lastPollAt?: string;
    lastPollScope?: "copy" | "ui";
    lastPollDurationMs?: number;
    lastPollOkAt?: string;
    lastPollErrorAt?: string;
    consecutiveFailures: number;
    totalPolls: number;
  };
  trading: {
    tradesSeen: number;
    tradesEligible: number;
    simulated: number;
    ordersAttempted: number;
    ordersOk: number;
    ordersFailed: number;
    lastOrderAt?: string;
    lastOrderErrorAt?: string;
  };
  errors: SystemError[];
}

const MAX_LOGS = 100;
const MAX_ERRORS = 50;
const logs: TradeLog[] = [];
let status: {
  mode: string;
  targets: number;
  wallet?: string;
  targetAddresses?: string[];
  port?: number;
  host?: string;
  publicAccess?: boolean;
  authEnabled?: boolean;
} = {
  mode: "",
  targets: 0,
};
let uiConfig: { deltaHighlightSec: number; deltaAnimationSec: number } = {
  deltaHighlightSec: 10,
  deltaAnimationSec: 2,
};
const positionsByUser: Record<string, PositionSummary[]> = {};
/** prev size by user and "slug|outcome" for delta computation */
const prevSizes: Record<string, Record<string, number>> = {};
const startedAt = new Date().toISOString();
const monitor: MonitorState = {
  process: {
    startedAt,
    pid: process.pid,
    uptimeSec: 0,
    memoryRss: 0,
    memoryHeapUsed: 0,
  },
  stream: {
    mode: "idle",
    connected: false,
    reconnectCount: 0,
  },
  polling: {
    consecutiveFailures: 0,
    totalPolls: 0,
  },
  trading: {
    tradesSeen: 0,
    tradesEligible: 0,
    simulated: 0,
    ordersAttempted: 0,
    ordersOk: 0,
    ordersFailed: 0,
  },
  errors: [],
};

function nowIso(): string {
  return new Date().toISOString();
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function pushError(scope: string, message: string): void {
  monitor.errors.push({ time: nowIso(), scope, message });
  if (monitor.errors.length > MAX_ERRORS) monitor.errors.shift();
}

export function pushTrade(
  tag: string,
  trade: { side: string; size: string; price: string; asset_id: string; slug?: string; outcome?: string },
  opts?: string | { targetAddress?: string; copyStatus?: string }
): void {
  let targetAddress: string | undefined;
  let copyStatus: string | undefined;
  if (typeof opts === "string") {
    const m = opts.match(/^from\s+(0x[a-fA-F0-9]+)\s+(.+)$/);
    if (m) {
      targetAddress = m[1];
      copyStatus = m[2];
    } else {
      copyStatus = opts;
    }
  } else if (opts) {
    targetAddress = opts.targetAddress;
    copyStatus = opts.copyStatus;
  }
  logs.push({
    time: new Date().toISOString(),
    tag,
    side: trade.side,
    outcome: trade.outcome ?? "?",
    size: trade.size,
    price: trade.price,
    slug: trade.slug ?? trade.asset_id.slice(0, 12) + "…",
    targetAddress,
    copyStatus,
  });
  if (logs.length > MAX_LOGS) logs.shift();
}

export function setStatus(
  mode: string,
  targets: number,
  wallet?: string,
  targetAddresses?: string[],
  web?: { port?: number; host?: string; publicAccess?: boolean; authEnabled?: boolean }
): void {
  status = { mode, targets, wallet, targetAddresses, ...web };
}

export function setUiConfig(config: { deltaHighlightSec: number; deltaAnimationSec: number }): void {
  uiConfig = config;
}

export function setTransportMode(mode: MonitorState["stream"]["mode"]): void {
  monitor.stream.mode = mode;
  if (mode !== "websocket") monitor.stream.connected = false;
}

export function markStreamConnected(): void {
  if (monitor.stream.lastConnectAt) monitor.stream.reconnectCount += 1;
  monitor.stream.connected = true;
  monitor.stream.lastConnectAt = nowIso();
}

export function markStreamDisconnected(reason?: unknown): void {
  monitor.stream.connected = false;
  if (reason != null) pushError("stream", errorMessage(reason));
}

export function markStreamMessage(): void {
  monitor.stream.lastMessageAt = nowIso();
}

export function recordPollSuccess(durationMs: number, scope: "copy" | "ui"): void {
  const at = nowIso();
  monitor.polling.lastPollAt = at;
  monitor.polling.lastPollScope = scope;
  monitor.polling.lastPollDurationMs = durationMs;
  monitor.polling.lastPollOkAt = at;
  monitor.polling.consecutiveFailures = 0;
  monitor.polling.totalPolls += 1;
}

export function recordPollFailure(error: unknown, durationMs: number, scope: "copy" | "ui"): void {
  const at = nowIso();
  monitor.polling.lastPollAt = at;
  monitor.polling.lastPollScope = scope;
  monitor.polling.lastPollDurationMs = durationMs;
  monitor.polling.lastPollErrorAt = at;
  monitor.polling.consecutiveFailures += 1;
  monitor.polling.totalPolls += 1;
  pushError(`poll:${scope}`, errorMessage(error));
}

export function recordTradeSeen(): void {
  monitor.trading.tradesSeen += 1;
}

export function recordTradeEligible(): void {
  monitor.trading.tradesEligible += 1;
}

export function recordTradeSimulated(): void {
  monitor.trading.simulated += 1;
}

export function recordOrderAttempt(): void {
  monitor.trading.ordersAttempted += 1;
}

export function recordOrderSuccess(): void {
  monitor.trading.ordersOk += 1;
  monitor.trading.lastOrderAt = nowIso();
}

export function recordOrderFailure(error: unknown): void {
  monitor.trading.ordersFailed += 1;
  monitor.trading.lastOrderErrorAt = nowIso();
  pushError("order", errorMessage(error));
}

export function captureError(scope: string, error: unknown): void {
  pushError(scope, errorMessage(error));
}

export function setPositions(user: string, positions: { slug?: string; outcome?: string; size: number; curPrice: number }[]): void {
  const prev = prevSizes[user] ?? {};
  const now = new Date().toISOString();
  positionsByUser[user] = positions.map((p) => {
    const slug = p.slug ?? "?";
    const outcome = p.outcome ?? "?";
    const key = `${slug}|${outcome}`;
    const prevSize = prev[key];
    const delta = prevSize !== undefined ? p.size - prevSize : undefined;
    prev[key] = p.size;
    const hasDelta = delta !== 0 && delta !== undefined;
    return {
      slug,
      outcome,
      size: p.size,
      curPrice: p.curPrice,
      delta: hasDelta ? delta : undefined,
      deltaAt: hasDelta ? now : undefined,
    };
  });
  prevSizes[user] = prev;
  for (const k of Object.keys(prev)) {
    if (!positions.some((p) => `${p.slug ?? "?"}|${p.outcome ?? "?"}` === k)) delete prev[k];
  }
}

function getMonitorState(): MonitorState {
  const mem = process.memoryUsage();
  return {
    process: {
      ...monitor.process,
      uptimeSec: Math.floor(process.uptime()),
      memoryRss: mem.rss,
      memoryHeapUsed: mem.heapUsed,
    },
    stream: { ...monitor.stream },
    polling: { ...monitor.polling },
    trading: { ...monitor.trading },
    errors: [...monitor.errors],
  };
}

export function getState(): {
  logs: TradeLog[];
  status: typeof status;
  positions: typeof positionsByUser;
  ui: typeof uiConfig;
  monitor: MonitorState;
} {
  return { logs: [...logs], status, positions: { ...positionsByUser }, ui: { ...uiConfig }, monitor: getMonitorState() };
}
