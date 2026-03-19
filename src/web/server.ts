import * as http from "http";
import * as fs from "fs";
import * as path from "path";
import { getState } from "./state";

const FALLBACK_PUBLIC = path.join(__dirname, "public");
const UI_DIST = path.join(process.cwd(), "frontend", "dist");

export interface WebServerOptions {
  port: number;
  host: string;
  accessToken?: string;
  corsOrigin?: string;
}

function getPublicDir(): string {
  const indexPath = path.join(UI_DIST, "index.html");
  if (fs.existsSync(indexPath)) return UI_DIST;
  return FALLBACK_PUBLIC;
}

const MIMES: Record<string, string> = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "application/javascript",
  ".json": "application/json",
  ".ico": "image/x-icon",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

function setSecurityHeaders(res: http.ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
}

function getBearerToken(req: http.IncomingMessage): string {
  const auth = req.headers.authorization ?? "";
  if (!auth.startsWith("Bearer ")) return "";
  return auth.slice("Bearer ".length).trim();
}

function getRequestToken(req: http.IncomingMessage): string {
  const headerToken = req.headers["x-access-token"];
  if (typeof headerToken === "string" && headerToken.trim()) return headerToken.trim();
  const bearerToken = getBearerToken(req);
  if (bearerToken) return bearerToken;
  const url = new URL(req.url ?? "/", "http://localhost");
  return url.searchParams.get("token")?.trim() ?? "";
}

function isAuthorized(req: http.IncomingMessage, accessToken?: string): boolean {
  if (!accessToken) return true;
  return getRequestToken(req) === accessToken;
}

function maybeSetCors(req: http.IncomingMessage, res: http.ServerResponse, corsOrigin?: string): void {
  if (!corsOrigin) return;
  const requestOrigin = req.headers.origin;
  if (corsOrigin === "*" || requestOrigin === corsOrigin) {
    res.setHeader("Access-Control-Allow-Origin", corsOrigin === "*" ? "*" : requestOrigin ?? corsOrigin);
    res.setHeader("Vary", "Origin");
  }
}

export function startWebServer(options: WebServerOptions): void {
  const { port, host, accessToken, corsOrigin } = options;
  const server = http.createServer((req, res) => {
    setSecurityHeaders(res);

    if (req.method === "OPTIONS") {
      maybeSetCors(req, res, corsOrigin);
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Access-Token");
      res.statusCode = 204;
      res.end();
      return;
    }

    if (req.url === "/api/state" || req.url?.startsWith("/api/state?")) {
      maybeSetCors(req, res, corsOrigin);
      if (!isAuthorized(req, accessToken)) {
        res.statusCode = 401;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify(getState()));
      return;
    }

    const publicDir = getPublicDir();
    const file = req.url === "/" ? "index.html" : (req.url ?? "/").replace(/^\//, "").split("?")[0];
    const filePath = path.join(publicDir, file);
    const normalized = path.normalize(filePath);
    if (!normalized.startsWith(path.normalize(publicDir))) {
      res.statusCode = 403;
      res.end();
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        if (publicDir === UI_DIST && !file.includes(".")) {
          fs.readFile(path.join(publicDir, "index.html"), (e2, html) => {
            if (e2) {
              res.statusCode = 404;
              res.end();
              return;
            }
            res.setHeader("Content-Type", "text/html");
            res.end(html);
          });
          return;
        }
        res.statusCode = 404;
        res.end();
        return;
      }
      const ext = path.extname(file);
      res.setHeader("Content-Type", MIMES[ext] ?? "application/octet-stream");
      res.end(data);
    });
  });
  server.listen(port, host, () => console.log(`UI http://${host}:${port}`));
}
