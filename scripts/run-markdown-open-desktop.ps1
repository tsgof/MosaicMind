param([int]$CdpPort = 19895, [switch]$External)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp = Get-Date -Format yyyyMMddHHmmss
$appId = "com.mosaicmind.releasesmoke.appearance$stamp"
$scenario = if ($External) { 'external-md' } else { 'markdown-open' }
$out = Join-Path $root "docs/audit/$scenario-desktop-$stamp"
if (Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)) { throw 'Fresh synthetic storage required' }
if (Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue) { throw 'CDP port already in use' }
New-Item -ItemType Directory -Path $out | Out-Null
$config = Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config, (@{ identifier = $appId; productName = "MosaicMind Markdown Open $stamp" } | ConvertTo-Json))
$fixtureName = if ($External) { ([string][char]0x539F + [char]0x6587 + [char]0x4EF6 + ', with spaces.md') } else { 'cold unicode file.md' }
$fixture = Join-Path $out $fixtureName
[IO.File]::WriteAllText($fixture, "# Cold association`r`n`r`nTail  `r`n", [Text.UTF8Encoding]::new($true))
$prior = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
function Invoke-LoggedNode($Log, [string[]]$Arguments) {
    $ErrorActionPreference = 'Continue'
    & node @Arguments *> (Join-Path $out $Log)
    if ($LASTEXITCODE -ne 0) { throw "Desktop check failed; see $out/$Log" }
}
Push-Location $root
try {
    $bundle = if ($External) { @('--no-bundle') } else { @('--bundles','nsis') }
    Invoke-LoggedNode 'build.log' (@('node_modules/@tauri-apps/cli/tauri.js','build') + $bundle + @('--config',$config))
    $script = if ($External) { 'scripts/check-external-md-desktop.mjs' } else { 'scripts/check-markdown-open-desktop.mjs' }
    $exe = Join-Path $out 'MosaicMind-markdown-open.exe'
    Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $exe
    if (-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)) { throw 'Independent EXE identity missing' }
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = "--remote-debugging-port=$CdpPort"
    foreach ($phase in @('cold','restart')) {
        $start = @{ FilePath = $exe; WorkingDirectory = $root; WindowStyle = 'Hidden'; PassThru = $true }
        if ($phase -eq 'cold') { $start.ArgumentList = @('--open-markdown', ('"' + $fixture + '"')) }
        $process = Start-Process @start
        $manifest = Join-Path $out "manifest-$phase.json"
        @{ out = $out; appId = $appId; pid = $process.Id; executable = $exe; startedAt = $process.StartTime.ToString('o'); port = $CdpPort; fixture = $fixture } |
          ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding utf8
        Start-Sleep -Seconds 3
        try { Invoke-LoggedNode "$phase.log" @($script,$manifest,$phase) }
        finally {
            $closeArgs = @('scripts/close-appearance-desktop.mjs',$manifest)
            if ($External) { $closeArgs += '--external-markdown' }
            Invoke-LoggedNode "close-$phase.log" $closeArgs
        }
    }
    Write-Output $out
} finally {
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $prior
    Pop-Location
}
