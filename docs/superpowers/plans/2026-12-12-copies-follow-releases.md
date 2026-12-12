# Copies take each new release by themselves: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each copy of Hands-On opens, once a day, one self-merging pull request for a newer approved release, then makes its release and puts its page live on it (shyden-labs/hands-on#66).

**Architecture:** One new module, `game/follow.ts`, holds both halves (the daily check and the after-merge release), unit-tested with `run` stood in exactly as `tests/unit/game/update.test.ts` does. `follow.mjs` is its entry; `.github/workflows/follow-releases.yml` runs it in copies only. The wizard (`game/setup.ts`) gains the token, auto-merge and ruleset steps.

**Tech Stack:** TypeScript on Node 26 (run directly, no build), vitest, GitHub Actions, `gh`, `yaml` for workflow tests.

**Spec:** docs/superpowers/specs/2026-12-12-copies-follow-releases-design.md

## Global Constraints

- Strict TDD: every test is run and seen failing by name before its code exists; workflow tests are unit tests that parse the YAML (as `tests/unit/pages-workflow.test.ts`).
- Unit tests start no process and reach no service: `run` is a stand-in.
- Original-only guard, verbatim: `github.repository == 'shyden-labs/hands-on'` (and `!=` for copy-only jobs).
- Secret name `HANDS_ON_UPDATE_TOKEN`; expiry variable `HANDS_ON_UPDATE_TOKEN_EXPIRES` (YYYY-MM-DD, read by token-expiry.yml).
- Update branch `update/<version>`; commit and PR title `Update to <version>`; version matches `^v\d+\.\d+\.\d+$`.
- Only the original's live release (`gh release view --repo shyden-labs/hands-on`), never a pre-release.
- Workflows: `runs-on: ubuntu-26.04`, a `timeout-minutes`, `permissions: {}` at the top and least per job, actions by exact tag, `gh actions-lock` rerun after any `uses:` change, in-repo `uses: $/`; shellcheck and zizmor clean.
- No retries; a missing secret fails naming it and how to make it.
- Public text: no "we/us/our", no "I/me/my"; plain English.
- Commits write `Refs shyden-labs/hands-on#66`, never a closing keyword.

## Review Focus

