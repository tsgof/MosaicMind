import type { markdown } from '@codemirror/lang-markdown';

type MarkdownOptions = NonNullable<Parameters<typeof markdown>[0]>;

// All configured inline constructs require one of these characters somewhere
// in the section. Autolinks need '.', ':' or '@'; hard breaks need a newline.
// This applies only to a WHOLE marker-free section, never a parsed substring.
// Block parsing, references, GFM and source positions remain with Lezer.
const inlineSyntax = /[\\\r\n`*_&<>[\]!~^:@.=/]/;
export const markdownPlainRuns: NonNullable<MarkdownOptions['extensions']> = {
  parseInline: [{
    name: 'WholePlainText', before: 'Escape',
    parse(context, _next, position) {
      return position === context.offset && context.text.length >= 16_384 && !inlineSyntax.test(context.text) ? context.end : -1;
    },
  }],
};
