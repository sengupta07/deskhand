# Stops Deskhand if it is running from this folder. Nothing else is touched.
param([string]$Folder = $PSScriptRoot)
Stop-ScheduledTask 'Deskhand' -ErrorAction Ignore
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like "*$($Folder.TrimEnd('\'))\main.mjs*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction Ignore }
for ($i = 0; $i -lt 30 -and (Get-Process laptop -ErrorAction Ignore | Where-Object { $_.Path -like "$Folder\*" }); $i++) { Start-Sleep -Milliseconds 200 }
