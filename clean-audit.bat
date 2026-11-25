@echo off
setlocal
set "AUDIT_SELF=%~f0"
powershell.exe -NoProfile -Command "$s=[IO.File]::ReadAllText($env:AUDIT_SELF); & ([scriptblock]::Create(($s -split '(?m)^# POWERSHELL\r?\n',2)[1]))"
set "RC=%ERRORLEVEL%"
pause
exit /b %RC%
# POWERSHELL
$ErrorActionPreference = 'Stop'
$root = 'C:\Users\LCX\Desktop\MosaicMind\docs\audit'
$prefix = $root + '\'
$workers = 20
function Get-AuditFiles {
    param([Collections.Generic.List[string]]$Directories)
    $dir = Get-Item -LiteralPath $root -Force
    if (!$dir.PSIsContainer -or $dir.FullName -ine $root) { throw 'Invalid target' }
    for ($p = $dir; $p; $p = $p.Parent) {
        if ($p.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Linked path: $($p.FullName)" }
    }
    $pending = [Collections.Generic.Stack[string]]::new()
    $pending.Push($root)
    while ($pending.Count) {
        foreach ($item in (Get-ChildItem -LiteralPath ($pending.Pop()) -Force)) {
            if (!$item.FullName.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe path: $($item.FullName)" }
            if ($item.PSIsContainer) {
                $Directories.Add($item.FullName)
                if (!($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { $pending.Push($item.FullName) }
            }
            else { $item.FullName }
        }
    }
}
try {
    Write-Host "Target: $root"
    Write-Host 'Scanning files...'
    $directories = [Collections.Generic.List[string]]::new()
    $files = @(Get-AuditFiles -Directories $directories)
    $total = $files.Count + $directories.Count
    Write-Host "Files: $($files.Count) | Subdirectories: $($directories.Count)"
    if (!$total) { Write-Host 'Already empty.'; exit 0 }
    Write-Host "Permanently deleting with $workers file workers..."
    $progress = [int[]]::new($workers)
    $errors = [int[]]::new($workers)
    $pool = [RunspaceFactory]::CreateRunspacePool($workers, $workers)
    $jobs = @()
    $failed = 0
    try {
        $pool.Open()
        for ($i = 0; $i -lt $workers -and $i -lt $files.Count; $i++) {
            $ps = [PowerShell]::Create()
            $ps.RunspacePool = $pool
            [void]$ps.AddScript({
                param($paths, $start, $prefix, $progress, $errors, $workers)
                $ErrorActionPreference = 'Stop'
                for ($j = $start; $j -lt $paths.Count; $j += $workers) {
                    $path = $paths[$j]
                    try {
                        $item = Get-Item -LiteralPath $path -Force
                        if ($item.PSIsContainer -or !$item.FullName.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe file' }
                        for ($p = $item.Directory; $p; $p = $p.Parent) {
                            if ($p.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked parent directory' }
                        }
                        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { [IO.File]::Delete($path) }
                        else { Remove-Item -LiteralPath $path -Force }
                    } catch {
                        $errors[$start]++
                        "${path}: $($_.Exception.Message)"
                    } finally { $progress[$start]++ }
                }
            }).AddArgument($files).AddArgument($i).AddArgument($prefix).AddArgument($progress).AddArgument($errors).AddArgument($workers)
            $jobs += @{ Shell = $ps; Handle = $ps.BeginInvoke() }
        }
        $last = ''
        do {
            $running = $false
            foreach ($job in $jobs) { if (!$job.Handle.IsCompleted) { $running = $true; break } }
            $done = 0
            $errorCount = 0
            for ($i = 0; $i -lt $workers; $i++) {
                $done += $progress[$i]
                $errorCount += $errors[$i]
            }
            $percent = [int][Math]::Floor(100.0 * $done / $total)
            $line = "Processed: $done/$total ($percent%) | Failed: $errorCount"
            if ($line -ne $last) { Write-Host $line; $last = $line }
            if ($running) { Start-Sleep -Milliseconds 200 }
        } while ($running)
        foreach ($job in $jobs) {
            foreach ($message in $job.Shell.EndInvoke($job.Handle)) {
                $failed++
                Write-Warning $message
            }
        }
    } finally {
        foreach ($job in $jobs) { $job.Shell.Dispose() }
        $pool.Dispose()
    }
    Write-Host 'Removing subdirectories from the bottom up...'
    $directories.Reverse()
    $timer = [Diagnostics.Stopwatch]::StartNew()
    foreach ($path in $directories) {
        try {
            $dir = Get-Item -LiteralPath $path -Force
            if (!$dir.PSIsContainer -or !$dir.FullName.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe directory' }
            for ($p = $dir.Parent; $p; $p = $p.Parent) {
                if ($p.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Linked parent directory' }
            }
            # Nonrecursive deletion removes a junction entry without touching its target.
            [IO.Directory]::Delete($dir.FullName, $false)
        } catch {
            $failed++
            Write-Warning "${path}: $($_.Exception.Message)"
        }
        $done++
        if ($timer.ElapsedMilliseconds -ge 200 -or $done -eq $total) {
            $percent = [int][Math]::Floor(100.0 * $done / $total)
            Write-Host "Processed: $done/$total ($percent%) | Failed: $failed"
            $timer.Restart()
        }
    }
    Write-Host 'Checking for remaining entries...'
    $directories.Clear()
    $remaining = @(Get-AuditFiles -Directories $directories)
    Write-Host "Failed: $failed | Remaining files: $($remaining.Count) | Remaining subdirectories: $($directories.Count)"
    if ($failed -or $remaining.Count -or $directories.Count) { exit 1 }
    exit 0
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
