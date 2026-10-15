param(
  [string]$EvidenceDirectory = "docs/audit/desktop-regression-$(Get-Date -Format yyyyMMdd-HHmmss)",
  [int]$CdpPort = 19421,
  [int]$DevPort = 1420,
  [switch]$ViewportOnly
)

$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath = [IO.Path]::GetFullPath((Join-Path $projectRoot $EvidenceDirectory))
$configPath = Join-Path $projectRoot 'src-tauri\tauri.reliability.conf.json'
$configExisted = Test-Path -LiteralPath $configPath
$configOriginal = if ($configExisted) { [IO.File]::ReadAllText($configPath) } else { $null }
$runId = Get-Date -Format 'yyyyMMddHHmmss'
$appId = "com.mosaicmind.reliability20261011.run$runId"
$candidateDevPorts = @($DevPort, 1437, 15120, 17654) | Select-Object -Unique
$attemptRecords = [System.Collections.Generic.List[object]]::new()
$selectedDevPort = $null

New-Item -ItemType Directory -Force -Path $evidencePath | Out-Null
$config = [ordered]@{
  productName = 'MosaicMind Reliability'
  version = '0.1.0'
  identifier = $appId
  build = [ordered]@{
    beforeDevCommand = "npx vite --host 127.0.0.1 --port $DevPort --strictPort"
    beforeBuildCommand = 'cmd /c exit 0'
    devUrl = "http://127.0.0.1:$DevPort"
    frontendDist = '../dist'
  }
  app = [ordered]@{
    windows = @([ordered]@{ label = 'main'; title = 'MosaicMind Reliability'; width = 1280; height = 820; minWidth = 320; minHeight = 300 })
    security = [ordered]@{ csp = "default-src 'self'; connect-src ipc: http://ipc.localhost; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'" }
  }
  plugins = [ordered]@{ sql = [ordered]@{ preload = @('sqlite:mosaicmind.db') } }
}
$config | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $configPath -Encoding utf8
function Set-DevPort([int]$port) {
  $config.build.beforeDevCommand = "npx vite --host 127.0.0.1 --port $port --strictPort"
  $config.build.devUrl = "http://127.0.0.1:$port"
  $config | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath $configPath -Encoding utf8
}

