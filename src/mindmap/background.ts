import type { MindmapDocument } from './domain';

export async function readBackground(file: File): Promise<NonNullable<MindmapDocument['backgroundImage']>> {
  if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/avif'].includes(file.type))
    throw Error('请选择 PNG、JPEG、WebP、GIF、BMP 或 AVIF 图片；动画使用静态帧。');
  if (file.size > 8 * 1024 * 1024) throw Error('背景图片文件最多 8 MiB。');
  const bitmap = await createImageBitmap(file);
  try {
    if (bitmap.width > 8192 || bitmap.height > 8192 || bitmap.width * bitmap.height > 16_000_000)
      throw Error('背景图片最长边 8192，最多 1600 万像素，请缩小后重试。');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('无法处理背景图片，请重试。');
    ctx.drawImage(bitmap, 0, 0);
    const data = canvas.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
    if (data.length > 5_600_000) throw Error('处理后的背景超过 4 MiB，请压缩图片后重试。');
    return { data, fit: 'cover', opacity: 35 };
  } finally {
    bitmap.close();
  }
}
