// Gallery scene setup only; no routine production action is synthesized by the candidate UI.
const scene = new URLSearchParams(location.search).get('scene') || 'paragraph';
{
  const init = () => {
    const v = document.querySelector('.cm-editor') && window.editorAcceptance?.view?.();
    if (!v || !document.querySelector('.markdown-preview-pane')) return requestAnimationFrame(init);
    const mode = scene === 'read' ? 'preview' : 'source',
      label = scene === 'read' ? '阅读预览' : '源码';
    const sel = document.querySelector('select[aria-label="正文显示"],select[aria-label="Markdown 显示方式"]');
    if (sel) {
      sel.value = mode;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (document.querySelector('.lab-tasks'))
      [...document.querySelectorAll('.lab-tasks button')]
        .find((b) => b.textContent === (scene === 'read' ? '阅读' : '写作'))
        ?.click();
    else
      [...document.querySelectorAll('.markdown-mode-buttons button')]
        .find((b) => b.getAttribute('aria-label') === label || b.textContent === label)
        ?.click();
    requestAnimationFrame(() => {
      const s = v.state.doc.toString(),
        needle = scene === 'selection' ? '固定快照' : scene === 'table' ? '阶段' : '事务边界',
        a = Math.max(0, s.indexOf(needle));
      if (scene !== 'read') {
        v.dispatch({ selection: { anchor: a, head: a + (scene === 'selection' ? needle.length : 0) } });
        v.focus();
      }
      document.documentElement.dataset.sceneReady = scene;
    });
  };
  requestAnimationFrame(init);
}
