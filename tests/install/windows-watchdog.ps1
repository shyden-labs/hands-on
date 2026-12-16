# Proves install.ps1's watchdog never makes the installer's own write of its deadline file fail (shyden-labs/hands-on#234).
# The watchdog reads `deadline` every 500 ms while the installer writes and removes it before and after each limited call;
# on 2026-12-16 a write that landed during a read failed with "being used by another process" and stopped an install.
# This runs the real watchdog from install.ps1 and writes and removes the file as the installer does, as fast as it can,
# for long enough that reads and writes are sure to meet. A read that meets a half-written file must not stop anything.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

function Exit-Proof([string]$Why) {
    Write-Error "FAILED: $Why"
    exit 1
}

# The watchdog's own text, as install.ps1 holds it between `$HandsOnWatcher = @'` and `'@`.
$text = Get-Content (Join-Path $root 'install.ps1') -Raw
$found = [regex]::Match($text, "(?s)\`$HandsOnWatcher = @'\r?\n(.*?)\r?\n'@")
if (-not $found.Success) { Exit-Proof 'install.ps1 has no $HandsOnWatcher block' }

$folder = Join-Path ([IO.Path]::GetTempPath()) ('hands-on-watch-test-' + [Guid]::NewGuid())
New-Item -ItemType Directory -Force $folder | Out-Null
$file = Join-Path $folder 'watch.ps1'
Set-Content $file $found.Groups[1].Value
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$watcher = Start-Process $shell -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$file`"", '-Parent', $PID, '-Folder', "`"$folder`"" -WindowStyle Hidden -PassThru

$deadline = Join-Path $folder 'deadline'
$until = [DateTime]::UtcNow.AddSeconds(15)
$writes = 0
$failures = @()
try {
    while ([DateTime]::UtcNow -lt $until) {
        $now = [DateTime]::UtcNow
        # As Invoke-HandsOnLimited does: a deadline far ahead, so the watchdog never stops anything here.
        try {
            Set-Content $deadline "$($now.AddHours(1).Ticks) $($now.Ticks) $([Guid]::NewGuid().ToString('N'))"
            Remove-Item $deadline -ErrorAction Stop
        }
        catch { $failures += $_.Exception.Message }
        $writes++
    }
}
finally {
    $alive = -not $watcher.HasExited
    # A read that caught the file half written must never count as a deadline long past.
    $stopped = Get-Content (Join-Path $folder 'stopped') -Raw -ErrorAction SilentlyContinue
    Stop-Process -Id $watcher.Id -Force -ErrorAction SilentlyContinue
    Remove-Item -Recurse -Force $folder -ErrorAction SilentlyContinue
}

if (-not $alive) { Exit-Proof 'the watchdog stopped before the writes ended, so nothing was proven' }
if ($stopped) { Exit-Proof "the watchdog stopped a call whose deadline was an hour away: $stopped" }
if ($failures.Count -gt 0) {
    Exit-Proof "$($failures.Count) of $writes writes or removals failed while the watchdog read the file; first: $($failures[0])"
}
Write-Output "PASSED: $writes writes and removals beside the watchdog, none failed"
