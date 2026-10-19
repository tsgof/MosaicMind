param([string]$CandidateTag='candidate',[string]$ResultName='package-result',[string]$LogName='package-nsis')
$ErrorActionPreference='Stop'
foreach($name in @($CandidateTag,$ResultName,$LogName)){if($name -notmatch '^[a-z0-9-]+$'){throw 'Safe artifact/evidence name required'}}
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$out=Join-Path $root 'docs/audit/markdown-t14-20261019'
$archive=Join-Path $root 'src-tauri/target/markdown-t14-artifacts'
New-Item -ItemType Directory -Force -Path $out,$archive | Out-Null
foreach($file in @((Join-Path $out "$ResultName.json"),(Join-Path $out "$LogName.log"),(Join-Path $archive "$CandidateTag-mosaicmind.exe"),(Join-Path $archive "$CandidateTag-MosaicMind_0.1.1_x64-setup.exe"))){if(Test-Path -LiteralPath $file){throw 'Fresh package names required; existing evidence will not be overwritten'}}
$config=Get-Content -LiteralPath (Join-Path $root 'src-tauri/tauri.conf.json') -Raw|ConvertFrom-Json
if($config.identifier -ne 'com.mosaicmind.desktop' -or ($config.bundle.targets -join ',') -ne 'nsis'){throw 'Expected supported default NSIS configuration'}
Push-Location $root
try{
 # Preserve the actual pre-build bytes without depending on a previous audit run.
 $before=Join-Path $archive ('before-'+$CandidateTag)
 if(Test-Path -LiteralPath $before){throw 'Fresh pre-build archive name required'}
 New-Item -ItemType Directory -Path $before | Out-Null
 $previousFiles=@()
 foreach($file in @('src-tauri/target/release/mosaicmind.exe','src-tauri/target/release/bundle/nsis/MosaicMind_0.1.1_x64-setup.exe','src-tauri/target/release/bundle/nsis/MosaicMind_0.1.0_x64-setup.exe')){
  if(Test-Path -LiteralPath $file){
   $item=Get-Item -LiteralPath $file
   $copy=Join-Path $before $item.Name
   Copy-Item -LiteralPath $item.FullName -Destination $copy
   $hash=(Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash
   if((Get-FileHash -LiteralPath $copy -Algorithm SHA256).Hash -ne $hash){throw 'Pre-build archive verification failed'}
   $previousFiles+=@{source=$item.FullName;archive=$copy;bytes=$item.Length;sha256=$hash}
  }
 }
 @{files=$previousFiles;recordedAt=(Get-Date).ToString('o')}|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $before 'manifest.json') -Encoding UTF8
 $started=Get-Date;$prior=$ErrorActionPreference;$ErrorActionPreference='Continue'
 & node node_modules/@tauri-apps/cli/tauri.js build --bundles nsis *> (Join-Path $out "$LogName.log")
 $code=$LASTEXITCODE;$ErrorActionPreference=$prior
 if($code -ne 0){@{exitCode=$code;startedAt=$started.ToString('o');finishedAt=(Get-Date).ToString('o')}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out "$ResultName.json") -Encoding UTF8;throw 'Supported NSIS bundle build failed'}
 $files=@()
 foreach($file in @((Get-Item -LiteralPath 'src-tauri/target/release/mosaicmind.exe'),(Get-Item -LiteralPath 'src-tauri/target/release/bundle/nsis/MosaicMind_0.1.1_x64-setup.exe'))){
  $copy=Join-Path $archive ($CandidateTag+'-'+$file.Name)
  if(Test-Path -LiteralPath $copy){throw 'Candidate archive already exists; do not overwrite evidence'}
  Copy-Item -LiteralPath $file.FullName -Destination $copy
  $files+=@{path=$file.FullName;archive=$copy;bytes=$file.Length;sha256=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash;fileVersion=$file.VersionInfo.FileVersion;productVersion=$file.VersionInfo.ProductVersion;signature=(Get-AuthenticodeSignature -LiteralPath $file.FullName).Status.ToString()}
 }
 @{exitCode=0;identifier=$config.identifier;version=$config.version;target='x86_64-pc-windows-msvc / NSIS';startedAt=$started.ToString('o');finishedAt=(Get-Date).ToString('o');files=$files;installed=$false;upgraded=$false;uninstalled=$false;signed=$false;defaultApplicationLaunched=$false;boundary='Actual supported installer built and hashed. No installer run on current Windows user. Isolated runtime EXEs have separate identifiers; default binary is statically checked only.'}|ConvertTo-Json -Depth 6|Set-Content -LiteralPath (Join-Path $out "$ResultName.json") -Encoding UTF8
 Write-Output 'Default Windows NSIS candidate built and archived; installation remains unverified'
}finally{Pop-Location}
