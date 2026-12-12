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
# HANDS_ON_STOP_AT=sign-in: stop before signing in to GitHub (the automatic checks use it).
# GITHUB_TOKEN: used, when set, to read git's newest release from GitHub's API.

$NodeVersion = '26.13.1'
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Install-HandsOn {
    $template = 'shyden-labs/hands-on'
    $tools = Join-Path $HOME '.hands-on'
    $copy = Join-Path $HOME 'hands-on'
    $script:step = 0

    function Write-Line([string]$Text) { [Console]::Out.WriteLine($Text) }

    function Write-Step([string]$What) {
        $script:step++
        Write-Line ''
        Write-Line "Step $script:step of 9: $What"
    }

    # Every failure says what went wrong and what to do next, then stops.
    function Exit-Install([string]$Reason, [string]$Next) {
        Write-Line ''
        Write-Line "That did not work: $Reason"
        Write-Line $Next
        throw 'Hands-On was not installed.'
    }

    function Save-Download([string]$Url, [string]$Path, [string]$What) {
        try { Invoke-WebRequest -Uri $Url -OutFile $Path -UseBasicParsing }
        catch { Exit-Install "$What could not be downloaded." 'Check the internet connection, then run this again.' }
    }

    # A download whose checksum does not match the published one is deleted, never used.
    function Assert-Checksum([string]$Path, [string]$Expected, [string]$Name) {
        $actual = (Get-FileHash -Algorithm SHA256 -Path $Path).Hash.ToLowerInvariant()
        if (-not $Expected -or $actual -ne $Expected.ToLowerInvariant()) {
            Remove-Item -Force $Path
            Exit-Install "the download of $Name did not match its published checksum, so it was not used." 'Check the internet connection, then run this again. If it happens again, the download site may be having trouble: try again later.'
        }
    }

    function Find-Sum([string]$List, [string]$Name) {
        foreach ($line in (Get-Content $List)) {
            $parts = $line -split '\s+\*?'
            if ($parts.Count -ge 2 -and $parts[1] -eq $Name) { return $parts[0] }
        }
        return ''
    }

    function Invoke-Checked([string]$Reason, [string]$Next, [scriptblock]$Command) {
        & $Command
        if ($LASTEXITCODE -ne 0) { Exit-Install $Reason $Next }
    }

    # --- 1. What will happen ---------------------------------------------------------------------------------
    Write-Step 'Getting ready'
    Write-Line "This installs Hands-On. It puts Node, GitHub's gh tool and git in the folder .hands-on in your home"
    Write-Line 'folder, signs you in to GitHub, and makes your own copy in hands-on.'
    if ((Test-Path $copy) -and -not (Test-Path (Join-Path $copy '.git'))) {
        Exit-Install "$copy already exists and is not a copy of Hands-On, so nothing was put in it." 'Move or rename that folder, then run this again.'
    }
    $machine = $env:PROCESSOR_ARCHITEW6432
    if (-not $machine) { $machine = $env:PROCESSOR_ARCHITECTURE }
    switch ($machine) {
        'AMD64' { $arch = 'x64'; $goArch = 'amd64'; $gitArch = '64-bit' }
        'ARM64' { $arch = 'arm64'; $goArch = 'arm64'; $gitArch = 'arm64' }
        default { Exit-Install "this computer's processor ($machine) is not one Node is made for." 'Hands-On needs a 64-bit Intel, AMD or ARM computer.' }
    }
    $work = Join-Path ([IO.Path]::GetTempPath()) ("hands-on-" + [Guid]::NewGuid())
    New-Item -ItemType Directory -Force $work | Out-Null
    New-Item -ItemType Directory -Force $tools | Out-Null

    try {
        # --- 2. Node -----------------------------------------------------------------------------------------
        Write-Step "Installing Node $NodeVersion"
        $nodeExe = Join-Path $tools 'node\node.exe'
        if ((Test-Path $nodeExe) -and ((& $nodeExe --version) -eq "v$NodeVersion")) {
            Write-Line "Node $NodeVersion is already installed."
        }
        else {
            $dist = $env:HANDS_ON_NODE_DIST
            if (-not $dist) { $dist = 'https://nodejs.org/dist' }
            $name = "node-v$NodeVersion-win-$arch"
            Save-Download "$dist/v$NodeVersion/SHASUMS256.txt" (Join-Path $work 'node-sums.txt') "Node's checksum list"
            Save-Download "$dist/v$NodeVersion/$name.zip" (Join-Path $work "$name.zip") 'Node'
            Assert-Checksum (Join-Path $work "$name.zip") (Find-Sum (Join-Path $work 'node-sums.txt') "$name.zip") "$name.zip"
            Expand-Archive -Path (Join-Path $work "$name.zip") -DestinationPath $work -Force
            if (Test-Path (Join-Path $tools 'node')) { Remove-Item -Recurse -Force (Join-Path $tools 'node') }
            Move-Item (Join-Path $work $name) (Join-Path $tools 'node')
            Write-Line "Node $NodeVersion is installed."
        }

        # --- 3. GitHub's gh tool -----------------------------------------------------------------------------
        Write-Step "Installing GitHub's gh tool"
        $ghHome = Join-Path $tools 'gh'
        $ghExe = Join-Path $ghHome 'bin\gh.exe'
        if (Test-Path $ghExe) {
            Write-Line 'gh is already installed.'
        }
        else {
            # The newest release, from where GitHub sends its "latest" link; no API call, so no API limit.
            $request = [Net.WebRequest]::Create('https://github.com/cli/cli/releases/latest')
            $request.Method = 'HEAD'
            $request.AllowAutoRedirect = $false
            try {
                $response = $request.GetResponse()
                $latest = $response.Headers['Location']
                $response.Close()
            }
            catch { $latest = '' }
            if ($latest -notmatch '/v(\d+\.\d+\.\d+)$') {
                Exit-Install 'the newest version of gh could not be found on GitHub.' 'Check the internet connection, then run this again.'
            }
            $version = $Matches[1]
            $name = "gh_${version}_windows_$goArch.zip"
            $base = "https://github.com/cli/cli/releases/download/v$version"
            Save-Download "$base/gh_${version}_checksums.txt" (Join-Path $work 'gh-sums.txt') "gh's checksum list"
            Save-Download "$base/$name" (Join-Path $work $name) 'gh'
            Assert-Checksum (Join-Path $work $name) (Find-Sum (Join-Path $work 'gh-sums.txt') $name) $name
            if (Test-Path $ghHome) { Remove-Item -Recurse -Force $ghHome }
            Expand-Archive -Path (Join-Path $work $name) -DestinationPath $ghHome -Force
            if (-not (Test-Path $ghExe)) { Exit-Install 'gh was downloaded but is not where it was expected.' 'Run this again. If it happens again, the download may have changed shape: report it on the Hands-On page.' }
            Write-Line "gh $version is installed."
        }

        # --- 4. git ------------------------------------------------------------------------------------------
        Write-Step 'Checking for git'
        $gitHome = Join-Path $tools 'git'
        $gitExe = Join-Path $gitHome 'cmd\git.exe'
        if ((Test-Path $gitExe) -or (Get-Command git -ErrorAction SilentlyContinue)) {
            Write-Line 'git is already installed.'
        }
        else {
            $headers = @{ 'User-Agent' = 'hands-on-installer' }
            if ($env:GITHUB_TOKEN) { $headers['Authorization'] = "Bearer $env:GITHUB_TOKEN" }
            try { $release = Invoke-RestMethod -Uri 'https://api.github.com/repos/git-for-windows/git/releases/latest' -Headers $headers -UseBasicParsing }
            catch { Exit-Install 'the newest version of git could not be found on GitHub.' 'Check the internet connection, then run this again. If it says too many requests, wait an hour.' }
            $asset = $release.assets | Where-Object { $_.name -match "^MinGit-[\d.]+-$gitArch\.zip$" } | Select-Object -First 1
            if (-not $asset) { Exit-Install 'no git for this computer was found in the newest release.' 'Install git from git-scm.com, then run this again.' }
            Save-Download $asset.browser_download_url (Join-Path $work $asset.name) 'git'
            Assert-Checksum (Join-Path $work $asset.name) ($asset.digest -replace '^sha256:', '') $asset.name
            if (Test-Path $gitHome) { Remove-Item -Recurse -Force $gitHome }
            Expand-Archive -Path (Join-Path $work $asset.name) -DestinationPath $gitHome -Force
            Write-Line 'git is installed.'
        }

        # --- 5. Finding them in every new window -------------------------------------------------------------
        Write-Step 'Making them easy to find'
        $ours = @((Join-Path $tools 'node'), (Join-Path $ghHome 'bin'))
        if (Test-Path $gitExe) { $ours += (Join-Path $gitHome 'cmd') }
        $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
        $kept = @($userPath -split ';' | Where-Object { $_ -and ($ours -notcontains $_) })
        $wanted = ($ours + $kept) -join ';'
        if ($wanted -ne $userPath) {
            [Environment]::SetEnvironmentVariable('Path', $wanted, 'User')
            Write-Line 'New windows will find Node, gh and git.'
        }
        else {
            Write-Line 'New windows already find Node, gh and git.'
        }
        $env:Path = (($ours) + @($env:Path -split ';' | Where-Object { $_ -and ($ours -notcontains $_) })) -join ';'
        $npm = Join-Path $tools 'node\npm.cmd'
        Write-Line "Found: node $(& node --version), npm $(& $npm --version), $((& gh --version) | Select-Object -First 1), $(& git --version)."

        if ($env:HANDS_ON_STOP_AT -eq 'sign-in') {
            Write-Line ''
            Write-Line 'Stopped before signing in to GitHub, as asked.'
            return
        }

        # --- 6. Signing in to GitHub -------------------------------------------------------------------------
        Write-Step 'Signing in to GitHub'
        & gh auth status *> $null
        if ($LASTEXITCODE -eq 0) {
            Write-Line 'You are already signed in to GitHub.'
        }
        else {
            Write-Line 'gh shows a one-time code. Press Enter to open GitHub in your browser, sign in (or make a free account),'
            Write-Line 'type the code there, and press Authorize. Then come back here.'
            Invoke-Checked 'signing in to GitHub did not finish.' 'Run this again and finish the sign-in in the browser.' {
                & gh auth login --hostname github.com --git-protocol https --web
            }
        }

        # --- 7. Your own copy --------------------------------------------------------------------------------
        Write-Step 'Making your own copy of Hands-On'
        if (Test-Path (Join-Path $copy '.git')) {
            Write-Line "Your copy is already in $copy."
        }
        else {
            $account = & gh api user --jq .login
            if ($LASTEXITCODE -ne 0) { Exit-Install 'your GitHub account could not be read.' 'Check the internet connection, then run this again.' }
            & gh repo view "$account/hands-on" *> $null
            if ($LASTEXITCODE -eq 0) {
                Write-Line "Your account already has a hands-on repository: downloading it to $copy."
                Invoke-Checked 'your copy could not be downloaded.' 'Check the internet connection, then run this again.' {
                    & gh repo clone "$account/hands-on" $copy -- --quiet
                }
            }
            else {
                Push-Location $HOME
                try {
                    Invoke-Checked 'your copy could not be made on GitHub.' 'Check the internet connection, then run this again.' {
                        & gh repo create hands-on --template $template --public --clone
                    }
                }
                finally { Pop-Location }
            }
        }

        # --- 8. Setting it up --------------------------------------------------------------------------------
        Write-Step 'Setting up your copy (it asks a few questions)'
        Push-Location $copy
        try {
            Invoke-Checked 'the parts Hands-On needs could not be installed.' 'Check the internet connection, then run this again.' {
                & $npm ci --no-audit --no-fund --loglevel=error
            }
            Invoke-Checked 'the setup did not finish.' 'Read the message just above, put that right, then run this again.' {
                & $npm run --silent setup
            }
        }
        finally { Pop-Location }

        # --- 9. Done -----------------------------------------------------------------------------------------
        Write-Step 'Finished'
        Write-Line "Hands-On is ready, in $copy. Open a new window so it finds Node, gh and git, then start your coding AI"
        Write-Line 'in your project: it asks how hands-on you want to be at the start of every session.'
    }
    finally {
        Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
    }
}

Install-HandsOn
