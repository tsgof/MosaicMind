param([int]$CdpPort=19897, [switch]$Workbench)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp=Get-Date -Format yyyyMMddHHmmss
$out=Join-Path $root "docs/audit/adaptive-glass-desktop-$stamp"
$appId="com.mosaicmind.releasesmoke.appearance$stamp"
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Fresh synthetic storage required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
New-Item -ItemType Directory -Path $out|Out-Null
$config=Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind Glass Acceptance'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
$priorBrowser=[Environment]::GetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','Process')
Push-Location $root
try {
  $ErrorActionPreference='Continue'
  & node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config $config *> (Join-Path $out 'build.log')
  $ErrorActionPreference='Stop'
  if($LASTEXITCODE -ne 0){throw "Native build failed: $out"}
  $exe=Join-Path $out 'MosaicMind-Glass.exe'
  Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $exe
  if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)){throw 'Independent EXE identity missing'}
  Get-FileHash -Algorithm SHA256 -LiteralPath $exe | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $out 'exe-sha256.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
  $phases = if ($Workbench) { @('initial','restart','after-preset-restart') } else { @('initial','restart') }
  foreach($phase in $phases){
    $process=Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
    $process.Refresh(); $manifest=Join-Path $out "manifest-$phase.json"
    @{out=$out;appId=$appId;pid=$process.Id;executable=$exe;startedAt=$process.StartTime.ToString('o');port=$CdpPort}|ConvertTo-Json|Set-Content -Encoding utf8 $manifest
    Start-Sleep -Seconds 3
    $ErrorActionPreference='Continue'
    if($phase -eq 'after-preset-restart'){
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
  [Environment]::SetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',$priorBrowser,'Process'); Pop-Location
}
