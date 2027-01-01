# Takes Deskhand off this computer. OBS and your recordings stay.
Write-Host "`n  Remove Deskhand`n"
if ((Read-Host '  Stop it and take it off this computer? (Y/N)') -notmatch '^y') { '  Nothing changed.'; exit }
& "$PSScriptRoot\stop.ps1"; Unregister-ScheduledTask 'Deskhand' -Confirm:$false -ErrorAction Ignore
Remove-Item "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Deskhand.lnk" -ErrorAction Ignore
if (Get-NetFirewallRule -DisplayName 'Deskhand' -ErrorAction Ignore) { try { Start-Process powershell.exe -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', "Remove-NetFirewallRule -DisplayName 'Deskhand'" } catch { '  The firewall rule is still there, because permission was not given.' } }
"  Done. Now delete this folder: $PSScriptRoot`n  On the phone, delete the icon and the certificate (search for 'User certificates' in Settings)."
