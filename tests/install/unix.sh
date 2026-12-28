#!/bin/sh
# Proves install.sh (shyden-labs/hands-on#67), with the checkout at /src. On Linux it runs inside a clean container,
# as root; $1 is how the friend runs it: root, sudo (a user allowed sudo) or doas (a user allowed doas).
# On a Mac runner $1 is mac: the runner's own git, Node and gh stay, and the copy installed must be the one found.
# It gives the machine only what a desktop of that system already has, then proves install.sh from there.
set -eu
via="$1"
tmp="${TMPDIR:-/tmp}"
tmp="${tmp%/}"

# Each phase names itself and its start time, so a run that stalls shows where (shyden-labs/hands-on#265).
phase() {
  echo "== $1 ($(date -u +%H:%M:%S))"
}

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

# Bazzite, a Fedora Atomic desktop (shyden-labs/hands-on#106). Measured on its published image, 2026-12-13: git
# (git-core), libatomic and libstdc++ come with it; Homebrew is unpacked at first boot (brew-setup.service), so not
# here. A booted Atomic system has /run/ostree-booted, which a container does not: it is made here. Its read-only
# system refuses dnf, so stand-ins for every system package tool record any call, and the install must make none.
if [ "$via" = atomic ]; then
  : >/run/ostree-booted
  mkdir -p /tmp/refused
  for tool in dnf dnf5 yum rpm-ostree; do
    printf '#!/bin/sh\necho "%s $*" >>/tmp/refused.log\nexit 1\n' "$tool" >"/tmp/refused/$tool"
    chmod 0755 "/tmp/refused/$tool"
  done
  : >/tmp/refused.log
  chmod 0666 /tmp/refused.log
  PATH="/tmp/refused:$PATH"
  export PATH
fi

phase 'packages a desktop already has'
# What a desktop already has: a downloader and certificates. Nothing the script installs itself. Bazzite has both.
if [ "$via" = atomic ]; then
  :
elif command -v apt-get >/dev/null 2>&1; then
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

phase 'the clean machine has no git, Node or gh'
clean='git node gh'
[ "$via" = atomic ] && clean='node gh'
[ "$via" = mac ] || for tool in $clean; do
  if command -v "$tool" >/dev/null 2>&1; then fail "the clean machine already has $tool"; fi
done

user=root
phase "the friend's account"
case "$via" in
  root | mac) ;;
  sudo)
    useradd -m friend
    echo 'friend ALL=(ALL) NOPASSWD: ALL' >/etc/sudoers.d/friend
    user=friend
    ;;
  atomic)
    # The desktop's own user, an administrator as Bazzite's first user is.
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

# On Bazzite every run has the stand-ins first on its PATH, as su may reset it.
first=''
[ "$via" = atomic ] && first="PATH=\"/tmp/refused:\$PATH\"; export PATH; "
# Bazzite's image refuses su a login session in a container (PAM: "cannot open session"), so there the user is
# switched with setpriv, which needs no PAM, and given its own home.
as_friend() {
  if [ "$user" = root ]; then
    sh -c "$first$1"
  elif [ "$via" = atomic ]; then
    setpriv --reuid="$user" --regid="$user" --init-groups env HOME="$home" USER="$user" LOGNAME="$user" sh -c "$first$1"
  else
    su "$user" -c "$first$1"
  fi
}

cp "${SRC:-/src}/install.sh" "$tmp/install.sh"
chmod 0755 "$tmp/install.sh"
version="$(sed -n 's/^NODE_VERSION=//p' "$tmp/install.sh")"

phase 'a download whose checksum does not match'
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
phase 'a checksum that does not match is not tried again'
# A checksum that does not match is never tried again (shyden-labs/hands-on#205).
if grep -q 'trying again' "$tmp/bad.txt"; then fail "a download with the wrong checksum was tried again: $(cat "$tmp/bad.txt")"; fi
phase 'a download that fails for a moment'
# A download that fails for a moment is tried again, a pause apart, naming each failure (shyden-labs/hands-on#205): a
# stand-in curl refuses the first two fetches of the checksum list, then the real one answers.
flaky="$tmp/flaky"
mkdir -p "$flaky"
cat >"$flaky/curl" <<STANDIN
#!/bin/sh
case "\$*" in
  *SHASUMS256.txt*)
    count="\$(cat $flaky/count 2>/dev/null || echo 0)"
    if [ "\$count" -lt 2 ]; then
      echo \$((count + 1)) >$flaky/count
      echo 'curl: (56) stand-in: the connection was reset' >&2
      exit 56
    fi ;;
