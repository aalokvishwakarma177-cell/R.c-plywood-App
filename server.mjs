import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8080);

const STATIC_FILES = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8", cache: "no-cache", compress: true }],
  ["/index.html", { file: "index.html", type: "text/html; charset=utf-8", cache: "no-cache", compress: true }],
  ["/manifest.json", { file: "manifest.json", type: "application/manifest+json; charset=utf-8", cache: "no-cache", compress: true }],
  ["/service-worker.js", { file: "service-worker.js", type: "application/javascript; charset=utf-8", cache: "no-cache", compress: true }],
  ["/.well-known/assetlinks.json", { file: ".well-known/assetlinks.json", type: "application/json; charset=utf-8", cache: "public, max-age=300", compress: true }],
  ["/icons/icon-192.png", { file: "icons/icon-192.png", type: "image/png", cache: "public, max-age=604800", compress: false }],
  ["/icons/icon-512.png", { file: "icons/icon-512.png", type: "image/png", cache: "public, max-age=604800", compress: false }],
  ["/icons/icon-maskable-512.png", { file: "icons/icon-maskable-512.png", type: "image/png", cache: "public, max-age=604800", compress: false }]
]);

const loaded = new Map();
for (const [route, meta] of STATIC_FILES.entries()) {
  const fullPath = path.join(__dirname, meta.file);
  if (fs.existsSync(fullPath)) {
    const raw = fs.readFileSync(fullPath);
    const gz = meta.compress ? zlib.gzipSync(raw, { level: 9 }) : null;
    loaded.set(route, { raw, gz, type: meta.type, cache: meta.cache });
  }
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("ok");
    return;
  }
  const hit = loaded.get(urlPath);
  if (hit) {
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    const headers = {
      "Content-Type": hit.type,
      "Cache-Control": hit.cache,
      "X-Content-Type-Options": "nosniff"
    };
    if (hit.gz && acceptEnc.includes("gzip")) {
      headers["Content-Encoding"] = "gzip";
      headers["Vary"] = "Accept-Encoding";
      headers["Content-Length"] = String(hit.gz.length);
      res.writeHead(200, headers);
      res.end(hit.gz);
    } else {
      headers["Content-Length"] = String(hit.raw.length);
      res.writeHead(200, headers);
      res.end(hit.raw);
    }
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`R.C. Plywood listening on :${port}`);
});
