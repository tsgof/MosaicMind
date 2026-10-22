// Drive the visible command menu in isolated desktop acceptance runs.
export async function fileCommand(evaluate, until, label, group) {
  await evaluate(`document.querySelector('[data-file-trigger]').click()`);
  const item = name => `[...document.querySelectorAll('[role="menuitem"]')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(name)}||n.textContent.trim()===${JSON.stringify(name)})`;
  if (group) { await until(`!!(${item(group)})`); await evaluate(`(${item(group)}).click()`); }
  await until(`!!(${item(label)})`);
  await evaluate(`(()=>{const n=${item(label)};if(n.getAttribute('aria-disabled')==='true')throw Error(n.title);n.click()})()`);
}
