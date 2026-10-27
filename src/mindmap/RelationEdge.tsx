import { BaseEdge, EdgeText, useStore, useViewport, type Edge, type EdgeProps } from '@xyflow/react';
import type { relationGeometry } from './relationships';
import { visibleRelationPaths } from './relationViewport';
export type RelationFlowEdge = Edge<{ geometry: ReturnType<typeof relationGeometry> }, 'relationship'>;
export function RelationEdge({
  id,
  data,
  style,
  markerEnd,
  markerStart,
  label,
  labelStyle,
  labelBgStyle,
}: EdgeProps<RelationFlowEdge>) {
  const viewport = useViewport();
  const width = useStore((s) => s.width),
    height = useStore((s) => s.height);
  if (!data) return null;
  const padding = 64 / viewport.zoom;
  const parts = visibleRelationPaths(data.geometry, {
    x: -viewport.x / viewport.zoom - padding,
    y: -viewport.y / viewport.zoom - padding,
    width: width / viewport.zoom + padding * 2,
    height: height / viewport.zoom + padding * 2,
  });
  return (
    <>
      {parts.map((part, index) => (
        <BaseEdge
          key={index}
          id={index === 0 ? id : `${id}-clip-${index}`}
          path={part.path}
          style={{ ...style, ...(style?.strokeDasharray ? { strokeDashoffset: -(part.offset % 11) } : {}) }}
          {...(markerEnd && part.end ? { markerEnd } : {})}
          {...(markerStart && part.start ? { markerStart } : {})}
          interactionWidth={24}
        />
      ))}
      {label && (
        <EdgeText
          x={data.geometry.label.x}
          y={data.geometry.label.y}
          label={label}
          {...(labelStyle ? { labelStyle } : {})}
          {...(labelBgStyle ? { labelBgStyle } : {})}
        />
      )}
    </>
  );
}
