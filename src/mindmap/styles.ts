import { defaultStyle, children, type MindmapDocument, type Topic, type TopicStyle } from './domain';

export const mapThemes = { adaptive: '随应用 · 清晰分支', paper: '纸白 · 蓝墨', midnight: '深夜 · 青蓝' } as const;
export interface StyleEnvironment {
  text: string;
  surface: string;
  background: string;
  border: string;
}
export const cssEnvironment: StyleEnvironment = {
  text: 'var(--text)',
  surface: 'var(--surface)',
  background: 'var(--panel)',
  border: 'var(--border)',
};
export function mapEnvironment(d: MindmapDocument, fallback: StyleEnvironment = cssEnvironment): StyleEnvironment {
  if (d.theme === 'paper') return { text: '#20334a', surface: '#ffffff', background: '#f3f6fa', border: '#ccd8e5' };
  if (d.theme === 'midnight') return { text: '#e5edf7', surface: '#233248', background: '#131e2e', border: '#43566e' };
  return fallback;
}
const colors = ['#639bb7', '#b9905d', '#7b9e78', '#a48db7', '#b27c86', '#5d9e9c'];
/** One resolver for rendering, measuring, export and format capture. Never mutates persisted styles. */
export function styleResolver(d: MindmapDocument, fallback: StyleEnvironment = cssEnvironment) {
  const env = mapEnvironment(d, fallback);
  const byId = new Map(d.topics.map((t) => [t.id, t]));
  const branches = new Map(children(d, d.rootId).map((t, i) => [t.id, colors[i % colors.length]!]));
  const branch = (t: Topic) => {
    let current = t;
    while (current.parentId && current.parentId !== d.rootId) current = byId.get(current.parentId)!;
    return current;
  };
  const branchColor = (t: Topic) => (d.palette === 'neutral' ? '#82939b' : (branches.get(branch(t).id) ?? colors[0]!));
  const resolve = (t: Topic): TopicStyle => {
    const base = {
      ...defaultStyle(),
      shape: 'rounded' as const,
      ...(t.role === 'main' ? { fontSize: 22, bold: true } : {}),
    };
    const inherited = branch(t).parentId === d.rootId ? branch(t).branchStyle : undefined;
    const merged = { ...base, ...inherited, ...(t.styleOverrides ?? t.style) };
    // Null is an intentional return to the inherited/default colour, never a transparent foreground.
    return {
      ...merged,
      fontSize: merged.fontSize ?? base.fontSize,
      width: merged.width ?? base.width,
      bold: merged.bold ?? base.bold,
      color: merged.color ?? inherited?.color ?? env.text,
      fill: merged.fill ?? inherited?.fill ?? env.surface,
      border: merged.border ?? inherited?.border ?? branchColor(t),
    };
  };
  return { resolve, branchColor, environment: env };
}
/** Resolve CSS variables now so the format brush captures an immutable effective style. */
export function browserStyleEnvironment(): StyleEnvironment {
  if (typeof document === 'undefined')
    return { text: '#20334a', surface: '#ffffff', background: '#f3f6fa', border: '#ccd8e5' };
  const css = getComputedStyle(document.documentElement);
  const value = (key: string, fallback: string) => {
    const raw = css.getPropertyValue(key).trim() || fallback;
    return /^#[0-9a-f]{3}$/i.test(raw) ? '#' + [...raw.slice(1)].map((c) => c + c).join('') : raw;
  };
  return {
    text: value('--text', '#20334a'),
    surface: value('--surface', '#ffffff'),
    background: value('--panel', '#f3f6fa'),
    border: value('--border', '#ccd8e5'),
  };
}
