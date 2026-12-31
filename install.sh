#!/bin/sh
# Hands-On's install command for macOS and Linux (shyden-labs/hands-on#67). Paste into a terminal:
#   curl -fsSL https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh
# Step-by-step help: https://github.com/shyden-labs/hands-on/blob/main/docs/install.md
#
# It puts Node and GitHub's gh tool in ~/.hands-on (no admin password), git from the system, then signs in to
# GitHub, makes the person's own copy of Hands-On in ~/hands-on and runs its setup. Run it again at any time:
# whatever is already done is kept.
#
# HANDS_ON_NODE_DIST: where Node is downloaded from (a mirror of nodejs.org/dist), like nvm's NVM_NODEJS_ORG_MIRROR.
# HANDS_ON_STOP_AT=sign-in: stop before signing in to GitHub; =copy: stop after it; =setup: stop before the setup
# (the automatic checks use them). HANDS_ON_NEWEST: a folder holding the newest release's code, used instead of
# downloading it (the automatic checks give the code under test).
# HANDS_ON_REPO: the copy's repository and folder name (hands-on when unset), for a second copy beside the first.
# HANDS_ON_PAGE_WAIT: seconds the finish waits for GitHub to publish the copy's page (3 minutes; the checks use 0).
# HANDS_ON_ONLY=finish: after step 5, show only the ending (the automatic checks use it).
# HANDS_ON_TTY: where the answers are typed (the terminal); the automatic checks give a file of answers.
set -eu

NODE_VERSION=26.15.1
TEMPLATE=shyden-labs/hands-on
# The release this script is attached to, stamped by scripts/stamp-version.sh when the release is made; empty when it
# is run from the repository (shyden-labs/hands-on#156).
VERSION=''
# The bug form, with the version and the system filled in (only the form's text fields take a value from the link).
case "$(uname -s)" in
  Darwin) SYSTEM=macOS ;;
  *) SYSTEM=Linux ;;
esac
BUG="https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml${VERSION:+&version=$VERSION}&system-version=$SYSTEM"
TOOLS="$HOME/.hands-on"
# The copy's repository and folder name (shyden-labs/hands-on#336): HANDS_ON_REPO lets a second copy sit beside the first.
COPY_NAME="${HANDS_ON_REPO:-hands-on}"
COPY="$HOME/$COPY_NAME"
STEPS=9
TTY="${HANDS_ON_TTY:-/dev/tty}"
step=0
work=''
AGAIN='Check the internet connection, then run this again.'

say() { printf '%s\n' "$*"; }

next() {
  step=$((step + 1))
  say ''
  say "Step $step of $STEPS: $*"
}

# Opens a page in the browser, where there is one; the page's address is shown too, for when there is none.
open_page() {
  case "$(uname -s)" in
    Darwin) open "$1" >/dev/null 2>&1 || : ;;
    *) if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1 || :; fi ;;
  esac
}

