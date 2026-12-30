<#
.SYNOPSIS
  Option 2 Static Token-Split Builder for Windows PowerShell (Zero Dependencies).
  Reads private wedding-master.json and outputs deploy-ready dist/ with isolated
  per-tier JSON/JS bundles and pretty /i/<token>/ entry pages.
#>
$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$MasterPath = Join-Path $Root 'wedding-master.json'
$SrcDir = Join-Path $Root 'src'
$DistDir = Join-Path $Root 'dist'

function Fail([string]$Msg) {
  Write-Error "[BUILD ERROR] $Msg"
  exit 1
}

function Escape-Html([string]$Val) {
  if ($null -eq $Val) { return '' }
  return $Val.Replace('&','&amp;').Replace('<','&lt;').Replace('>','&gt;').Replace('"','&quot;').Replace("'",'&#39;')
}

function Write-Utf8NoBom([string]$FilePath, [string]$Text) {
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($FilePath, $Text, $utf8NoBom)
}

if (-not (Test-Path $MasterPath)) { Fail "Cannot find $MasterPath" }
if (-not (Test-Path $SrcDir)) { Fail "Cannot find $SrcDir" }

$Master = [System.IO.File]::ReadAllText($MasterPath, [System.Text.Encoding]::UTF8) | ConvertFrom-Json

# Validate theme hex colors
$ColorKeys = @(
  'paper','paperWarm','paperCard','espresso','caramel',
  'gold','goldBright','goldDeep','dark','darkWarm',
  'onDark','onDarkMuted','accent','heroOverlay'
)
foreach ($k in $ColorKeys) {
  $v = $Master.theme.$k
  if ($null -eq $v -or $v -notmatch '^#[0-9a-fA-F]{6}$') {
    Fail "theme.$k must be a 6-digit hex color like #F8F3EA (got: $v)"
  }
}

# Validate venues & events
$VenueMap = @{}
foreach ($v in $Master.venues) { $VenueMap[$v.id] = $v }
if ($VenueMap.Count -eq 0) { Fail 'At least one venue is required.' }

$EventMap = @{}
foreach ($e in $Master.events) {
  if ($e.id -notmatch '^[a-z0-9-]+$') { Fail "Invalid event id: $($e.id)" }
  if ($EventMap.ContainsKey($e.id)) { Fail "Duplicate event id: $($e.id)" }
  if ($e.venueId -and -not $VenueMap.ContainsKey($e.venueId)) { Fail "Event '$($e.id)' references unknown venueId '$($e.venueId)'" }
  $EventMap[$e.id] = $e
}

# Validate tiers
$TokenSet = @{}
foreach ($t in $Master.tiers) {
  if ($t.token -notmatch '^[a-zA-Z0-9_-]{8,}$') { Fail "Tier '$($t.id)' token must be >= 8 URL-safe chars." }
  if ($TokenSet.ContainsKey($t.token)) { Fail "Duplicate tier token: $($t.token)" }
  $TokenSet[$t.token] = $true
  if ($null -eq $t.allowedEvents -or $t.allowedEvents.Count -eq 0) { Fail "Tier '$($t.id)' needs allowedEvents." }
  foreach ($eid in $t.allowedEvents) {
    if (-not $EventMap.ContainsKey($eid)) { Fail "Tier '$($t.id)' references unknown event '$eid'" }
  }
}

# Clean & recreate dist/
if (Test-Path $DistDir) { Remove-Item -Path $DistDir -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $DistDir 'data') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $DistDir 'i') -Force | Out-Null

