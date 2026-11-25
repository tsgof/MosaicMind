param([string]$Attempt=('mindmap-'+(Get-Date -Format 'yyyyMMdd-HHmmss')),[int]$CdpPort=19842,[double]$SoakMinutes=30,[string]$Driver='scripts/mindmap-desktop.mjs',[string]$ReuseFrom='',[string[]]$Phases=@('smoke','restart','crash-ready','crash-recover','measure','soak','final-restart'))
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=Join-Path $projectRoot "docs/audit/$Attempt"
if(Test-Path -LiteralPath $evidencePath){throw 'Fresh evidence directory required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
New-Item -ItemType Directory -Path $evidencePath|Out-Null
Copy-Item -LiteralPath (Join-Path $projectRoot $Driver) -Destination (Join-Path $evidencePath 'driver-source.snapshot.txt')
$stamp=Get-Date -Format yyyyMMddHHmmss
$priorMachine=$null
if($ReuseFrom){
  $priorMachine=Get-Content -LiteralPath (Join-Path $projectRoot "docs/audit/$ReuseFrom/machine.json") -Raw|ConvertFrom-Json
  $appId=$priorMachine.appId
  if($appId -notmatch '^com\.mosaicmind\.releasesmoke\.mindmap20261022\.run\d{14}$'){throw 'Reuse requires an exact isolated appId'}
  $appRoot=Join-Path $env:APPDATA $appId
  if($appRoot -ne $priorMachine.root -or $priorMachine.database -ne (Join-Path $appRoot 'mosaicmind.db')){throw 'Reuse storage mismatch'}
  $executable=$priorMachine.executable
  if((Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash -ne $priorMachine.sha256){throw 'Reuse executable hash mismatch'}
  if(Get-Process|Where-Object{$_.Path -eq $executable}){throw 'Reuse executable still running'}
}else{
  $appId="com.mosaicmind.releasesmoke.mindmap20261022.run$stamp"
  $appRoot=Join-Path $env:APPDATA $appId
  if(Test-Path -LiteralPath $appRoot){throw 'Independent data directory already exists'}
}
$previousArguments=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$previousImport=$env:MOSAICMIND_MAP_IMPORT_FIXTURE
$previousExport=$env:MOSAICMIND_MAP_EXPORT_FIXTURE
$previousSourceExport=$env:MOSAICMIND_EXPORT_SAVE_FIXTURE
$process=$null;$identityFile=$null
function Node-Check([string[]]$Arguments,[string]$Log){$priorPreference=$ErrorActionPreference;try{$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE}finally{$ErrorActionPreference=$priorPreference}if($code -ne 0){throw "Node failed: $Log"}}
Push-Location $projectRoot
try{
  $config=Join-Path $evidencePath 'tauri.json'
  [IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind Mindmap Validation'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  if(-not $priorMachine){
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $evidencePath 'build.log')
  $exeRoot=Join-Path $projectRoot "src-tauri/target/mindmap-$stamp"
  New-Item -ItemType Directory -Path $exeRoot|Out-Null
  $executable=Join-Path $exeRoot 'mosaicmind.exe'
  Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $executable
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($executable)).Contains($appId)){throw 'EXE isolated identifier missing'}
  }
  @{appId=$appId;root=$appRoot;database=(Join-Path $appRoot 'mosaicmind.db');executable=$executable;sha256=(Get-FileHash $executable -Algorithm SHA256).Hash;fresh=(!$priorMachine);time=(Get-Date).ToString('o');cpu=(Get-CimInstance Win32_Processor|Select-Object Name,NumberOfCores,NumberOfLogicalProcessors);os=(Get-CimInstance Win32_OperatingSystem|Select-Object Caption,Version,BuildNumber,TotalVisibleMemorySize)}|ConvertTo-Json -Depth 6|Set-Content -Encoding utf8 (Join-Path $evidencePath 'machine.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $env:MOSAICMIND_MAP_IMPORT_FIXTURE=Join-Path $evidencePath 'exchange.mosaicmap'
  $env:MOSAICMIND_MAP_EXPORT_FIXTURE=Join-Path $evidencePath 'exported.mosaicmap'
  if($Driver -eq 'scripts/mcp-documents.mjs'){
    $env:MOSAICMIND_EXPORT_SAVE_FIXTURE=Join-Path $evidencePath 'export-target.json'
    [IO.File]::WriteAllText($env:MOSAICMIND_EXPORT_SAVE_FIXTURE,((Join-Path $evidencePath 'exported.md')|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
  }
  foreach($phase in $Phases){
    if($phase -eq 'soak' -and $SoakMinutes -le 0){continue}
    $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $evidencePath "$phase-app-stdout.log") -RedirectStandardError (Join-Path $evidencePath "$phase-app-stderr.log")
    $actual=Get-Process -Id $process.Id;$startedAt=$actual.StartTime
    if($actual.Path -ne $executable -or -not $startedAt){throw 'Launch process identity not verified'}
    # Retain the process handle so the real exit code is available after WaitForExit.
    $null=$process.Handle
    @{appId=$appId;pid=$process.Id;startedAt=$startedAt.ToString('o');executable=$executable;database=(Join-Path $appRoot 'mosaicmind.db')}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$phase-launch.json")
    Write-Output "Running $phase (PID $($process.Id))"
    $identityFile=Join-Path $evidencePath "$phase-identity.json"
    Node-Check @($Driver,$evidencePath,$appId,$phase,"$CdpPort","$($process.Id)","$SoakMinutes") (Join-Path $evidencePath "$phase.log")
    $identity=Get-Content -LiteralPath $identityFile -Raw|ConvertFrom-Json
    $driverCloseFile=Join-Path $evidencePath "$phase-driver-close.json"
    $driverClosed=$Driver -eq 'scripts/mcp-gates.mjs' -and $phase -in @('close-before','close-during','close-after') -and (Test-Path -LiteralPath $driverCloseFile)
    if($driverClosed){
      $driverClose=Get-Content -LiteralPath $driverCloseFile -Raw|ConvertFrom-Json
      if(-not $driverClose.closed -or -not $driverClose.requested -or $driverClose.pid -ne $process.Id -or $driverClose.executable -ne $executable -or $driverClose.startedAt -ne $startedAt.ToString('o') -or $driverClose.appId -ne $appId -or $driverClose.database -ne (Join-Path $appRoot 'mosaicmind.db') -or -not $identity.verified -or $identity.pid -ne $process.Id -or $identity.appId -ne $appId -or $identity.database -ne $driverClose.database -or -not $process.HasExited -or $driverClose.elapsedMs -gt 20000){throw 'Driver normal close identity or unchanged budget not verified'}
      $forced=$false;$reportedCloseMs=$driverClose.elapsedMs
    }else{
    $actual=Get-Process -Id $process.Id
    if($actual.Path -ne $executable -or $actual.StartTime -ne $startedAt -or -not $identity.verified -or $identity.pid -ne $process.Id -or $identity.appId -ne $appId -or $identity.database -ne (Join-Path $appRoot 'mosaicmind.db')){throw 'Mutation/close identity not verified'}
    $forced=$phase -in @('crash-ready','history-crash-ready')
    if($forced){Stop-Process -Id $process.Id -Force;if(-not $process.WaitForExit(10000)){throw 'Verified kill failed'}}
    else{
      $watchArgs=@('scripts/markdown-close-watch.mjs',$evidencePath,$appId,"$CdpPort","$($process.Id)",$phase)
      $watch=Start-Process -FilePath (Get-Command node).Source -ArgumentList ($watchArgs|ForEach-Object{'"'+$_+'"'}) -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $evidencePath "$phase-close-watch.log") -RedirectStandardError (Join-Path $evidencePath "$phase-close-watch-error.log")
      $watchReady=Join-Path $evidencePath "$phase-close-watch-ready.json"
      $watchClock=[Diagnostics.Stopwatch]::StartNew()
      while(-not (Test-Path -LiteralPath $watchReady)){
        if($watch.HasExited -or $watchClock.Elapsed.TotalSeconds -gt 15){throw 'Close observer failed to verify readiness'}
        Start-Sleep -Milliseconds 100
      }
      # Recheck OS identity after observer setup, immediately before WM_CLOSE.
      $actual=Get-Process -Id $process.Id
      if($actual.Path -ne $executable -or $actual.StartTime -ne $startedAt){throw 'Close process identity changed'}
      $closeClock=[Diagnostics.Stopwatch]::StartNew()
      $requested=$process.CloseMainWindow();$closed=$requested -and $process.WaitForExit(30000)
      $closedInMs=$closeClock.Elapsed.TotalMilliseconds
      @{requested=$requested;closed=$closed;elapsedMs=$closedInMs;productBudgetMs=20000}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$phase-close-outcome.json")
      if(-not $closed){throw 'Normal close blocked; inspect retained phase trace, no timeout bypass'}
      if(-not $watch.WaitForExit(5000)){throw 'Close observer did not finish'}
      if($closedInMs -gt 20000){throw 'Normal close exceeded the unchanged 20 second product budget'}
    }
    $reportedCloseMs=if($forced){$null}else{$closeClock.Elapsed.TotalMilliseconds}
    }
    @{phase=$phase;appId=$appId;pid=$process.Id;executable=$executable;startedAt=$startedAt.ToString('o');forced=$forced;exitCode=$process.ExitCode;closeMs=$reportedCloseMs}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "$phase-process.json")
    $process=$null
    if($Driver -eq 'scripts/mcp-documents.mjs'){
      & python scripts/check-mcp-documents.py $evidencePath $phase *> (Join-Path $evidencePath "$phase-physical.log")
      if($LASTEXITCODE -ne 0){throw 'MCP documents physical verification failed'}
      continue
    }
    if($Driver -in @('scripts/mcp-desktop.mjs','scripts/mcp-gates.mjs')){
      $checker=if($Driver -eq 'scripts/mcp-gates.mjs'){'scripts/check-mcp-gates.py'}else{'scripts/check-mcp-database.py'}
      & python $checker $evidencePath $phase *> (Join-Path $evidencePath "$phase-physical.log")
      if($LASTEXITCODE -ne 0){throw 'MCP physical database verification failed'}
      continue
    }
    if($phase -eq 'features'){continue}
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
  $env:MOSAICMIND_EXPORT_SAVE_FIXTURE=$previousSourceExport
  if(-not $priorMachine -and (-not $process -or $process.HasExited)){Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')}
  Pop-Location
}
