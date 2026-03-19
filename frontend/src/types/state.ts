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
  delta?: number;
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

export interface BotState {
  logs: TradeLog[];
  status: {
    mode: string;
    targets: number;
    wallet?: string;
    targetAddresses?: string[];
    port?: number;
    host?: string;
    publicAccess?: boolean;
    authEnabled?: boolean;
  };
  positions: Record<string, PositionSummary[]>;
  ui: { deltaHighlightSec: number; deltaAnimationSec: number };
  monitor: MonitorState;
}
