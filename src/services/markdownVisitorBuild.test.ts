import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { withLinearDataMerges, withoutVisitorDebugNames } from '../../tooling/markdownVisitor';

describe('upstream visitor diagnostic-only build patch', () => {
  it('removes exactly the debug name setter, preserving traversal byte for byte', () => {
    const source = readFileSync(new URL('../../node_modules/unist-util-visit-parents/lib/index.js', import.meta.url), 'utf8');
    const output = withoutVisitorDebugNames(source);
    const begin = source.indexOf("Object.defineProperty(visit, 'name', {"), end = source.indexOf('\n      })', begin) + '\n      })'.length;
    expect(output).toBe(source.slice(0, begin) + source.slice(end));
    expect(output).not.toContain('Object.defineProperty');
  });
  it('requires review instead of silently patching an unknown version', () => {
    expect(() => withoutVisitorDebugNames('changed dependency')).toThrow('requires review');
    expect(() => withLinearDataMerges('changed dependency', 'helper')).toThrow('requires review');
  });
  it('replaces only the data merge resolver and preserves the extra resolver call', () => {
    const source = readFileSync(new URL('../../node_modules/micromark/lib/initialize/text.js', import.meta.url), 'utf8');
    const start = source.indexOf('function resolveAllText(events, context) {');
    const end = source.indexOf('return extraResolver ? extraResolver(events, context) : events;\n  }', start) + 'return extraResolver ? extraResolver(events, context) : events;\n  }'.length;
    const output = withLinearDataMerges(source, 'synthetic-helper');
    expect(output).toBe('import { compactDataEvents } from "synthetic-helper";\n' + source.slice(0, start) + 'function resolveAllText(events, context) { compactDataEvents(events); return extraResolver ? extraResolver(events, context) : events; }' + source.slice(end));
  });
});
