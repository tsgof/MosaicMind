param([string]$EvidenceDirectory = 'docs/audit/markdown-t12-20261018/regression-release-1', [int]$CdpPort = 19656, [switch]$Preview, [switch]$Interactions, [switch]$Organization, [switch]$MarkdownImport, [switch]$Resources, [switch]$Export)
if ($Export) { $Resources = $true }
$ErrorActionPreference = 'Stop'
if (Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue) { throw "CDP port $CdpPort is already occupied; choose a new isolated port" }
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath = [IO.Path]::GetFullPath((Join-Path $projectRoot $EvidenceDirectory))
New-Item -ItemType Directory -Force -Path $evidencePath | Out-Null
$profile = if ($Export) { 't9.' } elseif ($Resources) { 't8.' } elseif ($MarkdownImport) { 't7.' } elseif ($Organization) { 't6.' } elseif ($Interactions) { 't5.' } elseif ($Preview) { 't4.' } else { '' }
$smokeDate = if ($MarkdownImport -or $Resources) { '20261017' } else { '20261016' }
# Keep the established T9 harness allowlist, with a new T12-run timestamp and private directory.
$appId = 'com.mosaicmind.releasesmoke.markdown20261017.t9.run' + (Get-Date -Format yyyyMMddHHmmss)
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Regression requires a fresh isolated app directory'}
$smokeExecutable = Join-Path $projectRoot 'src-tauri/target/release/mosaicmind.exe'
$previewArguments = if ($Preview) { @('--preview') } else { @() }
if ($Interactions) { $previewArguments = @('--preview', '--interactions') }
if ($Organization) { $previewArguments = @('--preview', '--interactions', '--organization') }
if ($MarkdownImport) { $previewArguments = @('--preview', '--interactions', '--organization', '--markdown-import') }
if ($Resources) { $previewArguments = @('--preview', '--interactions', '--organization', '--markdown-import', '--resources') }
if ($Export) { $previewArguments += '--export' }
$configPath = Join-Path $evidencePath 'tauri-isolated.json'
[IO.File]::WriteAllText($configPath, (@{ identifier = $appId; productName = 'MosaicMind Markdown Smoke' } | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
$previousArguments = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
$previousSmokePid = $env:MOSAICMIND_SMOKE_PID
$previousSmokeExecutable = $env:MOSAICMIND_SMOKE_EXECUTABLE
$previousSmokeStartedAt = $env:MOSAICMIND_SMOKE_STARTED_AT
$previousMarkdownFixture = $env:MOSAICMIND_MARKDOWN_PICK_FIXTURE
$previousResourceFixture = $env:MOSAICMIND_RESOURCE_PICK_FIXTURE
$previousResourceSaveFixture = $env:MOSAICMIND_RESOURCE_SAVE_FIXTURE
$previousExportFixture = $env:MOSAICMIND_EXPORT_SAVE_FIXTURE
$session = $null
$processes = [System.Collections.Generic.List[object]]::new()
function Run-Node([string[]]$Arguments, [string]$Log) {
  # Windows PowerShell 5 wraps native stderr in ErrorRecord even on exit 0.
  $previousPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  & node.exe @Arguments *> $Log
  $result = $LASTEXITCODE
  $ErrorActionPreference = $previousPreference
  return $result
}
function Start-SmokeApp {
  $process = Start-Process -FilePath $smokeExecutable -WorkingDirectory $projectRoot -PassThru -WindowStyle Hidden
  $processes.Add([ordered]@{ pid = $process.Id; startedAt = $process.StartTime.ToString('o') })
  $env:MOSAICMIND_SMOKE_PID = "$($process.Id)"
  $env:MOSAICMIND_SMOKE_EXECUTABLE = $smokeExecutable
  $env:MOSAICMIND_SMOKE_STARTED_AT = $process.StartTime.ToString('o')
  return $process
}
function Assert-SmokeIdentity($process) {
  $actual=Get-Process -Id $process.Id -ErrorAction Stop
  $verified=$false
  foreach($identityName in @('edit-identity.json','restart-identity.json')){
    $identityFile=Join-Path $evidencePath $identityName
    if(Test-Path -LiteralPath $identityFile){$identity=Get-Content -LiteralPath $identityFile -Raw|ConvertFrom-Json;if($identity.appId -eq $appId -and $identity.pid -eq $process.Id -and $identity.database -eq (Join-Path $env:APPDATA "$appId/mosaicmind.db")){$verified=$true}}
  }
  if($actual.Path -ne $smokeExecutable -or $actual.StartTime -ne $process.StartTime -or -not $verified){throw 'Exact EXE/StartTime/native app/storage identity required before close'}
}
function Close-SmokeApp($process) {
  Assert-SmokeIdentity $process
  $process.Refresh()
  if ($process.HasExited) { throw 'App exited before normal-close request' }
  $process.CloseMainWindow() | Out-Null
  if (-not $process.WaitForExit(20000)) { throw 'Normal close did not exit; no force-kill counts as success' }
  $process.Refresh()
  if ($process.ExitCode -ne 0) { throw "Native exit code: $($process.ExitCode)" }
}
Push-Location $projectRoot
try {
  if ($MarkdownImport -or $Resources) {
    if ((Run-Node @('scripts/markdown-t7-smoke.mjs', '--prepare', $evidencePath) (Join-Path $evidencePath 'prepare-files.log')) -ne 0) { throw 'Preparing actual Markdown fixtures failed' }
    $env:MOSAICMIND_MARKDOWN_PICK_FIXTURE = Join-Path $evidencePath 'native-selection.json'
  }
  if ($Resources) {
    if ((Run-Node @('scripts/markdown-t8-smoke.mjs', '--prepare', $evidencePath) (Join-Path $evidencePath 'prepare-resources.log')) -ne 0) { throw 'Preparing actual resource fixtures failed' }
    $env:MOSAICMIND_RESOURCE_PICK_FIXTURE = Join-Path $evidencePath 'native-resource-selection.json'
    $env:MOSAICMIND_RESOURCE_SAVE_FIXTURE = Join-Path $evidencePath 'native-resource-save.json'
  }
  if ($Export) { $env:MOSAICMIND_EXPORT_SAVE_FIXTURE = Join-Path $evidencePath 'native-export-save.json' }
  if ((Run-Node @('node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle', '--config', $configPath) (Join-Path $evidencePath 'build.log')) -ne 0) { throw 'Isolated Release build failed' }
  $exe = Get-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe'
  if ($Preview -or $Interactions -or $Organization -or $MarkdownImport -or $Resources) {
    $copyDirectory = Join-Path $projectRoot $(if ($Export) { 'src-tauri/target/markdown-t9-smoke' } elseif ($Resources) { 'src-tauri/target/markdown-t8-smoke' } elseif ($MarkdownImport) { 'src-tauri/target/markdown-t7-smoke' } elseif ($Organization) { 'src-tauri/target/markdown-t6-smoke' } elseif ($Interactions) { 'src-tauri/target/markdown-t5-smoke' } else { 'src-tauri/target/markdown-t4-smoke' })
    New-Item -ItemType Directory -Force $copyDirectory | Out-Null
    $smokeExecutable = Join-Path $copyDirectory 'mosaicmind.exe'
    Copy-Item -LiteralPath $exe.FullName -Destination $smokeExecutable
    $exe = Get-Item -LiteralPath $smokeExecutable
  }
  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $exe.FullName).Hash
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
  $session = Start-SmokeApp
  if ((Run-Node (@('scripts/markdown-t12-regression.mjs', $evidencePath, $appId, 'edit', "$CdpPort") + $previewArguments) (Join-Path $evidencePath 'edit.log')) -ne 0) { throw 'Release edit phase failed; see edit.log and edit-results.json' }
  Close-SmokeApp $session
  $session = $null
  $session = Start-SmokeApp
  if ((Run-Node (@('scripts/markdown-t12-regression.mjs', $evidencePath, $appId, 'restart', "$CdpPort") + $previewArguments) (Join-Path $evidencePath 'restart.log')) -ne 0) { throw 'Release restart phase failed; see restart.log and restart-results.json' }
  Close-SmokeApp $session
  $session = $null
  [ordered]@{ appId = $appId; executable = $exe.FullName; sha256 = $hash; processes = $processes; normalClose = $true; processRestart = $true; realIME = 'pending'; databaseDirectory = (Join-Path $env:APPDATA $appId) } | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8 -LiteralPath (Join-Path $evidencePath 'process-evidence.json')
  Write-Output "Isolated Release smoke completed: $evidencePath"
} finally {
  if ($session -and -not $session.HasExited) {
    if ($MarkdownImport -or $Resources) { Run-Node @('scripts/cleanup-markdown-smoke.mjs', "$CdpPort", $appId) (Join-Path $evidencePath 'failed-attempt-cleanup.log') | Out-Null }
    Assert-SmokeIdentity $session
    $session.CloseMainWindow() | Out-Null
    if(-not $session.WaitForExit(20000)){
      $actual=Get-Process -Id $session.Id -ErrorAction SilentlyContinue
      $verified=$false
      foreach($identityName in @('edit-identity.json','restart-identity.json')){ $identityFile=Join-Path $evidencePath $identityName; if(Test-Path -LiteralPath $identityFile){ $identity=Get-Content $identityFile -Raw|ConvertFrom-Json; if($identity.appId -eq $appId -and $identity.pid -eq $session.Id -and $identity.database -eq (Join-Path $env:APPDATA "$appId/mosaicmind.db")){ $verified=$true } } }
      if($actual -and $actual.Path -eq $smokeExecutable -and $actual.StartTime -eq $session.StartTime -and $verified){Stop-Process -Id $session.Id -Force;$session.WaitForExit(20000) | Out-Null}
    }
  }
  $processes | ConvertTo-Json -Depth 4 | Set-Content -Encoding utf8 (Join-Path $evidencePath 'attempt-processes.json')
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $previousArguments
  $env:MOSAICMIND_SMOKE_PID = $previousSmokePid
  $env:MOSAICMIND_SMOKE_EXECUTABLE = $previousSmokeExecutable
  $env:MOSAICMIND_SMOKE_STARTED_AT = $previousSmokeStartedAt
  $env:MOSAICMIND_MARKDOWN_PICK_FIXTURE = $previousMarkdownFixture
  $env:MOSAICMIND_RESOURCE_PICK_FIXTURE = $previousResourceFixture
  $env:MOSAICMIND_RESOURCE_SAVE_FIXTURE = $previousResourceSaveFixture
  $env:MOSAICMIND_EXPORT_SAVE_FIXTURE = $previousExportFixture
  $restoreExit = Run-Node @('node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle') (Join-Path $evidencePath 'restore-default-release.log')
  @{ exitCode = $restoreExit; identifier = 'com.mosaicmind.desktop' } | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath 'restore-default-result.json')
  Pop-Location
  if ($restoreExit -ne 0) { throw 'Restoring default Release output failed; see restore-default-release.log' }
}
