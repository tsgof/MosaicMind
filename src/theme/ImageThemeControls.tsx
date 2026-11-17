import { useStore } from 'zustand';
import type { markdownSettings } from '../editor/markdownSettings';
import { VectorToggle } from '../ui/VectorToggle';
import { VectorPaintInput } from '../ui/VectorPaintInput';
import { VectorButton } from '../ui/VectorButton';
import { changeImageTheme } from '../application/imageThemeTool';
import { imageThemeRuntime } from './runtime';

export function ImageThemeControls({ settings }: { settings: typeof markdownSettings }) {
  const value = useStore(settings, s => s.value.imageTheme), report = useStore(imageThemeRuntime(settings).report);
  const change = (patch: Partial<typeof value>) => { void changeImageTheme(settings, { kind: 'settings', value: { ...value, ...patch } }); };
  return <div className="appearance-background-content" aria-label="自动主题配色">
    <label><VectorToggle type="checkbox" checked={value.enabled} onChange={e => change({ enabled: e.target.checked })} />根据图片自动配色</label>
    {value.enabled && <>
      <label className="appearance-color-field">指定主题色
        <VectorToggle type="checkbox" aria-label="使用指定主题色" checked={value.seed !== null} onChange={e => change({ seed: e.target.checked ? report.result?.seed.seed ?? '#157b66' : null })} />
        {value.seed && <VectorPaintInput type="color" aria-label="主题种子颜色" value={value.seed} onChange={e => change({ seed: e.target.value })} />}
      </label>
      <p className="appearance-hint" role="status">{report.status === 'computing' ? '正在计算图片配色…' : report.status === 'ready' ? `已应用${report.result?.seed.source === 'theme' ? '指定主题' : '图片'}配色` : report.status === 'cancelled' ? '配色已取消，保留上次结果' : report.status === 'error' ? '配色计算失败' : '无背景图片时保留原有主题'}</p>
      {report.error && <p role="alert" className="appearance-error">{report.error}</p>}
      {report.status === 'computing' && <VectorButton type="button" onClick={() => { void changeImageTheme(settings, { kind: 'cancel' }); }}>取消配色</VectorButton>}
      {['error', 'cancelled'].includes(report.status) && <VectorButton type="button" onClick={() => { void changeImageTheme(settings, { kind: 'recompute' }); }}>重试配色</VectorButton>}
      {report.limitations.length > 0 && <details><summary>配色覆盖说明</summary><p className="appearance-hint">{report.limitations.join('；')}</p></details>}
      <p className="appearance-hint">手动文字颜色优先；主题色优先于图片。不改变背景材质，系统窗口和导出保留原配色。</p>
    </>}
  </div>;
}
