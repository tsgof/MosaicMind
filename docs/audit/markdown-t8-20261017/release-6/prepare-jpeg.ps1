param([string]$OutputFile)
Add-Type -AssemblyName System.Drawing
$bitmap = [System.Drawing.Bitmap]::new(4, 3)
try { $bitmap.SetPixel(0, 0, [System.Drawing.Color]::Red); $bitmap.Save($OutputFile, [System.Drawing.Imaging.ImageFormat]::Jpeg) } finally { $bitmap.Dispose() }
