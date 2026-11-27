import { isBodyPanelKind } from '../markdownBodyPanelInsert';
import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { ArrowLeft, Bold, ChartNoAxesColumn, FileSearch, Heading, Italic, Link2, List, ListChecks, ListOrdered, Pilcrow, PencilLine, Plus, Table2, Workflow } from 'lucide-react';
import { VectorButton } from '../../ui/VectorButton';
import { analyzeMarkdown } from '../../services/markdownPipeline';
import { queryMarkdownTables } from '../markdownTables';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { WritingDiagramPreview } from './WritingDiagramPreview';
import { WritingPinyin } from './WritingPinyin';
import { WritingMenu } from './WritingMenu';
import { WritingInsertMenu, WritingParagraphMenu, WritingTextMenu } from './WritingFormatMenus';
import { prepareWritingLink } from './writingLink';
import { prepareWritingFormulaTemplate } from './writingFormulaTemplate';
import { CherryFormulaTemplatePicker } from './CherryFormulaTemplatePicker';
import { bold, italic, headings, lists, newTable, diagramGroups, canApplyWritingFormat, type WritingEntry, type WritingFormat } from './writingFormats';
import './markdownWritingToolbar.css';

const names = { heading: '标题', list: '列表', table: '表格', diagram: '图示', insert: '插入', text: '文字', paragraph: '段落', link: '链接' };
type Menu = keyof typeof names;
const icons = { heading: Heading, list: List, table: Table2, diagram: Workflow, insert: Plus, text: PencilLine, paragraph: Pilcrow, link: Link2 };
const listSamples = { bullet: [List, '-'], ordered: [ListOrdered, '1.'], task: [ListChecks, '- [ ]'] } as const;
type ObjectKind = 'table' | 'diagram' | 'chart';
type ObjectEntry = ObjectKind | 'diagram-card';

export type WritingToolbarHandle = { openEntry(entry: WritingEntry): void };

