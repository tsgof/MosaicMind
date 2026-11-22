import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

// Dedicated synthetic browser. Verify the live child against its launch record
// and private CDP connection, without inspecting or closing other browsers.
export async function withCherryTestBrowser({ out, address, expectedErrors = [] }, exercise) {
  const runtime = process.env.MOSAICMIND_BROWSER_NODE_MODULES ?? 'docs/audit/cherry-browser-tools/node_modules';
  const { chromium } = createRequire(path.resolve(runtime, '__cherry_browser__.cjs'))('playwright');
  const executablePath = path.resolve(process.env.MOSAICMIND_CHROMIUM ?? chromium.executablePath());
  const launchStarted = new Date().toISOString();
  const server = await chromium.launchServer({ executablePath, host: '127.0.0.1', args: ['--enable-automation'] });
  const launchReady = new Date().toISOString();
  const child = server.process();
  const errors = [];
  let page;
  try {
    const browser = await chromium.connect(server.wsEndpoint());
    const cdp = await browser.newBrowserCDPSession();
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    const pid = processInfo.find(process => process.type === 'browser')?.id;
    assert.ok(Number.isInteger(pid));
    const { arguments: command } = await cdp.send('Browser.getBrowserCommandLine');
    assert.ok(command.some(arg => /^--user-data-dir=.*[\\/]playwright_chromiumdev_profile-[^\\/]+$/u.test(arg)));
    assert.equal(pid, child.pid);
    assert.equal(child.exitCode, null);
    assert.equal(path.normalize(command[0]).toLowerCase(), executablePath.toLowerCase());
    assert.equal(path.normalize(child.spawnfile).toLowerCase(), executablePath.toLowerCase());
    fs.writeFileSync(path.join(out, 'browser-identity.json'), JSON.stringify({ pid, executablePath, launchStarted, launchReady, command }, null, 2));
    await cdp.detach();
    page = await browser.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const origin = new URL(address).origin;
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const screenshot = name => page.screenshot({ path: path.join(out, name + '.png') });
    await exercise({ page, address, screenshot });
    assert.deepEqual(errors, expectedErrors);
  } catch (error) {
    errors.push(error.stack ?? String(error));
    await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    fs.writeFileSync(path.join(out, 'browser-errors.json'), JSON.stringify(errors, null, 2));
    // Closes only Playwright's directly launched child over its private pipe.
    await server.close();
  }
}
