# The admin portal (README.md, "The admin portal"): started in this window and opened in the browser. Closing the
# window stops it. Double-click scripts\admin.cmd, or run:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\admin-windows.ps1
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot

function Find-Node {
  $onPath = Get-Command node -ErrorAction SilentlyContinue
  if ($onPath) { return $onPath.Source }
  # (the copy of Node kept in the user's own programs folder, newest first, as scripts/live-windows.ps1 finds it)
  $kept = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Programs\nodejs\*\node.exe") -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1
  if ($kept) { return $kept.FullName }
  throw "Node.js was not found."
}

$node = Find-Node
$env:PATH = "$(Split-Path -Parent $node);$env:PATH"
Set-Location $repo
$Host.UI.RawUI.WindowTitle = "Prosophic admin"
& npm.cmd run --silent admin -- --open
# (it has stopped: whatever it said stays readable until the window is closed)
Write-Host ""
Read-Host "The admin portal has stopped. Press Enter to close this window"
