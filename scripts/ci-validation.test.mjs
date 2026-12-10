import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import {
  existsSync,
  readdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

function runReport(report, env = {}) {
  const directory = mkdtempSync(join(tmpdir(), "keepraw-ci-report-"));
  try {
    const path = join(directory, "results.json");
    writeFileSync(path, JSON.stringify(report));
    return spawnSync(
      process.execPath,
      ["scripts/report-playwright.mjs", path],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          GITHUB_ACTIONS: "",
          GITHUB_STEP_SUMMARY: "",
          ...env,
        },
      },
    );
  } finally {
    rmSync(directory, { recursive: true });
  }
}

test("browser jobs pin the official runtime matching the installed Playwright version", () => {
  const version = createRequire(import.meta.url)(
    "@playwright/test/package.json",
  ).version;
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
  const images = [...workflow.matchAll(/image: (\S+)/g)].map(
    (match) => match[1],
  );
  assert.equal(images.length, 2);
  assert.equal(new Set(images).size, 1);
  assert.ok(
    images[0].startsWith(
      `mcr.microsoft.com/playwright:v${version}-noble@sha256:`,
    ),
  );
  assert.match(images[0], /@sha256:[a-f0-9]{64}$/);
  assert.doesNotMatch(
    workflow,
    /playwright install-deps|--with-deps|prepare-playwright-apt/,
  );
  assert.equal((workflow.match(/options: --user 1001/g) ?? []).length, 2);
  const chromium = workflow
    .split("  chromium:\n")[1]
    .split("  cross-browser:\n")[0];
  assert.match(chromium, /runs-on: ubuntu-24\.04/);
  assert.doesNotMatch(chromium, /container:/);
  assert.match(chromium, /playwright install chromium/);
});

