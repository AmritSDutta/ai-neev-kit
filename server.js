// Dependency-free static server for the playground. Serves public/ and nothing else.
// Usage: node server.js   (PORT and HOST override the defaults 8000 and 127.0.0.1)

import http from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const PUBLIC_DIR = join(HERE, "public");

export const DEFAULT_PORT = 8000;
export const DEFAULT_HOST = "127.0.0.1";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

/** Reads PORT and HOST. Throws on a port that is not a whole number from 0 to 65535. */
export function resolveConfig(env = process.env) {
  const host = env.HOST && env.HOST.trim() ? env.HOST.trim() : DEFAULT_HOST;
  let port = DEFAULT_PORT;
  if (env.PORT !== undefined && env.PORT !== "") {
    port = Number(env.PORT);
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`Invalid PORT: ${env.PORT}`);
  }
  return { host, port };
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

function send(res, status, body, extra = {}, head = false) {
  const payload = typeof body === "string" ? Buffer.from(body) : body;
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Length": payload.length, ...extra });
  res.end(head ? undefined : payload);
}

/** Maps a request path to a file under `root`, or returns null when it is not allowed. */
export async function resolveFile(urlPath, root = PUBLIC_DIR) {
  let decoded;
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const parts = decoded.split("/").filter((p) => p !== "");
  if (parts.some((p) => p === ".." || p === "." || p.startsWith("."))) return null;

  let target = resolve(root, ...parts);
  const realRoot = await realpath(root);
  try {
    if ((await stat(target)).isDirectory()) target = join(target, "index.html");
    target = await realpath(target);
  } catch {
    return null;
  }
  if (target !== realRoot && !target.startsWith(realRoot + sep)) return null; // symlink or other escape
  try {
    return (await stat(target)).isFile() ? target : null;
  } catch {
    return null;
  }
}

export function createStaticServer({ root = PUBLIC_DIR } = {}) {
  return http.createServer(async (req, res) => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") {
        return send(res, 405, "Method not allowed", { Allow: "GET, HEAD", "Content-Type": "text/plain; charset=utf-8" });
      }
      const pathname = new URL(req.url, "http://localhost").pathname;
      const file = await resolveFile(pathname, root);
      if (!file) return send(res, 404, "Not found", { "Content-Type": "text/plain; charset=utf-8" }, req.method === "HEAD");
      const body = await readFile(file);
      const type = TYPES[extname(file).toLowerCase()] || "application/octet-stream";
      send(res, 200, body, { "Content-Type": type }, req.method === "HEAD");
    } catch {
      send(res, 500, "Server error", { "Content-Type": "text/plain; charset=utf-8" });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let config;
  try {
    config = resolveConfig();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const server = createStaticServer();
  server.on("error", (err) => {
    console.error(`Could not start the server: ${err.message}`);
    process.exit(1);
  });
  server.listen(config.port, config.host, () => {
    const { address, port } = server.address();
    console.log(`Playground running at http://${address}:${port}/`);
  });
}
