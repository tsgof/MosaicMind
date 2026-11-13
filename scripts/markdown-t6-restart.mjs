// Extends the same isolated Release harness. SQL fixtures are explicitly preparation,
// never counted as UI creation, organization, deletion or restoration.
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