# The finish line (shyden-labs/hands-on#137; Shyden chose design D, 2026-12-13): short blocks spaced apart, plain
# ASCII, nothing wider than 80 columns. The success screen comes last, once the page is published and opened
# (shyden-labs/hands-on#189; Shyden, 2026-12-13): first the page (read from GitHub, REST API, GET
# /repos/{owner}/{repo}/pages), updates and the user guide; then the fireworks; after them only carry on as normal, the
# command that starts the AI chosen (shyden-labs/hands-on#125), and the pre-release line with the bug link.
finish() {
  start="$(limited 'start.mjs' 60 node "$COPY/start.mjs" 2>/dev/null)" || start=''
  page="$(cd "$COPY" 2>/dev/null && limited 'gh api pages' 60 gh api 'repos/{owner}/{repo}/pages' --jq .html_url 2>/dev/null)" || page=''
  repo="$(cd "$COPY" 2>/dev/null && limited 'gh repo view' 60 gh repo view --json url --jq .url 2>/dev/null)" || repo=''
  say ''
  if [ -n "$page" ]; then
    say '   Your progress shows on your page:'
    say ''
    say "       $page"
  else
    say '   Your progress shows on your page. Its address'
    say "   is under Settings, Pages, in your $COPY_NAME"
    say '   repository on GitHub.'
  fi
  say ''
  say '   Updates come by themselves once a day (on by default).'
  say "   In your $COPY_NAME folder, run:"
  say ''
  say '       gh workflow run follow-releases       (update now)'
  say '       gh workflow disable follow-releases   (turn updates off)'
  say '       gh workflow enable follow-releases    (turn them on again)'
  say ''
  say "   Or use the Actions tab of your $COPY_NAME repository on GitHub."
  say '   Everything else you can change is in the user guide:'
  say ''
  say '       https://github.com/shyden-labs/hands-on/blob/main/docs/using.md'
  say ''
  if ! open_copy "$repo" "$page"; then
    fail "your page is not published yet, after waiting ${HANDS_ON_PAGE_WAIT:-180} s." \
      "Your copy is set up. Your page shows at $page within a few minutes; if it does not, look under Settings, Pages, in your $COPY_NAME repository on GitHub."
  fi
  # Design 4, fireworks, in bold white on green (Shyden, 2026-12-13, shyden-labs/hands-on#168); no colour with NO_COLOR
  # (no-color.org) or TERM=dumb. Each row is padded so the green makes one block.
  green='' plain=''
  if [ -z "${NO_COLOR:-}" ] && [ "${TERM:-}" != dumb ]; then
    green="$(printf '\033[1;97;42m')" plain="$(printf '\033[0m')"
  fi
  s1='  *   .    +    *    .   *    +   .    *   .   +    *'
  s2=' .   +   *   .    *   +    .   *    +   *   .   +'
  s3='  +   *   .   *    +   .   *    .   +    *   .   *'
  say ''
  for row in '' "$s1" "$s2" "$s3" '' "          YOU'RE ALL SET!   Hands-On is ready." '' "$s3" "$s2" "$s1" ''; do
    printf '   %s%-56s%s\n' "$green" "$row" "$plain"
  done
  fanfare
  say ''
  say '   Keep working on your own projects as normal:'
  say '   every piece you write with your AI counts.'
  say ''
  if [ -n "$start" ]; then
    say '   To start, open a new terminal window and run:'
    say ''
    say "       $start"
  else
    say '   To start, open a new terminal window and start'
    say '   your coding AI in your project.'
  fi
  say ''
  say '   ---------------------------------------------'
  say '   Pre-release: if something goes wrong, please'
  say '   report it, with screenshots or a video, at'
  say '   https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml'
  say ''
}

# The level-up fanfare Shyden chose (shyden-labs/hands-on#168), from the copy's sounds/success.wav: afplay on a Mac,
# paplay or aplay on Linux, else the terminal bell once. Never with Hands-On's sound off in the copy's choices.json.
fanfare() {
  if grep -q '"sound": *false' "$COPY/choices.json" 2>/dev/null; then return 0; fi
  sound="$COPY/sounds/success.wav"
  if [ -f "$sound" ]; then
    case "$(uname -s)" in
      Darwin) afplay "$sound" 2>/dev/null && return 0 ;;
      *)
        paplay "$sound" 2>/dev/null && return 0
        aplay -q "$sound" 2>/dev/null && return 0
        ;;
    esac
  fi
  printf '\a'
}

# The new copy's repository, opened at once, and its page once GitHub has published it, which takes a minute or two
# for a new site: looked at every 10 s, up to HANDS_ON_PAGE_WAIT seconds (3 minutes), then left at its address.
open_copy() {
  repo="$1" page="$2"
  # Its address in words too, for a computer with no browser to open it in.
  [ -z "$repo" ] || { say '   Your repository on GitHub:'; say ''; say "       $repo"; say ''; }
  if [ -z "$page" ]; then
    [ -z "$repo" ] || { say '   Opening your repository in your browser.'; open_page "$repo"; }
    return 0
  fi
  wait="${HANDS_ON_PAGE_WAIT:-180}" waited=0
  until web -fsI -o /dev/null "$page" 2>/dev/null; do
    if [ "$waited" -ge "$wait" ]; then
      [ -z "$repo" ] || { say '   Opening your repository in your browser.'; open_page "$repo"; }
      return 1
    fi
    [ "$waited" -gt 0 ] || say '   Waiting for GitHub to publish your page (this takes a minute or two)...'
    sleep 10
    waited=$((waited + 10))
  done
  say '   Opening your repository and your page in your browser.'
  [ -z "$repo" ] || open_page "$repo"
  open_page "$page"
}