Push-Location $projectRoot
try {
  $env:MOSAICMIND_RELIABILITY_APP_ID = $appId
  npm run build

  function Start-IsolatedApp([int]$port) {
    Set-DevPort $port
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
    $stdoutPath = Join-Path $evidencePath "tauri-dev-$port.stdout.log"
    $stderrPath = Join-Path $evidencePath "tauri-dev-$port.stderr.log"
    $startedAt = Get-Date
    $process = Start-Process -FilePath 'npx.cmd' -ArgumentList @('tauri', 'dev', '--no-watch', '--config', $configPath) -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    $appProcess = $null
    for ($attempt = 0; $attempt -lt 120; $attempt++) {
      try {
        $targets = Invoke-RestMethod "http://127.0.0.1:$CdpPort/json/list"
        $target = $targets | Where-Object { $_.type -eq 'page' -and $_.url -like "http://127.0.0.1:$port/*" } | Select-Object -First 1
        if (-not $appProcess) { $appProcess = Get-Process -Name mosaicmind -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -ge $startedAt.AddSeconds(-2) -and $_.Path -like '*\target\debug\mosaicmind.exe' } | Select-Object -First 1 }
        if ($target -and $appProcess) {
          $target | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidencePath 'cdp-target.json') -Encoding utf8
          return [pscustomobject]@{ Launcher = $process; App = $appProcess; Window = Get-Process -Id $appProcess.Id; RequestClose = $false }
        }
      } catch { }
      if ($process.HasExited) {
        Get-Content -LiteralPath $stdoutPath, $stderrPath -ErrorAction SilentlyContinue | Write-Host
        throw "Reliability app on dev port $port exited before CDP became available (exit $($process.ExitCode))."
      }
      Start-Sleep -Milliseconds 250
    }
    throw "Timed out waiting for WebView2 CDP at 127.0.0.1:$CdpPort for dev port $port"
  }

  function Stop-IsolatedApp($session) {
    $appProcess = $session.App
    $window = $session.Window
    $appProcess.Refresh()
    if ($session.RequestClose) {
      try {
        $targets = Invoke-RestMethod "http://127.0.0.1:$CdpPort/json/list"
        $target = $targets | Where-Object { $_.url -like "http://127.0.0.1:$selectedDevPort/*" } | Select-Object -First 1
        if ($target) {
          $socket = [System.Net.WebSockets.ClientWebSocket]::new()
          $socket.ConnectAsync([Uri]$target.webSocketDebuggerUrl, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
          $command = @{ id = 1; method = 'Runtime.evaluate'; params = @{ expression = 'window.__TAURI_INTERNALS__.invoke("plugin:window|close",{label:"main"})' } } | ConvertTo-Json -Compress -Depth 5
          $payload = [Text.Encoding]::UTF8.GetBytes($command)
          $socket.SendAsync([ArraySegment[byte]]::new($payload), [System.Net.WebSockets.WebSocketMessageType]::Text, $true, [Threading.CancellationToken]::None).GetAwaiter().GetResult()
          $socket.Dispose()
        }
      } catch { Write-Warning "Could not request normal WebView close: $($_.Exception.Message)" }
    }
    if (-not $appProcess.HasExited) { $appProcess.WaitForExit(15000) | Out-Null }
    $appProcess.Refresh()
    if (-not $appProcess.HasExited) { $window.CloseMainWindow() | Out-Null; $appProcess.WaitForExit(10000) | Out-Null }
    $appProcess.Refresh()
    if (-not $appProcess.HasExited) { $appProcess.Kill(); $appProcess.WaitForExit(5000) | Out-Null; throw 'Isolated app did not close normally after the regression run.' }
    $launcher = $session.Launcher
    $launcher.Refresh()
    if (-not $launcher.HasExited) { $launcher.Kill(); $launcher.WaitForExit(5000) | Out-Null }
  }

  $session = $null
  foreach ($candidatePort in $candidateDevPorts) {
    try {
      $session = Start-IsolatedApp $candidatePort
      $selectedDevPort = $candidatePort
      $attemptRecords.Add([pscustomobject]@{ port = $candidatePort; status = 'started'; error = $null })
      break
    } catch {
      $stderrPath = Join-Path $evidencePath "tauri-dev-$candidatePort.stderr.log"
      $stderr = if (Test-Path -LiteralPath $stderrPath) { [IO.File]::ReadAllText($stderrPath) } else { '' }
      $attemptRecords.Add([pscustomobject]@{ port = $candidatePort; status = 'failed'; error = $_.Exception.Message; stderr = $stderr })
      Write-Warning "WebView startup failed on dev port $candidatePort; trying the next port."
    }
  }
  if (-not $session) {
    $attemptRecords | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidencePath 'dev-port-attempts.json') -Encoding utf8
    throw 'Unable to start isolated WebView on any candidate dev port.'
  }
  $attemptRecords | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $evidencePath 'dev-port-attempts.json') -Encoding utf8
  [pscustomobject]@{ requestedPort = $DevPort; selectedPort = $selectedDevPort; cdpPort = $CdpPort; attempts = $attemptRecords } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $evidencePath 'dev-port.json') -Encoding utf8
  $env:MOSAICMIND_CDP_PORT = [string]$CdpPort
  $env:MOSAICMIND_DEV_URL = "http://127.0.0.1:$selectedDevPort"
  node scripts/viewport-acceptance.mjs (Join-Path $evidencePath 'multiview-viewport.json') 2>&1 | Tee-Object -FilePath (Join-Path $evidencePath 'viewport-acceptance.log')
  $viewportExitCode = $LASTEXITCODE
  if ($viewportExitCode -ne 0) { throw "multiview viewport acceptance failed with exit code $viewportExitCode" }
  if ($ViewportOnly) {
    Stop-IsolatedApp $session
    $session = $null
    Write-Host "Viewport acceptance completed. Evidence: $evidencePath"
    return
  }
  node scripts/desktop-regression.mjs $evidencePath
  $session.RequestClose = $true
  if ($LASTEXITCODE -ne 0) { throw "desktop-regression.mjs failed with exit code $LASTEXITCODE" }
  Stop-IsolatedApp $session
  $session = $null

  $session = Start-IsolatedApp $selectedDevPort
  node scripts/desktop-restart-check.mjs $evidencePath
  $session.RequestClose = $false
  if ($LASTEXITCODE -ne 0) { throw "desktop-restart-check.mjs failed with exit code $LASTEXITCODE" }
  Stop-IsolatedApp $session
  $session = $null
  Write-Host "Desktop regression completed. Evidence: $evidencePath"
} finally {
  if ($session) {
    try { Stop-IsolatedApp $session } catch { Write-Warning $_.Exception.Message }
  }
  Remove-Item Env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS -ErrorAction SilentlyContinue
  Remove-Item Env:MOSAICMIND_RELIABILITY_APP_ID -ErrorAction SilentlyContinue
  Remove-Item Env:MOSAICMIND_CDP_PORT -ErrorAction SilentlyContinue
  Remove-Item Env:MOSAICMIND_DEV_URL -ErrorAction SilentlyContinue
  if ($configExisted) {
    [IO.File]::WriteAllText($configPath, $configOriginal)
  } else {
    Remove-Item -LiteralPath $configPath -Force -ErrorAction SilentlyContinue
  }
  Pop-Location
}
