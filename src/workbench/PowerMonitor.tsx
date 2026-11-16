import { VectorBox } from '../ui/VectorBox';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

// Matches the camelCase wire format serialized by Rust power::PowerSample.
export interface PowerSample {
  supported: boolean;
  powerWatts: number | null;
  cpuPercent: number | null;
  cpuFrequencyMhz: number | null;
  temperatureC: number | null;
  batteryPercent: number | null;
  batteryCharging: boolean | null;
  batterySecondsRemaining: number | null;
  sampledAt: string;
}

function fmt(v: number | null | undefined, unit = '', digits = 0): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${v.toFixed(digits)}${unit}`;
}

/**
 * 底部状态栏的功耗/热状态微件, 每 3 秒自动采样一次.
 * 桌面端通过 Tauri invoke 到 Rust power 模块; 浏览器端展示占位.
 */
export function PowerMonitor() {
  const [sample, setSample] = useState<PowerSample | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isTauri()) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const data = await invoke<PowerSample>('power_sample');
        if (!cancelled) {
          setSample(data);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    };
    void tick();
    timerRef.current = window.setInterval(tick, 3000);
    return () => {
      cancelled = true;
      if (timerRef.current != null) window.clearInterval(timerRef.current);
    };
  }, []);

  if (!isTauri()) return null;
  if (error)
    return (
      <VectorCopy as="span" className="power-monitor power-monitor-error" title={error}>
        功耗 · 不可用
      </VectorCopy>
    );
  if (!sample || !sample.supported) return null;

  const cpuPct = sample.cpuPercent ?? 0;
  const cpuPctClass = cpuPct > 80 ? 'power-monitor-warn' : cpuPct > 50 ? 'power-monitor-mid' : '';
  const tempC = sample.temperatureC;
  const tempClass =
    tempC != null && tempC > 80 ? 'power-monitor-warn' : tempC != null && tempC > 65 ? 'power-monitor-mid' : '';

  return (
    <VectorCopy as="span" className="power-monitor">
      <VectorButton
        type="button"
        className="power-monitor-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title="功耗与热状态"
      >
        <span className={`power-monitor-cell ${cpuPctClass}`}>CPU {fmt(sample.cpuPercent, '%', 0)}</span>
        <span className={`power-monitor-cell ${tempClass}`}>{fmt(sample.temperatureC, '°C', 1)}</span>
        {sample.powerWatts != null && <span className="power-monitor-cell">{fmt(sample.powerWatts, 'W', 1)}</span>}
        {sample.batteryPercent != null && (
          <span className="power-monitor-cell">
            {sample.batteryCharging ? '⚡ ' : ''}
            {fmt(sample.batteryPercent, '%', 0)}
          </span>
        )}
      </VectorButton>
      {open && (
        <VectorBox as="span" className="power-monitor-popover" role="dialog" aria-label="系统功耗详情">
          <div>
            <b>CPU</b> {fmt(sample.cpuPercent, '%', 1)} @ {fmt(sample.cpuFrequencyMhz, ' MHz', 0)}
          </div>
          <div>
            <b>温度</b> {fmt(sample.temperatureC, '°C', 1)}
          </div>
          {sample.powerWatts != null ? (
            <div>
              <b>整机功耗</b> {fmt(sample.powerWatts, ' W', 1)}
            </div>
          ) : (
            <div>
              <b>整机功耗</b> <span title="主板未暴露 PMU 传感器">不可用</span>
            </div>
          )}
          {sample.batteryPercent != null && (
            <div>
              <b>电池</b> {fmt(sample.batteryPercent, '%', 0)} {sample.batteryCharging ? '(充电中)' : ''}
              {sample.batterySecondsRemaining != null && !sample.batteryCharging
                ? ` · 剩余 ${Math.round(sample.batterySecondsRemaining / 60)} 分钟`
                : ''}
            </div>
          )}
          <VectorBox className="power-monitor-popover-meta">采样于 {sample.sampledAt}</VectorBox>
        </VectorBox>
      )}
    </VectorCopy>
  );
}