esac
exec $(command -v curl) "\$@"
STANDIN
chmod 0777 "$flaky"
chmod 0755 "$flaky/curl"
if as_friend "PATH='$flaky':\"\$PATH\"; export PATH; HANDS_ON_NODE_DIST='file://$tmp/mirror' HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/flaky.txt" 2>&1; then
  fail "the flaky download run carried on past a bad checksum: $(cat "$tmp/flaky.txt")"
fi
for want in 'trying again in 5 s' 'trying again in 15 s' 'did not match'; do
  grep -qF -- "$want" "$tmp/flaky.txt" || fail "a download that failed for a moment did not show $want: $(cat "$tmp/flaky.txt")"
done
rm -r "$flaky"

phase 'a hands-on folder that is not a copy'
# A folder called hands-on that is not a copy is never written into.
as_friend "mkdir -p '$home/hands-on' && touch '$home/hands-on/mine.txt'"
if as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/folder.txt" 2>&1; then
  fail 'it carried on with a hands-on folder that is not a copy'
fi
grep -q 'Move or rename that folder' "$tmp/folder.txt" || fail "the folder was not named: $(cat "$tmp/folder.txt")"
as_friend "rm -r '$home/hands-on'"

phase 'from scratch, up to the sign-in'
# From scratch, up to the sign-in.
as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/scratch.txt" 2>&1 || fail "the install stopped with an error: $(cat "$tmp/scratch.txt")"

phase 'the install names its version'
# The install names its version, and its bug link sends it with the system (shyden-labs/hands-on#156). Taken from the
# repository it is no release; stamped as the release workflow stamps it, it names that release.
system=Linux
[ "$via" = mac ] && system=macOS
form='https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml'
grep -qF 'This is Hands-On from outside a release.' "$tmp/scratch.txt" || fail "an install from the repository did not say it is no release: $(cat "$tmp/scratch.txt")"
grep -qF "$form&system-version=$system" "$tmp/scratch.txt" || fail "the bug link does not send the system: $(cat "$tmp/scratch.txt")"
cp "$tmp/install.sh" "$tmp/stamped.sh"
sh "${SRC:-/src}/scripts/stamp-version.sh" v9.8.7 "$tmp/stamped.sh" || fail 'the install could not be stamped with a version'
chmod 0755 "$tmp/stamped.sh"
as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/stamped.sh'" >"$tmp/stamped.txt" 2>&1 || fail "the stamped install failed: $(cat "$tmp/stamped.txt")"
grep -qF 'This is Hands-On v9.8.7.' "$tmp/stamped.txt" || fail "a release's install did not name its version: $(cat "$tmp/stamped.txt")"
grep -qF "$form&version=v9.8.7&system-version=$system" "$tmp/stamped.txt" || fail "the bug link does not send the version: $(cat "$tmp/stamped.txt")"

phase 'a new terminal finds the tools'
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

phase 'run again'
# Run again: everything already there is kept, and it still ends well.
as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/again.txt" 2>&1 || fail "the second run failed: $(cat "$tmp/again.txt")"
grep -q 'already' "$tmp/again.txt" || fail "the second run did the work again: $(cat "$tmp/again.txt")"

phase 'a tool that never answers'
# A tool that never answers stops the install at its stated limit, naming the call, the limit and what was still
# running, and nothing it started is left running (shyden-labs/hands-on#198, as install.ps1 does for #196). The
# stand-in is a real program that only waits, first on the install's PATH, where the installed gh is.
hung="$home/.hands-on/gh/bin/git"
printf '#!/bin/sh\nsleep 6000\n' >"$hung"
chmod 0755 "$hung"
[ "$user" = root ] || chown "$user" "$hung"
# Whether a program that only waits is still running: Linux's /proc, or ps on a Mac.
waiting() {
  if [ -d /proc/1 ]; then
    cat /proc/[0-9]*/cmdline 2>/dev/null | tr '\0' ' ' | grep -q 'sleep 6[0]00'
  else
    pgrep -f 'sleep 6000' >/dev/null
  fi
}
began="$(date +%s)"
# This check's own ceiling is 180 s: a run still going then fails here, naming it, not at the job's time limit.
as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/hung.txt" 2>&1 &
run=$!
while kill -0 "$run" 2>/dev/null; do
  [ $(($(date +%s) - began)) -lt 180 ] || fail "the install was still running 180 s after a git that never answers: $(cat "$tmp/hung.txt")"
  sleep 2
