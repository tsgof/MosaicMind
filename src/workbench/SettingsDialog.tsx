import { VectorToggle } from '../ui/VectorToggle';
import { VectorSelect } from '../ui/VectorSelect';
import { VectorCopy } from '../ui/VectorCopy';
import { VectorButton } from '../ui/VectorButton';
import { useStore } from 'zustand';
import { markdownSettings } from '../editor/markdownSettings';
import { EditorAppearanceSettings } from './EditorAppearanceSettings';
import type { ThemePreference } from '../useTheme';
import { WorkspaceDialog } from './WorkspaceDialog';

export function SettingsDialog({ close, preference, setPreference, settings = markdownSettings }: { close(): void; preference: ThemePreference; setPreference(theme: ThemePreference): void; settings?: typeof markdownSettings }) {
  const state = useStore(settings);
  return (
    <WorkspaceDialog
      title="工作台设置"
      className="editor-workbench-settings"
      description="编辑设置与正文分别保存，切换外观不会替换编辑会话。AI 服务与上传范围在 AI 审核中配置。"
      close={close}
      closeButton
    >
      <div className="workbench-settings-scroll">
      <EditorAppearanceSettings settings={settings} preference={preference} setPreference={setPreference} />
      <VectorCopy as="label">
        正文输入方式
        <VectorSelect
          value={state.value.inputMode}
          onChange={(e) => void state.change({ inputMode: e.target.value as typeof state.value.inputMode })}
        >
          <option value="auto">自动</option>
          <option value="standard">标准</option>
          <option value="compatible">中文兼容</option>
        </VectorSelect>
      </VectorCopy>
      {state.inputModeError && <VectorCopy as="p" role="alert">{state.inputModeError}</VectorCopy>}
      <VectorCopy as="label">
        编辑字体
        <VectorSelect
          value={state.value.font}
          onChange={(e) => void state.change({ font: e.target.value as typeof state.value.font })}
        >
          <option value="mono">等宽</option>
          <option value="sans">无衬线</option>
          <option value="serif">衬线</option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        字号
        <VectorSelect
          value={state.value.fontSize}
          onChange={(e) => void state.change({ fontSize: Number(e.target.value) })}
        >
          {Array.from({ length: 17 }, (_, i) => (
            <option key={i + 12} value={i + 12}>
              {i + 12} px
            </option>
          ))}
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label" className="inline-label">
        <VectorToggle
          type="checkbox"
          checked={state.value.wrap}
          onChange={(e) => void state.change({ wrap: e.target.checked })}
        />
        自动换行
      </VectorCopy>
      <VectorCopy as="label">
        Tab 键行为
        <VectorSelect
          value={state.value.tabMovesFocus ? 'focus' : 'edit'}
          onChange={(e) => void state.change({ tabMovesFocus: e.target.value === 'focus' })}
        >
          <option value="edit">编辑（缩进 / 结构操作）</option>
          <option value="focus">仅移动焦点</option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        列表与引用行 Tab
        <VectorSelect
          value={state.value.tabOnList}
          onChange={(e) => void state.change({ tabOnList: e.target.value as typeof state.value.tabOnList })}
        >
          <option value="demote">降级列表 / 加深引用</option>
          <option value="indent">普通缩进</option>
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label">
        缩进宽度
        <VectorSelect
          value={state.value.indentSize}
          onChange={(e) => void state.change({ indentSize: Number(e.target.value) })}
        >
          {[2, 4, 8].map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </VectorSelect>
      </VectorCopy>
      <VectorCopy as="label" className="inline-label">
        <VectorToggle
          type="checkbox"
          checked={state.value.indentSpaces}
          onChange={(e) => void state.change({ indentSpaces: e.target.checked })}
        />
        缩进使用空格（否则制表符）
      </VectorCopy>
      </div>
      <footer className="workbench-settings-footer">
      <VectorCopy as="p" role="status">
        {state.status === 'saved'
          ? '设置已自动保存'
          : state.status === 'saving'
            ? '正在保存设置…'
            : state.status === 'loading'
              ? '正在读取设置…'
              : '设置保存失败'}
      </VectorCopy>
      {state.error && (
        <VectorCopy as="p" role="alert">
          {state.error}
          <VectorButton type="button" onClick={() => void state.retry()}>
            重试设置保存
          </VectorButton>
        </VectorCopy>
      )}
      <div className="dialog-actions">
        <VectorButton type="button" onClick={close}>
          关闭设置
        </VectorButton>
      </div>
      </footer>
    </WorkspaceDialog>
  );
}
