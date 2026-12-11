[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [ValidatePattern('^[A-Za-z_][A-Za-z0-9_]*$')]
    [string]$DatabaseRole,

    [switch]$Execute,

    [string]$BackupDirectory = (Join-Path $env:LOCALAPPDATA 'NMH\database-backups')
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $Execute) {
    throw 'No database work was started. Rerun with -Execute after reviewing the seed and backup requirements.'
}
if ($DatabaseRole -in @('nmh_app', 'nmh_jobs')) {
    throw 'The application and jobs roles are prohibited for MOCK seeding. Use the approved seed-table owner role.'
}

$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$seedFile = Join-Path $repoRoot 'packages\db\database\master_seed.sql'
$verifyFile = Join-Path $repoRoot 'packages\db\database\verify_seed.sql'
$psql = 'C:\Program Files\PostgreSQL\18\bin\psql.exe'
$pgDump = 'C:\Program Files\PostgreSQL\18\bin\pg_dump.exe'
$pgRestore = 'C:\Program Files\PostgreSQL\18\bin\pg_restore.exe'
$database = 'nmh_dev'
$hostName = 'localhost'
$port = '5432'

foreach ($requiredFile in @($seedFile, $verifyFile, $psql, $pgDump, $pgRestore)) {
    if (-not (Test-Path -LiteralPath $requiredFile -PathType Leaf)) {
        throw "Required seed tool or file is missing: $requiredFile"
    }
}

$backupFullPath = [IO.Path]::GetFullPath($BackupDirectory)
$repoPrefix = $repoRoot.TrimEnd('\') + '\'
if ($backupFullPath.Equals($repoRoot, [StringComparison]::OrdinalIgnoreCase) -or
    $backupFullPath.StartsWith($repoPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'The backup directory must be outside the repository to avoid exposing database contents in source control.'
}

if (-not (Test-Path -LiteralPath $backupFullPath -PathType Container)) {
    New-Item -ItemType Directory -Path $backupFullPath -Force | Out-Null
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupFile = Join-Path $backupFullPath "nmh_dev-before-seed-$timestamp.dump"
$logFile = Join-Path $backupFullPath "nmh-seed-$timestamp.log"
if (Test-Path -LiteralPath $backupFile) {
    throw "Refusing to overwrite an existing backup: $backupFile"
}
if (Test-Path -LiteralPath $logFile) {
    throw "Refusing to overwrite an existing execution log: $logFile"
}

Start-Transcript -LiteralPath $logFile -NoClobber | Out-Null
try {
    Write-Output "Execution log: $logFile"

    $identityQuery = @"
WITH seed_tables(name) AS (
    SELECT unnest(ARRAY[
        'Setting','Page','ContentBlock','Department','Doctor','DoctorDepartment','DoctorSchedule',
        'ServiceCategory','Service','ServiceDoctor','LabCategory','LabTest','Package','PackageDepartment',
        'PackageItem','Medicine','StockBatch','Scheme','Insurer','CollegeDepartment','Faculty','Course',
        'Patient','Appointment'
    ]::text[])
),
targets AS (
    SELECT t.name,c.oid,c.relowner
    FROM seed_tables t
    LEFT JOIN pg_class c ON c.relname=t.name AND c.relnamespace='public'::regnamespace AND c.relkind='r'
)
SELECT current_database() || '|' || current_user || '|' ||
       bool_and(oid IS NOT NULL)::text || '|' ||
       bool_and(relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user))::text
FROM targets;
"@
    $identityOutput = & $psql -h $hostName -p $port -U $DatabaseRole -d $database -X -qAt -v ON_ERROR_STOP=1 -W -c $identityQuery
    $identityExitCode = $LASTEXITCODE
    if ($identityExitCode -ne 0) {
        throw "Read-only database preflight failed (psql exit $identityExitCode). No backup or seed was run."
    }

    $identityParts = (($identityOutput | Out-String).Trim() -split '\|')
    if ($identityParts.Count -ne 4 -or
        $identityParts[0] -ne $database -or
        $identityParts[1] -ne $DatabaseRole -or
        $identityParts[2] -ne 'true' -or
        $identityParts[3] -ne 'true') {
        throw 'Preflight rejected the connection: nmh_dev and ownership of all seed target tables are required. No backup or seed was run.'
    }

    Write-Output "Creating a full custom-format backup of $database at $backupFile"
    & $pgDump -h $hostName -p $port -U $DatabaseRole -d $database -F c -f $backupFile -W
    $backupExitCode = $LASTEXITCODE
    if ($backupExitCode -ne 0 -or -not (Test-Path -LiteralPath $backupFile -PathType Leaf) -or (Get-Item -LiteralPath $backupFile).Length -eq 0) {
        throw "Database backup failed (pg_dump exit $backupExitCode). Seed execution was not started."
    }
    Write-Output 'Validating the custom-format backup archive.'
    & $pgRestore --list $backupFile | Out-Null
    $backupValidationExitCode = $LASTEXITCODE
    if ($backupValidationExitCode -ne 0) {
        throw "Database backup validation failed (pg_restore exit $backupValidationExitCode). Seed execution was not started."
    }

    Write-Output 'Running the master SQL entrypoint with ON_ERROR_STOP enabled.'
    & $psql -h $hostName -p $port -U $DatabaseRole -d $database -X -v ON_ERROR_STOP=1 -W -f $seedFile
    $seedExitCode = $LASTEXITCODE
    if ($seedExitCode -ne 0) {
        throw "SEED EXECUTION: FAILED (psql exit $seedExitCode). Some earlier per-file transactions may have committed; preserve the backup and investigate before rerunning."
    }
    Write-Output 'SEED EXECUTION: SUCCESS (master script returned after its final per-file commit).'

    Write-Output 'Running the read-only verification script.'
    & $psql -h $hostName -p $port -U $DatabaseRole -d $database -X -v ON_ERROR_STOP=1 -W -f $verifyFile
    $verifyExitCode = $LASTEXITCODE
    if ($verifyExitCode -ne 0) {
        throw "SEED COMMITTED; VERIFICATION: FAILED (psql exit $verifyExitCode)."
    }
    Write-Output 'SEED VERIFICATION: COMPLETED (review reported counts and zero-row checks; this does not assert expected counts).'
}
catch {
    Write-Output 'SEED PROCESS: FAILED'
    throw
}
finally {
    Stop-Transcript | Out-Null
}
