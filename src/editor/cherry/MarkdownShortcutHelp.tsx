import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorField } from '../../ui/VectorField';
import {
  defaultWritingShortcuts, writingShortcutCommands, writingShortcutFromEvent, writingShortcutLabel, writingShortcutOwner,
  type WritingShortcutCommand, type WritingShortcuts,
} from '../markdownShortcutSettings';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import './markdownShortcutHelp.css';

const commands = Object.keys(writingShortcutCommands) as WritingShortcutCommand[];

type Props = Pick<CherryEditorPanelModel, 'appearance' | 'settings' | 'settingsStatus' | 'writingPrototype'> & { close: () => void };

export function MarkdownShortcutHelp({ appearance, settings, settingsStatus, writingPrototype, close }: Props) {
  const shortcuts = appearance.writingShortcuts;
  const [recording, setRecording] = useState<WritingShortcutCommand | null>(null);
  const [feedback, setFeedback] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => { first.current?.focus({ preventScroll: true }); }, []);
  useLayoutEffect(() => { if (recording) input.current?.focus(); }, [recording]);

  function finish(message = '') {
    setRecording(null);
    trigger.current?.focus({ preventScroll: true });
    setFeedback(message);
  }
  function record(event: KeyboardEvent<HTMLInputElement>) {
    if (!recording || event.key === 'Tab' || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Escape') { finish(); return; }
    if (event.repeat || ['Control', 'Meta', 'Shift', 'Alt'].includes(event.key)) return;
    const key = writingShortcutFromEvent(event.nativeEvent);
    if (!key) { setFeedback('此组合键不可用，请使用下方列出的录入范围。'); return; }
    const current = settings.getState().value.writingShortcuts;
    const owner = writingShortcutOwner(current, key);
    if (owner && owner !== recording) {
      setFeedback(`${writingShortcutLabel(key)} 已用于${writingShortcutCommands[owner]}。`);
      return;
    }
    if (current[recording] !== key) apply({ ...current, [recording]: key });
    finish(`${writingShortcutCommands[recording]}：${writingShortcutLabel(key)}`);
  }
  function apply(value: WritingShortcuts) { void settings.getState().change({ writingShortcuts: value }); }

  return <VectorCopy as="div" className="markdown-help markdown-shortcut-help">
    <div className="markdown-shortcut-actions" role="group" aria-label="Markdown 格式快捷键">
      <strong>格式快捷键</strong>
      <VectorButton type="button" disabled={settingsStatus === 'loading' || commands.every(id => shortcuts[id] === defaultWritingShortcuts[id])}
        onClick={() => { apply(defaultWritingShortcuts); first.current?.focus({ preventScroll: true }); setFeedback('已恢复默认键位。'); }}>恢复默认</VectorButton>
    </div>
    <dl className="markdown-shortcut-list">
      {commands.map(id => {
        const key = shortcuts[id], label = writingShortcutCommands[id];
        return <div key={id}>
          <dt>{label}</dt>
          <dd><VectorButton ref={id === 'bold' ? first : null} type="button" disabled={settingsStatus === 'loading'} aria-label={`录入${label}快捷键：${key ? writingShortcutLabel(key) : '未绑定'}`}
            onClick={event => { trigger.current = event.currentTarget; setFeedback(''); setRecording(id); }}>{key ? writingShortcutLabel(key) : '录入'}</VectorButton>
          {key && <VectorButton type="button" aria-label={`禁用${label}快捷键`} onClick={event => {
            const button = event.currentTarget.parentElement?.querySelector('button');
            apply({ ...settings.getState().value.writingShortcuts, [id]: null });
            button?.focus({ preventScroll: true });
            setFeedback(`已禁用${label}快捷键。`);
          }}>禁用</VectorButton>}</dd>
          {recording === id && <dd className="markdown-shortcut-input">
            <VectorField ref={input} readOnly value="按下组合键" aria-label={`正在录入${label}快捷键`} aria-describedby="markdown-shortcut-allowed"
              data-shortcut-recorder="" onBlur={() => setRecording(null)} onKeyDown={record} />
          </dd>}
        </div>;
      })}
    </dl>
    <p id="markdown-shortcut-allowed">可录入 {writingShortcutLabel('Mod-b')}、{writingShortcutLabel('Mod-i')} 或 {writingShortcutLabel('Mod-Shift-7')} / 8 / 9。Esc 取消。</p>
    {feedback && <p role="status">{feedback}</p>}
    <details><summary>其他快捷键与写作提示</summary>
      <p>N/K/S：新建／工作区搜索／保存（Ctrl 或 ⌘）；F/H：当前文档查找／替换；Z、Shift+Z 或 Ctrl+Y：撤销／重做；Tab/Shift+Tab：缩进；Ctrl+Shift+?：帮助。</p>
      <p>Ctrl+V：Word／网页富内容转 Markdown；Ctrl+Shift+V：纯文本；粘贴后 Alt+Shift+F10：切换格式。图片须通过插入资源确认。</p>
      <p>源码查找 Enter：下一项，Shift+Enter：换行；阅读查找 Enter / Shift+Enter：下一个／上一个，Esc 返回正文。</p>
      <p>Alt+F10：打开空行插入栏或选区浮条，Esc 回正文；Ctrl+Shift+F10：当前段落操作。输入三个反引号选择围栏语言。</p>
      <p>Ctrl+Alt+Enter：编辑光标处的表格或受管图片。即时编辑链接 Ctrl+单击或 Ctrl+Enter 打开；图片按钮进入源码。</p>
      <p>{writingPrototype ? '从“表格 → 文中表格”选择目标，或在分栏中直接编辑此表格。可视表格' : '工具栏“表格”打开可视编辑，'}支持单元格、增删行列与对齐，应用后共用正文撤销。</p>
    </details>
    <VectorButton type="button" onClick={close}>关闭帮助</VectorButton>
  </VectorCopy>;
}
