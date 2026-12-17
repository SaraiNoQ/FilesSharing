param([Parameter(Mandatory=$true)][string]$Server)
$ErrorActionPreference = 'Stop'
$uri = [Uri]$Server
if (-not $uri.IsAbsoluteUri -or $uri.UserInfo -or $uri.Query -or $uri.Fragment -or $uri.AbsolutePath -ne '/' -or
    ($uri.Scheme -ne 'https' -and -not ($uri.Scheme -eq 'http' -and $uri.IsLoopback))) {
    throw 'Provide an HTTPS origin, or loopback HTTP for local testing.'
}
$text = Get-Clipboard -Raw -Format Text
if ([string]::IsNullOrWhiteSpace($text)) { throw 'Clipboard has no text.' }
if ([Text.Encoding]::UTF8.GetByteCount($text) -gt 16384) { throw 'Clipboard exceeds 16 KiB.' }
Write-Host ('Send current clipboard text ({0} characters) to {1}?' -f $text.Length, $uri.Authority)
Write-Host 'Do not upload passwords, codes, private keys, or confidential content.'
if ((Read-Host 'Type YES to send') -cne 'YES') { Write-Host 'Cancelled.'; return }
$token = Read-Host 'Upload token (the clipboard has already been read)' -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($token)
try {
    $key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    if ($text.Trim() -ceq $key) { throw 'Refusing to upload the access token.' }
    $body = [Text.Encoding]::UTF8.GetBytes((@{text = $text} | ConvertTo-Json -Compress))
    $result = Invoke-RestMethod -Uri ([Uri]::new($uri,'/api/clipboard/clips')) -Method Post -Headers @{Authorization = "Bearer $key"} -ContentType 'application/json; charset=utf-8' -Body $body -MaximumRedirection 0 -TimeoutSec 15
    Write-Host ('Synced. Entry #{0}' -f $result.id)
} finally {
    $key = $null
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    $token.Dispose()
}
