import { useEffect, useRef, useState } from 'react';
import { managedImageLease } from '../../services/resourceResolver';
import { VectorButton } from '../../ui/VectorButton';
import { VectorCopy } from '../../ui/VectorCopy';
import { VectorField } from '../../ui/VectorField';
import { encodeImageCrop, validImageCrop, type CropRect } from './imageCropPixels';

const fields = [['x', '左偏移'], ['y', '顶偏移'], ['width', '裁剪宽度'], ['height', '裁剪高度']] as const;

export function MarkdownImageCrop({ noteId, id, disabled, cancel, prepare }: {
  noteId: string; id: string; disabled: boolean;
  cancel(): void; prepare(encode: () => Promise<File>): void;
}) {
  const image = useRef<HTMLImageElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [values, setValues] = useState({ x: '', y: '', width: '', height: '' });
  useEffect(() => managedImageLease(noteId, id, setUrl, setError), [id, noteId]);
  useEffect(() => { cancelButton.current?.focus({ preventScroll: true }); }, []);
  const rect: CropRect = { x: +values.x, y: +values.y, width: +values.width, height: +values.height };
  const valid = !!size.width && Object.values(values).every(value => value !== '') && validImageCrop(rect, size.width, size.height);
  const percent = (px: number, axis: keyof typeof size) => `${100 * px / size[axis]}%`;
  return <>
    <VectorCopy as="strong">裁剪当前图片</VectorCopy>
    <VectorCopy as="p" className="image-editor-hint">输入原图像素；框内为保留区域。裁剪副本只替换这一处引用。</VectorCopy>
    {url && <div className="image-crop-preview" style={size.width ? { width: `min(100%, ${Math.min(size.width, size.width * 200 / size.height)}px)` } : undefined}>
      <img ref={image} src={url} alt="原图与裁剪范围预览" onLoad={(event) => {
        const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
        setSize({ width, height });
        setValues({ x: '0', y: '0', width: String(width), height: String(height) });
      }} onError={() => setError('无法解码受管原图。请返回图片调整后重试。')} />
      {valid && <span className="image-crop-region" aria-hidden="true" style={{ left: percent(rect.x, 'width'),
        top: percent(rect.y, 'height'), width: percent(rect.width, 'width'), height: percent(rect.height, 'height') }} />}
    </div>}
    {error ? <VectorCopy as="p" role="alert">{error}</VectorCopy> : !size.width ?
      <VectorCopy as="p" role="status">正在读取受管原图…</VectorCopy> : <>
        <div className="image-editor-controls">
          {fields.map(([key, label]) => <VectorCopy as="label" key={key}>{label}
            <VectorField type="number" step={1} min={key === 'x' || key === 'y' ? 0 : 1}
              disabled={disabled} value={values[key]} onChange={event => setValues({ ...values, [key]: event.target.value })} />
          </VectorCopy>)}
        </div>
        <VectorCopy as="p" className="image-editor-hint" role="status">原图 {size.width} × {size.height} px · {valid ? `输出 ${rect.width} × ${rect.height} px` : '请选择原图内有效且更小的整数范围'}</VectorCopy>
      </>}
    <div className="image-editor-footer">
      <VectorButton type="button" disabled={disabled || !!error || !valid} onClick={() => {
        const decoded = image.current;
        if (decoded) prepare(() => encodeImageCrop(decoded, rect));
      }}>准备裁剪副本</VectorButton>
      <VectorButton ref={cancelButton} type="button" onClick={cancel}>取消裁剪</VectorButton>
    </div>
  </>;
}
