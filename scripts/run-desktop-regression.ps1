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

function Stop-ProcessTree([int]$RootProcessId) {
  # Kill a process together with all its descendants. PowerShell's .Kill()
  # only terminates the top-level process and leaves children (vite dev
  # server, tauri cli, cargo, WebView2 helpers) holding the dev/CDP ports.
  if ($RootProcessId -le 0) { return }
  & taskkill.exe /PID $RootProcessId /T /F 2>&1 | Out-Null
}

function Clear-StaleAcceptanceProcesses {
  # Earlier runs could leave orphan process chains that keep the candidate
  # dev ports and the CDP port occupied. They are identifiable by the
  # acceptance-only markers below; user dev servers are never matched.
  $processes = Get-CimInstance Win32_Process
  $liveIds = [System.Collections.Generic.HashSet[int]]::new()
  foreach ($process in $processes) { [void]$liveIds.Add([int]$process.ProcessId) }
  foreach ($process in $processes) {
    $commandLine = [string]$process.CommandLine
    if (-not $commandLine) { continue }
    $stale = $commandLine.Contains('tauri.reliability.conf.json')
    if (-not $stale) {
      foreach ($candidate in $candidateDevPorts) {
        if ($commandLine.Contains("--port $candidate --strictPort")) { $stale = $true; break }
      }
    }
    if (-not $stale -and $process.Name -eq 'mosaicmind.exe' -and $process.ExecutablePath -like '*\target\debug\mosaicmind.exe') {
      # Debug app whose parent is already gone: an orphan from an earlier run.
      $stale = -not $liveIds.Contains([int]$process.ParentProcessId)
    }
    if ($stale) {
      Write-Host "Cleanup: stopping stale acceptance process tree (PID $($process.ProcessId), $($process.Name))."
      Stop-ProcessTree $process.ProcessId
    }
  }
}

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
  Clear-StaleAcceptanceProcesses
  npm run build

  function Start-IsolatedApp([int]$port) {
    Set-DevPort $port
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
    $stdoutPath = Join-Path $evidencePath "tauri-dev-$port.stdout.log"
    $stderrPath = Join-Path $evidencePath "tauri-dev-$port.stderr.log"
    $startedAt = Get-Date
    $process = Start-Process -FilePath 'npx.cmd' -ArgumentList @('tauri', 'dev', '--no-watch', '--config', $configPath) -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    $appProcess = $null
    try {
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
    } catch {
      # Never leave a failed attempt's process tree behind: it would keep the
      # dev port and the CDP port occupied for later attempts and later runs.
      if ($appProcess) { try { Stop-ProcessTree $appProcess.Id } catch { } }
      try { Stop-ProcessTree $process.Id } catch { }
      foreach ($orphan in (Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine.Contains("--port $port --strictPort") -or $_.CommandLine.Contains('tauri.reliability.conf.json')) })) {
        Write-Host "Cleanup: stopping orphaned acceptance process tree from failed attempt (PID $($orphan.ProcessId))."
        Stop-ProcessTree $orphan.ProcessId
      }
      throw
    }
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
    if (-not $appProcess.HasExited) { Stop-ProcessTree $appProcess.Id; $appProcess.WaitForExit(5000) | Out-Null }
    $appProcess.Refresh()
    if (-not $appProcess.HasExited) { throw 'Isolated app did not close normally after the regression run.' }
    $launcher = $session.Launcher
    $launcher.Refresh()
    if (-not $launcher.HasExited) { Stop-ProcessTree $launcher.Id; $launcher.WaitForExit(5000) | Out-Null }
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