# Every failure says what went wrong and what to do next, then stops.
fail() {
  reason="$1"
  then_do="$2"
  # A call stopped at its limit is the reason, wherever the install noticed it.
  if [ -n "$work" ] && [ -s "$work/stopped" ]; then
    reason="$(cat "$work/stopped")"
    then_do="$STOPPED_NEXT"
  fi
  say ''
  say "That did not work: $reason"
  say "$then_do"
  exit 1
}

cleanup() { if [ -n "$work" ]; then rm -rf "$work"; fi; }
trap cleanup EXIT

# A fetch that fails for a moment is tried again within its step, 5 s then 15 s apart, each failure named, and fails at
# the third (shyden-labs/hands-on#205; industry standard: retries with backoff for transient network failures). Its
# notes go to the error stream, so a fetch read inside $( ) keeps them on screen.
again() {
  what="$1"
  shift
  try=1
  for pause in 5 15 ''; do
    if "$@"; then return 0; fi
    [ -n "$pause" ] || return 1
    printf '%s did not work (try %s of 3); trying again in %s s.\n' "$what" "$try" "$pause" >&2
    sleep "$pause"
    try=$((try + 1))
  done
}

# Every download stops when its connection stalls (shyden-labs/hands-on#267): curl has no read time limit of its own,
# so one that stops sending would hold the install for ever. Under 1000 bytes a second for 30 s, or no connection
# in 30 s, stops it, as dnf's own minrate and timeout do; wget's --timeout is its time with no data. wget tries 20
# times by itself, so once here: again() does the trying again, naming each failure.
web() {
  curl --connect-timeout 30 --speed-limit 1000 --speed-time 30 "$@"
}
web_wget() {
  wget --timeout=30 --tries=1 "$@"
}

# Where GitHub sends gh's "latest" link: the newest release, with no API call, so no API limit.
gh_latest() {
  if command -v curl >/dev/null 2>&1; then
    web --fail --silent --show-error --head --output /dev/null --write-out '%{redirect_url}' https://github.com/cli/cli/releases/latest
  else
    web_wget --max-redirect=0 --server-response --spider https://github.com/cli/cli/releases/latest 2>&1 | sed -n 's/^ *[Ll]ocation: *//p' | tr -d '\r' | grep .
  fi
}

# --- Time limits ------------------------------------------------------------------------------------------------
# Every tool call stops at a stated limit, naming itself, its limit and what was still running, and nothing it started
# is left running (shyden-labs/hands-on#198, as install.ps1 does for #196). The call runs in the foreground, as it
# would without a limit, so the terminal, its input and Ctrl+C are unchanged; a watcher stops it past its limit.
STOPPED_NEXT='Run this again. If it stops here again, please report it at the link above.'

# The process ids whose parent is $1: Linux's /proc, or ps where there is none (a Mac).
children() {
  if [ -d /proc/1 ]; then
    for stat in /proc/[0-9]*/stat; do
      rest="$(sed 's/.*) //' "$stat" 2>/dev/null)" || continue
      rest="${rest#* }"
      if [ "${rest%% *}" = "$1" ]; then
        stat="${stat#/proc/}"
        printf '%s\n' "${stat%/stat}"
      fi
    done
  else
    ps -A -o pid= -o ppid= | while read -r pid parent; do
      if [ "$parent" = "$1" ]; then printf '%s\n' "$pid"; fi
    done
  fi
}

# A process and everything it started.
tree() {
  printf '%s\n' "$1"
  for child in $(children "$1"); do tree "$child"; done
}

# A process's program name.
name_of() {
  if [ -r "/proc/$1/comm" ]; then name="$(cat "/proc/$1/comm")" || name=''; else name="$(ps -o comm= -p "$1")" || name=''; fi
  printf '%s\n' "${name##*/}"
}

