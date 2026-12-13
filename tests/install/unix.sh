#!/bin/sh
# Proves install.sh (shyden-labs/hands-on#67), with the checkout at /src. On Linux it runs inside a clean container,
# as root; $1 is how the friend runs it: root, sudo (a user allowed sudo) or doas (a user allowed doas).
# On a Mac runner $1 is mac: the runner's own git, Node and gh stay, and the copy installed must be the one found.
# It gives the machine only what a desktop of that system already has, then proves install.sh from there.
set -eu
via="$1"
tmp="${TMPDIR:-/tmp}"
tmp="${tmp%/}"

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

# Bazzite (shyden-labs/hands-on#106): first, what its published image has, measured, before anything changes.
if [ "$via" = atomic ]; then
  echo "== measure: $(grep -E '^(NAME|VERSION)=' /etc/os-release | tr '\n' ' ')"
  for tool in git curl sudo brew rpm-ostree bootc dnf dnf5 flatpak distrobox; do echo "== measure: $tool $(command -v "$tool" || echo missing)"; done
  echo "== measure: rpm $(rpm -q git git-core libatomic libstdc++ 2>&1 | tr '\n' ' ')"
  echo "== measure: homebrew $(find /home/linuxbrew /var/home/linuxbrew /usr/share -maxdepth 1 -iname '*brew*' 2>/dev/null | tr '\n' ' ')"
  echo "== measure: brew units $(grep -rl -i homebrew /usr/lib/systemd/system /usr/lib/systemd/user 2>/dev/null | tr '\n' ' ')"
  echo "== measure: markers $(for m in /run/ostree-booted /ostree /sysroot; do [ -e "$m" ] && printf '%s ' "$m"; done)"
  fail 'Bazzite is measured, not yet proven'
fi

# What a desktop already has: a downloader and certificates. Nothing the script installs itself.
if command -v apt-get >/dev/null 2>&1; then
  apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null
  [ "$via" = sudo ] && apt-get install -y -qq sudo >/dev/null
elif command -v dnf >/dev/null 2>&1; then
  dnf install -y -q curl ca-certificates >/dev/null
elif command -v pacman >/dev/null 2>&1; then
  pacman -Sy --noconfirm --quiet curl ca-certificates >/dev/null
elif command -v apk >/dev/null 2>&1; then
  apk add -q curl ca-certificates
  [ "$via" = doas ] && apk add -q doas
fi

[ "$via" = mac ] || for tool in git node gh; do
  if command -v "$tool" >/dev/null 2>&1; then fail "the clean machine already has $tool"; fi
done

user=root
case "$via" in
  root | mac) ;;
  sudo)
    useradd -m friend
    echo 'friend ALL=(ALL) NOPASSWD: ALL' >/etc/sudoers.d/friend
    user=friend
    ;;
  doas)
    adduser -D friend
    echo 'permit nopass friend' >/etc/doas.d/friend.conf
    user=friend
    ;;
  *) fail "unknown way to run it: $via" ;;
esac

home="$HOME"
[ "$user" = root ] || home="$(eval "echo ~$user")"

as_friend() {
  if [ "$user" = root ]; then sh -c "$1"; else su "$user" -c "$1"; fi
}

cp "${SRC:-/src}/install.sh" "$tmp/install.sh"
chmod 0755 "$tmp/install.sh"
version="$(sed -n 's/^NODE_VERSION=//p' "$tmp/install.sh")"

# A download that does not match its published checksum is refused, and nothing is left installed.
mkdir -p "$tmp/mirror/v$version"
echo 'not node' >"$tmp/mirror/v$version/junk"
for file in "node-v$version-darwin-x64.tar.gz" "node-v$version-darwin-arm64.tar.gz" "node-v$version-linux-x64.tar.gz" "node-v$version-linux-arm64.tar.gz" \
  "node-v$version-linux-x64-musl.tar.gz" "node-v$version-linux-arm64-musl.tar.gz"; do
  echo 'not node' >"$tmp/mirror/v$version/$file"
  echo "0000000000000000000000000000000000000000000000000000000000000000  $file" >>"$tmp/mirror/v$version/SHASUMS256.txt"
done
chmod -R a+rX "$tmp/mirror"
if as_friend "HANDS_ON_NODE_DIST='file://$tmp/mirror' HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/bad.txt" 2>&1; then
  fail 'a download with the wrong checksum was accepted'
fi
grep -q 'did not match' "$tmp/bad.txt" || fail "the wrong checksum was not named: $(cat "$tmp/bad.txt")"
as_friend "test ! -e '$home/.hands-on/node/bin/node'" || fail 'the bad download was left installed'

# A folder called hands-on that is not a copy is never written into.
as_friend "mkdir -p '$home/hands-on' && touch '$home/hands-on/mine.txt'"
if as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/folder.txt" 2>&1; then
  fail 'it carried on with a hands-on folder that is not a copy'
fi
grep -q 'Move or rename that folder' "$tmp/folder.txt" || fail "the folder was not named: $(cat "$tmp/folder.txt")"
as_friend "rm -r '$home/hands-on'"

# From scratch, up to the sign-in.
as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" || fail 'the install stopped with an error'

# A new terminal finds all four, Node at the pinned version.
# A Mac's Terminal starts an interactive zsh; a Linux desktop's login reads ~/.profile.
terminal='sh -lc'
[ "$via" = mac ] && terminal='zsh -ilc'
found="$(as_friend "$terminal 'node --version'")"
[ "$found" = "v$version" ] || fail "a new terminal finds Node $found, not v$version"
for tool in node gh; do
  where="$(as_friend "$terminal 'command -v $tool'")"
  case "$where" in */.hands-on/*) ;; *) fail "a new terminal finds $tool at $where, not the one installed" ;; esac
done
as_friend "$terminal 'npm --version && gh --version && git --version'" || fail 'a new terminal does not find npm, gh and git'

# Run again: everything already there is kept, and it still ends well.
as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/again.txt" 2>&1 || fail "the second run failed: $(cat "$tmp/again.txt")"
grep -q 'already' "$tmp/again.txt" || fail "the second run did the work again: $(cat "$tmp/again.txt")"
# Already signed in (the checks pass the job's token, as no one can type a code here), git then uses gh's sign-in for
# GitHub (shyden-labs/hands-on#86): on a Mac whose git already had a credential helper, the install left git without it,
# and the setup stopped at git's own password prompt.
[ -n "${GH_TOKEN:-}" ] || fail "GH_TOKEN is not set: the workflow passes the job's token"
as_friend "GH_TOKEN='$GH_TOKEN' HANDS_ON_STOP_AT=copy sh '$tmp/install.sh'" >"$tmp/signed.txt" 2>&1 ||
  fail "the signed-in run failed: $(cat "$tmp/signed.txt")"
grep -q 'Stopped before making your copy' "$tmp/signed.txt" || fail "it did not stop after signing in: $(cat "$tmp/signed.txt")"
helper="$(as_friend "$terminal 'git config --global --get-all credential.https://github.com.helper'")" || helper=''
case "$helper" in *'gh auth git-credential'*) ;; *) fail "git does not use gh's sign-in for GitHub: $helper" ;; esac
echo "Proven on this system, run as $via."
