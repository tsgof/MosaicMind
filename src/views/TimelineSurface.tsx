import type { ComponentPropsWithRef } from 'react';
import './timelineSurface.css';

/** Decorations never intercept the original section, drag handlers or focus targets. */
export function TimelineCluster({ children, ...props }: ComponentPropsWithRef<'section'>) {
  return <section {...props} className="timeline-cluster">
    <svg className="timeline-cluster-axis" aria-hidden="true" focusable="false"><line x1="8" y1="0" x2="8" y2="100%" /></svg>
    <svg className="timeline-cluster-marker" width="16" height="14" aria-hidden="true" focusable="false">
      <circle className="timeline-marker-outline" cx="8" cy="7" r="6.5" />
      <circle className="timeline-marker-fill" cx="8" cy="7" r="5.5" />
    </svg>
    {children}
  </section>;
}

export function TimelineCard({ children, ...props }: ComponentPropsWithRef<'article'>) {
  return <article {...props}>
    <svg className="timeline-card-paint" aria-hidden="true" focusable="false">
      <rect className="timeline-card-ring" x="-.5" y="-.5" width="calc(100% + 1px)" height="calc(100% + 1px)" rx="5.5" />
      <rect className="timeline-card-fill" x=".5" y=".5" width="calc(100% - 1px)" height="calc(100% - 1px)" rx="4.5" />
    </svg>
    {children}
  </article>;
}
