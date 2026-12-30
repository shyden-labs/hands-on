# Hands-On

[![Shyden's coding progress](https://progress.shyden.co.uk/card.svg)](https://progress.shyden.co.uk)

**A live player:** [progress.shyden.co.uk](https://progress.shyden.co.uk)

**Project progress:** [what is done and what is left](https://claude.ai/artifact/VvJuSZPH4y4Wxtcp5Y5efi)

> **Pre-release.** Hands-On is still being built, so there may be bugs. Please
> [report any bug](https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml), with screenshots or a video: drag them into the form.

A game for keeping your hands on the code while an AI does the engineering. At each real change in a real
project, you type the piece that makes it work. Right answers earn XP, medals and a daily streak, and the
pieces grow as you do: from copying three lines to writing a whole feature from its requirement.

The page above is a real, live player: Shyden.

## How it works

| File | What it does |
| --- | --- |
| `game/engine.ts` | The rules: 50 difficulties, XP, coder levels, the combo and the streak, all worked out from a log of results. |
| `game/list.ts`, `game/medals.ts`, `game/badges.ts` | Over 1,000 medals, their pictures, and the badges to wear. |
| `game/hidden.ts` | The hidden medals, scrambled. Reading it spoils them. |
| `game/limits.ts` | Suspends the streak on days a usage limit stops the AI. |
| `game/recorder.ts`, `record.mjs` | Records a result, rebuilds the page and prints what to celebrate. |
| `game/card.ts` | Draws the player card, `card.svg`, for READMEs. |
| `game/setup.ts`, `setup.mjs` | Makes a fresh copy belong to its new owner. |
| `game/update.ts`, `update.mjs` | Updates a copy to the newest version. |
| `game/follow.ts`, `follow.mjs`, `.github/workflows/follow-releases.yml` | Brings each new release to a copy by itself. |
| `game/store.ts` | Saves the picture and badge from the page, with the owner's GitHub sign-in. |
| `game/publish.ts` | Sends results to the `results` branch and has the page rebuilt. |
| `page.html` | The progress page's template. |

Recording a result:

```sh
node record.mjs '{"kind":"code","ok":true,"project":"demo","title":"My first piece","language":"TypeScript","topics":["bugfix"],"lines":3,"blanks":0}'
```

Results, the profile picture and the built page are the player's own, so they are never committed to `main`.

## Making it yours

**One command does it all**, on Windows, Mac or Linux: [step-by-step instructions](docs/install.md), written for
someone who has never used a terminal. Once it is installed, the [user guide](docs/using.md) says how updates work,
how to turn them off and on, and how to change the settings.

- Windows PowerShell: `irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex`
- Windows Command Prompt:
  `powershell -ExecutionPolicy ByPass -c "irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex"`
- Mac and Linux: `curl -fsSL https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh`

It installs Node and GitHub's gh tool in `.hands-on` in your home folder (and git if there is none), signs you in to
GitHub, makes your own public copy in `hands-on`, and runs the steps below for you.
To make a second copy beside the first, set `HANDS_ON_REPO` to another name before running it (for example `HANDS_ON_REPO=hands-on-2`).

Or, by hand:

1. Press **Use this template** on GitHub, make the copy public, and clone it.
2. Sign in to GitHub's command line tool (`gh auth login`).
3. Run `npm ci && npm run setup`, and answer its two questions: the name the page shows and which coding AI you use.
   Everything else starts with a default; change any of it later with `npm run settings` (what the AI calls you,
   how hands-on to be by default, notifications and the sound). The answers about the AI stay on your
   machine, in `choices.json`, and are never published.
4. The wizard tells your AI to use Hands-On at the start of every session, in its own instructions file (Claude Code,
   OpenAI Codex, Gemini CLI, Antigravity CLI, GitHub Copilot or Cursor, now Grok Build). For any other AI, it prints the
   line to add yourself. Antigravity CLI shares Gemini CLI's file, `~/.gemini/GEMINI.md`; that is untested: no real
   Antigravity session has read it yet.
5. For Claude Code, it also installs the Hands-On hooks in `~/.claude/settings.json`, keeping any already there: one
   makes Claude ask how hands-on to be at the start of every session, the other alerts you only when your choices allow
   it. Claude Code's own alerts are turned off, because a hook cannot stop them. The hooks are untested: no real Claude
   Code session has proven them yet.
6. For OpenAI Codex, it installs the same hooks in `~/.codex/hooks.json`, keeping any already there, and turns off
   Codex's own alerts in `~/.codex/config.toml`. Codex runs a new hook only once you trust it: start `codex`, type
   `/hooks`, and trust the Hands-On ones. These hooks are untested: no real Codex session has proven them yet.
7. For Cursor, now Grok Build, it installs the same hooks in `~/.cursor/hooks.json`, keeping any already there. Cursor
   has no setting a file can change for its own alerts: turn them off in Cursor's settings, so only Hands-On alerts you.
   These hooks are untested: no real Cursor session has proven them yet.
8. For Gemini CLI, it installs the same hooks in `~/.gemini/settings.json`, keeping your settings and any hooks already
   there, and turns off Gemini CLI's own alerts. A settings file with comments is left as it was, and the setup says so.
   These hooks are untested: no real Gemini CLI session has proven them yet.
9. For GitHub Copilot, it writes the same hooks in a file of their own, `~/.copilot/hooks/hands-on.json`, so your other
   hook files are left alone. Copilot has no setting a file can change for its own alerts: turn them off in its settings.
   These hooks are untested: no real Copilot session has proven them yet.

The copy starts from nothing: no results, medals or pictures come with it.

To change the picture or the badge worn, press **Sign in with GitHub** under the name on the page. Only the copy's owner
is let in: GitHub asks once to allow the Shyden Labs Hands-On app, then the page shows who is signed in, with the
controls. Signed in with another account, the page says so and offers to sign in as the owner. The sign-in lasts for
the browser tab, and Sign out ends it.

New versions arrive by themselves: once a day the copy looks for a newer approved release and opens a pull request
for it, which merges itself once the copy's checks pass. The setup makes the token that needs (one repository;
Contents, Pull requests and Workflows) and the rule on `main` that waits for the one `ready` check.

To move the copy to the newest version by hand, run `npm run update`. Like the daily update, it opens a pull request
that merges once the copy's checks pass, waits for it, then reinstalls. It keeps the results, picture and settings;
it stops first if the code has changes not yet committed, so none are lost.

The game's languages are the ones used in the player's active GitHub projects (pushed to in the last 90 days, not
forks or archived). The setup reads them once; after starting in a new language, run `npm run languages` in a
terminal signed in with `gh` to read them again. Recording a result never reads them by itself.

## Using it with an AI assistant

[`skills/hands-on/SKILL.md`](skills/hands-on/SKILL.md) holds the rules, in the open [Agent Skills](https://agentskills.io)
format. It needs no API key of its own.

| Assistant | How to add it | Tested |
| --- | --- | --- |
| Claude Code | Copy `skills/hands-on` into `~/.claude/skills/` | Yes (its hooks: not yet) |
| Aider | `aider --read skills/hands-on/SKILL.md` | Not yet |
| A chat AI that reads no files | Open "For an AI that reads no files" on the page and copy the rules; nothing is enforced | Not yet |
| Any other that reads Agent Skills | Copy `skills/hands-on` into its skills folder | Not yet |

## Working on it

```sh
npm ci
npm run test:coverage && npm run lint && npm run typecheck && npm run format:check
```

Made from [repo-template](https://github.com/shyden-labs/repo-template); how a change reaches `main` is in
[docs/release-process.md](docs/release-process.md). Licensed under [Apache-2.0](LICENSE).
