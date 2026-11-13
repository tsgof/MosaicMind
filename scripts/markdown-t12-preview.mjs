
export async function previewPhase(ctx) {

      ctx.check('narrow split degrades to a single source column', await ctx.evaluate(`getComputedStyle(document.querySelector('.markdown-preview-pane')).display==='none' && document.querySelector('.cm-content').getBoundingClientRect().width>100`));
      await ctx.displayMode('阅读预览'); await ctx.previewReady();
      ctx.check('narrow preview uses a single visible column without overflow', await ctx.evaluate(`document.querySelector('.markdown-source').getBoundingClientRect().width===0 && document.querySelector('.markdown-preview-pane').getBoundingClientRect().width>100 && document.documentElement.scrollWidth<=innerWidth`));
      await ctx.screenshot('06-preview-light-760x560'); await ctx.click('切换深色主题'); await ctx.screenshot('07-preview-dark-760x560');
      await ctx.displayMode('源码');

}