# limited '<name>' <seconds> <command> [arguments]: runs the command, stopped past the limit.
limited() {
  call_name="$1"
  call_limit="$2"
  shift 2
  pidfile="$(mktemp "$work/call.XXXXXX")"
  (
    sleep "$call_limit"
    call="$(cat "$pidfile")" || exit 0
    if [ -n "$call" ] && kill -0 "$call" 2>/dev/null; then
      pids="$(tree "$call")"
      names=''
      for pid in $pids; do names="${names:+$names, }$(name_of "$pid")"; done
      printf '%s did not finish within %s s, so it was stopped. Still running: %s.\n' "$call_name" "$call_limit" "$names" >"$work/stopped"
      # shellcheck disable=SC2086 # one process id a word
      kill -TERM $pids 2>/dev/null || :
      sleep 1
      # shellcheck disable=SC2086
      kill -KILL $pids 2>/dev/null || :
    fi
  ) >/dev/null 2>&1 &
  watcher=$!
  code=0
  # The call keeps the process id that wrote itself down, so the watcher stops the call itself.
  # shellcheck disable=SC2016 # expanded by the inner shell
  sh -c 'printf "%s\n" "$$" >"$1"; shift; exec "$@"' limited "$pidfile" "$@" || code=$?
  # shellcheck disable=SC2046 # one process id a word
  kill $(tree "$watcher") 2>/dev/null || :
  rm -f "$pidfile"
  if [ -s "$work/stopped" ]; then
    # Inside $( ) only the install itself can say it and stop: it is told to.
    kill -TERM $$ 2>/dev/null || :
    fail '' ''
  fi
  return "$code"
}
trap 'fail "" ""' TERM

download() {
  again "The download of $1" fetch "$@"
}

fetch() {
  url="$1"
  into="$2"
  if command -v curl >/dev/null 2>&1; then
    web --fail --silent --show-error --location --output "$into" "$url"
  elif command -v wget >/dev/null 2>&1; then
    web_wget --quiet --output-document="$into" "$url"
  else
    fail 'this computer has neither curl nor wget, the programs that download files.' \
      'Install curl with your system'"'"'s software centre, then run this again.'
  fi
}

sha256() {
  hashed="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$hashed" | cut -d ' ' -f 1
  else
    shasum -a 256 "$hashed" | cut -d ' ' -f 1
  fi
}

# Checks a download against the line for it in a published checksum list; a mismatch is deleted, never used.
check() {
  downloaded="$1"
  name="$2"
  sums="$3"
  expected="$(grep " \*\{0,1\}$name\$" "$sums" | cut -d ' ' -f 1 | head -n 1)"
  if [ -z "$expected" ] || [ "$(sha256 "$downloaded")" != "$expected" ]; then
    rm -f "$downloaded"
    fail "the download of $name did not match its published checksum, so it was not used." \
      "$AGAIN If it happens again, the download site may be having trouble: try again later."
  fi
}

# Runs a command as administrator, the way this system allows.
as_admin() {
  if [ "$(id -u)" = 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    say 'Your computer may ask for your password now. Type it (nothing shows while you type) and press Enter.'
    sudo "$@"
  elif command -v doas >/dev/null 2>&1; then
    say 'Your computer may ask for your password now. Type it (nothing shows while you type) and press Enter.'
    doas "$@"
  else
    fail 'installing git needs an administrator, and this account cannot become one.' \
      'Ask the person who looks after this computer to install git, then run this again.'
  fi
}

# --- 1. What will happen --------------------------------------------------------------------------------------
next 'Getting ready'
if [ -n "$VERSION" ]; then say "This is Hands-On $VERSION."; else say 'This is Hands-On from outside a release.'; fi
# GitHub takes letters, digits, '.', '-' and '_' in a repository name, up to 100 of them, and never '.' or '..'.
case "$COPY_NAME" in
  ''|.|..|*[!A-Za-z0-9._-]*) fail "HANDS_ON_REPO is not a name GitHub takes: '$COPY_NAME'." 'Use letters, digits, dots, dashes and underscores only, or leave it unset.' ;;