done
if wait "$run"; then
  rm "$hung"
  fail "the install carried on past a git that never answers: $(cat "$tmp/hung.txt")"
fi
took=$(($(date +%s) - began))
left=no
waiting && left=yes
rm "$hung"
grep -q 'git --version did not finish within 60 s, so it was stopped.' "$tmp/hung.txt" ||
  fail "the call and its limit were not named: $(cat "$tmp/hung.txt")"
grep -q 'Still running: ' "$tmp/hung.txt" || fail "what was still running was not named: $(cat "$tmp/hung.txt")"
[ "$took" -le 120 ] || fail "the stop took $took s, not about 60 s"
[ "$left" = no ] || fail 'the git that never answers was left running'
phase 'a download that stops arriving'
# A download whose connection stops sending stops the install, naming the download, instead of waiting for ever
# (shyden-labs/hands-on#267): the Node download points at a server that takes the connection and never answers. The
# server is the Node installed above; a fresh home makes the install download Node again.
"$home/.hands-on/node/bin/node" -e 'require("net").createServer(() => {}).listen(8999, "127.0.0.1")' &
silent=$!
stalled="$tmp/stalled-home"
mkdir -p "$stalled"
chmod 0777 "$stalled"
began="$(date +%s)"
# This check's own ceiling is 300 s: a run still going then fails here, naming it, not at the job's time limit.
as_friend "HOME='$stalled' HANDS_ON_NODE_DIST='http://127.0.0.1:8999' HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/stalled.txt" 2>&1 &
run=$!
while kill -0 "$run" 2>/dev/null; do
  if [ $(($(date +%s) - began)) -ge 300 ]; then
    kill "$silent"
    fail "the install was still running 300 s after a download stopped arriving: $(cat "$tmp/stalled.txt")"
  fi
  sleep 2
done
kill "$silent"
if wait "$run"; then fail "the install carried on past a download that never arrived: $(cat "$tmp/stalled.txt")"; fi
took=$(($(date +%s) - began))
grep -qF 'The download of http://127.0.0.1:8999/' "$tmp/stalled.txt" ||
  fail "the download that stopped was not named: $(cat "$tmp/stalled.txt")"
[ "$took" -le 200 ] || fail "the stop took $took s, not about 2 minutes (3 tries of 30 s, 20 s apart)"
rm -r "$stalled"

phase "git uses gh's sign-in"
# Already signed in (the checks pass the job's token, as no one can type a code here), git then uses gh's sign-in for
# GitHub (shyden-labs/hands-on#86): on a Mac whose git already had a credential helper, the install left git without it,
# and the setup stopped at git's own password prompt.
[ -n "${GH_TOKEN:-}" ] || fail "GH_TOKEN is not set: the workflow passes the job's token"
as_friend "GH_TOKEN='$GH_TOKEN' HANDS_ON_STOP_AT=copy sh '$tmp/install.sh'" >"$tmp/signed.txt" 2>&1 ||
  fail "the signed-in run failed: $(cat "$tmp/signed.txt")"
grep -q 'Stopped before making your copy' "$tmp/signed.txt" || fail "it did not stop after signing in: $(cat "$tmp/signed.txt")"
helper="$(as_friend "$terminal 'git config --global --get-all credential.https://github.com.helper'")" || helper=''
case "$helper" in *'gh auth git-credential'*) ;; *) fail "git does not use gh's sign-in for GitHub: $helper" ;; esac

phase 'a GitHub that never answers signs no one out'
# gh fails the same way for a sign-in GitHub refuses and for no answer in its 30 s, and the install read both as signed
# out (shyden-labs/hands-on#294). The real gh asks GitHub through a server that takes the connection and never answers.
"$home/.hands-on/node/bin/node" -e 'require("net").createServer(() => {}).listen(8999, "127.0.0.1", () => console.log("up"))' >"$tmp/silent.txt" &
silent=$!
waited=0
until [ -s "$tmp/silent.txt" ]; do
  [ "$waited" -lt 30 ] || fail 'the server that never answers did not start within 30 s'
  sleep 1
  waited=$((waited + 1))
