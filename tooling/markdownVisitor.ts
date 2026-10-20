import type { Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// unist-util-visit-parents 6.0.2 assigns a different debug function name for
// EVERY visited node. Object.defineProperty prevents V8 from sharing the usual
// function shape. Preserve the upstream traversal, tests and mutation handling;
// remove only this diagnostic property. Fail closed if the dependency changes.
export function withoutVisitorDebugNames(code: string): string {
  const naming = /Object\.defineProperty\(visit, 'name', \{\s*value:\s*'node \(' \+ color\(node\.type \+ \(name \? '<' \+ name \+ '>' : ''\)\) \+ '\)'\s*\}\)/g;
  const matches = [...code.matchAll(naming)];
  if (matches.length !== 1) throw new Error('unist visitor debug-name patch requires review');
  return code.replace(naming, '');
}

export function withLinearDataMerges(code: string, helper: string): string {
  const resolver = /function resolveAllText\(events, context\) \{[\s\S]*?return extraResolver \? extraResolver\(events, context\) : events;\n  \}/g;
  if ([...code.matchAll(resolver)].length !== 1) throw new Error('micromark text resolver patch requires review');
  return `import { compactDataEvents } from ${JSON.stringify(helper)};\n` + code.replace(resolver,
    'function resolveAllText(events, context) { compactDataEvents(events); return extraResolver ? extraResolver(events, context) : events; }');
}

// Retain the dependency's exact resolver, including recursive insideSpan calls.
// Only its private indexed storage changes. Reject drift instead of guessing.
export function withBufferedInlineEvents(code: string, helper: string, name: string): string {
  const expected = name === 'resolveAllAttention' ? 'cd9329ed32379acf1e80e427124f25648fba7722886ecc0de3c5dc8551268ee4'
    : name === 'resolveAllStrikethrough' ? '293e9b13a554fe569efd096cd7f1c3f4d6da861f30bba701e8b923f621181250' : null;
  if (createHash('sha256').update(code).digest('hex') !== expected) throw new Error('inline event buffer patch requires review');
  const start = `function ${name}(events, context) {`;
  const from = code.indexOf(start), end = code.indexOf('return events;', from);
  if (from < 0 || end < 0 || code.indexOf(start, from + 1) !== -1) throw new Error('inline event buffer patch requires review');
  const body = code.slice(from, end + 'return events;'.length);
  if (!body.includes('splice(events, open - 1, index - open + 3, nextEvents);') || !body.includes('events.slice(open + 1, index)')) throw new Error('inline event buffer patch requires review');
  const patched = body.replace(start, start + '\n  const buffer = new MarkdownEventBuffer(events);')
    .replaceAll('events.length', 'buffer.length')
    .replace(/events\[(index|open)\]/g, 'buffer.get($1)')
    .replaceAll('events.slice(', 'buffer.slice(')
    .replace('splice(events, open - 1, index - open + 3, nextEvents);', 'buffer.splice(open - 1, index - open + 3, nextEvents);')
    .replace('return events;', 'return buffer.finish();');
  if (/\bevents(?:\.length|\.slice|\[)/.test(patched)) throw new Error('inline event buffer patch requires review');
  return `import { MarkdownEventBuffer } from ${JSON.stringify(helper)};\n` + code.slice(0, from) + patched + code.slice(end + 'return events;'.length);
}

export function markdownVisitor(): Plugin {
  return {
    name: 'markdown-visitor-debug-names',
    enforce: 'pre',
    transform(code, id) {
      const normalized = id.replaceAll('\\', '/');
      const resolver = normalized.endsWith('/micromark-core-commonmark/lib/attention.js') ? 'resolveAllAttention'
        : normalized.endsWith('/micromark-extension-gfm-strikethrough/lib/syntax.js') ? 'resolveAllStrikethrough' : null;
      if (resolver) return { code: withBufferedInlineEvents(code, fileURLToPath(new URL('../src/services/markdownEventBuffer.ts', import.meta.url)).replaceAll('\\', '/'), resolver), map: null };
      if (id.replaceAll('\\', '/').endsWith('/micromark/lib/initialize/text.js')) return {
        code: withLinearDataMerges(code, fileURLToPath(new URL('../src/services/micromarkDataEvents.ts', import.meta.url)).replaceAll('\\', '/')), map: null,
      };
      if (!id.replaceAll('\\', '/').endsWith('/unist-util-visit-parents/lib/index.js')) return;
      return { code: withoutVisitorDebugNames(code), map: null };
    },
  };
}
