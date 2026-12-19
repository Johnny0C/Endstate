# Builds the zip distribution (CLAUDE.md decisions 7 and 11): app/ (the PWA build) + start.cmd + start.ps1.
# The launcher always serves on http://localhost:8765, because browser data is tied to that origin.
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$version = (Get-Content (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json).version
$stage = Join-Path $repo 'out\zip-stage'
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force (Join-Path $stage 'app') | Out-Null
Copy-Item -Recurse (Join-Path $repo 'dist\*') (Join-Path $stage 'app')
# The Cloudflare host's header rules; the launcher does not read them.
Remove-Item (Join-Path $stage 'app\_headers') -ErrorAction SilentlyContinue
Copy-Item (Join-Path $repo 'launcher\start.cmd'), (Join-Path $repo 'launcher\start.ps1') $stage
$zip = Join-Path $repo "out\endstate-$version.zip"
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip
Write-Host "Wrote $zip ($((Get-Item $zip).Length) bytes)"
