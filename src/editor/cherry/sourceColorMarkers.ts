import type { Range } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';

const marker = Decoration.mark({ class: 'cm-source-color-marker' });

function inactiveColorMarkers(view: EditorView) {
  const { state } = view, tree = syntaxTree(state);
  const markers: Range<Decoration>[] = [];
  const seen = new Set<number>();
  for (const range of view.visibleRanges) {
    tree.iterate({ from: range.from, to: range.to, enter(node) {
      if (node.name !== 'CherryColor') return;
      if (state.selection.ranges.some(selection => selection.from <= node.to && selection.to >= node.from)) return false;
      for (const child of node.node.getChildren('CherryMark')) {
        if (child.from >= child.to || seen.has(child.from)) continue;
        seen.add(child.from);
        markers.push(marker.range(child.from, child.to));
      }
    } });
  }
  return Decoration.set(markers, true);
}

export const sourceColorMarkers = ViewPlugin.fromClass(class {
  decorations;
  constructor(view: EditorView) { this.decorations = inactiveColorMarkers(view); }
  update(update: ViewUpdate) {
    if (update.view.compositionStarted) {
      if (update.docChanged) this.decorations = this.decorations.map(update.changes);
      return;
    }
    if (update.docChanged || update.viewportChanged || update.selectionSet || syntaxTree(update.state) !== syntaxTree(update.startState)) {
      this.decorations = inactiveColorMarkers(update.view);
    }
  }
}, { decorations: value => value.decorations });
