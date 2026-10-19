param([string]$Attempt='external-reader-1',[int]$CdpPort=19822)
$ErrorActionPreference='Stop'
$root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$out=Join-Path $root "docs/audit/markdown-t14-20261019/$Attempt"
if(Test-Path -LiteralPath $out){throw 'Fresh reader evidence required'}
$document=Join-Path $root 'docs/audit/markdown-t14-20261019/editing-release-1/standalone-exports/完整文档包 🧩/document.md'
if(-not(Test-Path -LiteralPath $document)){throw 'Actual exported document package absent'}
if(Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue){throw 'Reader CDP port occupied'}
$exe=Join-Path $env:LOCALAPPDATA 'Programs/Microsoft VS Code/Code.exe'
if(-not(Test-Path -LiteralPath $exe)){throw 'Real VS Code reader unavailable'}
New-Item -ItemType Directory -Path $out|Out-Null
$profile=Join-Path $root ('src-tauri/target/markdown-t14-reader-'+(Get-Date -Format yyyyMMddHHmmss))
New-Item -ItemType Directory -Path (Join-Path $profile 'User'),(Join-Path $profile 'extensions')|Out-Null
$settings='{"window.title":"T14 External Markdown Reader ${activeEditorShort}","telemetry.telemetryLevel":"off","update.mode":"none","extensions.autoUpdate":false,"extensions.autoCheckUpdates":false,"workbench.startupEditor":"none","security.workspace.trust.enabled":false,"markdown.preview.securityLevel":"strict"}'
[IO.File]::WriteAllText((Join-Path $profile 'User/settings.json'),$settings,[Text.UTF8Encoding]::new($false))
$process=$null
try{
 $arguments=@('--new-window','--skip-welcome','--skip-release-notes','--disable-workspace-trust','--user-data-dir',('"'+$profile+'"'),'--shared-data-dir',('"'+(Join-Path $profile 'shared-data')+'"'),'--extensions-dir',('"'+(Join-Path $profile 'extensions')+'"'),"--remote-debugging-port=$CdpPort",('"'+$document+'"'))
 $process=Start-Process -FilePath $exe -ArgumentList $arguments -WindowStyle Hidden -PassThru
 $started=$process.StartTime
 @{pid=$process.Id;startedAt=$started.ToString('o');executable=$exe;profile=$profile;document=$document;documentSha256=(Get-FileHash -LiteralPath $document -Algorithm SHA256).Hash;version=(Get-Item -LiteralPath $exe).VersionInfo.ProductVersion;boundary='Actual external VS Code GUI, isolated user/shared data and extensions. Native shortcut execution is recorded separately; CDP can activate the real preview button and observe rendered images.'}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'reader-process.json') -Encoding UTF8
 Add-Type -AssemblyName UIAutomationClient
 Add-Type -AssemblyName UIAutomationTypes
 Add-Type -TypeDefinition @'
using System;using System.Runtime.InteropServices;
public static class T14ReaderKeys {
 [DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr w);
 [DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr w,int n);
 [DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr w,out uint p);
 [DllImport("kernel32.dll")]public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")]public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 [DllImport("user32.dll")]public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);
}
'@
 $window=$null
 for($i=0;$i -lt 40;$i++){
  $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
  foreach($w in $windows){if($w.Current.Name.StartsWith('T14 External Markdown Reader')){$owner=Get-CimInstance Win32_Process -Filter "ProcessId=$($w.Current.ProcessId)";if($owner.ExecutablePath -eq $exe -and ($owner.ProcessId -eq $process.Id -or $owner.ParentProcessId -eq $process.Id)){$window=$w;break}}}
  if($window){break};Start-Sleep -Milliseconds 100
 }
 $actual=Get-Process -Id $process.Id
 $command=(Get-CimInstance Win32_Process -Filter "ProcessId=$($process.Id)").CommandLine
 if($actual.Path -ne $exe -or $actual.StartTime -ne $started -or -not $command.Contains($profile)){throw 'Reader process identity mismatch'}
 $nativeKeys=$false
 if($window){
 [T14ReaderKeys]::ShowWindow([IntPtr]$window.Current.NativeWindowHandle,5)|Out-Null
 [uint32]$priorOwner=0;$priorThread=[T14ReaderKeys]::GetWindowThreadProcessId([T14ReaderKeys]::GetForegroundWindow(),[ref]$priorOwner)
 $ourThread=[T14ReaderKeys]::GetCurrentThreadId();$attached=$false
 try{if($priorThread -and $priorThread -ne $ourThread){$attached=[T14ReaderKeys]::AttachThreadInput($ourThread,$priorThread,$true)};[T14ReaderKeys]::SetForegroundWindow([IntPtr]$window.Current.NativeWindowHandle)|Out-Null}finally{if($attached){[T14ReaderKeys]::AttachThreadInput($ourThread,$priorThread,$false)|Out-Null}}
 Start-Sleep -Milliseconds 300
 [uint32]$owner=0;[T14ReaderKeys]::GetWindowThreadProcessId([T14ReaderKeys]::GetForegroundWindow(),[ref]$owner)|Out-Null
 $nativeKeys=$owner -eq $window.Current.ProcessId
 if($nativeKeys){foreach($v in @(17,16,86)){[T14ReaderKeys]::keybd_event([byte]$v,0,0,[UIntPtr]::Zero)};foreach($v in @(86,16,17)){[T14ReaderKeys]::keybd_event([byte]$v,0,2,[UIntPtr]::Zero)}}
 }
 @{sentNativeKeys=$nativeKeys;windowPid=$window.Current.ProcessId;rootPid=$process.Id;boundary='If foreground is unavailable, no key is sent. CDP may activate the actual external reader preview UI action; this is reported separately.'}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'reader-keyboard.json') -Encoding UTF8
 $prior=$ErrorActionPreference;$ErrorActionPreference='Continue'
 & node scripts/markdown-t14-reader.mjs $out $CdpPort *> (Join-Path $out 'reader.log')
 $code=$LASTEXITCODE;$ErrorActionPreference=$prior
 if($code -ne 0){throw 'External reader image rendering failed; retained evidence'}
}catch{
 @{error=$_.Exception.ToString();at=(Get-Date).ToString('o')}|ConvertTo-Json -Depth 4|Set-Content -LiteralPath (Join-Path $out 'runner-failure.json') -Encoding UTF8
 throw
}finally{
 if($process -and -not $process.HasExited){
  $actual=Get-Process -Id $process.Id -ErrorAction SilentlyContinue
  $command=(Get-CimInstance Win32_Process -Filter "ProcessId=$($process.Id)" -ErrorAction SilentlyContinue).CommandLine
  if($actual -and $actual.Path -eq $exe -and $actual.StartTime -eq $started -and $command.Contains($profile)){
   $closed=$false
   $listener=Get-NetTCPConnection -LocalPort $CdpPort -State Listen -ErrorAction SilentlyContinue
   if($listener -and $listener.OwningProcess -eq $process.Id){
    & node scripts/markdown-t14-close-reader.mjs $CdpPort
    if($LASTEXITCODE -eq 0){$closed=$process.WaitForExit(15000)}
   }elseif($window){$windowPattern=$null;if($window.TryGetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern,[ref]$windowPattern)){([System.Windows.Automation.WindowPattern]$windowPattern).Close();$closed=$process.WaitForExit(15000)}}
   @{normalClose=$closed;pid=$process.Id;profile=$profile;at=(Get-Date).ToString('o')}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out 'reader-cleanup.json') -Encoding UTF8
   if(-not $closed){throw 'Isolated reader did not close normally; inspect exact process, do not kill other VS Code windows'}
  }
 }
}
