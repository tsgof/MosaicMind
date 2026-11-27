import type { Element } from 'hast';
import { ManagedImage } from './ManagedResource';
import { VectorButton } from '../ui/VectorButton';
import { imageFloatSide, previewImagePresentation } from '../domain/markdownImagePresentation';
import type { ResolveImageResize } from './usePreviewImageWidth';
import { ImageStyleTrigger } from './cherry/ImageStyleTrigger';

export function PreviewManagedMarkdownImage({ node, id, noteId, inLink, imageViewerScope, onEditImage, resolveImageResize }: {
  node: Element; id: string; noteId: string; inLink: boolean; imageViewerScope: string | undefined;
  onEditImage: ((offset: number) => void) | undefined; resolveImageResize: ResolveImageResize | undefined;
}) {
  const presentation = previewImagePresentation(node.properties);
  const offset = node.position?.start.offset;
  const float = !inLink && imageFloatSide(presentation.align);
  const actions = onEditImage && offset !== undefined && <>
    <VectorButton type="button" className="preview-image-edit" onClick={onEditImage.bind(null, offset)}>调整图片</VectorButton>
    {!inLink && <ImageStyleTrigger offset={offset} />}
  </>;
  return <span data-source-start={offset} data-source-end={node.position?.end.offset} className="preview-managed-image">
    <ManagedImage key={`${noteId}:${id}`} noteId={noteId} id={id} viewerScope={inLink ? undefined : imageViewerScope}
      label={typeof node.properties.dataResourceLabel === 'string' ? node.properties.dataResourceLabel : '受管图片'}
      beginResize={resolveImageResize && offset !== undefined ? resolveImageResize.bind(null, offset) : undefined}
      presentation={presentation} allowFloat={!inLink} floatActions={float ? actions : undefined} />
    {!float && actions}
  </span>;
}