esac
[ ${#COPY_NAME} -le 100 ] || fail "HANDS_ON_REPO is longer than GitHub's 100 characters: '$COPY_NAME'." 'Choose a shorter name, or leave it unset.'

say 'This installs Hands-On. It puts Node and GitHub'"'"'s gh tool in the folder .hands-on in your home folder,'
say "installs git if this computer has none, signs you in to GitHub, and makes your own copy in $COPY_NAME."
say 'Hands-On is a pre-release, so there may be bugs. Please report any, with screenshots or a video, at'
say "$BUG"
if [ -e "$COPY" ] && [ ! -d "$COPY/.git" ]; then
  fail "$COPY already exists and is not a copy of Hands-On, so nothing was put in it." \
    'Move or rename that folder, then run this again.'
fi
case "$(uname -s)" in
  Darwin) system=darwin ;;
  Linux) system=linux ;;
  *) fail "this command is for macOS and Linux, and this computer runs $(uname -s)." \
    'On Windows, use the Windows command in the instructions instead.' ;;
esac
case "$(uname -m)" in
  x86_64 | amd64) arch=x64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) fail "this computer's processor ($(uname -m)) is not one Node is made for." \
    'Hands-On needs a 64-bit Intel, AMD or ARM computer.' ;;
esac
work="$(mktemp -d)"

# --- 2. Node --------------------------------------------------------------------------------------------------
next "Installing Node $NODE_VERSION"
if [ "$(cat "$TOOLS/node/.hands-on-version" 2>/dev/null)" = "$NODE_VERSION" ]; then
  say "Node $NODE_VERSION is already installed."
else
  file="node-v$NODE_VERSION-$system-$arch"
  dist="${HANDS_ON_NODE_DIST:-https://nodejs.org/dist}"
  # Alpine and other musl systems cannot run the usual build: Node's unofficial builds make one for them.
  if [ "$system" = linux ] && ldd --version 2>&1 | grep -qi musl; then
    file="$file-musl"
    dist="${HANDS_ON_NODE_DIST:-https://unofficial-builds.nodejs.org/download/release}"
  fi
  download "$dist/v$NODE_VERSION/SHASUMS256.txt" "$work/node-sums.txt" ||
    fail "Node's checksum list could not be downloaded from $dist." "$AGAIN"
  download "$dist/v$NODE_VERSION/$file.tar.gz" "$work/$file.tar.gz" ||
    fail "Node could not be downloaded from $dist." "$AGAIN"
  check "$work/$file.tar.gz" "$file.tar.gz" "$work/node-sums.txt"
  tar -xzf "$work/$file.tar.gz" -C "$work"
  mkdir -p "$TOOLS"
  rm -rf "$TOOLS/node"
  mv "$work/$file" "$TOOLS/node"
  echo "$NODE_VERSION" >"$TOOLS/node/.hands-on-version"
  say "Node $NODE_VERSION is installed."
fi

# --- 3. GitHub's gh tool --------------------------------------------------------------------------------------
next "Installing GitHub's gh tool"
if [ -x "$TOOLS/gh/bin/gh" ]; then
  say 'gh is already installed.'
else
  # The newest release, from where GitHub sends its "latest" link; no API call, so no API limit.
  latest="$(again "Finding gh's newest version" gh_latest)" || latest=''
  version="${latest##*/v}"
  case "$version" in
    [0-9]*.[0-9]*.[0-9]*) ;;
    *) fail 'the newest version of gh could not be found on GitHub.' "$AGAIN" ;;
  esac
  case "$system" in
    darwin) file="gh_${version}_macOS_$(if [ "$arch" = x64 ]; then echo amd64; else echo arm64; fi).zip" ;;
    *) file="gh_${version}_linux_$(if [ "$arch" = x64 ]; then echo amd64; else echo arm64; fi).tar.gz" ;;
  esac
  base="https://github.com/cli/cli/releases/download/v$version"
  download "$base/gh_${version}_checksums.txt" "$work/gh-sums.txt" ||
    fail "gh's checksum list could not be downloaded." "$AGAIN"
  download "$base/$file" "$work/$file" || fail 'gh could not be downloaded.' "$AGAIN"
  check "$work/$file" "$file" "$work/gh-sums.txt"
  case "$file" in
    *.zip)
      (cd "$work" && unzip -q "$file")
      folder="${file%.zip}"
      ;;
    *)
      tar -xzf "$work/$file" -C "$work"
      folder="${file%.tar.gz}"
      ;;
  esac
  mkdir -p "$TOOLS"
  rm -rf "$TOOLS/gh"
  mv "$work/$folder" "$TOOLS/gh"
  say "gh $version is installed."
