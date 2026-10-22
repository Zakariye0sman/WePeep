# The live site on this Windows computer: starts the live copy of the site (scripts/live.mjs, port 3200; while SITE_MODE
# is "soon", the coming-soon page in its place) and the Cloudflare Tunnel that brings prosophic.com to it, each with no
# window, and only if it is not running already.
# Windows runs this at logon (the "Prosophic live site" entry). By hand:
#
#   npm run live:up         start whatever is not running
#   npm run live:restart    stop the site and start it again (after `npm run live:build`); the tunnel is left alone
#   npm run live:down       stop both: prosophic.com then shows Cloudflare's error page
#
# What they say goes to live.log (the site) and tunnel.log (the tunnel), in this folder.
param([switch]$Restart, [switch]$Down)

$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
$port = 3200
$tunnel = "prosophic-live"

function Find-Node {
  $onPath = Get-Command node -ErrorAction SilentlyContinue
  if ($onPath) { return $onPath.Source }
  # (the copy of Node kept in the user's own programs folder, newest first: one folder down and no deeper, since
  # searching the whole of it is slow on a busy computer)
  $kept = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Programs\nodejs\*\node.exe") -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($kept) { return $kept.FullName }
  throw "Node.js was not found."
}

function Find-Cloudflared {
  $onPath = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($onPath) { return $onPath.Source }
  foreach ($place in "C:\Program Files (x86)\cloudflared\cloudflared.exe", "C:\Program Files\cloudflared\cloudflared.exe") { if (Test-Path $place) { return $place } }
  throw "cloudflared was not found."
}

function Get-SiteProcesses {
  # the site's own processes: whatever listens on its port, and the chain that started it (never anything else)
  $found = @()
  $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  $id = if ($listener) { $listener.OwningProcess } else { 0 }
  $steps = 0
  while ($id -and $steps -lt 5) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$id"
    if (-not $process -or $process.CommandLine -notmatch 'next|live\.mjs|coming-soon\.mjs') { break }
    $found += $process
    $id = $process.ParentProcessId
    $steps += 1
  }
  return $found
}

function Get-TunnelProcesses {
  return @(Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" | Where-Object { $_.CommandLine -match [regex]::Escape($tunnel) })
}

function Stop-Site {
  foreach ($process in Get-SiteProcesses) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
}

if ($Down) {
  Stop-Site
  foreach ($process in Get-TunnelProcesses) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
  "The live site and its tunnel are stopped."
  exit 0
}

if ($Restart) { Stop-Site }

if (@(Get-SiteProcesses).Count -eq 0) {
  Start-Process -FilePath (Find-Node) -ArgumentList "scripts/live.mjs", "start", "--log" -WorkingDirectory $repo -WindowStyle Hidden
  "Started the live site (port $port)."
} else {
  "The live site is already running."
}

if (@(Get-TunnelProcesses).Count -eq 0) {
  $log = Join-Path $repo "tunnel.log"
  Start-Process -FilePath (Find-Cloudflared) -ArgumentList "tunnel", "--no-autoupdate", "--logfile", "`"$log`"", "--loglevel", "info", "run", $tunnel -WorkingDirectory $repo -WindowStyle Hidden
  "Started the tunnel ($tunnel)."
} else {
  "The tunnel is already running."
}
