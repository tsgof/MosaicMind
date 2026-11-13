param([string]$EvidenceDirectory='docs/audit/markdown-t10-20261017/crash-release-1',[int]$CdpPort=19620,[int]$ExpectedMigration=13)
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=[IO.Path]::GetFullPath((Join-Path $projectRoot $EvidenceDirectory))
New-Item -ItemType Directory -Force $evidencePath | Out-Null
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'T10 CDP port occupied'}
$appId='com.mosaicmind.releasesmoke.markdown20261017.t10.run'+(Get-Date -Format yyyyMMddHHmmss)
$databaseDirectory=Join-Path $env:APPDATA $appId
if(Test-Path -LiteralPath $databaseDirectory){throw 'T10 requires a fresh independent app directory'}
$config=Join-Path $evidencePath 'tauri-isolated.json'
[IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind T10 Crash'} | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
$variables=@('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','MOSAICMIND_DRAFT_FAULT_FILE','MOSAICMIND_MARKDOWN_PICK_FIXTURE','MOSAICMIND_RESOURCE_PICK_FIXTURE')
$previous=@{};foreach($name in $variables){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process')}
$process=$null;$processes=[System.Collections.Generic.List[object]]::new()
function Node-Check([string[]]$Arguments,[string]$Log){$preference=$ErrorActionPreference;$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE;$ErrorActionPreference=$preference;if($code -ne 0){throw "T10 check failed: $Log"}}
function Physical([string]$Stage){$preference=$ErrorActionPreference;$ErrorActionPreference='Continue';& python scripts/check-markdown-t10-database.py $evidencePath $appId $Stage $ExpectedMigration *> (Join-Path $evidencePath "physical-$Stage.log");$code=$LASTEXITCODE;$ErrorActionPreference=$preference;if($code -ne 0){throw "T10 physical check failed: $Stage"}}
function Stop-Verified([bool]$Crash,[int]$Phase){
  $actual=Get-Process -Id $process.Id -ErrorAction Stop
  if($actual.Path -ne $executable -or $actual.StartTime -ne $process.StartTime){throw 'PID identity changed; refusing termination'}
  $verifiedExecutable=$actual.Path
  $identity=Get-Content -LiteralPath (Join-Path $evidencePath "phase-$Phase-identity.json") -Raw -Encoding utf8 | ConvertFrom-Json
  if(-not $identity.verified -or $identity.appId -ne $appId -or $identity.pid -ne $process.Id){throw 'Native identity/PID must be verified before termination'}
  if($Crash){Stop-Process -Id $process.Id -Force; $process.WaitForExit(20000) | Out-Null}
  else{if(-not $process.CloseMainWindow()){throw 'Normal close request failed'};if(-not $process.WaitForExit(20000)){throw 'Normal close did not exit'};if($process.ExitCode -ne 0){throw 'Normal close exit failure'}}
  $processes.Add([ordered]@{phase=$Phase;pid=$process.Id;startedAt=$process.StartTime.ToString('o');executable=$verifiedExecutable;termination=$(if($Crash){'forced_exact_pid'}else{'normal_close'});exitCode=$process.ExitCode})
}
Push-Location $projectRoot
try{
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $evidencePath 'build.log')
  $copyDirectory=Join-Path $projectRoot 'src-tauri/target/markdown-t10-smoke';New-Item -ItemType Directory -Force $copyDirectory | Out-Null
  $executable=Join-Path $copyDirectory 'mosaicmind.exe';Copy-Item -LiteralPath (Join-Path $projectRoot 'src-tauri/target/release/mosaicmind.exe') -Destination $executable
  $hash=(Get-FileHash -LiteralPath $executable -Algorithm SHA256).Hash
  $binary=[Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($executable))
  if(-not $binary.Contains($appId)){throw 'Isolated EXE does not contain expected identity'}
  [ordered]@{appId=$appId;database=(Join-Path $databaseDirectory 'mosaicmind.db');journalDirectory=(Join-Path $databaseDirectory 'drafts-v1');fresh=$true;executable=$executable;sha256=$hash} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'prelaunch-isolation.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $env:MOSAICMIND_DRAFT_FAULT_FILE=Join-Path $evidencePath 'native-draft-fault.txt'
  $env:MOSAICMIND_MARKDOWN_PICK_FIXTURE=Join-Path $evidencePath 'native-selection.json'
  $env:MOSAICMIND_RESOURCE_PICK_FIXTURE=Join-Path $evidencePath 'native-resource-selection.json'
  foreach($phase in 1..6){
    $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
    $actual=Get-Process -Id $process.Id -ErrorAction Stop
    if($actual.Path -ne $executable -or $actual.StartTime -ne $process.StartTime){throw 'Launch PID EXE/StartTime mismatch before driver writes'}
    @{pid=$process.Id;executable=$actual.Path;startedAt=$actual.StartTime.ToString('o');appId=$appId;database=(Join-Path $databaseDirectory 'mosaicmind.db')}|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidencePath "phase-$phase-launch.json")
    Node-Check @('scripts/markdown-t10-recovery.mjs',$evidencePath,$appId,"$phase","$CdpPort","$($process.Id)") (Join-Path $evidencePath "phase-$phase.log")
    Stop-Verified ($phase -le 4) $phase
    $process=$null
    Physical "after-$phase"
  }
  Physical 'final'
  [ordered]@{appId=$appId;databaseDirectory=$databaseDirectory;executable=$executable;sha256=$hash;processes=$processes;forcedTerminations=4;normalClosures=2;pageReload=$false} | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 (Join-Path $evidencePath 'process-evidence.json')
}finally{
  if($process -and -not $process.HasExited){
    # Failed attempts are never counted as a normal-close pass. Identity/path/start-time checked.
    $actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue
    $identityFile=Join-Path $evidencePath "phase-$phase-identity.json";$verified=$false;if(Test-Path -LiteralPath $identityFile){$identity=Get-Content $identityFile -Raw|ConvertFrom-Json;$verified=$identity.verified -and $identity.appId -eq $appId -and $identity.pid -eq $process.Id}
    if($actual -and $actual.Path -eq $executable -and $actual.StartTime -eq $process.StartTime -and $verified){Stop-Process -Id $process.Id -Force;$process.WaitForExit(20000) | Out-Null;@{pid=$process.Id;executable=$actual.Path;reason='failed attempt cleanup only'} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'failed-process-cleanup.json')}
  }
  $processes | ConvertTo-Json -Depth 5 | Set-Content -Encoding utf8 (Join-Path $evidencePath 'attempt-processes.json')
  foreach($name in $variables){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
  Node-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')
  @{identifier='com.mosaicmind.desktop';exitCode=0} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'restore-default-result.json')
  Pop-Location
}