fi

# --- 4. git ---------------------------------------------------------------------------------------------------
next 'Checking for git and what Node needs'
if [ "$system" = darwin ]; then
  if xcode-select -p >/dev/null 2>&1; then
    say 'git is already installed.'
  else
    say "A window from Apple will open, asking to install the command line developer tools. Press Install,"
    say 'then Agree. It can take several minutes; this waits for it.'
    xcode-select --install >/dev/null 2>&1 || true
    waited=0
    until xcode-select -p >/dev/null 2>&1; do
      if [ "$waited" -ge 3600 ]; then
        fail "Apple's developer tools were not installed within an hour." \
          'Open the Terminal again, run: xcode-select --install, finish it, then run this again.'
      fi
      sleep 10
      waited=$((waited + 10))
    done
    say 'git is installed.'
  fi
else
  # Node's official Linux build needs a few system libraries that a minimal system may lack: libatomic on most,
  # the C++ runtime on musl systems such as Alpine. They come from the system, with git.
  if command -v apt-get >/dev/null 2>&1; then
    manager=apt-get libraries='libatomic1'
  elif command -v dnf >/dev/null 2>&1; then
    manager=dnf libraries='libatomic'
  elif command -v yum >/dev/null 2>&1; then
    manager=yum libraries='libatomic'
  elif command -v pacman >/dev/null 2>&1; then
    manager=pacman libraries='gcc-libs'
  elif command -v apk >/dev/null 2>&1; then
    manager=apk libraries='libstdc++ libgcc'
  elif command -v zypper >/dev/null 2>&1; then
    manager=zypper libraries='libatomic1'
  else
    manager='' libraries=''
  fi
  wanted=''
  if command -v git >/dev/null 2>&1; then say 'git is already installed.'; else wanted='git'; fi
  if "$TOOLS/node/bin/node" --version >/dev/null 2>&1; then
    say 'Node already has what it needs.'
  else
    wanted="$wanted $libraries"
  fi
  if [ -n "${wanted# }" ]; then
    # Bazzite and other Fedora Atomic systems (shyden-labs/hands-on#106) have a read-only system that refuses dnf.
    # Measured on Bazzite's image, 2026-12-13: git and Node's libraries come with it, so this is rare. Their own way
    # to add a command-line tool is Homebrew, which they include (docs.bazzite.gg); nothing is installed here.
    if [ -e /run/ostree-booted ]; then
      case "$wanted" in
        *git*)
          fail "this computer has no git, and its system can't be changed the usual way (Bazzite and other Fedora Atomic systems)." \
            'Open a terminal, type: brew install git   and press Enter. When it finishes, run this again.'
          ;;
        *)
          fail "Node needs a system library this computer lacks, and its system can't be changed the usual way (Bazzite and other Fedora Atomic systems)." \
            'Report it on the Hands-On page, naming your system, so it can be fixed.'
          ;;
      esac
    fi
    if [ -z "$manager" ]; then
      fail "this computer needs more software (git, or a library Node needs), and has no package manager this command knows." \
        'Install git and libatomic with your system'"'"'s software centre, then run this again.'
    fi
    say "Installing:${wanted}."
    if [ "$manager" = apt-get ]; then as_admin apt-get update -qq; fi
    if [ "$manager" = pacman ]; then as_admin pacman -Sy --noconfirm --quiet; fi
    for package in $wanted; do
      case "$manager" in
        apt-get) as_admin apt-get install -y -qq "$package" ;;
        dnf | yum) as_admin "$manager" install -y -q "$package" ;;
        pacman) as_admin pacman -S --needed --noconfirm --quiet "$package" ;;
        apk) as_admin apk add -q "$package" ;;
        *) as_admin zypper --non-interactive --quiet install "$package" ;;
      esac
    done
    command -v git >/dev/null 2>&1 || fail 'git did not install.' 'Install git with your system'"'"'s software centre, then run this again.'
    "$TOOLS/node/bin/node" --version >/dev/null 2>&1 ||
      fail 'Node was installed but cannot start on this computer.' 'Report it on the Hands-On page, naming your Linux, so it can be fixed.'
    say 'git and Node are ready.'
  fi
fi

