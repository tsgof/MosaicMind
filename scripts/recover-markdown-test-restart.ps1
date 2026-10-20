param([string]$SourceEvidence,[string]$Destination,[int]$ProcessId,[int]$CdpPort)
$ErrorActionPreference='Stop'
$sourceRoot=(Resolve-Path -LiteralPath $SourceEvidence).Path
if(Test-Path -LiteralPath $Destination){throw 'Fresh recovery evidence required'}
New-Item -ItemType Directory -Path $Destination|Out-Null
$out=(Resolve-Path -LiteralPath $Destination).Path
$machine=Get-Content (Join-Path $sourceRoot 'machine.json') -Raw|ConvertFrom-Json
$p=Get-Process -Id $ProcessId;$started=$p.StartTime
$processHandle=$p.Handle
$cim=Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId"
if(-not $started -or $p.Path -ne $machine.executable -or $cim.ExecutablePath -ne $machine.executable -or [Math]::Abs(($started-$cim.CreationDate).TotalSeconds) -gt 0.01 -or (Get-FileHash -LiteralPath $p.Path -Algorithm SHA256).Hash -ne $machine.sha256 -or $machine.appId -notmatch '^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.source\d{14}$' -or $machine.database -ne (Join-Path $env:APPDATA "$($machine.appId)/mosaicmind.db")){throw 'Recovery identity mismatch'}
Copy-Item -LiteralPath (Join-Path $sourceRoot 'expected.json') -Destination (Join-Path $out 'expected.json')
@{source=$sourceRoot;pid=$ProcessId;path=$p.Path;startedAt=$started.ToString('o');cimStart=$cim.CreationDate.ToString('o');machine=$machine;reason='Separate read/close recovery after launch preflight failure; original attempt remains failed.'}|ConvertTo-Json -Depth 8|Set-Content -Encoding utf8 (Join-Path $out 'recovery-identity.json')
& node scripts/markdown-t14-performance.mjs $out $machine.appId restart $CdpPort $ProcessId 0 True *> (Join-Path $out 'restart.log')
if($LASTEXITCODE -ne 0){throw 'Recovery read failed'}
$identity=Get-Content (Join-Path $out 'restart-identity.json') -Raw|ConvertFrom-Json
$actual=Get-Process -Id $ProcessId
if(-not $identity.verified -or $identity.pid -ne $ProcessId -or $identity.appId -ne $machine.appId -or $identity.database -ne $machine.database -or $actual.Path -ne $machine.executable -or $actual.StartTime -ne $started){throw 'Recovery native identity mismatch'}
$watch=Start-Process -FilePath (Get-Command node).Source -ArgumentList @('scripts/markdown-close-watch.mjs',('"'+$out+'"'),$machine.appId,$CdpPort,$ProcessId,'restart') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $out 'watch.log') -RedirectStandardError (Join-Path $out 'watch-error.log')
$watchHandle=$watch.Handle;$deadline=(Get-Date).AddSeconds(10)
while(-not (Test-Path -LiteralPath (Join-Path $out 'restart-close-watch-ready.json'))){if($watch.HasExited -or (Get-Date) -gt $deadline){throw 'Recovery observer failed'};Start-Sleep -Milliseconds 50}
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class RecoveryWindow { [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); }'
$p.Refresh();[uint32]$owner=0;[RecoveryWindow]::GetWindowThreadProcessId($p.MainWindowHandle,[ref]$owner)|Out-Null
if($owner -ne $ProcessId -or -not [RecoveryWindow]::IsWindowVisible($p.MainWindowHandle) -or $p.MainWindowTitle -notlike '*MosaicMind*'){throw 'Recovery HWND mismatch'}
@{pid=$ProcessId;owner=$owner;hwnd=$p.MainWindowHandle.ToInt64();title=$p.MainWindowTitle;visible=$true;requestedAt=(Get-Date).ToString('o')}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $out 'restart-close-request.json')
if(-not $p.CloseMainWindow() -or -not $p.WaitForExit(30000) -or $p.ExitCode -ne 0){throw 'Recovery normal close failed'}
if(-not $watch.WaitForExit(8000) -or $watch.ExitCode -ne 0){throw 'Recovery observer exit failed'}
@{pid=$ProcessId;appId=$machine.appId;executable=$machine.executable;startedAt=$started.ToString('o');normalClose=$true;exitCode=$p.ExitCode}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $out 'restart-process.json')
& python scripts/check-markdown-t13-database.py $out $machine.appId restart *> (Join-Path $out 'restart-physical.log')
if($LASTEXITCODE -ne 0){throw 'Recovery physical failed'}
