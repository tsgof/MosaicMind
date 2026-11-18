import { cherryWorkbenchEntry } from './cherry-workbench-fixture.mjs';

export const syntheticArticle = '# 编辑器\n\n## 测试\n\n### 键盘\n\n' +
  '第一章的长段落用于核验导航与编辑器滚动。\n\n'.repeat(110) + '# 导出\n\n## 测试\n\n' + '第二章正文。\n\n'.repeat(45);

export function fullWorkbenchEntry() {
  return cherryWorkbenchEntry(syntheticArticle)
    .replace("import {CherryMarkdownHost} from '/src/editor/cherry/CherryMarkdownHost';", "import {App} from '/src/App';")
    .replace('{createMarkdownSettings}', '{createMarkdownSettings, markdownSettings}')
    .replace('async save(id,draft,revision){', "async save(id,draft,revision){if(window.failNoteSave)throw Error('synthetic note failure');")
    .replace("createdAt:'',updatedAt:''", "createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()")
    .replace('await store.getState().openNote(id);', `
const other=crypto.randomUUID();
repo.records.set(other,{...repo.records.get(id),id:other,title:'另一篇合成文档',content:markdownContent('# 另一篇')});
await store.getState().setProjectId(null);
await store.getState().openNote(other);
await store.getState().openNote(id);`)
    .replace("const settings=createMarkdownSettings(async()=>({get:async()=>null,set:async()=>undefined}));", `
const settings=createMarkdownSettings(async()=>({get:async()=>JSON.parse(localStorage.getItem('synthetic-appearance')??'null'),
set:async(_, value)=>{if(window.failAppearance)throw Error('synthetic appearance failure');localStorage.setItem('synthetic-appearance',JSON.stringify(value));}}));
markdownSettings.setState(settings.getState());
settings.subscribe(state=>markdownSettings.setState(state));`)
    .replace('<CherryMarkdownHost store={store} settings={settings} disabled={false}/>', '<App store={store}/>');
}
