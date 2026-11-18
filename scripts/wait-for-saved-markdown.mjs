import { setTimeout as sleep } from 'node:timers/promises';

// Synthetic desktop only, after executable and storage identity checks.
export async function waitForSavedMarkdown(page, expected) {
  const deadline = Date.now() + 20_000;
  do {
    const id = await page.evaluate(async source => {
      const rows = await window.__TAURI_INTERNALS__.invoke('plugin:sql|select', {
        db: 'sqlite:mosaicmind.db', query: 'SELECT id,content_json FROM notes WHERE deleted_at IS NULL', values: [],
      });
      return rows.find(row => JSON.parse(row.content_json).source === source)?.id ?? null;
    }, expected);
    if (id) return id;
    await sleep(100);
  } while (Date.now() < deadline);
  throw new Error('SQLite did not persist the expected Markdown before the deadline');
}
