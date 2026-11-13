//! 系统功耗与热状态采样。
//!
//! 通过 Windows PDH (Performance Data Helper) 读取:
//!   - CPU 使用率 (%) 和频率 (MHz)
//!   - 系统热区温度 (°C)
//!   - 整机功耗 (W, 取决于主板是否暴露 PMU)
//!   - 电池状态 (笔记本)
//!
//! 非 Windows 平台返回 `supported: false`, 字段为 `None`.

use serde::Serialize;
use std::process::{Command, Stdio};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[cfg(windows)]
fn powershell_command() -> Command {
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let mut command = Command::new("powershell");
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

/// 一次采样结果。所有值都是瞬时快照, 没有历史。
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PowerSample {
    /// 平台是否支持采样 (当前仅 Windows).
    pub supported: bool,
    /// 整机功耗, 单位瓦特; 主板未暴露 PMU 时为 `None`.
    pub power_watts: Option<f64>,
    /// CPU 使用率, 0–100.
    pub cpu_percent: Option<f64>,
    /// CPU 当前频率, MHz.
    pub cpu_frequency_mhz: Option<f64>,
    /// 主热区温度, 摄氏度.
    pub temperature_c: Option<f64>,
    /// 电池电量, 0–100. 无电池时为 `None`.
    pub battery_percent: Option<f64>,
    /// `true` 表示正在充电, `false` 表示放电或市电; 无电池时为 `None`.
    pub battery_charging: Option<bool>,
    /// 剩余运行时间 (秒), 仅电池供电时有意义.
    pub battery_seconds_remaining: Option<f64>,
    /// 采样时刻的主机本地时间, ISO-8601.
    pub sampled_at: String,
}

#[cfg(windows)]
fn sample_windows() -> PowerSample {
    let mut out = PowerSample { supported: true, sampled_at: iso_now(), ..PowerSample::default() };
    // PowerShell -NoProfile 冷启动 ~200ms. 一次拉起, 一次查询, 全部塞进一个命令.
    let script = concat!(
        "$ErrorActionPreference='SilentlyContinue'; ",
        "$result = [ordered]@{}; ",
        "$counters = Get-Counter -Counter '\\Processor Information(_Total)\\% Processor Time',",
        "'\\Processor Information(_Total)\\Processor Frequency',",
        "'\\Thermal Zone Information(*)_Total\\Temperature',",
        "'\\Power Meter(_Total)\\Power' -SampleInterval 1 -MaxSamples 1; ",
        "foreach($s in $counters.CounterSamples){",
        "  $path = $s.Path.ToLower(); ",
        "  if($path -like '*processor time*'){$result.cpuPercent = [double]$s.CookedValue} ",
        "  elseif($path -like '*processor frequency*'){$result.cpuFreqMhz = [double]$s.CookedValue} ",
        "  elseif($path -like '*temperature*'){$result.tempC = [double]$s.CookedValue / 10.0} ",
        "  elseif($path -like '*power meter*'){$result.powerWatts = [double]$s.CookedValue} ",
        "}; ",
        "$bat = Get-CimInstance Win32_Battery; ",
        "if($bat -and $bat.Count -gt 0){ ",
        "  $b = $bat[0]; ",
        "  $result.batteryPercent = [double]$b.EstimatedChargeRemaining; ",
        "  $result.batteryCharging = ($b.BatteryStatus -eq 2 -or $b.BatteryStatus -eq 6); ",
        "  if($b.EstimatedRunTime -and $b.EstimatedRunTime -lt 71582788){",
        "    $result.batterySecondsRemaining = [double]$b.EstimatedRunTime * 60.0",
        "  } ",
        "}; ",
        "$result | ConvertTo-Json -Compress"
    );
    let Ok(output) = powershell_command()
        .args(["-NoProfile", "-NonInteractive", "-Command", script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
    else { return out };
    if !output.status.success() { return out; }
    let Ok(raw) = String::from_utf8(output.stdout) else { return out };
    let Ok(json) = serde_json::from_str::<serde_json::Value>(raw.trim()) else { return out };

    if let Some(v) = json.get("cpuPercent").and_then(|v| v.as_f64()) { out.cpu_percent = Some(v); }
    if let Some(v) = json.get("cpuFreqMhz").and_then(|v| v.as_f64()) { out.cpu_frequency_mhz = Some(v); }
    if let Some(v) = json.get("tempC").and_then(|v| v.as_f64()) {
        if v > -10.0 && v < 150.0 { out.temperature_c = Some(v); }
    }
    if let Some(v) = json.get("powerWatts").and_then(|v| v.as_f64()) {
        if v > 0.0 { out.power_watts = Some(v); } // Power Meter 返回 0 视为未暴露
    }
    if let Some(v) = json.get("batteryPercent").and_then(|v| v.as_f64()) {
        if v >= 0.0 && v <= 100.0 { out.battery_percent = Some(v); }
    }
    if let Some(v) = json.get("batteryCharging").and_then(|v| v.as_bool()) {
        out.battery_charging = Some(v);
    }
    if let Some(v) = json.get("batterySecondsRemaining").and_then(|v| v.as_f64()) {
        if v > 0.0 { out.battery_seconds_remaining = Some(v); }
    }
    out
}

#[cfg(not(windows))]
fn sample_windows() -> PowerSample {
    PowerSample { supported: false, sampled_at: iso_now(), ..PowerSample::default() }
}

#[cfg(windows)]
fn iso_now() -> String {
    // 简易 ISO-8601 (本地时间). 不引入 chrono 以保持依赖极简.
    let Ok(output) = powershell_command()
        .args(["-NoProfile", "-NonInteractive", "-Command",
               "Get-Date -Format o"])
        .stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).output()
    else { return String::from("unknown") };
    String::from_utf8(output.stdout).unwrap_or_default().trim().to_string()
}

#[cfg(not(windows))]
fn iso_now() -> String { String::from("unknown") }

#[tauri::command]
pub async fn power_sample() -> Result<PowerSample, String> {
    tauri::async_runtime::spawn_blocking(sample_windows)
        .await
        .map_err(|_| String::from("功耗采样任务失败"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_is_unsupported() {
        let s = PowerSample::default();
        assert!(!s.supported);
    }

    #[cfg(windows)]
    #[test]
    fn powershell_has_no_console_window() {
        let output = powershell_command()
            .args(["-NoProfile", "-NonInteractive", "-Command", "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class ConsoleProbe { [DllImport(\"kernel32.dll\")] public static extern IntPtr GetConsoleWindow(); }'; [ConsoleProbe]::GetConsoleWindow().ToInt64()"])
            .output().expect("start PowerShell");
        assert!(output.status.success());
        assert_eq!(String::from_utf8_lossy(&output.stdout).trim(), "0");
    }

    #[cfg(windows)]
    #[test]
    fn sample_runs() {
        let s = sample_windows();
        assert!(s.supported);
        // 至少 CPU 使用率应该能读到
        assert!(s.cpu_percent.is_some(), "cpu_percent should be available on this machine");
        // 温度应该在合理范围, 或 None (极少数无 ACPI 热区)
        if let Some(t) = s.temperature_c {
            assert!((0.0..=120.0).contains(&t), "temp out of range: {t}");
        }
    }
}
