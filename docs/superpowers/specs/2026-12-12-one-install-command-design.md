# One install command (shyden-labs/hands-on#67)

## Why

A friend of Shyden's wants his own Hands-On (the game only). Today that takes a template copy, `gh auth login`,
`npm ci` and `npm run setup`: four steps that assume git, Node 24.16+ and GitHub's `gh` are already there.
The friend, and anyone like him, may never have opened a terminal. Shyden's ruling (2026-12-12, on the issue):
**one install command**, with detailed instructions, working in Windows CMD, Windows PowerShell, macOS and every Linux.

## Goals

- One line to paste per place: Windows CMD, Windows PowerShell (5.1 and 7), macOS Terminal, Linux terminal.
- From a machine with none of git, Node or `gh`, the command ends in a working copy: their own public repository,
  cloned to `~/hands-on`, set up by the existing wizard (`npm run setup`), page published.
- Every message plain English; every failure says what went wrong and the exact next step.
- Safe to run again: each step that is already done is skipped (an interrupted run is finished by running it again).
- One page of step-by-step instructions for a first-time computer user.

## Non-goals

- No uninstaller, no update command (shyden-labs/hands-on#8), no automatic release-following (shyden-labs/hands-on#66).
- No package for winget, Homebrew or any Linux repository.
- No choice of folder or repository name: `~/hands-on` and `<their account>/hands-on`.

## Anti-goals

- Asking a first-time user to install anything by hand first.
- An admin password for anything but git on Linux (and Apple's own tools prompt on a Mac).
- A download run without checking it against its published checksum.

## Approaches

Industry standard adopted (no question asked, per the rule): the installer pattern of
[uv](https://docs.astral.sh/uv/getting-started/installation/) and [Bun](https://bun.sh/docs/installation): one POSIX
`sh` script for macOS and Linux (`curl -fsSL … | sh`), one PowerShell script for Windows (`irm … | iex`), and a CMD line
that starts PowerShell (`powershell -ExecutionPolicy ByPass -c "irm … | iex"`). Tools go in the person's home
folder, as uv (`~/.local/bin`), Bun (`~/.bun`) and [nvm](https://github.com/nvm-sh/nvm) (`~/.nvm`) do.

Considered and dropped: system package managers for everything (an admin password everywhere, Homebrew installed
first on a Mac, and Debian/Ubuntu's Node 18-20 is too old for `engines.node`); a Node-only installer via `npx` (needs
Node first, which is the problem).

## Design

### Where the scripts live

`install.sh` and `install.ps1` at the repository root. A workflow on `release: published` attaches both to the
release, so the commands read `https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh` (and
`.ps1`): what a friend runs is always the latest release, never unreleased `main`.

### What both scripts do, in order

1. **Say what will happen**, in three plain lines, and where things go.
2. **Node**: the exact version in `docker/node/Dockerfile` (written into each script; a unit test keeps them equal),
   from nodejs.org, checked against its `SHASUMS256.txt`, unpacked into `~/.hands-on/node`. macOS and Linux x64/arm64
   use the official `.tar.gz`; Alpine (musl) uses unofficial-builds.nodejs.org's musl build and its `SHASUMS256.txt`;
   Windows x64/arm64 the official `.zip`. Skipped when that version is already there.
3. **gh**: the latest release from `cli/cli`, checked against the asset digest GitHub's API publishes, into
   `~/.hands-on/gh`. Skipped when present.
4. **git**: the system's when `git` already works. Otherwise: macOS runs `xcode-select --install` and waits, telling
   the person to press Install in Apple's window; Linux uses the package manager it finds (apt-get, dnf, yum, pacman,
   apk, zypper), through `sudo` (or `doas`) when not root, saying a password may be asked; Windows downloads the latest
   MinGit from `git-for-windows/git` (digest checked) into `~/.hands-on/git`.
5. **PATH**: puts the three on PATH for this run, and for later: one marked line added once to `~/.profile`,
   `~/.bashrc` and `~/.zshrc` (those that exist, plus `~/.zshrc` on macOS); on Windows the user's PATH.
6. **Sign in**: `gh auth status`, else `gh auth login --web --git-protocol https`, which shows a one-time code and
   opens the browser. Input comes from `/dev/tty`, since `curl | sh` takes stdin.
7. **Copy**: if `~/hands-on` is already a clone, use it; else if the account has a `hands-on` repository, clone it;
   else `gh repo create hands-on --template shyden-labs/hands-on --public --clone`.
8. **Set up**: `npm ci`, then `npm run setup` (from `/dev/tty`), which already asks the questions, turns on Pages,
   makes the first release and publishes.
9. **Say where the page will be**, and how to open the copy's folder.

Each step prints `Step n of 9: <what>` and, on failure, `That did not work: <reason>. <exact next step>`, then exits
non-zero. Downloads use `curl`, else `wget` (POSIX); PowerShell sets TLS 1.2 for 5.1 and uses `Invoke-WebRequest`.
`install.ps1` keeps to PowerShell 5.1 syntax.

A test switch, `HANDS_ON_STOP_AT=sign-in`, ends the run cleanly before step 6 after printing the versions found;
CI uses it.

### The instructions page

`docs/install.md`, linked at the top of the README's "Making it yours": one section per place (Windows, Mac, Linux),
each saying how to open the program and what it looks like, how to paste (right-click in CMD, Cmd+V on a Mac,
Ctrl+Shift+V in most Linux terminals), to press Enter, what the browser sign-in looks like, what success looks like,
and what to do when something else appears. Words, not screenshots (my call: screenshots of every system would
date and cannot all be taken here).

### Checks

- shellcheck `--shell=sh` on `install.sh`, and PSScriptAnalyzer on `install.ps1`, in the workflow checks.
- A unit test: the Node version in both scripts equals `docker/node/Dockerfile`'s.
- `install.yml`, on every pull request, runs the real command from scratch up to sign-in, then checks that a new
  shell finds `node` (the pinned version), `npm`, `gh` and `git`:
  Linux in clean containers (`ubuntu`, `debian`, `fedora`, `archlinux`, `alpine`; no git, no Node, no gh);
  `macos-latest`; `windows-latest` three times (CMD line, Windows PowerShell 5.1, PowerShell 7), with the runner's git
  taken off PATH so MinGit is proven. A container gets only what a desktop of that system already has before the
  command runs (`curl` or `wget`, and CA certificates), nothing the script installs. The Linux instructions also give
  the `wget -qO- … | sh` form, for desktops without curl. The script under test is the pull request's own, served from a local file URL
  standing in for the release download.
- By hand (Shyden's ruling 2026-12-12): the full run, sign-in and copy included, on this Mac and on a Windows 11 PC,
  with Shyden watching. The ticket stays open until both are done.

## Left to the builder

The exact unofficial-builds musl file names per architecture, the MinGit asset name per architecture, how CI serves
the local script to the CMD and PowerShell lines, and the profile-line marker text.
