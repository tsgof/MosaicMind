import type { CSSProperties } from 'react';
import { z } from 'zod';

export const hexColorSchema = z.string().regex(/^#[\da-f]{6}$/i);
export const backdropImageByteLimit = 700_000;
export const backdropSchema = z.object({
  kind: z.enum(['none', 'color', 'image']).catch('none'),
  color: hexColorSchema.catch('#dce7e3'),
  image: z.string().max(backdropImageByteLimit).regex(/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/).nullable().catch(null),
  name: z.string().max(160).catch(''),
  fit: z.enum(['cover', 'contain', 'tile']).catch('cover'),
  position: z.enum(['center', 'top', 'bottom', 'left', 'right']).catch('center'),
  blur: z.number().int().min(0).max(64).catch(16),
  tint: z.number().int().min(0).max(100).catch(70),
  saturation: z.number().int().min(0).max(200).catch(100),
  brightness: z.number().int().min(30).max(150).catch(100),
  tone: z.enum(['auto', 'light', 'dark']).catch('auto'),
});
export type MarkdownBackdrop = z.infer<typeof backdropSchema>;
export const defaultBackdrop = backdropSchema.parse({});

/** Only bounded scalar settings and an embedded, locally decoded bitmap reach CSS. */
export function backdropStyle(value: MarkdownBackdrop): CSSProperties {
  return {
    '--backdrop-color': value.kind === 'color' ? value.color : 'var(--bg)',
    '--backdrop-image': value.kind === 'image' && value.image ? `url("${value.image}")` : 'none',
    '--backdrop-size': value.fit === 'tile' ? '320px auto' : value.fit,
    '--backdrop-repeat': value.fit === 'tile' ? 'repeat' : 'no-repeat',
    '--backdrop-position': value.position,
    '--backdrop-blur': `${value.blur}px`, '--backdrop-tint': value.tint / 100,
    '--backdrop-saturation': `${value.saturation}%`, '--backdrop-brightness': `${value.brightness}%`,
  } as CSSProperties;
}

/** Keep the durable copy comfortably below SettingsStore's 1 MB JSON limit.
 * Browser decoding/canvas handle orientation and conversion; no upload or source mutation. */
export async function readBackdropImage(file: File, signal?: AbortSignal, imageBudget = () => backdropImageByteLimit): Promise<{ image: string; name: string }> {
  if (!/^image\/(?:png|jpeg|webp|gif|avif|bmp|x-ms-bmp)$/i.test(file.type)) throw new Error('请选择 PNG、JPG、WebP、GIF、AVIF 或 BMP 图片。');
  if (file.size > 30 * 1024 * 1024) throw new Error('图片超过 30 MB，请缩小后重试。');
  signal?.throwIfAborted();
  const url = URL.createObjectURL(file), image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      const abort = () => { image.src = ''; reject(new DOMException('已取消', 'AbortError')); };
      image.onload = () => { signal?.removeEventListener('abort', abort); resolve(); };
      image.onerror = () => { signal?.removeEventListener('abort', abort); reject(new Error('无法解码这张图片，请选择其他图片。')); };
      signal?.addEventListener('abort', abort, { once: true });
      image.src = url;
    });
    signal?.throwIfAborted();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('图片尺寸无效。');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1920 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('图片处理不可用，请重试。');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.65, 0.45, 0.25]) {
      const data = canvas.toDataURL('image/webp', quality);
      if (data.length <= imageBudget() && backdropSchema.shape.image.safeParse(data).success) return { image: data, name: file.name.slice(0, 160) };
    }
    throw new Error('图片压缩后仍过大，请选择尺寸更小或细节更少的图片。');
  } finally { URL.revokeObjectURL(url); }
}
