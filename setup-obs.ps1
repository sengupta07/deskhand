# Turns on OBS's own remote control (password stays on). Keeps a backup of the old setting.
$c = "$env:APPDATA\obs-studio\plugin_config\obs-websocket\config.json"
if (-not (Test-Path $c)) { # OBS was never opened: give it a random password before its first start
  $b = New-Object byte[] 18; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); New-Item -ItemType Directory -Force (Split-Path $c) | Out-Null
  [IO.File]::WriteAllText($c, ([ordered]@{ alerts_enabled = $false; auth_required = $true; first_load = $false; server_enabled = $true; server_password = ([Convert]::ToBase64String($b) -replace '[+/=]', 'x'); server_port = 4455 } | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
  'ready. Open OBS once yourself and answer its first questions.'; exit 0
}
if ((Get-Content $c -Raw | ConvertFrom-Json).server_enabled) { 'its remote control is already on'; exit 0 }
if (Get-Process obs64 -ErrorAction Ignore | Where-Object { $_.Path -like '*\obs-studio\*' }) { 'Close OBS first, then run this again.'; exit 1 }
$data = Join-Path $PSScriptRoot 'data'; New-Item -ItemType Directory -Force $data | Out-Null
$bak = Join-Path $data 'obs-websocket-config.backup.json'
if (-not (Test-Path $bak)) { Copy-Item $c $bak }
$j = Get-Content $c -Raw | ConvertFrom-Json
if (-not $j.server_password) { 'OBS has no remote password set. Nothing changed.'; exit 1 }
$j.server_enabled = $true; $j.auth_required = $true
[IO.File]::WriteAllText($c, ($j | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
$k = Get-Content $c -Raw | ConvertFrom-Json
"remote control on: $($k.server_enabled), password required: $($k.auth_required)"
