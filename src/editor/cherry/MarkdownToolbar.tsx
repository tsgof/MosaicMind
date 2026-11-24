import { VectorCopy } from '../../ui/VectorCopy';
import { VectorButton } from '../../ui/VectorButton';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import {
  Bold,
  ChevronDown,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Type,
  Plus,
} from 'lucide-react';
import type { MarkdownFormatAction } from '../markdownFormatting';

type Item = { label: string; action: MarkdownFormatAction } | { label: string; invoke(): void };
export function MarkdownToolbar({
  disabled,
  run,
  resources,
  openTableSize,
}: {
  disabled: boolean;
  run(action: MarkdownFormatAction): void;
  resources(): void;
  openTableSize(anchor: HTMLElement): void;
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
  const button = (label: string, icon: ReactNode, action: () => void) => (
    <VectorButton
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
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
        data-markdown-insert-trigger={label === '插入' || undefined}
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
        ...([1, 2, 3, 4, 5, 6] as const).map((level) => ({ label: `${level} 级标题`, action: { kind: 'heading' as const, level } })),
        ...(['left', 'center', 'right', 'justify'] as const).map((align, i) => ({ label: ['左对齐', '居中', '右对齐', '两端对齐'][i]!, action: { kind: 'align' as const, align } })),
        ...(['underline', 'superscript', 'subscript', 'highlight'] as const).map((style, i) => ({
          label: ['下划线', '上标', '下标', '高亮'][i]!,
          action: { kind: 'inline' as const, style },
        })),
        ...(['12', '14', '16', '18', '24', '32'] as const).map((size) => ({
          label: `${size}px`,
          action: { kind: 'size' as const, size },
        })),
      ])}
      {button('增加缩进', <IndentIncrease size={16} />, () => run({ kind: 'indent', outdent: false, unit: '  ' }))}
      {button('减少缩进', <IndentDecrease size={16} />, () => run({ kind: 'indent', outdent: true, unit: '  ' }))}
      {group(
        '插入',
        <>
          <Plus size={14} />
          <VectorCopy as="span">插入</VectorCopy>
        </>,
        [
          { label: '正文选项卡', action: { kind: 'bodyTabs' } },
          { label: '多列排版', action: { kind: 'bodyColumns' } },
          { label: '正文时间线', action: { kind: 'bodyTimeline' } },
          { label: '自动目录', action: { kind: 'toc' } },
          basic('插入链接', 'link'),
          { label: '按尺寸插入表格', invoke() { if (trigger.current) openTableSize(trigger.current); } },
          basic('插入表格', 'table'),
          basic('有序列表', 'ordered'),
          basic('无序列表', 'bullet'),
          basic('任务列表', 'task'),
          basic('引用', 'quote'),
          basic('分隔线', 'rule'),
          basic('行内代码', 'inlineCode'),
          basic('代码围栏', 'fence'),
          { label: '图片或附件…', invoke: resources },
          { label: '行内公式', action: { kind: 'math', block: false } },
          { label: '独立公式', action: { kind: 'math', block: true } },
          ...(['info', 'success', 'warning', 'danger'] as const).map((tone, i) => ({
            label: ['信息提示', '成功提示', '警告提示', '危险提示'][i]!, action: { kind: 'panel' as const, tone },
          })),
          ...(['flowchart', 'sequence', 'mindmap', 'state', 'er', 'gantt', 'pie', 'bar', 'line'] as const).map((diagram, i) => ({
            label: ['流程图', '时序图', '思维导图', '状态图', '实体关系图', '甘特图', '饼图', '柱状图', '折线图'][i]!, action: { kind: 'diagram' as const, diagram },
          })),
        ],
      )}
    </VectorCopy>
  );
}
