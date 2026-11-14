import type Graph from 'graphology';
import { observeVectorLayout } from '../ui/vectorLayoutObservers';
import { SvgGraphGeometry, type GraphPoint } from './svgGraphGeometry';
import { svgGraphGestures } from './svgGraphGestures';
import { SvgGraphLabels, type GraphLabel } from './svgGraphLabels';
import type { GraphFocus } from './svgGraphFocus';
import './svgGraph.css';

export interface SvgGraphNode extends GraphPoint {
  label: string;
  size: number;
  color: string;
}
interface Options {
  restoreFocus: GraphFocus;
  nodeReducer(key: string, data: SvgGraphNode): Partial<SvgGraphNode>;
  onNode(id: string): void;
  onEdge(id: string): void;
}
const ns = 'http://www.w3.org/2000/svg';
const svg = <T extends keyof SVGElementTagNameMap>(tag: T, attributes: Record<string, string | number> = {}) => {
  const node = document.createElementNS(ns, tag);
  attrs(node, attributes);
  return node;
};
const attrs = (node: SVGElement, values: Record<string, string | number>) => {
  for (const [key, value] of Object.entries(values)) if (node.getAttribute(key) !== String(value)) node.setAttribute(key, String(value));
};

/** SVG scene adapter over the existing Graphology graph and Sigma Camera.
 * No canvas, WebGL context, foreignObject, bitmap, or second domain model. */
export class SvgGraphRenderer {
  private layer = svg('svg', { class: 'svg-knowledge-graph', role: 'group', 'aria-label': '图谱绘制', width: '100%', height: '100%' });
  private geometry = new SvgGraphGeometry();
  private nodes = svg('g', { class: 'svg-graph-nodes' });
  private edges = svg('g', { class: 'svg-graph-edges' });
  private edgeLabels = svg('g', { class: 'svg-graph-labels' });
  private nodeElements = new Map<string, SVGGElement>();
  private edgeElements = new Map<string, SVGGElement>();
  private edgeLabelElements = new Map<string, SVGTextElement>();
  private observer: ResizeObserver;
  private disposeLayout: () => void;
  private disposeGestures: () => void;
  private frame = 0;
  private disposed = false;
  private labels = new SvgGraphLabels();

  constructor(private graph: Graph, private root: HTMLElement, private options: Options) {
    this.layer.append(this.edges, this.edgeLabels, this.nodes);
    root.append(this.layer);
    this.geometry.camera.on('updated', this.schedule);
    this.observer = new ResizeObserver(() => this.refresh()); this.observer.observe(root);
    this.disposeLayout = observeVectorLayout(() => { this.labels.clear(); this.schedule(); });
    this.disposeGestures = svgGraphGestures(this.layer, this.geometry);
    this.refresh();
  }

  getCamera() { return this.geometry.camera; }
  graphToViewport(point: GraphPoint) { return this.geometry.project(point); }

  refresh() {
    if (this.disposed) return;
    this.geometry.update(this.graph, this.root);
    this.schedule();
  }

