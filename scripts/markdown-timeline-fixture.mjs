export const timelineFixture = [
  '# 项目进展', '', '::: timeline 交付计划', ':: [done] 2026-10-04 **立项**', '  完成需求评审', ':: [doing] v1.2 联调',
  '  正在验证关键流程', ':: [todo] 2026-12-01 上线', ':: [error] 回滚演练', ':: [milestone] 阶段验收', ':::', '', '正文继续。',
].join('\n');
export const statusOrder = ['done', 'doing', 'todo', 'error', 'milestone'];
export async function timelineSnapshot(group) {
  return group.evaluate(el => {
    const items = [...el.querySelectorAll('.cherry-timeline--item')];
    return {
      header: el.querySelector('.cherry-timeline--header')?.textContent,
      titles: items.map(node => node.querySelector('.cherry-timeline--title')?.textContent),
      dates: items.map(node => node.querySelector('.cherry-timeline--time')?.textContent ?? ''),
      states: items.map(node => node.className.match(/__([a-z]+)\b/u)?.[1]),
      nodes: items.filter(node => !!node.querySelector('.cherry-timeline--node')).length,
      desc: items[0]?.querySelector('.cherry-timeline--desc')?.textContent.trim(),
      aligned: items.every(node => node.getBoundingClientRect().left === items[0].getBoundingClientRect().left),
      reducedMotion: items.length > 1 && getComputedStyle(items[1].querySelector('.cherry-timeline--node')).animationName === 'none',
      overflow: el.scrollWidth > el.clientWidth + 1,
    };
  });
}
