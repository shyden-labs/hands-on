# One install command Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One pasted line per system (Windows CMD, PowerShell 5.1/7, macOS, every Linux) takes a machine with no git,
Node or gh to a working Hands-On copy at `~/hands-on`.

**Architecture:** `install.sh` (POSIX sh) and `install.ps1` (PowerShell 5.1 syntax) at the root, attached to each
release by a workflow; both install Node and gh into `~/.hands-on`, git from the system (MinGit on Windows), then
sign in, copy the template and run the existing `npm run setup`. `install.yml` proves them on clean machines.

**Tech Stack:** POSIX sh, PowerShell, GitHub Actions, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-12-one-install-command-design.md`

## Global Constraints

- Node version = the one in `docker/node/Dockerfile` (`FROM node:26.13.1` today), written once near the top of each
  script as `NODE_VERSION=26.13.1` / `$NodeVersion = '26.13.1'`.
- Everything goes in `~/.hands-on/{node,gh,git}`; the copy in `~/hands-on`; repository `<account>/hands-on`, public,
  from template `shyden-labs/hands-on`.
- Nine steps, each printed `Step n of 9: <what>`; every failure prints `That did not work: <reason>. <next step>`
  and exits non-zero. Plain English, no "we"/"I" (public text rule).
- Every download checked: Node by `SHASUMS256.txt`, gh and MinGit by the GitHub API asset `digest`.
- `HANDS_ON_STOP_AT=sign-in` ends cleanly (exit 0) before step 6, after printing `node`, `npm`, `gh`, `git` versions.
- `HANDS_ON_SOURCE` (CI only) overrides where the scripts are fetched from; nothing else reads it.
- install.sh passes `shellcheck --shell=sh`; install.ps1 passes PSScriptAnalyzer with no warnings.
- TDD on CI: the `install.yml` jobs and the unit test are pushed and seen failing by name before either script exists.

## Review Focus

- Run a second time after it stopped half way: each done step says "already done" and the run finishes.
- A Node or gh download whose checksum does not match: stops, deletes the file, says to run again later.
- Linux non-root with no `sudo` but `doas`; root with neither: git still installs.
- A `~/hands-on` folder that exists but is not a clone: stops and says to move or rename it (never overwrites).
- The account already has a `hands-on` repository but no local clone: clones it, does not create a second.

Each gets an assertion in Task 1's CI jobs (the first two and the last two by a re-run step and a planted folder or
file; doas in the Alpine job, which runs a second pass as a non-root user with doas).

---

### Task 1: The proof, red first

**Files:**
- Create: `.github/workflows/install.yml`, `tests/unit/install-scripts.test.ts`
- Modify: `.github/workflows/pull-request.yml` (call `install.yml`), `.github/workflows/actions.lock` (Shyden runs
  `gh actions-lock`; ask him if a new action is added)

- [ ] **Step 1: Unit test** `install-scripts.test.ts`: `test('install.sh pins the Dockerfile Node')` and
  `test('install.ps1 pins the Dockerfile Node')`, each reading `docker/node/Dockerfile` and the script and expecting
  the version strings equal.
- [ ] **Step 2: `install.yml`** (`workflow_call`, `permissions: {}`): job `lint` (shellcheck `--shell=sh install.sh`,
  `Invoke-ScriptAnalyzer -EnableExit install.ps1` on windows); job `linux` matrix `ubuntu:latest`, `debian:stable-slim`,
  `fedora:latest`, `archlinux:latest`, `alpine:latest` as `container:`, prep installs only `curl ca-certificates`
  (Alpine also `doas` and a user `friend` allowed in doas.conf for the non-root pass), then
  `HANDS_ON_SOURCE=file://$PWD HANDS_ON_STOP_AT=sign-in sh install.sh`, then in a new login shell
  `node --version` = `v26.13.1`, `npm --version`, `gh --version`, `git --version`, then the re-run assertion; job
  `macos` the same on `macos-latest`; job `windows` matrix `cmd`, `powershell`, `pwsh`, each with the runner's
  git folders removed from PATH, running the documented line against the PR's script served by `python -m http.server` on localhost (`irm` in PowerShell 7 cannot read `file://`), then the same checks in a new shell.
  Planted cases: a non-clone `~/hands-on` (expect exit non-zero and the message), a corrupted cached download (expect
  the checksum message).