# Copy static assets & source
Write-Utf8NoBom (Join-Path $DistDir '.nojekyll') ''
$RawIndexHtml = [System.IO.File]::ReadAllText((Join-Path $SrcDir 'index.html'), [System.Text.Encoding]::UTF8)
$RootIndexHtml = $RawIndexHtml.Replace('<!-- TOKEN_HEAD_INJECT -->', '  <script src="data/public-shell.js"></script>')
Write-Utf8NoBom (Join-Path $DistDir 'index.html') $RootIndexHtml
Copy-Item -Path (Join-Path $SrcDir 'style.css') -Destination (Join-Path $DistDir 'style.css') -Force
Copy-Item -Path (Join-Path $SrcDir 'app.js') -Destination (Join-Path $DistDir 'app.js') -Force
Copy-Item -Path (Join-Path $SrcDir 'assets') -Destination (Join-Path $DistDir 'assets') -Recurse -Force

# Safe public shell (ZERO events, ZERO venues, ZERO dates, ZERO tokens)
$PublicShell = [ordered]@{
  previewMode = [bool]$Master.previewMode
  theme       = $Master.theme
  access      = $Master.access
  couple      = [ordered]@{
    bride    = $Master.couple.bride
    groom    = $Master.couple.groom
    initials = $Master.couple.initials
  }
  assets      = [ordered]@{
    logo = $Master.assets.logo
  }
}
$ShellJson = $PublicShell | ConvertTo-Json -Depth 10
Write-Utf8NoBom (Join-Path $DistDir 'data\public-shell.json') $ShellJson
Write-Utf8NoBom (Join-Path $DistDir 'data\public-shell.js') "window.__WEDDING_SHELL__ = $ShellJson;`n"

$BaseUrl = ([string]$Master.site.baseUrl).TrimEnd('/')
if ([string]::IsNullOrWhiteSpace($BaseUrl)) { $BaseUrl = 'https://your-domain.com' }

$LinkRows = @()

