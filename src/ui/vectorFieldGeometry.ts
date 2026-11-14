import type { CSSProperties } from 'react';

export interface FieldStyle {
  text: CSSProperties;
  background: string;
  border: string;
  borderWidth: number;
  edges: { color: string; width: number }[];
  radius: number;
  opacity: string;
  placeholder: string;
  placeholderOpacity: string;
  paddingLeft: number;
  paddingRight: number;
  paddingTop: number;
  paddingBottom: number;
  borderLeft: number;
  borderTop: number;
}
export interface FieldPaint {
  text: string;
  placeholder: boolean;
  ready: boolean;
  x: number;
  y: number;
  clip: { x: number; y: number; width: number; height: number };
  selection: { x: number; y: number; width: number; height: number }[];
  caret?: { x: number; y: number; height: number };
  lines?: { text: string; x: number; y: number }[];
  composition?: FieldPaint['selection'];
}
export interface FieldComposition { from: number; length: number }

export type NativeField = HTMLInputElement | HTMLTextAreaElement;

/** Secrets never enter display snapshots, measurement DOM or cached signatures. */
export function fieldDisplayText(input: NativeField): string {
  return input instanceof HTMLInputElement && input.type === 'password' ? '•'.repeat(input.value.length) : input.value;
}

/** Only display properties are read. Never assign value, selection or scroll to the input. */
export function readFieldStyle(input: NativeField): FieldStyle {
  const host = input.parentElement!;
  const ready = host.getAttribute('data-ready');
  host.removeAttribute('data-ready');
  const css = getComputedStyle(input);
  const number = (value: string) => Number.parseFloat(value) || 0;
  const result: FieldStyle = {
    text: {
      fontFamily: css.fontFamily,
      fontSize: css.fontSize,
      fontWeight: css.fontWeight,
      fontStyle: css.fontStyle,
      fontStretch: css.fontStretch,
      fontVariant: css.fontVariant,
      fontFeatureSettings: css.fontFeatureSettings,
      fontVariationSettings: css.fontVariationSettings,
      fontKerning: css.fontKerning as CSSProperties['fontKerning'],
      letterSpacing: css.letterSpacing,
      wordSpacing: css.wordSpacing,
      textTransform: css.textTransform as CSSProperties['textTransform'],
      direction: css.direction as CSSProperties['direction'],
      textAlign: css.textAlign as CSSProperties['textAlign'],
      lineHeight: css.lineHeight,
      color: css.color,
      textShadow: css.textShadow,
    },
    background: css.backgroundColor,
    border: css.borderTopColor,
    borderWidth: css.borderTopStyle === 'none' ? 0 : number(css.borderTopWidth),
    edges: ['Top', 'Right', 'Bottom', 'Left'].map(side => ({
      color: css.getPropertyValue(`border-${side.toLowerCase()}-color`),
      width: css.getPropertyValue(`border-${side.toLowerCase()}-style`) === 'none' ? 0 : number(css.getPropertyValue(`border-${side.toLowerCase()}-width`)),
    })),
    radius: number(css.borderTopLeftRadius),
    opacity: css.opacity,
    // Native placeholders use the host's muted palette; do not query unsupported pseudo styles in jsdom.
    placeholder: getComputedStyle(host).getPropertyValue('--muted').trim() || css.color,
    placeholderOpacity: '.75',
    paddingLeft: number(css.paddingLeft), paddingRight: number(css.paddingRight),
    paddingTop: number(css.paddingTop), paddingBottom: number(css.paddingBottom),
    borderLeft: number(css.borderLeftWidth), borderTop: number(css.borderTopWidth),
  };
  if (ready !== null) host.setAttribute('data-ready', ready);
  return result;
}

