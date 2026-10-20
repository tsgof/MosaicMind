import { describe, expect, it } from 'vitest';
import { EditMap } from './micromarkEditMap';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import type * as UnifiedModule from 'unified';
import type * as ParseModule from 'remark-parse';
import type * as GfmModule from 'remark-gfm';
import { analyzeMarkdown } from './markdownPipeline';

// Deliberately bypass the alias for the unchanged upstream reference.
const upstream = readFileSync(new URL('../../node_modules/micromark-util-edit-map/index.js', import.meta.url), 'utf8');
const Original = runInNewContext(upstream.replace('export class EditMap', 'class EditMap') + '\nEditMap') as typeof EditMap;

describe('micromark event edit optimization', () => {
  it('matches upstream event order and object identity over deterministic edit batches, overlaps and reuse', () => {
    let seed = 42;
    const random = (n: number) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
    for (let round = 0; round < 500; round++) {
      const a = new Original<object>(), b = new EditMap<object>();
      for (let reuse = 0; reuse < 3; reuse++) {
        const input = Array.from({ length: 100 }, (_, id) => ({ id }));
        for (let i = 0; i < 12; i++) {
          const at = random(101), remove = random(5), additions = Array.from({ length: random(4) }, () => ({ value: random(100) }));
          const method = random(2) ? 'addBefore' : 'add';
          a[method](at, remove, [...additions]); b[method](at, remove, [...additions]);
        }
        const left = [...input], right = [...input]; a.consume(left); b.consume(right);
        expect(right).toEqual(left); right.forEach((value, i) => expect(value).toBe(left[i]));
        expect(b.map).toEqual([]); expect(b.index.size).toBe(0);
      }
    }
  });

  it('preserves the complete parser AST including cross-block definitions and exact Unicode/CRLF positions', () => {
    // The reference parser is loaded through Node, outside Vite's alias.
    const samples = [
      '- a\n  - b\n- [x] task\n\n> quote\n>> nested\n\n',
      '> a\nlazy\n\n- one\n\n  two\n- next\n',
      '[x][later]\r\n\r\n> ![图][later]\r\n\r\n[later]: <https://example.com/a> "标题"\r\n',
      '| 表 | 值 |\n| --- | ---: |\n| *未完成 | 🧩 e\u0301 |\n\n```md\n- raw\n```\n',
    ];
    const require = createRequire(import.meta.url);
    const { unified } = require('unified') as typeof UnifiedModule;
    const remarkParse = (require('remark-parse') as typeof ParseModule).default;
    const remarkGfm = (require('remark-gfm') as typeof GfmModule).default;
    const parser = unified().use(remarkParse).use(remarkGfm);
    for (const source of samples) expect(analyzeMarkdown(source).ast).toEqual(parser.parse(source));
  });
});
