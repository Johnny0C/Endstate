# Builds the zip distribution: app/ (the PWA build) + start.cmd + start.ps1.
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$stage = Join-Path $here 'out\zip-stage'
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force (Join-Path $stage 'app') | Out-Null
Copy-Item -Recurse (Join-Path $here 'dist\*') (Join-Path $stage 'app')
Copy-Item (Join-Path $here 'launcher\start.cmd'), (Join-Path $here 'launcher\start.ps1') $stage
$zip = Join-Path $here 'out\nato-sketch-spike.zip'
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip
Write-Host "Wrote $zip ($((Get-Item $zip).Length) bytes)"
