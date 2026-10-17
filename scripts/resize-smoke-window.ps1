param([int]$Width = 760, [int]$Height = 560)
$ErrorActionPreference = 'Stop'
if (-not $env:MOSAICMIND_SMOKE_PID -or -not $env:MOSAICMIND_SMOKE_EXECUTABLE) { throw 'Missing guarded smoke process' }
$smokeProcess = Get-Process -Id ([int]$env:MOSAICMIND_SMOKE_PID)
if ($smokeProcess.Path -ne $env:MOSAICMIND_SMOKE_EXECUTABLE -or $smokeProcess.Path -notmatch 'markdown-t[56789]-smoke') { throw 'Refusing to resize a non-isolated process' }
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class SmokeWindowSize {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out Rect r);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
}
'@
$handle = $smokeProcess.MainWindowHandle
if ($handle -eq [IntPtr]::Zero) { throw 'No native window' }
$client = New-Object SmokeWindowSize+Rect
$outer = New-Object SmokeWindowSize+Rect
[SmokeWindowSize]::GetClientRect($handle, [ref]$client) | Out-Null
[SmokeWindowSize]::GetWindowRect($handle, [ref]$outer) | Out-Null
$dpi = [SmokeWindowSize]::GetDpiForWindow($handle)
$targetWidth = [int]($Width * $dpi / 96)
$targetHeight = [int]($Height * $dpi / 96)
$outerWidth = $targetWidth + $outer.Right - $outer.Left - $client.Right
$outerHeight = $targetHeight + $outer.Bottom - $outer.Top - $client.Bottom
if (-not [SmokeWindowSize]::SetWindowPos($handle, [IntPtr]::Zero, 0, 0, $outerWidth, $outerHeight, 22)) { throw 'SetWindowPos failed' }
[SmokeWindowSize]::GetClientRect($handle, [ref]$client) | Out-Null
@{ pid = $smokeProcess.Id; dpi = $dpi; requestedLogicalWidth = $Width; requestedLogicalHeight = $Height; clientWidth = $client.Right; clientHeight = $client.Bottom } | ConvertTo-Json -Compress
