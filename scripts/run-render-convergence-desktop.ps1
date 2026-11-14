param([int]$CdpPort=19893)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp=Get-Date -Format yyyyMMddHHmmss
$out=Join-Path $root "docs/audit/render-convergence-desktop-$stamp"
$appId="com.mosaicmind.releasesmoke.appearance$stamp"
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Fresh synthetic storage required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
New-Item -ItemType Directory -Path $out|Out-Null
$config=Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind Rendering Acceptance';build=@{beforeBuildCommand=''}}|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
$priorBrowser=[Environment]::GetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','Process')
$fixtureNames=@('MOSAICMIND_MARKDOWN_PICK_FIXTURE','MOSAICMIND_RESOURCE_PICK_FIXTURE','MOSAICMIND_RESOURCE_SAVE_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE','MOSAICMIND_DRAFT_FAULT_FILE','MOSAICMIND_HISTORY_FAULT_FILE','MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_BACKUP_FAULT_FILE')
$priorFixtures=@{}
foreach($name in $fixtureNames){$priorFixtures[$name]=[Environment]::GetEnvironmentVariable($name,'Process');[Environment]::SetEnvironmentVariable($name,$null,'Process')}
function Run-Check([string[]]$Arguments,[string]$Log){
  $prior=$ErrorActionPreference
  $ErrorActionPreference='Continue'
  & node @Arguments *> $Log
  $code=$LASTEXITCODE
  $ErrorActionPreference=$prior
  if($code -ne 0){throw "Acceptance command failed: $Log"}
}
Push-Location $root
try {
  Run-Check @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $out 'build.log')
  $copy=Join-Path $root "src-tauri/target/render-convergence-$stamp"
  New-Item -ItemType Directory -Path $copy|Out-Null
  $exe=Join-Path $copy 'mosaicmind.exe'
  Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $exe
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)){throw 'Independent EXE identity missing'}
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $process=Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
  $process.Refresh()
  $manifest=Join-Path $out 'manifest.json'
  @{out=$out;appId=$appId;pid=$process.Id;executable=$exe;startedAt=$process.StartTime.ToString('o');port=$CdpPort}|ConvertTo-Json|Set-Content -Encoding utf8 $manifest
  # The Node driver checks native app identity and storage before its first write.
  Start-Sleep -Seconds 3
  Run-Check @('scripts/check-vector-editors-desktop.mjs',$manifest) (Join-Path $out 'desktop.log')
  Run-Check @('scripts/close-appearance-desktop.mjs',$manifest) (Join-Path $out 'close.log')
  Write-Output $manifest
} finally {
  [Environment]::SetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',$priorBrowser,'Process')
  foreach($name in $fixtureNames){[Environment]::SetEnvironmentVariable($name,$priorFixtures[$name],'Process')}
  Pop-Location
}
