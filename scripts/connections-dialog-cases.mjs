export const connectionsEntry = `import React from 'react';
import {createRoot} from 'react-dom/client';
import {createStore} from 'zustand/vanilla';
import {ConnectionsPanel} from '/src/application/ConnectionsPanel';
import '/src/styles.css';
const store=createStore(()=>({enabled:true,config:{command:'synthetic.exe',args:['--mcp-stdio','synthetic']},clients:[],principals:[],profiles:[],tasks:[],taskCursors:{},exports:[],confirmations:[],audit:[]}));
window.connectSyntheticClient=()=>store.setState({clients:[{id:'synthetic-client',pid:123,connected:true}]});
const connections={store,boardTools:new Map(),grant:(id,project,editable,draft,options)=>{window.syntheticGrant={id,project,editable,draft,maps:options.mindmaps?.actions};}};
function Fixture(){
  const [open,setOpen]=React.useState(false);
  return <><div style={{position:'fixed',inset:0,background:'#f02578'}}/><button style={{position:'relative'}} onClick={()=>setOpen(true)}>打开连接面板</button>{open&&<ConnectionsPanel connections={connections} projectId={null} close={()=>setOpen(false)}/>}</>;
}
createRoot(document.querySelector('#root')).render(<Fixture/>);`;

async function pixel(page, point) {
  const bytes = await page.screenshot({ clip: { ...point, width: 1, height: 1 } });
  return page.evaluate(async data => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  }, bytes.toString('base64'));
}

export async function checkConnectionsDialog(page, check, shot, negative) {
  const opener = page.getByRole('button', { name: '打开连接面板' });
  for (const [theme, width, forcedColors] of [['light', 1050, 'none'], ['dark', 420, 'none'], ['high-contrast', 420, 'active']]) {
    await page.setViewportSize({ width, height: 540 });
    await page.emulateMedia({ forcedColors, reducedMotion: 'reduce', colorScheme: theme === 'dark' ? 'dark' : 'light' });
    await page.evaluate(theme => { document.documentElement.dataset.theme = theme; }, theme);
    await opener.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'AI 与外部连接' });
    await dialog.waitFor();
    if (negative) {
      await dialog.evaluate(node => {
        node.style.backgroundColor = 'transparent';
        node.insertAdjacentHTML('afterbegin', '<svg class="vector-surface" width="100%" height="100%"><rect width="100%" height="100%" fill="var(--surface)"/></svg>');
      });
    }
    await dialog.evaluate(node => { node.scrollTop = 0; });
    const box = await dialog.boundingBox();
    const inset = { x: Math.ceil(box.x + 10), y: Math.floor(box.y + 50) };
    const top = await pixel(page, inset);
    await dialog.hover();
    await page.mouse.wheel(0, 2200);
    await page.waitForFunction(() => {
      const node = document.querySelector('dialog[open]');
      return node.scrollTop > 0 && node.scrollTop + node.clientHeight >= node.scrollHeight - 2;
    });
    await shot(`${theme}-scrolled`);
    check(`${theme}: dialog background pixel remains unchanged after wheel scroll`, (await pixel(page, inset)).every((channel, index) => channel === top[index]));
    check(`${theme}: no client means no authorization button`, await dialog.getByText('当前没有在线客户端。').isVisible() && await dialog.getByRole('button', { name: '授权此连接' }).count() === 0);
    await page.evaluate(() => window.connectSyntheticClient());
    await dialog.getByRole('checkbox', { name: '可创建、打开、局部编辑和保存' }).press('Space');
    await dialog.getByRole('checkbox', { name: /独立授权思维导图/ }).press('Space');
    const grant = dialog.getByRole('button', { name: '授权此连接' });
    await grant.press('Enter');
    check(`${theme}: keyboard activates the selected synthetic grant`, await page.evaluate(() => {
      const g = window.syntheticGrant;
      return g.id === 'synthetic-client' && g.project === null && g.editable && !g.draft && g.maps.includes('create');
    }));
    await shot(`${theme}-authorization`);
    await page.keyboard.press('Escape');
    check(`${theme}: Escape closes and restores opener focus`, await opener.evaluate(node => document.activeElement === node));
    await page.reload();
  }
}
