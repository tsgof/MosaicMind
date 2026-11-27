import { useRef, useState, type SVGProps } from 'react';
import { pinyinLimits } from '../../domain/markdownPinyin';
import { VectorButton } from '../../ui/VectorButton';
import type { CherryEditorPanelModel } from './CherryEditorPanel';
import { prepareWritingPinyin } from './prepareWritingPinyin';
import { WritingMenu } from './WritingMenu';

// Tencent Cherry Markdown 0.11.13 (Apache-2.0), ch-icon.ttf U+EA59 outline.
function PinyinIcon({ size = 15, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return <svg {...props} width={size} height={size} viewBox="0 0 1132 1132" fill="currentColor">
    <path transform="translate(0 1132) scale(1 -1)" d="M902 1079 1000 1022 936 911H1075V798H962V572H1075V458H962V62H849V458H674Q660 336 611 232Q561 128 484 51L395 123Q461 185 503 270Q546 356 560 458H453V572H566V798H453V911H593L528 1022L626 1079L723 911H805ZM170 470 57 439V556L170 587V798H57V911H170V1081H283V911H396V798H283V617L396 647V530L283 500V204Q282 144 242 104Q202 64 142 62H57V175H142Q152 176 160 182Q168 188 170 199ZM849 798H679V572H849Z" />
  </svg>;
}

export function WritingPinyin({ model }: { model: CherryEditorPanelModel }) {
  const [intent, setIntent] = useState<ReturnType<typeof prepareWritingPinyin>>();
  const [base, setBase] = useState(''), [reading, setReading] = useState(''), [error, setError] = useState('');
  const composing = useRef(false);
  const close = () => { composing.current = false; setIntent(undefined); };
  if (model.disabled || model.mode === 'preview') return null;
  return <WritingMenu label="拼音" icon={PinyinIcon} iconOnly open={!!intent} close={close} toggle={() => {
    if (intent) { close(); return true; }
    try {
      const next = prepareWritingPinyin(model);
      setBase(next.base); setReading(''); setError(''); setIntent(next);
      return true;
    } catch (reason) { model.setNotice(reason instanceof Error ? reason.message : String(reason)); return false; }
  }}>
    {intent && <form className="markdown-writing-link" onCompositionStart={() => { composing.current = true; }}
      onCompositionEnd={() => { composing.current = false; }} onKeyDown={event => {
        if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) event.stopPropagation();
      }} onSubmit={event => {
        event.preventDefault(); event.stopPropagation();
        if (composing.current) return;
        try { intent.apply(base, reading); close(); intent.focus(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
      }}>
      <label>汉字<input autoFocus={!intent.base} value={base} readOnly={!!intent.base} maxLength={pinyinLimits.base} onChange={event => { setBase(event.target.value); setError(''); }} /></label>
      <label>拼音<input autoFocus={!!intent.base} value={reading} placeholder="chóng yáng" spellCheck={false} maxLength={pinyinLimits.reading} onChange={event => { setReading(event.target.value); setError(''); }} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="writing-link-actions"><VectorButton type="submit">插入拼音</VectorButton>
        <VectorButton type="button" onClick={() => { close(); intent.focus(); }}>取消</VectorButton></div>
    </form>}
  </WritingMenu>;
}

