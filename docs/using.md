# Using Hands-On

> **Pre-release.** Hands-On is still being built, so there may be bugs. If anything goes wrong, please
> [report it](https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml), with screenshots or a video: drag them into the form.

Once it is installed, Hands-On needs nothing from you: keep working on your own projects with your coding AI as
normal. This page says how your copy stays up to date and how to change it. Each command below is run in a terminal,
in your `hands-on` folder (the one the install made in your home folder).

## Updates

Updates are **on by default**. Once a day your copy looks for a newer approved release of Hands-On and opens a pull
request for it in your `hands-on` repository on GitHub. The pull request merges by itself once your copy's checks pass,
and your page shows the new version a few minutes later.

- **Update now**, without waiting for the daily look: `gh workflow run follow-releases`
- **Turn automatic updates off**: `gh workflow disable follow-releases`
- **Turn them on again**: `gh workflow enable follow-releases`

You can do the same on GitHub: open your `hands-on` repository, then **Actions**, then **follow-releases**. The
**...** menu there has **Disable workflow** and **Enable workflow**, and **Run workflow** updates now.

Updates use a key you made during setup (the secret `HANDS_ON_UPDATE_TOKEN`). If that key is deleted, revoked or
expires, the daily look fails and its run on GitHub says so at the top. With GitHub's notifications for Actions on (the
default), GitHub also tells you the run failed. To save a new key, run this in your `hands-on` folder:

```sh
npm run setup -- --new-token
```

With updates off, **Run workflow** cannot start either: turn updates on again first, then update now.

## Settings

Run `npm run settings` to change any of your choices: what the AI calls you, how hands-on to be by default,
notifications and the sound. Your answers stay on your computer, in `choices.json` in your `hands-on` folder, and are
never published.

## Your picture and badge

To change your picture or the badge you wear, press **Sign in with GitHub** under your name on your page. GitHub asks
once to allow the Shyden Labs Hands-On app; then the page shows that you are signed in, and the controls appear. Only
the account that owns your copy can sign in to change it: with another account, the page says so and offers to sign
in as you. You stay signed in for that browser tab, and Sign out ends it.

The button on your picture opens both: change the picture, or pick an unlocked badge to wear. Pick **No badge** to take
it off. A badge saves as soon as you pick it.

## Languages

The game's languages are the ones used in your active GitHub projects (pushed to in the last 90 days, not forks or
archived). The setup reads them once. After you start coding in a new language, run `npm run languages` to read them
again.