done
slow="GH_TOKEN='$GH_TOKEN' HTTPS_PROXY='http://127.0.0.1:8999'"
as_friend "$slow '$home/.hands-on/gh/bin/gh' auth status" >"$tmp/gh-slow.txt" 2>&1 && code=0 || code=$?
echo "gh auth status with no answer, exit $code: $(cat "$tmp/gh-slow.txt")"
as_friend "$slow HANDS_ON_STOP_AT=copy sh '$tmp/install.sh'" >"$tmp/slow.txt" 2>&1 && code=0 || code=$?
kill "$silent"
[ "$code" = 0 ] || fail "no answer from GitHub stopped a signed-in install: $(cat "$tmp/slow.txt")"
grep -q 'GitHub did not answer in time' "$tmp/slow.txt" || fail "it did not say GitHub was slow: $(cat "$tmp/slow.txt")"
if grep -q 'one-time code' "$tmp/slow.txt"; then fail "it asked a signed-in player to sign in: $(cat "$tmp/slow.txt")"; fi
# A sign-in GitHub refuses is still asked for again.
as_friend "GH_TOKEN=ghp_notARealKey '$home/.hands-on/gh/bin/gh' auth status" 2>&1 || :
as_friend "GH_TOKEN=ghp_notARealKey HANDS_ON_STOP_AT=copy sh '$tmp/install.sh'" >"$tmp/refused.txt" 2>&1 || :
grep -q 'one-time code' "$tmp/refused.txt" || fail "a refused sign-in was not asked for again: $(cat "$tmp/refused.txt")"

phase 'signing in from the link'
# Signing in from the link (shyden-labs/hands-on#123): gh waited for Enter before it looked for the approval, so one
# made by clicking the link was never seen, and the install sat still. No one can type a code here, so a stand-in gh
# records how it was run, and stand-ins for the browser record the page opened. The friend's answers come from a file.
bin="$home/.hands-on/gh/bin"
mv "$bin/gh" "$bin/gh.real"
for opener in open xdg-open; do
  printf '#!/bin/sh\necho "$*" >>%s/opened.log\n' "$tmp" >"$bin/$opener"
done
cat >"$bin/gh" <<EOF
#!/bin/sh
case "\$1 \$2" in
  'auth status') exit 1 ;;
  'auth setup-git') exit 0 ;;
  # The copy's page (GitHub REST API, GET /repos/{owner}/{repo}/pages); with $tmp/no-pages, none can be read.
  'api repos/{owner}/{repo}/pages')
    if [ -e $tmp/no-pages ]; then exit 1; fi
    echo https://friend.github.io/hands-on/
    exit 0 ;;
  # The copy's own address, opened at the finish (shyden-labs/hands-on#168); the exact line, measured on the real gh.
  'repo view')
    if [ "\$*" = 'repo view --json url --jq .url' ]; then echo https://github.com/friend/hands-on; exit 0; fi ;;
  'auth login')
    # What gh reads: the terminal makes it wait for Enter; nothing (no input) makes it look for the approval at once.
    if read -r typed; then input="typed \$typed"; else input=none; fi
    echo "\$* input=\$input" >>$tmp/login.log
    # The first sign-in fails, as an expired code does; with $tmp/never every one does.
    if [ -e $tmp/never ] || [ ! -e $tmp/tried ]; then : >$tmp/tried; exit 1; fi
    exit 0 ;;
esac
exec "$bin/gh.real" "\$@"
EOF
chmod 0755 "$bin/gh" "$bin/open" "$bin/xdg-open"
phase 'Enter alone is asked again'
# Enter alone first: a yes or no question needs an answer, so it is asked again (shyden-labs/hands-on#140).
printf '\ny\n' >"$tmp/yes"
printf 'n\n' >"$tmp/no"
: >"$tmp/login.log"
: >"$tmp/opened.log"
chmod 0666 "$tmp/login.log" "$tmp/opened.log"
chmod 0644 "$tmp/yes" "$tmp/no"
chmod 0777 "$tmp"
as_friend "HANDS_ON_TTY='$tmp/yes' HANDS_ON_STOP_AT=copy sh '$tmp/install.sh'" >"$tmp/retried.txt" 2>&1 ||
  fail "the sign-in tried again did not finish: $(cat "$tmp/retried.txt")"