export function MarkdownWritingToolbar({ model, resources, openChart, openTableSize, ref }: {
  ref: Ref<WritingToolbarHandle>;
  model: CherryEditorPanelModel; resources(): void; openTableSize(anchor: HTMLElement): void; openChart(offset: number, version: number): void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<Menu | null>(null);
  const [objects, setObjects] = useState<{ kind: ObjectKind; entry: ObjectEntry; choices: { label: string; invoke(): void }[] }>();
  const returnTo = useRef<ObjectEntry | null>(null);
  useLayoutEffect(() => {
    if (objects || !returnTo.current) return;
    root.current?.querySelector<HTMLButtonElement>(`[data-writing-object-entry="${returnTo.current}"]`)?.focus();
    returnTo.current = null;
  }, [objects]);
  const [search, setSearch] = useState('');
  const groups = diagramGroups.map(group => ({ ...group, entries: group.entries.filter(item => (group.label + item.label).includes(search.trim())) }));
  const [link, setLink] = useState<ReturnType<typeof prepareWritingLink>>();
  const [address, setAddress] = useState(''), [error, setError] = useState('');
  const [formula, setFormula] = useState<{ anchor: HTMLElement; intent: ReturnType<typeof prepareWritingFormulaTemplate> }>();
  const { view, composing, canEdit, store, run, setNotice } = model;
  const blocked = () => !canEdit.current || !view.current || view.current.state.readOnly || composing.current || view.current.compositionStarted ||
    store.getState().closing || !!store.getState().session?.composing || !!document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]');
  const close = () => { returnTo.current = null; setOpen(null); setObjects(undefined); setLink(undefined); setSearch(''); };
  const invoke = (action: () => void) => { if (!blocked()) { close(); action(); } };
  const format = ({ action }: WritingFormat) => {
    const instance = view.current;
    if (instance && (isBodyPanelKind(action.kind) || canApplyWritingFormat(instance.state))) run(action);
    else setNotice('写作栏仅操作单一选区，代码和 HTML 范围请使用源码。');
  };
  const actions = (items: WritingFormat[]) => items.map(item => <div key={item.id} className="writing-menu-entry">
    <VectorButton type="button" aria-label={item.label} onClick={() => invoke(() => format(item))}>{writingMenuLabel(item)}</VectorButton>
  </div>);
  const applyFormat = (item: WritingFormat) => invoke(() => format(item));
  const openFormula = () => {
    const anchor = root.current?.querySelector<HTMLElement>('[data-writing-trigger="插入"]');
    if (!anchor || blocked()) return;
    try { const intent = prepareWritingFormulaTemplate(model); close(); setFormula({ anchor, intent }); }
    catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  };
  const pick = (kind: ObjectKind, entry: ObjectEntry = kind) => {
    const session = store.getState().session, content = session?.draft.content;
    if (blocked() || !session || content?.format !== 'markdown') return;
    const { source } = content, version = session.localVersion;
    const fixed = (callback: () => void) => () => {
      if (store.getState().session !== session || session.localVersion !== version || session.draft.content !== content) {
        setNotice('对象清单已过期，请重新打开后选择。'); return;
      }
      callback();
    };
    try {
      const choices = kind !== 'diagram' ? queryMarkdownTables(source).map(table => ({
        label: `第 ${table.line} 行 · ${table.rows[0]?.join(' / ').slice(0, 60) || '无表头'}`,
        invoke: fixed(() => kind === 'chart' ? openChart(table.from, version) : model.openTable(table.from, version)),
      })) : analyzeMarkdown(source, 'references').ast.children.flatMap(node => {
        if (node.type !== 'code' || node.lang?.toLowerCase() !== 'mermaid' || !node.position) return [];
        const { line, column } = node.position.start;
        return [{ label: `第 ${line} 行 · 查看源码 · ${node.value.split('\n')[0]?.slice(0, 45) ?? ''}`,
          invoke: fixed(() => model.locateMermaidSource({ line, column })) }];
      });
      setObjects({ kind, entry, choices });
    } catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); }
  };
  const picker = () => <>
    <VectorButton type="button" ref={focusWhenMounted} onClick={back}><ArrowLeft size={14} aria-hidden="true" />返回</VectorButton>
    <p className="writing-group-label">{objects?.kind === 'chart' ? '选择制图数据来源' : objects?.kind === 'diagram' ? '文中图示' : '文中表格'}</p>
    {objects?.choices.length ? objects.choices.map(item => <VectorButton type="button" key={item.label} onClick={() => invoke(item.invoke)}>{item.label}</VectorButton>) :
      <p>{objects?.kind === 'diagram' ? '没有可定位的顶层 Mermaid 图示。' : '没有可编辑的顶层 GFM 表格。'}</p>}
  </>;
  function back() {
    returnTo.current = objects?.entry ?? null;
    setObjects(undefined);
  }
  const show = (key: Menu) => {
    if (blocked()) return false;
    close();
    if (key === 'link') {
      try { const next = prepareWritingLink(model); setLink(next); setAddress(next.address); setError(''); }
      catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); return false; }
    }
    setOpen(key);
    return true;
  };
  useImperativeHandle(ref, () => ({ openEntry(entry) {
    if (blocked()) return;
    if (entry === 'resources') { invoke(resources); return; }
    const key = entry === 'chart' ? 'diagram' : entry;
    if (!show(key)) return;
    root.current?.querySelector<HTMLButtonElement>(`[data-writing-trigger="${names[key]}"]`)?.focus({ preventScroll: true });
    if (entry !== 'link') pick(entry);
  } }));
  const menu = (key: Menu, children: React.ReactNode) => <WritingMenu label={names[key]} icon={icons[key]} maxHeight={key === 'diagram' || key === 'text' || key === 'insert' ? 500 : undefined} open={open === key}
    toggle={() => { if (blocked()) return false; if (open !== key) return show(key); close(); return true; }} close={() => { if (open === key) close(); }} back={objects ? back : key === 'link' && link ? () => { close(); link.focus(); } : undefined}>{children}</WritingMenu>;
  const icon = (item: WritingFormat, children: React.ReactNode) => <span className="writing-icon-action">
    <VectorButton type="button" aria-label={item.label} onMouseDown={event => event.preventDefault()} onClick={() => invoke(() => format(item))}>{children}</VectorButton>
    <span className="writing-icon-hint" aria-hidden="true">{item.label}</span>
  </span>;
  if (model.disabled || model.mode === 'preview') return null;
  return <div ref={root} className="markdown-writing-tools" role="group" aria-label="Markdown 写作工具">
    <div className="writing-tool-group">
      {menu('heading', actions(headings))}
      <WritingPinyin model={model} />
      {menu('list', actions(lists))}
    </div>
    <div className="writing-tool-group">
      {icon(bold, <Bold size={15} aria-hidden="true" />)}{icon(italic, <Italic size={15} aria-hidden="true" />)}
      {menu('link', link && <form className="markdown-writing-link" onSubmit={event => {
        event.preventDefault(); event.stopPropagation();
        if (blocked()) return;
        try { link.apply(address); close(); link.focus(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>
        <label>链接地址<input ref={focusWhenMounted} value={address} maxLength={4096} onChange={event => { setAddress(event.target.value); setError(''); }} /></label>
        {error && <p role="alert">{error}</p>}
        <div className="writing-link-actions"><VectorButton type="submit"><Link2 size={14} aria-hidden="true" />{link.label}</VectorButton>
          <VectorButton type="button" onClick={() => { close(); link.focus(); }}>取消</VectorButton></div>
      </form>)}
    </div>
    <div className="writing-tool-group writing-tool-objects">
      {menu('table', objects?.kind === 'table' ? picker() : <div className="writing-menu-actions"><VectorButton type="button" onClick={() => { const anchor = root.current?.querySelector<HTMLElement>(`[data-writing-trigger="表格"]`); if (anchor) invoke(() => openTableSize(anchor)); }}><Table2 size={15} aria-hidden="true" />新建表格</VectorButton>{actions([{ ...newTable, label: '快速插表' }])}<VectorButton type="button" data-writing-object-entry="table" onClick={() => pick('table')}><FileSearch size={14} aria-hidden="true" />文中表格…</VectorButton></div>)}
      {menu('diagram', objects ? picker() : <>
        <div className="writing-menu-actions writing-diagram-actions">
          <VectorButton type="button" data-writing-object-entry="diagram" onClick={() => pick('diagram')}><FileSearch size={14} aria-hidden="true" />文中图示…</VectorButton>
          <VectorButton type="button" data-writing-object-entry="chart" onClick={() => pick('chart')}><ChartNoAxesColumn size={14} aria-hidden="true" />从文中表格制图…</VectorButton>
        </div>
        <label className="writing-diagram-search">搜索图型<input type="search" value={search} placeholder="流程、时序、甘特…" onChange={event => setSearch(event.target.value)} /></label>
        {search.trim() && !groups.some(group => group.entries.length) && <p role="status">没有匹配的图型</p>}
        {groups.map(group => group.entries.length > 0 && <div className="writing-diagram-group" key={group.label} role="group" aria-label={group.label}>
          <p className="writing-menu-section" aria-hidden="true">{group.label}</p>
          <div className="writing-diagram-grid">
            {group.entries.map(item => <VectorButton key={item.id} type="button" className="writing-diagram-template" onClick={() => invoke(() => format(item))}>
              <WritingDiagramPreview type={item.action.diagram} /><span>{item.label}</span>
            </VectorButton>)}
            {group.id === 'planning' && !search.trim() && <VectorButton type="button" className="writing-diagram-template"
              data-writing-object-entry="diagram-card" onClick={() => pick('diagram', 'diagram-card')}>
              <FileSearch className="writing-diagram-preview" aria-hidden="true" /><span>已有图示…</span>
            </VectorButton>}
          </div>
        </div>)}
      </>)}
      {menu('insert', <WritingInsertMenu apply={applyFormat} resources={() => invoke(resources)} formula={openFormula} />)}
      {menu('text', <WritingTextMenu apply={applyFormat} />)}
      {menu('paragraph', <WritingParagraphMenu apply={applyFormat} image={() => invoke(() => model.openImage())} />)}
    </div>
    {formula && <CherryFormulaTemplatePicker anchor={formula.anchor} dismiss={restore => {
      setFormula(undefined); if (restore) formula.anchor.focus({ preventScroll: true });
    }} select={templateId => {
      setFormula(undefined);
      try { formula.intent.apply(templateId); formula.intent.focus(); }
      catch (reason) { setNotice(reason instanceof Error ? reason.message : String(reason)); formula.anchor.focus({ preventScroll: true }); }
    }} />}
  </div>;
}
function focusWhenMounted(node: HTMLElement | null) { node?.focus({ preventScroll: true }); }

function writingMenuLabel({ action, label }: WritingFormat) {
  if (action.kind === 'heading') {
    return <><span className="writing-menu-level" data-level={action.level} aria-hidden="true">H{action.level}</span>
      <span>{label.split(' · ')[1]}</span><code className="writing-menu-syntax" aria-hidden="true">{'#'.repeat(action.level)}</code></>;
  }
  if (action.kind === 'basic' && (action.command === 'bullet' || action.command === 'ordered' || action.command === 'task')) {
    const [Icon, syntax] = listSamples[action.command];
    return <><Icon className="writing-menu-level" size={15} aria-hidden="true" /><span>{label}</span>
      <code className="writing-menu-syntax" aria-hidden="true">{syntax}</code></>;
  }
  return action.kind === 'basic' && action.command === 'table' ? <><Plus size={15} aria-hidden="true" />{label}</> : label;
}
