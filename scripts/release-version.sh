#!/usr/bin/env bash
# Single source of truth for the application release version: the root
# package.json "version". Prints "vX.Y.Z" after verifying that every
# release-relevant mirror agrees. With an argument, also requires that tag.
#
# With no argument this prints the current tag; pass that tag to verify it.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
die() { echo "release-version: $*" >&2; exit 1; }
command -v jq >/dev/null || die "jq is required"
version=$(jq -er .version package.json) || die "package.json has no version"
[[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] \
  || die "package.json version '$version' is not a stable X.Y.Z release"
tag="v$version"
for manifest in apps/web/package.json packages/*/package.json; do
  actual=$(jq -er .version "$manifest") || die "$manifest has no version"
  [[ $actual == "$version" ]] || die "$manifest is $actual, expected $version"
done
# Fork Pages resolves the official current release; it must not pin an old tag.
fork_workflow=.github/workflows/fork-pages.yml
grep -qF 'releases/latest' "$fork_workflow" || die "Fork Pages must resolve the current release"
if grep -qE '^[[:space:]]*default:[[:space:]]*["'\'']?v[0-9]+\.[0-9]+\.[0-9]+' "$fork_workflow"; then
  die "Fork Pages must not default to a historical release tag"
fi
[[ -f docs/releases/$tag.md ]] || die "docs/releases/$tag.md (release notes) is missing"
if (($#)); then
  [[ $1 =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "invalid release tag '$1'"
  [[ $1 == "$tag" ]] || die "tag $1 does not match package version $version"
fi
echo "$tag"
