param([string]$Phase='before',[int]$CdpPort=19713,[double]$SoakMinutes=0,[switch]$QuickSetup,[switch]$Live,[switch]$Attribution,[switch]$CloseFaults,[switch]$Selection,[switch]$TelemetryCheck,[switch]$Isolate,[switch]$Workbench)
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=Join-Path $projectRoot "docs/audit/markdown-t14-20261019/$Phase"
if(Test-Path -LiteralPath $evidencePath){throw 'Fresh evidence directory required'}
New-Item -ItemType Directory -Path $evidencePath | Out-Null
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
$stamp=Get-Date -Format yyyyMMddHHmmss
$appId=if($SoakMinutes -gt 0 -or $Live){"com.mosaicmind.releasesmoke.markdown20261018.t12.source$stamp"}else{"com.mosaicmind.releasesmoke.markdown20261019.t13.run$stamp"}
$appRoot=Join-Path $env:APPDATA $appId
if(Test-Path -LiteralPath $appRoot){throw 'Independent data directory already exists'}
$previous=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$fixtureVariables=@('MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_BACKUP_FAULT_FILE','MOSAICMIND_RESOURCE_PICK_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE')
$previousFixtures=@{};foreach($name in $fixtureVariables){$previousFixtures[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$process=$null
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class MarkdownCloseWindow {
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder name, int count);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
}
'@
function Node-Check([string[]]$Arguments,[string]$Log){$pref=$ErrorActionPreference;$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE;$ErrorActionPreference=$pref;if($code -ne 0){throw "T13 failed: $Log"}}
Push-Location $projectRoot
try {
  $config=Join-Path $evidencePath 'tauri.json'
  [IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind T14 Performance'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $evidencePath 'build.log')
  $exeRoot=Join-Path $projectRoot "src-tauri/target/markdown-t13-$stamp";New-Item -ItemType Directory -Path $exeRoot | Out-Null
  $executable=Join-Path $exeRoot 'mosaicmind.exe';Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $executable
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($executable)).Contains($appId)){throw 'EXE isolated identifier missing'}
  $cpu=Get-CimInstance Win32_Processor | Select-Object Name,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed
  $os=Get-CimInstance Win32_OperatingSystem | Select-Object Caption,Version,BuildNumber,TotalVisibleMemorySize,FreePhysicalMemory
  $power=powercfg /GETACTIVESCHEME
  @{appId=$appId;root=$appRoot;database=(Join-Path $appRoot 'mosaicmind.db');drafts=(Join-Path $appRoot 'drafts-v1');assets=(Join-Path $appRoot 'assets');backups=(Join-Path $appRoot 'backups-v2');executable=$executable;sha256=(Get-FileHash $executable -Algorithm SHA256).Hash;cpu=$cpu;os=$os;power=$power;fresh=$true;recordedAt=(Get-Date).ToString('o')} | ConvertTo-Json -Depth 8 | Set-Content -Encoding utf8 (Join-Path $evidencePath 'machine.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  if($SoakMinutes -gt 0 -or $Live -or $Workbench){$env:MOSAICMIND_BACKUP_PICK_FIXTURE=Join-Path $evidencePath 'backup-pick.json';$env:MOSAICMIND_BACKUP_FAULT_FILE=Join-Path $evidencePath 'backup-fault.txt';$env:MOSAICMIND_RESOURCE_PICK_FIXTURE=Join-Path $evidencePath 'resource-pick.json';$env:MOSAICMIND_EXPORT_SAVE_FIXTURE=Join-Path $evidencePath 'export-pick.json'}
  foreach($run in @('measure','restart')){
    $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
    $startedAt=$null;$launchReads=@();$launchDeadline=(Get-Date).AddSeconds(10)
    do {
      $process.Refresh();$launched=Get-Process -Id $process.Id
      $startedAt=$process.StartTime;$actualStartedAt=$launched.StartTime
      $launchReads+=@{time=(Get-Date).ToString('o');pid=$process.Id;handleStart=$startedAt;observedStart=$actualStartedAt;path=$launched.Path}
      if($startedAt -and $actualStartedAt){break}
      if($process.HasExited -or (Get-Date) -gt $launchDeadline){throw 'Launch identity attributes unavailable'}
      Start-Sleep -Milliseconds 50
    } while($true)
    $launchReads|ConvertTo-Json -Depth 4|Set-Content -Encoding utf8 (Join-Path $evidencePath "$run-launch-reads.json")
    if($launched.Path -ne $executable -or $launched.StartTime -ne $startedAt){throw 'Launch process identity not verified'}
    @{appId=$appId;pid=$process.Id;startedAt=$startedAt.ToString('o');executable=$launched.Path;database=(Join-Path $appRoot 'mosaicmind.db');drafts=(Join-Path $appRoot 'drafts-v1');assets=(Join-Path $appRoot 'assets');verifiedBeforeDriver=$true}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$run-launch-process.json")
    $liveArguments=@();if($Live){$liveArguments+='--live'};if($Attribution){$liveArguments+='--attribution'};if($CloseFaults){$liveArguments+='--close-faults'};if($Selection){$liveArguments+='--selection'}
    if($Workbench){$liveArguments+='--workbench'}
    if($Isolate){$liveArguments+='--isolate'}
    if($TelemetryCheck){$liveArguments+='--telemetry-check'}
    Node-Check (@('scripts/markdown-t14-performance.mjs',$evidencePath,$appId,$run,"$CdpPort","$($process.Id)","$SoakMinutes","$QuickSetup")+$liveArguments) (Join-Path $evidencePath "$run.log")
    $actual=Get-Process -Id $process.Id
    $identity=Get-Content (Join-Path $evidencePath "$run-identity.json") -Raw | ConvertFrom-Json
    if($actual.Path -ne $executable -or $actual.StartTime -ne $startedAt -or -not $identity.verified -or $identity.pid -ne $process.Id -or $identity.appId -ne $appId){throw 'Process identity not verified'}
    $watchArguments=@('scripts/markdown-close-watch.mjs',('"'+$evidencePath+'"'),$appId,"$CdpPort","$($process.Id)",$run)
    $watch=Start-Process -FilePath (Get-Command node).Source -ArgumentList $watchArguments -WorkingDirectory $projectRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $evidencePath "$run-close-watch.log") -RedirectStandardError (Join-Path $evidencePath "$run-close-watch-error.log")
    # Keep the process handle open so Windows retains its exit status after exit.
    $watchHandle=$watch.Handle
    $readyFile=Join-Path $evidencePath "$run-close-watch-ready.json"
    $readyDeadline=(Get-Date).AddSeconds(10)
    while(-not (Test-Path -LiteralPath $readyFile)){if($watch.HasExited -or (Get-Date) -gt $readyDeadline){throw 'Close observer unavailable'};Start-Sleep -Milliseconds 50}
    $process.Refresh();$closeHandle=$process.MainWindowHandle;$closeWindow=$closeHandle.ToInt64();$closeTitle=$process.MainWindowTitle
    [uint32]$windowOwner=0;[MarkdownCloseWindow]::GetWindowThreadProcessId($closeHandle,[ref]$windowOwner)|Out-Null
    $windowClass=[Text.StringBuilder]::new(256);[MarkdownCloseWindow]::GetClassName($closeHandle,$windowClass,256)|Out-Null
    $windowVisible=[MarkdownCloseWindow]::IsWindowVisible($closeHandle)
    if($closeWindow -eq 0 -or $windowOwner -ne $process.Id -or -not $windowVisible -or $closeTitle -notlike '*MosaicMind*'){throw 'Main close window identity not verified'}
    $closeRequested=$process.CloseMainWindow()
    @{pid=$process.Id;windowHandle=$closeWindow;windowOwner=$windowOwner;windowClass=$windowClass.ToString();visible=$windowVisible;title=$closeTitle;closeRequested=$closeRequested;requestedAt=(Get-Date).ToString('o')}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$run-close-request.json")
    if(-not $closeRequested -or -not $process.WaitForExit(30000) -or $process.ExitCode -ne 0){try{Node-Check @('scripts/markdown-close-diagnostics.mjs',$evidencePath,$appId,"$CdpPort","$($process.Id)") (Join-Path $evidencePath 'close-diagnostics.log')}catch{};throw 'Normal close failed'}
    if(-not $watch.WaitForExit(8000) -or $watch.ExitCode -ne 0){throw 'Close observer failed'}
    @{appId=$appId;pid=$process.Id;startedAt=$startedAt.ToString('o');executable=$executable;normalClose=$true;exitCode=$process.ExitCode}|ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath "$run-process.json")
    $process=$null
    & python scripts/check-markdown-t13-database.py $evidencePath $appId $run *> (Join-Path $evidencePath "$run-physical.log")
    if($LASTEXITCODE -ne 0){throw 'Physical data check failed'}
  }
} finally {
  $faultFile=Join-Path $evidencePath 'backup-fault.txt';if(Test-Path -LiteralPath $faultFile){[IO.File]::WriteAllText($faultFile,'')}
  if($process -and -not $process.HasExited){
    $actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    $identityFile=Join-Path $evidencePath "$run-identity.json";$verified=$false
    if(Test-Path -LiteralPath $identityFile){$identity=Get-Content $identityFile -Raw|ConvertFrom-Json;$verified=$identity.verified -and $identity.pid -eq $process.Id -and $identity.appId -eq $appId -and $identity.database -eq (Join-Path $appRoot 'mosaicmind.db')}
    if($actual -and $actual.Path -eq $executable -and $actual.StartTime -eq $startedAt -and $verified){
      $verifiedPath=$actual.Path;$verifiedStart=$actual.StartTime;$forced=$false
      if(-not $process.CloseMainWindow() -or -not $process.WaitForExit(30000)){Stop-Process -Id $process.Id -Force;$process.WaitForExit(10000)|Out-Null;$forced=$true}
      @{pid=$process.Id;path=$verifiedPath;startedAt=$verifiedStart.ToString('o');nativeIdentity=$identity;forced=$forced;failedAttempt=$true}|ConvertTo-Json -Depth 5|Set-Content -Encoding utf8 (Join-Path $evidencePath 'failed-cleanup.json')
    }
  }
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$previous
  foreach($name in $fixtureVariables){[Environment]::SetEnvironmentVariable($name,$previousFixtures[$name],'Process')}
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')
  Pop-Location
}
