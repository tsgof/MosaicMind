param([int]$CdpPort = 19893, [ValidateSet('chart', 'table-scatter', 'table-matrix', 'table-map', 'images', 'images-replace', 'images-crop', 'images-decoration', 'selection', 'tasks', 'sort', 'paste', 'heading-numbers', 'table-actions', 'table-move', 'paste-switch', 'source-search', 'shortcuts', 'table-size', 'table-cell', 'complex-tables', 'list-text', 'code-language', 'code-body', 'code-theme', 'mermaid-tabs', 'formula-copy', 'formula-template', 'pinyin', 'half-width', 'history-diff', 'mobile-preview', 'writing-assist', 'typewriter', 'disclosures', 'tabs-insert', 'inline-media', 'video-cover-portability')][string]$Scenario = 'chart', [switch]$DisposableClipboardSession)
$ErrorActionPreference = 'Stop'
if ($Scenario -eq 'formula-copy' -and !$DisposableClipboardSession) { throw 'Formula copy requires a disposable Windows session with an isolated OS clipboard.' }
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp = Get-Date -Format yyyyMMddHHmmss
$appId = "com.mosaicmind.releasesmoke.appearance$stamp"
if ($Scenario -eq 'video-cover-portability') { $appId = "com.mosaicmind.releasesmoke.markdown20261018.t12.videocover$stamp" }
if ($Scenario -eq 'shortcuts') { $appId = "com.mosaicmind.releasesmoke.markdown20261018.t12.shortcuts$stamp" }
$out = Join-Path $root "docs/audit/cherry-$Scenario-desktop-$stamp"
if (Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)) { throw 'Fresh synthetic storage required' }
if (Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue) { throw 'CDP port already in use' }
New-Item -ItemType Directory -Path $out | Out-Null
$config = Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config, (@{ identifier = $appId; productName = "MosaicMind $Scenario Acceptance" } | ConvertTo-Json))
$prior = [Environment]::GetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','Process')
$fixtureVariables = 'MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE','MOSAICMIND_RESOURCE_PICK_FIXTURE'
$priorFixtures = @{}
foreach ($name in $fixtureVariables) { $priorFixtures[$name] = [Environment]::GetEnvironmentVariable($name,'Process') }
function Invoke-LoggedNode($Log, [string[]]$Arguments) {
    $ErrorActionPreference = 'Continue'
    & node @Arguments *> (Join-Path $out $Log)
    if ($LASTEXITCODE -ne 0) { throw "Native check failed; see $out/$Log" }
}
Push-Location $root
try {
    Invoke-LoggedNode 'build.log' @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config)
    $exe = Join-Path $out "MosaicMind-$Scenario.exe"
    Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $exe
    if (-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)) { throw 'Independent EXE identity missing' }
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
    if ($Scenario -eq 'shortcuts') {
        $resource = Join-Path $out 'shortcut-fixture.txt'
        [IO.File]::WriteAllText($resource, 'Synthetic shortcut attachment')
        $env:MOSAICMIND_RESOURCE_PICK_FIXTURE = Join-Path $out 'shortcut-resource-pick.json'
        [IO.File]::WriteAllText($env:MOSAICMIND_RESOURCE_PICK_FIXTURE, (ConvertTo-Json -InputObject @($resource) -Compress))
    }
    if ($Scenario -eq 'video-cover-portability') {
        $env:MOSAICMIND_BACKUP_PICK_FIXTURE = Join-Path $out 'backup-pick.json'
        $env:MOSAICMIND_EXPORT_SAVE_FIXTURE = Join-Path $out 'export-pick.json'
    }
    $check = if ($Scenario -in @('images','images-replace','images-crop','images-decoration')) { 'scripts/check-markdown-images-desktop.mjs' } elseif ($Scenario -in @('inline-media','video-cover-portability')) { 'scripts/check-markdown-media-desktop.mjs' } else { 'scripts/check-markdown-tables-desktop.mjs' }
    foreach ($phase in @($Scenario,'restart')) {
        $process = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
        $manifest = Join-Path $out "manifest-$phase.json"
        @{ out = $out; appId = $appId; pid = $process.Id; executable = $exe; startedAt = $process.StartTime.ToString('o'); port = $CdpPort } |
          ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding utf8
        Start-Sleep -Seconds 3
        try {
            Invoke-LoggedNode "$phase.log" @($check,$manifest,$phase)
        } finally {
            # Verifies process and storage identity and waits for a durable draft; never force exits.
            Invoke-LoggedNode "close-$phase.log" @('scripts/close-appearance-desktop.mjs',$manifest)
        }
    }
    Write-Output $out
} finally {
    [Environment]::SetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',$prior,'Process')
    foreach ($name in $fixtureVariables) { [Environment]::SetEnvironmentVariable($name,$priorFixtures[$name],'Process') }
    Pop-Location
}
