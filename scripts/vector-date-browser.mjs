import path from 'node:path';
import fs from 'node:fs';

const migrations = ['0001_notes', '0002_note_operations', '0003_backup_restore', '0004_core_entities', '0005_library', '0006_ai_pipeline', '0007_multi_view_exploration', '0008_view_layout_and_timeline', '0009_explorer_history'];

// Uses the production repository and SQLite transactions, with a fresh in-memory database.
export const dateFixtureSource = `
import initSqlJs from 'sql.js';
import wasmUrl from '/node_modules/sql.js/dist/sql-wasm.wasm?url';
import { CoreRepository } from '/src/repositories/coreRepository';
import { ExplorerRepository } from '/src/repositories/explorerRepository';
import { TimelineView } from '/src/views/TimelineView';
import { VectorDateField } from '/src/ui/VectorDateField';
${migrations.map((name, i) => `import dateMigration${i} from '/src-tauri/migrations/${name}.sql?raw';`).join('\n')}
window.mountVectorTimeline = async () => {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  const db = new SQL.Database(); db.run('PRAGMA foreign_keys=ON');
  for (const migration of [${migrations.map((_, i) => `dateMigration${i}`).join(',')}]) db.run(migration);
  const sql = {
    async select(query, values = []) { const s=db.prepare(query); try {s.bind(values); const rows=[]; while(s.step()) rows.push(s.getAsObject()); return rows;} finally {s.free();} },
    async execute(query, values = []) {const s=db.prepare(query);try{s.bind(values);s.step();}finally{s.free();}return {rowsAffected:db.getRowsModified()};}
  };
  const core = new CoreRepository(sql);
  const workspace = await core.createWorkspace('SVG synthetic timeline');
  const project = await core.createProject({workspaceId:workspace.id,name:'SVG dates'});
  const repository = new ExplorerRepository(sql);
  const entity = await repository.createEntity({projectId:project.id,name:'合成日期来源',kind:'概念'});
  window.vectorTimeline = {repository,projectId:project.id};
  const host=document.createElement('div');host.id='vector-date-fixture';
  host.style.cssText='position:fixed;inset:15px;z-index:10001;overflow:auto;background:var(--bg);padding:10px';
  document.body.append(host);
  function Dates() {return <>
    <form aria-label="日期原生约束" style={{marginBottom:12}}>
      <VectorDateField aria-label="边界日期" name="day" required min="2024-01-01" max="2028-12-31" defaultValue="2024-02-29" style={{padding:8,width:180}} />
      <button type="reset">重置日期</button>
    </form>
    <TimelineView projectId={project.id} repository={repository} onEntitySelect={()=>{}} />
  </>;}
  const root=createRoot(host);root.render(<Dates/>);
  window.unmountVectorTimeline=()=>{root.unmount();host.remove();db.close();delete window.vectorTimeline;};
};
`;

