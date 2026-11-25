@echo off
setlocal DisableDelayedExpansion
set "RECYCLE_BAT=%~f0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command "$ErrorActionPreference='Stop'; $s=[IO.File]::ReadAllText($env:RECYCLE_BAT); & ([scriptblock]::Create(($s -split '(?m)^# POWERSHELL\r?\n',2)[1]))"
set "RC=%ERRORLEVEL%"
echo.
pause
exit /b %RC%
# POWERSHELL

$entryPattern = '^\$[IR](?<key>(?:[0-9A-Z]{6}|[0-9A-F]{12})(?:\.[^\\/:*?"<>|]*)?)\z'

$checkBin = {
    param([string]$Bin)
    if ([IO.Path]::GetFullPath($Bin) -cne $Bin) { throw 'Non-canonical path.' }
    for ($dir = [IO.DirectoryInfo]::new($Bin); $null -ne $dir; $dir = $dir.Parent) {
        $attributes = [IO.File]::GetAttributes($dir.FullName)
        if (!($attributes -band [IO.FileAttributes]::Directory) -or
            ($attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Not a regular directory: $($dir.FullName)"
        }
    }
}

function Get-RecycleItems([string]$Bin) {
    try { & $checkBin $Bin }
    catch [IO.FileNotFoundException], [IO.DirectoryNotFoundException] { return }
    $items = @{}
    foreach ($path in [IO.Directory]::EnumerateFileSystemEntries($Bin)) {
        $name = [IO.Path]::GetFileName($path)
        if ($name -notmatch $entryPattern -or $name.EndsWith('.') -or $name.EndsWith(' ')) {
            if ($name -ine 'desktop.ini') { Write-Warning "Unrecognized entry left alone: $path" }
            continue
        }
        $key = $Matches['key']
        if (!$items.ContainsKey($key)) {
            $items[$key] = [pscustomobject]@{ Bin = $Bin; Key = $key; Data = ''; Metadata = '' }
        }
        if ($name.StartsWith('$R', [StringComparison]::OrdinalIgnoreCase)) { $items[$key].Data = $name }
        else { $items[$key].Metadata = $name }
    }
    $items.Values
}

$worker = {
    param([object[]]$Items, [string]$CheckSource, [string]$Pattern)
    $ErrorActionPreference = 'Stop'
    $check = [scriptblock]::Create($CheckSource)
    function Remove-RecycleDirectory([string]$Root) {
        $pending = [Collections.Generic.Stack[object]]::new()
        $pending.Push(@($Root, $false))
        $prefix = $Root + '\'
        while ($pending.Count) {
            $path, $visited = $pending.Pop()
            if (($path -cne $Root -and !$path.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) -or
                [IO.Path]::GetFullPath($path) -cne $path -or $path.EndsWith('.') -or $path.EndsWith(' ')) {
                throw "Unsafe path inside recycled directory: $path"
            }
            & $check ([IO.Path]::GetDirectoryName($path))
            $attributes = [IO.File]::GetAttributes($path)
            if (!($attributes -band [IO.FileAttributes]::Directory)) { [IO.File]::Delete($path) }
            elseif ($visited -or ($attributes -band [IO.FileAttributes]::ReparsePoint)) {
                [IO.Directory]::Delete($path, $false)
            }
            else {
                $pending.Push(@($path, $true))
                foreach ($child in [IO.Directory]::EnumerateFileSystemEntries($path)) {
                    $pending.Push(@($child, $false))
                }
            }
        }
    }
    foreach ($item in $Items) {
        $problem = $null
        try {
            & $check $item.Bin
            # Keep the restore metadata if deletion of the payload fails.
            foreach ($name in @($item.Data, $item.Metadata)) {
                if (!$name) { continue }
                if ($name -notmatch $Pattern -or $Matches['key'] -ine $item.Key -or
                    $name.EndsWith('.') -or $name.EndsWith(' ')) { throw 'Invalid recycle-bin entry.' }
                $path = [IO.Path]::Combine($item.Bin, $name)
                if ([IO.Path]::GetFullPath($path) -cne $path -or
                    [IO.Path]::GetDirectoryName($path) -cne $item.Bin) { throw "Unsafe item path: $path" }
                try { $attributes = [IO.File]::GetAttributes($path) }
                catch [IO.FileNotFoundException], [IO.DirectoryNotFoundException] { continue }
                if ($attributes -band [IO.FileAttributes]::Directory) {
                    if ($name -ieq $item.Metadata) { throw "Metadata is a directory: $path" }
                    Remove-RecycleDirectory $path
                }
                else { [IO.File]::Delete($path) }
            }
        }
        catch { $problem = $_.Exception.Message }
        [pscustomobject]@{ Bin = $item.Bin; Key = $item.Key; Problem = $problem; WorkerPid = $PID }
    }
}

function Invoke-RecycleCleanup([object[]]$Items) {
    $total = $Items.Count
    if (!$total) { Write-Host 'No recognized recycle-bin items found.'; return }
    $parallelism = [Math]::Min(20, $total)
    Write-Host "Permanently deleting $total item(s) with up to $parallelism worker process(es)..."
    $jobs = @()
    $done = 0
    $failed = 0
    Write-Progress -Activity 'Cleaning Recycle Bin' -Status "0% | 0/$total processed" -PercentComplete 0
    try {
        for ($i = 0; $i -lt $parallelism; $i++) {
            $batch = @(for ($j = $i; $j -lt $total; $j += $parallelism) { $Items[$j] })
            $jobs += Start-Job -ScriptBlock $worker -ArgumentList $batch, $checkBin.ToString(), $entryPattern
        }
        do {
            $active = @($jobs | Where-Object { $_.State -notin 'Completed', 'Failed', 'Stopped' }).Count
            foreach ($result in (Receive-Job -Job $jobs -ErrorAction Continue)) {
                $done++
                if ($result.Problem) {
                    $failed++
                    Write-Warning "Failed [$($result.Bin) / $($result.Key)]: $($result.Problem)"
                }
                $result
            }
            $percent = [int][Math]::Floor(100.0 * $done / $total)
            Write-Progress -Activity 'Cleaning Recycle Bin' -Status "$percent% | $done/$total processed | $failed failed" -PercentComplete $percent
            if ($active) { Start-Sleep -Milliseconds 150 }
        } while ($active)
    }
    finally {
        Write-Progress -Activity 'Cleaning Recycle Bin' -Completed
        if ($jobs.Count) { Remove-Job -Job $jobs -Force -ErrorAction SilentlyContinue }
    }
    Write-Host "Processed: $done/$total | Cleared: $($done - $failed) | Failed: $failed | Unreported: $($total - $done)"
    if ($done -ne $total) { throw 'Some workers did not return all results. Run again to retry remaining items.' }
}

function Start-RecycleCleanup {
    Write-Host 'Scanning the current Windows account Recycle Bin on local drives...'
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $scanFailed = $false
    $items = @(foreach ($drive in [IO.DriveInfo]::GetDrives()) {
        if ($drive.DriveType -notin 'Fixed', 'Removable' -or !$drive.IsReady) { continue }
        $bin = [IO.Path]::Combine($drive.Name, '$Recycle.Bin', $sid)
        try { Get-RecycleItems $bin }
        catch { $scanFailed = $true; Write-Warning "Cannot scan ${bin}: $($_.Exception.Message)" }
    })
    $results = @(Invoke-RecycleCleanup $items)
    if ($scanFailed -or ($results | Where-Object Problem)) { return 1 }
    return 0
}

try { exit (Start-RecycleCleanup) }
catch { Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red; exit 1 }
