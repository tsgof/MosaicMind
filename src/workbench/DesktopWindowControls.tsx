import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Copy, Minus, Square, X } from 'lucide-react';
import './desktop-window-controls.css';

export function DesktopWindowControls() {
  const [visible, setVisible] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const window = getCurrentWindow();
    let disposed = false;
    let unlisten: (() => void) | undefined;
    let resizeQuery = 0;
    const reportError = () => { if (!disposed) setError('无法读取窗口状态，请重开应用后重试。'); };
    const updateMaximized = async () => {
      const query = ++resizeQuery;
      const value = await window.isMaximized();
      if (!disposed && query === resizeQuery) setMaximized(value);
    };
    void window.onResized(() => { void updateMaximized().catch(reportError); }).then(async stop => {
      if (disposed) { stop(); return; }
      unlisten = stop;
      await updateMaximized();
      if (disposed) return;
      // The workbench mounts only after startup has registered close protection.
      await window.setDecorations(false);
      if (!disposed) setVisible(true);
    }).catch(reportError);
    return () => { disposed = true; unlisten?.(); };
  }, []);

  if (!visible) return error ? <span role="status">{error}</span> : null;
  const toggleLabel = maximized ? '向下还原' : '最大化';
  const run = async (action: 'minimize' | 'toggleMaximize' | 'close', label: string) => {
    setError('');
    try {
      // close() goes through the workspace's existing save-and-close guard.
      await getCurrentWindow()[action]();
    } catch {
      setError(`无法${label}窗口，请重试。`);
    }
  };
  return <div className="desktop-window-controls" role="group" aria-label="窗口控制">
    <span className="desktop-window-drag" data-tauri-drag-region aria-hidden="true" />
    <button type="button" aria-label="最小化" data-tooltip="最小化" onClick={() => void run('minimize', '最小化')}><Minus size={15} aria-hidden="true" /></button>
    <button type="button" aria-label={toggleLabel} data-tooltip={toggleLabel} onClick={() => void run('toggleMaximize', toggleLabel)}>
      {maximized ? <Copy size={13} aria-hidden="true" /> : <Square size={12} aria-hidden="true" />}
    </button>
    <button type="button" aria-label="关闭窗口" data-tooltip="关闭窗口" className="desktop-window-close" onClick={() => void run('close', '关闭')}><X size={16} aria-hidden="true" /></button>
    {error && <span className="desktop-window-error" role="status">{error}</span>}
  </div>;
}
