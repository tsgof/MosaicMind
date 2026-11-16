// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { PowerMonitor } from './PowerMonitor';

vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: vi.fn() }));
afterEach(cleanup);

// Wire-format fixture: Rust PowerSample uses serde(rename_all = "camelCase").
const receipt = {
  supported: true,
  powerWatts: 42.5,
  cpuPercent: 23.5,
  cpuFrequencyMhz: 3200,
  temperatureC: 51.2,
  batteryPercent: 76,
  batteryCharging: false,
  batterySecondsRemaining: 5400,
  sampledAt: '2026-11-15T10:20:30+08:00',
};

it('renders native camelCase readings and sampling time in the status bar and details', async () => {
  vi.mocked(invoke).mockResolvedValue(receipt);
  render(<PowerMonitor />);
  const toggle = await screen.findByRole('button', { name: /CPU 24%/ });
  expect(toggle.textContent).toContain('51.2°C');
  expect(toggle.textContent).toContain('42.5W');
  expect(toggle.textContent).toContain('76%');
  fireEvent.click(toggle);
  const details = screen.getByRole('dialog').textContent;
  expect(details).toContain('23.5% @ 3200 MHz');
  expect(details).toContain('51.2°C');
  expect(details).toContain('42.5 W');
  expect(details).toContain('电池 76%');
  expect(details).not.toContain('(充电中)');
  expect(details).toContain('剩余 90 分钟');
  expect(details).toContain(`采样于 ${receipt.sampledAt}`);
});

it('keeps missing sensors unavailable while retaining zero readings and the sampling time', async () => {
  vi.mocked(invoke).mockResolvedValue({
    ...receipt, cpuPercent: 0, powerWatts: null, temperatureC: null,
    cpuFrequencyMhz: null, batteryPercent: 0, batteryCharging: true,
    batterySecondsRemaining: null,
  });
  render(<PowerMonitor />);
  const toggle = await screen.findByRole('button', { name: /CPU 0%/ });
  expect(toggle.textContent).toContain('⚡ 0%');
  fireEvent.click(toggle);
  const details = screen.getByRole('dialog').textContent;
  expect(details).toContain('CPU 0.0% @ —');
  expect(details).toContain('温度 —');
  expect(details).toContain('整机功耗 不可用');
  expect(details).toContain('0% (充电中)');
  expect(details).not.toContain('剩余');
  expect(details).toContain(`采样于 ${receipt.sampledAt}`);
});
