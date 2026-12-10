#!/usr/bin/env node
// Serve only regular files from a verified release tree on ephemeral loopback
// ports. Separate origins keep a broken absolute path from passing at a subpath.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readdir, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [root] = process.argv.slice(2);
if (!root)
  throw new Error("Usage: serve-static-release-fixture.mjs EXTRACTED_SITE");
const files = new Map();
async function index(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const key = prefix + entry.name;
    if (entry.isDirectory()) await index(path, key + "/");
    else if (entry.isFile()) files.set(key, path);
  }
}
await index(root);
const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
};

const servers = [];
async function serve(prefix) {
  const server = createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(
        new URL(req.url, "http://127.0.0.1").pathname,
      );
      const key = path.startsWith(prefix) ? path.slice(prefix.length) : null;
      const file = key === null ? undefined : files.get(key || "index.html");
      if (!file) {
        res.writeHead(404).end();
        return;
      }
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": mime[extname(file)] ?? "application/octet-stream",
      });
      res.end(body);
    } catch {
      res.writeHead(400).end();
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  servers.push(server);
  return `http://127.0.0.1:${server.address().port}${prefix}`;
}

try {
  const urls = [await serve("/"), await serve("/Keepraw-Fly/")];
  const expected = await readFile(join(root, "release.json"));
  for (const url of urls) {
    const response = await fetch(url + "release.json");
    assert.equal(response.status, 200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
  }
  if (process.argv.includes("--browser")) {
    const script = fileURLToPath(
      new URL("./smoke-release.mjs", import.meta.url),
    );
    const child = spawn(process.execPath, [script, ...urls], {
      stdio: "inherit",
    });
    const [code, signal] = await once(child, "exit");
    assert.equal(code, 0, `browser smoke failed: ${signal ?? code}`);
  }
  console.log("PASS: static release.json served unchanged at root and subpath");
} finally {
  await Promise.all(
    servers.map(
      (server) =>
        new Promise((resolve) => {
          server.close(resolve);
          server.closeAllConnections();
        }),
    ),
  );
}
