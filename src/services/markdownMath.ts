/** Properties emitted by KaTeX after sanitizing source markup (trust:false). */
export const mathTags = new Set(['svg', 'path', 'line']);
export function mathClass(value: unknown): string | undefined {
  return Array.isArray(value) ? value.filter(item => typeof item === 'string' && /^[a-zA-Z0-9_-]+$/.test(item)).join(' ') : undefined;
}
export function mathStyle(value: unknown): Record<string, string> | undefined {
  if (typeof value !== 'string') return undefined;
  const result: Record<string, string> = {};
  for (const declaration of value.split(';')) {
    const separator = declaration.indexOf(':');
    if (separator < 1) continue;
    const property = declaration.slice(0, separator).trim(), content = declaration.slice(separator + 1).trim();
    if (/^(?:height|width|min-width|top|left|bottom|right|position|vertical-align|margin(?:-left|-right|-top|-bottom)?|padding-left|border-bottom-width|color)$/.test(property) &&
      content && !/[{}<>;]/.test(content) && !/url|expression|javascript|var\s*\(/i.test(content)) result[property] = content;
  }
  return Object.keys(result).length ? result : undefined;
}
export function isMathRoot(properties: Record<string, unknown>): boolean {
  return Array.isArray(properties.className) && properties.className.some(value => value === 'katex' || value === 'katex-display' || value === 'katex-error');
}
export const mathSvgAttributes = ['width', 'height', 'viewBox', 'preserveAspectRatio', 'd', 'fill', 'stroke', 'strokeWidth', 'x1', 'x2', 'y1', 'y2'] as const;
