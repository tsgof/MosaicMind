param([Parameter(Mandatory=$true)][string]$Round,[string]$PreviousAttempt='healthy-two',[string]$Attempt='open-failure',[int]$Port=19862)
$ErrorActionPreference='Stop'
$runner=Join-Path $PSScriptRoot 'd02-process.ps1'
& $runner -Action Absent -Round $Round -Attempt $PreviousAttempt -Port $Port
$root=(Resolve-Path -LiteralPath $Round).Path
$m=Get-Content (Join-Path $root 'candidate.json') -Raw|ConvertFrom-Json
$dir=Join-Path $root $Attempt
if($Attempt -notmatch '^[a-z0-9-]+$' -or (Test-Path $dir)){throw 'Fresh safe fault attempt required'}
if($m.database -ne (Join-Path $m.storage 'mosaicmind.db') -or -not (Test-Path $m.database -PathType Leaf)){throw 'Existing synthetic database required'}
$before=(Get-FileHash $m.database).Hash
$lock=$null
try {
  # No SQL or bytes are modified; this OS handle prevents the candidate opening its own synthetic DB.
  $lock=[IO.File]::Open($m.database,'Open','Read','None')
  $control=Get-Process -Id $PID
  @{injection='FileStream Read / FileShare.None';database=$m.database;databaseSha256=$before;appId=$m.appId;candidateExe=$m.executable;candidateSha256=(Get-FileHash $m.executable).Hash;lockOwnerPid=$PID;lockOwnerExe=$control.Path;lockOwnerStartTime=$control.StartTime.ToUniversalTime().ToString('o');time=(Get-Date).ToString('o')}|ConvertTo-Json|Set-Content (Join-Path $root ($Attempt+'-lock.json')) -Encoding utf8
  & $runner -Action Launch -Round $root -Attempt $Attempt -Port $Port
  $i=Get-Content (Join-Path $dir 'identity.json') -Raw|ConvertFrom-Json
  $p=Get-Process -Id $i.pid -ErrorAction SilentlyContinue
  if($p){
    if($p.Path -ne $m.executable -or $p.StartTime.ToUniversalTime().ToString('o') -ne $i.startedAt){throw 'Fault candidate identity changed'}
    if(-not $p.WaitForExit(20000)){throw 'Fault candidate did not exit; no blind termination'}
  }
} finally {
  if($lock){$lock.Dispose()}
  @{releasedAt=(Get-Date).ToString('o');databaseSha256After=(Get-FileHash $m.database).Hash;unchanged=((Get-FileHash $m.database).Hash -eq $before)}|ConvertTo-Json|Set-Content (Join-Path $root ($Attempt+'-lock-release.json')) -Encoding utf8
}
& $runner -Action Absent -Round $root -Attempt $Attempt -Port $Port
$stages=@(Get-Content (Join-Path $dir 'native.jsonl')|ForEach-Object {$_|ConvertFrom-Json})
$failed=@($stages|Where-Object {$_.stage -eq 'database-open' -and $_.state -eq 'error'})
if($failed.Count -ne 1 -or @($stages|Where-Object {$_.stage -eq 'migration'}).Count){throw 'Expected database-open failure before migration not observed'}
$failed|ConvertTo-Json -Depth 8
