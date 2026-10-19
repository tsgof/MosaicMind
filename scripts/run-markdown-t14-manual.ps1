param([string]$Attempt='manual-session-1',[int]$CdpPort=19823)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$out=Join-Path $root "docs/audit/markdown-t14-20261019/$Attempt"
if(Test-Path -LiteralPath $out){throw 'Fresh manual evidence directory required'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'Manual port occupied'}
$appId='com.mosaicmind.releasesmoke.markdown20261017.t9.run'+(Get-Date -Format yyyyMMddHHmmss)
if(Test-Path -LiteralPath (Join-Path $env:APPDATA $appId)){throw 'Fresh isolated private root required'}
New-Item -ItemType Directory -Path $out|Out-Null
$variables=@('WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS','MOSAICMIND_MARKDOWN_PICK_FIXTURE','MOSAICMIND_RESOURCE_PICK_FIXTURE','MOSAICMIND_RESOURCE_SAVE_FIXTURE','MOSAICMIND_EXPORT_SAVE_FIXTURE','MOSAICMIND_DRAFT_FAULT_FILE','MOSAICMIND_HISTORY_FAULT_FILE','MOSAICMIND_BACKUP_PICK_FIXTURE','MOSAICMIND_BACKUP_FAULT_FILE')
$previous=@{};foreach($name in $variables){$previous[$name]=[Environment]::GetEnvironmentVariable($name,'Process');[Environment]::SetEnvironmentVariable($name,$null,'Process')}
function Run-NodeManual([string[]]$Arguments,[string]$Log){$prior=$ErrorActionPreference;$ErrorActionPreference='Continue';& node @Arguments *> $Log;$code=$LASTEXITCODE;$ErrorActionPreference=$prior;if($code -ne 0){throw "Manual harness failed: $Log"}}
$process=$null
Push-Location $root
try{
 $config=Join-Path $out 'tauri-manual.json';[IO.File]::WriteAllText($config,(@{identifier=$appId;productName='MosaicMind T14 Manual'}|ConvertTo-Json),[Text.UTF8Encoding]::new($false))
 Run-NodeManual @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle','--config',$config) (Join-Path $out 'build.log')
 $dir=Join-Path $root ('src-tauri/target/markdown-t14-manual-'+(Get-Date -Format yyyyMMddHHmmss));New-Item -ItemType Directory -Path $dir|Out-Null
 $exe=Join-Path $dir 'mosaicmind.exe';Copy-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe' -Destination $exe
 if(-not [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($exe)).Contains($appId)){throw 'Manual EXE identity mismatch'}
 $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$CdpPort"
 # This script is explicitly for a human-controlled visible test window.
 $process=Start-Process -FilePath $exe -WorkingDirectory $root -PassThru
 $started=$process.StartTime
 @{pid=$process.Id;startedAt=$started.ToString('o');executable=$exe;appId=$appId;sha256=(Get-FileHash -LiteralPath $exe -Algorithm SHA256).Hash;manualAcceptanceCompleted=$false}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'process.json') -Encoding UTF8
 Run-NodeManual @('scripts/markdown-t14-manual-identity.mjs',$out,$appId,"$CdpPort","$($process.Id)") (Join-Path $out 'identity.log')
 Write-Output "Verified independent manual window: $appId / PID $($process.Id). Read identity.json and manual-acceptance.md before test writes."
 Read-Host 'Complete the manual test, close only the verified test window normally, then press Enter'|Out-Null
 if(-not $process.HasExited){throw 'Manual test window is still open; do not mark manual acceptance complete'}
 @{normalClose=($process.ExitCode -eq 0);exitCode=$process.ExitCode;at=(Get-Date).ToString('o');manualAcceptanceCompleted=$false;note='Human must attach scenario results; closing a window does not pass the matrix.'}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'manual-session-result.json') -Encoding UTF8
}finally{
 if($process -and -not $process.HasExited){$actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue;if($actual -and $actual.Path -eq $exe -and $actual.StartTime -eq $started){if(-not $process.CloseMainWindow() -or -not $process.WaitForExit(30000)){throw 'Manual test still open; finish close protection in that exact test window before restoring build'}}}
 foreach($name in $variables){[Environment]::SetEnvironmentVariable($name,$previous[$name],'Process')}
 Run-NodeManual @('node_modules/@tauri-apps/cli/tauri.js','build','--no-bundle') (Join-Path $out 'restore-default-release.log')
 Pop-Location
}
