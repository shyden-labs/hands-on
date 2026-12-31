# Hands-On's install command for Windows (shyden-labs/hands-on#67). Paste into PowerShell:
#   irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex
# or into Command Prompt:
#   powershell -ExecutionPolicy ByPass -c "irm https://github.com/shyden-labs/hands-on/releases/latest/download/install.ps1 | iex"
# Step-by-step help: https://github.com/shyden-labs/hands-on/blob/main/docs/install.md
#
# It puts Node, GitHub's gh tool and git in .hands-on in the home folder (no administrator needed), signs in to
# GitHub, makes the person's own copy of Hands-On in hands-on and runs its setup. Run it again at any time:
# whatever is already done is kept. Written for Windows PowerShell 5.1 and PowerShell 7 alike.
#
# HANDS_ON_NODE_DIST: where Node is downloaded from (a mirror of nodejs.org/dist), like nvm's NVM_NODEJS_ORG_MIRROR.
# HANDS_ON_STOP_AT=sign-in: stop before signing in to GitHub; =copy: stop after it; =setup: stop before the setup
# (the automatic checks use them). HANDS_ON_NEWEST: a folder holding the newest release's code, used instead of
# downloading it (the automatic checks give the code under test).
# HANDS_ON_PAGE_WAIT: seconds the finish waits for GitHub to publish the copy's page (3 minutes; the checks use 0).
# HANDS_ON_OPEN_LOG: a file each page is written to instead of opened (the checks have no browser).
# HANDS_ON_ONLY=finish: after step 5, show only the ending (the automatic checks use it).
# HANDS_ON_REPO: the copy's repository and folder name (hands-on when unset), for a second copy beside the first.
# GITHUB_TOKEN: used, when set, to read git's newest release from GitHub's API.

$NodeVersion = '26.15.1'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

# The copy's repository and folder name (shyden-labs/hands-on#336): HANDS_ON_REPO lets a second copy sit beside the first.
$copyName = if ($env:HANDS_ON_REPO) { $env:HANDS_ON_REPO } else { 'hands-on' }

$script:HandsOn = @{
    Template = 'shyden-labs/hands-on'
    # The release this script is attached to, stamped by scripts/stamp-version.sh when the release is made; empty when
    # it is run from the repository (shyden-labs/hands-on#156).
    Version  = ''
    Tools    = Join-Path $HOME '.hands-on'
    Name     = $copyName
    Copy     = Join-Path $HOME $copyName
    Again    = 'Check the internet connection, then run this again.'
    Step     = 0
}

function Write-HandsOnLine([string]$Text) { [Console]::Out.WriteLine($Text) }

function Write-HandsOnStep([string]$What) {
    $script:HandsOn.Step++
    Write-HandsOnLine ''
    Write-HandsOnLine "Step $($script:HandsOn.Step) of 9: $What"
}

# Every failure says what went wrong and what to do next, then stops, leaving the window open.
function Exit-HandsOn([string]$Reason, [string]$Next) {
    Write-HandsOnLine ''
    Write-HandsOnLine "That did not work: $Reason"
    Write-HandsOnLine $Next
    throw 'Hands-On was not installed.'
}

# A fetch that fails for a moment is tried again within its step, 5 s then 15 s apart, each failure named, and fails at
# the third (shyden-labs/hands-on#205; industry standard: retries with backoff for transient network failures). Returns
# what the fetch gave, or throws its last failure.
function Invoke-HandsOnAgain([string]$What, [scriptblock]$Fetch) {
    $try = 1
    foreach ($pause in 5, 15, 0) {
        try { return & $Fetch }
        catch {
            if (-not $pause) { throw }
            Write-HandsOnLine "$What did not work (try $try of 3); trying again in $pause s."
            Start-Sleep -Seconds $pause
            $try++
        }
    }
}

# Every download stops when its connection stalls (shyden-labs/hands-on#267): Invoke-WebRequest waits for ever by
# default, so it is done by Windows' own curl.exe (in Windows 10 1803 and later), as install.sh does: under 1000 bytes
# a second for 30 s, or no connection in 30 s, stops it. curl.exe is named in full: in Windows PowerShell 5.1, curl is
# Invoke-WebRequest's alias.
function Save-HandsOnDownload([string]$Url, [string]$Path, [string]$What) {
    try {
        Invoke-HandsOnAgain "The download of $Url" {
            & curl.exe --fail --silent --show-error --location --connect-timeout 30 --speed-limit 1000 --speed-time 30 --output $Path $Url
            if ($LASTEXITCODE -ne 0) { throw "curl.exe stopped with code $LASTEXITCODE" }
        }
    }
    catch { Exit-HandsOn "$What could not be downloaded." $script:HandsOn.Again }
}

