param([string]$Attempt=('mindmap-'+(Get-Date -Format 'yyyyMMdd-HHmmss')),[int]$CdpPort=19842,[double]$SoakMinutes=30)
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=Join-Path $projectRoot "docs/audit/$Attempt"
if(Test-Path -LiteralPath $evidencePath){throw 'Fresh evidence directory required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
New-Item -ItemType Directory -Path $evidencePath|Out-Null
$stamp=Get-Date -Format yyyyMMddHHmmss
$appId="com.mosaicmind.releasesmoke.mindmap20261022.run$stamp"
$appRoot=Join-Path $env:APPDATA $appId
if(Test-Path -LiteralPath $appRoot){throw 'Independent data directory already exists'}
$previousArguments=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$previousImport=$env:MOSAICMIND_MAP_IMPORT_FIXTURE
$previousExport=$env:MOSAICMIND_MAP_EXPORT_FIXTURE
$process=$null;$identityFile=$null
function Node-Check([string[]]$Arguments,[string]$Log){$priorPreference=$ErrorActionPreference;try{$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE}finally{$ErrorActionPreference=$priorPreference}if($code -ne 0){throw "Node failed: $Log"}}
Push-Location $projectRoot
try{
  $config=Join-Path $evidencePath 'tauri.json'
  [IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind Mindmap Validation'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $evidencePath 'build.log')
  $exeRoot=Join-Path $projectRoot "src-tauri/target/mindmap-$stamp"
  New-Item -ItemType Directory -Path $exeRoot|Out-Null
  $executable=Join-Path $exeRoot 'mosaicmind.exe'
  Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $executable
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($executable)).Contains($appId)){throw 'EXE isolated identifier missing'}
  @{appId=$appId;root=$appRoot;database=(Join-Path $appRoot 'mosaicmind.db');executable=$executable;sha256=(Get-FileHash $executable -Algorithm SHA256).Hash;fresh=$true;time=(Get-Date).ToString('o');cpu=(Get-CimInstance Win32_Processor|Select-Object Name,NumberOfCores,NumberOfLogicalProcessors);os=(Get-CimInstance Win32_OperatingSystem|Select-Object Caption,Version,BuildNumber,TotalVisibleMemorySize)}|ConvertTo-Json -Depth 6|Set-Content -Encoding utf8 (Join-Path $evidencePath 'machine.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $env:MOSAICMIND_MAP_IMPORT_FIXTURE=Join-Path $evidencePath 'exchange.mosaicmap'
  $env:MOSAICMIND_MAP_EXPORT_FIXTURE=Join-Path $evidencePath 'exported.mosaicmap'
  foreach($phase in @('smoke','restart','crash-ready','crash-recover','measure','soak','final-restart')){
    if($phase -eq 'soak' -and $SoakMinutes -le 0){continue}
    $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
    $process.Refresh();$actual=Get-Process -Id $process.Id;$startedAt=$actual.StartTime
    if($actual.Path -ne $executable -or -not $startedAt){throw 'Launch process identity not verified'}
    @{appId=$appId;pid=$process.Id;startedAt=$startedAt.ToString('o');executable=$executable;database=(Join-Path $appRoot 'mosaicmind.db')}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$phase-launch.json")
    Write-Output "Running $phase (PID $($process.Id))"
    $identityFile=Join-Path $evidencePath "$phase-identity.json"
    Node-Check @('scripts/mindmap-desktop.mjs',$evidencePath,$appId,$phase,"$CdpPort","$($process.Id)","$SoakMinutes") (Join-Path $evidencePath "$phase.log")
    $actual=Get-Process -Id $process.Id;$identity=Get-Content -LiteralPath $identityFile -Raw|ConvertFrom-Json
    if($actual.Path -ne $executable -or $actual.StartTime -ne $startedAt -or -not $identity.verified -or $identity.pid -ne $process.Id -or $identity.appId -ne $appId -or $identity.database -ne (Join-Path $appRoot 'mosaicmind.db')){throw 'Mutation/close identity not verified'}
    $forced=$phase -eq 'crash-ready'
    if($forced){Stop-Process -Id $process.Id -Force;if(-not $process.WaitForExit(10000)){throw 'Verified kill failed'}}
    else{if(-not $process.CloseMainWindow() -or -not $process.WaitForExit(30000)){throw 'Normal close blocked; inspect retained evidence, no timeout bypass'}}
    @{phase=$phase;appId=$appId;pid=$process.Id;executable=$executable;startedAt=$startedAt.ToString('o');forced=$forced;exitCode=$process.ExitCode}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$phase-process.json")
    $process=$null
    & python scripts/check-mindmap-database.py $evidencePath $appId $phase *> (Join-Path $evidencePath "$phase-physical.log")
    if($LASTEXITCODE -ne 0){throw 'Physical database verification failed'}
  }
}finally{
  if($process -and -not $process.HasExited -and $identityFile -and (Test-Path -LiteralPath $identityFile)){
    $actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue;$identity=Get-Content -LiteralPath $identityFile -Raw|ConvertFrom-Json
    if($actual -and $actual.Path -eq $executable -and $actual.StartTime -eq $startedAt -and $identity.verified -and $identity.pid -eq $process.Id -and $identity.appId -eq $appId -and $identity.database -eq (Join-Path $appRoot 'mosaicmind.db')){
      $requested=$process.CloseMainWindow();$closed=$requested -and $process.WaitForExit(30000)
      @{closed=$closed;forced=$false;pid=$process.Id;executable=$executable;startedAt=$startedAt.ToString('o')}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath 'failed-cleanup.json')
    }
  }
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$previousArguments
  $env:MOSAICMIND_MAP_IMPORT_FIXTURE=$previousImport
  $env:MOSAICMIND_MAP_EXPORT_FIXTURE=$previousExport
  if(-not $process -or $process.HasExited){Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')}
  Pop-Location
}
