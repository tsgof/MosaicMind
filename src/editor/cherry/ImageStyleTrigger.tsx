import { useContext } from 'react';
import { VectorButton } from '../../ui/VectorButton';
import { ImageStyleScope } from './imageStyleScope';

export function ImageStyleTrigger({ offset }: { offset: number }) {
  const open = useContext(ImageStyleScope);
  return open && <VectorButton type="button" className="preview-image-edit" data-image-style-trigger={offset}
    onClick={event => open(offset, event.currentTarget)}>图片样式</VectorButton>;
}
