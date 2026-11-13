import { useLayoutEffect, useRef, useState, type InputHTMLAttributes, type Ref } from 'react';
import { VectorText } from './VectorText';
import './vectorFileInput.css';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { ref?: Ref<HTMLInputElement> };

/** The real file input owns the picker, files, validation and form submission. */
export function VectorFileInput({ ref, ...props }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('未选择文件');
  useLayoutEffect(() => {
    const node = input.current;
    if (!node) return;
    let frame = 0;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setName(Array.from(node.files ?? [], file => file.name).join('、') || '未选择文件'));
    };
    node.addEventListener('change', read); node.addEventListener('cancel', read);
    node.form?.addEventListener('reset', read);
    return () => {
      cancelAnimationFrame(frame);
      node.removeEventListener('change', read); node.removeEventListener('cancel', read);
      node.form?.removeEventListener('reset', read);
    };
  }, []);
  return <span className="vector-file-input" hidden={props.hidden} dir={props.dir}>
    <svg width="100%" height="100%" aria-hidden="true" focusable="false"><rect x=".5" y=".5" width="calc(100% - 1px)" height="calc(100% - 1px)" rx="3" fill="var(--surface)" stroke="var(--border)" /></svg>
    <span className="vector-file-label" aria-hidden="true"><VectorText>选择文件</VectorText><VectorText>{name}</VectorText></span>
    <input {...props} type="file" ref={node => {
      input.current = node;
      if (typeof ref === 'function') return ref(node);
      if (ref) ref.current = node;
    }} />
  </span>;
}
