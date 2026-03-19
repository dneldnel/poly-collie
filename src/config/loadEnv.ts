import "dotenv/config";
import * as toml from "@iarna/toml";
import * as fs from "fs";
import * as path from "path";
import { Wallet } from "ethers";
import type { AppConfig } from "../types";
import {
  DEFAULT_CHAIN_ID,
  DEFAULT_HOST,
  DEFAULT_LOCAL_WEB_HOST,
  DEFAULT_MULTIPLIER,
  DEFAULT_PORT,
  DEFAULT_PUBLIC_WEB_HOST,
} from "../constant";

function parseBooleanEnv(value: string | undefined): boolean | undefined {
  if (value == null) return undefined;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  return undefined;
}

function loadToml(): Partial<AppConfig> {
  const p = path.join(process.cwd(), "trade.toml");
  if (!fs.existsSync(p)) return {};
  const raw = fs.readFileSync(p, "utf-8");
  const data = toml.parse(raw) as Record<string, unknown>;
  const copy = data.copy as Record<string, unknown> | undefined;
  const filter = data.filter as Record<string, unknown> | undefined;
  const exit = data.exit as Record<string, unknown> | undefined;
  const ui = data.ui as Record<string, unknown> | undefined;
  const web = data.web as Record<string, unknown> | undefined;
  const rawTargets = copy?.target_address ?? copy?.target_addresses;
  const targets = Array.isArray(rawTargets)
    ? (rawTargets as string[]).filter((s): s is string => typeof s === "string")
    : typeof rawTargets === "string"
      ? [rawTargets]
      : [];
  const one = targets[0] ?? "";
  const publicAccess = (web?.public_access as boolean) ?? false;
  const host =
    typeof web?.host === "string" && web.host.trim()
      ? web.host.trim()
      : publicAccess
        ? DEFAULT_PUBLIC_WEB_HOST
        : DEFAULT_LOCAL_WEB_HOST;
  return {
    clobHost: (data.clob_host as string) ?? DEFAULT_HOST,
    chainId: (data.chain_id as number) ?? DEFAULT_CHAIN_ID,
    port: (data.port as number) ?? DEFAULT_PORT,
    simulationMode: (data.simulation as boolean) ?? false,
    copy: {
      targetAddress: one,
      targetAddresses: targets,
      sizeMultiplier: (copy?.size_multiplier as number) ?? DEFAULT_MULTIPLIER,
      pollIntervalSec: (copy?.poll_interval_sec as number) ?? 30,
      revertTrade: (copy?.revert_trade as boolean) ?? true,
    },
    filter: {
      buyAmountLimitInUsd: (filter?.buy_amount_limit_in_usd as number) ?? 0,
      entryTradeSec: (filter?.entry_trade_sec as number) ?? 0,
      tradeSecFromResolve: (filter?.trade_sec_from_resolve as number) ?? 0,
    },
    exit: {
      takeProfit: (exit?.take_profit as number) ?? 0,
      stopLoss: (exit?.stop_loss as number) ?? 0,
      trailingStop: (exit?.trailing_stop as number) ?? 0,
    },
    ui: {
      deltaHighlightSec: (ui?.delta_highlight_sec as number) ?? 10,
      deltaAnimationSec: (ui?.delta_animation_sec as number) ?? 2,
    },
    web: {
      host,
      publicAccess,
      accessToken: typeof web?.access_token === "string" ? web.access_token.trim() : "",
      corsOrigin: typeof web?.cors_origin === "string" ? web.cors_origin.trim() : "",
    },
  };
}

export function loadConfig(): AppConfig {
  const fromToml = loadToml();
  const walletPrivateKey = (process.env.WALLET_PRIVATE_KEY ?? process.env.PRIVATE_KEY ?? "").trim();
  const proxyWalletAddress = (process.env.PROXY_WALLET_ADDRESS ?? process.env.FUNDER_ADDRESS ?? "").trim();
  const signatureType = parseInt(process.env.SIGNATURE_TYPE ?? "1", 10);
  const simulationMode = parseBooleanEnv(process.env.SIMULATION_MODE) ?? (fromToml.simulationMode ?? false);
  const targets = fromToml.copy?.targetAddresses ?? [];
  const targetAddress = targets[0] ?? "";
  let walletAddress = "";
  if (walletPrivateKey) {
    const pk = walletPrivateKey.startsWith("0x") ? walletPrivateKey : "0x" + walletPrivateKey;
    try {
      walletAddress = new Wallet(pk).address;
    } catch {
      /* ignore */
    }
  }
  const webPublicAccess =
    process.env.WEB_PUBLIC_ACCESS != null
      ? process.env.WEB_PUBLIC_ACCESS === "1" || process.env.WEB_PUBLIC_ACCESS.toLowerCase() === "true"
      : (fromToml.web?.publicAccess ?? false);
  const webHost =
    (process.env.WEB_HOST ?? "").trim() ||
    (fromToml.web?.host ?? "").trim() ||
    (webPublicAccess ? DEFAULT_PUBLIC_WEB_HOST : DEFAULT_LOCAL_WEB_HOST);

  return {
    clobHost: fromToml.clobHost ?? DEFAULT_HOST,
    chainId: fromToml.chainId ?? DEFAULT_CHAIN_ID,
    port: parseInt(process.env.PORT ?? String(fromToml.port ?? DEFAULT_PORT), 10),
    simulationMode,
    walletPrivateKey,
    proxyWalletAddress,
    walletAddress: proxyWalletAddress || walletAddress,
    signatureType,
    copy: {
      targetAddress,
      targetAddresses: targets,
      sizeMultiplier: fromToml.copy?.sizeMultiplier ?? DEFAULT_MULTIPLIER,
      pollIntervalSec: fromToml.copy?.pollIntervalSec ?? 30,
      revertTrade: fromToml.copy?.revertTrade ?? true,
    },
    filter: fromToml.filter ?? {
      buyAmountLimitInUsd: 0,
      entryTradeSec: 0,
      tradeSecFromResolve: 0,
    },
    exit: fromToml.exit ?? {
      takeProfit: 0,
      stopLoss: 0,
      trailingStop: 0,
    },
    ui: fromToml.ui ?? {
      deltaHighlightSec: 10,
      deltaAnimationSec: 2,
    },
    web: {
      host: webHost,
      publicAccess: webPublicAccess,
      accessToken: (process.env.WEB_ACCESS_TOKEN ?? fromToml.web?.accessToken ?? "").trim(),
      corsOrigin: (process.env.WEB_CORS_ORIGIN ?? fromToml.web?.corsOrigin ?? "").trim(),
    },
  };
}