# A download whose checksum does not match the published one is deleted, never used.
function Assert-HandsOnChecksum([string]$Path, [string]$Expected, [string]$Name) {
    $actual = (Get-FileHash -Algorithm SHA256 -Path $Path).Hash.ToLowerInvariant()
    if ($Expected -and $actual -eq $Expected.ToLowerInvariant()) { return }
    Remove-Item -Force $Path
    Exit-HandsOn "the download of $Name did not match its published checksum, so it was not used." "$($script:HandsOn.Again) If it happens again, the download site may be having trouble: try again later."
}

function Find-HandsOnSum([string]$List, [string]$Name) {
    $line = Get-Content $List | Where-Object { ($_ -split '\s+\*?')[1] -eq $Name } | Select-Object -First 1
    if ($line) { return ($line -split '\s+')[0] }
    return ''
}

# A tool that never answers stops the install at its stated limit, naming itself, never hangs it (shyden-labs/hands-on#196).
# One hidden watchdog reads the running call's deadline from a file; once it passes, it stops that call with every process
# the call started and writes down what was still running. The calls themselves run as before, through PowerShell's own &.
$HandsOnWatcher = @'
param([int]$Parent, [string]$Folder)
$deadline = Join-Path $Folder 'deadline'
while (Get-Process -Id $Parent -ErrorAction SilentlyContinue) {
    Start-Sleep -Milliseconds 500
    # Read sharing write and delete, so the installer can rewrite or remove the file mid-read (shyden-labs/hands-on#234);
    # a read that met the file half written has fewer than three parts and waits for the next one.
    try {
        $stream = [IO.File]::Open($deadline, 'Open', 'Read', 'ReadWrite, Delete')
        try { $text = (New-Object IO.StreamReader($stream)).ReadToEnd() } finally { $stream.Dispose() }
        $due, $began, $id = $text.Trim() -split ' '
        if (-not $id) { continue }
        $due = [long]$due; $began = [long]$began
    }
    catch { continue }
    if ([DateTime]::UtcNow.Ticks -lt $due) { continue }
    $all = @(Get-CimInstance Win32_Process)
    # Only what the call started: a program opened earlier from the same window is left alone.
    $tree = @($all | Where-Object { $_.ParentProcessId -eq $Parent -and $_.ProcessId -ne $PID -and $_.CreationDate.ToUniversalTime().Ticks -ge $began })
    for ($at = 0; $at -lt $tree.Count -and $at -lt 500; $at++) { $tree += @($all | Where-Object { $_.ParentProcessId -eq $tree[$at].ProcessId }) }
    Set-Content (Join-Path $Folder 'stopped') "$id $(($tree | ForEach-Object { $_.Name } | Select-Object -Unique) -join ', ')"
    Remove-Item $deadline -ErrorAction SilentlyContinue
    $tree | Where-Object { $_.ParentProcessId -eq $Parent } | ForEach-Object { & taskkill.exe /T /F /PID $_.ProcessId 2>&1 | Out-Null }
}
Remove-Item -Recurse -Force $Folder -ErrorAction SilentlyContinue
'@

function Initialize-HandsOnWatchdog {
    $folder = Join-Path ([IO.Path]::GetTempPath()) ('hands-on-watch-' + [Guid]::NewGuid())
    New-Item -ItemType Directory -Force $folder | Out-Null
    $file = Join-Path $folder 'watch.ps1'
    Set-Content $file $HandsOnWatcher
    $shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $script:HandsOn.Watch = $folder
    $script:HandsOn.Watcher = Start-Process $shell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$file`"", '-Parent', $PID, '-Folder', "`"$folder`"" -WindowStyle Hidden -PassThru
}

function Close-HandsOnWatchdog {
    if ($script:HandsOn.Watcher) { Stop-Process -Id $script:HandsOn.Watcher.Id -Force -ErrorAction SilentlyContinue }
    Remove-Item -Recurse -Force $script:HandsOn.Watch -ErrorAction SilentlyContinue
}

function Invoke-HandsOnLimited([string]$Name, [int]$Seconds, [scriptblock]$Command) {
    $id = [Guid]::NewGuid().ToString('N')
    $deadline = Join-Path $script:HandsOn.Watch 'deadline'
    $now = [DateTime]::UtcNow
    Set-Content $deadline "$($now.AddSeconds($Seconds).Ticks) $($now.Ticks) $id"
    try { & $Command }
    finally { Remove-Item $deadline -ErrorAction SilentlyContinue }
    $stopped = Get-Content (Join-Path $script:HandsOn.Watch 'stopped') -Raw -ErrorAction SilentlyContinue
    if ($stopped -and $stopped.StartsWith("$id ")) {
        Exit-HandsOn "$Name did not finish within $Seconds s, so it was stopped. Still running: $($stopped.Substring($id.Length + 1).Trim())." 'Run this again. If it stops here again, please report it at the link above.'
    }
}

