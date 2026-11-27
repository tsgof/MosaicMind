import { autoUpdate, offset, shift, size, useFloating } from '@floating-ui/react';
import { Ban, Check, Pencil, RotateCcw, X } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { defaultWritingShortcuts, writingShortcutCommands, reservedSearchOwner, writingShortcutFromEvent, writingShortcutLabel, writingShortcutUsesMeta,
  writingShortcutOwner, type WritingShortcutCommand, type WritingShortcutKey } from '../markdownShortcutSettings';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { MarkdownBuiltinShortcuts } from './MarkdownBuiltinShortcuts';
import './markdownShortcutHelp.css';

const commands = Object.keys(writingShortcutCommands) as WritingShortcutCommand[];
const tabs = ['custom', 'static'] as const;
type Props = Pick<CherryEditorPanelModel, 'appearance' | 'settings' | 'settingsStatus' | 'writingPrototype' | 'settingsError'> & {
  anchor: HTMLButtonElement; close: () => void;
};

function Keycaps({ chord }: { chord: WritingShortcutKey | null }) {
  return chord ? writingShortcutLabel(chord).split('+').map((key, index) =>
    <span key={key}>{index > 0 && <span className="shortcut-split">+</span>}<kbd>{key}</kbd></span>) : <span>未绑定</span>;
}

