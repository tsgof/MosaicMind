import { VectorBox } from '../../ui/VectorBox';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  AlignLeft,
  Bold,
  ChevronDown,
  Code,
  Heading,
  IndentDecrease,
  IndentIncrease,
  Info,
  Italic,
  List,
  Network,
  Search,
  Sigma,
  ChartNoAxesColumn,
  Type,
  Keyboard,
  Plus,
} from 'lucide-react';
import type { MarkdownFormatAction } from '../markdownFormatting';
import type { markdownSettings } from '../markdownSettings';
import { AppearancePopover } from './AppearancePopover';

type Item = { label: string; action: MarkdownFormatAction } | { label: string; invoke(): void };
export function MarkdownToolbar({
  disabled,
  hasSelection,
  run,
  resources,
  find,
  help,
  settings,
}: {
  disabled: boolean;
  run(action: MarkdownFormatAction): void;
  resources(): void;
  find(): void;
  help(): void;
  settings: typeof markdownSettings;
  hasSelection: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const button = (label: string, icon: ReactNode, action: () => void, readOnly = false) => (
    <VectorButton
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled && !readOnly}
      onMouseDown={(event) => event.preventDefault()}
      onClick={action}
    >
      {icon}
    </VectorButton>
  );
  const group = (label: string, icon: ReactNode, items: Item[]) => (
    <VectorCopy as="div" className="markdown-tool-group">
      <VectorButton
        type="button"
        aria-label={label}
        title={label}
        disabled={disabled}
        aria-expanded={open === label}
        aria-controls={open === label ? id + label : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          trigger.current = event.currentTarget;
          event.currentTarget.focus({ preventScroll: true });
          setOpen(open === label ? null : label);
        }}
      >
        {icon}
        <ChevronDown size={10} />
      </VectorButton>
      {open === label && !disabled && (
        <VectorCopy as="div" id={id + label} className="markdown-tool-options" role="group" aria-label={label + '选项'}>
          {items.map((item) => (
            <VectorButton
              type="button"
              key={item.label}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                setOpen(null);
                if ('action' in item) run(item.action);
                else item.invoke();
              }}
            >
              {item.label}
            </VectorButton>
          ))}
        </VectorCopy>
      )}
    </VectorCopy>
  );
  const basic = (label: string, command: Extract<MarkdownFormatAction, { kind: 'basic' }>['command']): Item => ({
    label,
    action: { kind: 'basic', command },
  });
  return (
    <VectorCopy
      as="div"
      ref={root}
      className="markdown-format-toolbar"
      role="toolbar"
      aria-label="Markdown 格式"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(null);
          trigger.current?.focus();
        }
      }}
    >
      {button('加粗', <Bold size={16} />, () => run({ kind: 'basic', command: 'bold' }))}
      {button('斜体', <Italic size={16} />, () => run({ kind: 'basic', command: 'italic' }))}
      {group('文字格式', <Type size={16} />, [
        basic('删除线', 'strike'),
        ...(['underline', 'superscript', 'subscript', 'highlight'] as const).map((style, i) => ({
          label: ['下划线', '上标', '下标', '高亮'][i]!,
          action: { kind: 'inline' as const, style },
        })),
        ...(['12', '14', '16', '18', '24', '32'] as const).map((size) => ({
          label: `${size}px`,
          action: { kind: 'size' as const, size },
        })),
      ])}
      <AppearancePopover
        settings={settings}
        disabled={disabled && hasSelection}
        hasSelection={hasSelection}
        run={run}
      />
      {group(
        '标题',
        <Heading size={16} />,
        ([1, 2, 3, 4, 5, 6] as const).map((level) => ({
          label: `${level} 级标题`,
          action: { kind: 'heading', level },
        })),
      )}
      {group('列表与引用', <List size={16} />, [
        basic('有序列表', 'ordered'),
        basic('无序列表', 'bullet'),
        basic('任务列表', 'task'),
        basic('引用', 'quote'),
      ])}
      {group(
        '提示面板',
        <Info size={16} />,
        (['info', 'success', 'warning', 'danger'] as const).map((tone, i) => ({
          label: ['信息', '成功', '警告', '危险'][i]!,
          action: { kind: 'panel', tone },
        })),
      )}
      {group(
        '段落对齐',
        <AlignLeft size={16} />,
        (['left', 'center', 'right', 'justify'] as const).map((align, i) => ({
          label: ['左对齐', '居中', '右对齐', '两端对齐'][i]!,
          action: { kind: 'align', align },
        })),
      )}
      {button('增加缩进', <IndentIncrease size={16} />, () => run({ kind: 'indent', outdent: false, unit: '  ' }))}
      {button('减少缩进', <IndentDecrease size={16} />, () => run({ kind: 'indent', outdent: true, unit: '  ' }))}
      <VectorBox as="span" className="toolbar-separator" aria-hidden="true" />
      {group(
        '插入',
        <>
          <Plus size={14} />
          <VectorCopy as="span">插入</VectorCopy>
        </>,
        [
          { label: '自动目录', action: { kind: 'toc' } },
          basic('插入链接', 'link'),
          basic('插入表格', 'table'),
          basic('分隔线', 'rule'),
          basic('行内代码', 'inlineCode'),
          basic('代码围栏', 'fence'),
          { label: '图片或附件…', invoke: resources },
        ],
      )}
      {group('数学公式', <Sigma size={16} />, [
        { label: '行内公式', action: { kind: 'math', block: false } },
        { label: '独立公式', action: { kind: 'math', block: true } },
      ])}
      {group(
        '画图',
        <>
          <Network size={16} />
          <VectorCopy as="span">画图</VectorCopy>
        </>,
        (['flowchart', 'sequence', 'mindmap', 'state', 'er', 'gantt'] as const).map((diagram, i) => ({
          label: ['流程图', '时序图', '思维导图', '状态图', '实体关系图', '甘特图'][i]!,
          action: { kind: 'diagram', diagram },
        })),
      )}
      {group(
        '数据图表',
        <ChartNoAxesColumn size={16} />,
        (['pie', 'bar', 'line'] as const).map((diagram, i) => ({
          label: ['饼图', '柱状图', '折线图'][i]!,
          action: { kind: 'diagram', diagram },
        })),
      )}
      {button('查找正文', <Search size={16} />, find, true)}
      {button('查看快捷键', <Keyboard size={16} />, help, true)}
      {button('行内代码', <Code size={16} />, () => run({ kind: 'basic', command: 'inlineCode' }))}
    </VectorCopy>
  );
}
