#!/bin/sh
# Stamps install scripts with the release they are attached to (shyden-labs/hands-on#156), run by
# .github/workflows/release-assets.yml before it attaches them, and by the install tests:
#   sh scripts/stamp-version.sh <vX.Y.Z> <install.sh or install.ps1>...
# Each script holds one empty version (install.sh: VERSION=''; install.ps1: Version  = ''), which becomes the release.
set -eu
version="$1"
shift
case "$version" in
  v[0-9]*.[0-9]*.[0-9]*) ;;
  *)
    echo "Not a version: $version" >&2
    exit 1
    ;;
esac
for file in "$@"; do
  case "$file" in
    *.ps1) pattern="^    Version  = ''" ;;
    *) pattern="^VERSION=''" ;;
  esac
  [ "$(grep -c "$pattern" "$file")" = 1 ] || {
    echo "$file does not hold one empty version to stamp" >&2
    exit 1
  }
  sed "s/$pattern/$(printf '%s' "$pattern" | sed "s/^\^//; s/''/'$version'/")/" "$file" >"$file.stamped"
  mv "$file.stamped" "$file"
done
