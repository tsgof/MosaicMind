import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorPaintInput } from '../../ui/VectorPaintInput';
import { VectorSelect } from '../../ui/VectorSelect';
import { VectorToggle } from '../../ui/VectorToggle';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { useStore } from 'zustand';

export function MarkdownEditorSettings({ toolbar, appearance, compatibleInput, settings, settingsStatus, setOutlineOpen, setSettingsOpen }: Pick<CherryEditorPanelModel, 'toolbar' | 'appearance' | 'compatibleInput' | 'settings' | 'settingsStatus' | 'setOutlineOpen' | 'setSettingsOpen'>) {
  const inputModeError = useStore(settings, state => state.inputModeError);
  return <VectorCopy as="div" className="markdown-settings" role="group" aria-label="Markdown 外观设置">
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={toolbar.visible} onChange={toolbar.toggle} />显示写作工具栏</VectorCopy>
      <VectorCopy as="label">输入方式<VectorSelect aria-label="正文输入方式" value={appearance.inputMode} onChange={event => { void settings.getState().change({ inputMode: event.target.value as typeof appearance.inputMode }); }}><option value="auto">自动</option><option value="standard">标准</option><option value="compatible">中文兼容</option></VectorSelect></VectorCopy>
      {inputModeError && <VectorCopy as="span" role="alert">{inputModeError}</VectorCopy>}
      {compatibleInput && <VectorCopy as="span">中文兼容输入：即时编辑中当前段落使用原生输入，其余内容即时排版；支持格式命令和公共撤销。</VectorCopy>}
      <VectorCopy as="label">字体<VectorSelect aria-label="编辑字体" value={appearance.font} onChange={event => { void settings.getState().change({ font: event.target.value as typeof appearance.font }); }}><option value="mono">等宽</option><option value="sans">无衬线</option><option value="serif">衬线</option></VectorSelect></VectorCopy>
      <VectorCopy as="label">字号<VectorSelect aria-label="编辑字号" value={appearance.fontSize} onChange={event => { void settings.getState().change({ fontSize: Number(event.target.value) }); }}>{Array.from({ length: 17 }, (_, i) => i + 12).map(size => <option key={size} value={size}>{size}px</option>)}</VectorSelect></VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.wrap} onChange={event => { void settings.getState().change({ wrap: event.target.checked }); }} />自动换行</VectorCopy>
      <VectorCopy as="label" title="在源码和分栏中把当前写作行锚定到编辑区约 40% 高度"><VectorToggle type="checkbox" checked={appearance.typewriter} onChange={event => { void settings.getState().change({ typewriter: event.target.checked }); }} />打字机模式</VectorCopy>
      <VectorCopy as="label" title="在源码和分栏中淡化当前行上下的正文，不移动光标"><VectorToggle type="checkbox" checked={appearance.focusWritingLine} onChange={event => { void settings.getState().change({ focusWritingLine: event.target.checked }); }} />聚焦当前行</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.quickNavigation} onChange={event => { void settings.getState().change({ quickNavigation: event.target.checked }); }} />左侧快速导航</VectorCopy>
      <VectorCopy as="label">快速导航样式<VectorSelect aria-label="快速导航样式" value={appearance.quickNavigationStyle} onChange={event => { void settings.getState().change({ quickNavigationStyle: event.target.value === 'classic' ? 'classic' : 'branch' }); }}><option value="branch">枝状细条</option><option value="classic">经典细条</option></VectorSelect></VectorCopy>
      {!appearance.quickNavigation && <VectorButton type="button" onClick={() => { setSettingsOpen(false); setOutlineOpen(true); }}>展开文档目录</VectorButton>}
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.codeLineNumbers} onChange={event => { void settings.getState().change({ codeLineNumbers: event.target.checked }); }} />代码块行号</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.previewHeadingNumbers} onChange={event => { void settings.getState().change({ previewHeadingNumbers: event.target.checked }); }} />预览标题编号</VectorCopy>
      <VectorCopy as="label">编辑宽度<VectorPaintInput aria-label="编辑宽度" type="range" min="480" max="1200" step="10" value={appearance.width} onChange={event => { void settings.getState().change({ width: Number(event.target.value) }); }} />{appearance.width}px</VectorCopy>
      <VectorCopy as="label">源码比例<VectorPaintInput aria-label="分栏比例" type="range" min="30" max="70" value={appearance.split} onChange={event => { void settings.getState().change({ split: Number(event.target.value) }); }} />{appearance.split}%</VectorCopy>
      <VectorCopy as="label"><VectorToggle type="checkbox" checked={appearance.sync} onChange={event => { void settings.getState().change({ sync: event.target.checked }); }} />双向滚动同步（仅分栏）</VectorCopy>
      <VectorCopy as="span" role="status">{settingsStatus === 'saved' ? '外观已保存' : settingsStatus === 'saving' ? '外观保存中…' : settingsStatus === 'loading' ? '正在读取外观…' : ''}</VectorCopy>
    </VectorCopy>;
}