export async function verifyVectorDates(page, out, check) {
  await page.evaluate(()=>{document.documentElement.dataset.theme='light';});
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });
  await page.setViewportSize({width:1440,height:950});
  await page.evaluate(() => window.mountVectorTimeline());
  const host = page.locator('#vector-date-fixture');
  async function verifyBackdrop(kind) {
    const layer = host.locator(`.timeline-backdrop-${kind}`).first();
    const target = layer.locator('..');
    check(`timeline ${kind} has no CSS surface fallback`, await target.evaluate(node => {
      const css = getComputedStyle(node);
      return css.backgroundColor === 'rgba(0, 0, 0, 0)' && css.backgroundImage === 'none' &&
        (css.borderBottomWidth === '0px' || css.borderBottomColor === 'rgba(0, 0, 0, 0)');
    }));
    if (process.argv.includes(`--timeline-${kind}-negative-control`)) await layer.evaluate(node => { node.style.visibility = 'hidden'; });
    const visible = await target.screenshot();
    await layer.evaluate(node => { node.style.visibility = 'hidden'; });
    check(`timeline ${kind} SVG changes visible pixels without CSS fallback`, !visible.equals(await target.screenshot()));
    await layer.evaluate(node => { node.style.visibility = ''; });
  }
  await verifyBackdrop('toolbar');
  await verifyBackdrop('stage');
  const boundary = page.getByLabel('边界日期', { exact: true });
  await page.waitForFunction(() => document.querySelector('#vector-date-fixture .vector-field')?.dataset.ready === 'true');
  await boundary.blur();
  check('date SVG displays the actual leap day with a genuine native text session', await boundary.inputValue() === '2024-02-29' && await boundary.locator('..').locator('.vector-field-paint text').textContent() === '2024-02-29');
  if (process.argv.includes('--date-negative-control')) await boundary.locator('..').locator('.vector-field-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  const before = await boundary.locator('..').screenshot();
  await boundary.locator('..').locator('.vector-field-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  check('date SVG changes pixels without native idle glyph fallback', !before.equals(await boundary.locator('..').screenshot()));
  await boundary.locator('..').locator('.vector-field-paint').evaluate(node => { node.style.visibility = ''; });
  await boundary.focus();
  check('active date segments and selected glyphs use SVG', await boundary.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(node.parentElement.querySelector('.vector-field-paint')).visibility !== 'hidden'));
  await boundary.press('ArrowUp');
  await page.waitForFunction(node=>node.selectionStart!==node.selectionEnd,await boundary.elementHandle());
  await page.waitForFunction(node=>node.parentElement.querySelector('.vector-field-selection')?.getBBox().width>0,await boundary.elementHandle());
  check('date arrow selects a real text segment and SVG paints its selection',await boundary.evaluate(node=>node.selectionEnd>node.selectionStart && node.parentElement.querySelector('.vector-field-selected-text')?.textContent.includes(node.value)));
  const active=await boundary.locator('..').screenshot();
  if(process.argv.includes('--date-active-negative-control')) await boundary.locator('..').locator('.vector-field-paint').evaluate(node=>{node.style.visibility='hidden';});
  const activeWitness=process.argv.includes('--date-active-negative-control')?await boundary.locator('..').screenshot():active;
  await boundary.locator('..').locator('.vector-field-paint').evaluate(node=>{node.style.visibility='hidden';});
  check('active date selection has no native glyph or selection fallback',!activeWitness.equals(await boundary.locator('..').screenshot()) && await boundary.evaluate(node=>getComputedStyle(node).webkitTextFillColor==='rgba(0, 0, 0, 0)'));
  await boundary.locator('..').locator('.vector-field-paint').evaluate(node=>{node.style.visibility='';});
  check('native date segment keyboard editing changes the actual date', await boundary.inputValue() !== '2024-02-29');
  await boundary.press('Backspace');
  await page.waitForFunction(node => !node.validity.valid && node.parentElement.dataset.ready, await boundary.elementHandle());
  if (process.argv.includes('--date-fallback-negative-control')) await boundary.evaluate(node => {node.style.setProperty('-webkit-text-fill-color','red','important');});
  check('incomplete date segments remain visible in SVG and invalid', await boundary.evaluate(node => !node.validity.valid && node.value.includes('-') && getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(node.parentElement.querySelector('.vector-field-frame')).visibility !== 'hidden'));
  await page.screenshot({ path: path.join(out, 'date-native-segments.png') });
  await boundary.fill('2029-01-01');
  check('date validation enforces native bounds and form value', await boundary.evaluate(node => !node.validity.valid && node.closest('.vector-date-session').querySelector('input[type=date]').validity.rangeOverflow && new FormData(node.form).get('day') === '2029-01-01'));
  await page.getByRole('button', { name: '重置日期', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('#vector-date-fixture .vector-field-paint text')?.textContent === '2024-02-29');
  check('native form reset restores SVG date display', await boundary.inputValue() === '2024-02-29');
  await boundary.focus();await boundary.press('Control+Home');await boundary.press('Control+a');
  await page.keyboard.insertText('2027-12-31');
  check('date text paste retains canonical FormData without replacing input',await boundary.evaluate(node=>node.value==='2027-12-31' && new FormData(node.form).get('day')==='2027-12-31'));
  await boundary.press('Control+z');
  await page.waitForFunction(node=>node.value==='2024-02-29',await boundary.elementHandle());
  check('date text native undo restores the canonical form date',await boundary.evaluate(node=>new FormData(node.form).get('day')==='2024-02-29'));
  await page.getByRole('button',{name:'边界日期：打开日历',exact:true}).click();
  await page.screenshot({ path: path.join(out, 'date-calendar-popup.png') });
  await page.keyboard.press('Escape');
  check('calendar affordance preserves text date value on cancel', await boundary.inputValue() === '2024-02-29');
  await page.getByRole('button', { name: '创建时间线事件', exact: true }).click();
  await verifyBackdrop('create');
  await page.screenshot({ path: path.join(out, 'timeline-create-surfaces.png') });
  await page.getByLabel('事件名称', { exact: true }).fill('SVG 日期事件');
  const createDate = page.getByLabel('新事件日期', { exact: true });
  await createDate.fill('2026-11-13');
  const sources = page.getByLabel('事件关联来源', { exact: true });
  await sources.locator('option').filter({ hasText: '合成日期来源' }).waitFor({ state: 'attached' });
  await sources.selectOption({ index: 1 });
  fs.writeFileSync(path.join(out,'date-create-validity.json'),JSON.stringify(await host.locator('.timeline-create-form').evaluate(node=>[...node.querySelectorAll('input')].map(input=>({label:input.getAttribute('aria-label'),type:input.type,value:input.value,valid:input.validity.valid,message:input.validationMessage})))));
  await host.locator('.timeline-create-form button[type=submit]').click();
  const eventDate = page.getByLabel('SVG 日期事件日期', { exact: true });
  await eventDate.waitFor();
  const card = host.locator('.timeline-event').first();
  const fill = card.locator('.timeline-card-fill');
  await verifyBackdrop('sources');
  check('timeline card and cluster decorations use SVG with transparent native surfaces', await card.evaluate(node => getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(node).borderTopColor === 'rgba(0, 0, 0, 0)') && await host.locator('.timeline-cluster-marker circle').count() === 2);
  check('created event selection paints the SVG card border', await fill.evaluate(node => getComputedStyle(node).stroke === getComputedStyle(node.closest('.timeline-cluster').querySelector('h2')).color));
  if (process.argv.includes('--timeline-negative-control')) await card.locator('.timeline-card-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  const cardBefore = await card.screenshot();
  await card.locator('.timeline-card-paint').evaluate(node => { node.style.visibility = 'hidden'; });
  check('timeline SVG card changes pixels without CSS surface fallback', !cardBefore.equals(await card.screenshot()));
  await card.locator('.timeline-card-paint').evaluate(node => { node.style.visibility = ''; });
  check('timeline creation persists date and source through the production repository', await page.evaluate(async () => {
    const { repository, projectId } = window.vectorTimeline;
    const {events} = await repository.listTimelineEvents(projectId);
    return events.length === 1 && events[0].occurredAt.startsWith('2026-11-13') && events[0].sourceLinks.length === 1;
  }));
  await eventDate.fill('2026-11-14');
  await page.getByRole('button', { name: '保存日期', exact: true }).click();
  await page.waitForFunction(async () => {
    const {repository,projectId}=window.vectorTimeline;
    return (await repository.listTimelineEvents(projectId)).events[0].occurredAt.startsWith('2026-11-14');
  });
  await page.evaluate(() => {
    const repository = window.vectorTimeline.repository;
    const apply = repository.applyHistory.bind(repository);
    repository.applyHistory = async (...args) => {
      window.vectorTimeline.historyEntered = true;
      await new Promise(resolve => { window.vectorTimeline.releaseHistory = resolve; });
      repository.applyHistory = apply;
      return apply(...args);
    };
  });
  await page.getByRole('button', { name: '撤销日期调整', exact: true }).click();
  await page.waitForFunction(() => window.vectorTimeline.historyEntered);
  check('pending native timeline history protects date sessions and repeated history actions', await eventDate.isDisabled() && await page.getByRole('button', { name: '撤销日期调整', exact: true }).isDisabled() && await page.getByRole('button', { name: '重做日期调整', exact: true }).isDisabled());
  await page.evaluate(() => window.vectorTimeline.releaseHistory());
  await page.waitForFunction(() => document.querySelector('.timeline-date-label input')?.value === '2026-11-13');
  await page.getByRole('button', { name: '重做日期调整', exact: true }).click();
  await page.waitForFunction(() => document.querySelector('.timeline-date-label input')?.value === '2026-11-14');
  check('SVG timeline date save undo and redo retain shared repository history', true);
  await eventDate.fill('2026--14');
  check('partial date text survives the completed history reload', await eventDate.inputValue() === '2026--14' && await eventDate.evaluate(node => !node.validity.valid));
  check('incomplete event date cannot submit an invalid timestamp', await page.getByRole('button', {name:'保存日期',exact:true}).isDisabled());
  await page.getByRole('button', {name:'取消',exact:true}).click();
  check('cancelling an incomplete date preserves the persisted event', await eventDate.inputValue() === '2026-11-14' && await page.evaluate(async () => {
    const {repository,projectId}=window.vectorTimeline;
    return (await repository.listTimelineEvents(projectId)).events[0].occurredAt.startsWith('2026-11-14');
  }));
  await page.getByLabel('开始日期', { exact: true }).fill('2026-11-15');
  await eventDate.waitFor({ state: 'detached' });
  check('native SVG date filter queries the actual repository', await host.locator('.timeline-event').count() === 0);
  await page.getByLabel('开始日期', { exact: true }).fill('');
  await eventDate.waitFor();
  await boundary.blur();
  await page.screenshot({ path: path.join(out, 'date-timeline.png') });
  const lightFill = await eventDate.locator('..').locator('.vector-field-frame > rect:not(.vector-field-focus)').evaluate(node => getComputedStyle(node).fill);
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.waitForFunction(previous => getComputedStyle(document.querySelector('.timeline-date-label .vector-field-frame rect')).fill !== previous, lightFill);
  check('date SVG frame follows theme changes without changing the native value', await eventDate.inputValue() === '2026-11-14');
  await page.screenshot({ path: path.join(out, 'date-dark-theme.png') });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await page.emulateMedia({ forcedColors: 'active' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  check('high contrast date retains one idle glyph layer', await eventDate.evaluate(node => getComputedStyle(node).webkitTextFillColor === 'rgba(0, 0, 0, 0)' && getComputedStyle(node.parentElement.querySelector('.vector-field-paint')).visibility === 'visible'));
  await page.screenshot({ path: path.join(out, 'date-forced-colors.png') });
  await page.emulateMedia({ forcedColors: 'none' });
  await page.evaluate(() => { document.documentElement.style.zoom = '1.5'; });
  await page.setViewportSize({width:700,height:950});
  check('narrow zoomed timeline date remains within its container', await eventDate.evaluate(node => node.getBoundingClientRect().right <= node.closest('#vector-date-fixture').getBoundingClientRect().right));
  await page.screenshot({ path: path.join(out, 'date-narrow-zoom.png') });
  await page.evaluate(() => {document.documentElement.style.zoom='';window.unmountVectorTimeline();});
  await page.setViewportSize({width:1440,height:950});
}
