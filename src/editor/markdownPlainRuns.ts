import type { markdown } from '@codemirror/lang-markdown';

type MarkdownOptions = NonNullable<Parameters<typeof markdown>[0]>;

// All configured inline constructs require one of these characters somewhere
// in the section. Autolinks need '.', ':' or '@'. A soft newline alone creates
// no inline syntax node; only two trailing spaces or an escape make a hard break.
// This applies only to a WHOLE marker-free section, never a parsed substring.
// Block parsing, references, GFM and source positions remain with Lezer.
const inlineSyntax = /[\\\r`*_&<>[\]!~^:@.=/]/;
const hardBreak = / {2,}\n/;
export const markdownPlainRuns: NonNullable<MarkdownOptions['extensions']> = {
  parseInline: [{
    name: 'WholePlainText', before: 'Escape',
    parse(context, _next, position) {
      return position === context.offset && context.text.length >= 16_384 && !inlineSyntax.test(context.text) && !hardBreak.test(context.text) ? context.end : -1;
    },
  }],
};