1. The owner closed an update PR without merging (declined it): the next day's run must not open it again for that version. Test in Task 2.
2. A previous run pushed `update/<v>` but died before `gh pr create`: the next run opens the PR from the existing branch, with no force-push. Test in Task 2.
3. The copy has no release yet (wizard's `v0.1.0` missing): treated as older than any original release, not a crash. Test in Task 2.
4. A non-update commit lands on `main` (the owner's own change), or the update's release already exists: the after-merge job does nothing and exits green. Test in Task 3.
5. The token is missing or expired: the daily run fails with a line naming `HANDS_ON_UPDATE_TOKEN` and "npm run setup", so GitHub's failed-run email tells the owner what to do. Test in Task 2.

---

### Task 1: A copy's checks pass without Shyden's secrets

**Files:**
- Modify: `.github/workflows/pull-request.yml` (sonarcloud job; checks job's `upload-coverage` input), `.github/workflows/daily.yml` (`heartbeat` input)
- Test: `tests/unit/copy-guards.test.ts`

- [ ] **Step 1: Failing tests** (parse each file with `yaml`):
  - `the SonarCloud job runs only in the original`: `jobs.sonarcloud.if === "github.repository == 'shyden-labs/hands-on'"`.
  - `coverage is uploaded only from the original`: `jobs.checks.with['upload-coverage'] === "${{ github.repository == 'shyden-labs/hands-on' }}"`.
  - `the daily heartbeat pings only from the original`: `jobs['token-expiry'].with.heartbeat === "${{ github.repository == 'shyden-labs/hands-on' }}"`.
- [ ] **Step 2:** `npm run test:unit -- tests/unit/copy-guards.test.ts`: three FAILs naming those tests.
- [ ] **Step 3:** Add the three guards (combine with an existing `if:` by `&&` if one is there).
- [ ] **Step 4:** Same command: PASS; `npm run lint`, workflow checker, shellcheck, zizmor clean.
- [ ] **Step 5:** Commit `ci: run Shyden's own services only in the original (Refs shyden-labs/hands-on#66)`.

### Task 2: The daily check opens one update pull request

**Files:**
- Create: `game/follow.ts`
- Modify: `game/update.ts` (export the shared fetch)
- Test: `tests/unit/game/follow.test.ts`

**Interfaces:**
- Consumes: `isOriginal(run)` from `game/update.ts`.
- Produces: `export function liveVersion(run: Run): string` and `export function takeVersion(run: Run, version: string): void` in `game/update.ts` (the `gh release view`, version check, `git fetch --depth 1`, `git read-tree --reset -u FETCH_HEAD` that `replaceCode` does today; `replaceCode` calls them, and `update.test.ts` stays green unchanged); `export function follow(tools: Tools & { env: Record<string, string | undefined> }): boolean` in `game/follow.ts`, where `Tools` is update.ts's `{ say, run }` (export it).

- [ ] **Step 1: Failing tests**, using update.test.ts's `copy(replies)` pattern (answers by command prefix):
  - `does nothing when the copy already has the newest release`: copy's `gh release view --json tagName` answers `v0.10.0`, original answers `v0.10.0`; returns true; nothing after the two release reads; says `Already at v0.10.0, the newest version.`
  - `opens one pull request that merges itself once the checks pass`: original `v0.11.0`, copy `v0.10.0`, no PRs; ran ends with, in order: `git switch --create update/v0.11.0`, the fetch and read-tree, `git commit --message Update to v0.11.0`, `git push origin update/v0.11.0`, `gh pr create --head update/v0.11.0 --title Update to v0.11.0 --body <…>`, `gh pr merge update/v0.11.0 --auto --squash`.
  - `never opens a second pull request for the same release`: `gh pr list --head update/v0.11.0 --state all --json state` answers `[{"state":"OPEN"}]`; returns true; no `git switch`; says it is waiting on that PR.
  - `leaves a release the owner declined`: same, answering `[{"state":"CLOSED"}]`; returns true; nothing pushed; says the owner closed it and `npm run update` takes it by hand.
  - `opens the pull request from a branch an earlier run pushed`: `git ls-remote --heads origin update/v0.11.0` non-empty, no PR: no commit, no push, runs `gh pr create` and `gh pr merge`; no `--force` anywhere in `ran`.
  - `treats a copy with no release as older`: copy's release view throws `release not found`; opens the PR as above.
  - `fails naming the token when it is missing`: `env.HANDS_ON_UPDATE_TOKEN` undefined; returns false; says a line containing `HANDS_ON_UPDATE_TOKEN` and `npm run setup`; runs nothing.
  - `never runs in the original`: origin is `https://github.com/shyden-labs/hands-on.git`; returns true, says `This is the original, not a copy of it.`, runs nothing else.
- [ ] **Step 2:** `npm run test:unit -- tests/unit/game/follow.test.ts`: every test FAILs (module missing).
- [ ] **Step 3:** Implement `liveVersion`, `takeVersion` (move from `replaceCode`) and `follow`. The copy's version: `gh release view --json tagName --jq .tagName` (no `--repo`). PR state: `gh pr list --head update/<v> --state all --json state`. PR body: one line, `The newest Hands-On release. It merges by itself once the checks pass. Your results, picture and settings are not touched.`
- [ ] **Step 4:** follow.test.ts and update.test.ts PASS; mutate one branch of `follow` (drop the CLOSED check) and see its test fail, then restore.
- [ ] **Step 5:** Commit tests first (`test: …, red`), then code (`feat: copies open one update pull request a day (Refs shyden-labs/hands-on#66)`).

### Task 3: After the merge, the release and the page follow; the workflow

**Files:**
- Modify: `game/follow.ts`
- Create: `follow.mjs`, `.github/workflows/follow-releases.yml`
- Modify: `package.json` (`"follow": "node follow.mjs"`), `.github/workflows/actions.lock`
- Test: `tests/unit/game/follow.test.ts`, `tests/unit/follow-workflow.test.ts`

**Interfaces:**
- Consumes: `Tools`, `isOriginal` (Task 2).
- Produces: `export function afterMerge(tools: Tools, message: string): boolean`; `follow.mjs` runs `follow` with no argument and `afterMerge` with `--merged "<head commit message>"`.

- [ ] **Step 1: Failing unit tests** for `afterMerge`:
  - `makes the release and puts the page live on it`: message `Update to v0.11.0 (shyden-labs/hands-on#12)`, `gh release view v0.11.0` throws; ran is `gh release create v0.11.0 --title v0.11.0 --notes Updated from shyden-labs/hands-on.` then `gh workflow run pages.yml --field release=v0.11.0`.
  - `does nothing for the owner's own commits`: message `Fix my typo`; returns true; runs nothing.
  - `does nothing when the release is already there`: release view answers; returns true; no create, no workflow run.
- [ ] **Step 2: Failing workflow tests** (`yaml`):
  - `follows daily and by hand, never in the original`: `on.schedule` has one cron, `on.workflow_dispatch` present, `on.push.branches` is `['main']`; both jobs' `if` contains `github.repository != 'shyden-labs/hands-on'`.
  - `the daily job uses the owner's token`: job `follow` sets env `HANDS_ON_UPDATE_TOKEN: ${{ secrets.HANDS_ON_UPDATE_TOKEN }}` and `GH_TOKEN` from it; its permissions are `{}`; it runs only on `schedule` or `workflow_dispatch`.
  - `the merged job uses only the built-in token`: job `merged` has permissions exactly `{ contents: 'write', actions: 'write' }`, runs only on `push`, passes `github.event.head_commit.message` through an env variable (never inline in `run:`), and its run line is `npm run follow -- --merged "$MESSAGE"`.
- [ ] **Step 3:** Run both test files: FAIL by name.
- [ ] **Step 4:** Implement `afterMerge` (version from `/^Update to (v\d+\.\d+\.\d+)\b/`), `follow.mjs` (as update.mjs, passing `process.env`), and the workflow: checkout (`persist-credentials: false`), setup-node from `.nvmrc`, `npm ci`, git identity `Hands-On` / `hands-on@users.noreply.github.com`, `gh auth setup-git` before pushing. Rerun `gh actions-lock`.
- [ ] **Step 5:** All unit tests, lint, typecheck, workflow checker, shellcheck, zizmor: clean. Commit tests red, then code (`feat: a copy's release and page follow a merged update (Refs shyden-labs/hands-on#66)`).

### Task 4: The wizard sets it up

**Files:**
- Modify: `game/setup.ts`, `setup.mjs`
- Test: `tests/unit/game/setup.test.ts`

**Interfaces:**
- Produces on `Wizard`: `askHidden: (question: string) => Promise<string>` (no echo) and `store: (secret: string, value: string) => void` (runs `gh secret set <secret>` with the value on stdin, never in argv); `export const COPY_CHECKS: readonly string[]`, the check names the copy's ruleset requires.

- [ ] **Step 1: Failing tests** (existing setup.test.ts stand-ins, extended):
  - `opens the token page filled in`: says a line with exactly `https://github.com/settings/personal-access-tokens/new?name=Hands-On+updates&target_name=<owner>&expires_in=366&contents=write&pull_requests=write&workflows=write` (owner from `gh repo view --json owner --jq .owner.login`), then a line telling them to pick `Only select repositories` and `hands-on`.
  - `saves the token as a secret, never on a command line`: `store` called with `HANDS_ON_UPDATE_TOKEN` and the pasted value; no `ran` entry contains the value.
  - `records when the token runs out`: runs `gh variable set HANDS_ON_UPDATE_TOKEN_EXPIRES --body <today + 366 days, YYYY-MM-DD>` (use a fixed `now` on the wizard for the test).
  - `turns on auto-merge and protects main`: runs `gh api --method PATCH repos/<owner>/hands-on -F allow_auto_merge=true` and `gh api --method POST repos/<owner>/hands-on/rulesets --input -` whose JSON (checked parsed) targets `~DEFAULT_BRANCH`, enforcement `active`, rules `pull_request`, `non_fast_forward`, `deletion` and `required_status_checks` listing `COPY_CHECKS`.
  - `skips the ruleset when it is already there`: `gh api repos/<owner>/hands-on/rulesets` lists one named `main`; no POST.
  - `an empty token stops with what to do`: the step fails with the existing "did not work … run this again" line.
- [ ] **Step 2:** FAIL by name.
- [ ] **Step 3:** Fill `COPY_CHECKS` from the names GitHub reports for checks, browser, install and workflow-lint on a pull request in this repository (`gh pr checks <recent PR> -R shyden-labs/hands-on`), add `now: Date` to `Wizard`, implement the steps after "Turning on GitHub Pages", and `askHidden`/`store` in setup.mjs.
- [ ] **Step 4:** PASS; mutate the ruleset's check list and see its test fail; restore. Lint, typecheck.
- [ ] **Step 5:** Commit tests red, then code (`feat: setup makes the update token and protects main (Refs shyden-labs/hands-on#66)`).

### Task 5: Words and proof

**Files:**
- Modify: `docs/install.md`, `README.md` (one short "Updates come by themselves" paragraph each), `skills/hands-on/SKILL.md` if it mentions updating.

- [ ] **Step 1:** Write the paragraphs; push the branch, open the PR (`Refs shyden-labs/hands-on#66`), CI green on its head SHA, squash-merge.
- [ ] **Step 2: Proof on a real copy** (needs Shyden's test copy, ACs 2-4): run setup there; `gh workflow run follow-releases.yml` with no newer release: green, "Already at". Then with a newer original release: one PR; a second dispatch opens none; the PR merges itself on green checks; the copy's release and pages run follow; sha256 of log.json, photo.jpg, badge.txt, player.json, choices.json and the results branch head identical before and after. Evidence on shyden-labs/hands-on#66, then close it by hand.
