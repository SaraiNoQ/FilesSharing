param([Parameter(Mandatory=$true)][string]$Server)
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop' -or [Threading.Thread]::CurrentThread.ApartmentState -ne 'STA') {
    throw 'Run with Windows PowerShell: powershell.exe -NoProfile -STA -File .\scripts\Start-ClipboardHotkey.ps1 -Server https://your-worker'
}
$uri = [Uri]$Server
if (-not $uri.IsAbsoluteUri -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/' -or
    ($uri.Scheme -ne 'https' -and -not ($uri.Scheme -eq 'http' -and $uri.IsLoopback))) {
    throw 'Provide an HTTPS origin, or loopback HTTP for local testing.'
}
Add-Type -AssemblyName System.Windows.Forms,System.Drawing,System.Net.Http,System.Web.Extensions
Add-Type -Path (Join-Path $PSScriptRoot 'windows\ClipboardHotkey.cs') -ReferencedAssemblies System.Windows.Forms.dll,System.Drawing.dll,System.Net.Http.dll,System.Web.Extensions.dll
$secret = Read-Host 'Clipboard upload token (not the read token)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
try { $token = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $secret.Dispose()
}
try {
    if ($token -cnotmatch '^[0-9a-f]{64}$') { throw 'Expected a 64-character lowercase hexadecimal token.' }
    [ClipboardHotkey]::Run($uri, $token)
} finally { $token = $null }