foreach ($tier in $Master.tiers) {
  $AllowedSet = @{}
  foreach ($eid in $tier.allowedEvents) { $AllowedSet[$eid] = $true }

  $FilteredEvents = @($Master.events | Where-Object { $AllowedSet.ContainsKey($_.id) })
  $UsedVenueIds = @{}
  foreach ($evt in $FilteredEvents) { $UsedVenueIds[$evt.venueId] = $true }
  $FilteredVenues = @($Master.venues | Where-Object { $UsedVenueIds.ContainsKey($_.id) })

  # Clone couple & apply optional tier greeting override
  $CoupleCopy = [ordered]@{}
  foreach ($p in $Master.couple.PSObject.Properties) { $CoupleCopy[$p.Name] = $p.Value }
  if ($tier.PSObject.Properties['invitationOverride'] -and -not [string]::IsNullOrWhiteSpace($tier.invitationOverride)) {
    $CoupleCopy['invitation'] = $tier.invitationOverride
  }

  # Clone closing & apply optional tier PDF override
  $ClosingCopy = [ordered]@{}
  foreach ($p in $Master.closing.PSObject.Properties) { $ClosingCopy[$p.Name] = $p.Value }
  if ($tier.PSObject.Properties['invitationFile'] -and -not [string]::IsNullOrWhiteSpace($tier.invitationFile)) {
    $ClosingCopy['invitationFile'] = $tier.invitationFile
  }
  # The automatic PDF is only drawn by build-invites.mjs, so hide the button in this preview
  if ($ClosingCopy['invitationFile'] -eq 'auto') { $ClosingCopy['invitationFile'] = '' }

  # Clone features & apply optional tier overrides
  $FeaturesCopy = [ordered]@{}
  foreach ($p in $Master.features.PSObject.Properties) { $FeaturesCopy[$p.Name] = $p.Value }
  if ($tier.PSObject.Properties['features'] -and $null -ne $tier.features) {
    foreach ($p in $tier.features.PSObject.Properties) { $FeaturesCopy[$p.Name] = $p.Value }
  }

  $Payload = [ordered]@{
    previewMode  = [bool]$Master.previewMode
    designStyle  = if ($Master.PSObject.Properties['designStyle']) { $Master.designStyle } else { 'a' }
    theme        = $Master.theme
    themePresets = if ($Master.PSObject.Properties['themePresets']) { $Master.themePresets } else { $null }
    access       = $Master.access
    couple      = $CoupleCopy
    story       = $Master.story
    gallery     = @($Master.gallery | Where-Object { $_ })
    venues      = $FilteredVenues
    events      = $FilteredEvents
    closing     = $ClosingCopy
    assets      = $Master.assets
    focalPoints = $Master.focalPoints
    features    = $FeaturesCopy
  }

  $PayloadJson = $Payload | ConvertTo-Json -Depth 12
  Write-Utf8NoBom (Join-Path $DistDir "data\$($tier.token).json") $PayloadJson
  Write-Utf8NoBom (Join-Path $DistDir "data\$($tier.token).js") "window.__WEDDING_PAYLOAD__ = $PayloadJson;`n"

  $TierDir = Join-Path $DistDir "i\$($tier.token)"
  New-Item -ItemType Directory -Path $TierDir -Force | Out-Null

  $OgTitle = Escape-Html ([string]$Master.site.ogTitle)
  $OgDesc = Escape-Html ([string]$Master.site.ogDescription)
  $OgImg = Escape-Html "$BaseUrl/$($Master.assets.hero)"
  $SafeToken = Escape-Html $tier.token

  $InjectHead = @(
    '  <base href="../../">',
    '  <meta property="og:type" content="website">',
    "  <meta property=""og:title"" content=""$OgTitle"">",
    "  <meta property=""og:description"" content=""$OgDesc"">",
    "  <meta property=""og:image"" content=""$OgImg"">",
    '  <meta name="twitter:card" content="summary_large_image">',
    "  <script>window.__INVITE_TOKEN__ = ""$SafeToken"";</script>",
    "  <script src=""data/$SafeToken.js""></script>"
  ) -join "`n"

  $TierHtml = $RawIndexHtml.Replace('<!-- TOKEN_HEAD_INJECT -->', $InjectHead)
  Write-Utf8NoBom (Join-Path $TierDir 'index.html') $TierHtml

  $EventNames = ($FilteredEvents | ForEach-Object { $_.name }) -join ', '
  $LinkRows += [PSCustomObject]@{
    Label     = if ($tier.label) { $tier.label } else { $tier.id }
    Events    = $EventNames
    PrettyUrl = "$BaseUrl/i/$($tier.token)/"
    QueryUrl  = "$BaseUrl/?i=$($tier.token)"
    LocalFile = "dist/i/$($tier.token)/index.html"
  }
}

$MdLines = @(
  '# Mansi & Samarth — Private Guest Invitation Links',
  '',
  '> **Keep this file private.** It is generated outside `dist/` and is never uploaded to the live website.',
  '',
  '| Guest Group | Visible Events | Live WhatsApp Link (Recommended) | Query Link (Alternate) | Local Offline Preview |',
  '|---|---|---|---|---|'
)
foreach ($r in $LinkRows) {
  $MdLines += "| $($r.Label) | $($r.Events) | ``$($r.PrettyUrl)`` | ``$($r.QueryUrl)`` | ``$($r.LocalFile)`` |"
}
$MdLines += @(
  '',
  '### Revoking or Rotating a Link',
  '1. Change that tier''s `token` in `wedding-master.json` to a new random string (at least 8 characters).',
  '2. Re-run the build (`npm run build` or `.\scripts\build-invites.ps1`) and redeploy `dist/`.',
  '3. The old link immediately stops working and shows the private invitation gate.',
  ''
)

Write-Utf8NoBom (Join-Path $Root 'INVITE_LINKS.md') ($MdLines -join "`n")

Write-Output "Built $($LinkRows.Count) isolated guest tier bundles into dist/"
foreach ($r in $LinkRows) {
  Write-Output "  - $($r.Label): $($r.Events) -> $($r.LocalFile)"
}
Write-Output 'Updated private cheat sheet: INVITE_LINKS.md'
