param([Parameter(Mandatory=$true)][string]$EvidenceDirectory,[Parameter(Mandatory=$true)][ValidateSet('inspect','pick','cancel','paste-text','paste-image','key','capture')][string]$Action,[string]$Value='', [string]$Name='native')
$ErrorActionPreference='Stop'
$out=(Resolve-Path -LiteralPath $EvidenceDirectory).Path
$run=Get-Content -LiteralPath (Join-Path $out 'current-process.json') -Raw -Encoding UTF8|ConvertFrom-Json
$identity=Get-Content -LiteralPath (Join-Path $out 'native-identity.json') -Raw -Encoding UTF8|ConvertFrom-Json
if(-not $identity.verified -or $identity.pid -ne $run.pid -or $identity.appId -ne $run.appId -or $run.appId -notmatch '^com\.mosaicmind\.releasesmoke\.markdown20261017\.t9\.run\d+$'){throw 'Native action requires verified isolated identity'}
$app=Get-Process -Id $run.pid
if($app.Path -ne $run.executable -or $app.StartTime.ToUniversalTime().Ticks -ne ([datetime]$run.startedAt).ToUniversalTime().Ticks){throw 'Native action PID/path/start-time mismatch'}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class T14Native {
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr w,int n);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr w,out uint p);
 [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a,uint b,bool attach);
 [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr w);
 [DllImport("user32.dll")] public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);
 [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr w);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr w,IntPtr dc,uint f);
 [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w,out RECT r);
 [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr w,int id);
 [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,IntPtr b);
 [StructLayout(LayoutKind.Sequential)] public struct RECT { public int left,top,right,bottom; }
 public static void Key(byte v,bool up=false){keybd_event(v,0,up?2u:0u,UIntPtr.Zero);}
}
'@
function Focus-Window([IntPtr]$Window){
 if($Window -eq [IntPtr]::Zero){throw 'Isolated main window handle is absent'}
 [T14Native]::ShowWindow($Window,5)|Out-Null
 [uint32]$priorOwner=0;$prior=[T14Native]::GetForegroundWindow()
 $priorThread=[T14Native]::GetWindowThreadProcessId($prior,[ref]$priorOwner)
 $ourThread=[T14Native]::GetCurrentThreadId();$attached=$false
 try{
  if($priorThread -and $priorThread -ne $ourThread){$attached=[T14Native]::AttachThreadInput($ourThread,$priorThread,$true)}
  [T14Native]::BringWindowToTop($Window)|Out-Null
  [T14Native]::SetForegroundWindow($Window)|Out-Null
 }finally{if($attached){[T14Native]::AttachThreadInput($ourThread,$priorThread,$false)|Out-Null}}
 Start-Sleep -Milliseconds 200
 $active=[T14Native]::GetForegroundWindow();[uint32]$owner=0
 [T14Native]::GetWindowThreadProcessId($active,[ref]$owner)|Out-Null
 if($owner -ne $run.pid){@{expectedPid=$run.pid;actualForegroundPid=$owner;foregroundHandle=$active.ToInt64();targetHandle=$Window.ToInt64();priorForegroundPid=$priorOwner;inputQueueAttached=$attached}|ConvertTo-Json|Set-Content -LiteralPath (Join-Path $out "$Name-focus-refused.json") -Encoding UTF8;throw 'Refusing OS keyboard action: foreground is not isolated app'}
}
function Dialog {
 for($attempt=0;$attempt -lt 100;$attempt++){
  $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty,[int]$run.pid))
  foreach($window in $windows){if($window.Current.ClassName -eq '#32770'){return $window}}
  Start-Sleep -Milliseconds 100
 }
 throw 'Real Windows common dialog did not appear'
}
function Snapshot-Window([IntPtr]$Window,[string]$File){
 $rect=[T14Native+RECT]::new();[T14Native]::GetWindowRect($Window,[ref]$rect)|Out-Null
 $bitmap=[Drawing.Bitmap]::new(($rect.right-$rect.left),($rect.bottom-$rect.top))
 $graphics=[Drawing.Graphics]::FromImage($bitmap);$dc=$graphics.GetHdc()
 try{if(-not [T14Native]::PrintWindow($Window,$dc,2)){throw 'Window capture failed'}}finally{$graphics.ReleaseHdc($dc);$graphics.Dispose()}
 try{$bitmap.Save($File,[Drawing.Imaging.ImageFormat]::Png)}finally{$bitmap.Dispose()}
}
$result=[ordered]@{action=$Action;pid=$run.pid;appId=$run.appId;executable=$run.executable;startedAt=$run.startedAt;at=(Get-Date).ToString('o');method='Windows UI Automation / native OS keyboard / system clipboard; no DOM paste/drop or picker fixture';passed=$false}
if($Action -in @('pick','cancel')){
 $dialog=Dialog
 # UIA Value/Invoke and native IDOK click address the verified dialog directly;
 # they require no foreground keyboard input.
 $nodes=$dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
 $result.dialog=@{name=$dialog.Current.Name;class=$dialog.Current.ClassName;controls=@($nodes|ForEach-Object{@{name=$_.Current.Name;id=$_.Current.AutomationId;type=$_.Current.ControlType.ProgrammaticName}})}
 $result|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $out "$Name-dialog-inspection.json") -Encoding UTF8
 Snapshot-Window ([IntPtr]$dialog.Current.NativeWindowHandle) (Join-Path $out "$Name-before.png")
 if($Action -eq 'cancel'){
  $button=@($nodes|Where-Object {$_.Current.AutomationId -eq '2' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button})|Select-Object -First 1
  if(-not $button){throw 'Native Cancel button absent'}
  ([System.Windows.Automation.InvokePattern]$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke()
 }else{
  $path=[IO.Path]::GetFullPath($Value)
  if(-not $path.StartsWith($out+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Native picker path must stay inside this run fixture/output directory'}
  $edit=@($nodes|Where-Object {$_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $_.Current.AutomationId -in @('1148','1001')})|Select-Object -First 1
  if(-not $edit){$edit=@($nodes|Where-Object {$_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $_.Current.Name -match '文件名|File name'})|Select-Object -First 1}
  if(-not $edit){throw 'Native filename edit absent'}
  ([System.Windows.Automation.ValuePattern]$edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).SetValue($path)
  $button=@($nodes|Where-Object {$_.Current.AutomationId -eq '1' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button})|Select-Object -First 1
  $result.selectedPath=$path
  if($button){([System.Windows.Automation.InvokePattern]$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke()}
  else{
   # Windows 11 exposes the real split Open button as ControlType.Pane.
   # Click that same common-dialog IDOK HWND; do not substitute a picker result.
   $handle=[T14Native]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,1)
   if($handle -eq [IntPtr]::Zero){throw 'Native Open/Save IDOK handle absent'}
   [T14Native]::SendMessage($handle,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null
   $result.confirmMethod='Native BM_CLICK on common dialog IDOK split button'
  }
 }
}elseif($Action -in @('paste-text','paste-image')){
 # Preserve the existing clipboard object without logging/inspecting its contents.
 $previous=[Windows.Forms.Clipboard]::GetDataObject()
 try{
  if($Action -eq 'paste-text'){
   $file=(Resolve-Path -LiteralPath $Value).Path
   if(-not $file.StartsWith($out+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Clipboard fixture outside run'}
   $text=[Text.UTF8Encoding]::new($false,$true).GetString([IO.File]::ReadAllBytes($file))
   [Windows.Forms.Clipboard]::SetText($text,[Windows.Forms.TextDataFormat]::UnicodeText)
   $result.characters=$text.Length
  }else{
   $bitmap=[Drawing.Bitmap]::new(6,4);$graphics=[Drawing.Graphics]::FromImage($bitmap)
   $graphics.Clear([Drawing.Color]::FromArgb(255,40,120,200));$graphics.Dispose()
   try{[Windows.Forms.Clipboard]::SetImage($bitmap)}finally{$bitmap.Dispose()}
  }
  Focus-Window $app.MainWindowHandle
  [T14Native]::Key(17);[T14Native]::Key(86);[T14Native]::Key(86,$true);[T14Native]::Key(17,$true)
  Start-Sleep -Milliseconds 800
  $result.osClipboard=$true
 }finally{if($previous){[Windows.Forms.Clipboard]::SetDataObject($previous,$true)}else{[Windows.Forms.Clipboard]::Clear()}}
}elseif($Action -eq 'key'){
 Focus-Window $app.MainWindowHandle
 $parts=$Value.Split('+');$modifier=0
 if($parts.Length -gt 1){$modifier=if($parts[0] -eq 'CTRL'){17}elseif($parts[0] -eq 'SHIFT'){16}else{throw 'Unsupported modifier'};[T14Native]::Key($modifier)}
 $vk=if($parts[-1] -eq 'ESC'){27}elseif($parts[-1] -eq 'ENTER'){13}elseif($parts[-1] -eq 'TAB'){9}else{[byte][char]$parts[-1]}
 try{[T14Native]::Key($vk);[T14Native]::Key($vk,$true)}finally{if($modifier){[T14Native]::Key($modifier,$true)}}
 $result.key=$Value
}elseif($Action -eq 'capture'){
 Snapshot-Window $app.MainWindowHandle (Join-Path $out "$Name.png")
}else{
 $result.dpi=[T14Native]::GetDpiForWindow($app.MainWindowHandle)
 $result.windowHandle=$app.MainWindowHandle.ToInt64()
 $window=[System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
 $result.window=@{name=$window.Current.Name;class=$window.Current.ClassName}
}
$result.passed=$true
$result|ConvertTo-Json -Depth 8|Set-Content -LiteralPath (Join-Path $out "$Name-result.json") -Encoding UTF8
Write-Output "$Action completed for verified PID $($run.pid)"