- [ ] **Step 3:** run `npm run test:unit -- install-scripts`; expect 2 FAIL (file not found). Commit tests alone,
  push the branch, open a draft PR, read every new job failing by name with `gh pr checks`.

### Task 2: install.sh

**Files:** Create `install.sh`.
**Produces:** the nine steps and both env switches as in Global Constraints.

- [ ] **Step 1:** Write it per the spec's "What both scripts do": `uname -s`/`uname -m` pick
  `node-v$NODE_VERSION-{darwin,linux}-{x64,arm64}.tar.gz` (Alpine, detected by `/etc/alpine-release`: the
  `-musl` build from unofficial-builds.nodejs.org); gh `gh_<ver>_{macOS,linux}_{amd64,arm64}` (`.zip` on macOS);
  `sha256sum` or `shasum -a 256`; `curl` else `wget`; reads from `/dev/tty` for sign-in and setup; profile line
  marked `# hands-on` added once.
- [ ] **Step 2:** `shellcheck --shell=sh install.sh` clean; unit test passes; run it locally on this Mac with
  `HANDS_ON_STOP_AT=sign-in` (prints the four versions). Commit, push, read the linux and macos jobs green by name.

### Task 3: install.ps1 and the CMD line

**Files:** Create `install.ps1`.

- [ ] **Step 1:** Same nine steps in PowerShell 5.1 syntax (no `??`, no ternary); TLS 1.2 set first;
  `node-v$NodeVersion-win-{x64,arm64}.zip`; gh `gh_<ver>_windows_{amd64,arm64}.zip`; MinGit
  `MinGit-<ver>-{64-bit,arm64}.zip`; user PATH via `[Environment]::SetEnvironmentVariable('Path', …, 'User')`;
  `$ErrorActionPreference = 'Stop'` with each step in try/catch printing the failure line.
- [ ] **Step 2:** unit test passes; push; read the three windows jobs and `lint` green by name.

### Task 4: Attach to releases, and the instructions

**Files:** Create `.github/workflows/release-assets.yml`, `docs/install.md`; Modify `README.md` ("Making it yours").

- [ ] **Step 1:** `release-assets.yml` on `release: published`, `permissions: contents: write`, checks out the
  release tag and runs `gh release upload "$TAG" install.sh install.ps1 --clobber`.
- [ ] **Step 2:** `docs/install.md` per the spec's instructions page, with the four exact lines:
  - Windows CMD: `powershell -ExecutionPolicy ByPass -c "irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex"`
  - PowerShell: `irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex`
  - macOS / Linux: `curl -fsSL https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh`
  - Linux without curl: `wget -qO- https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh`
  README's "Making it yours" starts with a link to it and keeps the manual steps below as "Or, by hand".
- [ ] **Step 3:** CI green on the PR head by name; squash-merge (ticket merge, no permission needed).

### Task 5: The full run by hand (Shyden's ruling)

- [ ] **Step 1:** Before any release (v0.3.0 waits on this proof), on this Mac with Shyden watching: the macOS line
  with the merged script's raw `main` URL in place of the release URL, sign-in and copy included (Shyden's own
  account; an existing `hands-on` copy there is cloned, not recreated); record the output.
- [ ] **Step 2:** The same on Shyden's Windows 11 PC, CMD line and PowerShell line, with him running it.
- [ ] **Step 3:** After Shyden tags v0.3.0, check both release URLs serve the scripts. Evidence on the ticket; close shyden-labs/hands-on#67 by hand only then.
