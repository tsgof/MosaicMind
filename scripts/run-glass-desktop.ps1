param([int]$CdpPort=19897, [switch]$Workbench, [switch]$ReadingScroll, [switch]$LibraryLocation, [switch]$DocumentTabs, [switch]$LocalFolders, [switch]$LibraryV2Continuation, [switch]$WindowControls)
$ErrorActionPreference='Stop'
if($LibraryV2Continuation -and -not $LocalFolders){throw 'LibraryV2Continuation requires LocalFolders'}
if(@($Workbench,$ReadingScroll,$LibraryLocation,$DocumentTabs,$LocalFolders,$WindowControls).Where({$_}).Count -gt 1){throw 'Choose one acceptance scope'}
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp=Get-Date -Format yyyyMMddHHmmss
$out=Join-Path $root "docs/audit/adaptive-glass-desktop-$stamp"
$appId="com.mosaicmind.releasesmoke.appearance$stamp"
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Fresh synthetic storage required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
New-Item -ItemType Directory -Path $out|Out-Null
$config=Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind Glass Acceptance'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
$priorTarget=[Environment]::GetEnvironmentVariable('CARGO_TARGET_DIR','Process')
$target=Join-Path $root 'src-tauri/target/glass-acceptance-build'
$buildExe=Join-Path $target 'release/mosaicmind.exe'
if(Get-Process mosaicmind -ErrorAction SilentlyContinue | Where-Object Path -eq $buildExe){throw 'Synthetic build executable is running'}
$priorBrowser=[Environment]::GetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','Process')
$priorFolders=[Environment]::GetEnvironmentVariable('MOSAICMIND_LOCAL_FOLDER_ACCEPTANCE','Process')
Push-Location $root
try {
  $env:CARGO_TARGET_DIR=$target
  $ErrorActionPreference='Continue'
  & node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config $config *> (Join-Path $out 'build.log')
  $ErrorActionPreference='Stop'
  if($LASTEXITCODE -ne 0){throw "Native build failed: $out"}
  $exe=Join-Path $out 'MosaicMind-Glass.exe'
  Copy-Item -LiteralPath $buildExe -Destination $exe
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)){throw 'Independent EXE identity missing'}
  Get-FileHash -Algorithm SHA256 -LiteralPath $exe | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $out 'exe-sha256.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  if ($LocalFolders) { $env:MOSAICMIND_LOCAL_FOLDER_ACCEPTANCE='1' }
  $phases = if ($WindowControls) { @('window-controls') } elseif ($LibraryV2Continuation) { @('connect','invalid-restart','disconnected-restart') } elseif ($LocalFolders) { @('local-folders','local-folders-restart','local-folders-disconnected') } elseif ($LibraryLocation) { @('library-location','library-view-restart','library-list-restart') } elseif ($DocumentTabs) { @('document-tabs') } elseif ($ReadingScroll) { @('reading-scroll') } elseif ($Workbench) { @('initial','restart','after-preset-restart') } else { @('initial','restart') }
  foreach($phase in $phases){
    $windowStyle = if ($LocalFolders) { 'Normal' } else { 'Hidden' }
    $redirect = if ($LocalFolders) { @{RedirectStandardError=(Join-Path $out "$phase-native.log")} } else { @{} }
    $process=Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle $windowStyle -PassThru @redirect
    $process.Refresh(); $manifest=Join-Path $out "manifest-$phase.json"
    @{out=$out;appId=$appId;pid=$process.Id;executable=$exe;startedAt=$process.StartTime.ToString('o');port=$CdpPort}|ConvertTo-Json|Set-Content -Encoding utf8 $manifest
    Start-Sleep -Seconds 3
    $ErrorActionPreference='Continue'
    if($WindowControls){
      & node scripts/check-window-controls-desktop.mjs $manifest *> (Join-Path $out 'window-controls.log')
      if($LASTEXITCODE -ne 0){throw "Window controls validation failed: $out/window-controls.log"}
      if(-not $process.WaitForExit(10000)){throw 'Window did not close after the guarded retry'}
      continue
    }
    if($LocalFolders -or $phase -in @('library-location','library-view-restart','library-list-restart','document-tabs')){
      if ($LibraryV2Continuation) {
        & node scripts/check-library-v2-continuation.mjs $manifest $phase *> (Join-Path $out "$phase.log")
      } elseif ($LocalFolders) {
        & node scripts/check-local-folders-desktop.mjs $manifest $phase *> (Join-Path $out "$phase.log")
      } elseif ($phase -eq 'library-location') {
        & node scripts/check-library-location-desktop.mjs $manifest *> (Join-Path $out "$phase.log")
      } elseif ($phase -in @('library-view-restart','library-list-restart')) {
        & node scripts/check-library-view-restart-desktop.mjs $manifest $phase *> (Join-Path $out "$phase.log")
      } else {
        & node scripts/check-markdown-writing-desktop.mjs $manifest --document-tabs *> (Join-Path $out "$phase.log")
      }
      $testExit=$LASTEXITCODE
      & node scripts/close-appearance-desktop.mjs $manifest *> (Join-Path $out "close-$phase.log")
      if($LASTEXITCODE -ne 0){throw "Verified normal close failed: $out"}
      if($testExit -ne 0){throw "Desktop validation failed: $out/$phase.log"}
      if($LibraryV2Continuation -and $phase -eq 'connect'){
        & node scripts/check-library-v2-continuation.mjs $manifest replace-offline *> (Join-Path $out 'replace-offline.log')
        if($LASTEXITCODE -ne 0){throw "Offline fixture replacement failed: $out"}
      }
      continue
    } elseif($phase -eq 'reading-scroll'){
      & node scripts/check-appearance-desktop.mjs $manifest $phase --blur-scroll-diagnostics *> (Join-Path $out "$phase.log")
      $testExit=$LASTEXITCODE
      & node scripts/close-appearance-desktop.mjs $manifest *> (Join-Path $out "close-$phase.log")
      if($LASTEXITCODE -ne 0){throw "Verified normal close failed: $out"}
      if($testExit -ne 0){throw "Desktop validation failed: $out/$phase.log"}
      continue
    } elseif($phase -eq 'after-preset-restart'){
      & node scripts/check-ui-workbench-desktop.mjs $manifest $phase *> (Join-Path $out "$phase.log")
    } else {
      & node scripts/check-glass-desktop.mjs $manifest $phase *> (Join-Path $out "$phase.log")
    }
    $ErrorActionPreference='Stop'
    if($LASTEXITCODE -ne 0){throw "Desktop validation failed: $out/$phase.log"}
    if($phase -eq 'initial'){
      $ErrorActionPreference='Continue'
      & node scripts/check-glass-mcp.mjs $manifest *> (Join-Path $out 'mcp.log')
      $ErrorActionPreference='Stop'
      if($LASTEXITCODE -ne 0){throw "MCP validation failed: $out/mcp.log"}
      & node scripts/check-glass-desktop.mjs $manifest 'before-restart' *> (Join-Path $out 'before-restart.log')
      if($LASTEXITCODE -ne 0){throw "Before-restart capture failed: $out"}
    }
    if($Workbench -and $phase -eq 'restart'){
      $ErrorActionPreference='Continue'
      & node scripts/check-split-scrollbar-desktop.mjs $manifest *> (Join-Path $out 'split-scrollbar.log')
      if($LASTEXITCODE -ne 0){throw "Split scrollbar validation failed: $out"}
      & node scripts/check-ui-workbench-desktop.mjs $manifest $phase *> (Join-Path $out 'workbench.log')
      if($LASTEXITCODE -ne 0){throw "Workbench validation failed: $out"}
    }
    & node scripts/close-appearance-desktop.mjs $manifest *> (Join-Path $out "close-$phase.log")
    if($LASTEXITCODE -ne 0){throw "Normal close failed: $out"}
  }
  Write-Output $out
} finally {
  [Environment]::SetEnvironmentVariable('CARGO_TARGET_DIR',$priorTarget,'Process')
  [Environment]::SetEnvironmentVariable('MOSAICMIND_LOCAL_FOLDER_ACCEPTANCE',$priorFolders,'Process')
  [Environment]::SetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',$priorBrowser,'Process'); Pop-Location
}
