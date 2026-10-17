param([string]$Phase = 'final')
$ErrorActionPreference = 'Continue'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidencePath = Join-Path $projectRoot 'docs/audit/markdown-t7-20261017'
New-Item -ItemType Directory -Force $evidencePath | Out-Null
$checks = @(
  @{ name = 'typecheck'; executable = 'npm.cmd'; arguments = @('run', 'typecheck') },
  @{ name = 'lint'; executable = 'npm.cmd'; arguments = @('run', 'lint') },
  @{ name = 'test'; executable = 'npm.cmd'; arguments = @('test') },
  @{ name = 'integration'; executable = 'npm.cmd'; arguments = @('run', 'test:integration') },
  @{ name = 'build'; executable = 'npm.cmd'; arguments = @('run', 'build') },
  @{ name = 'cargo'; executable = 'cargo'; arguments = @('test', '--manifest-path', 'src-tauri/Cargo.toml', '--lib') },
  @{ name = 'release'; executable = 'node'; arguments = @('node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle') },
  @{ name = 'worker'; executable = 'node'; arguments = @('scripts/check-markdown-worker.mjs') }
)
$results = @()
Push-Location $projectRoot
try {
  foreach ($check in $checks) {
    $started = Get-Date
    & $check.executable @($check.arguments) *> (Join-Path $evidencePath "$Phase-$($check.name).log")
    $exitCode = $LASTEXITCODE
    $results += [ordered]@{ name = $check.name; exitCode = $exitCode; seconds = ((Get-Date) - $started).TotalSeconds }
    Write-Output "$Phase $($check.name): exit $exitCode"
    $results | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $evidencePath "$Phase-results.json")
  }
} finally { Pop-Location }
if (@($results | Where-Object { $_.exitCode -ne 0 }).Count) { exit 1 }


