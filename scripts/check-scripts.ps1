# Fails if any PowerShell script in scripts/ has a syntax error (Windows PowerShell 5.1 and pwsh).
# Run by test.ps1 and CI, so the Windows-only scripts are checked even on a Linux runner.
# Usage: .\scripts\check-scripts.ps1
$ErrorActionPreference = 'Stop'
$bad = 0
foreach ($f in Get-ChildItem -Path $PSScriptRoot -Filter *.ps1) {
    $errors = $null
    [void][System.Management.Automation.Language.Parser]::ParseFile($f.FullName, [ref]$null, [ref]$errors)
    if ($errors) {
        $bad++
        foreach ($e in $errors) { Write-Host "$($f.Name):$($e.Extent.StartLineNumber): $($e.Message)" }
    } else {
        Write-Host "ok  $($f.Name)"
    }
}
if ($bad) { Write-Host "$bad script(s) failed to parse." ; exit 1 }
exit 0
