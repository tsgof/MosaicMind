param(
  [Parameter(Mandatory=$true)][ValidateSet('Launch','Verify','Close','Absent')][string]$Action,
  [Parameter(Mandatory=$true)][string]$Round,
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-z0-9-]+$')][string]$Attempt,
  [string]$Label='verify', [ValidateRange(1024,65535)][int]$Port=19862
)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $Round).Path
$auditRoot=Join-Path (Split-Path $PSScriptRoot -Parent) 'docs/audit'
if((Split-Path $root -Parent) -ne $auditRoot -or (Split-Path $root -Leaf) -notmatch '^D02-[a-zA-Z0-9-]+$'){throw 'D02 root required'}
$ancestor=$root
while($ancestor){
  if((Get-Item -LiteralPath $ancestor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Reparse ancestor forbidden: $ancestor"}
  $ancestor=Split-Path $ancestor -Parent
}
$m=Get-Content -LiteralPath (Join-Path $root 'candidate.json') -Raw|ConvertFrom-Json
function Assert-Inside([string]$Path){
  $full=[IO.Path]::GetFullPath($Path)
  if(-not $full.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase)){throw "Path escapes round: $Path"}
  $cursor=$full
  while($cursor -and $cursor.Length -ge $root.Length){
    if(Test-Path -LiteralPath $cursor){if((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw "Reparse point forbidden: $cursor"}}
    $cursor=Split-Path $cursor -Parent
  }
}
foreach($p in @($m.executable,$m.database,$m.config,$m.storage,$m.webview,$m.temp,$m.native,$m.plugin)){Assert-Inside $p}
if($m.root -ne $root -or $m.appId -notmatch '^com\.mosaicmind\.releasesmoke\.d02\.run[0-9a-f]+$'){throw 'Identity manifest rejected'}
$config=Get-Content -LiteralPath (Join-Path $m.native 'tauri.conf.json') -Raw|ConvertFrom-Json
if($config.identifier -ne $m.appId -or $config.app.appDirectoriesOverride.config -ne $m.config -or $config.app.appDirectoriesOverride.data -ne $m.storage -or $config.app.appDirectoriesOverride.localData -ne $m.webview -or $config.app.windows[0].dataDirectory -ne $m.webview){throw 'Config mismatch'}
$hash=(Get-FileHash -LiteralPath $m.executable -Algorithm SHA256).Hash
$expected=Get-Content -LiteralPath (Join-Path $root 'exe-sha256.json') -Raw|ConvertFrom-Json
if($hash -ne $expected.Hash){throw 'EXE SHA256 changed'}
$dir=Join-Path $root $Attempt
$identity=Join-Path $dir 'identity.json'
function Record($Value){$Value|ConvertTo-Json -Depth 8 -Compress|Add-Content -LiteralPath (Join-Path $dir 'actions.jsonl') -Encoding utf8}
function Write-EnvironmentSnapshot {
  $currentIdentity=[Security.Principal.WindowsIdentity]::GetCurrent()
  $paths=@()
  foreach($entry in @(
    @{name='executable';path=$m.executable},@{name='database';path=$m.database},
    @{name='config';path=$m.config},@{name='webview';path=$m.webview},
    @{name='temp';path=$m.temp},@{name='tmp';path=$m.temp}
  )){
    $full=[IO.Path]::GetFullPath($entry.path);Assert-Inside $full
    $exists=Test-Path -LiteralPath $full
    $probe=$full
    while(-not (Test-Path -LiteralPath $probe)){
      $parent=Split-Path $probe -Parent
      if(-not $parent -or $parent -eq $probe){throw "No existing ACL target for $($entry.name)"}
      $probe=$parent
    }
    Assert-Inside $probe
    $item=Get-Item -LiteralPath $probe -Force
    $acl=Get-Acl -LiteralPath $probe
    $paths+=@{name=$entry.name;path=$full;exists=$exists;aclPath=$probe;aclOwner=$acl.Owner;aclSddl=$acl.Sddl;aclEntries=@($acl.Access|ForEach-Object { @{identity=$_.IdentityReference.Value;rights=$_.FileSystemRights.ToString();type=$_.AccessControlType.ToString();inherited=$_.IsInherited} })}
  }
  $volumeRoot=[IO.Path]::GetPathRoot($root)
  $drive=[IO.DriveInfo]::new($volumeRoot)
  if(-not $drive.IsReady){throw "Evidence volume is not ready: $volumeRoot"}
  $snapshot=@{
    observedAt=(Get-Date).ToString('o');machine=$env:COMPUTERNAME;user=$currentIdentity.Name;userSid=$currentIdentity.User.Value
    tokenGroupSids=@($currentIdentity.Groups|ForEach-Object {$_.Value});appId=$m.appId;executable=$m.executable;executableSha256=$hash
    evidenceRoot=$root;processEnvironment=@{TEMP=$env:TEMP;TMP=$env:TMP};candidateEnvironment=@{TEMP=$m.temp;TMP=$m.temp}
    paths=$paths;volume=@{root=$volumeRoot;format=$drive.DriveFormat;totalBytes=$drive.TotalSize;freeBytes=$drive.AvailableFreeSpace}
  }
  $snapshot|ConvertTo-Json -Depth 10|Set-Content -LiteralPath (Join-Path $dir 'environment.json') -Encoding utf8
}
function Checked-Process {
  $i=Get-Content -LiteralPath $identity -Raw|ConvertFrom-Json
  $p=Get-Process -Id $i.pid -ErrorAction Stop
  if($p.Path -ne $m.executable -or $p.StartTime.ToUniversalTime().ToString('o') -ne $i.startedAt -or $i.sha256 -ne $hash -or $i.appId -ne $m.appId){throw 'PID/EXE/StartTime/appId/hash mismatch'}
  $attestPath=Join-Path $dir 'native.jsonl'
  $attest=Get-Content -LiteralPath $attestPath|Where-Object {$_ -match 'native-readiness'}|Select-Object -First 1|ConvertFrom-Json
  if($attest.pid -ne $p.Id -or $attest.appId -ne $m.appId -or $attest.exe -ne $m.executable -or $attest.paths[0] -ne $m.config -or $attest.paths[1] -ne $m.storage -or $attest.paths[2] -ne $m.webview -or $attest.webview -ne $m.webview -or $attest.temp -ne $m.temp -or $attest.tmp -ne $m.temp){throw 'Native boundary attestation mismatch'}
  if($attest.sha256 -ne $hash -or [DateTime]::FromFileTimeUtc([long]$attest.startedFiletime).ToString('o') -ne $i.startedAt -or $attest.database -ne $m.database){throw 'Native fingerprint mismatch'}
  foreach($a in $attest.paths){Assert-Inside $a}
  $children=@(Get-CimInstance Win32_Process|Where-Object {$_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -and $_.CommandLine.Contains($m.webview)})
  $children|Select-Object ProcessId,ParentProcessId,ExecutablePath,CreationDate,CommandLine|ConvertTo-Json -Depth 4|Set-Content (Join-Path $dir 'webview-processes.json') -Encoding utf8
  Record @{action=$Action;label=$Label;time=(Get-Date).ToString('o');verified=$true;pid=$p.Id;executable=$p.Path;startedAt=$i.startedAt;appId=$m.appId;database=$m.database;config=$m.config;webview=$m.webview;temp=$m.temp;tmp=$m.temp;sha256=$hash;allInside=$true}
  return $p
}
if($Action -eq 'Launch'){
  if(Test-Path -LiteralPath $dir){throw 'Fresh attempt directory required'}
  if(@(Get-Process|Where-Object {$_.Path -eq $m.executable}).Count){throw 'Candidate already running'}
  if(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue){throw 'CDP port occupied'}
  New-Item -ItemType Directory -Path $dir|Out-Null
  Write-EnvironmentSnapshot
  Record @{action='prelaunch';pid=$null;startedAt=$null;appId=$m.appId;database=$m.database;config=$m.config;webview=$m.webview;temp=$m.temp;tmp=$m.temp;executable=$m.executable;sha256=$hash;allInside=$true;note='PID/StartTime assigned by OS at creation; native guard precedes SQL preload'}
  $env:TEMP=$m.temp;$env:TMP=$m.temp
  $env:WEBVIEW2_USER_DATA_FOLDER=$m.webview
  $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS="--remote-debugging-port=$Port --remote-debugging-address=127.0.0.1"
  $env:MOSAICMIND_D02_LOG=Join-Path $dir 'native.jsonl'
  $env:RUST_BACKTRACE='1'
  $p=Start-Process -FilePath $m.executable -WorkingDirectory $root -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $dir 'stdout.log') -RedirectStandardError (Join-Path $dir 'stderr.log')
  try{$actual=Get-Process -Id $p.Id; $started=$actual.StartTime.ToUniversalTime().ToString('o');if($actual.Path -ne $m.executable){throw 'Launch EXE mismatch'}}catch{
    Record @{action='early-exit';pid=$p.Id;error=$_.Exception.Message}
    $native=Get-Content (Join-Path $dir 'native.jsonl')|Where-Object {$_ -match 'native-readiness'}|Select-Object -First 1|ConvertFrom-Json
    if($native.pid -ne $p.Id -or $native.exe -ne $m.executable -or $native.sha256 -ne $hash -or $native.appId -ne $m.appId){throw 'Early exit without verified native identity'}
    $started=[DateTime]::FromFileTimeUtc([long]$native.startedFiletime).ToString('o')
  }
  @{pid=$p.Id;startedAt=$started;appId=$m.appId;sha256=$hash;executable=$m.executable;database=$m.database;config=$m.config;webview=$m.webview;temp=$m.temp;tmp=$m.temp}|ConvertTo-Json|Set-Content -LiteralPath $identity -Encoding utf8
  Get-CimInstance Win32_Process -Filter "ProcessId=$($p.Id)"|Select-Object ProcessId,ExecutablePath,CreationDate,CommandLine|ConvertTo-Json|Set-Content (Join-Path $dir 'os-process.json') -Encoding utf8
  Get-Content $identity
}elseif($Action -eq 'Verify'){
  $p=Checked-Process
  @{verified=$true;pid=$p.Id}|ConvertTo-Json -Compress
}elseif($Action -eq 'Close'){
  $p=Checked-Process
  $clock=[Diagnostics.Stopwatch]::StartNew();$requested=$p.CloseMainWindow();$closed=$requested -and $p.WaitForExit(30000)
  $result=@{requested=$requested;closed=$closed;elapsedMs=$clock.Elapsed.TotalMilliseconds;forced=$false;pid=$p.Id}
  $result|ConvertTo-Json|Set-Content (Join-Path $dir 'close.json') -Encoding utf8
  if(-not $closed){throw 'Normal close blocked; no force kill or timeout bypass'}
  if($clock.Elapsed.TotalMilliseconds -gt 20000){throw 'Normal close exceeded unchanged 20s budget'}
  $result|ConvertTo-Json
}else{
  $i=Get-Content -LiteralPath $identity -Raw|ConvertFrom-Json
  if($i.executable -ne $m.executable -or $i.sha256 -ne $hash -or $i.appId -ne $m.appId -or $i.database -ne $m.database){throw 'Release identity mismatch'}
  $p=Get-Process -Id $i.pid -ErrorAction SilentlyContinue
  $same=$p -and $p.Path -eq $m.executable -and $p.StartTime.ToUniversalTime().ToString('o') -eq $i.startedAt
  $related=@(Get-CimInstance Win32_Process|Where-Object {$_.CommandLine -and $_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine.Contains($m.webview)})
  $listener=@(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  $free=$false
  if(-not $same -and $related.Count -eq 0 -and $listener.Count -eq 0){
    if(Test-Path -LiteralPath $m.database -PathType Leaf){$f=[IO.File]::Open($m.database,'Open','Read','None');$f.Dispose()}
    $probe=$m.temp+'-release-probe';Assert-Inside $probe
    [IO.Directory]::Move($m.temp,$probe);[IO.Directory]::Move($probe,$m.temp);$free=$true
  }
  $result=@{action='released';pid=$i.pid;processAbsent=(!$same);webviewProcesses=@($related|Select-Object ProcessId,ParentProcessId,ExecutablePath,CreationDate,CommandLine);cdpListeners=@($listener|Select-Object OwningProcess,LocalPort);databaseExclusiveOpenAndTempRename=$free}
  $result|ConvertTo-Json -Depth 6|Set-Content (Join-Path $dir 'release.json') -Encoding utf8
  if(-not $free){throw 'Candidate resources still owned; preserve evidence'}
  $result|ConvertTo-Json -Depth 6
}
