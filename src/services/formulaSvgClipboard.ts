export class FormulaSvgError extends Error {}

export async function writeFormulaSvgClipboard(generate: () => Promise<string>, current: () => boolean): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined' || ClipboardItem.supports?.('text/plain') === false) {
    throw new Error('SVG clipboard is not available');
  }
  // Initiate the write in the trusted gesture. Rejecting its payload never supplies
  // bytes to the clipboard, including if the source/preview changed while loading.
  const payload = generate().then(svg => {
    if (!current()) throw new FormulaSvgError('预览已变化，请重新打开公式菜单');
    return new Blob([svg], { type: 'text/plain' });
  });
  const write = Promise.resolve().then(() => navigator.clipboard.write([new ClipboardItem({ 'text/plain': payload })]));
  await Promise.all([payload, write]);
}
