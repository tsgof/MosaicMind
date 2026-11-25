param([Parameter(Mandatory=$true)][string]$Manifest,[Parameter(Mandatory=$true)][Alias('Image')][string]$File,[switch]$SavePdf,[switch]$RejectExistingPdf,[switch]$Folder,[switch]$CancelFolder)
$ErrorActionPreference='Stop'
$run=Get-Content -LiteralPath $Manifest -Raw|ConvertFrom-Json
$identity=Get-Content -LiteralPath (Join-Path $run.out 'verified-identity.json') -Raw|ConvertFrom-Json
if($run.appId -notmatch '^com\.mosaicmind\.releasesmoke\.(appearance|markdown20261018\.t12\.pdf)\d+$' -or $identity.appId -ne $run.appId -or $identity.pid -ne $run.pid){throw 'Independent synthetic identity required'}
$process=Get-Process -Id $run.pid
if($process.Path -ne $run.executable -or $process.StartTime.ToUniversalTime().Ticks -ne ([datetime]$run.startedAt).ToUniversalTime().Ticks){throw 'PID/EXE/StartTime changed'}
if($identity.database -ne (Join-Path $env:APPDATA ($run.appId+'/mosaicmind.db'))){throw 'Independent storage required'}
$fixture=[IO.Path]::GetFullPath($File)
if(-not $fixture.StartsWith($run.out+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Only files inside this synthetic run are allowed'}
if($RejectExistingPdf -and (-not $SavePdf -or [IO.Path]::GetFileName($fixture) -ne 'no-overwrite.pdf' -or [IO.File]::ReadAllText($fixture) -cne 'MOSAICMIND PDF NO-OVERWRITE SENTINEL')){throw 'Expected explicit synthetic collision fixture'}
if($SavePdf -and ([IO.Path]::GetExtension($fixture) -ne '.pdf' -or (-not $RejectExistingPdf -and (Test-Path -LiteralPath $fixture)))){throw 'PDF must be a new file'}
if($Folder -and ($SavePdf -or -not (Test-Path -LiteralPath $fixture -PathType Container))){throw 'Synthetic input folder missing'}
if(-not $Folder -and -not $SavePdf -and -not (Test-Path -LiteralPath $fixture -PathType Leaf)){throw 'Synthetic input image missing'}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class AppearancePicker {
 public delegate bool WindowVisitor(IntPtr window, IntPtr data);
 [DllImport("user32.dll")] public static extern bool EnumWindows(WindowVisitor visit, IntPtr data);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr window,StringBuilder text,int size);
 public static IntPtr FolderDialog(uint process, string title) {
  var found=IntPtr.Zero;
  EnumWindows((window,data)=>{
   uint pid; GetWindowThreadProcessId(window,out pid); if(pid!=process)return true;
   var text=new StringBuilder(256); GetWindowText(window,text,text.Capacity); if(text.ToString()!=title)return true;
   GetClassName(window,text,text.Capacity); if(text.ToString()!="#32770")return true;
   found=window;return false;
  },IntPtr.Zero);return found;
 }
 [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr w,int id);
 [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,IntPtr b);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,string b);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p,IntPtr c,string n,string t);
 [DllImport("user32.dll")] public static extern int GetDlgCtrlID(IntPtr w);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr w,StringBuilder s,int size);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,StringBuilder b);
 public static bool IsEdit(IntPtr w) {
  var name=new StringBuilder(256); return GetClassName(w,name,name.Capacity)>0 && name.ToString()=="Edit";
 }
 public static string EditText(IntPtr w,int maxLength) {
  var text=new StringBuilder(maxLength+1);
  SendMessage(w,0x000D,(IntPtr)text.Capacity,text);return text.ToString();
 }
 public static IntPtr FindSaveEdit(IntPtr p,int depth,string initial) {
  if(p==IntPtr.Zero || depth>12)return IntPtr.Zero;
  if(GetDlgCtrlID(p)==1001 && IsEdit(p) && EditText(p,128)==initial)return p;
  var child=IntPtr.Zero; while((child=FindWindowEx(p,child,null,null))!=IntPtr.Zero) {
   var edit=FindSaveEdit(child,depth+1,initial); if(edit!=IntPtr.Zero)return edit;
  }
  return IntPtr.Zero;
 }
 public static IntPtr FindEdit(IntPtr p,int depth) {
  if(p==IntPtr.Zero)return IntPtr.Zero;
  var edit=FindWindowEx(p,IntPtr.Zero,"Edit",null); if(edit!=IntPtr.Zero||depth>5)return edit;
  var child=IntPtr.Zero; while((child=FindWindowEx(p,child,null,null))!=IntPtr.Zero) {edit=FindEdit(child,depth+1);if(edit!=IntPtr.Zero)return edit;}
  return IntPtr.Zero;
 }
}
'@
$dialog=$null
$webviews=@(Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'"|Where-Object {$_.ParentProcessId -eq $run.pid -and $_.CommandLine -like ('*'+$run.appId+'*') -and $_.CommandLine -like ('*--webview-exe-name='+[IO.Path]::GetFileName($run.executable)+'*')})
$allowedProcesses=@([int]$run.pid)+@($webviews|ForEach-Object {[int]$_.ProcessId})
for($attempt=0;$attempt -lt 100;$attempt++){
 if($Folder){
  $folderHandle=[AppearancePicker]::FolderDialog([uint32]$run.pid,'连接本地文件夹')
  if($folderHandle -ne [IntPtr]::Zero){$dialog=[System.Windows.Automation.AutomationElement]::FromHandle($folderHandle);break}
 }
 $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
 foreach($window in $windows){if($window.Current.ProcessId -in $allowedProcesses -and ($window.Current.ClassName -eq '#32770' -and (-not $SavePdf -or $window.Current.Name -eq '导出文件（新文件，不覆盖）'))){$dialog=$window;break}}
 if($dialog){break}
 Start-Sleep -Milliseconds 100
}
if(-not $dialog){throw 'Actual system file picker did not appear'}
if($CancelFolder){
 if(-not $Folder -or $dialog.Current.ProcessId -ne $run.pid -or $dialog.Current.Name -ne '连接本地文件夹'){throw 'Not the verified folder picker'}
 $cancel=[AppearancePicker]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,2)
 if($cancel -eq [IntPtr]::Zero){throw 'System folder dialog cancel button missing'}
 [AppearancePicker]::SendMessage($cancel,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null
 return
}
$edit=$null
$saveEdit=[IntPtr]::Zero
for($attempt=0;$attempt -lt 50;$attempt++){
 if(-not $dialog){
  $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
  foreach($window in $windows){try{if($window.Current.ProcessId -in $allowedProcesses -and ($window.Current.ClassName -eq '#32770' -and (-not $SavePdf -or $window.Current.Name -eq '导出文件（新文件，不覆盖）'))){$dialog=$window;break}}catch{}}
  if(-not $dialog){Start-Sleep -Milliseconds 100;continue}
 }
 try{$nodes=$dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)}
 catch{
  if($_.Exception.InnerException -isnot [System.Windows.Automation.ElementNotAvailableException] -and $_.Exception -isnot [System.Windows.Automation.ElementNotAvailableException]){throw}
  $dialog=$null;Start-Sleep -Milliseconds 100;continue
 }
 if($Folder){
  $folderEdit=[AppearancePicker]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,14148)
  if([AppearancePicker]::IsEdit($folderEdit)){break}
 }elseif($SavePdf){
  $hostElement=@($nodes|Where-Object {$_.Current.AutomationId -eq 'FileNameControlHost'})|Select-Object -First 1
  if($hostElement){
   $edit=@($hostElement.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)|Where-Object {$_.Current.AutomationId -eq '1001'})|Select-Object -First 1
  }
  # UIA may flatten FileNameControlHost into the root; the actual Edit must
  # still have the expected ID and our dialog's initial PDF filename.
  $saveEdit=[AppearancePicker]::FindSaveEdit([IntPtr]$dialog.Current.NativeWindowHandle,0,'未命名文档.pdf')
  if($edit -or $saveEdit -ne [IntPtr]::Zero){break}
 }else{
  $edit=@($nodes|Where-Object {$_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and ($Folder -or $_.Current.AutomationId -in @('1148','1001'))})|Select-Object -First 1
  if($edit){break}
 }
 Start-Sleep -Milliseconds 100
}
if(-not $dialog -or -not $nodes){throw 'Verified system dialog became unavailable before file selection'}
if($Folder -and ($dialog.Current.ProcessId -ne $run.pid -or $dialog.Current.Name -ne '连接本地文件夹')){throw 'Not the verified folder picker'}
@($nodes|ForEach-Object {@{name=$_.Current.Name;id=$_.Current.AutomationId;type=$_.Current.ControlType.ProgrammaticName;class=$_.Current.ClassName;hwnd=$_.Current.NativeWindowHandle}})|ConvertTo-Json|Set-Content -Encoding utf8 -LiteralPath ($fixture+'.dialog.json')
$valuePattern=$null
if($edit -and $edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$valuePattern)){$valuePattern.SetValue($fixture);$entryMethod='UI Automation ValuePattern'}
else{
 $filename=[AppearancePicker]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,1148)
 if($Folder){$nativeEdit=$folderEdit}
 elseif($SavePdf){
  $nativeEdit=if($edit){[IntPtr]$edit.Current.NativeWindowHandle}else{[IntPtr]::Zero}
  if(-not [AppearancePicker]::IsEdit($nativeEdit)){$nativeEdit=$saveEdit}
 }else{$nativeEdit=[AppearancePicker]::FindEdit($filename,0)}
 if($nativeEdit -eq [IntPtr]::Zero){throw 'System filename control missing'}
 [AppearancePicker]::SendMessage($nativeEdit,0x000C,[IntPtr]::Zero,$fixture)|Out-Null
 if($Folder -or $SavePdf){
  if([AppearancePicker]::EditText($nativeEdit,$fixture.Length+1) -cne $fixture){throw 'Native filename readback did not match synthetic destination'}
 }
 $entryMethod='Native WM_SETTEXT on the verified dialog filename Edit'
}
$button=@($nodes|Where-Object {$_.Current.AutomationId -eq '1' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button})|Select-Object -First 1
$invokePattern=$null
if($button -and $button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$invokePattern)){$invokePattern.Invoke()}
else{
 $handle=[AppearancePicker]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,1)
 if($handle -eq [IntPtr]::Zero){throw 'System file dialog confirmation button missing'}
 [AppearancePicker]::SendMessage($handle,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null
}
@{method= $(if($Folder){'Actual Windows folder dialog OK button'}elseif($SavePdf){'Actual Windows common dialog Save button'}else{'Actual Windows common dialog Open button'});entryMethod=$entryMethod;appId=$run.appId;pid=$run.pid;fixture=$fixture;passed=$true}|ConvertTo-Json|Set-Content -Encoding utf8 -LiteralPath ($fixture+'.picker.json')
