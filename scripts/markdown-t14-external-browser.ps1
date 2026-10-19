param([Parameter(Mandatory=$true)][string]$EvidenceDirectory,[Parameter(Mandatory=$true)][string]$ExpectedUrl,[Parameter(Mandatory=$true)][string]$Marker,[switch]$CleanupOnly)
$ErrorActionPreference='Stop'
if($ExpectedUrl -notmatch '^http://127\.0\.0\.1:19821/[a-f0-9]+$' -or $Marker -notmatch '^T14 Browser [a-f0-9]+$'){throw 'Only the exact local synthetic destination is allowed'}
$out=(Resolve-Path -LiteralPath $EvidenceDirectory).Path
$identity=Get-Content -LiteralPath (Join-Path $out 'native-identity.json') -Raw -Encoding UTF8|ConvertFrom-Json
if(-not $identity.verified -or $identity.appId -notmatch '^com\.mosaicmind\.releasesmoke\.markdown20261017\.t9\.run\d+$'){throw 'Independent native acceptance identity required'}
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class T14Browser {
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr w,out uint p);
 [DllImport("user32.dll")] public static extern void keybd_event(byte v,byte s,uint f,UIntPtr e);
}
'@
$result=[ordered]@{expectedUrl=$ExpectedUrl;marker=$Marker;at=(Get-Date).ToString('o');actualBrowserUI=$false;addressVerified=$false;syntheticTabClosed=$false;passed=$false;method='Windows UI Automation inspects only a real external browser window whose title contains the unique test marker; no CDP or browser profile modification'}
try{
 $target=$null
 for($attempt=0;$attempt -lt 100;$attempt++){
  $windows=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
  foreach($window in $windows){if($window.Current.Name.StartsWith($Marker,[StringComparison]::Ordinal)){$candidate=Get-Process -Id $window.Current.ProcessId;if($candidate.ProcessName -in @('msedge','chrome','firefox')){$target=$window;break}}}
  if($target){break};Start-Sleep -Milliseconds 100
 }
 if(-not $target){$result.reason='Unique destination page was not observable in external browser UI';return}
 $browser=Get-Process -Id $target.Current.ProcessId
 $result.actualBrowserUI=$true;$result.browser=@{pid=$browser.Id;path=$browser.Path;startedAt=$browser.StartTime.ToString('o');windowTitle=$target.Current.Name}
 $edits=$target.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit))
 foreach($edit in $edits){$pattern=$null;if($edit.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern,[ref]$pattern)){if(([System.Windows.Automation.ValuePattern]$pattern).Current.Value -in @($ExpectedUrl,$ExpectedUrl.Replace('http://',''))){$result.addressVerified=$true;break}}}
 $result.passed=$result.actualBrowserUI -and $result.addressVerified
 $tabs=$target.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem))
 foreach($tab in $tabs){
  if(-not $tab.Current.Name.Contains($Marker)){continue}
  $buttons=$tab.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty,[System.Windows.Automation.ControlType]::Button))
  foreach($close in $buttons){
   if($close.Current.Name -match '^(关闭|Close)'){
    $pattern=$null
    if($close.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$pattern)){([System.Windows.Automation.InvokePattern]$pattern).Invoke();Start-Sleep -Milliseconds 500;$result.syntheticTabClosed=-not $target.Current.Name.StartsWith($Marker,[StringComparison]::Ordinal);$result.closeMethod='UIA Invoke on Close child of exact uniquely named test TabItem';break}
   }
  }
  break
 }
 # Close only the newly opened uniquely titled tab; never close the existing browser process.
 if(-not $result.syntheticTabClosed -and $target.Current.Name.StartsWith($Marker,[StringComparison]::Ordinal)){
  [T14Browser]::SetForegroundWindow([IntPtr]$target.Current.NativeWindowHandle)|Out-Null;Start-Sleep -Milliseconds 150
  [uint32]$owner=0;[T14Browser]::GetWindowThreadProcessId([T14Browser]::GetForegroundWindow(),[ref]$owner)|Out-Null
  if($owner -eq $browser.Id -and $target.Current.Name.StartsWith($Marker,[StringComparison]::Ordinal)){
   [T14Browser]::keybd_event(17,0,0,[UIntPtr]::Zero);[T14Browser]::keybd_event(87,0,0,[UIntPtr]::Zero);[T14Browser]::keybd_event(87,0,2,[UIntPtr]::Zero);[T14Browser]::keybd_event(17,0,2,[UIntPtr]::Zero)
   Start-Sleep -Milliseconds 200;$result.syntheticTabClosed=-not $target.Current.Name.StartsWith($Marker,[StringComparison]::Ordinal)
  }
 }
}catch{$result.reason=$_.Exception.Message}finally{$name=if($CleanupOnly){'external-browser-cleanup.json'}else{'external-browser-ui.json'};$result|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $out $name) -Encoding UTF8}
