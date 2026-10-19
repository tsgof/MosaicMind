param([switch]$SkipPerformance,[ValidatePattern('^[A-Za-z0-9-]+$')][string]$Attempt='1')
$ErrorActionPreference='Stop'
$projectRoot=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$evidence='docs/audit/markdown-t14-20261019'
New-Item -ItemType Directory -Force -Path (Join-Path $projectRoot $evidence) | Out-Null
$resultSuffix=if($Attempt -eq '1'){''}else{"-$Attempt"}
$expectedDirectories=@("editing-release-$Attempt","t10-crash-$Attempt","t11-history-$Attempt","t12-backup-$Attempt")
if(-not $SkipPerformance){$expectedDirectories+="candidate-performance-$Attempt"}
foreach($name in $expectedDirectories){if(Test-Path -LiteralPath (Join-Path $projectRoot "$evidence/$name")){throw "Fresh evidence required; existing $name will not be overwritten"}}
$results=[System.Collections.Generic.List[object]]::new()
function Run([string]$Name,[string]$Exe,[string[]]$Arguments){
 $started=Get-Date
 $prior=$ErrorActionPreference;$ErrorActionPreference='Continue'
 & $Exe @Arguments *> (Join-Path $evidence "$Name$resultSuffix-runner.log")
 $code=$LASTEXITCODE;$ErrorActionPreference=$prior
 $results.Add(@{name=$Name;exitCode=$code;startedAt=$started.ToString('o');finishedAt=(Get-Date).ToString('o')})
 $results|ConvertTo-Json|Set-Content -Encoding utf8 (Join-Path $evidence "desktop-run-results$resultSuffix.json")
 Write-Output "$Name exit $code"
 if($code -ne 0){throw "T14 regression failed: $Name; preserve failed evidence before rerun"}
}
Push-Location $projectRoot
try{
 Run 'editing-resources-export' 'powershell' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/run-markdown-t12-regression.ps1','-EvidenceDirectory',"$evidence/editing-release-$Attempt",'-CdpPort','19814','-Export')
 Run 'editing-physical' 'node' @('scripts/check-markdown-t9-database.mjs',"$evidence/editing-release-$Attempt")
 Run 't10-crash' 'powershell' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/run-markdown-t10-recovery.ps1','-EvidenceDirectory',"$evidence/t10-crash-$Attempt",'-CdpPort','19815','-ExpectedMigration','15')
 Run 't11-history' 'powershell' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/run-markdown-t11-history.ps1','-EvidenceDirectory',"$evidence/t11-history-$Attempt",'-CdpPort','19816','-ExpectedMigration','15')
 Run 't12-backup' 'powershell' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/run-markdown-t12-ui.ps1','-EvidenceDirectory',"$evidence/t12-backup-$Attempt",'-CdpPort','19817')
 if(-not $SkipPerformance){Run 'performance' 'powershell' @('-NoProfile','-ExecutionPolicy','Bypass','-File','scripts/run-markdown-t14-performance.ps1','-Phase',"candidate-performance-$Attempt",'-CdpPort','19818','-SoakMinutes','1')}
}finally{Pop-Location}
