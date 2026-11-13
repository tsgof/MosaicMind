param([Parameter(Mandatory=$true)][string]$Manifest,[Parameter(Mandatory=$true)][string]$Image)
$ErrorActionPreference='Stop'
$run=Get-Content -LiteralPath $Manifest -Raw|ConvertFrom-Json
$identity=Get-Content -LiteralPath (Join-Path $run.out 'verified-identity.json') -Raw|ConvertFrom-Json
if($run.appId -notmatch '^com\.mosaicmind\.releasesmoke\.appearance\d+$' -or $identity.appId -ne $run.appId -or $identity.pid -ne $run.pid){throw 'Independent synthetic identity required'}
$process=Get-Process -Id $run.pid
if($process.Path -ne $run.executable -or $process.StartTime.ToUniversalTime().Ticks -ne ([datetime]$run.startedAt).ToUniversalTime().Ticks){throw 'PID/EXE/StartTime changed'}
if($identity.database -ne (Join-Path $env:APPDATA ($run.appId+'/mosaicmind.db'))){throw 'Independent storage required'}
$fixture=[IO.Path]::GetFullPath($Image)
if(-not $fixture.StartsWith($run.out+[IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase)){throw 'Only this run synthetic image is allowed'}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AppearancePicker {
 [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr w,int id);
 [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,IntPtr b);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,string b);
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr p,IntPtr c,string n,string t);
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
 $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
 foreach($window in $windows){if($window.Current.ProcessId -in $allowedProcesses -and $window.Current.ClassName -eq '#32770'){$dialog=$window;break}}
 if($dialog){break}
 Start-Sleep -Milliseconds 100
}
if(-not $dialog){throw 'Actual system file picker did not appear'}
$edit=$null
for($attempt=0;$attempt -lt 50;$attempt++){
 if(-not $dialog){
  $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
  foreach($window in $windows){try{if($window.Current.ProcessId -in $allowedProcesses -and $window.Current.ClassName -eq '#32770'){$dialog=$window;break}}catch{}}
  if(-not $dialog){Start-Sleep -Milliseconds 100;continue}
 }
 try{$nodes=$dialog.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)}
 catch{
  if($_.Exception.InnerException -isnot [System.Windows.Automation.ElementNotAvailableException] -and $_.Exception -isnot [System.Windows.Automation.ElementNotAvailableException]){throw}
  $dialog=$null;Start-Sleep -Milliseconds 100;continue
 }
 $edit=@($nodes|Where-Object {$_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Edit -and $_.Current.AutomationId -in @('1148','1001')})|Select-Object -First 1
 if($edit){break}
 Start-Sleep -Milliseconds 100
}
if(-not $dialog -or -not $nodes){throw 'Verified system dialog became unavailable before file selection'}
@($nodes|ForEach-Object {@{name=$_.Current.Name;id=$_.Current.AutomationId;type=$_.Current.ControlType.ProgrammaticName}})|ConvertTo-Json|Set-Content -Encoding utf8 -LiteralPath ($fixture+'.dialog.json')
if($edit){([System.Windows.Automation.ValuePattern]$edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).SetValue($fixture);$entryMethod='UI Automation ValuePattern'}
else{
 $filename=[AppearancePicker]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,1148)
 $nativeEdit=[AppearancePicker]::FindEdit($filename,0)
 if($nativeEdit -eq [IntPtr]::Zero){throw 'System filename control missing'}
 [AppearancePicker]::SendMessage($nativeEdit,0x000C,[IntPtr]::Zero,$fixture)|Out-Null
 $entryMethod='Native WM_SETTEXT on the verified dialog filename Edit'
}
$button=@($nodes|Where-Object {$_.Current.AutomationId -eq '1' -and $_.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button})|Select-Object -First 1
if($button){([System.Windows.Automation.InvokePattern]$button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)).Invoke()}
else{
 $handle=[AppearancePicker]::GetDlgItem([IntPtr]$dialog.Current.NativeWindowHandle,1)
 if($handle -eq [IntPtr]::Zero){throw 'System Open button missing'}
 [AppearancePicker]::SendMessage($handle,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)|Out-Null
}
@{method='Actual Windows common dialog Open button';entryMethod=$entryMethod;appId=$run.appId;pid=$run.pid;fixture=$fixture;passed=$true}|ConvertTo-Json|Set-Content -Encoding utf8 -LiteralPath ($fixture+'.picker.json')
