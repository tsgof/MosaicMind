import type { MarkdownConfig } from '@lezer/markdown';
import { parseCherryInlineColor } from '../../services/cherryInlineSyntax';

/** Bounded syntax projection; CodeMirror keeps the original source and selections. */
export const cherryMarkdownSyntax: MarkdownConfig = {
  defineNodes: ['CherryColor', 'CherrySize', 'CherrySup', 'CherrySub', 'CherryHighlight', 'CherryUnderline', 'CherryMark', 'ImagePresentation'],
  parseInline: [{ name: 'ImagePresentation', before: 'Link', parse(context, next, position) {
    if (next !== 58) return -1;
    const value = context.slice(position, Math.min(context.end, position + 16384));
    const match = /^:image\[([^\r\n]+)\]\{(?:width="(?:[1-9]\d{0,3}px|(?:[1-9]|[1-9]\d|100)%)" )?align="(?:inline|left|center|right|float-left|float-right)"\}/.exec(value);
    if (!match) return -1;
    const from = position + 7;
    const children = context.parser.parseInline(match[1]!, from);
    if (children.length !== 1 || context.parser.nodeSet.types[children[0]!.type]?.name !== 'Image') return -1;
    return context.addElement(context.elt('ImagePresentation', position, position + match[0].length, children));
  } }, { name: 'CherryInline', before: 'Emphasis', parse(context, next, position) {
    if (![33, 47, 61, 94].includes(next)) return -1;
    const value = context.slice(position, Math.min(context.end, position + 8192));
    let match: RegExpExecArray | null = null, name = '', prefix = 0, suffix = 0;
    if (next === 33) {
      const color = parseCherryInlineColor(value);
      if (color) {
        const from = position + color.prefix, end = position + color.length, to = end - color.suffix;
        return context.addElement(context.elt('CherryColor', position, end, [context.elt('CherryMark', position, from),
          ...context.parser.parseInline(context.slice(from, to), from), context.elt('CherryMark', to, end)]));
      }
      match = /^!([1-9]|[1-6]\d|7[0-2]) ([^\n]+?)!/.exec(value);
      if (match) { name = 'CherrySize'; prefix = match[1]!.length + 2; suffix = 1; }
    } else if (next === 94) {
      match = /^(\^\^|\^)([^\n]+?)\1/.exec(value);
      if (match) { name = match[1] === '^^' ? 'CherrySub' : 'CherrySup'; prefix = suffix = match[1]!.length; }
    } else if (next === 61) {
      match = /^==([^\n]+?)==/.exec(value); if (match) { name = 'CherryHighlight'; prefix = suffix = 2; }
    } else if (position === context.offset || context.char(position - 1) === 32) {
      match = /^\/([^\n]+?)\/(?= |$)/.exec(value); if (match) { name = 'CherryUnderline'; prefix = suffix = 1; }
    }
    if (!match || !name) return -1;
    const end = position + match[0].length, from = position + prefix, to = end - suffix;
    return context.addElement(context.elt(name, position, end, [context.elt('CherryMark', position, from),
      ...context.parser.parseInline(context.slice(from, to), from), context.elt('CherryMark', to, end)]));
  } }],
};
