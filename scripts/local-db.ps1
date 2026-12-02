param([ValidateSet('start','stop')][string]$Action = 'start')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$dbDirectory = Join-Path $projectRoot '.local-pg/data'
$pgCtl = 'C:\Program Files\PostgreSQL\17\bin\pg_ctl.exe'
if (!(Test-Path -LiteralPath $dbDirectory)) { throw 'Local database is missing. Follow the PostgreSQL setup in README.md.' }
if (!(Test-Path -LiteralPath $pgCtl)) { throw 'PostgreSQL 17 was not found. Follow README.md to configure PostgreSQL.' }
if ($Action -eq 'stop') {
  & $pgCtl -D $dbDirectory -m fast -w stop
} else {
  & $pgCtl -D $dbDirectory status *> $null
  if ($LASTEXITCODE -eq 0) { Write-Output 'Project PostgreSQL is already running.'; exit 0 }
  & $pgCtl -D $dbDirectory -l (Join-Path $projectRoot '.local-pg/server.log') -o '-p 55439 -h 127.0.0.1' -w start
}
exit $LASTEXITCODE
