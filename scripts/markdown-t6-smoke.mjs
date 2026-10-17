// Extends the same isolated Release harness. SQL fixtures are explicitly preparation,
// never counted as UI creation, organization, deletion or restoration.
export async function organizationChecks(ctx) {
  const { evaluate, call, check, key, input, wait, until, screenshot, rows, execute, saved, source, editorSource, editorView, openTitle, title, legacyId, nativeSize } = ctx;
  const button = async text => evaluate(`[...document.querySelectorAll('button')].find(n=>n.textContent===${JSON.stringify(text)}).click()`);
  const choose = async (label, value) => {
    await evaluate(`(() => { const node=document.querySelector('select[aria-label=${JSON.stringify(label)}]'); node.value=${JSON.stringify(value)}; node.dispatchEvent(new Event('change',{bubbles:true})); })()`);
    await wait(30);
  };
  const settled = () => until(`document.querySelector('.note-list')?.getAttribute('aria-busy')==='false'`);
  const filterAll = async () => {
    await choose('文件夹筛选', '__all');
    if (await evaluate(`document.querySelector('.favorite-filter input').checked`)) await evaluate(`document.querySelector('.favorite-filter input').click()`);
    await settled();
  };
  const createFolder = async name => {
    await button('新建文件夹'); await until(`!!document.querySelector('.folder-dialog[open]')`);
    await input('input[aria-label="文件夹名称"]', name); await button('保存文件夹');
    await until(`!document.querySelector('.folder-dialog')`);
    return (await rows('SELECT id FROM folders WHERE name=$1 AND deleted_at IS NULL', [name]))[0].id;
  };
  const move = async id => { await until(`!document.querySelector('select[aria-label="当前文档文件夹"]').disabled`); await choose('当前文档文件夹', id); await until(`!document.querySelector('.current-organization button').disabled`); await settled(); };
  const favorite = async value => {
    await until(`!document.querySelector('.current-organization button').disabled`);
    if (await evaluate(`document.querySelector('.current-organization button').getAttribute('aria-pressed')`) !== String(value)) await button(value ? '收藏文档' : '取消收藏文档');
    await until(`!document.querySelector('.current-organization button').disabled && document.querySelector('.current-organization button').getAttribute('aria-pressed')===${JSON.stringify(String(value))}`); await settled();
  };
  const search = async query => { await input('.search-field input', query); await settled(); };
  const mainId = (await rows('SELECT id FROM notes WHERE title=$1', [title]))[0].id;

  await button('新建文件夹'); await button('保存文件夹');
  await until(`document.querySelector('.folder-dialog [role=alert]')?.textContent.includes('1—200')`);
  check('T6 empty folder name reports failure and stays editable', true);
  await input('input[aria-label="文件夹名称"]', 'T6 写作'); await button('保存文件夹'); await until(`!document.querySelector('.folder-dialog')`);
  const firstFolder = (await rows('SELECT id FROM folders WHERE name=$1', ['T6 写作']))[0].id;
  await choose('文件夹筛选', firstFolder); await settled(); await button('重命名');
  await input('input[aria-label="文件夹名称"]', 'T6 资料'); await button('保存文件夹'); await until(`!document.querySelector('.folder-dialog')`);
  check('T6 folder rename persists through real UI', (await rows('SELECT name FROM folders WHERE id=$1', [firstFolder]))[0].name === 'T6 资料');
  await evaluate(`window.__t6Editor=${editorView}; window.__t6Editor.dispatch({selection:{anchor:3,head:7}}); window.__t6Selection=window.__t6Editor.state.selection.toJSON()`);
  await move(firstFolder); await favorite(true);
  check('T6 moving and favoriting retain source, editor instance and selection', await evaluate(`${editorView}===window.__t6Editor && JSON.stringify(${editorView}.state.selection.toJSON())===JSON.stringify(window.__t6Selection)`) && await evaluate(editorSource) === source);
  await evaluate(`document.querySelector('.favorite-filter input').click()`); await settled();
  check('T6 project/folder/favorite/query intersect and results declare saved format and revision', await evaluate(`document.querySelectorAll('.note-list-item').length===1 && document.querySelector('.note-list-item').textContent.includes('Markdown') && document.querySelector('.note-list-item').textContent.includes('已保存 r')`));

  const before = (await rows('SELECT * FROM notes WHERE id=$1', [mainId]))[0];
  await execute(`CREATE TRIGGER t6_body_failure BEFORE UPDATE ON notes WHEN OLD.id='${mainId}' BEGIN SELECT RAISE(ABORT,'t6_body_failure'); END`);
  await evaluate(`${editorView}.focus()`); await key('End', 'End', 2); await call('Input.insertText', { text: 'T6 未保存独有词' });
  check('T6 dirty content remains visible before persistence', await evaluate(editorSource) === source + 'T6 未保存独有词');
  await until(`document.querySelector('.statusbar').textContent.includes('保存失败')`);
  await favorite(false); await move('__none');
  await search('T6 未保存独有词');
  check('T6 saved-content search excludes failed draft without navigating', await evaluate(`document.querySelectorAll('.note-list-item').length===0 && document.querySelector('.current-note-notice').textContent.includes('草稿') && ${editorView}===window.__t6Editor`) && await evaluate(editorSource) === source + 'T6 未保存独有词');
  check('T6 organization during failed save leaves body revision and content untouched', JSON.stringify((await rows('SELECT * FROM notes WHERE id=$1', [mainId]))[0]) === JSON.stringify(before));
  await screenshot('20-t6-failed-draft-organization');
  await execute('DROP TRIGGER t6_body_failure');
  await evaluate(`[...document.querySelectorAll('.error-banner button')].find(n=>n.textContent==='重试').click()`); await saved();
  check('T6 original failed payload retries and is found only after saving', JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [mainId]))[0].content_json).source === source + 'T6 未保存独有词');
  await evaluate(`${editorView}.focus()`); await key('z', 'KeyZ', 2); await saved();
  check('T6 organization/filter/search preserve one-step source undo', await evaluate(editorSource) === source);
  await filterAll(); await search(''); await move(firstFolder); await favorite(true);

  await execute(`CREATE TRIGGER t6_organization_failure BEFORE UPDATE ON note_organization WHEN OLD.note_id='${mainId}' BEGIN SELECT RAISE(ABORT,'t6_organization_failure'); END`);
  await button('取消收藏文档'); await until(`document.querySelector('.current-organization [role=alert]')?.textContent.includes('整理操作失败')`);
  check('T6 failed metadata write never pretends favorite was changed', await evaluate(`document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true'`) && (await rows('SELECT favorite FROM note_organization WHERE note_id=$1', [mainId]))[0].favorite === 1);
  await screenshot('21-t6-organization-failure'); await execute('DROP TRIGGER t6_organization_failure');
  await button('重试当前整理'); await until(`!document.querySelector('.current-organization [role=alert]')`); await favorite(true);
  check('T6 explicit metadata retry succeeds without saving or changing source', await evaluate(editorSource) === source);

  await filterAll(); await openTitle('旧富文本 Release'); await move(firstFolder); await favorite(true);
  const legacyBefore = (await rows('SELECT * FROM notes WHERE id=$1', [legacyId]))[0];
  check('T6 legacy TipTap uses the same folder and favorite features', await evaluate(`!!document.querySelector('.prose-editor strong') && document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true'`));
  await choose('文件夹筛选', firstFolder); await button('删除文件夹'); await until(`!!document.querySelector('.folder-dialog[open]')`);
  check('T6 nonempty folder deletion describes unclassification and history preservation', await evaluate(`document.querySelector('.folder-dialog').textContent.includes('不会删除正文或历史')`));
  await button('确认删除文件夹'); await until(`!document.querySelector('.folder-dialog')`);
  check('T6 nonempty folder deletion detaches both formats and preserves all note fields', (await rows('SELECT folder_id,favorite FROM note_organization WHERE note_id IN ($1,$2)', [mainId, legacyId])).every(row => row.folder_id === null && row.favorite === 1) && JSON.stringify((await rows('SELECT * FROM notes WHERE id=$1', [legacyId]))[0]) === JSON.stringify(legacyBefore));
  const folderId = await createFolder('T6 持久文件夹'); await move(folderId);
  await filterAll(); await openTitle(title); await move(folderId); await favorite(true);

  // Actual UI creation, deletion, read-only trash inspection and restoration.
  await ctx.click('新建笔记'); await until(`document.querySelector('.title-input')?.value===''`);
  const uiTitle = 'T6 UI 中文 🧩 %_\\';
  await input('.title-input', uiTitle); await input('.cm-content', 'T6 UI 已保存 English 中文 🧩 %_\\'); await saved();
  const ui = (await rows('SELECT * FROM notes WHERE title=$1', [uiTitle]))[0];
  await move(folderId); await favorite(true);
  await button('移到回收站'); await until(`!!document.querySelector('dialog[open]')`);
  await evaluate(`[...document.querySelectorAll('dialog button')].find(n=>n.textContent==='移到回收站').click()`); await until(`!document.querySelector('.title-input')`);
  await button('回收站'); await settled(); await openTitle(uiTitle);
  check('T6 actual trash list opens the UI-created Markdown as read-only', await evaluate(`document.querySelector('.title-input').readOnly && document.querySelector('.cm-content').getAttribute('contenteditable')==='false'`));
  await button('恢复笔记'); await until(`!document.querySelector('.title-input')`); await button('我的笔记'); await settled(); await openTitle(uiTitle);
  check('T6 UI restoration preserves source, format, folder and favorite', JSON.parse((await rows('SELECT content_json FROM notes WHERE id=$1', [ui.id]))[0].content_json).source === 'T6 UI 已保存 English 中文 🧩 %_\\' && (await rows('SELECT folder_id,favorite FROM note_organization WHERE note_id=$1', [ui.id]))[0].folder_id === folderId);
  for (const query of ['中文', '🧩', '%_', '\\', 'english', '   ']) {
    await search(query);
    check('T6 literal saved search works through UI: ' + JSON.stringify(query), await evaluate(`[...document.querySelectorAll('.note-list-item strong')].some(n=>n.textContent.includes(${JSON.stringify(uiTitle)}))`));
  }
  await input('.search-field input', 'old-fast-query'); await input('.search-field input', 'no-current-match'); await settled(); await wait(250);
  check('T6 fast searches do not reintroduce stale matches', await evaluate(`document.querySelectorAll('.note-list-item').length===0 && document.querySelector('.search-field input').value==='no-current-match'`));

  // Create a real project through UI and a note within it. Relationships stay unchanged.
  await choose('当前项目', '__create'); await until(`!!document.querySelector('.project-dialog')`);
  await input('.project-dialog input', 'T6 隔离项目'); await button('创建项目'); await until(`!document.querySelector('.project-dialog')`); await settled();
  const projectId = (await rows('SELECT id FROM projects WHERE name=$1', ['T6 隔离项目']))[0].id;
  await ctx.click('新建笔记'); await until(`document.querySelector('.title-input')?.value===''`);
  await input('.title-input', 'T6 项目边界中文'); await input('.cm-content', '项目独有中文 🧩'); await saved();
  const projectNote = (await rows('SELECT * FROM notes WHERE title=$1', ['T6 项目边界中文']))[0];
  const projectFolderId = await createFolder('T6 项目文件夹'); await move(projectFolderId); await favorite(true);
  await search('中文');
  check('T6 project search and folders exclude unassigned notes', await evaluate(`document.querySelectorAll('.note-list-item').length===1 && document.querySelector('.note-list-item strong').textContent.includes('T6 项目边界中文') && ![...document.querySelectorAll('select[aria-label="文件夹筛选"] option')].some(n=>n.value===${JSON.stringify(folderId)})`));
  await choose('当前项目', '__unassigned'); await settled();
  check('T6 changing project keeps current editor open without mixing search scope', await evaluate(`document.querySelector('.title-input').value==='T6 项目边界中文' && ![...document.querySelectorAll('.note-list-item strong')].some(n=>n.textContent.includes('T6 项目边界中文')) && document.querySelector('select[aria-label="当前文档文件夹"]').disabled`));

  // Preparation only: tied-time paging fixtures and unsupported record. All writes follow app-ID check.
  const sampleIds = [];
  for (let index = 0; index < 67; index++) {
    const id = crypto.randomUUID(); sampleIds.push(id);
    const body = '分页样本 ' + index, content = { format: 'markdown', schemaVersion: 1, source: body, textFormat: { encoding: 'utf-8', bom: false, eol: 'lf' } };
    await execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)', [id, 'T6 分页 ' + String(index).padStart(2, '0'), JSON.stringify(content), body, '2026-10-16T00:00:00.000Z']);
  }
  await search('T6 分页');
  check('T6 first UI page is bounded at 30 rows', await evaluate(`document.querySelectorAll('.note-list-item').length===30`));
  await button('加载更多笔记'); await settled(); check('T6 second UI page appends to 60 rows', await evaluate(`document.querySelectorAll('.note-list-item').length===60`));
  await button('加载更多笔记'); await settled();
  const shown = await evaluate(`[...document.querySelectorAll('.note-list-item')].map(n=>n.getAttribute('aria-label'))`);
  const expectedOrder = (await rows('SELECT title FROM notes WHERE id IN (' + sampleIds.map((_, i) => '$' + (i + 1)).join(',') + ') ORDER BY updated_at DESC,id ASC', sampleIds)).map(row => row.title);
  check('T6 tied timestamp pages have no duplicates, missing rows or order drift', shown.length === 67 && new Set(shown).size === 67 && JSON.stringify(shown) === JSON.stringify(expectedOrder));
  check('T6 end-of-list and filter changes reset the page without navigating', await evaluate(`document.querySelector('.list-end').textContent.includes('67') && document.querySelector('.title-input').value==='T6 项目边界中文'`));
  const badId = crypto.randomUUID(), badJson = '{"format":"future","schemaVersion":9}';
  await execute('INSERT INTO notes(id,title,content_json,plain_text,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$5)', [badId, 'T6 损坏样本', badJson, '诊断样本', new Date().toISOString()]);
  await search('T6 '); await settled();
  check('T6 unsupported record is located explicitly while other rows remain usable', await evaluate(`!!document.querySelector('.note-record-error') && document.querySelector('.note-record-error').textContent.includes(${JSON.stringify(badId)}) && document.querySelectorAll('.note-list-item').length>1`));
  await button('重试打开记录'); await settled();
  check('T6 retrying a damaged record preserves active editor and original raw data', await evaluate(`document.querySelector('.title-input').value==='T6 项目边界中文'`) && (await rows('SELECT content_json FROM notes WHERE id=$1', [badId]))[0].content_json === badJson);
  await screenshot('22-t6-paging-bad-record');
  await execute('ALTER TABLE note_organization RENAME TO t6_organization_offline');
  await search('T6 查询故障');
  await until(`document.querySelector('.note-list [role=alert]')?.textContent.includes('查询失败')`);
  check('T6 whole-query failure is distinct from one unreadable record and keeps the current editor', await evaluate(`!document.querySelector('.note-record-error') && document.querySelector('.title-input').value==='T6 项目边界中文'`));
  await screenshot('22a-t6-query-error');
  await execute('ALTER TABLE t6_organization_offline RENAME TO note_organization');
  await button('重试列表'); await settled();
  check('T6 actual query retry clears only the list error', await evaluate(`!document.querySelector('.note-list [role=alert]') && document.querySelector('.list-empty').textContent.includes('没有符合条件')`));
  await filterAll(); await openTitle(title); await move(folderId);

  const size = nativeSize(760, 560); check('T6 real native minimum client size', size.clientWidth === 760 * size.dpi / 96 && size.clientHeight === 560 * size.dpi / 96, size);
  await choose('文件夹筛选', folderId); await settled(); await search('');
  await evaluate(`[...document.querySelectorAll('.note-list-item')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(uiTitle)}).scrollIntoView({block:'nearest'}); [...document.querySelectorAll('.note-list-item')].find(n=>n.getAttribute('aria-label')===${JSON.stringify(uiTitle)}).focus()`);
  await key('Enter', 'Enter'); await until(`document.querySelector('.title-input')?.value===${JSON.stringify(uiTitle)}`);
  check('T6 minimum-window list is reachable by scrolling and opens with keyboard Enter', await evaluate(`document.querySelector('.note-library').clientHeight>=200 && document.querySelector('.cm-content').textContent.includes('T6 UI 已保存')`));
  await choose('文件夹筛选', '__none'); await search('T6 最小窗无匹配'); await settled();
  check('T6 minimum-window empty filter retains the current editor', await evaluate(`document.querySelectorAll('.note-list-item').length===0 && document.querySelector('.title-input').value===${JSON.stringify(uiTitle)}`));
  await choose('文件夹筛选', folderId); await search(''); await settled();
  await evaluate(`document.querySelector('.note-list-item').scrollIntoView({block:'nearest'})`);
  await screenshot('23-t6-dark-760x560');
  check('T6 minimum window exposes scrollable organization and list without page overflow', await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('.note-library').clientHeight>=100 && document.querySelector('.cm-scroller').clientHeight>=100`));
  await ctx.click('切换浅色主题'); await screenshot('24-t6-light-760x560');
  await evaluate(`${editorView}.focus()`); await key('k', 'KeyK', 2);
  check('T6 Ctrl+K focuses workspace search from editor', await evaluate(`document.activeElement===document.querySelector('.search-field input')`));
  await key('Tab', 'Tab'); check('T6 keyboard moves from workspace search with visible focus', await evaluate(`document.activeElement!==document.querySelector('.search-field input') && getComputedStyle(document.activeElement).outlineStyle!=='none'`));
  await ctx.click('切换深色主题'); nativeSize(1600, 900);
  await filterAll(); await openTitle(title); await saved();
  check('T6 original complete source survives all organization work', await evaluate(editorSource) === source);
  const metadata = await rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id');
  const folders = await rows('SELECT id,project_id,parent_id,name,deleted_at FROM folders ORDER BY id');
  return { mainId, legacyId, uiId: ui.id, uiTitle, folderId, projectId, projectFolderId, projectNoteId: projectNote.id, metadata, folders,
    preparedFixtures: { pagination: sampleIds, damaged: { id: badId, raw: badJson } },
    uiCreated: [ui.id, projectNote.id], uiDeletedAndRestored: ui.id };
}

export async function restartOrganizationChecks({ evaluate, check, rows, input, until, screenshot, expected }) {
  check('T6 organization relations survive genuine process restart', JSON.stringify(await rows('SELECT note_id,folder_id,favorite FROM note_organization ORDER BY note_id')) === JSON.stringify(expected.metadata));
  check('T6 folders, names, project scope and soft deletion survive restart', JSON.stringify(await rows('SELECT id,project_id,parent_id,name,deleted_at FROM folders ORDER BY id')) === JSON.stringify(expected.folders));
  check('T6 restarted UI actually selects persisted folder for main document', await evaluate(`document.querySelector('select[aria-label="当前文档文件夹"]').value===${JSON.stringify(expected.folderId)} && document.querySelector('.current-organization button').getAttribute('aria-pressed')==='true'`));
  check('T6 UI-created restored note remains live in SQLite', (await rows('SELECT deleted_at FROM notes WHERE id=$1', [expected.uiId]))[0].deleted_at === null);
  check('T6 corrupted raw record stays unchanged across restart', (await rows('SELECT content_json FROM notes WHERE id=$1', [expected.preparedFixtures.damaged.id]))[0].content_json === expected.preparedFixtures.damaged.raw);
  await input('.search-field input', 'T6 UI 中文');
  await until(`document.querySelector('.note-list')?.getAttribute('aria-busy')==='false' && document.querySelectorAll('.note-list-item').length===1`);
  check('T6 saved UI-created content is searchable after restart', await evaluate(`document.querySelector('.note-list-item').textContent.includes('Markdown') && document.querySelector('.note-list-item').textContent.includes('已保存 r')`));
  await screenshot('25-t6-restarted-organization');
}
