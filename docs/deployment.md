# Deployment — v0.4.0

[简体中文](deployment.zh-CN.md) · [v0.4.0 release](https://github.com/keepraw/Keepraw-Fly/releases/tag/v0.4.0)

- Deploy a site: [Fork Pages](#github-pages-no-build-required) or [download static files](#downloadable-static-files). Only the current official release is supported.
- Verify or troubleshoot: [release provenance](#verifying-release-provenance) and [troubleshooting](#troubleshooting).
- Build and publish: [developers and official maintainers](#developers-and-official-publishing). For the official site, see the repository’s [DEPLOY.md](https://github.com/keepraw/Keepraw-Fly/blob/main/DEPLOY.md).

## Use online

Open **<https://fly.keepraw.com>**. No installation is needed. This is a **demo provided by the developer**; choose **Try demo** for fictional flights or create your own archive.

All flight records live in the current browser's **IndexedDB**. There are no server accounts or automatic cloud synchronization. Different domains, browsers and devices have separate data. Export JSON in **Settings → Data and backup** regularly and **before migration or upgrades**, then import it at the destination. A static deployment update does not intentionally erase flight archives.

Use HTTPS for a public instance. Browser storage and persistent-storage permissions depend on browser policy and secure context. `http://localhost` is suitable for local testing; public plain HTTP is not the recommended deployment.

## GitHub Pages: no build required

1. Fork [keepraw/Keepraw-Fly](https://github.com/keepraw/Keepraw-Fly).
2. In your fork's **Actions** tab, enable workflows using **I understand my workflows, go ahead and enable them** if shown.
3. In **Settings → Pages → Build and deployment → Source**, choose **GitHub Actions**. Allow your default branch in the `github-pages` environment if you have restricted deployment branches.
4. In **Actions → Deploy official release to Fork Pages → Run workflow**, select the default branch and leave the optional `version` blank, or enter the tag of the current official release. Leave `custom_domain` empty for the normal project site.
5. After the workflow succeeds, open the address shown in the `github-pages` deployment (your GitHub username followed by `.github.io/Keepraw-Fly/`). Keep the trailing slash.

On each manual run, the workflow resolves the official `/releases/latest`. An explicit tag must equal that result; a different tag is rejected before download. Only the current published official release by `keepraw` is supported. The workflow verifies the prebuilt tar.gz, checksum list and file attestations, then checks the extracted manifest and metadata before deployment. It does not compile fork source, run E2E or upgrade automatically. To upgrade, run the workflow again.

**Fork source edits do not appear in this mode.** It always serves the official release. Developers who need modified code can build their fork following the developer section below and upload `apps/web/dist/` using a workflow they maintain. Enabling source builds requires deliberately restoring validation in the fork; it cannot affect official CI.

For a custom domain, configure its DNS and **Settings → Pages → Custom domain**, enable **Enforce HTTPS**, and enter the same hostname in the workflow's `custom_domain` input. Do not enter a scheme or path. No official `CNAME` is inherited. Vite's relative assets and hash routing support both a project subdirectory and domain root without rewrites. The official `fly.keepraw.com` setting is unchanged. The fork workflow refuses to run in the official repository; official main deployment still requires all CI checks.

## Downloadable static files

The [v0.4.0 release](https://github.com/keepraw/Keepraw-Fly/releases/tag/v0.4.0) provides `keepraw-fly-v0.4.0.zip` and `keepraw-fly-v0.4.0.tar.gz`. Static release assets also include `SHA256SUMS`, `provenance.json`, `attestation.sigstore.json`, `RELEASE_NOTES.md`, `deployment.md` and `deployment.zh-CN.md`. v0.4.0 is the last version with a Docker image and installer; subsequent releases do not provide them.

Self-hosting supports only the prebuilt static files on an HTTPS static host of your choice. Download an archive and its verification files from the [current official release](https://github.com/keepraw/Keepraw-Fly/releases/latest); use that release’s filenames if its tag has changed. Verify before extracting as described below. In the extracted directory containing `index.html`, run `sha256sum -c FILES.sha256`, then publish that whole directory at the root or a project subpath. No build or backend is needed. `release.json` identifies the version and commit. Before moving to a different origin, export your archive in the original browser; it will not follow the domain change.

### Verifying release provenance

Resolve the current official release **tag** to its full commit SHA (peel an annotated tag) and confirm it matches `revision` in `provenance.json`. A checksum detects corruption but does not independently authenticate the publisher. With [GitHub CLI](https://cli.github.com) 2.102.0 or newer, set `archive` to the downloaded ZIP or tar.gz filename and `commit` to the independently verified full SHA, then run:

```bash
gh attestation verify "$archive" --bundle attestation.sigstore.json \
  --repo keepraw/Keepraw-Fly \
  --cert-identity https://github.com/keepraw/Keepraw-Fly/.github/workflows/release.yml@refs/heads/main \
  --source-ref refs/heads/main --source-digest "$commit" --deny-self-hosted-runners
```

Repeat with `SHA256SUMS` and `provenance.json` in place of `"$archive"`, using the same bundle, source and signer constraints. Compare the unique archive entry in the verified `SHA256SUMS` against `sha256sum "$archive"`. Stop before extraction if any proof or required entry is missing, or any value differs.

## Troubleshooting

- **Missing Pages workflow or a 404:** enable Actions in your fork and choose GitHub Actions as the Pages source. Inspect the deployment job and use its URL with the trailing slash on the project path.
- **Version or verification failure:** only the current official release is supported. Check that all files came from the same official release and that your CLI is supported. Never bypass signatures, checksums or TLS verification.
- **Missing records at a new URL:** scheme, host and port determine the origin. Export JSON from the original origin and browser, then import at the new one. Different paths on the same origin do not isolate storage.
- **Missing resources:** check the project subpath, trailing slash and browser network panel. Chinese fonts use a pinned external CDN and fall back to system fonts if unavailable.

## Developers and official publishing

Only developers need Node.js **24 LTS** (`^24.0.0`) and pnpm **10.14.0**, matching official CI. Run `nvm use` in the repository; installation rejects unsupported Node.js versions:

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm preview
```

Open <http://127.0.0.1:4173>. Static output is `apps/web/dist/`; directly opening `index.html` as a file is unsupported. Hash routing requires no rewrite rules or backend. See [testing](testing.md).

The official [CI](../.github/workflows/ci.yml) keeps documentation, formatting, CSS, type, unit, build, six full Chromium shards and Firefox/WebKit smoke checks. `verify` requires all validation results to succeed; failure, cancellation or skipping prevents official deployment. Only a successful main push deploys the Pages artifact from **that same run**. Fork-only jobs cannot deploy to the official site.

### Official maintainers only

This procedure publishes a new, unpublished version. It is not required to deploy the current release.

1. Update application versions, versioned documentation and release notes in the release PR. Check the tag with `bash scripts/release-version.sh`. Merge normally to official `main`, wait for all CI (including Pages deployment), and record that run ID and commit SHA. CI retains the `release-candidate` from the same build.
2. Confirm neither the tag nor the release exists. Create and push a new lightweight tag at that SHA; never move an existing tag.
3. While `main` still points to the CI commit, dispatch `release.yml` on `main` with `ci_run_id`. The `attest` job verifies the official CI source, tag, workflow commit and candidate files, records `ci_run_id` and `release_run_id`, refreshes checksums, signs and verifies the final static assets, and retains them without rebuilding the app. Stop if `main` moved or verification failed.
4. With GitHub CLI authenticated as **keepraw**, run `bash scripts/publish-release.sh CI_RUN_ID RELEASE_RUN_ID` with the actual run IDs. The script validates the source and assets, verifies the draft author, uploads the files and downloads them for comparison. Leave the draft for review, or use `--publish` to publish after validation. Do not publish after an identity or verification failure.
5. If the owner can create a draft but cannot upload attachments, supply its `release_id`, `ci_run_id` and original `release_run_id` to `release.yml` for an empty draft at the same commit. This attachment-only mode uploads and verifies the original signing run’s files. It cannot create a release, overwrite an attachment or publish. The owner verifies and publishes the completed draft.

Application and archive schema versions are independent; see the [format guide](schema.md).
