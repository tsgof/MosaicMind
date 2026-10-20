import type { Plugin } from 'vite';

// Keep the upstream parser and every emitted node. Only avoid revisiting an
// already inspected prefix of InlineContext.parts. Fail closed on source drift.
export function withBoundedLinkScans(code: string): string {
  if (!code.includes('const autolinkRE = /(www\\.)|(https?:\\/\\/)|([\\w.+-]{1,100}@)|(mailto:|xmpp:)/gy;')) throw new Error('Lezer link scan patch requires review');
  const replace = (before: string, after: string) => {
    if (code.split(before).length !== 2) throw new Error('Lezer link scan patch requires review');
    code = code.replace(before, after);
  };
  replace('for (let j = 0; j < i; j++) {\n                        let p = cx.parts[j];',
    'for (let j = i - 1; j >= 0; j--) {\n                        let p = cx.parts[j];\n                        if (p instanceof Element && p.type == Type.Link) break;');
  replace('get hasOpenLink() {\n        for (let i = this.parts.length - 1; i >= 0; i--) {',
    'get hasOpenLink() {\n        if (this.linkScanHit && this.parts[this.linkScanHit.index] === this.linkScanHit.part) return true;\n        for (let i = this.parts.length - 1; i >= (this.linkScanFrom || 0); i--) {');
  replace('if (part instanceof InlineDelimiter && (part.type == LinkStart || part.type == ImageStart))\n                return true;\n        }\n        return false;',
    'if (part instanceof InlineDelimiter && (part.type == LinkStart || part.type == ImageStart)) {\n                this.linkScanHit = {index: i, part};\n                return true;\n            }\n        }\n        this.linkScanFrom = this.parts.length;\n        this.linkScanHit = null;\n        return false;');
  // Marker resolution can splice or replace a suffix. Nothing before `from`
  // changes. takeContent always calls this before truncating that same suffix.
  replace('resolveMarkers(from) {\n        // Scan forward',
    'resolveMarkers(from) {\n        this.linkScanFrom = Math.min(this.linkScanFrom || 0, from);\n        this.linkScanHit = null;\n        // Scan forward');
  // Every branch of autolinkRE starts with ASCII [\w.+-]. Reject impossible
  // first characters before testing the previous character and sticky regexp.
  replace('parse(cx, next, absPos) {\n                let pos = absPos - cx.offset;',
    'parse(cx, next, absPos) {\n                if (!(next >= 65 && next <= 90 || next >= 97 && next <= 122 || next >= 48 && next <= 57 || next == 95 || next == 46 || next == 43 || next == 45)) return -1;\n                let pos = absPos - cx.offset;');
  return code;
}

export function lezerLinks(): Plugin {
  return { name: 'lezer-bounded-link-scans', enforce: 'pre', transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/@lezer/markdown/dist/index.js')) return { code: withBoundedLinkScans(code), map: null };
  } };
}
