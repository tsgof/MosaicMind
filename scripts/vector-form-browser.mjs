import fs from 'node:fs';
import path from 'node:path';

// Separate synthetic form for native edge cases that no domain form exposes together.
export const formFixtureSource = `
import { VectorField } from '/src/ui/VectorField';
import { VectorTextarea } from '/src/ui/VectorTextarea';
const fixture = document.createElement('div');
fixture.id = 'vector-form-fixture'; fixture.hidden = true;
fixture.style.cssText = 'position:fixed;inset:40px auto auto 40px;padding:20px;z-index:10000;background:var(--surface);width:340px';
document.body.append(fixture);
function FormFixture() {
  const [secret, setSecret] = React.useState('');
  const [text, setText] = React.useState('');
  return <form style={{display:'grid',gap:10}}>
    <label style={{display:'grid',gap:4}}>测试密码<VectorField type="password" aria-label="测试密码" value={secret} onChange={e=>setSecret(e.target.value)} style={{width:'100%',padding:'8px',fontSize:16}} /></label>
    <label style={{display:'grid',gap:4}}>测试多行<VectorTextarea aria-label="测试多行" value={text} onChange={e=>setText(e.target.value)} rows={4} style={{width:'100%',padding:'8px',fontSize:16,lineHeight:'24px',resize:'both'}} /></label>
    <label style={{display:'grid',gap:4}}>测试数字<VectorField type="number" aria-label="测试数字" min={1} max={10} step={1} defaultValue="4" style={{width:'100%',padding:'8px',fontSize:16}} /></label>
    <button type="reset">重置测试数字</button>
  </form>;
}
createRoot(fixture).render(<FormFixture />);
`;

async function ready(input) {
  await input.evaluate(node => new Promise(resolve => {
    const read = () => node.parentElement.dataset.ready === 'true' ? resolve() : requestAnimationFrame(read);
    read();
  }));
}

async function pixels(input, name, check, negative = false) {
  const field = input.locator('..');
  const paint = field.locator('.vector-field-paint');
  if (negative) await paint.evaluate(node => { node.style.visibility = 'hidden'; });
  const before = await field.screenshot();
  await paint.evaluate(node => { node.style.visibility = 'hidden'; });
  check(name, !before.equals(await field.screenshot()));
  await paint.evaluate(node => { node.style.visibility = ''; });
}

export async function verifyVectorForms(page, out, check) {
  await page.locator('#vector-form-fixture').evaluate(node => { node.hidden = false; });
  const password = page.getByLabel('测试密码', { exact: true });
  const syntheticSecret = 'synthetic-key-中文-🙂';
  await password.fill(syntheticSecret); await ready(password);
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture input[type=password]').parentElement.querySelector('.vector-field-paint text')?.textContent?.startsWith('•'));
  const privacy = await password.evaluate(node => {
    const host = node.parentElement;
    const text = host.querySelector('.vector-field-paint').textContent;
    const mirror = host.querySelector('.vector-field-mirror').shadowRoot?.textContent;
    return { text, mirror, length: node.value.length, type: node.type };
  });
  check('password SVG and mirror contain only masks while native password keeps its value', privacy.type === 'password' && privacy.text === '•'.repeat(privacy.length) && privacy.mirror === privacy.text && await password.inputValue() === syntheticSecret);
  await password.press('Tab');
  await pixels(password, 'masked password changes visible pixels', check);
  const text = page.getByRole('textbox', { name: '测试多行', exact: true });
  const initial = '第一行中文🙂\n第二行原生撤销与自动换行 '.repeat(8);
  await text.fill(initial); await ready(text);
  await text.press('Control+Home');
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture textarea').parentElement.querySelectorAll('.vector-field-paint text').length >= 3);
  check('multiline SVG uses visible wrapped lines and retains native text', await text.inputValue() === initial && await text.locator('..').locator('.vector-field-paint text').count() < 12);
  await text.press('Control+a');
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture textarea').parentElement.querySelector('.vector-field-selection'));
  check('multiline selection remains native and paints SVG highlights', await text.evaluate(node => node.selectionStart === 0 && node.selectionEnd === node.value.length));
  await page.keyboard.insertText('替换后\n第二行');
  await text.press('Control+z');
  check('multiline native undo restores the controlled value', await text.inputValue() === initial);
  await text.press('Control+End');
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture textarea').scrollTop > 0);
  check('multiline scrolling paints the visible end rather than the entire value', await text.locator('..').locator('.vector-field-paint text').count() < 12);
  await text.press('ArrowLeft');
  await pixels(text, 'multiline SVG changes pixels without native fallback', check, process.argv.includes('--textarea-negative-control'));
  await page.screenshot({ path: path.join(out, '10-vector-form-inputs.png') });
  const large = '长备注中文🙂 abcdefghijklmnopqrstuvwxyz\n'.repeat(1800).slice(0, 65536);
  await text.fill(large); await text.press('Control+End');
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture textarea').scrollTop > 1000);
  check('large multiline value is retained with bounded visible SVG lines', (await text.inputValue()).length === large.length && await text.locator('..').locator('.vector-field-paint text').count() < 12);
  await text.fill('缩放第一行中文🙂\n第二行与自动换行 '.repeat(3));
  await text.press('Control+Home');
  await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
  await ready(text);
  check('multiline SVG remains within the textarea at 150 percent zoom', await text.locator('..').locator('.vector-field-paint text').first().evaluate(node => {
    const box = node.getBBox(), host = node.closest('.vector-field');
    const input = host.querySelector('textarea'); return box.y >= 0 && box.y + box.height <= input.clientHeight;
  }));
  await page.screenshot({ path: path.join(out, '12-vector-multiline-150-percent.png') });
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });
  const beforeResize = await text.boundingBox();
  await page.mouse.move(beforeResize.x + beforeResize.width - 3, beforeResize.y + beforeResize.height - 3);
  await page.mouse.down();
  await page.mouse.move(beforeResize.x + beforeResize.width - 3, beforeResize.y + beforeResize.height + 45, { steps: 5 });
  await page.mouse.up();
  check('native textarea resize retains the SVG frame size', await text.evaluate(node => {
    const frame = node.parentElement.querySelector('.vector-field-frame');
    return node.clientHeight > 130 && Math.abs(frame.getBoundingClientRect().height - node.getBoundingClientRect().height) <= 1;
  }));
  await text.fill('');
  const protocol = await page.context().newCDPSession(page);
  await protocol.send('Input.imeSetComposition', { text: '多行中文', selectionStart: 4, selectionEnd: 4 });
  await page.evaluate(() => document.fonts.dispatchEvent(new Event('loadingdone')));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  check('multiline native IME remains unchanged and SVG preedit survives font refresh', await text.inputValue() === '多行中文' && await text.locator('..').getAttribute('data-composing') === 'true' && await text.evaluate(node => {
    const paint = node.parentElement.querySelector('.vector-field-paint');
    return getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(paint).visibility === 'visible' && paint.textContent.includes('多行中文') && !!paint.querySelector('.vector-field-composition');
  }));
  await protocol.send('Input.insertText', { text: '多行中文' });
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture textarea').parentElement.querySelector('.vector-field-paint text')?.textContent === '多行中文');
  check('multiline IME commit resumes SVG', true);
  await protocol.detach();
  const number = page.getByRole('spinbutton', { name: '测试数字', exact: true });
  await number.focus(); await number.press('ArrowUp');
  check('SVG number preserves native step and form constraints', await number.inputValue() === '5' && await number.evaluate(node => node.min === '1' && node.max === '10' && node.step === '1'));
  await number.press('Control+a'); await number.press('-');
  await page.waitForFunction(() => document.querySelector('#vector-form-fixture input[type=number]').validity.badInput);
  await page.waitForFunction(() => !document.querySelector('#vector-form-fixture input[type=number]').parentElement.hasAttribute('data-ready'));
  check('incomplete numeric input retains native invalid intermediate display', await number.evaluate(node => node.validity.badInput && getComputedStyle(node).webkitTextFillColor !== 'rgba(0, 0, 0, 0)'));
  await page.getByRole('button', { name: '重置测试数字', exact: true }).click();
  check('numeric native reset restores the default', await number.inputValue() === '4');
  await password.fill('');
  await page.locator('#vector-form-fixture').evaluate(node => { node.hidden = true; });
}