grep -q 'Try again with a new code' "$tmp/retried.txt" || fail "a failed sign-in was not offered again: $(cat "$tmp/retried.txt")"
grep -q 'Try again with a new code? (y/n)' "$tmp/retried.txt" || fail "trying again is not asked as a yes or no: $(cat "$tmp/retried.txt")"
grep -q 'This one needs an answer.' "$tmp/retried.txt" || fail "Enter alone did not ask again: $(cat "$tmp/retried.txt")"
[ "$(grep -c . "$tmp/login.log")" = 2 ] || fail "it did not sign in twice: $(cat "$tmp/login.log")"
while read -r login; do
  case "$login" in *'--web'*'--scopes workflow'*'input=none') ;; *) fail "gh was run to wait for Enter, or without the workflow scope: $login" ;; esac
done <"$tmp/login.log"
grep -q 'https://github.com/login/device' "$tmp/opened.log" || fail "the sign-in page was not opened: $(cat "$tmp/opened.log")"
phase 'answering no'
# Answering no stops with the message to run it again, after one try.
: >"$tmp/login.log"
: >"$tmp/never"
if as_friend "HANDS_ON_TTY='$tmp/no' HANDS_ON_STOP_AT=copy sh '$tmp/install.sh'" >"$tmp/refused.txt" 2>&1; then
  fail "it carried on after the friend said no to trying again: $(cat "$tmp/refused.txt")"
fi
grep -q 'signing in to GitHub did not finish' "$tmp/refused.txt" || fail "saying no did not stop with the reason: $(cat "$tmp/refused.txt")"
[ "$(grep -c . "$tmp/login.log")" = 1 ] || fail "after no it signed in again: $(cat "$tmp/login.log")"

phase 'the finish line'
# The finish line (shyden-labs/hands-on#137; Shyden, 2026-12-13: "make it celebratory", "better spacing", design D):
# a boxed banner, carry on as normal, the command that starts the AI, the page's own address, short spaced lines.
# HANDS_ON_ONLY=finish runs to the end of step 5, then only the ending, over a stand-in copy set up for Claude Code.
copy="$home/hands-on"
# A copy is a git repository: the install refuses a hands-on folder that is not one.
git init -q "$copy"
cp -R "${SRC:-/src}/game" "${SRC:-/src}/start.mjs" "$copy/"
printf '{"ai":"claude-code"}\n' >"$copy/choices.json"
[ "$user" = root ] || chown -R "$user" "$copy"
phase 'the fireworks finish'
# The fireworks finish (shyden-labs/hands-on#168; Shyden, 2026-12-13, design 4): stars above and below YOU'RE ALL SET!
# in bold white on green, the level-up fanfare (the terminal bell where no player is found), then the copy's repository
# opened at once and its page once it answers. A stand-in curl answers for the page, as GitHub does once it is published.
real_curl="$(command -v curl)"
# With $tmp/unpublished it answers as GitHub does before then (shyden-labs/hands-on#189).
printf '#!/bin/sh\ncase "$*" in *friend.github.io*) if [ -e %s/unpublished ]; then exit 22; fi; exit 0 ;; esac\nexec %s "$@"\n' "$tmp" "$real_curl" >"$bin/curl"
chmod 0755 "$bin/curl"
# A colour terminal, as a player's is: CI's own says TERM=dumb, where the finish rightly shows no colour.
as_friend "TERM=xterm-256color HANDS_ON_ONLY=finish sh '$tmp/install.sh'" >"$tmp/finish.txt" 2>&1 || fail "the ending failed: $(cat "$tmp/finish.txt")"
for want in '*   .    +    *    .   *    +   .    *   .   +    *' "YOU'RE ALL SET!" 'Hands-On is ready.' \
  'Keep working on your own projects as normal' '       claude' '       https://friend.github.io/hands-on/' \
  'Opening your repository and your page in your browser.' \
  'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml' \
  'Updates come by themselves once a day (on by default).' 'In your hands-on folder, run:' \
  '       gh workflow run follow-releases       (update now)' \
  '       gh workflow disable follow-releases   (turn updates off)' \
  '       gh workflow enable follow-releases    (turn them on again)' \
  'Or use the Actions tab of your hands-on repository on GitHub.' \
  'https://github.com/shyden-labs/hands-on/blob/main/docs/using.md'; do
  grep -qF -- "$want" "$tmp/finish.txt" || fail "the ending does not show $want: $(cat "$tmp/finish.txt")"
