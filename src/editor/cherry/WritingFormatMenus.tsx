import { AlignCenter, AlignJustify, AlignLeft, AlignRight, BookOpen, Check, CircleAlert, Code2, Columns2, Highlighter, Image, ImagePlus, IndentDecrease, IndentIncrease, Info, ListTree, Minus, PanelsTopLeft, Quote, Strikethrough, Subscript, Superscript, TriangleAlert, Underline, type LucideIcon } from 'lucide-react';
import { VectorButton } from '../../ui/VectorButton';
import { insertFormats, textFormats, type WritingFormat } from './writingFormats';
import './writingFormatMenus.css';

const glyphs: Readonly<Partial<Record<string, LucideIcon>>> = {
  fence: Code2, toc: BookOpen, 'panel-info': Info, 'panel-success': Check, 'panel-warning': TriangleAlert, 'panel-danger': CircleAlert,
  'body-tabs': PanelsTopLeft, 'body-columns': Columns2, 'body-timeline': ListTree, rule: Minus,
  strike: Strikethrough, inlineCode: Code2, quote: Quote, underline: Underline, superscript: Superscript, subscript: Subscript, highlight: Highlighter,
  indent: IndentIncrease, outdent: IndentDecrease, 'align-left': AlignLeft, 'align-center': AlignCenter, 'align-right': AlignRight, 'align-justify': AlignJustify,
};
type Apply = (item: WritingFormat) => void;
function Grid({ title, items, apply, columns = 2 }: { title: string; items: WritingFormat[]; apply: Apply; columns?: 2 | 3 | 6 }) {
  if (!items.length) return null;
  return <section className="writing-format-section" aria-label={title}>
    <div className="writing-menu-section" aria-hidden="true">{title}</div>
    <div className="writing-format-grid" data-columns={columns}>
      {items.map(item => {
        const Icon = glyphs[item.id];
        return <VectorButton key={item.id} type="button" aria-label={item.label} onClick={() => apply(item)}>
          {item.action.kind === 'size' ? <>
            <span className="writing-size-sample" aria-hidden="true" style={{ fontSize: Math.min(22, 10 + Number(item.action.size) * .35) }}>Aa</span>
            <span>{item.action.size} px</span>
          </> : <>
            {Icon ? <Icon size={15} aria-hidden="true" /> : item.action.kind === 'math' && <span className="writing-math-sample" aria-hidden="true">{item.action.block ? '∫' : 'ƒ'}</span>}
            <span>{item.label}</span>
          </>}
        </VectorButton>;
      })}
    </div>
  </section>;
}

export function WritingInsertMenu({ apply, resources, formula }: { apply: Apply; resources(): void; formula(): void }) {
  const layout = (item: WritingFormat) => ['bodyTabs', 'bodyColumns', 'bodyTimeline'].includes(item.action.kind);
  return <div className="writing-format-menu">
    <div className="writing-menu-actions"><VectorButton type="button" onClick={resources}><ImagePlus size={15} aria-hidden="true" />图片或附件…</VectorButton></div>
    <Grid title="代码与公式" items={insertFormats.filter(({ action, id }) => id === 'fence' || action.kind === 'math')} apply={apply} columns={3} />
    <div className="writing-menu-actions"><VectorButton type="button" onClick={formula}><span aria-hidden="true">∑</span>公式模板…</VectorButton></div>
    <Grid title="提示块" items={insertFormats.filter(({ action }) => action.kind === 'panel')} apply={apply} />
    <Grid title="正文布局" items={insertFormats.filter(layout)} apply={apply} columns={3} />
    <Grid title="文档结构" items={insertFormats.filter(item => !layout(item) && item.id !== 'fence' && !['math', 'panel'].includes(item.action.kind))} apply={apply} />
  </div>;
}

const isParagraphStart = (item: WritingFormat) => item.id === 'quote' || item.action.kind === 'indent';

export function WritingTextMenu({ apply }: { apply: Apply }) {
  return <div className="writing-format-menu writing-format-text">
    <Grid title="文字格式" items={textFormats.filter(item => !isParagraphStart(item) && item.action.kind !== 'size' && item.action.kind !== 'align')} apply={apply} columns={3} />
    <Grid title="选区字号" items={textFormats.filter(({ action }) => action.kind === 'size')} apply={apply} columns={6} />
  </div>;
}

export function WritingParagraphMenu({ apply, image }: { apply: Apply; image(): void }) {
  return <div className="writing-format-menu writing-format-paragraph">
    <Grid title="引用与缩进" items={textFormats.filter(isParagraphStart)} apply={apply} columns={3} />
    <Grid title="对齐" items={textFormats.filter(({ action }) => action.kind === 'align')} apply={apply} />
    <div className="writing-format-footer writing-menu-actions"><VectorButton type="button" onClick={image}><Image size={15} aria-hidden="true" />图片调整</VectorButton></div>
  </div>;
}
