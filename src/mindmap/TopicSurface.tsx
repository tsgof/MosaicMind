import { useId } from 'react';
import type { Topic } from './domain';
import './topicSurface.css';

/** Geometry is painted in SVG; the existing node still owns layout and pointer handling. */
export function TopicSurface({ shape }: { shape: Topic['style']['shape'] }) {
  const shadow = `topic-shadow-${useId().replaceAll(':', '')}`;
  const kind = shape ?? 'rounded';
  return <svg className="map-topic-surface" width="100%" height="100%" aria-hidden="true" focusable="false">
    <defs><filter id={shadow} x="-30%" y="-60%" width="160%" height="220%"><feDropShadow dx="0" dy="2" stdDeviation="2" floodColor="#000" floodOpacity=".04" /></filter></defs>
    <rect className="map-topic-hover-ring" x="-1.5" y="-1.5" width="calc(100% + 3px)" height="calc(100% + 3px)" rx="var(--topic-radius)" fill="none" strokeWidth="3" />
    <rect className="map-topic-state-ring" x="var(--topic-ring-offset)" y="var(--topic-ring-offset)" width="calc(100% - var(--topic-ring-offset) - var(--topic-ring-offset))" height="calc(100% - var(--topic-ring-offset) - var(--topic-ring-offset))" rx="var(--topic-radius)" fill="none" />
    {kind === 'diamond' ? (
      <svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" overflow="visible">
        <polygon className="map-topic-shape" points="50,1 99,50 50,99 1,50" vectorEffect="non-scaling-stroke" />
      </svg>
    ) : kind === 'ellipse' ? (
      <ellipse className="map-topic-shape" cx="50%" cy="50%" rx="calc(50% - var(--topic-half-stroke))" ry="calc(50% - var(--topic-half-stroke))" filter={`url(#${shadow})`} />
    ) : (
      <rect className="map-topic-shape" x="var(--topic-half-stroke)" y="var(--topic-half-stroke)" width="calc(100% - var(--topic-stroke-width))" height="calc(100% - var(--topic-stroke-width))" rx="var(--topic-radius)" filter={`url(#${shadow})`} />
    )}
  </svg>;
}