done
phase 'the success screen comes last'
# The success screen comes last (shyden-labs/hands-on#189; Shyden, 2026-12-13): the page published and opened first;
# after the fireworks only carry on as normal and the command that starts the AI, then the pre-release line and bug link.
opened_at="$(grep -nF 'Opening your repository and your page in your browser.' "$tmp/finish.txt" | head -n 1 | cut -d: -f1)"
banner_at="$(grep -nF "YOU'RE ALL SET!" "$tmp/finish.txt" | head -n 1 | cut -d: -f1)"
[ "${opened_at:-0}" -gt 0 ] && [ "${opened_at:-0}" -lt "${banner_at:-0}" ] ||
  fail "the page was not opened before the success screen: $(cat "$tmp/finish.txt")"
after="$(sed -n "$((${banner_at:-0} + 1)),\$p" "$tmp/finish.txt")"
for gone in 'friend.github.io' 'Opening your' 'Your repository on GitHub' 'Updates come' 'gh workflow' 'docs/using.md'; do
  case "$after" in *"$gone"*) fail "after the success screen it still shows $gone: $after" ;; esac
done
for want in 'Keep working on your own projects as normal' '       claude' 'issues/new?template=bug.yml'; do
  case "$after" in *"$want"*) ;; *) fail "after the success screen it does not show $want: $after" ;; esac
done
case "$after" in *'       claude'*'issues/new?template=bug.yml'*) ;; *) fail "the bug link does not come last: $after" ;; esac
phase 'a page not yet published'
# A page GitHub has not published within the wait: no success screen; it says so, gives the address and what to do, and
# ends in failure (shyden-labs/hands-on#189).
: >"$tmp/unpublished"
if as_friend "HANDS_ON_PAGE_WAIT=0 HANDS_ON_ONLY=finish sh '$tmp/install.sh'" >"$tmp/unpublished.txt" 2>&1; then
  fail "a page not yet published ended in success: $(cat "$tmp/unpublished.txt")"
fi
rm "$tmp/unpublished"
if grep -qF "YOU'RE ALL SET!" "$tmp/unpublished.txt"; then fail "a page not yet published showed the success screen: $(cat "$tmp/unpublished.txt")"; fi
for want in 'not published yet' 'https://friend.github.io/hands-on/' 'Settings, Pages'; do
  grep -qF -- "$want" "$tmp/unpublished.txt" || fail "a page not yet published did not show $want: $(cat "$tmp/unpublished.txt")"
