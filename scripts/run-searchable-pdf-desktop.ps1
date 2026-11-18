param([int]$CdpPort = 19896, [string]$ExistingBuild)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$audit = Join-Path $root 'docs/audit'
if (Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue) { throw 'CDP port already in use' }
Push-Location $root
$prior = [Environment]::GetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','Process')
$priorFixture = [Environment]::GetEnvironmentVariable('MOSAICMIND_MAP_EXPORT_FIXTURE','Process')
function Invoke-LoggedNode($Log, [string[]]$Arguments) {
    $ErrorActionPreference = 'Continue'
    & node @Arguments *> (Join-Path $out $Log)
    if ($LASTEXITCODE -ne 0) { throw "Native check failed; see $out/$Log" }
}
try {
    if ($ExistingBuild) {
        $out = (Resolve-Path -LiteralPath $ExistingBuild).Path
        if (-not $out.StartsWith($audit+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)) { throw 'Expected isolated audit directory' }
        $appId = (Get-Content -LiteralPath (Join-Path $out 'tauri.json') -Raw | ConvertFrom-Json).identifier
    } else {
        $stamp = Get-Date -Format yyyyMMddHHmmss
        $appId = "com.mosaicmind.releasesmoke.markdown20261018.t12.pdf$stamp"
        $out = Join-Path $audit "searchable-pdf-$stamp"
        New-Item -ItemType Directory -Path $out | Out-Null
        $config = Join-Path $out 'tauri.json'
        [IO.File]::WriteAllText($config, (@{ identifier = $appId; productName = 'MosaicMind PDF Acceptance' } | ConvertTo-Json))
        Invoke-LoggedNode 'build.log' @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config)
        Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination (Join-Path $out 'MosaicMind-PDF.exe')
    }
    if ($appId -notmatch '^com\.mosaicmind\.releasesmoke\.markdown20261018\.t12\.pdf\d+$') { throw 'Independent PDF-test appId required' }
    if (Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)) { throw 'Fresh synthetic storage required' }
    $exe = Join-Path $out 'MosaicMind-PDF.exe'
    if (-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)) { throw 'Independent EXE identity missing' }
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
    [Environment]::SetEnvironmentVariable('MOSAICMIND_MAP_EXPORT_FIXTURE',$null,'Process')
    $process = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
    $manifest = Join-Path $out 'manifest.json'
    @{ out = $out; appId = $appId; pid = $process.Id; executable = $exe; startedAt = $process.StartTime.ToString('o'); port = $CdpPort } |
      ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding utf8
    Start-Sleep -Seconds 3
    try {
        Invoke-LoggedNode 'desktop.log' @('scripts/check-searchable-pdf-desktop.mjs',$manifest)
    } finally {
        # Verifies exact process and storage identity, then waits for durable drafts and a graceful close.
        Invoke-LoggedNode 'close.log' @('scripts/close-appearance-desktop.mjs',$manifest)
    }
    python -X utf8 scripts/check-searchable-pdf.py (Join-Path $out 'searchable.pdf')
    if ($LASTEXITCODE -ne 0) { throw "PDF verification failed: $out" }
    Write-Output $out
} finally {
    [Environment]::SetEnvironmentVariable('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS',$prior,'Process')
    [Environment]::SetEnvironmentVariable('MOSAICMIND_MAP_EXPORT_FIXTURE',$priorFixture,'Process')
    Pop-Location
}
