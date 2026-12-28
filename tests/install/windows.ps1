# Proves install.ps1 on a Windows runner, through the exact line a friend pastes (shyden-labs/hands-on#67).
# -Via is where it is pasted: cmd (Command Prompt), powershell (Windows PowerShell 5.1) or pwsh (PowerShell 7).
# The runner's own git, Node and gh are taken off PATH first, so the machine looks like a new one.
param(
    [Parameter(Mandatory)][ValidateSet('cmd', 'powershell', 'pwsh')][string]$Via
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$version = ((Get-Content (Join-Path $root 'install.ps1')) -match "^\`$NodeVersion = '" -replace "^\`$NodeVersion = '([^']+)'$", '$1')
$python = (Get-Command python).Source

function Exit-Proof([string]$Why) {
    Write-Error "FAILED: $Why"
    exit 1
}

# A PATH without the runner's own tools: what a new machine has, plus what the install added for this user.
function Get-NewTerminalPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine') -split ';' |
        Where-Object { $_ -and $_ -notmatch '\\Git\\|\\nodejs|GitHub CLI|\\npm' }
    $user = [Environment]::GetEnvironmentVariable('Path', 'User') -split ';' |
        Where-Object { $_ -and ($_ -match '\\\.hands-on\\' -or $_ -notmatch '\\Git\\|\\nodejs|GitHub CLI|\\npm') }
    ($machine + $user) -join ';'
}
$env:Path = Get-NewTerminalPath
foreach ($tool in 'git', 'node', 'gh') {
    if (Get-Command $tool -ErrorAction SilentlyContinue) { Exit-Proof "the clean machine still has $tool" }
}

# The scripts and a mirror, served locally in place of the release and nodejs.org.
$served = Join-Path $env:RUNNER_TEMP 'served'
New-Item -ItemType Directory -Force (Join-Path $served "mirror\v$version") | Out-Null
Copy-Item (Join-Path $root 'install.ps1') $served
$sums = foreach ($arch in 'x64', 'arm64') {
    $file = "node-v$version-win-$arch.zip"
    Set-Content (Join-Path $served "mirror\v$version\$file") 'not node'
    "$('0' * 64)  $file"
}
Set-Content (Join-Path $served "mirror\v$version\SHASUMS256.txt") $sums
$server = Start-Process $python -ArgumentList '-m', 'http.server', '8000', '--bind', '127.0.0.1', '--directory', $served -PassThru -WindowStyle Hidden
$ready = (Get-Date).AddSeconds(30)
while (-not (Test-NetConnection 127.0.0.1 -Port 8000 -InformationLevel Quiet -WarningAction SilentlyContinue)) {
    if ((Get-Date) -gt $ready) { Exit-Proof 'the local server for the scripts did not start listening on port 8000 within 30 s' }
}

