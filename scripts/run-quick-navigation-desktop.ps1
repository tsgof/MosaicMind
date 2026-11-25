param([int]$CdpPort=19896)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp=Get-Date -Format yyyyMMddHHmmss
$out=Join-Path $root "docs/audit/quick-navigation-desktop-$stamp"
$appId="com.mosaicmind.releasesmoke.navigation$stamp"
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Fresh synthetic storage required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
New-Item -ItemType Directory -Path $out|Out-Null
$config=Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind Navigation Acceptance'}|ConvertTo-Json -Depth 4),[Text.UTF8Encoding]::new($false))
$priorBrowser=[Environment]::GetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','Process')
$priorTarget=[Environment]::GetEnvironmentVariable('CARGO_TARGET_DIR','Process')
$target=Join-Path $root 'src-tauri/target/navigation-acceptance-build'
Push-Location $root
try {
  $env:CARGO_TARGET_DIR=$target
  $ErrorActionPreference='Continue'
  & node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config $config *> (Join-Path $out 'build.log')
  $ErrorActionPreference='Stop'
  if($LASTEXITCODE -ne 0){throw "Native build failed: $out"}
  $copy=Join-Path $root "src-tauri/target/navigation-$stamp"
  New-Item -ItemType Directory -Path $copy|Out-Null
  $exe=Join-Path $copy 'mosaicmind.exe'
  Copy-Item -LiteralPath (Join-Path $target 'release/mosaicmind.exe') -Destination $exe
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)){throw 'Independent EXE identity missing'}
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  foreach($phase in @('initial','restart','mcp')){
    $process=Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
    $process.Refresh()
    $manifest=Join-Path $out "manifest-$phase.json"
    @{out=$out;appId=$appId;pid=$process.Id;executable=$exe;startedAt=$process.StartTime.ToString('o');port=$CdpPort}|ConvertTo-Json|Set-Content -Encoding utf8 $manifest
    Start-Sleep -Seconds 3
    $ErrorActionPreference='Continue'
    & node scripts/check-quick-navigation-desktop.mjs $manifest $phase *> (Join-Path $out "$phase.log")
    $ErrorActionPreference='Stop'
    if($LASTEXITCODE -ne 0){throw "Desktop validation failed: $out/$phase.log"}
  }
  Write-Output $out
} finally {
  [Environment]::SetEnvironmentVariable('CARGO_TARGET_DIR',$priorTarget,'Process')
  [Environment]::SetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',$priorBrowser,'Process')
  Pop-Location
}
