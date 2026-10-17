param([string]$EvidenceDirectory='docs/audit/markdown-t8-20261017/native-upgrade',[int]$CdpPort=19504)
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath=[IO.Path]::GetFullPath((Join-Path $projectRoot $EvidenceDirectory))
New-Item -ItemType Directory -Force -Path $evidencePath | Out-Null
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'Upgrade CDP port occupied'}
$sourceEvidence=Get-Content -Raw -LiteralPath (Join-Path $projectRoot 'docs/audit/markdown-t7-20261017/release-verified-8/process-evidence.json') | ConvertFrom-Json
if($sourceEvidence.appId -notmatch '^com\.mosaicmind\.releasesmoke\.markdown20261017\.t7\.' -or -not $sourceEvidence.normalClose){throw 'Expected a closed isolated T7 database fixture'}
$sourceDatabase=Join-Path $sourceEvidence.databaseDirectory 'mosaicmind.db'
$appId='com.mosaicmind.releasesmoke.markdown20261017.t8.upgrade'+(Get-Date -Format yyyyMMddHHmmss)
$configPath=Join-Path $evidencePath 'tauri-isolated.json'
[IO.File]::WriteAllText($configPath,(@{identifier=$appId;productName='MosaicMind T8 Upgrade'} | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
$previousArguments=$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$process=$null
function Run-Node([string[]]$Arguments,[string]$Log){$previous=$ErrorActionPreference;$ErrorActionPreference='Continue';& node.exe @Arguments *> $Log;$code=$LASTEXITCODE;$ErrorActionPreference=$previous;if($code -ne 0){throw "Upgrade check failed: $Log"}}
function Close-App {if(-not $process.CloseMainWindow()){throw 'Upgrade normal-close request failed'};if(-not $process.WaitForExit(20000)){throw 'Upgrade did not close normally'};if($process.ExitCode -ne 0){throw 'Upgrade process exit failure'}}
Push-Location $projectRoot
try{
  Run-Node @('scripts/markdown-t8-upgrade.mjs','snapshot',$evidencePath,$sourceDatabase) (Join-Path $evidencePath 'snapshot.log')
  Run-Node @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$configPath) (Join-Path $evidencePath 'build.log')
  $copyDirectory=Join-Path $projectRoot 'src-tauri/target/markdown-t8-upgrade';New-Item -ItemType Directory -Force $copyDirectory | Out-Null
  $executable=Join-Path $copyDirectory 'mosaicmind.exe';Copy-Item -LiteralPath (Join-Path $projectRoot 'src-tauri/target/release/mosaicmind.exe') -Destination $executable
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
  Run-Node @('scripts/markdown-t8-upgrade.mjs','identity',$evidencePath,$appId,"$CdpPort") (Join-Path $evidencePath 'identity.log')
  Close-App;$process=$null
  $targetDirectory=[IO.Path]::GetFullPath((Join-Path $env:APPDATA $appId))
  if((Split-Path -Leaf $targetDirectory) -ne $appId){throw 'Upgrade target outside isolated scope'}
  $identity=Get-Content -Raw -LiteralPath (Join-Path $evidencePath 'identity-identity.json') | ConvertFrom-Json
  if(-not $identity.verified -or $identity.appId -ne $appId){throw 'Identity must be verified before replacing this test database'}
  foreach($name in @('mosaicmind.db-wal','mosaicmind.db-shm')){$file=Join-Path $targetDirectory $name;if(Test-Path -LiteralPath $file){Remove-Item -LiteralPath $file}}
  Copy-Item -LiteralPath $sourceDatabase -Destination (Join-Path $targetDirectory 'mosaicmind.db') -Force
  $process=Start-Process -FilePath $executable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
  $pidAfter=$process.Id
  Run-Node @('scripts/markdown-t8-upgrade.mjs','verify',$evidencePath,$appId,"$CdpPort") (Join-Path $evidencePath 'verify.log')
  Close-App;$process=$null
  $snapshot=Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $evidencePath 'old-database-meta.json') | ConvertFrom-Json
  if((Get-FileHash -LiteralPath $sourceDatabase).Hash.ToLowerInvariant() -ne $snapshot.sourceHash){throw 'Read-only original fixture changed'}
  @{appId=$appId;databaseDirectory=$targetDirectory;sourceDatabase=$sourceDatabase;sourceUnchanged=$true;normalClose=$true;nativeMigration=$true;pid=$pidAfter} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'process-evidence.json')
}finally{
  if($process -and -not $process.HasExited){$process.CloseMainWindow() | Out-Null;$process.WaitForExit(20000) | Out-Null}
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=$previousArguments
  Run-Node @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')
  @{identifier='com.mosaicmind.desktop';exitCode=0} | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'restore-default-result.json')
  Pop-Location
}
