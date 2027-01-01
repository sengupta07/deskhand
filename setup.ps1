# Sets Deskhand up on this computer: copies it to your user folder, OBS, the firewall, and starting at login. Safe to run again.
# -Check only says what it would do. -FilesOnly copies and builds, and changes nothing else.
param([switch]$Check, [switch]$FilesOnly, [string]$To = "$env:USERPROFILE\Deskhand")
$ErrorActionPreference = 'Stop'; $here = $PSScriptRoot; $port = 8765
function Say($t, $c = 'Gray') { Write-Host "  $t" -ForegroundColor $c }
Write-Host "`n  Deskhand setup`n" -ForegroundColor White
if (-not (Test-Path "$here\main.mjs") -or -not (Test-Path "$here\public\index.html")) { Say 'Some files are missing. Right-click the zip, choose Extract All, and run Set up from the folder that appears.' Yellow; exit 1 }
if (-not (Test-Path "$here\node\node.exe") -and -not (Get-Command node -ErrorAction Ignore)) { Say 'This is only the source code. Download Deskhand.zip instead, from https://github.com/sengupta07/deskhand/releases/latest' Yellow; exit 1 }

if ($here.TrimEnd('\') -ne $To.TrimEnd('\')) {
  if ($Check) { Say "Files: would copy to $To" } else {
    if (-not $FilesOnly) { & "$here\stop.ps1" -Folder $To }
    New-Item -ItemType Directory -Force $To | Out-Null; Copy-Item "$here\*" $To -Recurse -Force -Exclude 'data'
    Get-ChildItem $To -Recurse -File | Unblock-File; Say "Files: copied to $To"; $here = $To
  }
}
$own = Join-Path $here 'node\node.exe'; $node = if (Test-Path $own) { $own } else { (Get-Command node -ErrorAction Ignore).Source }
if (-not $node -or [int]((& $node -v) -replace '^v(\d+).*', '$1') -lt 22) { Say 'This needs Node.js 22 or newer: https://nodejs.org' Yellow; exit 1 }
if (-not (Test-Path "$here\laptop\laptop.exe")) { if ($Check) { Say 'Windows part: would build it here' } else { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$here\laptop\build.ps1"; if ($LASTEXITCODE -or -not (Test-Path "$here\laptop\laptop.exe")) { Say 'Could not build the Windows part.' Red; exit 1 }; Say 'Windows part: built on this computer' } }
if ($FilesOnly) { exit 0 }

# OBS is optional: without it everything except recording works.
$obs = @("$env:ProgramFiles\obs-studio\bin\64bit\obs64.exe", "${env:ProgramFiles(x86)}\obs-studio\bin\64bit\obs64.exe", "${env:ProgramFiles(x86)}\Steam\steamapps\common\OBS Studio\bin\64bit\obs64.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $obs) { $obs = (Get-ItemProperty 'HKLM:\SOFTWARE\OBS Studio' -ErrorAction Ignore).'(default)' }
if (-not $obs -and $Check) { Say 'OBS: not installed. Would offer to install the latest version' }
elseif (-not $obs) {
  Say 'OBS Studio is not installed. It is the free app that does the recording. Everything else works without it.'
  if ((Get-Command winget -ErrorAction Ignore) -and (Read-Host '  Install the latest OBS Studio now? (Y/N)') -match '^y') { & winget install --id OBSProject.OBSStudio -e --source winget; $obs = Test-Path "$env:ProgramFiles\obs-studio\bin\64bit\obs64.exe" }
  if (-not $obs) { Say 'OBS: skipped. To record later, install it from https://obsproject.com and run Set up again.' Yellow }
}
if ($obs) { if ($Check) { Say 'OBS: found. Would make sure its remote control is on, with a password' } else { Say ('OBS: ' + (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$here\setup-obs.ps1")) } }

# Windows blocks other devices until a rule allows them. This lets in the home network, nothing else.
$open = Get-NetFirewallRule -DisplayName 'Deskhand' -ErrorAction Ignore
if ($open) { Say 'Firewall: already set' }
elseif ($Check) { Say "Firewall: would let your phone reach port $port (Windows asks for permission)" }
else {
  Say 'Firewall: Windows now asks for permission. Choose Yes, so your phone can connect.'
  $rule = "New-NetFirewallRule -DisplayName 'Deskhand' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -RemoteAddress LocalSubnet -Program '$($node -replace "'", "''")' | Out-Null"
  try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($rule))) } catch { }
  if (Get-NetFirewallRule -DisplayName 'Deskhand' -ErrorAction Ignore) { Say 'Firewall: your phone is allowed in' } else { Say 'Firewall: not changed. If your phone can''t connect, run this again and choose Yes.' Yellow }
}
if ($Check) { Say 'Login: would start Deskhand when you log in, and add it to the Start menu'; exit 0 }

Say ('Login: ' + (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$here\setup-startup.ps1")); if ($LASTEXITCODE) { exit 1 }
$up = $false; for ($i = 0; $i -lt 60 -and -not $up; $i++) { try { Invoke-WebRequest "http://localhost:$port/api/ping" -UseBasicParsing -TimeoutSec 1 | Out-Null; $up = $true } catch { Start-Sleep -Milliseconds 250 } }
if (-not $up) { Say "It did not start. The reason should be in $here\data\helper.log" Red; exit 1 }
Say 'Ready. Scan the code that opens now with your phone.' Green
Start-Process "http://localhost:$port/pair"
