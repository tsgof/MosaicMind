// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMermaidSvg, sanitizeMermaidSvg } from './mermaidRender';

describe('Mermaid SVG trust boundary', () => {
  it('removes active elements, event handlers, external references and unsafe CSS', () => {
    const svg = sanitizeMermaidSvg('<svg xmlns="http://www.w3.org/2000/svg"><script>evil()</script><foreignObject><div>evil</div></foreignObject><a href="https://evil.test"><text>x</text></a><path d="M0 0" onload="evil()" href="javascript:evil()" style="fill:url(https://evil.test)"/><style>@import url(https://evil.test);</style><rect style="fill:url(#safe)"/></svg>');
    expect(svg).not.toMatch(/script|foreignObject|evil|onload|@import/);
    expect(svg).toContain('fill:url(#safe)');
    expect(() => new DOMParser().parseFromString(svg, 'image/svg+xml').querySelector('parsererror')).not.toThrow();
  });
  it('rejects oversized diagrams before loading the rendering engine', async () => {
    await expect(renderMermaidSvg('x'.repeat(32_769))).rejects.toThrow('超过 32 KiB');
  });
});
