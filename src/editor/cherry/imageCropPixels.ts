import { RESOURCE_LIMITS } from '../../domain/documentResources';

export interface CropRect { x: number; y: number; width: number; height: number }

export function validImageCrop(rect: CropRect, width: number, height: number) {
  return [rect.x, rect.y, rect.width, rect.height].every(Number.isSafeInteger) &&
    rect.x >= 0 && rect.y >= 0 && rect.width > 0 && rect.height > 0 &&
    rect.x + rect.width <= width && rect.y + rect.height <= height &&
    (rect.width < width || rect.height < height);
}

/** Use the same decoded pixels as the preview; no scaling or source-file access. */
export async function encodeImageCrop(image: HTMLImageElement, rect: CropRect): Promise<File> {
  if (!validImageCrop(rect, image.naturalWidth, image.naturalHeight)) throw new Error('请选择原图内有效且比原图小的裁剪范围。');
  const canvas = document.createElement('canvas');
  canvas.width = rect.width;
  canvas.height = rect.height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('无法创建裁剪画布。');
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(value => value ? resolve(value) : reject(new Error('裁剪图片编码失败。')), 'image/png');
    });
    if (!blob.size || blob.size > RESOURCE_LIMITS.fileBytes) throw new Error('裁剪副本超过 8 MiB，请选择更小的区域。');
    return new File([blob], '裁剪副本.png', { type: 'image/png' });
  } finally {
    canvas.width = canvas.height = 0;
  }
}