  private schedule = () => {
    if (this.disposed || this.frame) return;
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.paint(); });
  };

  private action(group: SVGGElement, name: string, run: () => void) {
    attrs(group, { role: 'button', tabindex: 0, 'aria-label': name });
    group.addEventListener('click', run);
    group.addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && !event.isComposing) { event.preventDefault(); run(); }
    });
  }

  private paint() {
    if (this.disposed) return;
    this.geometry.updateCamera();
    const positions = new Map<string, GraphPoint>();
    const visibleNodes = new Set<string>(), visibleEdges = new Set<string>();
    const scale = 1 / Math.sqrt(this.geometry.camera.ratio);
    const labels: GraphLabel[] = [], circles: { x: number; y: number; width: number; height: number }[] = [];
    this.graph.forEachNode((id, attributes) => {
      const original = { x: Number(attributes.x), y: Number(attributes.y), size: Number(attributes.size), color: String(attributes.color), label: String(attributes.label) };
      const data = { ...original, ...this.options.nodeReducer(id, original) };
      const point = this.geometry.project(data); positions.set(id, point);
      const radius = data.size * scale;
      if (point.x < -200 - radius || point.x > this.geometry.width + radius || point.y < -30 - radius || point.y > this.geometry.height + radius) return;
      visibleNodes.add(id);
      let group = this.nodeElements.get(id);
      if (!group) {
        group = svg('g', { class: 'svg-graph-node', 'data-node-id': id });
        group.append(svg('circle'), svg('text', { 'dominant-baseline': 'central', 'font-size': 14 }));
        this.action(group, data.label, () => this.options.onNode(id));
        this.nodeElements.set(id, group); this.nodes.append(group);
      }
      attrs(group, { transform: `translate(${point.x} ${point.y})`, 'aria-label': data.label });
      attrs(group.children[0] as SVGCircleElement, { r: radius, fill: data.color });
      const label = group.children[1] as SVGTextElement;
      if (label.textContent !== data.label) label.textContent = data.label;
      attrs(label, { x: radius + 3 });
      labels.push({ text: label, x: point.x, y: point.y, priority: 100 + radius, active: radius >= 8 });
      circles.push({ x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2 });
    });
    this.graph.forEachEdge((id, data, source, target) => {
      const a = positions.get(source), b = positions.get(target);
      if (!a || !b) return;
      if (Math.max(a.x,b.x)<-30 || Math.min(a.x,b.x)>this.geometry.width+30 || Math.max(a.y,b.y)<-30 || Math.min(a.y,b.y)>this.geometry.height+30) return;
      visibleEdges.add(id);
      let group = this.edgeElements.get(id);
      if (!group) {
        group = svg('g', { class: 'svg-graph-edge', 'data-edge-id': id });
        group.append(svg('path', { fill: 'none', class: 'svg-graph-edge-line' }), svg('path', { fill: 'none', stroke: 'transparent', 'stroke-width': 12, 'pointer-events': 'stroke' }));
        const label = svg('text', { 'font-size': 12, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
        this.edgeLabelElements.set(id, label); this.edgeLabels.append(label);
        this.action(group, String(data.label), () => this.options.onEdge(id));
        this.edgeElements.set(id, group); this.edges.append(group);
      }
      const path = source === target ? `M${a.x} ${a.y}c-50 -70 50 -70 0 0` : `M${a.x} ${a.y}L${b.x} ${b.y}`;
      attrs(group.children[0] as SVGPathElement, { d: path, stroke: String(data.color), 'stroke-width': Number(data.size) * scale });
      attrs(group.children[1] as SVGPathElement, { d: path });
      const label = this.edgeLabelElements.get(id)!;
      if (label.textContent !== String(data.label)) label.textContent = String(data.label);
      attrs(label, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 5, 'aria-hidden': 'true' });
      labels.push({ text: label, x: 0, y: 0, priority: 0, active: true });
    });
    for (const [id, group] of this.nodeElements) if (!visibleNodes.has(id)) { group.remove(); this.nodeElements.delete(id); }
    for (const [id, group] of this.edgeElements) if (!visibleEdges.has(id)) {
      group.remove(); this.edgeElements.delete(id);
      this.edgeLabelElements.get(id)?.remove(); this.edgeLabelElements.delete(id);
    }
    this.labels.place(labels, circles, this.geometry.width, this.geometry.height);
    const focus = this.options.restoreFocus;
    if (focus) {
      if (document.activeElement === document.body || this.root.contains(document.activeElement)) {
        const element = focus.node ? this.nodeElements.get(focus.node) : focus.edge ? this.edgeElements.get(focus.edge) : undefined;
        element?.focus({ preventScroll: true });
      }
      this.options.restoreFocus = null;
    }
  }

  kill() {
    this.disposed = true; cancelAnimationFrame(this.frame);
    this.observer.disconnect(); this.disposeLayout(); this.disposeGestures();
    this.geometry.camera.off('updated', this.schedule);
    this.layer.remove(); this.nodeElements.clear(); this.edgeElements.clear(); this.edgeLabelElements.clear();
  }
}