function Invoke-HandsOnChecked([string]$Reason, [string]$Next, [scriptblock]$Command) {
    & $Command
    if ($LASTEXITCODE -ne 0) { Exit-HandsOn $Reason $Next }
}

function Get-HandsOnArchitecture {
    $machine = $env:PROCESSOR_ARCHITEW6432
    if (-not $machine) { $machine = $env:PROCESSOR_ARCHITECTURE }
    switch ($machine) {
        'AMD64' { return @{ Node = 'x64'; Go = 'amd64'; Git = '64-bit' } }
        'ARM64' { return @{ Node = 'arm64'; Go = 'arm64'; Git = 'arm64' } }
        default { Exit-HandsOn "this computer's processor ($machine) is not one Node is made for." 'Hands-On needs a 64-bit Intel, AMD or ARM computer.' }
    }
}

function Install-HandsOnNode([hashtable]$Arch, [string]$Work) {
    Write-HandsOnStep "Installing Node $NodeVersion"
    $folder = Join-Path $script:HandsOn.Tools 'node'
    $marker = Join-Path $folder '.hands-on-version'
    if ((Test-Path $marker) -and ((Get-Content $marker) -eq $NodeVersion)) {
        Write-HandsOnLine "Node $NodeVersion is already installed."
        return
    }
    $dist = $env:HANDS_ON_NODE_DIST
    if (-not $dist) { $dist = 'https://nodejs.org/dist' }
    $name = "node-v$NodeVersion-win-$($Arch.Node)"
    $zip = Join-Path $Work "$name.zip"
    $sums = Join-Path $Work 'node-sums.txt'
    Save-HandsOnDownload "$dist/v$NodeVersion/SHASUMS256.txt" $sums "Node's checksum list"
    Save-HandsOnDownload "$dist/v$NodeVersion/$name.zip" $zip 'Node'
    Assert-HandsOnChecksum $zip (Find-HandsOnSum $sums "$name.zip") "$name.zip"
    Expand-Archive -Path $zip -DestinationPath $Work -Force
    if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
    Move-Item (Join-Path $Work $name) $folder
    Set-Content -Path $marker -Value $NodeVersion
    Write-HandsOnLine "Node $NodeVersion is installed."
}

# The newest release, from where GitHub sends its "latest" link; no API call, so no API limit.
function Get-HandsOnLatestGh {
    try {
        $latest = Invoke-HandsOnAgain "Finding gh's newest version" {
            $request = [Net.WebRequest]::Create('https://github.com/cli/cli/releases/latest')
            $request.Method = 'HEAD'
            $request.AllowAutoRedirect = $false
            $response = $request.GetResponse()
            $location = $response.Headers['Location']
            $response.Close()
            $location
        }
    }
    catch { $latest = '' }
    if ($latest -notmatch '/v(\d+\.\d+\.\d+)$') { Exit-HandsOn 'the newest version of gh could not be found on GitHub.' $script:HandsOn.Again }
    return $Matches[1]
}

function Install-HandsOnGh([hashtable]$Arch, [string]$Work) {
    Write-HandsOnStep "Installing GitHub's gh tool"
    $folder = Join-Path $script:HandsOn.Tools 'gh'
    if (Test-Path (Join-Path $folder 'bin\gh.exe')) {
        Write-HandsOnLine 'gh is already installed.'
        return
    }
    $version = Get-HandsOnLatestGh
    $name = "gh_${version}_windows_$($Arch.Go).zip"
    $base = "https://github.com/cli/cli/releases/download/v$version"
    $sums = Join-Path $Work 'gh-sums.txt'
    Save-HandsOnDownload "$base/gh_${version}_checksums.txt" $sums "gh's checksum list"
    Save-HandsOnDownload "$base/$name" (Join-Path $Work $name) 'gh'
    Assert-HandsOnChecksum (Join-Path $Work $name) (Find-HandsOnSum $sums $name) $name
    if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
    Expand-Archive -Path (Join-Path $Work $name) -DestinationPath $folder -Force
    if (-not (Test-Path (Join-Path $folder 'bin\gh.exe'))) {
        Exit-HandsOn 'gh was downloaded but is not where it was expected.' 'Run this again. If it happens again, report it on the Hands-On page.'
    }
    Write-HandsOnLine "gh $version is installed."
}

