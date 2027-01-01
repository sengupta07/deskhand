# Builds laptop.exe with the C# compiler that comes with Windows.
$net = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"; $md = "$env:WINDIR\System32\WinMetadata"
$facade = Get-ChildItem "$env:WINDIR\Microsoft.NET\assembly\GAC_MSIL\System.Runtime\*\System.Runtime.dll" | Select-Object -First 1 -ExpandProperty FullName
$interop = Get-ChildItem "$env:WINDIR\Microsoft.NET\assembly\GAC_MSIL\System.Runtime.InteropServices.WindowsRuntime\*\*.dll" | Select-Object -First 1 -ExpandProperty FullName
$refs = @($facade, $interop, "$md\Windows.Media.winmd", "$md\Windows.Foundation.winmd", "$md\Windows.Storage.winmd", 'System.Web.Extensions.dll', 'System.Windows.Forms.dll', 'System.Drawing.dll', 'System.Management.dll', 'Microsoft.CSharp.dll', 'System.Core.dll') | ForEach-Object { "/r:$_" }
& "$net\csc.exe" /nologo /optimize /platform:x64 /target:winexe /codepage:65001 "/out:$PSScriptRoot\laptop.exe" $refs (Get-ChildItem "$PSScriptRoot\*.cs").FullName
exit $LASTEXITCODE