/** A short, single-line mirror reuses native shaping, alignment and bidi selection rectangles. */
export function measureField(input: HTMLInputElement, mirror: HTMLSpanElement, style: FieldStyle, composing?: FieldComposition | null): FieldPaint {
  const placeholder = !input.value;
  const text = fieldDisplayText(input) || input.placeholder;
  const clip = {
    x: style.borderLeft + style.paddingLeft,
    y: style.borderTop,
    width: Math.max(0, input.clientWidth - style.paddingLeft - style.paddingRight - (input.type === 'number' ? 16 : 0)),
    height: input.clientHeight,
  };
  const empty: FieldPaint = { text, placeholder, ready: false, x: clip.x, y: 0, clip, selection: [] };
  const bounds = input.getBoundingClientRect();
  if (!bounds.width || !bounds.height || input.validity.badInput || typeof Range.prototype.getBoundingClientRect !== 'function') return empty;
  const shadow = mirror.shadowRoot ?? mirror.attachShadow({ mode: 'open' });
  let line = shadow.firstElementChild as HTMLDivElement | null;
  if (!line) {
    line = document.createElement('div');
    line.append(document.createTextNode(''));
    const marker = document.createElement('span');
    marker.style.cssText = 'display:inline-block;width:0;height:0;padding:0;margin:0;vertical-align:baseline';
    line.append(marker);
    shadow.append(line);
  }
  Object.assign(line.style, style.text, { position: 'absolute', whiteSpace: 'pre', width: `${clip.width}px`, padding: '0', border: '0', margin: '0' });
  const source = line.firstChild as Text;
  if (source.data !== text) source.data = text;
  const origin = line.getBoundingClientRect();
  const scale = bounds.width / (input.offsetWidth || bounds.width);
  const lineHeight = origin.height / scale;
  const contentHeight = input.clientHeight - style.paddingTop - style.paddingBottom;
  const top = style.borderTop + style.paddingTop + (contentHeight - lineHeight) / 2;
  const range = document.createRange();
  range.selectNodeContents(source);
  const glyphs = range.getBoundingClientRect();
  const x = clip.x + ((style.text.direction === 'rtl' ? glyphs.right : glyphs.left) - origin.left) / scale - input.scrollLeft;
  const y = top + (line.lastElementChild!.getBoundingClientRect().top - origin.top) / scale;
  const selection: FieldPaint['selection'] = [];
  if (!placeholder && document.activeElement === input && input.selectionStart !== null && input.selectionEnd !== null && input.selectionStart !== input.selectionEnd) {
    range.setStart(source, Math.min(text.length, input.selectionStart));
    range.setEnd(source, Math.min(text.length, input.selectionEnd));
    for (const rect of range.getClientRects()) selection.push({
      x: clip.x + (rect.left - origin.left) / scale - input.scrollLeft,
      y: top + (rect.top - origin.top) / scale,
      width: rect.width / scale, height: rect.height / scale,
    });
  }
  let caret: FieldPaint['caret'];
  if (document.activeElement === input && !input.readOnly && !input.disabled && input.selectionStart !== null && input.selectionStart === input.selectionEnd) {
    const offset = Math.min(source.length, input.selectionStart);
    range.setStart(source, offset); range.collapse(true);
    const rect = range.getBoundingClientRect();
    caret = { x: clip.x + ((rect.width || rect.height ? rect.left : line.lastElementChild!.getBoundingClientRect().left) - origin.left) / scale - input.scrollLeft,
      y: top + (rect.height ? (rect.top - origin.top) / scale : 0), height: rect.height / scale || lineHeight };
  }
  const composition: FieldPaint['selection'] = [];
  if (composing && !placeholder) {
    range.setStart(source, Math.min(text.length, composing.from));
    range.setEnd(source, Math.min(text.length, composing.from + composing.length));
    for (const rect of range.getClientRects()) composition.push({
      x: clip.x + (rect.left - origin.left) / scale - input.scrollLeft,
      y: top + (rect.top - origin.top) / scale, width: rect.width / scale, height: rect.height / scale,
    });
  }
  return { text, placeholder, ready: true, x, y, clip, selection, composition, ...(caret ? { caret } : {}) };
}
