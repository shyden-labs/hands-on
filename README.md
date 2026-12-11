# Hands-On

**Progress page:** [progress.shyden.co.uk](https://progress.shyden.co.uk)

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
| `page.html` | The progress page's template. |

Recording a result:

```sh
node record.mjs '{"kind":"code","ok":true,"project":"demo","title":"My first piece","language":"TypeScript","topics":["bugfix"],"lines":3,"blanks":0}'
```

Results, the profile picture and the built page are the player's own, so they are never committed to `main`.

## Working on it

```sh
npm ci
npm run test:coverage && npm run lint && npm run typecheck && npm run format:check
```

Made from [repo-template](https://github.com/shyden-labs/repo-template); how a change reaches `main` is in
[docs/release-process.md](docs/release-process.md). Licensed under [Apache-2.0](LICENSE).
