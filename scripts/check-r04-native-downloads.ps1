param(
    [Parameter(Mandatory)][ValidatePattern('^[a-fA-F0-9]{64}$')][string] $Sha256,
    [ValidateRange(1024,65535)][int] $Port = 9324
)
$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot
$evidence = Join-Path $dir 'evidence'
$downloads = Join-Path $env:USERPROFILE 'Downloads'
$launch = Get-Content -LiteralPath (Join-Path $dir 'launch.json') -Raw | ConvertFrom-Json
$node = Join-Path $dir 'node.exe'
$script = Join-Path $dir 'check-r04-native.mjs'
Add-Type -AssemblyName System.Drawing

function Invoke-Phase([string] $Phase) {
    & $node $script $Port $launch.Id $Phase $Sha256
    if ($LASTEXITCODE -ne 0) { throw "R04 phase failed: $Phase" }
}
function Get-DownloadListing {
    @(Get-ChildItem -LiteralPath $downloads -Force | ForEach-Object {
        '{0}|{1}|{2}' -f $_.Name, $_.Length, $_.LastWriteTimeUtc.Ticks
    } | Sort-Object)
}
function Test-Image([string] $Path, [string] $Format) {
    $file = Get-Item -LiteralPath $Path
    $bytes = [IO.File]::ReadAllBytes($file.FullName)
    $magic = if ($Format -eq 'png') { [BitConverter]::ToString($bytes, 0, 8) } else { [BitConverter]::ToString($bytes, 0, 3) }
    $expected = if ($Format -eq 'png') { '89-50-4E-47-0D-0A-1A-0A' } else { 'FF-D8-FF' }
    if ($magic -ne $expected) { throw "Wrong $Format signature: $magic" }
    $image = [Drawing.Bitmap]::new($file.FullName)
    try {
        $decoder = if ($Format -eq 'png') { [Drawing.Imaging.ImageFormat]::Png.Guid } else { [Drawing.Imaging.ImageFormat]::Jpeg.Guid }
        if ($image.RawFormat.Guid -ne $decoder -or $image.Width -le 30 -or $image.Height -le 30) { throw 'Image decode or dimensions invalid' }
        $ink = 0
        $left = $image.Width; $right = -1; $top = $image.Height; $bottom = -1
        for ($y = 0; $y -lt $image.Height; $y++) {
            for ($x = 0; $x -lt $image.Width; $x++) {
                $p = $image.GetPixel($x,$y)
                if ($p.A -gt 200 -and $p.R -lt 120 -and $p.G -lt 120 -and $p.B -lt 120) {
                    $ink++; $left = [Math]::Min($left,$x); $right = [Math]::Max($right,$x)
                    $top = [Math]::Min($top,$y); $bottom = [Math]::Max($bottom,$y)
                }
            }
        }
        if ($ink -lt 20 -or $left -lt 4 -or $top -lt 4 -or $right -gt $image.Width-5 -or $bottom -gt $image.Height-5) {
            throw 'No usable formula ink or insufficient edge padding'
        }
        $corners = @($image.GetPixel(0,0), $image.GetPixel($image.Width-1,0),
            $image.GetPixel(0,$image.Height-1), $image.GetPixel($image.Width-1,$image.Height-1))
        $wanted = if ($Format -eq 'png') { 0 } else { [Drawing.Color]::White.ToArgb() }
        if (@($corners | Where-Object { $_.ToArgb() -ne $wanted }).Count) { throw 'Wrong background at a corner' }
        [pscustomobject]@{ name = $file.Name; sha256 = (Get-FileHash -LiteralPath $Path).Hash; bytes = $file.Length;
            signature = $magic; width = $image.Width; height = $image.Height; opaqueInkPixels = $ink;
            inkBounds = @($left,$top,$right,$bottom); cornerARGB = @($corners | ForEach-Object { $_.ToArgb() }) }
    } finally { $image.Dispose() }
}

$images = @()
foreach ($view in 'split','preview') {
    foreach ($format in 'png','jpg') {
        foreach ($target in 'inline','block') {
            $phase = "$view-$format-$target"
            $source = Join-Path $downloads "formula.$format"
            if (Test-Path -LiteralPath $source) { throw "Refusing pre-existing $source" }
            Invoke-Phase $phase
            $end = [DateTime]::UtcNow.AddSeconds(12)
            while (-not (Test-Path -LiteralPath $source) -and [DateTime]::UtcNow -lt $end) { Start-Sleep -Milliseconds 150 }
            if (-not (Test-Path -LiteralPath $source -PathType Leaf)) { throw "Expected WebView2 download not on disk: $source" }
            $entry = Test-Image $source $format
            $destination = Join-Path $evidence "$phase.$format"
            if (Test-Path -LiteralPath $destination) { throw "Refusing to overwrite evidence: $destination" }
            Move-Item -LiteralPath $source -Destination $destination
            $entry.name = Split-Path $destination -Leaf
            $images += $entry
            "PASS $phase`: default Downloads file decoded, ink and background confirmed"
        }
    }
    foreach ($action in 'png-invalid','jpg-invalid','cancel') {
        $before = Get-DownloadListing
        Invoke-Phase "$view-$action"
        Start-Sleep -Seconds 2
        $after = Get-DownloadListing
        if (($before -join "`n") -cne ($after -join "`n")) { throw "$view-$action changed the guest Downloads directory" }
        "PASS $view-$action`: Downloads directory unchanged"
    }
}
foreach ($format in 'png','jpg') {
    $inline = $images | Where-Object name -eq "split-$format-inline.$format"
    $block = $images | Where-Object name -eq "split-$format-block.$format"
    if ($inline.sha256 -eq $block.sha256 -or $inline.width -le $block.width -or $inline.height -ge $block.height) {
        throw "Inline and block outputs not distinguishable in $format"
    }
    foreach ($target in 'inline','block') {
        $split = $images | Where-Object name -eq "split-$format-$target.$format"
        $preview = $images | Where-Object name -eq "preview-$format-$target.$format"
        if ($split.sha256 -ne $preview.sha256) { throw "Output differs by view: $format $target" }
    }
    "PASS $format`: inline and block distinct; matching formula identical across views"
}
$images | ConvertTo-Json -Depth 4 | Set-Content -Encoding UTF8 -LiteralPath (Join-Path $evidence 'image-inspection.json')

