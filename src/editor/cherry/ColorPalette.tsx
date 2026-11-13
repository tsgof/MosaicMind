import { useId, useState } from 'react';
import { HexColorPicker } from 'react-colorful';
import { Check } from 'lucide-react';
import { hexColorSchema } from '../markdownBackdrop';

const colorRows = [
  ['#e0f2fe', '#bae6fd', '#7dd3fc', '#38bdf8', '#0ea5e9', '#0284c7', '#0369a1', '#0c4a6e'],
  ['#ffe4e6', '#fecdd3', '#fda4af', '#fb7185', '#f43f5e', '#e11d48', '#be123c', '#881337'],
  ['#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#c2410c', '#7c2d12'],
  ['#dcfce7', '#bbf7d0', '#86efac', '#4ade80', '#22c55e', '#16a34a', '#15803d', '#14532d'],
  ['#f3e8ff', '#e9d5ff', '#d8b4fe', '#c084fc', '#a855f7', '#9333ea', '#7e22ce', '#581c87'],
  ['#ffffff', '#f1f5f9', '#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155', '#0f172a'],
];
const named = [{ name: '红色', value: 'red', hex: '#ff0000' }, { name: '橙色', value: 'orange', hex: '#ffa500' },
  { name: '绿色', value: 'green', hex: '#008000' }, { name: '蓝色', value: 'blue', hex: '#0000ff' },
  { name: '紫色', value: 'purple', hex: '#800080' }, { name: '灰色', value: 'gray', hex: '#808080' }] as const;

export function ColorPalette({ recent, current, disabled, choose, reset }: {
  recent: string[]; disabled: boolean; choose(color: string, name?: typeof named[number]['value']): void; reset(): void;
  current?: string | undefined;
}) {
  const inputId = useId();
  const [color, setColor] = useState(current ?? recent[0] ?? '#157b66');
  const [hex, setHex] = useState(color);
  const valid = hexColorSchema.safeParse(hex).success;
  const update = (value: string) => { setColor(value); setHex(value); };
  const swatch = (value: string) => <button type="button" className="appearance-swatch" key={value} aria-label={`选择颜色 ${value}`} title={value}
    style={{ backgroundColor: value }} onClick={() => { update(value); choose(value); }} disabled={disabled} />;
  return <div className="appearance-color-content">
    <HexColorPicker color={color} onChange={update} aria-label="文字颜色色谱" />
    <form className="appearance-hex" onSubmit={event => { event.preventDefault(); if (valid && !disabled) choose(hex.toLowerCase()); }}>
      <label htmlFor={inputId}>HEX</label><input id={inputId} aria-label="文字颜色 HEX" spellCheck={false} maxLength={7} value={hex} aria-invalid={!valid}
        onChange={event => { const value = event.target.value; setHex(value); if (hexColorSchema.safeParse(value).success) setColor(value); }} />
      <button type="submit" className="appearance-primary" disabled={disabled || !valid}>应用颜色</button>
    </form>
    {!valid && <small className="appearance-error">请输入完整色值，例如 #157b66</small>}
    <div className="appearance-section-label"><span>最近使用</span><button type="button" disabled={disabled} onClick={reset}>默认颜色</button></div>
    {recent.length ? <div className="appearance-swatches">{recent.map(swatch)}</div> : <p className="appearance-hint">选用的颜色会保留在这里</p>}
    <div className="appearance-section-label">常用颜色</div>
    <div className="appearance-named">{named.map(item => <button type="button" key={item.value} title={item.name} aria-label={item.name} disabled={disabled}
      onClick={() => { update(item.hex); choose(item.hex, item.value); }}><i style={{ background: item.hex }} />{item.name}</button>)}</div>
    <div className="appearance-section-label">预设色板</div>
    <div className="appearance-swatches">{colorRows.flat().map(swatch)}</div>
    <p className="appearance-hint"><Check size={12} aria-hidden="true" />有选区：仅所选文字，可撤销；无选区：默认正文颜色，本机保存。</p>
  </div>;
}
