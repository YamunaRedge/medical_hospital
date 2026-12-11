# Log grep (M2 gate): proves no password, OTP, token or cookie used by the integration tests
# appears in any captured API/worker log. Each test file writes, to apps/api/.test-artifacts/:
#   <name>.log           every pino line the app produced (level: trace)
#   <name>.secrets.json  every secret value that test file used
# This script searches ALL logs for ALL secrets, then deletes the secrets lists.
# Usage: .\scripts\check-test-logs.ps1   (test.ps1 runs it after the integration tests)
$ErrorActionPreference = 'Stop'
$dir = Join-Path (Split-Path -Parent $PSScriptRoot) 'apps\api\.test-artifacts'
if (-not (Test-Path $dir)) { Write-Host "No test artifacts in $dir (run the integration tests first)." -ForegroundColor Red; exit 1 }

$secretFiles = @(Get-ChildItem $dir -Filter *.secrets.json)
$logFiles = @(Get-ChildItem $dir -Filter *.log)
if ($secretFiles.Count -eq 0 -or $logFiles.Count -eq 0) { Write-Host "Missing secrets lists or logs in $dir." -ForegroundColor Red; exit 1 }

$secrets = New-Object System.Collections.Generic.HashSet[string]
foreach ($f in $secretFiles) {
    foreach ($s in (Get-Content $f.FullName -Raw | ConvertFrom-Json)) { if ($s.Length -ge 6) { [void]$secrets.Add($s) } }
}

$lines = 0
$leaks = 0
foreach ($log in $logFiles) {
    $text = [IO.File]::ReadAllText($log.FullName)
    $lines += ($text -split "`n").Count
    foreach ($s in $secrets) {
        # An all-digit secret (OTP) only counts as a standalone number: inside a longer digit run (pino's
        # epoch-ms "time" field) a 6-digit code matches by chance about once in four runs.
        $hit = if ($s -match '^\d+$') { [regex]::IsMatch($text, "(?<!\d)$s(?!\d)") } else { $text.Contains($s) }
        if ($hit) {
            $leaks++
            # Never print the secret itself: name the file and the secret's length only.
            Write-Host "LEAK: a $($s.Length)-character secret appears in $($log.Name)" -ForegroundColor Red
        }
    }
}
foreach ($f in $secretFiles) { Remove-Item $f.FullName -Force }

Write-Host "Scanned $($logFiles.Count) log files ($lines lines) for $($secrets.Count) secrets (passwords, OTP codes, tokens, cookies)."
if ($leaks -gt 0) { Write-Host "FAILED: $leaks secret occurrence(s) in logs." -ForegroundColor Red; exit 1 }
Write-Host "No secret appears in any log." -ForegroundColor Green
exit 0
