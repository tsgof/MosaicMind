param([int]$RootPid)
$ErrorActionPreference='Stop'
$all=Get-CimInstance Win32_Process
$root=$all | Where-Object ProcessId -eq $RootPid
if(-not $root -or $root.ExecutablePath -notmatch '\\target\\markdown-t13-\d+\\mosaicmind.exe$'){throw 'Unexpected isolated process path'}
$ids=[System.Collections.Generic.HashSet[int]]::new();$ids.Add($RootPid)|Out-Null
do {$added=$false;foreach($row in $all){if($ids.Contains([int]$row.ParentProcessId) -and $ids.Add([int]$row.ProcessId)){$added=$true}}}while($added)
$rows=@(foreach($row in $all | Where-Object {$ids.Contains([int]$_.ProcessId)}){$p=Get-Process -Id $row.ProcessId -ErrorAction SilentlyContinue;if($p){@{pid=$p.Id;parent=$row.ParentProcessId;name=$p.ProcessName;path=$row.ExecutablePath;start=$p.StartTime.ToString('o');workingSet=$p.WorkingSet64;privateBytes=$p.PrivateMemorySize64;role=$(if($row.CommandLine -match '--type=(\S+)'){$matches[1]}else{'application-or-browser'})}}})
ConvertTo-Json -InputObject $rows -Depth 4 -Compress
