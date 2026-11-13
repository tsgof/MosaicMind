/** Test-build control only. The comparison removes the new CM drawing plugin,
 * while keeping identical input, repository, virtual editor and UI code. */
export function vectorBaselinePlugins(args) {
  if (!args.includes('--editor-baseline')) return [];
  return [{ name: 'vector-editor-native-baseline', enforce: 'pre', transform(source, id) {
    if (!id.replaceAll('\\','/').endsWith('/src/editor/cherry/useCherryEditorLifecycle.ts')) return;
    if (!source.includes('        vectorMarkdown,')) throw Error('Native baseline could not remove the exact drawing extension');
    return source.replace('        vectorMarkdown,','');
  } }];
}
