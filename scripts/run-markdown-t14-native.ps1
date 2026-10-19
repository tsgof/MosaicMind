param([string]$Attempt='native-desktop-1',[int]$CdpPort=19819)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$out=Join-Path $root "docs/audit/markdown-t14-20261019/$Attempt"
if(Test-Path -LiteralPath $out){throw 'A fresh native evidence directory is required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'Native test CDP port occupied'}
New-Item -ItemType Directory -Path $out|Out-Null
$appId='com.mosaicmind.releasesmoke.markdown20261017.t9.run'+(Get-Date -Format yyyyMMddHHmmss)
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Native acceptance requires fresh app data'}
$variables=@('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','MOSAICMIND_MARKDOWN_PICK_FIXTURE','MOSAICMIND_RESOURCE_PICK_FIXTURE','MOSAICMIND_RESOURCE_SAVE_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE','MOSAICMIND_DRAFT_FAULT_FILE','MOSAICMIND_HISTORY_FAULT_FILE','MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_BACKUP_FAULT_FILE')
$previous=@{};foreach($name in $variables){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process');[Environment]::SetEnvironmentVariable($name,$null,'Process')}
$process=$null;$processes=[System.Collections.Generic.List[object]]::new()
function Run-Node([string[]]$Arguments,[string]$Log){$prior=$ErrorActionPreference;$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE;$ErrorActionPreference=$prior;if($code -ne 0){throw "Native acceptance failed: $Log"}}
Push-Location $root
try{
 $config=Join-Path $out 'tauri-native.json'
 [IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind T14 Native'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
 Run-Node @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $out 'build.log')
 # Retain the existing strictly guarded resize helper's isolated executable path.
 $exeDir=Join-Path $root ('src-tauri/target/markdown-t9-smoke-t14-'+(Get-Date -Format yyyyMMddHHmmss));New-Item -ItemType Directory -Path $exeDir|Out-Null
 $executable=Join-Path $exeDir 'mosaicmind.exe';Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $executable
 if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($executable)).Contains($appId)){throw 'Isolated binary identifier missing'}
 @{appId=$appId;executable=$executable;sha256=(Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash;database=(Join-Path $env:APPDATA "$appId/mosaicmind.db");drafts=(Join-Path $env:APPDATA "$appId/drafts-v1");assets=(Join-Path $env:APPDATA "$appId/assets");backups=(Join-Path $env:APPDATA "$appId/backups-v2");fixtureVariablesCleared=$true}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'prelaunch-isolation.json') -Encoding UTF8
 $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
 foreach($phase in @('edit','restart')){
  $process=Start-Process -FilePath $executable -WorkingDirectory $root -PassThru -WindowStyle Hidden
  $started=$process.StartTime
  @{pid=$process.Id;appId=$appId;executable=$executable;startedAt=$started.ToString('o')}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'current-process.json') -Encoding UTF8
  Run-Node @('scripts/markdown-t14-native.mjs',$out,$appId,$phase,"$CdpPort","$($process.Id)") (Join-Path $out "$phase.log")
  $actual=Get-Process -Id $process.Id
  $identity=Get-Content -LiteralPath (Join-Path $out 'native-identity.json') -Raw -Encoding UTF8|ConvertFrom-Json
  if($actual.Path -ne $executable -or $actual.StartTime -ne $started -or -not $identity.verified -or $identity.pid -ne $process.Id -or $identity.appId -ne $appId){throw 'Refusing close: native process not verified'}
  if(-not $process.CloseMainWindow() -or -not $process.WaitForExit(30000) -or $process.ExitCode -ne 0){throw 'Native normal close failed'}
  $processes.Add(@{phase=$phase;pid=$process.Id;startedAt=$started.ToString('o');executable=$executable;termination='normal_close';exitCode=$process.ExitCode});$process=$null
 }
 @{appId=$appId;executable=$executable;processes=$processes;normalClose=$true;newProcessRestart=$true;fixtureVariablesCleared=$true}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $out 'process-evidence.json') -Encoding UTF8
 $prior=$ErrorActionPreference;$ErrorActionPreference='Continue'
 & python scripts/check-markdown-t14-native.py $out *> (Join-Path $out 'physical-native.log')
 $physicalCode=$LASTEXITCODE;$ErrorActionPreference=$prior
 if($physicalCode -ne 0){throw 'Native physical verification failed'}
}finally{
 if($process -and -not $process.HasExited){
  $actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue
  if($actual -and $actual.Path -eq $executable -and $actual.StartTime -eq $started){
   $closed=$process.CloseMainWindow() -and $process.WaitForExit(15000)
   if(-not $closed){
    $identity=Get-Content -LiteralPath (Join-Path $out 'native-identity.json') -Raw -Encoding UTF8|ConvertFrom-Json
    if($identity.verified -and $identity.pid -eq $process.Id -and $identity.appId -eq $appId){Stop-Process -Id $process.Id -Force;$process.WaitForExit(10000)|Out-Null}
   }
   @{pid=$process.Id;executable=$executable;startedAt=$started.ToString('o');normalCleanup=$closed;failedAttempt=$true}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'failed-cleanup.json') -Encoding UTF8
  }
 }
 foreach($name in $variables){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Run-Node @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $out 'restore-default-release.log')
 Pop-Location
}
