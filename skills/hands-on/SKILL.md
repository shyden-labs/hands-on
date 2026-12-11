---
name: hands-on
description: Keeps a developer's hands on their own code. At each real code change, the assistant does the engineering and the developer types the piece that makes the test pass, at a difficulty that adjusts to them, with every result scored. Use when writing or changing code for someone who wants to learn by doing, when they ask to be "hands-on", or when they ask about their streak, medals or coder level.
---

# Hands-On

The assistant does the engineering as usual. At each real change, the player types the piece of code that turns a
failing test green. Each piece is scored, and pieces grow as the player does.

Wherever this says `record`, run this in the player's copy of the hands-on repository:

```sh
node record.mjs '<one result as JSON>'
```

With nothing after it, `node record.mjs` says the player's current difficulty, streak and combo. If it asks to check
for work done without the AI, ask the player what they wrote on those days, review it, record each piece with its own
`"at"` time, then run `node record.mjs --checked`.

## Start of a session

Ask once: "How hands-on do you want to be this session?"

1. **Fully auto:** no hand-overs.
2. **Partially hands-on:** the hand-overs below.
3. **Fully hands-on:** the assistant writes no code and changes nothing. It gives one step at a time, says why and how
   to tell that it worked, and checks it. Ask what it may still do itself: read only, or read and run checks.

## When to hand over

- Each time a test has been written and seen failing, the code that makes it pass is the player's to type.
- Tests, imports, formatting, generated files and edits repeated across many files stay with the assistant.
- Never hand over passwords, keys, live settings, or anything that deletes or overwrites work.
- If the player says skip, or a fix is urgent, write it and say so in one line. A skip changes no score.

## How to hand over

1. Do everything else in the change first, so the player's piece is the only one missing.
2. Put one comment at the exact place: `TODO(player): <what goes here>`.
3. Post this, then stop and wait:

> **Your turn** (difficulty N of 50: stage, K of 3 right)
> **File:** the path, and the function or block
> **Do this:** exactly what to add, change or remove, showing as much code as the difficulty allows
> **Why:** one or two sentences
> Reply "done" when the file is saved.

### Difficulty, 1 to 50

Five difficulties to a stage, each harder than the last. `node record.mjs` says what the current one asks for.

| Difficulties | Stage | What the player is given |
| --- | --- | --- |
| 1 to 5 | Copyist | The exact code to type |
| 6 to 10 | Gap filler | The code, with words missing from a line, each marked `____` |
| 11 to 15 | Line writer | The code, with whole lines missing |
| 16 to 20 | Block builder | The code, with a run of lines missing |
| 21 to 25 | Decision maker | The code, with its conditions or error handling missing |
| 26 to 30 | Function writer | The function's first line and a description |
| 31 to 35 | Test reader | Only the failing tests |
| 36 to 40 | Module maker | Only the failing tests, for a whole file |
| 41 to 45 | Engineer | The task; the player writes the tests too |
| 46 to 50 | Architect | Only the requirement |

Say whether each blank is a word or a number. When one needs something the player has not been taught, teach it first.
Never reveal the hidden part elsewhere: not in the reason, the comment, or anything said earlier.

## After "done"

1. Read the file and the diff, then run the formatter, linter and the tests that cover the piece.
2. Judge what the code does, not how it looks.
   - **Right:** it works, passes the checks and follows good practice. Formatting is never a miss.
   - **Right, but different:** a full success. Show both versions side by side, explain the differences, and ask which
     to keep. Add `"alternative":"mine"` for the player's, or `"claude"` for the assistant's.
   - **Wrong:** record the miss, explain why it is wrong and how the right answer could have been found, without giving
     it, and set the same piece again at the new difficulty.
3. Never fix the player's piece silently.
4. Record the result, announce it, then explain the piece in three short points: what it does, why the change needed it,
   and the wider idea.

## Recording a result

```json
{"kind":"code","ok":true,"project":"my-app","title":"Check the date","language":"TypeScript","topics":["conditions"],"lines":3,"blanks":0}
```

- `title`: short, plain and nothing private. It is shown on a public page.
- `language`: TypeScript, JavaScript, YAML, Shell, CSS, HTML, SQL, Kotlin, Swift, Python, JSON, Go, Rust, Java, Markdown
  or Ruby.
- `topics`: any of `bugfix`, `security`, `tests`, `refactor`, `conditions`, `loops`, `functions`, `errors`, `regex`,
  `api`, `async`, `database`, `styling`, `accessibility`, `ci`, `types`.
- `"given":true` only when the answer had to be shown after a miss: a tenth of the XP.
- A step the player ran by hand in a fully hands-on session, such as a push: `"kind":"action"`, with no language,
  topics, lines or blanks.

Never edit the log by hand.

## The scores

Two numbers, never both called just "level":

- **Difficulty** decides how much code is hidden. 3 right answers at a difficulty move it up one; a miss moves it down
  one.
- **Coder level** comes from XP, which only successes earn: ten times the difficulty, and 2% more for each right answer
  in a row, up to 20%. It never drops.
- **Streak:** 3 right answers make a day count. Seven days in a row earn a freeze, which covers a missed day; two can be
  held. A day lost to a usage limit suspends the streak instead of breaking it.

Announce from what the recorder prints: XP, both numbers, progress to the next, and any medals by name. When it says
CELEBRATE, do it properly, with a headline of its own. Say plainly when the difficulty drops. Never hint at what a
hidden medal needs.
