param([switch]$PortableSvg, [switch]$ExternalVideo)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$id = if ($ExternalVideo) { 'com.mosaicmind.remotevideo' + $stamp.Replace('-', '') } elseif ($PortableSvg) { 'com.mosaicmind.r04svg' + $stamp.Replace('-', '') } else { 'com.mosaicmind.r04native' }
$out = Join-Path $root ('docs/audit/r04-native-' + $stamp)
New-Item -ItemType Directory -Path $out | Out-Null
$dist = Join-Path $out 'dist'
$override = Join-Path $out 'tauri-r04.json'
$config = @{
    identifier = $id; productName = 'MosaicMind R04 Native'
    build = @{ beforeBuildCommand = ''; frontendDist = '../docs/audit/' + (Split-Path $out -Leaf) + '/dist' }
    app = @{ windows = @(@{ label = 'main'; title = 'MosaicMind R04 Native'; width = 1280; height = 820; minWidth = 760; minHeight = 560 }) }
    bundle = @{ active = $false }
}
[IO.File]::WriteAllText($override, ($config | ConvertTo-Json -Depth 6))
# Reuse the existing workbench build cache, never overwrite the official release EXE.
$target = Join-Path $root 'src-tauri/target/w06-workbench'
$previousTarget = $env:CARGO_TARGET_DIR
$candidate = Join-Path $out 'MosaicMind-R04-Test.exe'
Push-Location $root
try {
    npm.cmd run build -- "--outDir=$dist"
    if ($LASTEXITCODE) { throw 'Isolated frontend build failed' }
    $env:CARGO_TARGET_DIR = $target
    node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config $override
    if ($LASTEXITCODE) { throw 'Isolated native build failed' }
    Copy-Item -LiteralPath (Join-Path $target 'release/mosaicmind.exe') -Destination $candidate
    [pscustomobject]@{ executable = $candidate; identifier = $id; sha256 = (Get-FileHash -LiteralPath $candidate).Hash } |
        ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out 'candidate.json') -Encoding utf8
    Get-Content -LiteralPath (Join-Path $out 'candidate.json')
} finally {
    $env:CARGO_TARGET_DIR = $previousTarget
    Pop-Location
}
