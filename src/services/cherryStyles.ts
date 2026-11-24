import { validCherryColor } from './cherryInlineSyntax';
import { imagePresentationSchema, imagePresentationStyle } from '../domain/markdownImagePresentation';

/** Only parser-generated scalar values, with no arbitrary style pass-through. */
export function cherryStyle(properties: Record<string, unknown>): Record<string, string> {
  const result: Record<string, string> = {};
  if (typeof properties.dataResource === 'string') {
    const image = imagePresentationSchema.safeParse({ width: properties.dataImageWidth || null, align: properties.dataImageAlign ?? 'inline' });
    if (image.success) Object.assign(result, imagePresentationStyle(image.data));
  }
  if (typeof properties.dataCherryBackground === 'string' && validCherryColor(properties.dataCherryBackground)) result.backgroundColor = properties.dataCherryBackground;
  if (typeof properties.dataCherryColor === 'string' && validCherryColor(properties.dataCherryColor)) result.color = properties.dataCherryColor;
  if (typeof properties.dataCherrySize === 'string' && /^(?:[1-9]|[1-6]\d|7[0-2])$/.test(properties.dataCherrySize)) result.fontSize = `${properties.dataCherrySize}px`;
  if (typeof properties.dataCherryAlign === 'string' && /^(left|center|right|justify)$/.test(properties.dataCherryAlign)) result.textAlign = properties.dataCherryAlign;
  return result;
}
