import type { BotState } from "../types/state";

const API = "/api/state";
const ACCESS_TOKEN_STORAGE = "copybot-access-token";

function getAccessToken(): string {
  try {
    const url = new URL(window.location.href);
    const tokenFromQuery = url.searchParams.get("token")?.trim();
    if (tokenFromQuery) {
      localStorage.setItem(ACCESS_TOKEN_STORAGE, tokenFromQuery);
      return tokenFromQuery;
    }
    return localStorage.getItem(ACCESS_TOKEN_STORAGE)?.trim() ?? "";
  } catch (_) {
    return "";
  }
}

export async function fetchState(): Promise<BotState> {
  const token = getAccessToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(API, { headers });
  if (res.status === 401) {
    throw new Error("Unauthorized. Add ?token=YOUR_TOKEN to the URL.");
  }
  if (!res.ok) throw new Error(`Failed to fetch state (${res.status})`);
  return res.json();
}
