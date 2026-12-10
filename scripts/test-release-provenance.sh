#!/usr/bin/env bash
# The real verifier checks a local fixture against a recording gh stand-in.
# This tests policy and manifest coverage, not real Sigstore signatures.
set -Eeuo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
assets=$work/assets
mkdir -p "$work/bin" "$assets"
sha=$(printf 'a%.0s' {1..40})
repo=keepraw/Keepraw-Fly
identity="https://github.com/$repo/.github/workflows/release.yml@refs/heads/main"
tag=v99.0.0
payloads=("keepraw-fly-$tag.zip" "keepraw-fly-$tag.tar.gz" deployment.md deployment.zh-CN.md RELEASE_NOTES.md provenance.json)
for name in "${payloads[@]}"; do printf 'fixture: %s\n' "$name" > "$assets/$name"; done
jq -n --arg sha "$sha" --arg repo "$repo" \
  '{version:"99.0.0",revision:$sha,author:"keepraw",source:("https://github.com/"+$repo),ci_run_id:"1",release_run_id:"2"}' > "$assets/provenance.json"
manifest() { (cd "$assets" && sha256sum "${payloads[@]}" > SHA256SUMS); }
manifest
bundle=$assets/attestation.sigstore.json
sign_fixture() {
  {
    printf 'mock-bundle-v1\nrepo %s\nidentity %s\nref refs/heads/main\nsource %s\nrunner github-hosted\n' "$repo" "$identity" "$sha"
    (cd "$assets" && sha256sum SHA256SUMS "${payloads[@]}" | awk '{print "subject " $1}')
  } > "$bundle"
}
sign_fixture
cp -R "$assets" "$work/pristine"
restore() { rm -rf "$assets"; cp -R "$work/pristine" "$assets"; }
cat > "$work/bin/gh" <<'MOCK'
#!/usr/bin/env bash
set -Eeuo pipefail
if [[ ${1:-} == --version ]]; then echo "gh version ${FAKE_GH_VERSION:-2.102.0}"; exit 0; fi
[[ $1 == attestation && $2 == verify ]]
subject=$3; shift 3
declare -A flag=()
while (($#)); do
  case "$1" in --deny-self-hosted-runners) flag[$1]=1; shift ;; *) flag[$1]=$2; shift 2 ;; esac
done
b=${flag[--bundle]}
claim() { sed -n "s|^$1 ||p" "$b"; }
[[ $(head -n1 "$b") == mock-bundle-v1 ]]
[[ $(claim repo) == "${flag[--repo]}" && $(claim identity) == "${flag[--cert-identity]}" ]]
[[ $(claim ref) == "${flag[--source-ref]}" && $(claim source) == "${flag[--source-digest]}" ]]
[[ ${flag[--deny-self-hosted-runners]:-} == 1 && $(claim runner) == github-hosted ]]
digest=$(sha256sum "$subject" | awk '{print $1}')
grep -qx "subject $digest" "$b"
printf '%s\n' "${subject##*/}" >> "$VERIFICATION_LOG"
MOCK
chmod +x "$work/bin/gh"
export PATH="$work/bin:$PATH" VERIFICATION_LOG="$work/verified.log"
check() { bash scripts/verify-release-provenance.sh "$assets" "$sha"; }
refuse() {
  if check > "$work/refusal.log" 2>&1; then echo "FAIL: accepted $1" >&2; exit 1; fi
  grep -Eq "$2" "$work/refusal.log" || { cat "$work/refusal.log" >&2; exit 1; }
  echo "ok - refuses $1"
  restore
}
check
diff -u <(printf '%s\n' SHA256SUMS "${payloads[@]}" | sort) <(sort "$VERIFICATION_LOG")
echo 'ok - checksum manifest and every payload verified (mock gh)'
# Removing a record leaves sha256sum -c green, but the signed manifest differs.
sed -i '/RELEASE_NOTES.md/d' "$assets/SHA256SUMS"
refuse 'a manifest with a removed payload' 'Provenance verification failed for .*SHA256SUMS'
sed -i 's/^runner .*/runner self-hosted/' "$bundle"
refuse 'a self-hosted signer' 'Provenance verification failed'
printf 'not a bundle\n' > "$bundle"
refuse 'a corrupted bundle' 'Provenance verification failed'
sed -i 's|^repo .*|repo other/fixture|' "$bundle"
refuse 'another repository' 'Provenance verification failed'
sed -i 's|release.yml@|ci.yml@|' "$bundle"
refuse 'another signing workflow' 'Provenance verification failed'
sed -i 's|^ref .*|ref refs/heads/other|' "$bundle"
refuse 'another source ref' 'Provenance verification failed'
sed -i 's/^source .*/source other-commit/' "$bundle"
refuse 'another source commit' 'Provenance verification failed'
rm "$bundle"
refuse 'a missing bundle' 'Missing attachment provenance bundle'
FAKE_GH_VERSION=2.101.0 refuse 'an outdated gh' 'too old'
sed -i 's/"99.0.0"/"99.0.1"/' "$assets/provenance.json"
manifest; sign_fixture
refuse 'a mismatched metadata version' 'Missing or invalid release file: keepraw-fly-v99.0.1'
printf 'altered\n' >> "$assets/RELEASE_NOTES.md"
manifest
refuse 'an altered payload with recomputed checksums' 'Provenance verification failed for .*SHA256SUMS'
bad_subject=$(sha256sum "$assets/deployment.md" | awk '{print $1}')
sed -i "/^subject $bad_subject\$/d" "$bundle"
refuse 'a payload not covered by the signed bundle' 'Provenance verification failed for .*deployment.md'
printf 'unexpected\n' > "$assets/unlisted.txt"
refuse 'an unlisted extra attachment' 'Unexpected number of release files'
sed -n '1p' "$assets/SHA256SUMS" >> "$work/duplicate"
cat "$work/duplicate" >> "$assets/SHA256SUMS"; sign_fixture
refuse 'a signed manifest with a duplicate name' 'duplicate checksum entry'
sed -i '/RELEASE_NOTES.md/d' "$assets/SHA256SUMS"; sign_fixture
refuse 'a signed manifest omitting a required payload' 'Incomplete checksum manifest'
printf '%064d  ../unexpected\n' 0 >> "$assets/SHA256SUMS"; sign_fixture
refuse 'a signed manifest with a path outside the directory' 'Malformed checksum record'
echo 'PASS: static release manifest, provenance and refusal cases (mock gh, not real Sigstore)'