function Install-HandsOnGit([hashtable]$Arch, [string]$Work) {
    Write-HandsOnStep 'Checking for git'
    $folder = Join-Path $script:HandsOn.Tools 'git'
    if ((Test-Path (Join-Path $folder 'cmd\git.exe')) -or (Get-Command git -ErrorAction SilentlyContinue)) {
        Write-HandsOnLine 'git is already installed.'
        return
    }
    $headers = @{ 'User-Agent' = 'hands-on-installer' }
    if ($env:GITHUB_TOKEN) { $headers['Authorization'] = "Bearer $env:GITHUB_TOKEN" }
    try { $release = Invoke-HandsOnAgain "Finding git's newest version" { Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest' -Headers $headers -UseBasicParsing -TimeoutSec 60 } }
    catch { Exit-HandsOn 'the newest version of git could not be found on GitHub.' "$($script:HandsOn.Again) If it says too many requests, wait an hour." }
    $asset = $release.assets | Where-Object { $_.name -match "^MinGit-[\d.]+-$($Arch.Git)\.zip$" } | Select-Object -First 1
    if (-not $asset) { Exit-HandsOn 'no git for this computer was found in the newest release.' 'Install git from git-scm.com, then run this again.' }
    $zip = Join-Path $Work $asset.name
    Save-HandsOnDownload $asset.browser_download_url $zip 'git'
    Assert-HandsOnChecksum $zip ($asset.digest -replace '^sha256:', '') $asset.name
    if (Test-Path $folder) { Remove-Item -Recurse -Force $folder }
    Expand-Archive -Path $zip -DestinationPath $folder -Force
    Write-HandsOnLine 'git is installed.'
}

# Puts the tools first on the user's PATH, for every new window and for this one.
function Add-HandsOnPath {
    Write-HandsOnStep 'Making them easy to find'
    $tools = $script:HandsOn.Tools
    $ours = @((Join-Path $tools 'node'), (Join-Path $tools 'gh\bin'))
    if (Test-Path (Join-Path $tools 'git\cmd\git.exe')) { $ours += (Join-Path $tools 'git\cmd') }
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $wanted = ($ours + @($userPath -split ';' | Where-Object { $_ -and ($ours -notcontains $_) })) -join ';'
    if ($wanted -eq $userPath) {
        Write-HandsOnLine 'New windows already find Node, gh and git.'
    }
    else {
        [Environment]::SetEnvironmentVariable('Path', $wanted, 'User')
        Write-HandsOnLine 'New windows will find Node, gh and git.'
    }
    $env:Path = ($ours + @($env:Path -split ';' | Where-Object { $_ -and ($ours -notcontains $_) })) -join ';'
    $npm = Join-Path $tools 'node\npm.cmd'
    $nodeFound = Invoke-HandsOnLimited 'node --version' 60 { & node --version }
    $npmFound = Invoke-HandsOnLimited 'npm --version' 60 { & $npm --version }
    $ghFound = Invoke-HandsOnLimited 'gh --version' 60 { (& gh --version) | Select-Object -First 1 }
    $gitFound = Invoke-HandsOnLimited 'git --version' 60 { & git --version }
    Write-HandsOnLine "Found: node $nodeFound, npm $npmFound, $ghFound, $gitFound."
}

# Opens a page in the browser; the page's address is shown too, for when none opens.
function Open-HandsOnPage([string]$Url) {
    # The automatic checks have no browser: HANDS_ON_OPEN_LOG names a file each page is written to instead.
    if ($env:HANDS_ON_OPEN_LOG) { Add-Content $env:HANDS_ON_OPEN_LOG $Url; return }
    try { Start-Process $Url } catch { Write-HandsOnLine "Open $Url in your browser." }
}

function Connect-HandsOnGitHub {
    Write-HandsOnStep 'Signing in to GitHub'
    # gh fails, calling the sign-in invalid, both when GitHub refuses it and when GitHub never answers; only the reason
    # it gives tells them apart. Without an answer the sign-in on this computer is kept (shyden-labs/hands-on#294).
    # gh itself gives up after 60 s (measured on CI), so its limit here is past that.
    $answer = Join-Path $script:HandsOn.Watch 'gh-auth-status'
    # Windows PowerShell 5.1 would stop at the first line gh prints as an error, so this call alone goes on past it.
    Invoke-HandsOnLimited 'gh auth status' 90 { $ErrorActionPreference = 'Continue'; & gh auth status *> $answer }
    $signedIn = $LASTEXITCODE -eq 0
    # Windows PowerShell 5.1 wraps what a program prints to the window's width, so the spaces and line ends go.
    $why = "$(Get-Content $answer -Raw -ErrorAction SilentlyContinue)" -replace '\s+', ''
    if ($signedIn) {
        Write-HandsOnLine 'You are already signed in to GitHub.'
    }
    elseif ($why.Contains('Error:') -and $why -notmatch 'statuscode:4|HTTP4') {
        Write-HandsOnLine 'GitHub did not answer in time to check your sign-in, so the one on this computer is used.'
    }
    else {
        Write-HandsOnLine "GitHub's sign-in page opens in your browser. Sign in (or make a free account), type the one-time code shown"
        Write-HandsOnLine 'below, and press Authorize. This carries on by itself once you have.'
        while ($true) {
            Open-HandsOnPage 'https://github.com/login/device'
            # With no input gh looks for the approval at once; from the keyboard it would first wait for Enter, and miss
            # an approval made from the link (shyden-labs/hands-on#123). The workflow scope is the one its own question adds.
            # GitHub's one-time codes last 15 minutes (its device flow's expires_in, 900 s).
            Invoke-HandsOnLimited 'gh auth login' 900 { $null | & gh auth login --hostname github.com --git-protocol https --web --scopes workflow }
            if ($LASTEXITCODE -eq 0) { break }
            Write-HandsOnLine ''
            Write-HandsOnLine 'Signing in to GitHub did not finish.'
            # A yes or no question needs an answer: Enter alone asks again (shyden-labs/hands-on#140).
            while ($true) {
                [Console]::Out.Write('Try again with a new code? (y/n) ')
                $answer = [Console]::In.ReadLine()
                if ($null -eq $answer -or $answer -match '^\s*(n|no)\s*$') {
                    Exit-HandsOn 'signing in to GitHub did not finish.' 'Run this again and finish the sign-in in the browser.'
                }
                if ($answer -match '^\s*(y|yes)\s*$') { break }
                if (-not $answer.Trim()) { Write-HandsOnLine 'This one needs an answer.' }
            }
        }
    }
    # git uses that sign-in for GitHub (gh auth setup-git), even where git already has a password helper, which gh's
    # own login leaves alone: on a Mac that left the setup stuck at git's password prompt (shyden-labs/hands-on#86).
    Invoke-HandsOnChecked 'git could not be set to use your GitHub sign-in.' $script:HandsOn.Again {
        Invoke-HandsOnLimited 'gh auth setup-git' 60 { & gh auth setup-git --hostname github.com }
    }
}

function Copy-HandsOnRepository {
    Write-HandsOnStep 'Making your own copy of Hands-On'
    $copy = $script:HandsOn.Copy
    if (Test-Path (Join-Path $copy '.git')) {
        Write-HandsOnLine "Your copy is already in $copy."
        return
    }
    $account = Invoke-HandsOnLimited 'gh api user' 60 { & gh api user --jq .login }
    if ($LASTEXITCODE -ne 0) { Exit-HandsOn 'your GitHub account could not be read.' $script:HandsOn.Again }
    Invoke-HandsOnLimited 'gh repo view' 60 { & gh repo view "$account/$($script:HandsOn.Name)" *> $null }
    if ($LASTEXITCODE -eq 0) {
        Write-HandsOnLine "Your account already has a $($script:HandsOn.Name) repository: downloading it to $copy."
        Invoke-HandsOnChecked 'your copy could not be downloaded.' $script:HandsOn.Again {
            Invoke-HandsOnLimited 'gh repo clone' 600 { & gh repo clone "$account/$($script:HandsOn.Name)" $copy -- --quiet }
        }
        return
    }
    Push-Location $HOME
    try {
        Invoke-HandsOnChecked 'your copy could not be made on GitHub.' $script:HandsOn.Again {
            Invoke-HandsOnLimited 'gh repo create' 600 { & gh repo create $script:HandsOn.Name --template $script:HandsOn.Template --public --clone }
        }
    }
    finally { Pop-Location }
    # Made from the template this run, so it is already the newest.
    $script:HandsOn.Made = $true
}

# A copy made earlier holds the code of its day, so the setup would ask old questions (shyden-labs/hands-on#138). The
# newest release's own follow code brings it up to date, the way a copy takes every release: its update pull request,
# merged once its checks pass. The copy's own follow code may be too old to do that, so it is not the one run.
function Update-HandsOnCopy {
    [CmdletBinding(SupportsShouldProcess)]
    param()
    if (-not $PSCmdlet.ShouldProcess($script:HandsOn.Copy, 'Bring up to the newest release')) { return }
    $newest = $env:HANDS_ON_NEWEST
    $work = $null
    if (-not $newest) {
        $want = Invoke-HandsOnLimited 'gh release view' 60 { & gh release view --repo $script:HandsOn.Template --json tagName --jq .tagName }
        if ($LASTEXITCODE -ne 0) { Exit-HandsOn 'the newest version of Hands-On could not be found.' $script:HandsOn.Again }
        $work = Join-Path ([IO.Path]::GetTempPath()) ('hands-on-' + [Guid]::NewGuid())
        $newest = $work
        # git's own lines (a note on the tag, advice on detached HEAD) show only when it fails, as its reason
        # (shyden-labs/hands-on#160). Continue for this one command: under Stop, Windows PowerShell 5.1 would end the
        # script at git's first line on its error stream.
        $out = Invoke-HandsOnLimited 'git clone' 600 { $ErrorActionPreference = 'Continue'; & git -c advice.detachedHead=false clone --quiet --depth 1 --branch $want "https://github.com/$($script:HandsOn.Template).git" $newest 2>&1 }
        if ($LASTEXITCODE -ne 0) { $out | ForEach-Object { Write-HandsOnLine "$_" }; Exit-HandsOn 'the newest version of Hands-On could not be downloaded.' $script:HandsOn.Again }
    }
    $node = Join-Path $script:HandsOn.Tools 'node\node.exe'
    # The update is committed as Hands-On, as the daily update is, so it needs no name set in git.
    $env:HANDS_ON_DIR = $script:HandsOn.Copy
    foreach ($who in 'AUTHOR', 'COMMITTER') {
        Set-Item "Env:GIT_$($who)_NAME" 'Hands-On'
        Set-Item "Env:GIT_$($who)_EMAIL" 'hands-on@users.noreply.github.com'
    }
    try {
        Invoke-HandsOnChecked 'your copy could not be brought up to the newest version.' 'Read the message just above, put that right, then run this again.' {
            # The update waits up to 15 minutes for the copy's checks (game/follow.ts), and runs git and gh around that.
            Invoke-HandsOnLimited 'the update' 1800 { & $node (Join-Path $newest 'follow.mjs') --install }
        }
    }
    finally {
        Remove-Item Env:HANDS_ON_DIR, Env:GIT_AUTHOR_NAME, Env:GIT_AUTHOR_EMAIL, Env:GIT_COMMITTER_NAME, Env:GIT_COMMITTER_EMAIL -ErrorAction SilentlyContinue
        if ($work) { Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue }
    }
}

function Initialize-HandsOnCopy {
    Write-HandsOnStep 'Setting up your copy (it asks a few questions)'
    # npm.cmd by name: a fresh Windows blocks npm.ps1, which PowerShell would pick first.
    $npm = Join-Path $script:HandsOn.Tools 'node\npm.cmd'
    Push-Location $script:HandsOn.Copy
    try {
        # npm's own lines (what it added, a notice to upgrade it) show only when it fails, as its reason
        # (shyden-labs/hands-on#88).
        # Continue for this one command: under Stop, Windows PowerShell 5.1 would end the script at npm's first error line.
        $out = Invoke-HandsOnLimited 'npm ci' 900 { $ErrorActionPreference = 'Continue'; & $npm ci --ignore-scripts --no-audit --no-fund --loglevel=error --no-update-notifier 2>&1 }
        if ($LASTEXITCODE -ne 0) { $out | ForEach-Object { Write-HandsOnLine "$_" }; Exit-HandsOn 'the parts Hands-On needs could not be installed.' $script:HandsOn.Again }
        Invoke-HandsOnChecked 'the setup did not finish.' 'Read the message just above, put that right, then run this again.' {
            # The setup's own commands each stop after 10 minutes (game/setup.ts); this bounds it as a whole.
            Invoke-HandsOnLimited 'the setup' 1800 { & $npm run --silent --no-update-notifier setup }
        }
    }
    finally { Pop-Location }
}

# The finish line (shyden-labs/hands-on#137; Shyden chose design D, 2026-12-13): a boxed banner, then short blocks
# spaced apart: carry on as normal, the command that starts the AI chosen (shyden-labs/hands-on#125), and the copy's
# page, read from GitHub (REST API, GET /repos/{owner}/{repo}/pages). Plain ASCII, nothing wider than 80 columns.
function Show-HandsOnFinish {
    $copy = $script:HandsOn.Copy
    $start = Invoke-HandsOnLimited 'start.mjs' 60 { $ErrorActionPreference = 'Continue'; & node (Join-Path $copy 'start.mjs') 2>$null }
    if ($LASTEXITCODE -ne 0) { $start = '' }
    $page = ''
    $repo = ''
    if (Test-Path $copy) {
        Push-Location $copy
        try {
            $page = Invoke-HandsOnLimited 'gh api pages' 60 { $ErrorActionPreference = 'Continue'; & gh api 'repos/{owner}/{repo}/pages' --jq .html_url 2>$null }
            if ($LASTEXITCODE -ne 0) { $page = '' }
            $repo = Invoke-HandsOnLimited 'gh repo view' 60 { $ErrorActionPreference = 'Continue'; & gh repo view --json url --jq .url 2>$null }
            if ($LASTEXITCODE -ne 0) { $repo = '' }
        }
        finally { Pop-Location }
    }
    # The success screen comes last, once the page is published and opened (shyden-labs/hands-on#189; Shyden,
    # 2026-12-13): first the page, updates and the user guide; then the fireworks; after them only carry on as normal,
    # the command that starts the AI chosen, and the pre-release line with the bug link.
    $lines = @('')
    if ($page) { $lines += '   Your progress shows on your page:', '', "       $page" }
    else { $lines += '   Your progress shows on your page. Its address', "   is under Settings, Pages, in your $($script:HandsOn.Name)", '   repository on GitHub.' }
    $lines += '',
        '   Updates come by themselves once a day (on by default).',
        "   In your $($script:HandsOn.Name) folder, run:",
        '',
        '       gh workflow run follow-releases       (update now)',
        '       gh workflow disable follow-releases   (turn updates off)',
        '       gh workflow enable follow-releases    (turn them on again)',
        '',
        "   Or use the Actions tab of your $($script:HandsOn.Name) repository on GitHub.",
        '   Everything else you can change is in the user guide:',
        '',
        '       https://github.com/shyden-labs/hands-on/blob/main/docs/using.md',
        ''
    foreach ($line in $lines) { Write-HandsOnLine $line }
    if (-not (Open-HandsOnCopy $repo $page)) {
        $waited = if ($env:HANDS_ON_PAGE_WAIT) { $env:HANDS_ON_PAGE_WAIT } else { '180' }
        Exit-HandsOn "your page is not published yet, after waiting $waited s." "Your copy is set up. Your page shows at $page within a few minutes; if it does not, look under Settings, Pages, in your $($script:HandsOn.Name) repository on GitHub."
    }
    # Design 4, fireworks, in bold white on green (Shyden, 2026-12-13, shyden-labs/hands-on#168); no colour with
    # NO_COLOR (no-color.org) or TERM=dumb. Each row is padded so the green makes one block.
    $colour = -not $env:NO_COLOR -and $env:TERM -ne 'dumb'
    $esc = [char]27
    $stars = '  *   .    +    *    .   *    +   .    *   .   +    *', ' .   +   *   .    *   +    .   *    +   *   .   +', '  +   *   .   *    +   .   *    .   +    *   .   *'
    Write-HandsOnLine ''
    foreach ($row in @('') + $stars + @('', "          YOU'RE ALL SET!   Hands-On is ready.", '') + $stars[2..0] + @('')) {
        $padded = $row.PadRight(56)
        Write-HandsOnLine $(if ($colour) { "   $esc[1;97;42m$padded$esc[0m" } else { "   $padded" })
    }
    Invoke-HandsOnFanfare $copy
    $lines = @(
        '',
        '   Keep working on your own projects as normal:',
        '   every piece you write with your AI counts.',
        ''
    )
    if ($start) { $lines += '   To start, open a new window and run:', '', "       $start" }
    else { $lines += '   To start, open a new window and start', '   your coding AI in your project.' }
    $lines += '',
        '   ---------------------------------------------',
        '   Pre-release: if something goes wrong, please',
        '   report it, with screenshots or a video, at',
        '   https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml',
        ''
    foreach ($line in $lines) { Write-HandsOnLine $line }
}

# The level-up fanfare Shyden chose (shyden-labs/hands-on#168), from the copy's sounds\success.wav with Windows' own
# sound player, else the console bell. Never with Hands-On's sound off in the copy's choices.json.
function Invoke-HandsOnFanfare([string]$Copy) {
    $choices = Join-Path $Copy 'choices.json'
    if ((Test-Path $choices) -and ((Get-Content $choices -Raw) -match '"sound":\s*false')) { return }
    $sound = Join-Path $Copy 'sounds\success.wav'
    try {
        if (-not (Test-Path $sound)) { throw 'no sound file' }
        (New-Object System.Media.SoundPlayer $sound).PlaySync()
    }
    catch { [Console]::Out.Write([char]7) }
}

# The new copy's repository, opened at once, and its page once GitHub has published it, which takes a minute or two
# for a new site: looked at every 10 s, up to HANDS_ON_PAGE_WAIT seconds (3 minutes), then left at its address.
function Open-HandsOnCopy([string]$Repo, [string]$Page) {
    # Its address in words too, for a computer with no browser to open it in.
    if ($Repo) { foreach ($line in '   Your repository on GitHub:', '', "       $Repo", '') { Write-HandsOnLine $line } }
    if (-not $Page) {
        if ($Repo) { Write-HandsOnLine '   Opening your repository in your browser.'; Open-HandsOnPage $Repo }
        return $true
    }
    $wait = if ($env:HANDS_ON_PAGE_WAIT) { [int]$env:HANDS_ON_PAGE_WAIT } else { 180 }
    $waited = 0
    for (;;) {
        try {
            Invoke-WebRequest -Uri $Page -Method Head -UseBasicParsing -TimeoutSec 10 | Out-Null
            break
        }
        catch {
            if ($waited -ge $wait) {
                if ($Repo) { Write-HandsOnLine '   Opening your repository in your browser.'; Open-HandsOnPage $Repo }
                return $false
            }
            if ($waited -eq 0) { Write-HandsOnLine '   Waiting for GitHub to publish your page (this takes a minute or two)...' }
            Start-Sleep -Seconds 10
            $waited += 10
        }
    }
    Write-HandsOnLine '   Opening your repository and your page in your browser.'
    if ($Repo) { Open-HandsOnPage $Repo }
    Open-HandsOnPage $Page
    return $true
}

function Install-HandsOn {
    # GitHub takes letters, digits, '.', '-' and '_' in a repository name, up to 100 of them, and never '.' or '..'.
    if ($script:HandsOn.Name -notmatch '^[A-Za-z0-9._-]{1,100}$' -or $script:HandsOn.Name -in '.', '..') { Exit-HandsOn "HANDS_ON_REPO is not a name GitHub takes: '$($script:HandsOn.Name)'." 'Use up to 100 letters, digits, dots, dashes and underscores, or leave it unset.' }
    Write-HandsOnStep 'Getting ready'
    if ($script:HandsOn.Version) { Write-HandsOnLine "This is Hands-On $($script:HandsOn.Version)." } else { Write-HandsOnLine 'This is Hands-On from outside a release.' }
    Write-HandsOnLine "This installs Hands-On. It puts Node, GitHub's gh tool and git in the folder .hands-on in your home"
    Write-HandsOnLine "folder, signs you in to GitHub, and makes your own copy in $($script:HandsOn.Name)."
    Write-HandsOnLine 'Hands-On is a pre-release, so there may be bugs. Please report any, with screenshots or a video, at'
    # The bug form, with the version and the system filled in (only the form's text fields take a value from the link).
    $bug = 'https://github.com/shyden-labs/hands-on/issues/new?template=bug.yml'
    if ($script:HandsOn.Version) { $bug += "&version=$($script:HandsOn.Version)" }
    Write-HandsOnLine "$bug&system-version=Windows"
    $copy = $script:HandsOn.Copy
    if ((Test-Path $copy) -and -not (Test-Path (Join-Path $copy '.git'))) {
        Exit-HandsOn "$copy already exists and is not a copy of Hands-On, so nothing was put in it." 'Move or rename that folder, then run this again.'
    }
    $arch = Get-HandsOnArchitecture
    $work = Join-Path ([IO.Path]::GetTempPath()) ('hands-on-' + [Guid]::NewGuid())
    New-Item -ItemType Directory -Force $work, $script:HandsOn.Tools | Out-Null
    try {
        Install-HandsOnNode $arch $work
        Install-HandsOnGh $arch $work
        Install-HandsOnGit $arch $work
    }
    finally { Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue }
    Add-HandsOnPath
    # The checks see the ending alone, over a stand-in copy (shyden-labs/hands-on#137).
    if ($env:HANDS_ON_ONLY -eq 'finish') {
        Show-HandsOnFinish
        return
    }
    if ($env:HANDS_ON_STOP_AT -eq 'sign-in') {
        Write-HandsOnLine ''
        Write-HandsOnLine 'Stopped before signing in to GitHub, as asked.'
        return
    }
    Connect-HandsOnGitHub
    if ($env:HANDS_ON_STOP_AT -eq 'copy') {
        Write-HandsOnLine ''
        Write-HandsOnLine 'Stopped before making your copy, as asked.'
        return
    }
    Copy-HandsOnRepository
    if (-not $script:HandsOn.Made) { Update-HandsOnCopy }
    if ($env:HANDS_ON_STOP_AT -eq 'setup') {
        Write-HandsOnLine ''
        Write-HandsOnLine 'Stopped before setting up your copy, as asked.'
        return
    }
    Initialize-HandsOnCopy
    Write-HandsOnStep 'Finished'
    Show-HandsOnFinish
}

Initialize-HandsOnWatchdog
try { Install-HandsOn }
finally { Close-HandsOnWatchdog }
