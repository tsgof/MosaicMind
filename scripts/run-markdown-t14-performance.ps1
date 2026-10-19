param([string]$Phase='before',[int]$CdpPort=19713,[double]$SoakMinutes=0,[switch]$QuickSetup)
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=Join-Path $projectRoot "docs/audit/markdown-t14-20261019/$Phase"
if(Test-Path -LiteralPath $evidencePath){throw 'Fresh evidence directory required'}
New-Item -ItemType Directory -Path $evidencePath | Out-Null
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
$stamp=Get-Date -Format yyyyMMddHHmmss
$appId=if($SoakMinutes -gt 0){"com.mosaicmind.releasesmoke.markdown20261018.t12.source$stamp"}else{"com.mosaicmind.releasesmoke.markdown20261019.t13.run$stamp"}
$appRoot=Join-Path $env:APPDATA $appId
if(Test-Path -LiteralPath $appRoot){throw 'Independent data directory already exists'}
$previous=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$fixtureVariables=@('MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_BACKUP_FAULT_FILE','MOSAICMIND_RESOURCE_PICK_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE')
$previousFixtures=@{};foreach($name in $fixtureVariables){$previousFixtures[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$process=$null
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
  if($SoakMinutes -gt 0){$env:MOSAICMIND_BACKUP_PICK_FIXTURE=Join-Path $evidencePath 'backup-pick.json';$env:MOSAICMIND_BACKUP_FAULT_FILE=Join-Path $evidencePath 'backup-fault.txt';$env:MOSAICMIND_RESOURCE_PICK_FIXTURE=Join-Path $evidencePath 'resource-pick.json';$env:MOSAICMIND_EXPORT_SAVE_FIXTURE=Join-Path $evidencePath 'export-pick.json'}
  foreach($run in @('measure','restart')){
    $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
    $startedAt=$process.StartTime
    Node-Check @('scripts/markdown-t14-performance.mjs',$evidencePath,$appId,$run,"$CdpPort","$($process.Id)","$SoakMinutes","$QuickSetup") (Join-Path $evidencePath "$run.log")
    $actual=Get-Process -Id $process.Id
    $identity=Get-Content (Join-Path $evidencePath "$run-identity.json") -Raw | ConvertFrom-Json
    if($actual.Path -ne $executable -or $actual.StartTime -ne $startedAt -or -not $identity.verified -or $identity.pid -ne $process.Id -or $identity.appId -ne $appId){throw 'Process identity not verified'}
    if(-not $process.CloseMainWindow() -or -not $process.WaitForExit(30000) -or $process.ExitCode -ne 0){throw 'Normal close failed'}
    @{appId=$appId;pid=$process.Id;startedAt=$startedAt.ToString('o');executable=$executable;normalClose=$true;exitCode=$process.ExitCode}|ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath "$run-process.json")
    $process=$null
    & python scripts/check-markdown-t13-database.py $evidencePath $appId $run *> (Join-Path $evidencePath "$run-physical.log")
    if($LASTEXITCODE -ne 0){throw 'Physical data check failed'}
  }
} finally {
  $faultFile=Join-Path $evidencePath 'backup-fault.txt';if(Test-Path -LiteralPath $faultFile){[IO.File]::WriteAllText($faultFile,'')}
  if($process -and -not $process.HasExited){$actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue;$identityFile=Join-Path $evidencePath "$run-identity.json";$verified=$false;if(Test-Path -LiteralPath $identityFile){$identity=Get-Content $identityFile -Raw|ConvertFrom-Json;$verified=$identity.verified -and $identity.pid -eq $process.Id -and $identity.appId -eq $appId};if($actual -and $actual.Path -eq $executable -and $actual.StartTime -eq $startedAt -and $verified){$forced=$false;if(-not $process.CloseMainWindow() -or -not $process.WaitForExit(30000)){Stop-Process -Id $process.Id -Force;$process.WaitForExit(10000)|Out-Null;$forced=$true};@{pid=$process.Id;path=$actual.Path;nativeIdentity=$identity;forced=$forced;failedAttempt=$true}|ConvertTo-Json -Depth 5|Set-Content -Encoding utf8 (Join-Path $evidencePath 'failed-cleanup.json')}}
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$previous
  foreach($name in $fixtureVariables){[Environment]::SetEnvironmentVariable($name,$previousFixtures[$name],'Process')}
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')
  Pop-Location
}
