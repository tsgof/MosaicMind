import { VectorBox } from '../ui/VectorBox';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { useEffect, useRef, useState } from 'react';

export interface PowerSample {
  supported: boolean;
  power_watts: number | null;
  cpu_percent: number | null;
  cpu_frequency_mhz: number | null;
  temperature_c: number | null;
  battery_percent: number | null;
  battery_charging: boolean | null;
  battery_seconds_remaining: number | null;
  sampled_at: string;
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

  const cpuPct = sample.cpu_percent ?? 0;
  const cpuPctClass = cpuPct > 80 ? 'power-monitor-warn' : cpuPct > 50 ? 'power-monitor-mid' : '';
  const tempC = sample.temperature_c;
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
        <span className={`power-monitor-cell ${cpuPctClass}`}>CPU {fmt(sample.cpu_percent, '%', 0)}</span>
        <span className={`power-monitor-cell ${tempClass}`}>{fmt(sample.temperature_c, '°C', 1)}</span>
        {sample.power_watts != null && <span className="power-monitor-cell">{fmt(sample.power_watts, 'W', 1)}</span>}
        {sample.battery_percent != null && (
          <span className="power-monitor-cell">
            {sample.battery_charging ? '⚡ ' : ''}
            {fmt(sample.battery_percent, '%', 0)}
          </span>
        )}
      </VectorButton>
      {open && (
        <VectorBox as="span" className="power-monitor-popover" role="dialog" aria-label="系统功耗详情">
          <div>
            <b>CPU</b> {fmt(sample.cpu_percent, '%', 1)} @ {fmt(sample.cpu_frequency_mhz, ' MHz', 0)}
          </div>
          <div>
            <b>温度</b> {fmt(sample.temperature_c, '°C', 1)}
          </div>
          {sample.power_watts != null ? (
            <div>
              <b>整机功耗</b> {fmt(sample.power_watts, ' W', 1)}
            </div>
          ) : (
            <div>
              <b>整机功耗</b> <span title="主板未暴露 PMU 传感器">不可用</span>
            </div>
          )}
          {sample.battery_percent != null && (
            <div>
              <b>电池</b> {fmt(sample.battery_percent, '%', 0)} {sample.battery_charging ? '(充电中)' : ''}
              {sample.battery_seconds_remaining != null && !sample.battery_charging
                ? ` · 剩余 ${Math.round(sample.battery_seconds_remaining / 60)} 分钟`
                : ''}
            </div>
          )}
          <VectorBox className="power-monitor-popover-meta">采样于 {sample.sampled_at}</VectorBox>
        </VectorBox>
      )}
    </VectorCopy>
  );
}