function fixture(status = "expected") {
  return {
    stats: { expected: 1, unexpected: 0, flaky: 0, skipped: 0, duration: 30 },
    suites: [
      {
        suites: [
          {
            specs: [
              {
                file: "example.pw.ts",
                title: "geometry",
                tests: [
                  {
                    status,
                    projectName: "chromium",
                    results: [{ duration: 10 }, { duration: 20 }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

test("report aggregates nested specs and retry durations without losing counts", () => {
  const result = runReport(fixture());
  assert.equal(result.status, 0, result.stderr);
  const summary = JSON.parse(result.stdout);
  assert.equal(summary.expected, 1);
  assert.deepEqual(summary.filesMs, { "example.pw.ts": 30 });
  assert.deepEqual(summary.failures, []);
  assert.equal(summary.tests, 1);
  assert.equal(summary.attempts, 2);
  assert.equal(summary.retries, 1);
  assert.equal(summary.retryMs, 20);
  assert.equal(summary.executionMs, 30);
  assert.deepEqual(summary.filesTests, { "example.pw.ts": 1 });
});

test("report fails skipped, unexpected, empty and globally errored suites", () => {
  for (const [key, value] of [
    ["skipped", 1],
    ["unexpected", 1],
  ]) {
    const report = fixture();
    report.stats[key] = value;
    assert.equal(runReport(report).status, 1, key);
  }
  assert.equal(runReport({ ...fixture(), suites: [] }).status, 1);
  assert.equal(
    runReport({ ...fixture(), errors: [{ message: "setup failed" }] }).status,
    1,
  );
});

test("flaky retries fail the summary, retain diagnostics and escape annotation text", () => {
  const report = fixture("flaky");
  report.stats.flaky = 1;
  report.suites[0].suites[0].specs[0].title = "100%\n::error::literal";
  report.suites[0].suites[0].specs[0].tests[0].results[0].errors = [
    { message: "overlap" },
  ];
  const result = runReport(report, { GITHUB_ACTIONS: "true" });
  assert.equal(result.status, 1, result.stderr);
  const [json, annotation] = result.stdout.trim().split("\n");
  assert.deepEqual(JSON.parse(json).failures[0].errors, ["overlap"]);
  assert.match(annotation, /100%25/);
  assert.equal(result.stdout.trim().split("\n").length, 2);
});

test("verify gate rejects failure, cancellation, skipping and missing results for every dependency", () => {
  const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
  const gate = workflow.split("  verify:\n")[1].split("  deploy:\n")[0];
  const script = gate
    .split("        run: |\n")[1]
    .split("\n")
    .map((line) => line.slice(10))
    .join("\n");
  const keys = [
    "CHANGES_RESULT",
    "CHECKS_RESULT",
    "CHROMIUM_RESULT",
    "CROSS_BROWSER_RESULT",
    "CSP_RESULT",
    "AIRPORT_HISTORY_RESULT",
  ];
  const success = {
    ...Object.fromEntries(keys.map((key) => [key, "success"])),
    BROWSER_JOBS: "true",
  };
  const run = (env) =>
    spawnSync("bash", ["-e", "-c", script], { env, encoding: "utf8" });
  assert.equal(run(success).status, 0);
  for (const key of keys)
    for (const result of ["failure", "cancelled", "skipped", ""])
      assert.equal(
        run({ ...success, [key]: result }).status,
        1,
        `${key}: ${result}`,
      );
  // A Markdown-only pull request must skip every browser job, and nothing else.
  const browserKeys = ["CHROMIUM_RESULT", "CROSS_BROWSER_RESULT", "CSP_RESULT"];
  const markdownOnly = {
    ...success,
    BROWSER_JOBS: "false",
    ...Object.fromEntries(browserKeys.map((key) => [key, "skipped"])),
  };
  assert.equal(run(markdownOnly).status, 0);
  for (const key of keys)
    for (const result of browserKeys.includes(key)
      ? ["success", "failure", "cancelled", ""]
      : ["failure", "cancelled", "skipped", ""])
      assert.equal(
        run({ ...markdownOnly, [key]: result }).status,
        1,
        `markdown-only ${key}: ${result}`,
      );
  for (const browserJobs of ["", "skipped"])
    assert.equal(
      run({ ...markdownOnly, BROWSER_JOBS: browserJobs }).status,
      1,
      `BROWSER_JOBS: ${browserJobs}`,
    );
  assert.match(
    gate,
    /needs: \[changes, checks, chromium, cross-browser, csp, airport-history\]/,
  );
  assert.ok(
    gate.includes(
      "if: ${{ always() && github.repository == 'keepraw/Keepraw-Fly' }}",
    ),
  );
  const deploy = workflow.split("  deploy:\n")[1];
  assert.ok(
    deploy.includes(
      "if: ${{ github.repository == 'keepraw/Keepraw-Fly' && github.event_name == 'push' && github.ref == 'refs/heads/main' && needs.verify.result == 'success' && needs.changes.outputs.browser == 'true' }}",
    ),
  );
  assert.match(
    deploy,
    /needs:\s+\[changes, verify, checks, chromium, cross-browser, csp, airport-history\]/,
  );
  assert.match(deploy, /uses: actions\/deploy-pages@[0-9a-f]{40} # v5\./);
  assert.match(
    workflow,
    /uses: actions\/upload-pages-artifact@[0-9a-f]{40} # v\d+(\.\d+){0,2}/,
  );
  assert.ok(workflow.includes("path: apps/web/dist"));
  assert.ok(workflow.includes("  push:\n    branches: [main]"));
  assert.ok(workflow.includes("group: ci-${{ github.ref }}"));
  assert.equal(existsSync(".github/workflows/pages.yml"), false);
  for (const job of ["changes", "checks"]) {
    assert.ok(
      workflow.includes(
        `  ${job}:\n    if: github.repository == 'keepraw/Keepraw-Fly'\n`,
      ),
    );
  }
  for (const job of ["chromium", "cross-browser", "csp"]) {
    assert.ok(
      workflow.includes(
        `  ${job}:\n    needs: changes\n    if: github.repository == 'keepraw/Keepraw-Fly' && needs.changes.outputs.browser == 'true'\n`,
      ),
    );
  }
  const fork = readFileSync(".github/workflows/fork-pages.yml", "utf8");
  assert.equal(
    (
      fork.match(
        /github.event.repository.fork && github.repository != 'keepraw\/Keepraw-Fly'/g,
      ) ?? []
    ).length,
    2,
  );
  assert.doesNotMatch(fork, /pnpm|setup-node|pull_request:|push:/);
});

// Exercise the actual inline workflow without uploading a Pages artifact.
const forkPageWorkflow = readFileSync(
  ".github/workflows/fork-pages.yml",
  "utf8",
);

function forkGate(start, end) {
  const from = forkPageWorkflow.indexOf(start);
  const to = forkPageWorkflow.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `workflow block: ${start} -> ${end}`);
  return forkPageWorkflow.slice(from, to);
}

function runForkGate(script, cwd, env) {
  return spawnSync("bash", ["-euc", `set -o pipefail\n${script}`], {
    cwd,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

test("Fork Pages deploys only the current official stable release on manual dispatch", () => {
  assert.match(
    forkPageWorkflow,
    /gh api repos\/keepraw\/Keepraw-Fly\/releases\/latest > release\.json/,
  );
  assert.match(
    forkPageWorkflow,
    /select\(\.author\.login == "keepraw" and \.draft == false and \.prerelease == false\) \| \.tag_name/,
  );
  const gate = forkGate('[[ "$VERSION" =~', "mkdir download site");
  for (const [current, requested, ok] of [
    ["v0.4.0", "", true],
    ["v0.4.0", "v0.4.0", true],
    ["v0.4.0", "v0.3.0", false],
    ["v99.0.0", "", true],
    ["v99.0.0", "v99.0.0", true],
    ["v99.0.0", "v0.4.0", false],
    ["not-a-tag", "", false],
  ]) {
    const result = runForkGate(`${gate}\necho download`, undefined, {
      VERSION: current,
      REQUESTED_VERSION: requested,
    });
    assert.equal(result.status, ok ? 0 : 1, result.stderr + result.stdout);
    assert.equal(result.stdout.includes("download"), ok);
  }
});

test("Fork Pages refuses an incomplete publication before extracting it", () => {
  const gate = forkGate("[[ -s provenance.json", "# gh <");
  const dir = mkdtempSync(join(tmpdir(), "keepraw-fork-gate-"));
  try {
    for (const version of ["v0.1.0", "v0.4.0", "v99.0.0"]) {
      for (const present of [
        [],
        ["provenance.json"],
        ["attestation.sigstore.json"],
      ]) {
        for (const name of present) writeFileSync(join(dir, name), "fixture");
        const result = runForkGate(`${gate}\necho extract`, dir, {
          VERSION: version,
        });
        assert.equal(result.status, 1);
        assert.match(result.stdout, /Required release provenance is missing/);
        assert.doesNotMatch(result.stdout, /extract/);
        for (const name of present) rmSync(join(dir, name));
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Exact SHA256SUMS from the upstream v0.4.0 release, asset 790567704.
const publishedForkManifest = `dee112edb1afa57b5bc2dbc7657162f841168c2802b30afe143ca01ca9e4df63  ./Caddyfile
462448fe59300aec38e107f6a6d349e6482f485b2c7a54432490981bf2be883b  ./RELEASE_NOTES.md
d3befc6058269f9fa3bb7506c24790e95e62672099c115b22e94e8bb0b435bd7  ./compose.yaml
6d20d78261f7ebbf35a72755b2181dbcd1069771d4d8a12400c46fa39ab7be2f  ./deployment.md
3b25ece5c5fb83d7c90c1564a88890c6f24dd998fe7f8d9d85bb2a60d5f8c435  ./deployment.zh-CN.md
71eb1b0b3a898079933c39f2f5ae42306e332224dd1ca1e45c6cd8b321f22aac  ./image.txt
c21f759656769d19b8520190804ada642b8f60dd56b7ab2c43d469693a304b7b  ./install.sh
905034a4216a1a068225fde064f52485426efe11f6293d81431849975c43be72  ./keepraw-fly-v0.4.0.tar.gz
91cbc3bb4bbe0819e22ca374906c84203381ee7df4d058acc23044556d5c4018  ./keepraw-fly-v0.4.0.zip
6177d26716dfdbfc16e4a1e5a7b3e6367d07966c3abf589f7d0d38084a8a180f  ./provenance.json
`;

test("Fork Pages parses the published v0.4.0 checksum manifest unchanged", () => {
  assert.equal(
    createHash("sha256").update(publishedForkManifest).digest("hex"),
    "7847b3444d6d26a9b5b25316edceaa0c66db74ac26ead3b135184e4db49a55fe",
  );
  const dir = mkdtempSync(join(tmpdir(), "keepraw-fork-published-"));
  try {
    writeFileSync(join(dir, "SHA256SUMS"), publishedForkManifest);
    const gate = forkGate(
      "LC_ALL=C awk",
      "sha256sum --strict -c selected.sha256",
    );
    const result = runForkGate(gate, dir, { VERSION: "v0.4.0" });
    assert.equal(result.status, 0, result.stderr + result.stdout);
    assert.equal(
      readFileSync(join(dir, "selected.sha256"), "utf8"),
      "905034a4216a1a068225fde064f52485426efe11f6293d81431849975c43be72  keepraw-fly-v0.4.0.tar.gz\n" +
        "6177d26716dfdbfc16e4a1e5a7b3e6367d07966c3abf589f7d0d38084a8a180f  provenance.json\n",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Fork Pages strictly validates the provenance checksum in the release manifest", async (t) => {
  const gate = forkGate("LC_ALL=C awk", "revision=$(jq");
  const version = "v99.0.0";
  const dir = mkdtempSync(join(tmpdir(), "keepraw-fork-checksum-"));
  try {
    const body = '{"fixture":true}';
    const archiveName = `keepraw-fly-${version}.tar.gz`;
    writeFileSync(join(dir, "provenance.json"), body);
    writeFileSync(join(dir, archiveName), "archive");
    const hash = createHash("sha256").update(body).digest("hex");
    const archiveHash = createHash("sha256").update("archive").digest("hex");
    const record = `${hash}  ./provenance.json`;
    const archive = `${archiveHash}  ./${archiveName}`;
    const otherStatic = [
      `keepraw-fly-${version}.zip`,
      "RELEASE_NOTES.md",
      "deployment.md",
      "deployment.zh-CN.md",
    ].map((name) => `${hash}  ./${name}`);
    for (const [label, lines, valid] of [
      [
        "one provenance record among official attachments",
        [archive, record, ...otherStatic, ""],
        true,
      ],
      ["plain filename", [archive, `${hash}  provenance.json`], true],
      [
        "valid plus malformed provenance record",
        [archive, record, "invalid  provenance.json"],
        false,
      ],
      [
        "two valid records for the same normalized name",
        [archive, record, `${hash}  provenance.json`],
        false,
      ],
      ["short digest", [archive, `${hash.slice(1)}  provenance.json`], false],
      [
        "non-hex digest",
        [archive, `z${hash.slice(1)}  provenance.json`],
        false,
      ],
      [
        "unexpected filename alongside valid record",
        [archive, record, `${hash}  other.json`],
        false,
      ],
      ["extra field", [archive, `${record} unexpected`], false],
      ["unrelated malformed line", [archive, record, "extra line"], false],
      ["missing provenance record", [archive], false],
      [
        "well-formed but incorrect digest",
        [archive, `${"0".repeat(64)}  provenance.json`],
        false,
      ],
      ["missing archive", [record], false],
      ["duplicate archive", [archive, archive, record], false],
      [
        "incorrect archive digest",
        [`${hash}  ./${archiveName}`, record],
        false,
      ],
      ["parent path", [archive, record, `${hash}  ../deployment.md`], false],
      ...["Caddyfile", "compose.yaml", "install.sh", "image.txt"].map(
        (name) => [
          `new releases reject ${name}`,
          [archive, record, `${hash}  ./${name}`],
          false,
        ],
      ),
    ]) {
      await t.test(label, () => {
        writeFileSync(join(dir, "SHA256SUMS"), lines.join("\n") + "\n");
        const result = runForkGate(gate, dir, { VERSION: version });
        assert.equal(
          result.status,
          valid ? 0 : 1,
          result.stderr + result.stdout,
        );
      });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("Fork Pages refuses to extract on tag mismatch or either failed attestation", () => {
  const dir = mkdtempSync(join(tmpdir(), "keepraw-fork-attest-"));
  const archive = "keepraw-fly-v0.4.0.tar.gz";
  const revision = "a".repeat(40);
  // Mock only GitHub responses. Production parsing of the revision, version
  // and author uses the same jq executable as the workflow.
  const gh = `gh() {
    case "$1 $2" in
      "api repos/keepraw/Keepraw-Fly/git/ref/tags/v0.4.0") printf 'tag %s\\n' "$TAG_OBJECT" ;;
      "api repos/keepraw/Keepraw-Fly/git/tags/$TAG_OBJECT") printf '%s\\n' "$TAG_REVISION" ;;
      "attestation verify")
        [[ "$*" == "attestation verify $3 --bundle attestation.sigstore.json --repo keepraw/Keepraw-Fly --cert-identity https://github.com/keepraw/Keepraw-Fly/.github/workflows/release.yml@refs/heads/main --source-ref refs/heads/main --source-digest $TAG_REVISION --deny-self-hosted-runners" ]] || return 1
        printf '%s\\n' "$3" >> verified
        [[ "$3" != "$BAD_SUBJECT" ]] ;;
      *) return 1 ;;
    esac
  }`;
  const gate = forkGate(
    "revision=$(jq",
    'tar -xzf "keepraw-fly-$VERSION.tar.gz"',
  );
  try {
    for (const [label, version, author, tag, bad, expected] of [
      ["tag mismatch", "0.4.0", "keepraw", "b".repeat(40), "", []],
      ["metadata version mismatch", "0.3.0", "keepraw", revision, "", []],
      ["metadata author mismatch", "0.4.0", "other", revision, "", []],
      [
        "archive fails attestation",
        "0.4.0",
        "keepraw",
        revision,
        archive,
        [archive],
      ],
      [
        "provenance fails attestation",
        "0.4.0",
        "keepraw",
        revision,
        "provenance.json",
        [archive, "provenance.json"],
      ],
      [
        "both attestations pass",
        "0.4.0",
        "keepraw",
        revision,
        "",
        [archive, "provenance.json"],
      ],
    ]) {
      writeFileSync(
        join(dir, "provenance.json"),
        JSON.stringify({ version, author, revision }),
      );
      writeFileSync(join(dir, "verified"), "");
      const result = runForkGate(`${gh}\n${gate}\necho extract`, dir, {
        VERSION: "v0.4.0",
        TAG_OBJECT: "c".repeat(40),
        TAG_REVISION: tag,
        BAD_SUBJECT: bad,
        GITHUB_STEP_SUMMARY: "summary",
      });
      const ok = label === "both attestations pass";
      assert.equal(
        result.status === 0,
        ok,
        label + ": " + result.stderr + result.stdout,
      );
      assert.equal(result.stdout.includes("extract"), ok, label);
      assert.deepEqual(
        readFileSync(join(dir, "verified"), "utf8").split("\n").filter(Boolean),
        expected,
        label,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("every workflow action is pinned to a full commit SHA with a version comment", () => {
  for (const file of readdirSync(".github/workflows").filter((name) =>
    /\.ya?ml$/.test(name),
  )) {
    const workflow = readFileSync(`.github/workflows/${file}`, "utf8");
    const uses = [...workflow.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)(.*)$/gm)];
    assert.ok(uses.length > 0 || !/uses:/.test(workflow), file);
    for (const [, reference, rest] of uses) {
      if (reference.startsWith("./")) continue;
      assert.match(
        reference,
        /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/,
        `${file}: ${reference} must be pinned to a commit SHA`,
      );
      assert.match(
        rest,
        /^\s+# v\d+(\.\d+){0,2}$/,
        `${file}: ${reference} needs a readable version comment`,
      );
    }
  }
});

test("release workflow derives the version and attests provenance with least privilege", () => {
  const release = readFileSync(".github/workflows/release.yml", "utf8");
  const code = release
    .split("\n")
    .filter((line) => !/^\s*#/.test(line))
    .join("\n");
  assert.doesNotMatch(code, /0\.1\.0/, "no hard-coded release version");
  assert.match(release, /bash scripts\/release-version\.sh/);
  assert.match(release, /actions\/attest-build-provenance@[0-9a-f]{40}/);
  assert.match(release, /subject-path: artifacts\/release\/\*/);
  assert.doesNotMatch(release, /subject-checksums:/);
  assert.doesNotMatch(code, /packages: write|ghcr\.io|docker\s|docker\//i);
  const attest = release.split("  attest:\n")[1].split("  attach:\n")[0];
  assert.match(attest, /id-token: write/);
  assert.match(attest, /attestations: write/);
  const attach = release.split("  attach:\n")[1];
  assert.doesNotMatch(attach, /id-token|attestations: write|packages: write/);
  assert.doesNotMatch(attach, /actions\/attest-build-provenance@/);
  // Source consistency: the event commit is checked before anything else, and
  // an attach run only accepts signed static files from the same commit.
  assert.match(
    attest,
    /verify-release-source\.sh \/tmp\/ci\.json "\$GITHUB_SHA"/,
  );
  const candidate = attest.indexOf("verify-release-provenance.sh --candidate");
  const sign = attest.indexOf("actions/attest-build-provenance@");
  const verify = attest.indexOf(
    "verify-release-provenance.sh artifacts/release",
  );
  assert.ok(candidate >= 0 && candidate < sign && sign < verify);
  assert.match(attach, /\.head_sha == \$sha/);
  assert.match(attach, /verify-release-provenance\.sh" assets "\$REVISION"/);
  for (const file of [
    ".github/workflows/ci.yml",
    ".github/workflows/fork-pages.yml",
  ]) {
    const workflow = readFileSync(file, "utf8");
    assert.doesNotMatch(
      workflow,
      /id-token: write[\s\S]*attestations: write/,
      file,
    );
  }
});