export function MarkdownShortcutHelp({ appearance, settings, settingsStatus, writingPrototype, settingsError, anchor, close }: Props) {
  const { writingShortcuts: shortcuts, writingShortcutsEnabled: enabled } = appearance;
  const [tab, setTab] = useState<(typeof tabs)[number]>('custom');
  const [recording, setRecording] = useState<WritingShortcutCommand | null>(null);
  const [candidate, setCandidate] = useState<WritingShortcutKey | null>(null);
  const [feedback, setFeedback] = useState('');
  const buttons = useRef<Partial<Record<WritingShortcutCommand, HTMLButtonElement>>>({});
  const tabButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const { refs, floatingStyles, isPositioned } = useFloating({ elements: { reference: anchor }, placement: 'bottom', strategy: 'fixed',
    whileElementsMounted: autoUpdate, middleware: [offset(2), shift({ padding: 6 }), size({ padding: 6, apply({ availableHeight, elements }) {
      elements.floating.style.maxHeight = `${Math.max(0, availableHeight)}px`;
    } })] });
  const { floating } = refs;
  const closeRef = useRef(close);
  useLayoutEffect(() => { closeRef.current = close; }, [close]);
  useLayoutEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!floating.current?.contains(event.target as Node) && !anchor.contains(event.target as Node)) closeRef.current();
    };
    anchor.ownerDocument.addEventListener('pointerdown', outside, true);
    return () => anchor.ownerDocument.removeEventListener('pointerdown', outside, true);
  }, [anchor, floating]);
  useLayoutEffect(() => { if (isPositioned) tabButtons.current[0]?.focus({ preventScroll: true }); }, [isPositioned]);

  function finish(message = '') { setRecording(null); setCandidate(null); setFeedback(message); }
  function start(id: WritingShortcutCommand) { setRecording(id); setCandidate(null); setFeedback(''); buttons.current[id]?.focus(); }
  function conflict(id: WritingShortcutCommand, key: WritingShortcutKey) {
    const owner = reservedSearchOwner(key) ?? writingShortcutOwner(settings.getState().value.writingShortcuts, key);
    if (!owner || owner === id) return false;
    setFeedback(`${writingShortcutLabel(key)} 已用于${writingShortcutCommands[owner]}。`);
    return true;
  }
  function commit(id: WritingShortcutCommand) {
    const value = settings.getState().value;
    if (!candidate || !value.writingShortcutsEnabled || conflict(id, candidate)) return;
    if (value.writingShortcuts[id] !== candidate) void settings.getState().change({ writingShortcuts: { ...value.writingShortcuts, [id]: candidate } });
    buttons.current[id]?.focus({ preventScroll: true });
    finish(`${writingShortcutCommands[id]}：${writingShortcutLabel(candidate)}`);
  }
  function record(event: KeyboardEvent<HTMLButtonElement>, id: WritingShortcutCommand) {
    const native = event.nativeEvent;
    if (recording !== id || event.key === 'Tab' || native.isComposing || native.keyCode === 229) return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === 'Escape') { finish(); return; }
    if (event.repeat || ['Control', 'Meta', 'Shift', 'Alt', 'AltGraph'].includes(event.key)) return;
    if (event.key === 'Enter') { commit(id); return; }
    if (event.key === 'Backspace') { setCandidate(null); setFeedback(''); return; }
    const key = writingShortcutFromEvent(native);
    setCandidate(key);
    if (!key) setFeedback(writingShortcutUsesMeta() ? '可用组合：⌘+B/I、⌘+Shift+1–9/Y。' :
      '可用组合：Ctrl+B/I、Ctrl+Shift+1–9/Y、Alt+1–4。');
    else if (!conflict(id, key)) setFeedback('');
  }

  const loading = settingsStatus === 'loading';
  return createPortal(<div ref={refs.setFloating} className="markdown-shortcut-help cherry-shortcut-key-config-panel-wrapper" role="dialog"
    aria-label="快捷键设置" style={{ ...floatingStyles, visibility: isPositioned ? 'visible' : 'hidden' }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229 || event.key !== 'Escape') return;
      event.preventDefault(); event.stopPropagation();
      if (recording) { buttons.current[recording]?.focus({ preventScroll: true }); finish(); }
      else { close(); anchor.focus({ preventScroll: true }); }
    }}>
    <div className="shortcut-panel-settings">
      <button type="button" disabled={loading} onClick={() => { finish(); void settings.getState().change({ writingShortcutsEnabled: !settings.getState().value.writingShortcutsEnabled }); }}>
        {enabled ? <Ban /> : <Check />}{enabled ? '禁用自定义快捷键' : '启用自定义快捷键'}</button>
      <button type="button" disabled={loading} onClick={() => { finish('已恢复默认键位。'); void settings.getState().change({ writingShortcuts: defaultWritingShortcuts, writingShortcutsEnabled: true }); }}><RotateCcw />恢复默认配置</button>
    </div>
    <div className="shortcut-tabs" role="tablist" aria-label="快捷键类别">{tabs.map((item, index) => <button key={item}
      ref={node => { tabButtons.current[index] = node; }} type="button" role="tab" id={`shortcut-tab-${item}`} aria-controls={`shortcut-panel-${item}`}
      tabIndex={tab === item ? 0 : -1} aria-selected={tab === item} onClick={() => { finish(); setTab(item); }}
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1 : 1 - index;
        event.preventDefault(); finish(); setTab(tabs[next]!); tabButtons.current[next]?.focus();
      }}>{index === 0 ? '自定义快捷键' : '内置快捷键'}</button>)}</div>
    <div className="shortcut-panels">
      <div hidden={tab !== 'custom'} role="tabpanel" id="shortcut-panel-custom" aria-labelledby="shortcut-tab-custom">
        <ul className="cherry-shortcut-key-config-panel-ul">{commands.map(id => {
          const editing = recording === id, key = shortcuts[id], label = writingShortcutCommands[id];
          return <li key={id} className={`shortcut-key-item${editing ? ' editing' : ''}`}
            onBlur={event => { if (editing && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) finish(); }}>
            <span>{label}</span><div className="shortcut-key-right">
              {!editing && <button className="shortcut-edit" type="button" tabIndex={-1} disabled={!enabled || loading}
                aria-label={`编辑${label}快捷键`} title={`编辑${label}快捷键`} onClick={() => start(id)}><Pencil /></button>}
              <button ref={node => { if (node) buttons.current[id] = node; else delete buttons.current[id]; }} type="button"
                className="shortcut-key-config-panel-kbd" disabled={!enabled || loading} data-shortcut-recorder={editing || undefined}
                aria-label={editing ? `正在录入${label}快捷键` : `录入${label}快捷键：${key ? writingShortcutLabel(key) : '未绑定'}`}
                onClick={event => { if (!editing && event.detail === 0) start(id); }} onDoubleClick={() => start(id)} onKeyDown={event => record(event, id)}>
                {editing && !candidate ? '按下组合键' : <Keycaps chord={editing ? candidate : key} />}</button>
              {editing ? <>
                <button type="button" tabIndex={-1} className="shortcut-action save" aria-disabled={!candidate} aria-label={`保存${label}快捷键`} title="保存" onClick={() => commit(id)}><Check /></button>
                <button type="button" tabIndex={-1} className="shortcut-action cancel" aria-label={`取消录入${label}快捷键`} title="取消" onClick={() => { buttons.current[id]?.focus(); finish(); }}><X /></button>
              </> : key && <button className="shortcut-unbind" type="button" disabled={!enabled || loading} aria-label={`禁用${label}快捷键`} title={`禁用${label}快捷键`}
                onClick={() => { buttons.current[id]?.focus(); void settings.getState().change({ writingShortcuts: { ...settings.getState().value.writingShortcuts, [id]: null } }); finish(`已禁用${label}快捷键。`); }}><X /></button>}
            </div></li>;
        })}</ul>
      </div>
      <div hidden={tab !== 'static'} role="tabpanel" id="shortcut-panel-static" aria-labelledby="shortcut-tab-static"><MarkdownBuiltinShortcuts writingPrototype={writingPrototype} /></div>
    </div>
    {settingsError && <div className="shortcut-panel-tips" role="alert">{settingsError} <button type="button" onClick={() => void settings.getState().retry()}>重试</button></div>}
    <div className="shortcut-panel-tips" role="status">{feedback || (tab === 'static' ? '内置快捷键不可在此修改' : !enabled ? '自定义快捷键已停用；查找和替换使用默认键' : recording ? 'Enter 保存，Esc 取消' : '双击键帽或点编辑录入')}</div>
  </div>, anchor.ownerDocument.body);
}
