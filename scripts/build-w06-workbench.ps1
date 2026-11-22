$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$id = 'com.mosaicmind.w06workbench'
$out = [IO.Path]::GetFullPath((Join-Path (Get-Location) ('docs/audit/w06-workbench-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))))
New-Item -ItemType Directory -Path $out | Out-Null
$dist = Join-Path $out 'dist'
$frontendDist = '../docs/audit/' + (Split-Path $out -Leaf) + '/dist'
$config = @{ identifier = $id; productName = 'MosaicMind W06 Test'; build = @{ beforeBuildCommand = ''; frontendDist = $frontendDist }; app = @{windows = @(@{label='main';title='MosaicMind W06 Test';width=1280;height=820;minWidth=760;minHeight=560})}; bundle = @{active=$false} }
$override = Join-Path $out 'tauri-w06.json'
[IO.File]::WriteAllText($override, ($config | ConvertTo-Json -Depth 6))
npm.cmd run build -- "--outDir=$dist"
if ($LASTEXITCODE) { throw 'W06 frontend build failed' }
# Use a separate output namespace: never write to or launch the release EXE.
$target = [IO.Path]::GetFullPath((Join-Path (Get-Location) 'src-tauri/target/w06-workbench'))
$candidate = Join-Path $out 'MosaicMind-W06-Test.exe'
$previousTarget = $env:CARGO_TARGET_DIR
try {
  $env:CARGO_TARGET_DIR = $target
  node node_modules/@tauri-apps/cli/tauri.js build --no-bundle --config $override
  if ($LASTEXITCODE) { throw 'W06 native build failed' }
  Copy-Item -LiteralPath (Join-Path $target 'release/mosaicmind.exe') -Destination $candidate
} finally {
  $env:CARGO_TARGET_DIR = $previousTarget
}
[pscustomobject]@{executable=$candidate;identifier=$id;sha256=(Get-FileHash -LiteralPath $candidate).Hash} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $out 'candidate.json')
Get-Content -LiteralPath (Join-Path $out 'candidate.json')
