# Installing Hands-On

> **Pre-release.** Hands-On is still being built, so there may be bugs. If anything goes wrong, please
> [report it](https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml), with screenshots or a video: drag them into the form.

One command installs everything Hands-On needs and makes your own copy. It takes about ten minutes. You need:

- a computer running Windows 10 or 11, macOS, or Linux, connected to the internet;
- a GitHub account. If you have none, the command lets you make one for free along the way.

Find your computer below and follow its steps in order. You do not need to understand the command: copying and
pasting it is enough.

- [Windows](#windows)
- [Mac](#mac)
- [Linux](#linux)
- [When something else appears](#when-something-else-appears)

## Windows

You can use either PowerShell or Command Prompt. PowerShell is the easier one.

### With PowerShell

1. **Open PowerShell.** Press the Windows key (the key with the Windows logo, bottom left of the keyboard), type
   `powershell`, and press Enter. A window opens with a dark blue or black background and a line ending in `>`,
   such as `PS C:\Users\Sam>`. This is where commands are typed.
2. **Copy the command.** Select all of this line and copy it (Ctrl+C):

   ```powershell
   irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex
   ```

3. **Paste it.** Click inside the PowerShell window, then right-click once: the command appears after the `>`.
   (Ctrl+V works too.)
4. **Press Enter.** Lines starting with `Step 1 of 9` appear. Go on to [What happens next](#what-happens-next).

### With Command Prompt

1. **Open Command Prompt.** Press the Windows key, type `cmd`, and press Enter. A window opens with a black
   background and a line ending in `>`, such as `C:\Users\Sam>`.
2. **Copy the command.** Select all of this line and copy it (Ctrl+C):

   ```bat
   powershell -ExecutionPolicy ByPass -c "irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex"
   ```

3. **Paste it.** Click inside the window, then right-click once: the command appears after the `>`.
4. **Press Enter.** Lines starting with `Step 1 of 9` appear. Go on to [What happens next](#what-happens-next).

## Mac

1. **Open Terminal.** Press Cmd+Space (the Command key and the space bar together), type `terminal`, and press
   Enter. A small white or black window opens with a line ending in `%`, such as `sam@Sams-MacBook ~ %`.
2. **Copy the command.** Select all of this line and copy it (Cmd+C):

   ```sh
   curl -fsSL https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh
   ```

3. **Paste it.** Click inside the Terminal window and press Cmd+V: the command appears after the `%`.
4. **Press Enter.** Lines starting with `Step 1 of 9` appear.
5. **If a window from Apple asks to install "command line developer tools"**, press **Install**, then **Agree**,
   and wait until it says it is done (it can take several minutes). Terminal waits for it and then carries on.
6. Go on to [What happens next](#what-happens-next).

## Linux

1. **Open a terminal.** Press Ctrl+Alt+T. If nothing opens, open your list of applications and search for
   `terminal`. A window opens with a line ending in `$`, such as `sam@laptop:~$`.
2. **Copy the command.** Select all of this line and copy it (Ctrl+C):

   ```sh
   curl -fsSL https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh
   ```

3. **Paste it.** Click inside the terminal and press Ctrl+Shift+V (in a terminal, Ctrl+V alone does not paste):
   the command appears after the `$`.
4. **Press Enter.** Lines starting with `Step 1 of 9` appear.
5. **If it says `curl: not found`**, use this command instead, the same way:

   ```sh
   wget -qO- https://github.com/shyden-labs/hands-on/releases/latest/download/install.sh | sh
   ```

6. **If it asks for your password**, type the password you use to log in to this computer and press Enter.
   Nothing shows while you type: that is normal. It is needed once, to install git.
7. Go on to [What happens next](#what-happens-next).

## What happens next

The command shows each step as it goes, from `Step 1 of 9` to `Step 9 of 9`.

1. **Steps 1 to 5** install Node, GitHub's gh tool and git. Nothing needs doing: wait for `Step 6 of 9`.
2. **Step 6, signing in to GitHub.** Your web browser opens GitHub's sign-in page, and the window shows a one-time
   code of eight letters and numbers, such as `A1B2-C3D4`. Sign in, or press **Create an account** and follow
   GitHub's steps. Type the code when GitHub asks for it, then press **Authorize**. The window carries on by itself.
   If no browser opens, open the address the window shows. If the sign-in does not finish (the code ran out, or you
   pressed Cancel), the window asks `Try again with a new code? (y/n)`: type `y` and press Enter to get a new code.
3. **Step 7** makes your own copy of Hands-On on GitHub and on this computer, in a folder called `hands-on` in
   your home folder.
4. **Step 8** asks two questions: the name your page shows, and which coding AI you use. Type each answer and press
   Enter. Everything else starts with a sensible setting, and you can change any of it later (see below).
   Run again on a copy that is already set up, it keeps your answers and asks only a question it has no answer to
   yet, saying `Your answers were kept: change them with npm run settings`.
   Then it opens a GitHub page to make a token, so new versions of Hands-On reach your copy by themselves. On that
   page, under "Repository access", pick "Only select repositories" and choose `hands-on`, press "Generate token",
   copy it, and paste it into the window. It shows as stars, one for each character: Backspace takes one away. Press Enter.
5. **Step 9** shows a box saying `YOU'RE ALL SET!`. That is success. Under it are the command that starts your
   coding AI and your page's address. Open a new window, so it finds everything just installed, and run that command.

Your page appears a few minutes later. Its address is on GitHub: open your `hands-on` repository, then
**Settings**, then **Pages**.

## When something else appears

- **A line starting `That did not work:`** says what went wrong, and the line after it says what to do. Do that,
  then paste the same command again and press Enter. Running it again is always safe: whatever is already done is
  kept.
- **`... already exists and is not a copy of Hands-On`**: you already have a folder called `hands-on` in your home
  folder. Rename it (for example to `hands-on-old`), then run the command again.
- **Windows says `running scripts is disabled on this system`**: use the
  [Command Prompt](#with-command-prompt) command instead.
- **The browser did not open at step 6**: go to `https://github.com/login/device` in your browser yourself and
  type the code there.
- **Nothing happens for more than ten minutes** (and no Apple window is waiting on a Mac): press Ctrl+C to stop
  it, then run the command again.

## Changing your settings later

In a terminal, go to your `hands-on` folder and run `npm run settings`. It lists every setting with its value: your
name and a line about you on your page, what the AI calls you, which coding AI you use, how
hands-on to be by default, what the AI may do in fully hands-on, when to be notified, and the sound. Type a setting's
number to change it, and press Enter on its own when you are done.
