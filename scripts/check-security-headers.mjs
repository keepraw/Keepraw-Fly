#!/usr/bin/env node
// Validate the CSP in the static build; HTTP response headers are host-controlled.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  documentDirectives,
  documentPolicy,
} from "../apps/web/security-policy.mjs";

const dist = fileURLToPath(new URL("../apps/web/dist/", import.meta.url));
const html = readFileSync(join(dist, "index.html"), "utf8");
const metas = [
  ...html.matchAll(
    /<meta http-equiv="Content-Security-Policy" content="([^"]+)"\s*\/?>/g,
  ),
];
assert.equal(
  metas.length,
  1,
  "dist/index.html must carry exactly one CSP <meta>",
);
const metaPolicy = metas[0][1].replaceAll("&#39;", "'");
assert.equal(
  metaPolicy,
  documentPolicy,
  "meta CSP differs from security-policy.mjs",
);
assert.ok(
  html.indexOf("Content-Security-Policy") < html.indexOf("<script"),
  "CSP <meta> must precede every script",
);
assert.doesNotMatch(metaPolicy, /unsafe-(inline|eval|hashes)|\*|http:/);
// Blob-backed Flight Passport previews need img-src permission only.
// Pin the sensitive boundaries so fixing an image cannot enable Blob fetches,
// scripts or workers, or broaden the default policy.
const directives = new Map(documentDirectives);
for (const [name, sources] of [
  ["img-src", ["'self'", "data:", "blob:"]],
  ["default-src", ["'none'"]],
  ["script-src", ["'self'"]],
  ["connect-src", ["'self'"]],
  ["worker-src", ["'none'"]],
]) {
  assert.deepEqual(directives.get(name), sources, `${name}: allowed sources`);
}
for (const [name, sources] of documentDirectives) {
  if (name !== "img-src")
    assert.ok(!sources.includes("blob:"), `${name} must not allow blob:`);
}
assert.doesNotMatch(
  metaPolicy,
  /frame-ancestors|report-uri|sandbox/,
  "meta-ignored directive",
);
assert.doesNotMatch(
  html,
  /<script>(?!<\/script>)|<script(?![^>]*\bsrc=)[^>]*>\s*\S/,
  "inline script in index.html",
);
assert.match(html, /<script src="\.\/theme-init\.js"><\/script>/);
for (const file of readdirSync(join(dist, "assets")).filter((f) =>
  f.endsWith(".js"),
)) {
  const code = readFileSync(join(dist, "assets", file), "utf8");
  assert.doesNotMatch(
    code,
    /[^\w$.]Function\(|[^\w$.]eval\(/,
    `${file} evaluates code at runtime (needs unsafe-eval)`,
  );
}
console.log("PASS static: meta CSP, no inline/eval");
