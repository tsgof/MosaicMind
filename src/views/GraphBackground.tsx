import { useId } from 'react';
import './svgGraph.css';

/** The grid remains SVG when the graph is empty, loading or using its list. */
export function GraphBackground() {
  const id = `graph-grid-${useId().replaceAll(':', '')}`;
  return <svg className="svg-graph-backdrop" width="100%" height="100%" aria-hidden="true" focusable="false">
    <defs><pattern id={id} width={20} height={20} patternUnits="userSpaceOnUse"><circle cx={0} cy={0} r={.7} className="svg-graph-dot"/></pattern></defs>
    <rect width="100%" height="100%" className="svg-graph-background"/>
    <rect width="100%" height="100%" fill={`url(#${id})`}/>
  </svg>;
}
