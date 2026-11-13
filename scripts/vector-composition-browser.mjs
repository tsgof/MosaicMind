/** CDP exercises the browser composition path, not a human system IME. */
export async function verifyVectorComposition(page, editor, root, check, label) {
  await editor.focus();await page.keyboard.press('Control+End');
  const original=await editor.textContent();
  const session=await page.context().newCDPSession(page);
  try {
    await session.send('Input.imeSetComposition',{text:'组合测试',selectionStart:4,selectionEnd:4});
    await page.waitForFunction(node=>node.dataset.vectorComposing==='true',await root.elementHandle());
    check(`${label} browser composition retains native glyphs and hides its SVG layer`,await root.evaluate(node=>{
      const editable=node.querySelector('[contenteditable="true"]');
      return editable && getComputedStyle(editable).webkitTextFillColor!=='rgba(0, 0, 0, 0)' && getComputedStyle(node.querySelector(':scope > .vector-document-paint')).visibility==='hidden';
    }));
    await session.send('Input.insertText',{text:'组合测试'});
    await page.waitForFunction(node=>!node.hasAttribute('data-vector-composing') && node.querySelector(':scope > svg')?.textContent.includes('组合测试'),await root.elementHandle());
    check(`${label} composition commits through the original editable DOM and restores SVG`,(await editor.textContent()).includes('组合测试'));
    await page.keyboard.press('Control+z');
    await page.waitForFunction(({node,text})=>node.textContent===text,{node:await editor.elementHandle(),text:original});
    check(`${label} committed composition uses native undo`,await editor.textContent()===original);
  } finally { await session.detach(); }
}
