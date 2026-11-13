const maxDiagramCharacters = 32_768;
let nextRenderId = 0;
let mermaidReady: ReturnType<typeof loadMermaid> | undefined;
async function loadMermaid() {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'neutral', htmlLabels: false, flowchart: { htmlLabels: false }, sequence: { useMaxWidth: true } });
  return mermaid;
}

export function sanitizeMermaidSvg(svg: string): string {
  const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('Mermaid 返回了无效图像。');
  parsed.querySelectorAll('script,foreignObject,iframe,object,embed,image,a').forEach(node => node.remove());
  for (const element of [root, ...Array.from(root.querySelectorAll('*'))]) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase(), value = attribute.value.trim();
      if (name.startsWith('on') || (['href', 'xlink:href'].includes(name) && !value.startsWith('#')) ||
      (name === 'style' && /url\s*\(\s*(?!#)[^)]+|expression\s*\(|javascript:/i.test(value))) element.removeAttribute(attribute.name);
    }
  }
  for (const style of Array.from(root.querySelectorAll('style'))) {
    if (/url\s*\(\s*(?!#)[^)]+|@import|expression\s*\(|javascript:/i.test(style.textContent ?? '')) style.remove();
  }
  return new XMLSerializer().serializeToString(root);
}

function dataUrl(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

export async function renderMermaidSvg(source: string): Promise<string> {
  if (source.length > maxDiagramCharacters) throw new Error('Mermaid 图表超过 32 KiB，已保留源码。');
  mermaidReady ??= loadMermaid();
  const mermaid = await mermaidReady;
  const id = `mosaicmind-diagram-${++nextRenderId}`;
  try {
    const { svg } = await mermaid.render(id, source);
    if (svg.length > 1_500_000) throw new Error('Mermaid 图表输出超过 1.5 MiB，已保留源码。');
    return sanitizeMermaidSvg(svg);
  } finally {
    // Mermaid can leave its temporary error diagram outside the React host.
    // Remove only the elements belonging to this particular render request.
    document.getElementById('d' + id)?.remove();
    document.getElementById(id)?.remove();
  }
}

export async function renderMermaidDataUrl(source: string): Promise<string> {
  return dataUrl(await renderMermaidSvg(source));
}