done
grep -q "$(printf '\033')\\[1;97;42m" "$tmp/finish.txt" || fail "the ending is not in bold white on green: $(cat "$tmp/finish.txt")"
grep -q "$(printf '\007')" "$tmp/finish.txt" || fail 'the ending made no sound: the bell, where no player is found'
grep -qF 'https://github.com/friend/hands-on' "$tmp/opened.log" || fail "the repository was not opened: $(cat "$tmp/opened.log")"
grep -qF 'https://friend.github.io/hands-on/' "$tmp/opened.log" || fail "the page was not opened: $(cat "$tmp/opened.log")"
# Widths are counted without the colour codes, which take no room on the screen.
ending="$(sed -n '/\*   \.    +/,$p' "$tmp/finish.txt" | sed "s/$(printf '\033')\[[0-9;]*m//g" | tr -d "$(printf '\007')")"
[ -z "$(printf '%s\n' "$ending" | awk 'length > 80')" ] || fail "a line of the ending is wider than 80 columns: $ending"
# Each block after the fireworks is set apart by a blank line: carry on, the start command, the pre-release line.
for block in 'Keep working on your own projects as normal' 'To start, open a new terminal window' '---------'; do
  printf '%s\n' "$ending" | awk -v want="$block" 'index($0, want) { found = 1; spaced = (previous == ""); exit } { previous = $0 } END { exit !(found && spaced) }' ||
    fail "the block $block is not set apart by a blank line: $ending"
done
phase 'a page whose address cannot be read'
# A page whose address cannot be read is pointed to, and the ending still finishes.
: >"$tmp/no-pages"
as_friend "HANDS_ON_ONLY=finish sh '$tmp/install.sh'" >"$tmp/nopage.txt" 2>&1 || fail "the ending failed without the page: $(cat "$tmp/nopage.txt")"
grep -qF 'Settings, Pages' "$tmp/nopage.txt" || fail "without the page's address it did not say where to find it: $(cat "$tmp/nopage.txt")"
rm -r "$copy" "$tmp/no-pages"
rm "$bin/gh" "$bin/open" "$bin/xdg-open" "$bin/curl" "$tmp/never"
mv "$bin/gh.real" "$bin/gh"
phase 'a copy made earlier is updated'
# A copy made earlier is brought up to the newest release before its setup runs (shyden-labs/hands-on#138). Its
# GitHub repository is a bare one here, and a stand-in gh answers for it: the original's newest release is v0.4.0 and
# the copy's own v0.1.0; the update's pull request is open on the first look and merged on the next, when the stand-in
# moves the bare repository's main to it, as GitHub's merge would. HANDS_ON_NEWEST gives the code under test as the
# newest release's, and HANDS_ON_STOP_AT=setup stops before the setup, which asks questions.
copy="$home/hands-on"
origin="$tmp/friend-hands-on.git"
git init -q --bare "$origin"
git --git-dir="$origin" symbolic-ref HEAD refs/heads/main
git init -q "$copy"
git -C "$copy" symbolic-ref HEAD refs/heads/main
git -C "$copy" remote add origin "$origin"
mkdir -p "$copy/.github"
printf 'An old copy\n' >"$copy/README.md"
printf '/choices.json\n' >"$copy/.gitignore"
printf "  - package-ecosystem: 'npm'\n    open-pull-requests-limit: 10\n" >"$copy/.github/dependabot.yml"
git -C "$copy" add -A
git -C "$copy" -c user.name=Friend -c user.email=friend@example.com commit -q -m 'An old copy'
git -C "$copy" push -q --set-upstream origin main
# Left on an update branch never pushed, as an earlier run that stopped leaves it (shyden-labs/hands-on#160).
git -C "$copy" switch -q -c update/v0.4.0
printf '{"ai":"claude-code"}\n' >"$copy/choices.json"
[ "$user" = root ] || chown -R "$user" "$copy" "$origin"
# The checks read the copy as this script's user, which may not own it: git refuses that unless told it is safe.
look() { git -c safe.directory="$copy" -C "$copy" "$@"; }
mv "$bin/gh" "$bin/gh.real"
# Each line it answers is one the real gh was measured to accept, 2026-12-13 (shyden-labs/hands-on#161): a field
# gh does not have fails here as it fails for a player, by going to the real gh.
cat >"$bin/gh" <<EOF
#!/bin/sh
echo "gh \$*" >>$tmp/gh.log
case "\$*" in
  'auth status'* | 'auth setup-git'*) exit 0 ;;
  'release view --repo shyden-labs/hands-on --json tagName --jq .tagName') echo v0.4.0 ;;
  'release view --json tagName --jq .tagName')
    if [ -e $tmp/copy-newest ]; then echo v0.4.0; else echo v0.1.0; fi ;;
  'pr list --head update/v0.4.0 --state all --json number,state,isCrossRepository') echo '[]' ;;
  'api repos/{owner}/{repo} --jq .allow_auto_merge') echo true ;;
  'pr create --head update/v0.4.0 --title chore: update to v0.4.0 (Refs shyden-labs/hands-on#66) --body '*) echo https://github.com/friend/hands-on/pull/1 ;;
  'pr merge 1 --match-head-commit '*' --auto --squash') exit 0 ;;
  'pr view 1 --json url --jq .url') echo https://github.com/friend/hands-on/pull/1 ;;
  'pr view 1 --json state --jq .state')
    if [ -e $tmp/never-merges ] || [ ! -e $tmp/looked ]; then : >$tmp/looked; echo OPEN; exit 0; fi
    git --git-dir=$origin update-ref refs/heads/main refs/heads/update/v0.4.0
    echo MERGED ;;
  *) exec "$bin/gh.real" "\$@" ;;
esac
EOF
chmod 0755 "$bin/gh"
: >"$tmp/gh.log"
chmod 0666 "$tmp/gh.log"
bring="HANDS_ON_TTY='$tmp/yes' HANDS_ON_STOP_AT=setup HANDS_ON_NEWEST='${SRC:-/src}'"
as_friend "$bring sh '$tmp/install.sh'" >"$tmp/brought.txt" 2>&1 || fail "the install over an older copy failed: $(cat "$tmp/brought.txt")"
for want in 'Your copy is on v0.1.0; the newest is v0.4.0. Updating it first.' "Waiting for your copy's checks" 'Watch them at https://github.com/friend/hands-on/pull/1/checks' \
  'Your copy is now on v0.4.0.' 'Stopped before setting up your copy, as asked.'; do
  grep -qF -- "$want" "$tmp/brought.txt" || fail "the install over an older copy did not say $want: $(cat "$tmp/brought.txt")"
