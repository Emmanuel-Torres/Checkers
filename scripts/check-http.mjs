import assert from "node:assert/strict";
import { extname } from "node:path";

const base = new URL(process.argv[2]);
async function get(path, status, headers = {}) {
  const url = new URL(path, base);
  assert.equal(url.origin, base.origin, "Expected a same-origin asset");
  const response = await fetch(url, { redirect: "manual", headers, signal: AbortSignal.timeout(5000) });
  assert.equal(response.status, status, `${path} returned ${response.status}, expected ${status}`);
  return response;
}

const media = {
  ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".json": "application/json", ".png": "image/png", ".txt": "text/plain",
};
const contentType = response => response.headers.get("content-type")?.split(";")[0];
for (let i = 0; i < 3; i++) {
  assert.equal(await (await get("/healthz", 200)).text(), "ok");
}

let home;
for (const route of ["/", "/room"]) {
  const response = await get(route, 200);
  assert.equal(contentType(response), "text/html");
  assert.equal(response.headers.get("cache-control"), "no-cache");
  const html = await response.text();
  assert.ok(html.includes("<title>Checkers Online</title>"), "Missing game document");
  home ??= html;
  assert.ok(home === html, "Room and home documents differ");
  const etag = response.headers.get("etag");
  assert.ok(etag, "Missing document ETag");
  await get(route, 304, { "If-None-Match": etag });
}

// Follow Vite's emitted JS, CSS, fonts and images, including nested asset references.
const paths = new Set([...home.matchAll(/(?:href|src)="([^"]+)"/g)].map(match => match[1]));
for (const required of ["/manifest.json", "/favicon.ico", "/favicon.svg"]) assert.ok(paths.has(required), required);
for (const extension of [".js", ".css"]) {
  assert.ok([...paths].some(path => path.endsWith(extension)), `Missing ${extension} entry`);
}
paths.add("/robots.txt");
for (const path of paths) {
  const response = await get(path, 200);
  const extension = extname(path);
  assert.equal(contentType(response), media[extension], `Wrong content type for ${path}`);
  const hashed = /^\/assets\/[^/]+-[\w-]{8}\.\w+$/.test(path);
  assert.equal(response.headers.get("cache-control"),
    hashed ? "public, max-age=31536000, immutable" : "no-cache", path);
  const data = await response.bytes();
  assert.ok(data.length, `Empty asset ${path}`);
  if (extension === ".js" || extension === ".css") {
    for (const [asset] of new TextDecoder().decode(data).matchAll(/\/assets\/[\w.-]+/g)) paths.add(asset);
  }
  if (path === "/manifest.json") {
    const manifest = JSON.parse(new TextDecoder().decode(data));
    assert.equal(manifest.name, "Checkers Online");
    assert.ok(manifest.icons.length);
    for (const icon of manifest.icons) paths.add(icon.src);
  }
}

for (const path of ["/demo", "/room/other", "/missing.js", "/assets/missing.css", "/api/test",
  "/hubs/unknown", "/hubs/checkers/other", "/appsettings.json", "/appsettings.Development.json",
  "/checkers-api.dll", "/checkers-api.runtimeconfig.json", "/.env", "/Program.cs"]) {
  const response = await get(path, 404);
  assert.notEqual(contentType(response), "text/html", path);
}
console.log(`Health, both browser routes, ${paths.size} assets, caching and 404s passed`);
