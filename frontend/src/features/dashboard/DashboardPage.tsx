import type { BotState } from "../../types/state";

interface DashboardPageProps {
  state: BotState | null;
}

function fmtSince(iso?: string): string {
  if (!iso) return "—";
  const deltaSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (deltaSec < 60) return `${deltaSec}s ago`;
  if (deltaSec < 3600) return `${Math.floor(deltaSec / 60)}m ago`;
  if (deltaSec < 86400) return `${Math.floor(deltaSec / 3600)}h ago`;
  return `${Math.floor(deltaSec / 86400)}d ago`;
}

function fmtClock(iso?: string): string {
  if (!iso) return "—";
  return new Date(iso).toISOString().slice(11, 19);
}

function fmtUptime(totalSec: number): string {
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function healthSummary(state: BotState | null): {
  label: string;
  className: string;
  detail: string;
} {
  if (!state) {
    return { label: "Loading", className: "text-[#ccc]", detail: "Waiting for bot state" };
  }

  const { monitor } = state;
  const lastError = monitor.errors.length ? monitor.errors[monitor.errors.length - 1] : undefined;
  const lastErrorRecent =
    lastError != null && Date.now() - new Date(lastError.time).getTime() < 5 * 60 * 1000;

  if (monitor.stream.mode === "websocket" && !monitor.stream.connected) {
    return { label: "Degraded", className: "text-[#f66]", detail: "WebSocket not connected" };
  }
  if (monitor.polling.consecutiveFailures > 0) {
    return {
      label: "Degraded",
      className: "text-[#f66]",
      detail: `${monitor.polling.consecutiveFailures} consecutive poll failure(s)`,
    };
  }
  if (lastErrorRecent) {
    return { label: "Warning", className: "text-[#f6c45b]", detail: "Recent runtime errors detected" };
  }
  return { label: "Healthy", className: "text-[#6f6]", detail: "No recent transport or order failures" };
}

function StatCard({
  label,
  value,
  detail,
  valueClassName = "text-[#e6e6e6]",
}: {
  label: string;
  value: string;
  detail: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-lg border border-[#333] bg-[#1a1a1a] p-3">
      <span className="text-xs text-[#666]">{label}</span>
      <p className={`mt-1 text-lg font-medium ${valueClassName}`}>{value}</p>
      <p className="mt-1 text-xs text-[#777]">{detail}</p>
    </div>
  );
}

function KeyValueRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#2a2a2a] py-2 last:border-0">
      <span className="text-xs text-[#666]">{label}</span>
      <span className="text-right text-sm text-[#cfcfcf]">{value}</span>
    </div>
  );
}

