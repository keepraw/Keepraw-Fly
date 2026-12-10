#!/usr/bin/env bash
# Verify the exact set of static release files and the signed checksum manifest.
# --candidate validates the unsigned files from CI before the workflow signs them.
set -Eeuo pipefail
mode=signed
if [[ ${1:-} == --candidate ]]; then mode=candidate; shift; fi
[[ $# == 2 && -d $1 && $2 =~ ^[0-9a-f]{40}$ ]] || { echo "usage: $0 [--candidate] DIR COMMIT_SHA" >&2; exit 2; }
dir=$(cd "$1" && pwd)
sha=$2
repo=keepraw/Keepraw-Fly
identity="https://github.com/$repo/.github/workflows/release.yml@refs/heads/main"
die() { echo "$*" >&2; exit 1; }
[[ -f $dir/provenance.json && ! -L $dir/provenance.json ]] || die "Missing or invalid release file: provenance.json"
version=$(jq -er --arg sha "$sha" 'select(.revision == $sha and .author == "keepraw" and .source == "https://github.com/keepraw/Keepraw-Fly") | .version' "$dir/provenance.json") \
  || die "Invalid release provenance metadata for $sha"
[[ $version =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || die "Invalid release version"
payloads=("keepraw-fly-v$version.zip" "keepraw-fly-v$version.tar.gz" RELEASE_NOTES.md deployment.md deployment.zh-CN.md provenance.json)
files=(SHA256SUMS "${payloads[@]}")
if [[ $mode == signed ]]; then
  files+=(attestation.sigstore.json)
  [[ -s $dir/attestation.sigstore.json ]] || die "Missing attachment provenance bundle"
  bash "$(dirname "$0")/check-gh-version.sh"
fi
# Reject unknown, missing, non-regular or linked entries before inspecting data.
shopt -s nullglob dotglob
entries=("$dir"/*)
[[ ${#entries[@]} == ${#files[@]} ]] || die "Unexpected number of release files"
for name in "${files[@]}"; do
  [[ -f $dir/$name && ! -L $dir/$name && -s $dir/$name ]] || die "Missing or invalid release file: $name"
done
verify() {
  gh attestation verify "$dir/$1" --bundle "$dir/attestation.sigstore.json" --repo "$repo" --cert-identity "$identity" \
    --source-ref refs/heads/main --source-digest "$sha" --deny-self-hosted-runners >/dev/null \
    || die "Provenance verification failed for $dir/$1"
}
if [[ $mode == signed ]]; then verify SHA256SUMS; fi
# The exact six payloads must occur once. Never hand unchecked paths to sha256sum.
declare -A allowed=() seen=()
for name in "${payloads[@]}"; do allowed[$name]=1; done
while IFS= read -r line || [[ -n $line ]]; do
  [[ $line =~ ^[0-9a-f]{64}[[:blank:]][[:blank:]](\./)?([A-Za-z0-9._-]+)$ ]] || die "Malformed checksum record"
  name=${BASH_REMATCH[2]}
  [[ -n ${allowed[$name]:-} && -z ${seen[$name]:-} ]] || die "Unexpected or duplicate checksum entry: $name"
  seen[$name]=1
done < "$dir/SHA256SUMS"
[[ ${#seen[@]} == ${#payloads[@]} ]] || die "Incomplete checksum manifest"
(cd "$dir" && sha256sum -c SHA256SUMS >/dev/null)
if [[ $mode == signed ]]; then
  for name in "${payloads[@]}"; do verify "$name"; done
  echo "Provenance verified: SHA256SUMS and ${#payloads[@]} payloads from $sha"
fi
