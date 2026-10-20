param([int]$RootPid)
$ErrorActionPreference='Stop'
$all=Get-CimInstance Win32_Process
$root=$all | Where-Object ProcessId -eq $RootPid
if(-not $root -or $root.ExecutablePath -notmatch '\\target\\markdown-t13-\d+\\mosaicmind.exe$'){throw 'Unexpected isolated process path'}
$ids=[System.Collections.Generic.HashSet[int]]::new();$ids.Add($RootPid)|Out-Null
do {$added=$false;foreach($row in $all){if($ids.Contains([int]$row.ParentProcessId) -and $ids.Add([int]$row.ProcessId)){$added=$true}}}while($added)
$rows=@(foreach($row in $all | Where-Object {$ids.Contains([int]$_.ProcessId)}){
  $entry=@{pid=[int]$row.ProcessId;parent=$row.ParentProcessId;path=$row.ExecutablePath;role=$(if($row.CommandLine -match '--type=(\S+)'){$matches[1]}else{'application-or-browser'});status='unavailable';privateBytes=$null;workingSet=$null}
  try {
    $p=Get-Process -Id $row.ProcessId -ErrorAction Stop
    $started=$p.StartTime
    if($null -eq $started -or $p.HasExited){throw 'Process exited during read'}
    if($row.CreationDate -and [Math]::Abs(($started-$row.CreationDate).TotalSeconds) -gt 0.01){throw 'PID identity changed during sample'}
    $entry.start=$started.ToString('o');$entry.name=$p.ProcessName;$entry.workingSet=$p.WorkingSet64;$entry.privateBytes=$p.PrivateMemorySize64;$entry.status='sampled'
  } catch {
    # A WebView child may exit between the CIM enumeration and Get-Process.
    # Preserve the failed row; consumers must not treat it as zero bytes.
    $entry.error=$_.Exception.Message
    if([int]$row.ProcessId -eq $RootPid){throw}
  }
  $entry
})
ConvertTo-Json -InputObject $rows -Depth 4 -Compress
