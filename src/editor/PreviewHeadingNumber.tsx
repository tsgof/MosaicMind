import { useContext } from 'react';
import { PreviewHeadingNumbers } from './previewHeadingNumbers';
import './previewHeadingNumber.css';

export function PreviewHeadingNumber({ offset }: { offset: number }) {
  const number = useContext(PreviewHeadingNumbers)?.get(offset);
  return number ? <span className="preview-heading-number" aria-hidden="true" data-heading-number={number} /> : null;
}