# --- 5. Finding them in every new terminal --------------------------------------------------------------------
next 'Making them easy to find'
line="export PATH=\"\$HOME/.hands-on/node/bin:\$HOME/.hands-on/gh/bin:\$PATH\" # added by hands-on"
added=''
for profile in "$HOME/.profile" "$HOME/.bash_profile" "$HOME/.bashrc" "$HOME/.zshrc"; do
  case "$profile" in
    */.profile) ;;
    */.zshrc) if [ "$system" != darwin ] && [ ! -e "$profile" ]; then continue; fi ;;
    *) if [ ! -e "$profile" ]; then continue; fi ;;
  esac
  if ! grep -qF '# added by hands-on' "$profile" 2>/dev/null; then
    printf '\n%s\n' "$line" >>"$profile"
    added=yes
  fi
done
PATH="$TOOLS/node/bin:$TOOLS/gh/bin:$PATH"
export PATH
if [ -n "$added" ]; then say 'New terminals will find Node and gh.'; else say 'New terminals already find Node and gh.'; fi
node_found="$(limited 'node --version' 60 node --version)"
npm_found="$(limited 'npm --version' 60 npm --version)"
gh_found="$(limited 'gh --version' 60 gh --version | head -n 1)"
git_found="$(limited 'git --version' 60 git --version)"
say "Found: node $node_found, npm $npm_found, $gh_found, $git_found."

# The checks see the ending alone, over a stand-in copy (shyden-labs/hands-on#137).
if [ "${HANDS_ON_ONLY:-}" = finish ]; then
  finish
  exit 0
fi
if [ "${HANDS_ON_STOP_AT:-}" = sign-in ]; then
  say ''
  say 'Stopped before signing in to GitHub, as asked.'
  exit 0
fi

# The checks' stop after sign-in asks nothing, so it needs no terminal.
if [ "${HANDS_ON_STOP_AT:-}" != copy ] && ! { : <"$TTY"; } 2>/dev/null; then
  fail 'the next steps ask you questions, and this was not started from a terminal.' \
    'Open a terminal, paste the command there, and press Enter.'
fi


# --- 6. Signing in to GitHub ----------------------------------------------------------------------------------
next 'Signing in to GitHub'
# gh fails, calling the sign-in invalid, both when GitHub refuses it and when GitHub never answers; only the reason it
# gives tells them apart. Without an answer the sign-in on this computer is kept (shyden-labs/hands-on#294).
# gh itself gives up after 60 s (measured on CI), so its limit here is past that.
signed=yes
checked="$(limited 'gh auth status' 90 gh auth status 2>&1)" ||
  case "$checked" in
    *'status code: 4'* | *'HTTP 4'*) signed=no ;;
    *'Error: '*) signed=unchecked ;;
    *) signed=no ;;
  esac
if [ "$signed" = yes ]; then
  say 'You are already signed in to GitHub.'
elif [ "$signed" = unchecked ]; then
  say 'GitHub did not answer in time to check your sign-in, so the one on this computer is used.'
else
  say "GitHub's sign-in page opens in your browser. Sign in (or make a free account), type the one-time code shown"
  say 'below, and press Authorize. This carries on by itself once you have.'
  # The answers are read in turn from one opening of the terminal.
  exec 3<"$TTY"
  while :; do
    open_page https://github.com/login/device
    # With no input gh looks for the approval at once; from the terminal it would first wait for Enter, and miss an
    # approval made from the link (shyden-labs/hands-on#123). The workflow scope is the one its own question adds.
    if limited 'gh auth login' 900 gh auth login --hostname github.com --git-protocol https --web --scopes workflow </dev/null; then break; fi
    say ''
    say 'Signing in to GitHub did not finish.'
    # A yes or no question needs an answer: Enter alone asks again (shyden-labs/hands-on#140).
    while :; do
      printf 'Try again with a new code? (y/n) '
      answer=''
      read -r answer <&3 || answer=n
      case "$answer" in
        [Yy] | [Yy][Ee][Ss]) break ;;
        [Nn] | [Nn][Oo]) fail 'signing in to GitHub did not finish.' 'Run this again and finish the sign-in in the browser.' ;;
        '') say 'This one needs an answer.' ;;
        *) ;;
      esac
    done
  done
  exec 3<&-
