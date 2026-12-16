# Local launcher for the zip distribution (CLAUDE.md decision 7 fallback).
# Serves the app folder on http://localhost:<port>/ using only what ships with Windows
# (PowerShell + .NET HttpListener): no installs and no admin rights. localhost is a secure
# context, so the service worker and offline mode work exactly as over HTTPS.
# Usage (one line):  powershell -ExecutionPolicy Bypass -File start.ps1 [-Port 8765] [-Root .\app] [-NoBrowser]
param(
  [int]$Port = 8765,
  [string]$Root = (Join-Path $PSScriptRoot 'app'),
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path $Root).Path
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json'; '.webmanifest' = 'application/manifest+json'
  '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.ico' = 'image/x-icon'
  '.woff' = 'font/woff'; '.woff2' = 'font/woff2'; '.ttf' = 'font/ttf'; '.txt' = 'text/plain; charset=utf-8'
}
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() } catch {
  # Fixed port (CLAUDE.md decision 11): browser data is tied to http://localhost:8765, so never pick another port silently.
  Write-Host "Port $Port is already in use. Is the app already running in another window? Close it and try again."
  exit 1
}
$url = "http://localhost:$Port/"
Write-Host "Serving $Root at $url  (close this window to stop)"
if (-not $NoBrowser) { Start-Process $url }
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
      if ($rel -eq '') { $rel = 'index.html' }
      $path = [IO.Path]::GetFullPath((Join-Path $Root $rel))
      # Refuse anything outside the app folder; unknown paths fall back to index.html (app routes).
      if ($path -ne $Root -and -not $path.StartsWith($Root.TrimEnd('\') + '\', [StringComparison]::OrdinalIgnoreCase)) { $res.StatusCode = 403; continue }
      if (-not [IO.File]::Exists($path)) {
        if ([IO.Path]::GetExtension($rel) -ne '') { $res.StatusCode = 404; continue }
        $path = Join-Path $Root 'index.html'
      }
      $ext = [IO.Path]::GetExtension($path).ToLowerInvariant()
      $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
      # The service worker script must always be revalidated so updates are found.
      if ($rel -eq 'sw.js' -or $ext -eq '.html') { $res.Headers.Add('Cache-Control', 'no-cache') }
      $bytes = [IO.File]::ReadAllBytes($path)
      $res.ContentLength64 = $bytes.Length
      $res.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch {
      $res.StatusCode = 500
    } finally {
      $res.Close()
    }
  }
} finally {
  $listener.Stop()
}
