param(
  [int]$Port = 4173
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$DistDir = [System.IO.Path]::GetFullPath((Join-Path $Root 'dist'))

if (-not (Test-Path $DistDir)) {
  Write-Error "dist/ folder not found. Run .\scripts\build-invites.ps1 first."
  exit 1
}

$MimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'application/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.png'  = 'image/png'
  '.webp' = 'image/webp'
  '.svg'  = 'image/svg+xml'
  '.ttf'  = 'font/ttf'
  '.woff2'= 'font/woff2'
  '.mp3'  = 'audio/mpeg'
  '.pdf'  = 'application/pdf'
  '.txt'  = 'text/plain; charset=utf-8'
}

$Listener = New-Object System.Net.HttpListener
$Prefix = "http://127.0.0.1:$Port/"
$Listener.Prefixes.Add($Prefix)
$Listener.Start()

Write-Host "Serving dist/ at $Prefix"
Write-Host "  All 4 Events:   ${Prefix}i/k9x4m2p7q3v8/"
Write-Host "  Friends:        ${Prefix}i/r3t8w1q5n6y2/"
Write-Host "  Wedding Only:   ${Prefix}i/b7n2v6z9c4h8/"
Write-Host "  Private Gate:   $Prefix"

try {
  while ($Listener.IsListening) {
    $Ctx = $Listener.GetContext()
    $ReqPath = [System.Uri]::UnescapeDataString($Ctx.Request.Url.AbsolutePath)

    if ($ReqPath.EndsWith('/')) { $ReqPath += 'index.html' }
    $RelPath = $ReqPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
    $FullPath = [System.IO.Path]::GetFullPath((Join-Path $DistDir $RelPath))

    if ((Test-Path $FullPath -PathType Container)) {
      $Ctx.Response.StatusCode = 301
      $Ctx.Response.RedirectLocation = $Ctx.Request.Url.AbsolutePath + '/'
      $Ctx.Response.OutputStream.Close()
      continue
    }

    if ($FullPath.StartsWith($DistDir, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path $FullPath -PathType Leaf)) {
      $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
      $Ctx.Response.ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { 'application/octet-stream' }
      $Ctx.Response.AddHeader('Cache-Control', 'no-store')
      $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
      $Ctx.Response.ContentLength64 = $Bytes.Length
      $Ctx.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
    } else {
      $Ctx.Response.StatusCode = 404
      $Msg = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
      $Ctx.Response.OutputStream.Write($Msg, 0, $Msg.Length)
    }
    $Ctx.Response.OutputStream.Close()
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
