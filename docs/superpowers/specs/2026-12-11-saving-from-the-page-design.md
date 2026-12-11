# Saving from the public page (shyden-labs/hands-on#4)

**Why.** GitHub Pages serves files and saves nothing, but the owner must be able to change their picture and badge from the
page, on any device, and see the change at once.

**Approaches.** A GitHub key pasted into the page (picked by Shyden, 2026-12-11: no server, no cost, the same for every copy);
a GitHub sign-in (needs a server, as GitHub's sign-in calls refuse a web page); editing on the laptop only (no phone).

**Design.**

- The built page knows its repository (`GITHUB_REPOSITORY`, which GitHub sets in the pages workflow). A page built anywhere
  else has none, and offers no editing.
- `game/store.ts` reads and saves one file on the `results` branch through GitHub's contents API. The recorder puts it in the page.
- The owner opens the page at `#edit`. The first save asks for the key, which that browser then keeps; a key GitHub refuses is
  forgotten. The key is a fine-grained one, for this repository only, with Contents: read and write.
- `photo.jpg`, `badge.txt` and `seen.json` (the medals already looked at) are saved. Each shows at once to the owner, and to
  visitors from `raw.githubusercontent.com`, which may be five minutes behind.
- When a result is recorded, a file the page has changed since the last publish replaces the laptop's copy, so neither
  overwrites the other. If both changed, the page's wins.
- Pasting a link to a picture goes: an AI session used to fetch it, and a web page may not read another site's pictures.

**Safety.** `main`'s ruleset refuses a direct push, whatever the key. Shyden's page is served from its own address, so no other
Pages site in the organisation can read the key.
