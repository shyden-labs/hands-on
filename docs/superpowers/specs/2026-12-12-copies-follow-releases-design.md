# Copies take each new release by themselves (shyden-labs/hands-on#66)

## Why
A friend of Shyden's wants his own Hands-On. A copy made from a GitHub template gets nothing from the original on its
own (GitHub docs, "Creating a repository from a template"). Shyden, 2026-12-12: "we feed updates automatically
already". Success: a player never runs anything, and their copy's page is on the newest release within a day of it.

## Goals
- Once a day, every copy (never the original) looks for a newer Hands-On release; with none, it exits green.
- With one, it opens ONE pull request (never a second for the same release) that merges itself once the copy's checks pass.
- After that merge the copy makes its release and its page goes live on it, as `npm run update` does today.
- The player's results, picture and settings are untouched.

## Non-goals
- Updating the player's laptop checkout (filed as its own ticket: `record.mjs` pulling when its copy is behind).
- Copies made before this ships: none exist outside Shyden's test copy; `npm run update` brings them the workflow.
- Taking pre-releases: only the original's live (approved) release, as `game/update.ts` does.

## Anti-goals
- A copy's checks needing Shyden's secrets (SonarCloud, Codecov, Healthchecks), so they fail and nothing ever merges.
- An update merging with no checks run (a pull request opened with `GITHUB_TOKEN` starts no workflows: GitHub docs,
  "Triggering a workflow from a workflow").
- Losing log.json, photo.jpg, badge.txt, player.json, choices.json: they are git-ignored on the laptop, and the
  results branch the page reads is never touched by the update.

## Constraints (ruled)
- Shyden 2026-12-12 (comment on shyden-labs/hands-on#66): the owner's fine-grained token for that one repository (Contents, Pull
  requests, Workflows: read and write), saved by the wizard as the secret `HANDS_ON_UPDATE_TOKEN`. Industry standard
  for template sync (actions-template-sync documents a token with workflow permission).
- Original-only jobs are guarded with `if: github.repository == 'shyden-labs/hands-on'` (standard GitHub pattern).

## Approaches
1. **Daily workflow opens a PR; a second workflow releases after the merge** (chosen). The daily job uses the owner's
   token so the PR runs checks and may change workflow files. On `push` to `main` whose head commit is an update, a
   job with `GITHUB_TOKEN` (`contents: write`, `actions: write`) makes the release and starts `pages` with it
   (`workflow_dispatch` is one of the two events `GITHUB_TOKEN` may start). The token needs no Actions permission.
2. Daily job pushes straight to `main`. Rejected: no checks before the update lands, and a copy's `main` ruleset
   (made by the wizard) refuses direct pushes, as repo-template's flow does.
3. A third-party template-sync action. Rejected: an outside action holding a write token, for ~40 lines of our own
   shell, and it cannot make the copy's release or start its page.

## Design
- `.github/workflows/follow-releases.yml`: `schedule` (daily) and `workflow_dispatch`; job guarded
  `if: github.repository != 'shyden-labs/hands-on'`; checks out with `secrets.HANDS_ON_UPDATE_TOKEN`; runs
  `npm run follow` (new `game/follow.ts`, unit-tested with `run` stood in, like `update.ts`):
  1. original's live release vs the copy's own latest release: equal, say so and exit 0;
  2. an open PR from `update/<version>`: say so and exit 0;
  3. else branch `update/<version>`, `git read-tree --reset -u` of the original's tag (shared with `update.ts`),
     commit `Update to <version>`, push, `gh pr create`, `gh pr merge --auto --squash`.
  With no token secret, it fails naming the secret and how to make it (never a silent pass).
- `.github/workflows/follow-releases-merged.yml` (or a job in the same file on `push` to `main`): when the head commit
  message is `Update to vX.Y.Z` and the copy has no such release: `gh release create`, then
  `gh workflow run pages.yml -f release=<version>`. `update.ts` keeps its laptop path (release + publish) unchanged.
- Guard SonarCloud and the Codecov upload in `pull-request.yml`, and the heartbeat in `daily.yml`, to the original.
- Wizard (`game/setup.ts`), new steps after Pages: (a) open the token page prefilled (`name`, `target_name`,
  `expires_in`, `contents=write`, `pull_requests=write`, `workflows=write`; repository is not prefillable, so it says
  "Only select repositories > hands-on") and read the pasted token without echoing it, then
  `gh secret set HANDS_ON_UPDATE_TOKEN`; (b) `gh api` turns on "Allow auto-merge" and creates a `main` ruleset
  requiring a PR and the copy's checks (checks, browser, install, workflow-lint); (c) records the token's expiry as
  the variable the token-expiry check reads.

## Left to the builder
- Exact cron minute; the ruleset's check names as GitHub reports them; whether the merged step is its own file.
- Token expiry default (GitHub's maximum the page allows, the expiry check warning before it lapses).

## Proof (ACs)
Unit tests first (red) for follow.ts's three paths and the missing-secret failure; CI red-first for the guards; then a
real copy (Shyden's test copy): a run with no new release exits green; a release newer than the copy opens one PR,
a second run opens none, the PR merges itself on green checks, the release and page follow, and the results branch
and laptop files are byte-identical before and after (hashes kept as evidence).
