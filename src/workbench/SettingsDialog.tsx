import { VectorButton } from '../ui/VectorButton';
import { useStore } from 'zustand';
import { markdownSettings } from '../editor/markdownSettings';
import { WorkspaceDialog } from './WorkspaceDialog';

export function SettingsDialog({ close, theme, toggleTheme }: { close(): void; theme: string; toggleTheme(): void }) {
  const state = useStore(markdownSettings);
  return <WorkspaceDialog title="工作台设置" description="编辑设置与正文分别保存，切换外观不会替换编辑会话。AI 服务与上传范围在 AI 审核中配置。" close={close}>
    <label>主题<VectorButton type="button" onClick={toggleTheme}>{theme === 'dark' ? '深色 · 切换到浅色' : '浅色 · 切换到深色'}</VectorButton></label>
    <label>正文输入方式<select value={state.value.inputMode} onChange={e => void state.change({ inputMode: e.target.value as typeof state.value.inputMode })}><option value="auto">自动</option><option value="standard">标准</option><option value="compatible">中文兼容</option></select></label>
    <label>编辑字体<select value={state.value.font} onChange={e => void state.change({ font: e.target.value as typeof state.value.font })}><option value="mono">等宽</option><option value="sans">无衬线</option><option value="serif">衬线</option></select></label>
    <label>字号<select value={state.value.fontSize} onChange={e => void state.change({ fontSize: Number(e.target.value) })}>{Array.from({ length: 17 }, (_, i) => <option key={i + 12} value={i + 12}>{i + 12} px</option>)}</select></label>
    <label className="inline-label"><input type="checkbox" checked={state.value.wrap} onChange={e => void state.change({ wrap: e.target.checked })} />自动换行</label>
    <label>Tab 键行为<select value={state.value.tabMovesFocus ? 'focus' : 'edit'} onChange={e => void state.change({ tabMovesFocus: e.target.value === 'focus' })}><option value="edit">编辑（缩进 / 结构操作）</option><option value="focus">仅移动焦点</option></select></label>
    <label>列表与引用行 Tab<select value={state.value.tabOnList} onChange={e => void state.change({ tabOnList: e.target.value as typeof state.value.tabOnList })}><option value="demote">降级列表 / 加深引用</option><option value="indent">普通缩进</option></select></label>
    <label>缩进宽度<select value={state.value.indentSize} onChange={e => void state.change({ indentSize: Number(e.target.value) })}>{[2, 4, 8].map(size => <option key={size} value={size}>{size}</option>)}</select></label>
    <label className="inline-label"><input type="checkbox" checked={state.value.indentSpaces} onChange={e => void state.change({ indentSpaces: e.target.checked })} />缩进使用空格（否则制表符）</label>
    <p role="status">{state.status === 'saved' ? '设置已保存在本机' : state.status === 'saving' ? '正在保存设置…' : state.status === 'loading' ? '正在读取设置…' : '设置保存失败'}</p>
    {state.error && <p role="alert">{state.error}<VectorButton type="button" onClick={() => void state.retry()}>重试设置保存</VectorButton></p>}
    <div className="dialog-actions"><VectorButton type="button" onClick={close}>关闭设置</VectorButton></div>
  </WorkspaceDialog>;
}