fi
# git uses that sign-in for GitHub (gh auth setup-git), even where git already has a password helper, which gh's own
# login leaves alone: on a Mac that left the setup stuck at git's password prompt (shyden-labs/hands-on#86).
limited 'gh auth setup-git' 60 gh auth setup-git --hostname github.com ||
  fail 'git could not be set to use your GitHub sign-in.' "$AGAIN"

if [ "${HANDS_ON_STOP_AT:-}" = copy ]; then
  say ''
  say 'Stopped before making your copy, as asked.'
  exit 0
fi

# --- 7. Your own copy -----------------------------------------------------------------------------------------
next 'Making your own copy of Hands-On'
# Set when the copy is made from the template this run, so it is already the newest.
made=''
if [ -d "$COPY/.git" ]; then
  say "Your copy is already in $COPY."
else
  account="$(limited 'gh api user' 60 gh api user --jq .login)" || fail 'your GitHub account could not be read.' "$AGAIN"
  if limited 'gh repo view' 60 gh repo view "$account/$COPY_NAME" >/dev/null 2>&1; then
    say "Your account already has a $COPY_NAME repository: downloading it to $COPY."
    limited 'gh repo clone' 600 gh repo clone "$account/$COPY_NAME" "$COPY" -- --quiet ||
      fail 'your copy could not be downloaded.' "$AGAIN"
  else
    (cd "$HOME" && limited 'gh repo create' 600 gh repo create "$COPY_NAME" --template "$TEMPLATE" --public --clone) ||
      fail 'your copy could not be made on GitHub.' "$AGAIN"
    made=yes
  fi
fi

# A copy made earlier holds the code of its day, so the setup would ask old questions (shyden-labs/hands-on#138). The
# newest release's own follow code brings it up to date, the way a copy takes every release: its update pull request,
# merged once its checks pass. The copy's own follow code may be too old to do that, so it is not the one run.
bring_up() {
  newest="${HANDS_ON_NEWEST:-}"
  if [ -z "$newest" ]; then
    want="$(limited 'gh release view' 60 gh release view --repo "$TEMPLATE" --json tagName --jq .tagName)" ||
      fail 'the newest version of Hands-On could not be found.' "$AGAIN"
    newest="$work/newest"
    # git's own lines (a note on the tag, advice on detached HEAD) show only when it fails, as its reason
    # (shyden-labs/hands-on#160).
    out="$(limited 'git clone' 600 git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$want" "https://github.com/$TEMPLATE.git" "$newest" 2>&1)" || {
      printf '%s\n' "$out"
      fail 'the newest version of Hands-On could not be downloaded.' "$AGAIN"
    }
  fi
  # The update is committed as Hands-On, as the daily update is, so it needs no name set in git.
  HANDS_ON_DIR="$COPY" GIT_AUTHOR_NAME=Hands-On GIT_AUTHOR_EMAIL=hands-on@users.noreply.github.com \
    GIT_COMMITTER_NAME=Hands-On GIT_COMMITTER_EMAIL=hands-on@users.noreply.github.com \
    limited 'the update' 1800 node "$newest/follow.mjs" --install ||
    fail 'your copy could not be brought up to the newest version.' 'Read the message just above, put that right, then run this again.'
}
[ -n "$made" ] || bring_up

if [ "${HANDS_ON_STOP_AT:-}" = setup ]; then
  say ''
  say 'Stopped before setting up your copy, as asked.'
  exit 0
fi

# --- 8. Setting it up -----------------------------------------------------------------------------------------
next 'Setting up your copy (it asks a few questions)'
cd "$COPY"
# npm's own lines (what it added, a notice to upgrade it) show only when it fails, as its reason (shyden-labs/hands-on#88).
out="$(limited 'npm ci' 900 npm ci --ignore-scripts --no-audit --no-fund --loglevel=error --no-update-notifier 2>&1)" || { printf '%s\n' "$out"; fail 'the parts Hands-On needs could not be installed.' "$AGAIN"; }
limited 'the setup' 1800 npm run --silent --no-update-notifier setup <"$TTY" || fail 'the setup did not finish.' 'Read the message just above, put that right, then run this again.'

# --- 9. Done --------------------------------------------------------------------------------------------------
next 'Finished'
finish
