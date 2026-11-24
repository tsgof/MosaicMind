import { EditorSelection, Transaction, type StateCommand } from '@codemirror/state';
import { ensureSyntaxTree } from '@codemirror/language';
import { isolateHistory } from '@codemirror/commands';
import { z } from 'zod';
import { hexColorSchema } from './markdownBackdrop';
import { parseCherryInlineColor } from '../services/cherryInlineSyntax';

export const inlineColorActionSchema = z.strictObject({ kind: z.literal('inlineColor'), paint: z.discriminatedUnion('layer', [
  z.strictObject({ layer: z.literal('clear') }),
  z.strictObject({ layer: z.enum(['text', 'background']), color: hexColorSchema }),
]) });
export type InlinePaint = z.infer<typeof inlineColorActionSchema>['paint'];

export function paintMarkdownSelection(paint: InlinePaint | { layer: 'clearText' }): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly || state.selection.ranges.length !== 1) return false;
    const { from, to } = state.selection.main, line = state.doc.lineAt(from);
    if (to > line.to || to - from > 8000) return false;
    const tree = ensureSyntaxTree(state, line.to, 100);
    if (!tree) return false;
    let blocked = false, wrapper: { from: number; to: number } | null = null;
    tree.iterate({ from, to, enter(node) {
      if (['FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock', 'HTMLTag', 'HeaderMark', 'QuoteMark', 'ListMark', 'Link', 'Image', 'Autolink', 'URL'].includes(node.name)) blocked = true;
      if (node.name === 'CherryColor') { if (wrapper) blocked = true; wrapper = { from: node.from, to: node.to }; }
    } });
    if (blocked) return false;
    const outer = wrapper as { from: number; to: number } | null;
    let start = from, end = to, body = state.sliceDoc(from, to) || '文字';
    let parsed: ReturnType<typeof parseCherryInlineColor> = null;
    if (outer) {
      const raw = state.sliceDoc(outer.from, outer.to);
      parsed = parseCherryInlineColor(raw);
      if (!parsed || parsed.length !== raw.length || !(from === outer.from && to === outer.to ||
        from === outer.from + parsed.prefix && to === outer.to - parsed.suffix)) return false;
      start = outer.from; end = outer.to; body = parsed.body;
    }
    if ((paint.layer === 'clear' || paint.layer === 'clearText') && !parsed) return false;
    const text = paint.layer === 'clear' || paint.layer === 'clearText' ? null : paint.layer === 'text' ? paint.color : parsed?.text;
    const background = paint.layer === 'clear' ? null : paint.layer === 'background' ? paint.color : parsed?.background;
    const prefix = `${text ? `!!${text} ` : ''}${background ? `!!!${background} ` : ''}`;
    const suffix = `${background ? '!!!' : ''}${text ? '!!' : ''}`;
    const insert = prefix + body + suffix;
    const verified = suffix && parseCherryInlineColor(insert);
    if (suffix && (!verified || verified.body !== body || verified.length !== insert.length)) return false;
    const changes = state.sliceDoc(start, end) === insert ? undefined : { from: start, to: end, insert };
    dispatch(state.update({ ...(changes ? { changes } : {}), selection: EditorSelection.range(start + prefix.length, start + prefix.length + body.length),
      annotations: [isolateHistory.of('full'), Transaction.userEvent.of('input.format')] }));
    return true;
  };
}
