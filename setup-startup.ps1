# Runs Deskhand, hidden, whenever this user logs in, starts it now, and adds it to the Start menu.
$own = Join-Path $PSScriptRoot "node\node.exe"; $node = if (Test-Path $own) { $own } else { (Get-Command node).Source }
$a = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" -Argument "--headless `"$node`" `"$PSScriptRoot\main.mjs`"" -WorkingDirectory $PSScriptRoot
$me = "$env:USERDOMAIN\$env:USERNAME"
$t = New-ScheduledTaskTrigger -AtLogOn -User $me
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit 0 -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
$p = New-ScheduledTaskPrincipal -UserId $me -LogonType Interactive -RunLevel Limited
try {
  Register-ScheduledTask -TaskName 'Deskhand' -Description 'Your phone as a remote for this computer' -Action $a -Trigger $t -Settings $s -Principal $p -Force -ErrorAction Stop | Out-Null; Start-ScheduledTask 'Deskhand'
  $l = (New-Object -ComObject WScript.Shell).CreateShortcut("$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Deskhand.lnk"); $l.TargetPath = "$env:SystemRoot\explorer.exe"; $l.Arguments = 'http://localhost:8765/pair'; $l.Description = 'Pair your phone'; $l.Save()
  'starts by itself from now on, and is in the Start menu'
} catch { "Could not add the startup task: $($_.Exception.Message)"; exit 1 }
