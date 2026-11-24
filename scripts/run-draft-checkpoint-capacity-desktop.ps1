param([int]$CdpPort = 19981, [string]$CargoTargetDirectory = 'src-tauri/target/checkpoint-capacity-build')
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp = Get-Date -Format yyyyMMddHHmmss
$appId = "com.mosaicmind.releasesmoke.appearance$stamp"
$out = Join-Path $root "docs/audit/draft-checkpoint-capacity-$stamp"
$target = [IO.Path]::GetFullPath((Join-Path $root $CargoTargetDirectory))
$standard = Join-Path $root 'src-tauri/target'
if (-not $target.StartsWith("$standard\", [StringComparison]::OrdinalIgnoreCase) -or
    $target -eq (Join-Path $standard 'release') -or $target -eq (Join-Path $standard 'debug')) { throw 'Use a separate Cargo target directory under src-tauri/target' }
$buildExe = Join-Path $target 'release/mosaicmind.exe'
if (Get-Process mosaicmind -ErrorAction SilentlyContinue | Where-Object Path -eq $buildExe) { throw 'Build executable is running' }
if (Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)) { throw 'Fresh synthetic storage required' }
if (Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue) { throw 'CDP port already in use' }
New-Item -ItemType Directory -Path $out | Out-Null
$config = Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config, (@{ identifier = $appId; productName = "MosaicMind Checkpoint Capacity $stamp" } | ConvertTo-Json))
$priorTarget = $env:CARGO_TARGET_DIR
$priorBrowser = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
function Invoke-LoggedNode($log, [string[]]$arguments) {
    $ErrorActionPreference = 'Continue'
    & node @arguments *> (Join-Path $out $log)
    if ($LASTEXITCODE -ne 0) { throw "Check failed: $out/$log" }
}
Push-Location $root
try {
    $env:CARGO_TARGET_DIR = $target
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
    Invoke-LoggedNode 'build.log' @('node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle', '--config', $config)
    $exe = Join-Path $out 'MosaicMind-checkpoint-capacity.exe'
    Copy-Item -LiteralPath $buildExe -Destination $exe
    if (-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)) { throw 'Independent EXE identity missing' }
    foreach ($phase in @('capacity', 'restart')) {
        $process = Start-Process -FilePath $exe -WorkingDirectory $root -WindowStyle Hidden -PassThru
        $manifest = Join-Path $out "manifest-$phase.json"
        @{ out = $out; appId = $appId; pid = $process.Id; executable = $exe; startedAt = $process.StartTime.ToString('o'); port = $CdpPort } |
            ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding utf8
        Start-Sleep -Seconds 3
        try { Invoke-LoggedNode "$phase.log" @('scripts/check-draft-checkpoint-capacity-desktop.mjs', $manifest, $phase) }
        finally { Invoke-LoggedNode "close-$phase.log" @('scripts/close-appearance-desktop.mjs', $manifest) }
    }
    Write-Output $out
} finally {
    $env:CARGO_TARGET_DIR = $priorTarget
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $priorBrowser
    Pop-Location
}
