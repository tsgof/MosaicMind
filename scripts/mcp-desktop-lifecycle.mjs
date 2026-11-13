import { minimalClient } from './mcp-minimal-client.mjs';

export async function lifecyclePhase(ctx) {

    ctx.raw = minimalClient(ctx.config, 40000);
    await ctx.raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic lifecycle', version: '1' } }); ctx.raw.notify('notifications/initialized');
    await ctx.cdp('Debugger.enable');
    await ctx.cdp('Debugger.pause');
    let timed;
    try {
      // Pause the real renderer, not a replacement business handler. Native admission and timeout stay live.
      const requests = Array.from({ length: 16 }, () => ctx.raw.request('ping'));
      const full = await ctx.raw.request('ping');
      ctx.check('native in-flight request limit rejects request 17 while renderer is unavailable', full.error?.message === 'Request budget exceeded');
      timed = await Promise.all(requests);
      ctx.check('renderer unavailability returns unknown rather than failed or cancelled business', timed.every(r => r.error?.message === 'Application response unknown; query original operation'));
    } finally { await ctx.cdp('Debugger.resume'); await ctx.cdp('Debugger.disable'); }
    ctx.check('renderer resumes and protocol remains usable after native timeout', !!(await ctx.raw.request('ping')).result);
    await ctx.raw.close(); ctx.raw = null;
    ctx.raw = minimalClient(ctx.config);
    let oversized = false;
    try { await ctx.raw.request('ping', { synthetic: 'x'.repeat(1024 * 1024) }); } catch (e) { oversized = String(e).includes('bridge exited'); }
    ctx.check('oversized frame exits bridge without forwarding to the application', oversized);
    await ctx.raw.close(); ctx.raw = null;
    // Endpoint is an instance selector. Stopping it must never launch or choose a default application.
    await ctx.click('停止连接并撤销授权');
    ctx.raw = minimalClient(ctx.config);
    let stopped = false;
    try { await ctx.raw.request('initialize', {}); } catch (e) { stopped = String(e).includes('bridge exited'); }
    ctx.check('stopped endpoint fails promptly without starting an application', stopped);
    await ctx.raw.close(); ctx.raw = null;
    await ctx.click('启用本地 MCP 连接');
    await ctx.until(`!!document.querySelector('textarea[readonly]')`);
    const next = JSON.parse(await ctx.evaluate(`document.querySelector('textarea[readonly]').value`));
    ctx.check('repeated enable uses a new instance endpoint', next.args[1] !== ctx.config.args[1]);
    ctx.raw = minimalClient(next);
    ctx.check('fresh endpoint supports a new initialize after stop and restart', (await ctx.raw.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'synthetic restart', version: '1' } })).result?.protocolVersion === '2025-06-18');
    ctx.raw.notify('notifications/initialized');
    ctx.check('service restart does not restore old grants', (await ctx.raw.request('tools/call', { name: 'scope_get', arguments: {} })).result.structuredContent.error?.code === 'permission_denied');
    await ctx.raw.close(); ctx.raw = null;
    await ctx.click('停止连接并撤销授权'); await ctx.click('关闭面板');
    ctx.save('lifecycle-mcp-summary', { passed: ctx.checks.length, failed: 0, timedOutRequests: timed.length });

}
