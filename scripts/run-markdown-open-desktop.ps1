param([int]$CdpPort = 19895)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$stamp = Get-Date -Format yyyyMMddHHmmss
$appId = "com.mosaicmind.releasesmoke.appearance$stamp"
$out = Join-Path $root "docs/audit/markdown-open-desktop-$stamp"
if (Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)) { throw 'Fresh synthetic storage required' }
if (Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue) { throw 'CDP port already in use' }
New-Item -ItemType Directory -Path $out | Out-Null
$config = Join-Path $out 'tauri.json'
[IO.File]::WriteAllText($config, (@{ identifier = $appId; productName = "MosaicMind Markdown Open $stamp" } | ConvertTo-Json))
$fixture = Join-Path $out 'cold unicode file.md'
[IO.File]::WriteAllText($fixture, "# Cold association`r`n`r`nTail  `r`n", [Text.UTF8Encoding]::new($true))
$prior = $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS
function Invoke-LoggedNode($Log, [string[]]$Arguments) {
    $ErrorActionPreference = 'Continue'
    & node @Arguments *> (Join-Path $out $Log)
    if ($LASTEXITCODE -ne 0) { throw "Desktop check failed; see $out/$Log" }
}
Push-Location $root
try {
    Invoke-LoggedNode 'build.log' @('node_modules/@tauri-apps/cli/tauri.js','build','--bundles','nsis','--config',$config)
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
        try { Invoke-LoggedNode "$phase.log" @('scripts/check-markdown-open-desktop.mjs',$manifest,$phase) }
        finally { Invoke-LoggedNode "close-$phase.log" @('scripts/close-appearance-desktop.mjs',$manifest) }
    }
    Write-Output $out
} finally {
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $prior
    Pop-Location
}
