#!/usr/bin/env bash
# Verify the exact static release candidate; a separate run must reproduce it.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
for script in scripts/package-release.sh scripts/publish-release.sh; do
  bash -n "$script"
done
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/zip" "$work/tar"
release=artifacts/release
tag=$(bash scripts/release-version.sh)
bash scripts/package-release.sh "$work/repeat"
assets=("keepraw-fly-$tag.zip" "keepraw-fly-$tag.tar.gz" RELEASE_NOTES.md deployment.md deployment.zh-CN.md provenance.json)
for dir in "$release" "$work/repeat"; do
  # Before signing, only these six subjects plus their manifest may exist.
  printf '%s\n' "${assets[@]}" SHA256SUMS | LC_ALL=C sort > "$work/expected"
  (cd "$dir" && find . -maxdepth 1 -mindepth 1 -printf '%f\n' | LC_ALL=C sort) > "$work/actual"
  diff -u "$work/expected" "$work/actual"
  (
    cd "$dir"
    sha256sum -c SHA256SUMS
    # A valid checksum of an incomplete inventory must also fail.
    sha256sum "${assets[@]}" | LC_ALL=C sort > "$work/expected-sums"
    sed 's|  \./|  |' SHA256SUMS | LC_ALL=C sort > "$work/actual-sums"
    diff -u "$work/expected-sums" "$work/actual-sums"
  )
done
diff -r "$release" "$work/repeat"
unzip -q "$release/keepraw-fly-$tag.zip" -d "$work/zip"
tar -xzf "$release/keepraw-fly-$tag.tar.gz" -C "$work/tar"
diff -r "$work/zip" "$work/tar"
for dir in "$work/zip" "$work/tar"; do
  (
    cd "$dir"
    sha256sum -c FILES.sha256 >/dev/null
    # Build the complete manifest independently from the extracted tree. Sort
    # records to compare inventories without assuming a filesystem walk order.
    find . -type f ! -path './FILES.sha256' -printf '%P\0' | xargs -0 sha256sum | LC_ALL=C sort > "$work/actual-inner"
    LC_ALL=C sort FILES.sha256 > "$work/expected-inner"
    diff -u "$work/expected-inner" "$work/actual-inner"
  )
done
smoke=()
if [[ ${KEEPRAW_BROWSER_SMOKE:-0} == 1 ]]; then smoke+=(--browser); fi
node scripts/serve-static-release-fixture.mjs "$work/tar" "${smoke[@]}"
echo 'PASS: exact release inventory, reproducible static archives, identical trees and complete outer/inner checksums.'
