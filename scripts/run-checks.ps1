param([switch]$Full)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$out = Join-Path $root ('docs/audit/checks-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $out | Out-Null
$checks = @(
    @{ name = 'writing-actions'; command = 'node'; arguments = @('scripts/check-writing-actions.mjs') },
    @{ name = 'mcp-capabilities'; command = 'python'; arguments = @('scripts/mcp-capabilities.py', '--check') },
    @{ name = 'typecheck'; command = 'npm.cmd'; arguments = @('run', 'typecheck') },
    @{ name = 'lint'; command = 'npm.cmd'; arguments = @('run', 'lint') },
    @{ name = 'test'; command = 'npm.cmd'; arguments = @('test') },
    @{ name = 'integration'; command = 'npm.cmd'; arguments = @('run', 'test:integration') },
    @{ name = 'build'; command = 'npm.cmd'; arguments = @('run', 'build') },
    @{ name = 'worker'; command = 'node'; arguments = @('scripts/check-markdown-worker.mjs') },
    @{ name = 'mindmap-worker'; command = 'node'; arguments = @('scripts/check-mindmap-worker.mjs') }
)
if ($Full) {
    $checks += @{ name = 'cargo'; command = 'cargo'; arguments = @('test', '--manifest-path', 'src-tauri/Cargo.toml', '--lib') }
    $checks += @{ name = 'release'; command = 'node'; arguments = @('node_modules/@tauri-apps/cli/tauri.js', 'build', '--no-bundle') }
}
$results = @()
Push-Location $root
try {
    foreach ($check in $checks) {
        $started = Get-Date
        $log = Join-Path $out ($check.name + '.log')
        $arguments = $check.arguments
        $code = 1
        $priorPreference = $ErrorActionPreference
        $priorTemp = $env:TEMP
        $priorTmp = $env:TMP
        try {
            if ($check.name -eq 'cargo') {
                $nativeTemp = Join-Path $out 'native-temp'
                New-Item -ItemType Directory -Path $nativeTemp | Out-Null
                $env:TEMP = $nativeTemp
                $env:TMP = $nativeTemp
            }
            $ErrorActionPreference = 'Continue'
            & $check.command @arguments *> $log
            $code = $LASTEXITCODE
        } catch {
            $_ | Out-File -LiteralPath $log -Append
        } finally {
            $ErrorActionPreference = $priorPreference
            $env:TEMP = $priorTemp
            $env:TMP = $priorTmp
        }
        $results += @{ name = $check.name; exitCode = $code; startedAt = $started.ToString('o'); finishedAt = (Get-Date).ToString('o'); log = $log }
        $results | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $out 'results.json') -Encoding UTF8
        Write-Output ($check.name + ': exit ' + $code)
    }
    Write-Output ('Evidence: ' + $out)
    if (@($results | Where-Object { $_.exitCode -ne 0 }).Count) { exit 1 }
} finally { Pop-Location }
