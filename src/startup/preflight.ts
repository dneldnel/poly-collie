import { ClobClient, type Chain } from "@polymarket/clob-client";
import type { ClobClient as AuthenticatedClobClient } from "@polymarket/clob-client";
import { Wallet } from "ethers";
import { createClient } from "../config";
import type { AppConfig } from "../types";

type CheckStatus = "ok" | "warn" | "error";

interface StartupCheck {
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface StartupPreflightResult {
  client: AuthenticatedClobClient | null;
}

function compactAddress(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 14) return trimmed;
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

function normalizePrivateKey(value: string): string {
  return value.startsWith("0x") ? value : `0x${value}`;
}

function isHexAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value.trim());
}

function printChecks(checks: StartupCheck[]): void {
  console.log("[startup preflight]");
  for (const check of checks) {
    console.log(`[${check.status.toUpperCase()}] ${check.label}: ${check.detail}`);
  }
}

export async function runStartupPreflight(config: AppConfig): Promise<StartupPreflightResult> {
  const checks: StartupCheck[] = [
    {
      label: "runtime",
      status: "ok",
      detail: `${config.simulationMode ? "simulation" : "live"} | targets=${config.copy.targetAddresses.length}`,
    },
    {
      label: "targets",
      status:
        config.copy.targetAddresses.length > 0 && config.copy.targetAddresses.every((address) => isHexAddress(address))
          ? "ok"
          : "error",
      detail:
        config.copy.targetAddresses.length > 0
          ? config.copy.targetAddresses.map((address) => compactAddress(address)).join(", ")
          : "missing copy.target_address",
    },
    {
      label: "wallet key",
      status: config.walletPrivateKey ? "ok" : "error",
      detail: config.walletPrivateKey ? "present" : "missing WALLET_PRIVATE_KEY",
    },
    {
      label: "follower wallet",
      status: isHexAddress(config.walletAddress) ? "ok" : "error",
      detail: isHexAddress(config.walletAddress)
        ? compactAddress(config.walletAddress)
        : "missing resolved follower wallet address",
    },
    {
      label: "proxy wallet",
      status:
        config.signatureType === 0
          ? "warn"
          : isHexAddress(config.proxyWalletAddress)
            ? "ok"
            : "error",
      detail:
        config.signatureType === 0
          ? "not required in EOA mode"
          : isHexAddress(config.proxyWalletAddress)
            ? compactAddress(config.proxyWalletAddress)
            : `missing PROXY_WALLET_ADDRESS for signature type ${config.signatureType}`,
    },
    {
      label: "clob",
      status: "ok",
      detail: `${config.clobHost} chain=${config.chainId}`,
    },
  ];

  if (config.walletPrivateKey) {
    try {
      const wallet = new Wallet(normalizePrivateKey(config.walletPrivateKey));
      checks.push({
        label: "signer validation",
        status: "ok",
        detail: compactAddress(wallet.address),
      });
    } catch (error) {
      checks.push({
        label: "signer validation",
        status: "error",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }

  try {
    const client = new ClobClient(config.clobHost, config.chainId as Chain);
    await client.getOk();
    checks.push({
      label: "clob connectivity",
      status: "ok",
      detail: "reachable",
    });
  } catch (error) {
    checks.push({
      label: "clob connectivity",
      status: "error",
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  let authenticatedClient: AuthenticatedClobClient | null = null;
  if (config.simulationMode) {
    checks.push({
      label: "api auth validation",
      status: "ok",
      detail: "skipped in simulation",
    });
  } else {
    try {
      authenticatedClient = await createClient(config);
      const apiKeys = await authenticatedClient.getApiKeys();
      checks.push({
        label: "api auth validation",
        status: "ok",
        detail: `verified | apiKeys=${apiKeys.apiKeys?.length ?? 0}`,
      });
    } catch (error) {
      checks.push({
        label: "api auth validation",
        status: "error",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }

  printChecks(checks);

  if (checks.some((check) => check.status === "error")) {
    throw new Error("startup preflight failed");
  }

  return { client: authenticatedClient };
}
