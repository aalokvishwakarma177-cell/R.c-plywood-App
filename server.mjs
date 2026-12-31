import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

import crypto from "node:crypto";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8080);

const BASE_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
  "Content-Security-Policy": "base-uri 'self'; object-src 'none'; frame-ancestors 'none';"
};

const STATIC_FILES = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8", cache: "no-cache", compress: true }],
  ["/index.html", { file: "index.html", type: "text/html; charset=utf-8", cache: "no-cache", compress: true }],
  ["/manifest.json", { file: "manifest.json", type: "application/manifest+json; charset=utf-8", cache: "no-cache", compress: true }],
  ["/service-worker.js", { file: "service-worker.js", type: "application/javascript; charset=utf-8", cache: "no-cache", compress: true }],
  ["/.well-known/assetlinks.json", { file: ".well-known/assetlinks.json", type: "application/json; charset=utf-8", cache: "public, max-age=300", compress: true }],
  ["/icons/icon-192.png", { file: "icons/icon-192.png", type: "image/png", cache: "public, max-age=604800", compress: false }],
  ["/icons/icon-512.png", { file: "icons/icon-512.png", type: "image/png", cache: "public, max-age=604800", compress: false }],
  ["/icons/icon-maskable-512.png", { file: "icons/icon-maskable-512.png", type: "image/png", cache: "public, max-age=604800", compress: false }],
  ["/vendor/react.production.min.js", { file: "vendor/react.production.min.js", type: "application/javascript; charset=utf-8", cache: "public, max-age=31536000, immutable", compress: true }],
  ["/vendor/react-dom.production.min.js", { file: "vendor/react-dom.production.min.js", type: "application/javascript; charset=utf-8", cache: "public, max-age=31536000, immutable", compress: true }]
]);

const loaded = new Map();
for (const [route, meta] of STATIC_FILES.entries()) {
  const fullPath = path.join(__dirname, meta.file);
  if (fs.existsSync(fullPath)) {
    const raw = fs.readFileSync(fullPath);
    const gz = meta.compress ? zlib.gzipSync(raw, { level: 9 }) : null;
    const br = meta.compress ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 6 } }) : null;
    const etag = `"${crypto.createHash("sha256").update(raw).digest("hex").slice(0, 16)}"`;
    loaded.set(route, { raw, gz, br, etag, type: meta.type, cache: meta.cache, compress: meta.compress });
  }
}

const server = http.createServer((req, res) => {
  const method = String(req.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    res.writeHead(405, { ...BASE_SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Allow": "GET, HEAD" });
    res.end("Method Not Allowed");
    return;
  }
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/healthz") {
    res.writeHead(200, { ...BASE_SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    res.end(method === "HEAD" ? undefined : "ok");
    return;
  }
  const hit = loaded.get(urlPath);
  if (hit) {
    const headers = {
      ...BASE_SECURITY_HEADERS,
      "Content-Type": hit.type,
      "Cache-Control": hit.cache,
      "ETag": hit.etag
    };
    if (hit.compress) headers["Vary"] = "Accept-Encoding";
    if (String(req.headers["if-none-match"] || "") === hit.etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    const acceptsBr = /\bbr\b(?!\s*;\s*q\s*=\s*0(\.0+)?(\s*,|$))/i.test(acceptEnc);
    const acceptsGzip = /\bgzip\b(?!\s*;\s*q\s*=\s*0(\.0+)?(\s*,|$))/i.test(acceptEnc);
    if (hit.br && acceptsBr) {
      headers["Content-Encoding"] = "br";
      headers["Content-Length"] = String(hit.br.length);
      res.writeHead(200, headers);
      res.end(method === "HEAD" ? undefined : hit.br);
    } else if (hit.gz && acceptsGzip) {
      headers["Content-Encoding"] = "gzip";
      headers["Content-Length"] = String(hit.gz.length);
      res.writeHead(200, headers);
      res.end(method === "HEAD" ? undefined : hit.gz);
    } else {
      headers["Content-Length"] = String(hit.raw.length);
      res.writeHead(200, headers);
      res.end(method === "HEAD" ? undefined : hit.raw);
    }
    return;
  }
  res.writeHead(404, { ...BASE_SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
  res.end(method === "HEAD" ? undefined : "Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`R.C. Plywood listening on :${port}`);
});