$url = 'http://127.0.0.1:8000/install.ps1'
function Invoke-Pasted([string]$Name, [string]$Answers = '') {
    $out = Join-Path $env:RUNNER_TEMP "$Name.txt"
    $err = Join-Path $env:RUNNER_TEMP "$Name-errors.txt"
    # What the friend types: nothing, or the answers in this file.
    if (-not $Answers) { $Answers = Join-Path $env:RUNNER_TEMP 'nothing.txt'; Set-Content $Answers '' }
    # A window opened by hand gets the system's module folders; this test runs inside PowerShell 7, whose own
    # folders would stop Windows PowerShell 5.1 finding its built-in commands.
    $env:PSModulePath = [Environment]::GetEnvironmentVariable('PSModulePath', 'Machine')
    $process = switch ($Via) {
        'cmd' { Start-Process cmd.exe -ArgumentList "/d /c powershell -ExecutionPolicy ByPass -c `"irm $url | iex`"" -PassThru -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err -RedirectStandardInput $Answers }
        'powershell' { Start-Process powershell.exe -ArgumentList "-NoProfile -Command `"irm $url | iex`"" -PassThru -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err -RedirectStandardInput $Answers }
        'pwsh' { Start-Process pwsh.exe -ArgumentList "-NoProfile -Command `"irm $url | iex`"" -PassThru -NoNewWindow -RedirectStandardOutput $out -RedirectStandardError $err -RedirectStandardInput $Answers }
    }
    # Holding the handle keeps the exit code readable once the process ends (Start-Process without -Wait).
    $null = $process.Handle
    # A run that stops moving fails at a stated ceiling, naming what it last printed, never waits for the job's limit.
    if (-not $process.WaitForExit(240000)) {
        & taskkill.exe /T /F /PID $process.Id | Out-Null
        Exit-Proof "the $Name run did not finish within 240 s. It had printed: $(Get-Content $out -Raw) Errors: $(Get-Content $err -Raw)"
    }
    [pscustomobject]@{ Code = $process.ExitCode; Text = "$(Get-Content $out -Raw)$(Get-Content $err -Raw)" }
}

$env:HANDS_ON_STOP_AT = 'sign-in'
try {
    # A download that does not match its published checksum is refused, and nothing is left installed.
    $env:HANDS_ON_NODE_DIST = 'http://127.0.0.1:8000/mirror'
    $bad = Invoke-Pasted 'bad'
    Remove-Item Env:HANDS_ON_NODE_DIST
    if ($bad.Code -eq 0) { Exit-Proof 'a download with the wrong checksum was accepted' }
    if ($bad.Text -notmatch 'did not match') { Exit-Proof "the wrong checksum was not named: $($bad.Text)" }
    if (Test-Path (Join-Path $HOME '.hands-on\node\node.exe')) { Exit-Proof 'the bad download was left installed' }
    # A checksum that does not match is never tried again (shyden-labs/hands-on#205).
    if ($bad.Text.Contains('trying again')) { Exit-Proof "a download with the wrong checksum was tried again: $($bad.Text)" }
    # A download that fails for a moment is tried again, a pause apart, naming each failure (shyden-labs/hands-on#205): a
    # second local server refuses the first two requests, then answers from the same mirror.
    $flakyPy = Join-Path $env:RUNNER_TEMP 'flaky.py'
    Set-Content $flakyPy @'
import functools, http.server, sys
left = [2]
class Flaky(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if left[0] > 0:
            left[0] -= 1
            self.send_error(503, 'stand-in: busy')
            return
        super().do_GET()
http.server.ThreadingHTTPServer(('127.0.0.1', 8001), functools.partial(Flaky, directory=sys.argv[1])).serve_forever()
'@
    $flaky = Start-Process $python -ArgumentList $flakyPy, $served -PassThru -WindowStyle Hidden
    $ready = (Get-Date).AddSeconds(30)
    while (-not (Test-NetConnection 127.0.0.1 -Port 8001 -InformationLevel Quiet -WarningAction SilentlyContinue)) {
        if ((Get-Date) -gt $ready) { Exit-Proof 'the flaky local server did not start listening on port 8001 within 30 s' }
    }
    $env:HANDS_ON_NODE_DIST = 'http://127.0.0.1:8001/mirror'
    $again = Invoke-Pasted 'again'
    Remove-Item Env:HANDS_ON_NODE_DIST
    Stop-Process -Id $flaky.Id -Force
    if ($again.Code -eq 0) { Exit-Proof "the flaky download run carried on past a bad checksum: $($again.Text)" }
    foreach ($want in 'trying again in 5 s', 'trying again in 15 s', 'did not match') {
        if (-not $again.Text.Contains($want)) { Exit-Proof "a download that failed for a moment did not show $($want): $($again.Text)" }
    }

    # The install names its version, and its bug link sends it with the system (shyden-labs/hands-on#156). Taken from
    # the repository it is no release; stamped as the release workflow stamps it (with Git's own sh), it names that release.
    $form = 'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml'
    $plain = Invoke-Pasted 'plain'
    if ($plain.Code -ne 0) { Exit-Proof "the install stopped with an error: $($plain.Text)" }
    if (-not $plain.Text.Contains('This is Hands-On from outside a release.')) { Exit-Proof "an install from the repository did not say it is no release: $($plain.Text)" }
    if (-not $plain.Text.Contains("$form&system-version=Windows")) { Exit-Proof "the bug link does not send the system: $($plain.Text)" }
    $unstamped = Join-Path $env:RUNNER_TEMP 'unstamped.ps1'
    Copy-Item (Join-Path $served 'install.ps1') $unstamped
    & (Join-Path $env:ProgramFiles 'Git\bin\sh.exe') (Join-Path $root 'scripts/stamp-version.sh') v9.8.7 ((Join-Path $served 'install.ps1') -replace '\\', '/')
    if ($LASTEXITCODE -ne 0) { Exit-Proof 'the install could not be stamped with a version' }
    $stamped = Invoke-Pasted 'stamped'
    Copy-Item $unstamped (Join-Path $served 'install.ps1') -Force
    if ($stamped.Code -ne 0) { Exit-Proof "the stamped install failed: $($stamped.Text)" }
    if (-not $stamped.Text.Contains('This is Hands-On v9.8.7.')) { Exit-Proof "a release's install did not name its version: $($stamped.Text)" }
    if (-not $stamped.Text.Contains("$form&version=v9.8.7&system-version=Windows")) { Exit-Proof "the bug link does not send the version: $($stamped.Text)" }

    # A folder called hands-on that is not a copy is never written into.
    New-Item -ItemType Directory -Force (Join-Path $HOME 'hands-on') | Out-Null
    Set-Content (Join-Path $HOME 'hands-on\mine.txt') 'mine'
    $folder = Invoke-Pasted 'folder'
    if ($folder.Code -eq 0) { Exit-Proof 'it carried on with a hands-on folder that is not a copy' }
    if ($folder.Text -notmatch 'Move or rename that folder') { Exit-Proof "the folder was not named: $($folder.Text)" }
    Remove-Item -Recurse (Join-Path $HOME 'hands-on')

    # From scratch, up to the sign-in.
    $first = Invoke-Pasted 'first'
    if ($first.Code -ne 0) { Exit-Proof "the install stopped with an error: $($first.Text)" }

    # A new terminal finds all four, from the install, Node at the pinned version.
    $env:Path = Get-NewTerminalPath
    $found = & node --version
    if ($found -ne "v$version") { Exit-Proof "a new terminal finds Node $found, not v$version" }
    foreach ($tool in 'node', 'npm', 'gh', 'git') {
        $where = (Get-Command $tool).Source
        if ($where -notmatch '\\\.hands-on\\') { Exit-Proof "a new terminal finds $tool at $where, not the one installed" }
    }
    & npm --version
    & gh --version
    & git --version

    # Run again: everything already there is kept, and it still ends well.
    $again = Invoke-Pasted 'again'
    if ($again.Code -ne 0) { Exit-Proof "the second run failed: $($again.Text)" }
    if ($again.Text -notmatch 'already') { Exit-Proof "the second run did the work again: $($again.Text)" }

    # A tool that never answers stops the install at its stated limit, naming the call, the limit and what was still
    # running, and is not left running (shyden-labs/hands-on#196: one run sat at the tool check until this test's 240 s
    # limit). The stand-in is a real program that only waits, put where the installed git is.
    $git = Join-Path $HOME '.hands-on\git\cmd\git.exe'
    $kept = Join-Path $env:RUNNER_TEMP 'git.exe'
    Move-Item $git $kept
    # Windows PowerShell 5.1 can still build a program (PowerShell 7's Add-Type builds libraries only).
    & powershell.exe -NoProfile -Command "Add-Type -OutputType ConsoleApplication -OutputAssembly '$git' -TypeDefinition 'public static class Waits { public static void Main() { System.Threading.Thread.Sleep(600000); } }'"
    if (-not (Test-Path $git)) { Exit-Proof 'the stand-in git that never answers could not be built' }
    $began = Get-Date
    $hung = Invoke-Pasted 'hung'
    $took = ((Get-Date) - $began).TotalSeconds
    $left = @(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $git })
    $left | ForEach-Object { & taskkill.exe /T /F /PID $_.ProcessId | Out-Null }
    Remove-Item $git
    Move-Item $kept $git
    if ($hung.Code -eq 0) { Exit-Proof "the install carried on past a git that never answers: $($hung.Text)" }
    if (-not $hung.Text.Contains('git --version did not finish within 60 s, so it was stopped.')) { Exit-Proof "the call and its limit were not named: $($hung.Text)" }
    if (-not $hung.Text.Contains('Still running: git.exe')) { Exit-Proof "what was still running was not named: $($hung.Text)" }
    if ($took -gt 120) { Exit-Proof "the stop took $([int]$took) s, not about 60 s" }
    if ($left.Count -gt 0) { Exit-Proof "the git that never answers was left running ($($left.Count) of it)" }
    # A download whose connection stops sending stops the install, naming the download, instead of waiting for ever
    # (shyden-labs/hands-on#267): the Node download points at a server that takes the connection and never answers, and
    # the installed Node is moved aside so the install downloads it again.
    $silentPy = Join-Path $env:RUNNER_TEMP 'silent.py'
    Set-Content $silentPy @'
import socket
server = socket.create_server(('127.0.0.1', 8002))
held = []
while True:
    held.append(server.accept())
'@
    $silent = Start-Process $python -ArgumentList $silentPy -PassThru -WindowStyle Hidden
    $ready = (Get-Date).AddSeconds(30)
    while (-not (Test-NetConnection 127.0.0.1 -Port 8002 -InformationLevel Quiet -WarningAction SilentlyContinue)) {
        if ((Get-Date) -gt $ready) { Exit-Proof 'the server that never answers did not start listening on port 8002 within 30 s' }
    }
    $node = Join-Path $HOME '.hands-on\node'
    $keptNode = Join-Path $env:RUNNER_TEMP 'node-kept'
    Move-Item $node $keptNode
    $env:HANDS_ON_NODE_DIST = 'http://127.0.0.1:8002'
    $began = Get-Date
    $stalled = Invoke-Pasted 'stalled'
    $took = ((Get-Date) - $began).TotalSeconds
    Remove-Item Env:HANDS_ON_NODE_DIST
    Stop-Process -Id $silent.Id -Force
    if (Test-Path $node) { Remove-Item -Recurse -Force $node }
    Move-Item $keptNode $node
    if ($stalled.Code -eq 0) { Exit-Proof "the install carried on past a download that never arrived: $($stalled.Text)" }
    if (-not $stalled.Text.Contains('The download of http://127.0.0.1:8002/')) { Exit-Proof "the download that stopped was not named: $($stalled.Text)" }
    if ($took -gt 200) { Exit-Proof "the stop took $([int]$took) s, not about 2 minutes (3 tries of 30 s, 20 s apart)" }
    # Already signed in (the checks pass the job's token, as no one can type a code here), git then uses gh's sign-in for
    # GitHub (shyden-labs/hands-on#86): an install that left git without it stopped at git's own password prompt.
    if (-not $env:GH_TOKEN) { Exit-Proof "GH_TOKEN is not set: the workflow passes the job's token" }
    $env:HANDS_ON_STOP_AT = 'copy'
    $signed = Invoke-Pasted 'signed'
    if ($signed.Code -ne 0) { Exit-Proof "the signed-in run failed: $($signed.Text)" }
    if ($signed.Text -notmatch 'Stopped before making your copy') { Exit-Proof "it did not stop after signing in: $($signed.Text)" }
    $helper = (& git config --global --get-all credential.https://github.com.helper) -join ' '
    if ($helper -notmatch "gh(\.exe)?'? auth git-credential") { Exit-Proof "git does not use gh's sign-in for GitHub: $helper" }

    # gh fails the same way for a sign-in GitHub refuses and for no answer in its 30 s, and the install read both as
    # signed out (shyden-labs/hands-on#294). The real gh asks GitHub through a server that never answers.
    $silent = Start-Process $python -ArgumentList $silentPy -PassThru -WindowStyle Hidden
    $ready = (Get-Date).AddSeconds(30)
    while (-not (Test-NetConnection 127.0.0.1 -Port 8002 -InformationLevel Quiet -WarningAction SilentlyContinue)) {
        if ((Get-Date) -gt $ready) { Exit-Proof 'the server that never answers did not start again on port 8002 within 30 s' }
    }
    $env:HTTPS_PROXY = 'http://127.0.0.1:8002'
    $slow = Invoke-Pasted 'slow'
    Remove-Item Env:HTTPS_PROXY
    Stop-Process -Id $silent.Id -Force
    if ($slow.Code -ne 0) { Exit-Proof "no answer from GitHub stopped a signed-in install: $($slow.Text)" }
    if (-not $slow.Text.Contains('GitHub did not answer in time')) { Exit-Proof "it did not say GitHub was slow: $($slow.Text)" }
    if ($slow.Text.Contains('one-time code')) { Exit-Proof "it asked a signed-in player to sign in: $($slow.Text)" }
    # A sign-in GitHub refuses is still asked for again.
    $token = $env:GH_TOKEN
    $env:GH_TOKEN = 'ghp_notARealKey'
    $env:HANDS_ON_OPEN_LOG = Join-Path $env:RUNNER_TEMP 'refused-opened.log'
    $refused = Invoke-Pasted 'refused'
    $env:GH_TOKEN = $token
    if (-not $refused.Text.Contains('one-time code')) { Exit-Proof "a refused sign-in was not asked for again: $($refused.Text)" }

    # Signing in from the link (shyden-labs/hands-on#123): gh waited for Enter before it looked for the approval, so one
    # made by clicking the link was never seen, and the install sat still. No one can type a code here, so a stand-in gh
    # records how it was run; the friend's answers come from a file.
    # The stand-in goes in the node folder, which comes before gh's on the install's PATH: gh itself stays, or the
    # install would download it again.
    $bin = Join-Path $HOME '.hands-on\node'
    $real = Join-Path $HOME '.hands-on\gh\bin\gh.exe'
    $log = Join-Path $env:RUNNER_TEMP 'login.log'
    $tried = Join-Path $env:RUNNER_TEMP 'tried'
    $never = Join-Path $env:RUNNER_TEMP 'never'
    $nopages = Join-Path $env:RUNNER_TEMP 'no-pages'
    $localpage = Join-Path $env:RUNNER_TEMP 'local-page'
    # Where the install writes each page it opens, as a CI runner has no browser to open (shyden-labs/hands-on#168).
    $openedlog = Join-Path $env:RUNNER_TEMP 'opened.log'
    $env:HANDS_ON_OPEN_LOG = $openedlog
    # A page GitHub has not published is looked at once, not waited for.
    $env:HANDS_ON_PAGE_WAIT = '0'
    $fake = Join-Path $env:RUNNER_TEMP 'fake-gh.py'
    Set-Content $fake @"
import os, subprocess, sys
args = sys.argv[1:]
if args[:2] == ['auth', 'status']:
    sys.exit(1)
if args[:2] == ['auth', 'setup-git']:
    sys.exit(0)
# The copy's page (GitHub REST API, GET /repos/{owner}/{repo}/pages); with the no-pages file, none can be read.
if args[:2] == ['api', 'repos/{owner}/{repo}/pages']:
    if os.path.exists(r'$nopages'):
        sys.exit(1)
    # With the local-page file, the test's own local server stands for a page GitHub has published (shyden-labs/hands-on#168).
    print('http://127.0.0.1:8000/' if os.path.exists(r'$localpage') else 'https://friend.github.io/hands-on/')
    sys.exit(0)
# The copy's own address, opened at the finish (shyden-labs/hands-on#168); the exact line, measured on the real gh.
if ' '.join(args) == 'repo view --json url --jq .url':
    print('https://github.com/friend/hands-on')
    sys.exit(0)
if args[:2] == ['auth', 'login']:
    # What gh reads: the friend's typing makes it wait for Enter; nothing makes it look for the approval at once.
    # Windows PowerShell 5.1 starts what it pipes with a byte-order mark: that is not typing.
    typed = sys.stdin.buffer.readline().replace(b'\xef\xbb\xbf', b'').strip().decode('utf-8', 'replace')
    with open(r'$log', 'a') as log:
        log.write(' '.join(args) + ' input=' + ('typed ' + typed if typed else 'none') + '\n')
    # The first sign-in fails, as an expired code does; with the never file every one does.
    if os.path.exists(r'$never') or not os.path.exists(r'$tried'):
        open(r'$tried', 'w').close()
        sys.exit(1)
    sys.exit(0)
sys.exit(subprocess.call([r'$real'] + args))
"@
    Set-Content (Join-Path $bin 'gh.cmd') "@`"$python`" `"$fake`" %*`r`n@exit /b %ERRORLEVEL%"
    # Signed out: the job's token would make gh, and the install, see a sign-in already made.
    $token = $env:GH_TOKEN
    Remove-Item Env:GH_TOKEN
    $yes = Join-Path $env:RUNNER_TEMP 'yes.txt'
    $no = Join-Path $env:RUNNER_TEMP 'no.txt'
    # Enter alone first: a yes or no question needs an answer, so it is asked again (shyden-labs/hands-on#140).
    Set-Content $yes '', 'y'
    Set-Content $no 'n'
    $retried = Invoke-Pasted 'retried' $yes
    if ($retried.Code -ne 0) { Exit-Proof "the sign-in tried again did not finish: $($retried.Text)" }
    if ($retried.Text -notmatch 'Try again with a new code') { Exit-Proof "a failed sign-in was not offered again: $($retried.Text)" }
    if (-not $retried.Text.Contains('Try again with a new code? (y/n)')) { Exit-Proof "trying again is not asked as a yes or no: $($retried.Text)" }
    if (-not $retried.Text.Contains('This one needs an answer.')) { Exit-Proof "Enter alone did not ask again: $($retried.Text)" }
    $logins = @(Get-Content $log)
    if ($logins.Count -ne 2) { Exit-Proof "it did not sign in twice: $($logins -join ' | ')" }
    foreach ($login in $logins) {
        if ($login -notmatch '--web.*--scopes workflow.*input=none$') { Exit-Proof "gh was run to wait for Enter, or without the workflow scope: $login" }
    }
    # Answering no stops with the message to run it again, after one try.
    Remove-Item $log
    Set-Content $never ''
    $refused = Invoke-Pasted 'refused' $no
    if ($refused.Code -eq 0) { Exit-Proof "it carried on after the friend said no to trying again: $($refused.Text)" }
    if ($refused.Text -notmatch 'signing in to GitHub did not finish') { Exit-Proof "saying no did not stop with the reason: $($refused.Text)" }
    if (@(Get-Content $log).Count -ne 1) { Exit-Proof "after no it signed in again: $((Get-Content $log) -join ' | ')" }

    # The finish line (shyden-labs/hands-on#137; Shyden, 2026-12-13: "make it celebratory", "better spacing", design D):
    # a boxed banner, carry on as normal, the command that starts the AI, the page's own address, short spaced lines.
    # HANDS_ON_ONLY=finish runs to the end of step 5, then only the ending, over a stand-in copy set up for Claude Code.
    $copy = Join-Path $HOME 'hands-on'
    # A copy is a git repository: the install refuses a hands-on folder that is not one.
    & git init -q $copy
    Copy-Item -Recurse (Join-Path $root 'game'), (Join-Path $root 'start.mjs') $copy
    Set-Content (Join-Path $copy 'choices.json') '{"ai":"claude-code"}'
    $env:HANDS_ON_ONLY = 'finish'
    # A page GitHub has not published within the wait (friend.github.io never answers here): no success screen; it says
    # so, gives the address and what to do, and ends in failure (shyden-labs/hands-on#189; Shyden, 2026-12-13).
    $finish = Invoke-Pasted 'finish'
    if ($finish.Code -eq 0) { Exit-Proof "a page not yet published ended in success: $($finish.Text)" }
    if ($finish.Text.Contains("YOU'RE ALL SET!")) { Exit-Proof "a page not yet published showed the success screen: $($finish.Text)" }
    foreach ($want in 'not published yet', 'https://friend.github.io/hands-on/', 'Settings, Pages') {
        if (-not $finish.Text.Contains($want)) { Exit-Proof "a page not yet published did not show $($want): $($finish.Text)" }
    }
    if (-not (Get-Content $openedlog -Raw).Contains('https://github.com/friend/hands-on')) { Exit-Proof "the repository was not opened: $(Get-Content $openedlog -Raw)" }
    # A page that answers is opened, and only then the fireworks finish (shyden-labs/hands-on#168; Shyden, 2026-12-13,
    # design 4), in bold white on green.
    Set-Content $localpage ''
    $live = Invoke-Pasted 'live'
    Remove-Item $localpage
    if ($live.Code -ne 0) { Exit-Proof "the ending failed with a live page: $($live.Text)" }
    foreach ($want in '*   .    +    *    .   *    +   .    *   .   +    *', "YOU'RE ALL SET!", 'Hands-On is ready.',
        'Keep working on your own projects as normal', '       claude', '       http://127.0.0.1:8000/',
        'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml',
        'Updates come by themselves once a day (on by default).', 'In your hands-on folder, run:',
        '       gh workflow run follow-releases       (update now)',
        '       gh workflow disable follow-releases   (turn updates off)',
        '       gh workflow enable follow-releases    (turn them on again)',
        'Or use the Actions tab of your hands-on repository on GitHub.',
        'https://github.com/shyden-labs/hands-on/blob/main/docs/using.md') {
        if (-not $live.Text.Contains($want)) { Exit-Proof "the ending does not show $($want): $($live.Text)" }
    }
    if (-not $live.Text.Contains("$([char]27)[1;97;42m")) { Exit-Proof "the ending is not in bold white on green: $($live.Text)" }
    if (-not (Get-Content $openedlog -Raw).Contains('http://127.0.0.1:8000/')) { Exit-Proof "the page was not opened: $(Get-Content $openedlog -Raw)" }
    # The success screen comes last (shyden-labs/hands-on#189): the page published and opened first; after the fireworks
    # only carry on as normal and the command that starts the AI, then the pre-release line and bug link.
    $opened = $live.Text.IndexOf('Opening your repository and your page in your browser.')
    $banner = $live.Text.IndexOf("YOU'RE ALL SET!")
    if ($opened -lt 0 -or $opened -gt $banner) { Exit-Proof "the page was not opened before the success screen: $($live.Text)" }
    $after = $live.Text.Substring($banner)
    foreach ($gone in '127.0.0.1:8000', 'Opening your', 'Your repository on GitHub', 'Updates come', 'gh workflow', 'docs/using.md') {
        if ($after.Contains($gone)) { Exit-Proof "after the success screen it still shows $($gone): $after" }
    }
    foreach ($want in 'Keep working on your own projects as normal', '       claude', 'issues/new?template=bug.yml') {
        if (-not $after.Contains($want)) { Exit-Proof "after the success screen it does not show $($want): $after" }
    }
    if ($after.IndexOf('       claude') -gt $after.IndexOf('issues/new?template=bug.yml')) { Exit-Proof "the bug link does not come last: $after" }
    # Widths are counted without the colour codes, which take no room on the screen.
    $lines = ($live.Text -replace "$([char]27)\[[0-9;]*m", '') -split "\r?\n"
    $top = [array]::IndexOf($lines, ($lines | Where-Object { $_.Contains('*   .    +') } | Select-Object -First 1))
    $ending = $lines[$top..($lines.Count - 1)]
    $wide = @($ending | Where-Object { $_.Length -gt 80 })
    if ($wide.Count) { Exit-Proof "a line of the ending is wider than 80 columns: $($wide -join ' | ')" }
    if (@($ending | Where-Object { $_ -eq '' }).Count -lt 6) { Exit-Proof "the ending's blocks are not spaced apart: $($ending -join ' | ')" }
    # A page whose address cannot be read is pointed to, and the ending still finishes.
    Set-Content $nopages ''
    $nopage = Invoke-Pasted 'nopage'
    if ($nopage.Code -ne 0) { Exit-Proof "the ending failed without the page: $($nopage.Text)" }
    if (-not $nopage.Text.Contains('Settings, Pages')) { Exit-Proof "without the page's address it did not say where to find it: $($nopage.Text)" }
    Remove-Item Env:HANDS_ON_ONLY, Env:HANDS_ON_OPEN_LOG, Env:HANDS_ON_PAGE_WAIT
    Remove-Item -Recurse -Force $copy, $nopages

    # A copy made earlier is brought up to the newest release before its setup runs (shyden-labs/hands-on#138). Its
    # GitHub repository is a bare one here, and a stand-in gh answers for it: the original's newest release is v0.4.0
    # and the copy's own v0.1.0; the update's pull request is open on the first look and merged on the next, when the
    # stand-in moves the bare repository's main to it, as GitHub's merge would. HANDS_ON_NEWEST gives the code under test
    # as the newest release's, and HANDS_ON_STOP_AT=setup stops before the setup, which asks questions.
    $origin = Join-Path $env:RUNNER_TEMP 'friend-hands-on.git'
    $looked = Join-Path $env:RUNNER_TEMP 'looked'
    $stuck = Join-Path $env:RUNNER_TEMP 'never-merges'
    $newest = Join-Path $env:RUNNER_TEMP 'copy-newest'
    $calls = Join-Path $env:RUNNER_TEMP 'gh.log'
    & git init -q --bare $origin
    & git --git-dir=$origin symbolic-ref HEAD refs/heads/main
    & git init -q $copy
    & git -C $copy symbolic-ref HEAD refs/heads/main
    & git -C $copy remote add origin $origin
    New-Item -ItemType Directory -Force (Join-Path $copy '.github') | Out-Null
    Set-Content (Join-Path $copy 'README.md') 'An old copy'
    Set-Content (Join-Path $copy '.gitignore') '/choices.json'
    Set-Content (Join-Path $copy '.github\dependabot.yml') "  - package-ecosystem: 'npm'", '    open-pull-requests-limit: 10'
    & git -C $copy add -A
    & git -C $copy -c user.name=Friend -c user.email=friend@example.com commit -q -m 'An old copy'
    & git -C $copy push -q --set-upstream origin main 2>$null
    # Left on an update branch never pushed, as an earlier run that stopped leaves it (shyden-labs/hands-on#160).
    & git -C $copy switch -q -c update/v0.4.0
    Set-Content (Join-Path $copy 'choices.json') '{"ai":"claude-code"}'
    $bringer = Join-Path $env:RUNNER_TEMP 'bring-gh.py'
    # Each line it answers is one the real gh was measured to accept, 2026-12-13 (shyden-labs/hands-on#161): a field
    # gh does not have fails here as it fails for a player, by going to the real gh.
    Set-Content $bringer @"
import os, re, subprocess, sys
args = sys.argv[1:]
line = ' '.join(args)
with open(r'$calls', 'a') as calls:
    calls.write('gh ' + line + '\n')
answers = {
    'release view --repo shyden-labs/hands-on --json tagName --jq .tagName': 'v0.4.0',
    'release view --json tagName --jq .tagName': 'v0.4.0' if os.path.exists(r'$newest') else 'v0.1.0',
    'pr list --head update/v0.4.0 --state all --json number,state,isCrossRepository': '[]',
    'api repos/{owner}/{repo} --jq .allow_auto_merge': 'true',
    'pr view 1 --json url --jq .url': 'https://github.com/friend/hands-on/pull/1',
}
if args[:2] in (['auth', 'status'], ['auth', 'setup-git']) or re.fullmatch(r'pr merge 1 --match-head-commit [0-9a-f]{40} --auto --squash', line):
    sys.exit(0)
if line.startswith('pr create --head update/v0.4.0 --title chore: update to v0.4.0 (Refs shyden-labs/hands-on#66) --body '):
    print('https://github.com/friend/hands-on/pull/1')
    sys.exit(0)
if line in answers:
    print(answers[line])
    sys.exit(0)
if line == 'pr view 1 --json state --jq .state':
    if os.path.exists(r'$stuck') or not os.path.exists(r'$looked'):
        open(r'$looked', 'w').close()
        print('OPEN')
        sys.exit(0)
    subprocess.check_call(['git', '--git-dir=' + r'$origin', 'update-ref', 'refs/heads/main', 'refs/heads/update/v0.4.0'])
    print('MERGED')
    sys.exit(0)
sys.exit(subprocess.call([r'$real'] + args))
"@
    # Node starts gh as gh.exe and never finds a gh.cmd, so this stand-in is a small program that hands each call to the
    # script above, built with the C# compiler that comes with Windows' .NET Framework.
    $shim = Join-Path $env:RUNNER_TEMP 'gh-shim.cs'
    Set-Content $shim @"
using System.Diagnostics;
using System.Linq;
class Gh {
    static string Quote(string arg) { return "\"" + arg.Replace("\"", "\\\"") + "\""; }
    static int Main(string[] args) {
        var start = new ProcessStartInfo(@"$python", Quote(@"$bringer") + " " + string.Join(" ", args.Select(Quote)));
        start.UseShellExecute = false;
        var run = Process.Start(start);
        run.WaitForExit();
        return run.ExitCode;
    }
}
"@
    $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    $built = & $csc /nologo /target:exe "/out:$(Join-Path $bin 'gh.exe')" $shim
    if ($LASTEXITCODE -ne 0) { Exit-Proof "the stand-in gh could not be built: $built" }
    Set-Content $calls ''
    $env:HANDS_ON_STOP_AT = 'setup'
    $env:HANDS_ON_NEWEST = $root
    $brought = Invoke-Pasted 'brought'
    if ($brought.Code -ne 0) { Exit-Proof "the install over an older copy failed: $($brought.Text)" }
    foreach ($want in 'Your copy is on v0.1.0; the newest is v0.4.0. Updating it first.', "Waiting for your copy's checks", 'Watch them at https://github.com/friend/hands-on/pull/1/checks',
        'Your copy is now on v0.4.0.', 'Stopped before setting up your copy, as asked.') {
        if (-not $brought.Text.Contains($want)) { Exit-Proof "the install over an older copy did not say $($want): $($brought.Text)" }
    }
    if ((Get-Content $calls -Raw) -notmatch 'gh pr merge 1 --match-head-commit [0-9a-f]{40} --auto --squash') { Exit-Proof "the update was not set to merge itself: $(Get-Content $calls -Raw)" }
    $last = & git -C $copy log -1 --format=%s
    if ($last -ne 'chore: update to v0.4.0 (Refs shyden-labs/hands-on#66)') { Exit-Proof "the copy's main is not the update: $last" }
    if ((& git -C $copy rev-parse --abbrev-ref HEAD) -ne 'main') { Exit-Proof 'the copy was left off its main' }
    # Only Hands-On's own lines, and no update branch left behind once it merged (shyden-labs/hands-on#209).
    if ($brought.Text -match "(?m)^(Switched to|From |To |remote:| \* (tag|\[new branch\])|Already on|Your branch)") { Exit-Proof "the update printed git's own lines: $($brought.Text)" }
    $left = & git -C $copy branch --list 'update/*'
    if ($left) { Exit-Proof "the merged update's branch was left in the copy: $left" }
    if (-not (Test-Path (Join-Path $copy 'setup.mjs'))) { Exit-Proof "the copy does not hold the newest release's files" }
    if ((Get-Content (Join-Path $copy '.github\dependabot.yml') -Raw) -notmatch 'open-pull-requests-limit: 0') { Exit-Proof "the copy's Dependabot version updates were not kept off" }
    if ((Get-Content (Join-Path $copy 'choices.json') -Raw).Trim() -ne '{"ai":"claude-code"}') { Exit-Proof "the player's settings were not kept" }
    # Already on the newest release: nothing is opened, and it goes straight on.
    Set-Content $newest ''
    Set-Content $calls ''
    $fresh = Invoke-Pasted 'newest'
    if ($fresh.Code -ne 0) { Exit-Proof "the install over a new copy failed: $($fresh.Text)" }
    if (-not $fresh.Text.Contains('Your copy is on the newest version, v0.4.0.')) { Exit-Proof "a new copy was not said to be new: $($fresh.Text)" }
    if ((Get-Content $calls -Raw) -match 'gh pr') { Exit-Proof "a new copy was updated again: $(Get-Content $calls -Raw)" }
    # An update that never merges stops the install, naming the update, before the setup runs old code.
    Remove-Item $newest
    Set-Content $stuck ''
    $env:HANDS_ON_UPDATE_WAIT = '10'
    $held = Invoke-Pasted 'stuck'
    if ($held.Code -eq 0) { Exit-Proof "the install carried on with an update that did not merge: $($held.Text)" }
    foreach ($want in "Your copy's update has not merged yet: https://github.com/friend/hands-on/pull/1",
        'your copy could not be brought up to the newest version') {
        if (-not $held.Text.Contains($want)) { Exit-Proof "a stuck update did not say $($want): $($held.Text)" }
    }
    if ($held.Text.Contains('Setting up your copy')) { Exit-Proof 'the setup ran after the update failed' }
    if ((& git -C $copy rev-parse --abbrev-ref HEAD) -ne 'main') { Exit-Proof 'a stuck update left the copy off its main' }
    Remove-Item Env:HANDS_ON_STOP_AT, Env:HANDS_ON_NEWEST, Env:HANDS_ON_UPDATE_WAIT
    Remove-Item -Recurse -Force $copy, $origin, $stuck, $looked
    Remove-Item (Join-Path $bin 'gh.exe')

    Remove-Item (Join-Path $bin 'gh.cmd'), $never
    $env:GH_TOKEN = $token
    Write-Output "Proven in $Via."
}
finally {
    Stop-Process -Id $server.Id
}
