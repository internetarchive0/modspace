$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
if (!(Test-Path -LiteralPath '.env')) { throw 'Missing .env. Follow the first-time setup in README.md.' }
if (!(Test-Path -LiteralPath 'node_modules/.prisma/client/index.js')) { throw 'Run npm install and npm run db:generate first. See README.md.' }
& powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'local-db.ps1') start
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL could not start. See the message above.' }
& npm.cmd run db:migrate
if ($LASTEXITCODE -ne 0) { throw 'Database migration failed. See the message above.' }
Write-Output 'Starting Modspace. Open http://localhost:3000 (or your PORT from .env). Keep this window open.'
& npm.cmd start
exit $LASTEXITCODE