done
grep -qE 'gh pr merge 1 --match-head-commit [0-9a-f]{40} --auto --squash' "$tmp/gh.log" || fail "the update was not set to merge itself: $(cat "$tmp/gh.log")"
[ "$(look log -1 --format=%s)" = 'chore: update to v0.4.0 (Refs shyden-labs/hands-on#66)' ] ||
  fail "the copy's main is not the update: $(look log -1 --format=%s)"
[ "$(look rev-parse --abbrev-ref HEAD)" = main ] || fail 'the copy was left off its main'
# Only Hands-On's own lines, and no update branch left behind once it merged (shyden-labs/hands-on#209).
if grep -nE "^(Switched to|From |To |remote:| \* (tag|\[new branch\])|Already on|Your branch)" "$tmp/brought.txt"; then
  fail "the update printed git's own lines: $(cat "$tmp/brought.txt")"
fi
[ -z "$(look branch --list 'update/*')" ] || fail "the merged update's branch was left in the copy: $(look branch --list 'update/*')"
[ -f "$copy/setup.mjs" ] || fail "the copy does not hold the newest release's files"
grep -q 'open-pull-requests-limit: 0' "$copy/.github/dependabot.yml" || fail "the copy's Dependabot version updates were not kept off"
[ "$(cat "$copy/choices.json")" = '{"ai":"claude-code"}' ] || fail "the player's settings were not kept"
phase 'already on the newest release'
# Already on the newest release: nothing is opened, and it goes straight on.
: >"$tmp/copy-newest"
: >"$tmp/gh.log"
as_friend "$bring sh '$tmp/install.sh'" >"$tmp/newest.txt" 2>&1 || fail "the install over a new copy failed: $(cat "$tmp/newest.txt")"
grep -qF 'Your copy is on the newest version, v0.4.0.' "$tmp/newest.txt" || fail "a new copy was not said to be new: $(cat "$tmp/newest.txt")"
if grep -q 'gh pr' "$tmp/gh.log"; then fail "a new copy was updated again: $(cat "$tmp/gh.log")"; fi
phase 'an update that never merges'
# An update that never merges stops the install, naming the update, before the setup runs old code.
rm "$tmp/copy-newest"
: >"$tmp/never-merges"
if as_friend "HANDS_ON_UPDATE_WAIT=10 $bring sh '$tmp/install.sh'" >"$tmp/stuck.txt" 2>&1; then
  fail "the install carried on with an update that did not merge: $(cat "$tmp/stuck.txt")"
fi
for want in "Your copy's update has not merged yet: https://github.com/friend/hands-on/pull/1" \
  'your copy could not be brought up to the newest version'; do
  grep -qF -- "$want" "$tmp/stuck.txt" || fail "a stuck update did not say $want: $(cat "$tmp/stuck.txt")"
done
if grep -q 'Setting up your copy' "$tmp/stuck.txt"; then fail 'the setup ran after the update failed'; fi
[ "$(look rev-parse --abbrev-ref HEAD)" = main ] || fail 'a stuck update left the copy off its main'
rm -rf "$copy" "$origin" "$tmp/never-merges" "$tmp/looked"
rm "$bin/gh"
mv "$bin/gh.real" "$bin/gh"

if [ "$via" = atomic ]; then
  [ ! -s /tmp/refused.log ] || fail "the install ran a system package tool on a read-only system: $(cat /tmp/refused.log)"
  # Without git, it still runs no dnf, and says in plain words what to type instead.
  rpm -e --nodeps git-core >/dev/null 2>&1 || fail 'git could not be taken away to try it'
  if as_friend "HANDS_ON_STOP_AT=sign-in sh '$tmp/install.sh'" >"$tmp/nogit.txt" 2>&1; then
    fail 'it carried on without git'
  fi
  [ ! -s /tmp/refused.log ] || fail "without git it ran a system package tool: $(cat /tmp/refused.log)"
  grep -q 'brew install git' "$tmp/nogit.txt" || fail "it did not say how to get git: $(cat "$tmp/nogit.txt")"
fi
echo "Proven on this system, run as $via."
