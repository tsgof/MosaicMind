import { VectorCopy } from '../ui/VectorCopy';
import { useEffect, useState } from 'react';
import type { ImageProps } from '@plait/common';
import { managedImageLease } from '../services/resourceResolver';
export function ManagedBoardImage({ imageItem, documentId }: ImageProps & { documentId: string }) {
  const [url, setUrl] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    setUrl('');
    setError('');
    if (!imageItem.url.startsWith('mosaicmind-resource://')) return;
    return managedImageLease(documentId, imageItem.url.slice(22), setUrl, setError);
  }, [documentId, imageItem.url]);
  return url ? (
    <img
      src={url}
      alt="白板受管图片"
      draggable={false}
      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
    />
  ) : (
    <VectorCopy as="span" role="status">
      {error || '读取受管图片…'}
    </VectorCopy>
  );
}
