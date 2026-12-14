#!/usr/bin/env bash
# Stage a package directory on npm via `npm stage publish` through OIDC trusted publishing.
#
# CI can only STAGE. The trusted publisher on `boron-cli` is stage-only, so a version reaches the
# registry only once the maintainer approves it with 2FA (`stager`), a proof of presence that no
# token and no stolen push credential can supply.
#
# Idempotent: a version the registry already serves is skipped, and a version already sitting in
# npm's staged queue makes `npm stage publish` refuse with E409, which counts as success here; the
# registry check in `finish` decides whether the version actually arrived.
set -euo pipefail

dir="${1:?usage: npm-stage-publish.sh <package-dir> [npm stage publish flags...]}"
shift
version="${VERSION:?VERSION must name the version being staged}"

name="$(node -p "require(require('node:path').resolve('$dir', 'package.json')).name")"
found="$(node -p "require(require('node:path').resolve('$dir', 'package.json')).version")"
[ "$found" = "$version" ] || { echo "::error::$dir/package.json is $name@$found, not $version"; exit 1; }
encoded="${name/\//%2f}"

if curl -sf "https://registry.npmjs.org/$encoded/$version" > /dev/null; then
  echo "$name@$version is already on the registry"
  exit 0
fi

echo "staging $name@$version"
out="$(mktemp)"
trap 'rm -f "$out"' EXIT

# verbose, because npm reports a failed OIDC token exchange only at that level and otherwise falls through to a bare E401
if (cd "$dir" && npm stage publish --loglevel verbose "$@") > "$out" 2>&1; then
  cat "$out"
  exit 0
fi
cat "$out"

if grep -q 'E403' "$out"; then
  echo "::error::npm refused to stage $name@$version (E403). Check that the trusted publisher for $name on npmjs.com allows \`npm stage publish\` from release.yml on environment \`npm\`, then re-run this job."
  exit 1
fi

if grep -qiE 'already (been )?staged|staged version|E409|EPUBLISHCONFLICT|previously published' "$out"; then
  echo "$name@$version is already staged; the finish job's registry check decides the rest"
  exit 0
fi

echo "::error::staging $name@$version failed"
exit 1
