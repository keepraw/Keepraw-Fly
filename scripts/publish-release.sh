#!/usr/bin/env bash
# Owner-only final operation. Never run with the Actions GITHUB_TOKEN.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $# == 2 || $# == 3 ]] || { echo 'Usage: bash scripts/publish-release.sh CI_RUN_ID RELEASE_RUN_ID [--publish]' >&2; exit 1; }
ci=$1
release_run=$2
publish=${3:-}
[[ $ci =~ ^[0-9]+$ && $release_run =~ ^[0-9]+$ && ( -z $publish || $publish == --publish ) ]]
repo=keepraw/Keepraw-Fly
# The release is whatever package.json declares at the verified CI commit.
tag=$(bash scripts/release-version.sh)
version=${tag#v}
bash scripts/check-gh-version.sh
[[ $(gh api user --jq .login) == keepraw ]] || { echo 'Authenticate gh as keepraw; no impersonation is permitted.' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# The by-tag REST endpoint excludes drafts. List releases with owner access so
# an existing draft is a conflict too, before attempting any creation/download.
gh api "repos/$repo/releases" --paginate --jq '.[] | select(.tag_name == "'"$tag"'") | .id' > "$work/existing-ids"
if [[ -s $work/existing-ids ]]; then echo 'Release or draft already exists; refusing to replace it.' >&2; exit 1; fi
gh api "repos/$repo/actions/runs/$ci" > "$work/ci.json"
tag_sha=$(bash scripts/resolve-tag-commit.sh "$repo" "$tag")
sha=$(bash scripts/verify-release-source.sh "$work/ci.json" "$(git rev-parse HEAD)" "$tag_sha")
gh api "repos/$repo/actions/runs/$release_run" > "$work/release-run.json"
# The signing run's own commit is the source digest of its attestations.
jq -e --arg sha "$sha" '.conclusion == "success" and .event == "workflow_dispatch" and .head_branch == "main" and .path == ".github/workflows/release.yml" and .repository.full_name == "keepraw/Keepraw-Fly" and .head_sha == $sha' "$work/release-run.json" \
  || { echo "Release run $release_run is not a successful release.yml run for $sha." >&2; exit 1; }
gh run download "$release_run" --repo "$repo" --name "release-$tag" --dir "$work/assets"
jq -e --arg sha "$sha" --arg ci "$ci" --arg run "$release_run" \
  --arg version "$version" '.revision == $sha and .version == $version and .author == "keepraw" and .ci_run_id == $ci and .release_run_id == $run' "$work/assets/provenance.json"
# Verify the signed manifest and every static release payload before creating a draft.
bash scripts/verify-release-provenance.sh "$work/assets" "$sha"
cp "$work/assets/RELEASE_NOTES.md" "$work/body.md"
cat >> "$work/body.md" <<INFO

## Verified provenance

- Commit: $sha
- Full main CI: https://github.com/$repo/actions/runs/$ci
- Static attachment provenance: https://github.com/$repo/actions/runs/$release_run
INFO
gh release create "$tag" --repo "$repo" --verify-tag --target "$sha" --draft \
  --title "Keepraw-Fly $tag" --notes-file "$work/body.md"
release_api=$(gh release view "$tag" --repo "$repo" --json apiUrl --jq .apiUrl)
gh api "$release_api" > "$work/release.json"
jq -e --arg sha "$sha" --arg tag "$tag" '.author.login == "keepraw" and .draft == true and .tag_name == $tag and .target_commitish == $sha' "$work/release.json" || {
  echo 'Draft author/target mismatch. Draft left unpublished for owner inspection.' >&2; exit 1;
}
gh release upload "$tag" "$work/assets/"* --repo "$repo"
gh release download "$tag" --repo "$repo" --dir "$work/verify"
(cd "$work/verify" && sha256sum -c SHA256SUMS)
diff -r "$work/assets" "$work/verify"
gh api "$release_api" > "$work/release.json"
jq -e --arg sha "$sha" --arg tag "$tag" \
  '.author.login == "keepraw" and .draft == true and .tag_name == $tag and .target_commitish == $sha' "$work/release.json" >/dev/null
[[ $(jq '.assets | length' "$work/release.json") == $(find "$work/assets" -type f | wc -l) ]]
if [[ $publish == --publish ]]; then
  gh release edit "$tag" --repo "$repo" --draft=false --latest
  gh api "$release_api" --jq '{html_url,tag_name,target_commitish,draft,author:.author.login,assets:[.assets[]|{name,size,digest,browser_download_url}]}'
else
  echo 'Verified draft is ready. Publish with the keepraw account after reviewing attachments.'
fi
