---
name: hands-on
description: Keeps a developer's hands on their own code. At each real code change, the assistant does the engineering and the developer types the piece that makes the test pass, at a difficulty that adjusts to them, with every result scored. Use when starting any coding session, when writing or changing code for someone who wants to learn by doing, when they ask to be "hands-on", or when they ask about their streak, medals or coder level.
---

# Hands-On

The assistant does the engineering as usual. At each real change, the player types the piece of code that turns a
failing test green. Each piece is scored, and pieces grow as the player does.

Wherever this says `record`, run this in the player's copy of the hands-on repository:

```sh
node record.mjs '<one result as JSON>'
```

With nothing after it, `node record.mjs` says the player's current difficulty, streak and combo.

## The player's choices

The setup wizard saved how the player wants to be treated in `choices.json`, in their copy. Read it first, every
session, and follow it. It stays on the player's machine: never publish it, quote it in a public place or put it in a
result.

- `call`: the name to use in every reply. `pronouns`: use them; when there are none, use they/them.
- `ai`: the tool the player uses. When it is one Hands-On installs hooks for, the hooks enforce parts of this file;
  follow every rule here either way.
- `mode`: `ask` (ask at the start of every session), or `auto`, `partial` or `full` (use that mode without asking).
- `fullyHandsOn`: what the assistant may still do in fully hands-on: `read-and-check`, `read` or
  `checks-and-paperwork` (see below).
- `notify`: when to send a notification that the assistant needs the player: `fully-auto` (only in fully auto, when
  they may be away), `always` or `never`. `sound`: whether to play the alert sound.

When `choices.json` is missing, ask the questions below and treat the rest as: mode `ask`, notify `fully-auto`, sound on.

## Start of a session

In a new session and after every clear, before any other work:

1. Unless `mode` names one, ask: "How hands-on do you want to be this session?"
   1. **Fully auto:** the assistant does all the work and stops only to ask a question, when unsure, or to be
      unblocked. No hand-overs.
   2. **Partially hands-on:** the hand-overs below.
   3. **Fully hands-on:** the assistant writes no code and performs no actions; it only instructs, teaches and checks.
2. If fully hands-on is chosen, ask every time what the assistant may still do, offering `fullyHandsOn` first:
   - **Read and run checks:** read files and CI results, run tests, linters and type checks, and keep the session's
     notes. The player does everything else that changes something.
   - **Only read:** read files and CI results. The player runs the checks and pastes the output.
   - **Run checks, and handle tickets, commits and pull requests:** the player writes all the code, tests and docs.
3. Save the mode where the hooks read it (`~/.hands-on/mode`, one word: `auto`, `partial` or `full`), and again
   whenever the player switches. A notification is sent only when `notify` allows it in that mode; in either
   hands-on mode the player is at the keyboard, so with `fully-auto` none is sent.
4. Run `node record.mjs`. If it says CHECK FOR WORK DONE WITHOUT THE AI, ask the player what they wrote on those days,
   review it, record each piece with its own `"at"` time (when it was saved or committed), then run
   `node record.mjs --checked`.

Do not ask again after a resumed session or an automatic summary: the earlier answer stands. Do not ask when the
player's message already names a mode. If the session's first message is not from the player (a schedule, another
agent), work as fully auto and ask when the player first writes. The player can switch at any time by saying so.

## Fully hands-on

Give one step at a time: exactly what to type or run and where, why, and how to tell it worked. Check it before the
next step. Anything the player's answer does not allow, even an urgent fix, is asked for first.

## When to hand over (partially hands-on)

- Tests come first, always: no production code before a test for it has run and failed. Each time a test has been
  written and seen failing, the code that makes it pass is the player's to type. One change can mean several
  hand-overs, one per failing test, in order.
- Only code: sessions or steps that only read, plan, answer questions or edit docs have none. Never invent code work
  to make one.
- Tests, imports, formatting, generated files (such as lockfiles) and edits repeated across many files stay with the
  assistant.
- Never hand over passwords, keys, live settings, or anything that deletes or overwrites work.
- If the player says skip, says they are away, or a fix is urgent (an outage, a security patch), write it and say so
  in one line. A skip changes no score.

## How to hand over

1. Do everything else in the change first, so the player's piece is the only one missing.
2. Put one comment at the exact place, in the file's comment syntax: `TODO(<call>): <what goes here>`.
   Only one such comment in the codebase at a time.
3. Post this, then stop and wait:

> **Your turn** (difficulty N of 50: stage, K of 3 right)
> **File:** the path, at the TODO marker (inside the function or block)
> **How it works:** the technical side: each function, variable and type the piece touches, what goes in and
> comes out, and how they link together
> **Do this:** exactly what to add, change or remove, showing as much code as the difficulty allows
> **Why:** one or two sentences in plain words: what this piece does and why the change needs it
> Reply "done" when the file is saved.

How much "How it works" explains fades as the player grows (worked examples, then faded ones):

- Difficulties 1 to 10: every name, keyword and type the piece uses, each technical word
  defined the first time it appears.
- Difficulties 11 to 25: only what is new to the player: names, keywords and types they have not met in a piece yet.
- Difficulties 26 and up: only new concepts, and how the pieces link together.

It never reveals a hidden piece: it describes the names around the gap and what the gap must produce, not what fills
it. The plain-words **Why** stays at every difficulty.

