import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8080);

const STATIC_FILES = new Map([
  ["/", { file: "index.html", type: "text/html; charset=utf-8", cache: "no-cache" }],
  ["/index.html", { file: "index.html", type: "text/html; charset=utf-8", cache: "no-cache" }],
  ["/manifest.json", { file: "manifest.json", type: "application/manifest+json; charset=utf-8", cache: "no-cache" }],
  ["/service-worker.js", { file: "service-worker.js", type: "application/javascript; charset=utf-8", cache: "no-cache" }],
  ["/.well-known/assetlinks.json", { file: ".well-known/assetlinks.json", type: "application/json; charset=utf-8", cache: "public, max-age=300" }],
  ["/icons/icon-192.png", { file: "icons/icon-192.png", type: "image/png", cache: "public, max-age=86400" }],
  ["/icons/icon-512.png", { file: "icons/icon-512.png", type: "image/png", cache: "public, max-age=86400" }],
  ["/icons/icon-maskable-512.png", { file: "icons/icon-maskable-512.png", type: "image/png", cache: "public, max-age=86400" }]
]);

const loaded = new Map();
for (const [route, meta] of STATIC_FILES.entries()) {
  const fullPath = path.join(__dirname, meta.file);
  if (fs.existsSync(fullPath)) {
    loaded.set(route, { buf: fs.readFileSync(fullPath), type: meta.type, cache: meta.cache });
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
    res.writeHead(200, {
      "Content-Type": hit.type,
      "Cache-Control": hit.cache,
      "X-Content-Type-Options": "nosniff"
    });
    res.end(hit.buf);
    return;
  }
  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(port, "0.0.0.0", () => {
  console.log(`R.C. Plywood listening on :${port}`);
});