export async function verifyVectorMapForms(page, out, check) {
  const size = page.getByRole('spinbutton', { name: '主题字号', exact: true });
  await size.fill('20'); await size.press('ArrowUp');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.topics[0].styleOverrides?.fontSize === 21);
  check('number keyboard stepping updates the actual topic style', await size.inputValue() === '21');
  await ready(size);
  const box = await size.boundingBox();
  // Hit the original native spin-button, whose display is replaced by SVG arrows.
  await size.hover();
  await page.mouse.click(box.x + box.width - 15, box.y + box.height / 2 - 4);
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.topics[0].styleOverrides?.fontSize === 22);
  check('SVG stepper pointer hit retains native increment behavior', await size.inputValue() === '22');
  await pixels(size, 'numeric SVG changes visible pixels', check);
  const note = page.getByRole('textbox', { name: '纯文本备注', exact: true });
  await note.fill('SVG 备注第一行\n第二行内容');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.topics[0].note === 'SVG 备注第一行\n第二行内容');
  check('SVG multiline inspector writes through the original map handler', await note.inputValue() === 'SVG 备注第一行\n第二行内容');
  await page.screenshot({ path: path.join(out, '13-vector-topic-form.png') });
  const topic = page.locator('.map-topic').first();
  await topic.dblclick();
  const editor = page.getByRole('textbox', { name: '编辑主题文字', exact: true });
  await editor.fill('SVG主题编辑'); await ready(editor);
  await editor.press('Enter');
  await page.waitForFunction(() => window.vectorAcceptance.mindmaps.get().document.topics[0].text === 'SVG主题编辑');
  check('SVG topic textarea preserves Enter commit and the actual document', await page.locator('.map-topic-text svg text').first().textContent() === 'SVG主题编辑');
  await page.getByRole('button', { name: '整图属性与主题', exact: true }).click();
  const file = page.getByLabel('自定义背景图片', { exact: true });
  const png = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas'); canvas.width = 32; canvas.height = 32;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#365e58'; ctx.fillRect(0, 0, 32, 32);
    ctx.fillStyle = '#d6c59e'; ctx.fillRect(0, 0, 16, 16);
    return canvas.toDataURL('image/png').split(',')[1];
  }), 'base64');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), file.press('Enter')]);
  await chooser.setFiles({ name: 'synthetic-background.png', mimeType: 'image/png', buffer: png });
  await page.waitForFunction(() => !!window.vectorAcceptance.mindmaps.get().document.backgroundImage);
  check('SVG file control preserves decoding, document update and native reset', await file.inputValue() === '' && await file.locator('..').locator('.vector-text-paint text').first().textContent() === '选择文件');
  await page.screenshot({ path: path.join(out, '11-vector-map-form.png') });
  fs.writeFileSync(path.join(out, 'form-checks.json'), JSON.stringify({ checked: ['native password masks', 'multiline undo/scroll/IME', 'native number step/invalid/reset', 'actual topic edit', 'background file'] }, null, 2));
}