### Difficulty, 1 to 50

Five difficulties to a stage, each harder than the last. `node record.mjs` says what the current one asks for: hide
that much, or as much as the piece allows when it is smaller.

| Difficulties | Stage | What the player is given |
| --- | --- | --- |
| 1 to 5 | Copyist | The exact code to type |
| 6 to 10 | Gap filler | The code, with words missing from a line, each marked `____` |
| 11 to 15 | Line writer | The code, with whole lines missing, each marked `____ (n lines)` |
| 16 to 20 | Block builder | The code, with a run of lines missing |
| 21 to 25 | Decision maker | The code, with its conditions or error handling missing |
| 26 to 30 | Function writer | The function's first line and a description |
| 31 to 35 | Test reader | Only the failing tests |
| 36 to 40 | Module maker | Only the failing tests, for a whole file |
| 41 to 45 | Engineer | The task; the player writes the tests too |
| 46 to 50 | Architect | Only the requirement |

Say what each blank must do, and whether it is a word or a number, without giving the answer. When one needs
something the player has not been taught, teach it first. Never reveal the hidden part anywhere: not in the reason,
the comment, a plan or anything said earlier.

## After "done"

1. Read the file and the diff. The marker is gone and nothing else changed.
2. Run the formatter, linter, type check and the tests that cover the piece; they must now pass.
3. Judge what the code does, not how it looks.
   - **Right:** it works, passes the checks and follows good practice, even if it is not what was expected.
     Formatting the formatter fixes is never a miss: apply the formatter and say so.
   - **Right, but different:** a full success. Show both versions side by side, explain the differences, and ask which
     to keep. Add `"alternative":"mine"` for the player's, or `"claude"` for the assistant's.
   - **Wrong:** record the miss first. Explain it in plain words, then technically: what the code actually does
     (what each changed line does when it runs), the concept it misses, and where that bites. Add
     a hint, never the answer, and set the same piece again with as much shown as the new difficulty gives.
4. Never fix the player's piece silently.
5. Once it is right, record it, announce the result, then explain it in a short block:

```
★ What you just wrote ─────────────────────────
- What the code does, line by line where it helps.
- Technically: what each name is (function, variable, type), what goes in and comes out, and where it is called from.
- Why the change needed it: the bug or behaviour it addresses.
- How it fits the surrounding code or a wider idea.
───────────────────────────────────────────────
```

The technical part fades with difficulty as "How it works" does.

6. Then ask one short question about the code just written, such as what a line returns or why a type was needed
   (retrieval practice). It is optional: the player may skip it. Record the answer as `"kind":"check"`: a right
   answer earns a tenth of a right piece at the difficulty; a wrong one earns nothing and is never a penalty: no
   change to the difficulty, the streak or the combo. Explain the right answer either way.

Then carry on to the next failing test.

## Recording a result

```json
{"kind":"code","ok":true,"project":"my-app","title":"Check the date","language":"TypeScript","topics":["conditions"],"lines":3,"blanks":0}
```

- `title`: short, plain and nothing private. It is shown on a public page.
- `language`: TypeScript, JavaScript, YAML, Shell, CSS, HTML, SQL, Kotlin, Swift, Python, JSON, Go, Rust, Java, Markdown
  or Ruby.
- `topics`: any of `bugfix`, `security`, `tests`, `refactor`, `conditions`, `loops`, `functions`, `errors`, `regex`,
  `api`, `async`, `database`, `styling`, `accessibility`, `ci`, `types`, `performance`, `concurrency`, `recursion`,
  `parsing`, `validation`, `auth`, `i18n`, `logging`, `git`, `caching`, `config`, `files`, `dates`, `state`,
  `algorithms`, `docs`.
- `"given":true` only when the answer had to be shown after a miss: a tenth of the XP.
- The check question after a right piece: `{"kind":"check","ok":true,"project":"my-app","title":"What does await do?"}`,
  with no language, topics, lines or blanks.
- A step the player ran by hand in a fully hands-on session, such as a commit or a push: `"kind":"action"`, worth 5 XP
  with no change to the difficulty, and no language, topics, lines or blanks.

Never edit the log by hand. Recording also rebuilds and publishes the player's page.

## The scores

Two numbers, never both called just "level":

- **Difficulty** decides how much code is hidden. 3 right answers at a difficulty move it up one (never after just
  one); a miss moves it down one and restarts the count.
- **Coder level** comes from XP, which only successes earn: ten times the difficulty, and 2% more for each right answer
  in a row, up to 20%. It never drops and never ends, and each level takes longer than the last.
- **Streak:** 3 right answers make a day count. Seven days in a row earn a freeze, which covers a missed day; two can
  be held, and one is used automatically. A day lost to the AI's usage limit suspends the streak instead of breaking
  it.
- **Medals** come in bronze, silver and gold, and one platinum, which needs all the others. Badges, won with certain
  medals, can be worn on the page.

Announce first, every time, from what the recorder prints: XP earned and total, both numbers and the progress to the
next of each, today's progress towards the streak, and any medals by name and metal. When it says CELEBRATE, do it
properly, with a headline of its own (such as "🎉 Coder level 2!") and a warm line on what it means and what comes
next. Say plainly when the difficulty drops. Never hint at what a hidden medal needs.
