param([string]$EvidenceDirectory='docs/audit/markdown-t12-20261018/release-ui-1',[int]$CdpPort=19652,[string]$ResumeFrom='',[string[]]$ResumePhases=@('verify-continuation','restart'))
$ErrorActionPreference='Stop'
if($ResumeFrom -and @($ResumePhases|Where-Object{$_ -notin @('verify-continuation','restart','unknown-close')}).Count){throw 'Resume only accepts verify-continuation/restart/unknown-close'}
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=[IO.Path]::GetFullPath((Join-Path $projectRoot $EvidenceDirectory))
if(Test-Path -LiteralPath $evidencePath){throw 'Fresh evidence directory required'}
New-Item -ItemType Directory -Path $evidencePath | Out-Null
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'T12 CDP port occupied'}
$stamp=Get-Date -Format yyyyMMddHHmmss
$variables=@('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_BACKUP_FAULT_FILE','MOSAICMIND_MARKDOWN_PICK_FIXTURE','MOSAICMIND_RESOURCE_PICK_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE','MOSAICMIND_MAP_EXPORT_FIXTURE')
$previous=@{};foreach($name in $variables){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$process=$null;$processes=[System.Collections.Generic.List[object]]::new()
function Node-Check([string[]]$Arguments,[string]$Log){$pref=$ErrorActionPreference;$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE;$ErrorActionPreference=$pref;if($code -ne 0){throw "T12 check failed: $Log"}}
function Physical([string]$Stage){$pref=$ErrorActionPreference;$ErrorActionPreference='Continue';& python scripts/check-markdown-t12-database.py $evidencePath $appId $Stage *> (Join-Path $evidencePath "physical-$Stage.log");$code=$LASTEXITCODE;$ErrorActionPreference=$pref;if($code -ne 0){throw "T12 physical check failed: $Stage"}}
function Stop-Verified([bool]$Crash,[string]$Phase){
  $actual=Get-Process -Id $process.Id -ErrorAction Stop
  if($actual.Path -ne $executable -or $actual.StartTime -ne $startedAt){throw 'PID identity changed; refusing termination'}
  $identity=Get-Content -LiteralPath (Join-Path $evidencePath "phase-$Phase-identity.json") -Raw -Encoding utf8 | ConvertFrom-Json
  if(-not $identity.verified -or $identity.appId -ne $appId -or $identity.pid -ne $process.Id){throw 'Native identity/PID required before termination'}
  if($Crash){Stop-Process -Id $process.Id -Force;if(-not $process.WaitForExit(20000)){throw 'Forced process did not exit'}}
  else{if(-not $process.CloseMainWindow()){throw 'Normal close request failed'};if(-not $process.WaitForExit(20000)){throw 'Normal close did not exit'};if($process.ExitCode -ne 0){throw 'Normal close exit failure'}}
  $processes.Add([ordered]@{phase=$Phase;appId=$appId;pid=$process.Id;startedAt=$startedAt.ToString('o');executable=$executable;database=$identity.database;journalDirectory=$identity.journalDirectory;resourceDirectory=$identity.resourceDirectory;termination=$(if($Crash){'forced_exact_pid'}else{'normal_close'});exitCode=$process.ExitCode})
}
Push-Location $projectRoot
try{
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $env:MOSAICMIND_BACKUP_PICK_FIXTURE=Join-Path $evidencePath 'backup-pick.json'
  $env:MOSAICMIND_BACKUP_FAULT_FILE=Join-Path $evidencePath 'backup-fault.txt'
  $env:MOSAICMIND_MARKDOWN_PICK_FIXTURE=Join-Path $evidencePath 'markdown-pick.json'
  $env:MOSAICMIND_RESOURCE_PICK_FIXTURE=Join-Path $evidencePath 'resource-pick.json'
  $env:MOSAICMIND_EXPORT_SAVE_FIXTURE=Join-Path $evidencePath 'export-pick.json'
  $env:MOSAICMIND_MAP_EXPORT_FIXTURE=Join-Path $evidencePath 'restored-map.mosaicmap'
  $roles=if($ResumeFrom){@('target')}else{@('source','target')}
  foreach($role in $roles){
    if($ResumeFrom){
      $priorRoot=(Resolve-Path -LiteralPath (Join-Path $projectRoot $ResumeFrom)).Path
      if(-not $priorRoot.StartsWith((Join-Path $projectRoot 'docs/audit'),[StringComparison]::OrdinalIgnoreCase)){throw 'Resume evidence must be in docs/audit'}
      $prior=Get-Content -LiteralPath (Join-Path $priorRoot 'prelaunch-target.json') -Raw -Encoding UTF8|ConvertFrom-Json
      $appId=$prior.appId;$executable=$prior.executable
      if($appId -notmatch '^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.target\d{14}$' -or $prior.databaseDirectory -ne (Join-Path $env:APPDATA $appId)){throw 'Resume identity/storage mismatch'}
      if((Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash -ne $prior.sha256 -or (Get-Process|Where-Object{$_.Path -eq $executable})){throw 'Resume EXE changed or still running'}
      Copy-Item -LiteralPath (Join-Path $priorRoot 'expected.json') -Destination (Join-Path $evidencePath 'expected.json')
    }else{$appId="com.mosaicmind.releasesmoke.markdown20261018.t12.$role$stamp"}
    $databaseDirectory=Join-Path $env:APPDATA $appId
    if(-not $ResumeFrom -and (Test-Path -LiteralPath $databaseDirectory)){throw 'T12 requires a fresh independent app directory'}
    $config=Join-Path $evidencePath "tauri-$role.json"
    [IO.File]::WriteAllText($config,(@{identifier=$appId;productName="MosaicMind T12 $role"} | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
    if(-not $ResumeFrom){
    Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $evidencePath "build-$role.log")
    $copyDirectory=Join-Path $projectRoot "src-tauri/target/markdown-t12-$role-$stamp";New-Item -ItemType Directory -Path $copyDirectory | Out-Null
    $executable=Join-Path $copyDirectory 'mosaicmind.exe';Copy-Item -LiteralPath (Join-Path $projectRoot 'src-tauri/target/release/mosaicmind.exe') -Destination $executable
    if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($executable)).Contains($appId)){throw 'Isolated EXE identity missing'}
    }
    [ordered]@{appId=$appId;databaseDirectory=$databaseDirectory;executable=$executable;sha256=(Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash;fresh=(!$ResumeFrom);resumedFrom=$ResumeFrom} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath "prelaunch-$role.json")
    $phases=if($ResumeFrom){$ResumePhases}elseif($role -eq 'source'){@('source')}else{@('write-interrupt','rollback-interrupt','response-interrupt','verify','restart')}
    foreach($phase in $phases){
      [IO.File]::WriteAllText((Join-Path $evidencePath 'backup-fault.txt'),'',[Text.UTF8Encoding]::new($false))
      $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
      $startedAt=$process.StartTime
      Node-Check @('scripts/markdown-t12-ui.mjs',$evidencePath,$appId,$phase,"$CdpPort","$($process.Id)") (Join-Path $evidencePath "phase-$phase.log")
      Stop-Verified ($phase -in @('write-interrupt','rollback-interrupt','response-interrupt')) $phase
      $process=$null
      Physical "after-$phase"
    }
  }
  $sourceIdentity=if($ResumeFrom){(Get-Content -LiteralPath (Join-Path $evidencePath 'expected.json') -Raw -Encoding UTF8|ConvertFrom-Json).sourceAppId}else{"com.mosaicmind.releasesmoke.markdown20261018.t12.source$stamp"}
  [ordered]@{sourceAppId=$sourceIdentity;appId=$appId;databaseDirectory=$databaseDirectory;processes=$processes;forcedTerminations=if($ResumeFrom){0}else{3};normalClosures=if($ResumeFrom){$ResumePhases.Count}else{3};resumedFrom=$ResumeFrom;pageReload=$false} | ConvertTo-Json -Depth 7 | Set-Content -Encoding utf8 (Join-Path $evidencePath 'process-evidence.json')
}finally{
  if($process -and -not $process.HasExited){
    $actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    $identityFile=Join-Path $evidencePath "phase-$phase-identity.json";$verified=$false;if(Test-Path -LiteralPath $identityFile){$identity=Get-Content $identityFile -Raw -Encoding UTF8|ConvertFrom-Json;$verified=$identity.verified -and $identity.appId -eq $appId -and $identity.pid -eq $process.Id}
    if($actual -and $actual.Path -eq $executable -and $actual.StartTime -eq $startedAt -and $verified){$cleanupPath=$actual.Path;$cleanupTime=$actual.StartTime.ToString('o');Stop-Process -Id $process.Id -Force;$process.WaitForExit(20000) | Out-Null;@{pid=$process.Id;appId=$appId;database=$identity.database;startedAt=$cleanupTime;executable=$cleanupPath;reason='failed attempt cleanup only'} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'failed-process-cleanup.json')}
  }
  $processes | ConvertTo-Json -Depth 7 | Set-Content -Encoding utf8 (Join-Path $evidencePath 'attempt-processes.json')
  foreach($name in $variables){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')
  @{identifier='com.mosaicmind.desktop';exitCode=0} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'restore-default-result.json')
  Pop-Location
}