export function DashboardPage({ state }: DashboardPageProps) {
  const summary = healthSummary(state);
  const mode = state?.status?.mode ?? "—";
  const targets = state?.status?.targets ?? 0;
  const addresses = state?.status?.targetAddresses ?? [];
  const positionsByUser = state?.positions ?? {};
  const logs = state?.logs ?? [];
  const totalPositions = Object.values(positionsByUser).reduce((sum, items) => sum + items.length, 0);
  const monitor = state?.monitor;
  const recentActivity = [...logs].reverse().slice(0, 5);
  const recentErrors = monitor ? [...monitor.errors].reverse().slice(0, 5) : [];

  return (
    <div className="flex-1 overflow-auto text-[#888] p-4">
      <h1 className="text-lg font-medium text-[#ccc] mb-2">Monitor</h1>
      <p className="text-sm mb-4">Runtime health, transport status, and execution signals.</p>

      {!state || !monitor ? (
        <div className="rounded-lg border border-[#333] bg-[#1a1a1a] p-4 text-sm text-[#777]">
          Waiting for runtime state…
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Health" value={summary.label} detail={summary.detail} valueClassName={summary.className} />
            <StatCard
              label="Transport"
              value={monitor.stream.mode}
              detail={
                monitor.stream.mode === "websocket"
                  ? `${monitor.stream.connected ? "connected" : "disconnected"} • last msg ${fmtSince(monitor.stream.lastMessageAt)}`
                  : `last poll ${fmtSince(monitor.polling.lastPollOkAt)}`
              }
            />
            <StatCard
              label="Process"
              value={fmtUptime(monitor.process.uptimeSec)}
              detail={`PID ${monitor.process.pid} • RSS ${fmtBytes(monitor.process.memoryRss)}`}
            />
            <StatCard
              label="Orders"
              value={`${monitor.trading.ordersOk}/${monitor.trading.ordersAttempted}`}
              detail={`${monitor.trading.ordersFailed} failed • ${monitor.trading.simulated} simulated`}
            />
          </div>

          <div className="grid gap-3 mt-3 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="rounded-lg border border-[#333] bg-[#1a1a1a] p-3">
              <h2 className="text-sm font-medium text-[#ccc] mb-2">Runtime Details</h2>
              <KeyValueRow label="Mode" value={mode} />
              <KeyValueRow label="Targets" value={`${targets}`} />
              <KeyValueRow label="Open positions" value={`${totalPositions}`} />
              <KeyValueRow
                label="Trades"
                value={`${monitor.trading.tradesEligible}/${monitor.trading.tradesSeen} eligible`}
              />
              <KeyValueRow label="Last websocket connect" value={`${fmtClock(monitor.stream.lastConnectAt)} • ${fmtSince(monitor.stream.lastConnectAt)}`} />
              <KeyValueRow label="Reconnect count" value={`${monitor.stream.reconnectCount}`} />
              <KeyValueRow
                label="Last poll"
                value={`${fmtClock(monitor.polling.lastPollAt)} • ${fmtSince(monitor.polling.lastPollAt)}`}
              />
              <KeyValueRow
                label="Poll duration"
                value={
                  monitor.polling.lastPollDurationMs != null
                    ? `${monitor.polling.lastPollDurationMs} ms (${monitor.polling.lastPollScope ?? "—"})`
                    : "—"
                }
              />
              <KeyValueRow label="Heap used" value={fmtBytes(monitor.process.memoryHeapUsed)} />
              <KeyValueRow label="Started at" value={monitor.process.startedAt.slice(0, 19).replace("T", " ")} />
            </div>

            <div className="rounded-lg border border-[#333] bg-[#1a1a1a] p-3">
              <h2 className="text-sm font-medium text-[#ccc] mb-2">Recent Errors</h2>
              {recentErrors.length === 0 ? (
                <p className="text-sm text-[#666]">No runtime errors captured.</p>
              ) : (
                <div className="space-y-2">
                  {recentErrors.map((error, index) => (
                    <div key={`${error.time}-${index}`} className="rounded border border-[#2a2a2a] bg-[#161616] p-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] uppercase tracking-wide text-[#f6c45b]">{error.scope}</span>
                        <span className="text-[11px] text-[#666]">{fmtClock(error.time)}</span>
                      </div>
                      <p className="mt-1 text-sm text-[#d5d5d5] break-words">{error.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-3 mt-3 xl:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
            <div className="rounded-lg border border-[#333] bg-[#1a1a1a] p-3">
              <h2 className="text-sm font-medium text-[#ccc] mb-2">Targets</h2>
              {addresses.length === 0 ? (
                <p className="text-sm text-[#666]">No targets configured.</p>
              ) : (
                <div className="space-y-2">
                  {addresses.map((addr) => (
                    <div key={addr} className="rounded border border-[#2a2a2a] bg-[#161616] px-2 py-1.5 font-mono text-xs text-[#8af] break-all">
                      {addr}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#333] bg-[#1a1a1a] p-3">
              <h2 className="text-sm font-medium text-[#ccc] mb-2">Recent Activity</h2>
              {recentActivity.length === 0 ? (
                <p className="text-sm text-[#666]">No activity yet.</p>
              ) : (
                <div className="space-y-2">
                  {recentActivity.map((item, index) => (
                    <div key={`${item.time}-${index}`} className="rounded border border-[#2a2a2a] bg-[#161616] p-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#666]">
                        <span>{fmtClock(item.time)}</span>
                        <span>{item.copyStatus ?? item.tag}</span>
                      </div>
                      <p className="mt-1 text-sm text-[#d5d5d5]">
                        <span className={item.side === "BUY" ? "text-[#6f6]" : "text-[#f66]"}>
                          {item.side}
                        </span>{" "}
                        {item.outcome} @ {item.price}
                      </p>
                      <p className="mt-1 text-xs text-[#888] break-words">{item.slug}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
