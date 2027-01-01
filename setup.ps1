# Sets Deskhand up on this computer: copies it to your user folder, OBS, the firewall, and starting at login. Safe to run again.
# -Away only does the Tailscale step. -Check only says what it would do. -FilesOnly copies and builds, and changes nothing else.
param([switch]$Check, [switch]$FilesOnly, [switch]$Away, [string]$To = "$env:USERPROFILE\Deskhand", [string]$Tailscale = "$env:ProgramFiles\Tailscale\tailscale.exe", [int]$Wait = 300)
$ErrorActionPreference = 'Stop'; $here = $PSScriptRoot; $port = 8765; if ($Away) { $To = $here }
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

# Away from home is optional. Tailscale makes a private tunnel between the phone and this computer, so nothing is opened to the internet.
function Get-Tunnel { $ErrorActionPreference = 'Continue'; if (-not (Test-Path $Tailscale)) { return 'missing' }; try { if ((& $Tailscale status --json 2>$null | Out-String | ConvertFrom-Json).BackendState -eq 'Running') { return 'ready' } } catch { }; 'signin' }
function Add-Tunnel {
  $s = Get-Tunnel
  if ($s -eq 'missing') {
    if (-not (Get-Command winget -ErrorAction Ignore)) { Say 'Tailscale: this Windows can''t install it by itself. Get it from https://tailscale.com/download, then run Set up again.' Yellow; return $false }
    Say 'Tailscale: installing it now. Choose Yes when Windows asks.'; & winget install --id Tailscale.Tailscale -e --source winget | Out-Host
    if ((Get-Tunnel) -eq 'missing') { Say 'Tailscale: not installed. Deskhand works on your Wi-Fi. To try again, use Install on its page.' Yellow; return $false }
    Say 'Tailscale: installed' Green; $s = Get-Tunnel
  }
  if ($s -eq 'signin') {
    $app = Join-Path (Split-Path $Tailscale) 'tailscale-ipn.exe'; if ((Test-Path $app) -and -not (Get-Process tailscale-ipn -ErrorAction Ignore)) { Start-Process $app; Start-Sleep 2 }
    Say 'Tailscale: sign in on the page that opens. Use your own account, and the same one on your phone later.'
    $out = Join-Path $env:TEMP "deskhand-$PID.txt"; $login = Start-Process $Tailscale -ArgumentList 'login' -WindowStyle Hidden -PassThru -RedirectStandardError $out -RedirectStandardOutput "$out.2"; $shown = $false; $end = (Get-Date).AddSeconds($Wait)
    Say 'Waiting for you to sign in. To skip this, press S.'
    while ((Get-Tunnel) -ne 'ready' -and (Get-Date) -lt $end) {
      if (-not $shown) { $m = [regex]::Match(((Get-Content $out, "$out.2" -ErrorAction Ignore) -join ' '), 'https://login\.tailscale\.com/[\w/.-]+'); if ($m.Success) { $shown = $true; Start-Process $m.Value } }
      $skip = $false; try { while ([Console]::KeyAvailable) { if ([Console]::ReadKey($true).Key -eq 'S') { $skip = $true } } } catch { }; if ($skip) { break }; Start-Sleep -Milliseconds 700
    }
    if (-not $login.HasExited) { Stop-Process -Id $login.Id -ErrorAction Ignore }; Start-Sleep -Milliseconds 200; Remove-Item $out, "$out.2" -ErrorAction Ignore
    if ((Get-Tunnel) -ne 'ready') { Say 'Tailscale: not signed in yet. Deskhand works on your Wi-Fi. To finish, click the Tailscale icon near the clock, or use Sign in on the Deskhand page.' Yellow; return $false }
  }
  Say 'Tailscale: installed and signed in' Green; return $true
}
$tunnel = $false; $was = try { (Get-Content "$here\data\away.json" -Raw -ErrorAction Stop | ConvertFrom-Json).on } catch { $false }

if (-not $Away) {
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
}

if ($Check) { Say @{ missing = 'Tailscale: not installed. Would offer it, for use away from home'; signin = 'Tailscale: installed, not signed in. Would offer to sign in'; ready = 'Tailscale: installed and signed in. Would offer use away from home' }[(Get-Tunnel)] }
elseif ($Away -or $was) { $tunnel = Add-Tunnel }
else {
  Say 'Optional: use it away from home too, over mobile data. This needs Tailscale, a free app that makes a private tunnel'
  Say 'between your phone and this computer. You sign in with your own account. You can also add it later.'
  if ((Read-Host '  Set that up now? (Y/N)') -match '^y') { $tunnel = Add-Tunnel } else { Say 'Away from home: skipped' }
}

# Windows blocks other devices until a rule allows them. This lets in the home network, and your own tunnel if you use it, nothing else.
$from = if ($tunnel) { 'LocalSubnet,100.64.0.0/10' } else { 'LocalSubnet' }
function Test-Rule { $r = Get-NetFirewallRule -DisplayName 'Deskhand' -ErrorAction Ignore; if (-not $r) { return $false }; if (-not $tunnel) { return $true }; $list = @($r | Get-NetFirewallAddressFilter | ForEach-Object { $_.RemoteAddress }); return @($list -like '100.64.*').Count -gt 0 }
if (Test-Rule) { Say 'Firewall: already set' }
elseif ($Check) { Say "Firewall: would let your phone reach port $port (Windows asks for permission)" }
else {
  Say 'Firewall: Windows now asks for permission. Choose Yes, so your phone can connect.'
  $rule = "Remove-NetFirewallRule -DisplayName 'Deskhand' -ErrorAction Ignore; New-NetFirewallRule -DisplayName 'Deskhand' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $port -RemoteAddress $from -Program '$($node -replace "'", "''")' | Out-Null"
  try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-EncodedCommand', ([Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($rule))) } catch { }
  if (Test-Rule) { Say 'Firewall: your phone is allowed in' } else { Say 'Firewall: not changed. If your phone can''t connect, run this again and choose Yes.' Yellow }
}
if ($Check) { Say 'Login: would start Deskhand when you log in, and add it to the Start menu'; exit 0 }

if ($Away) { Say 'Go back to the Deskhand page to finish.' Green; Start-Sleep 4; exit 0 }
Say ('Login: ' + (& powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$here\setup-startup.ps1")); if ($LASTEXITCODE) { exit 1 }
$up = $false; for ($i = 0; $i -lt 60 -and -not $up; $i++) { try { Invoke-WebRequest "http://127.0.0.1:$port/api/ping" -UseBasicParsing -TimeoutSec 3 | Out-Null; $up = $true } catch { Start-Sleep -Milliseconds 250 } }
if (-not $up) { Say "It did not start. The reason should be in $here\data\helper.log" Red; exit 1 }
if ($tunnel -and -not $was) {
  $now = Invoke-RestMethod "http://127.0.0.1:$port/pair/state"
  if ($now.phones.Count) { Say 'Away from home: ready. Turn it on with your PIN, on the page that opens.' Green }
  else { try { Invoke-RestMethod "http://127.0.0.1:$port/pair/away" -Method Post -Headers @{ 'x-obs-remote' = '1' } -Body '{"on":true}' | Out-Null; Say 'Away from home: on. The steps on your phone include Tailscale.' Green } catch { Say 'Away from home: not on yet. Use Turn on, on the page that opens.' Yellow } }
}
Say 'Ready. Scan the code that opens now with your phone.' Green
Start-Process "http://localhost:$port/pair"
