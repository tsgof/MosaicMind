param(
    [Parameter(Mandatory)][string] $IdentityPath,
    [Parameter(Mandatory)][string] $FixturePath
)
$ErrorActionPreference = 'Stop'
$identityPath = (Resolve-Path -LiteralPath $IdentityPath).ProviderPath
$dir = Split-Path $identityPath -Parent
$identity = Get-Content -Raw -LiteralPath $identityPath | ConvertFrom-Json
if ($identity.appId -notmatch '^com\.mosaicmind\.w03copy\.[a-zA-Z0-9]+$') { throw 'Expected a W03 isolated appId' }
$expectedDatabase = Join-Path (Join-Path $env:APPDATA $identity.appId) 'mosaicmind.db'
$process = Get-Process -Id $identity.pid
if ($process.Path -ne $identity.path -or $process.StartTime.ToString('o') -ne $identity.started -or
    $identity.db -ne $expectedDatabase -or -not (Test-Path -LiteralPath $expectedDatabase)) { throw 'Isolated PID/path/start time/storage proof failed' }

# CF_HTML offsets are UTF-8 bytes. WinForms GetText(Html) decodes using the
# system ANSI code page; read the registered clipboard format directly instead.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Language CSharp -TypeDefinition @"
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
public static class W03Clipboard {
    [DllImport("user32.dll", SetLastError=true)] static extern bool OpenClipboard(IntPtr window);
    [DllImport("user32.dll")] static extern bool CloseClipboard();
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern uint RegisterClipboardFormat(string label);
    [DllImport("user32.dll", SetLastError=true)] static extern IntPtr GetClipboardData(uint format);
    [DllImport("kernel32.dll", SetLastError=true)] static extern UIntPtr GlobalSize(IntPtr memory);
    [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr GlobalLock(IntPtr memory);
    [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr memory);
    public static byte[] ReadHtml() {
        uint format = RegisterClipboardFormat("HTML Format");
        if (format == 0 || !OpenClipboard(IntPtr.Zero)) throw new Win32Exception();
        try {
            IntPtr memory = GetClipboardData(format);
            if (memory == IntPtr.Zero) throw new Win32Exception();
            int length = (int)GlobalSize(memory).ToUInt64();
            if (length < 1 || length > 3000000) throw new InvalidOperationException("Unexpected CF_HTML size");
            IntPtr bytes = GlobalLock(memory);
            if (bytes == IntPtr.Zero) throw new Win32Exception();
            try { var data = new byte[length]; Marshal.Copy(bytes, data, 0, length); return data; }
            finally { GlobalUnlock(memory); }
        } finally { CloseClipboard(); }
    }
}
"@
$bytes = [W03Clipboard]::ReadHtml()
$header = [Text.Encoding]::ASCII.GetString($bytes, 0, [Math]::Min(256,$bytes.Length))
$offsets = @{}
foreach ($key in @('StartHTML','StartFragment','EndFragment','EndHTML')) {
    $match = [regex]::Match($header,"(?m)^${key}:(\d+)\r?$")
    if (-not $match.Success) { throw "Missing clipboard offset: $key" }
    $offsets[$key] = [int]$match.Groups[1].Value
}
if ($offsets.StartHTML -gt $offsets.StartFragment -or $offsets.StartFragment -ge $offsets.EndFragment -or
    $offsets.EndFragment -gt $offsets.EndHTML -or $offsets.EndHTML -gt $bytes.Length) { throw 'Invalid CF_HTML byte offsets' }
$fragment = [Text.UTF8Encoding]::new($false,$true).GetString($bytes,$offsets.StartFragment,($offsets.EndFragment-$offsets.StartFragment))
$plain = [Windows.Forms.Clipboard]::GetText([Windows.Forms.TextDataFormat]::UnicodeText).Replace("`r`n","`n")
$expected = [IO.File]::ReadAllText((Resolve-Path -LiteralPath $FixturePath).ProviderPath).Replace("`r`n","`n")
if ($plain -cne $expected) { throw 'UnicodeText did not round trip the exact fixture' }
foreach ($token in @('<h1','富文本复制','<table','<ol','<strong','<em','<pre','https://example.test/reference')) {
    if (-not $fragment.Contains($token)) { throw "CF_HTML fragment does not contain $token" }
}
$code = [regex]::Match($fragment, '(?s)<pre\b[^>]*>(.*?)</pre>').Groups[1].Value
$code = [Net.WebUtility]::HtmlDecode([regex]::Replace($code, '<[^>]+>', '')).Replace("`r`n","`n")
if ($code -cne "const kept = 1;`n  const second = 2;") { throw 'CF_HTML lost code indentation or line breaks' }
if ($fragment -match '<script|<img|\bdata-source-start\b|行列操作|复制代码') { throw 'Unexpected content from the live editor DOM or an image' }
[IO.File]::WriteAllBytes((Join-Path $dir 'clipboard-cf-html.dat'), $bytes)
[IO.File]::WriteAllText((Join-Path $dir 'clipboard-native.html'), $fragment)
[IO.File]::WriteAllText((Join-Path $dir 'clipboard-native.md'), $plain)
$result = [pscustomobject]@{ UnicodeTextExact=$true; HtmlVerified=$true; Utf8FragmentBytes=$offsets.EndFragment-$offsets.StartFragment;
    Offsets=$offsets; Formats=[Windows.Forms.Clipboard]::GetDataObject().GetFormats($false); AppId=$identity.appId }
$result | ConvertTo-Json | Set-Content -Encoding UTF8 -LiteralPath (Join-Path $dir 'clipboard-native.json')
$result | ConvertTo-Json -Compress
