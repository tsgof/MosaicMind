import type { Heading, Paragraph } from 'mdast';

// Cherry Markdown 0.11.13 Panel.js (Apache-2.0): same timeline vocabulary.
export const timeline = {
  group: 'cherry-timeline', vertical: 'cherry-timeline__vertical', header: 'cherry-timeline--header',
  body: 'cherry-timeline--body', item: 'cherry-timeline--item', node: 'cherry-timeline--node',
  content: 'cherry-timeline--content', time: 'cherry-timeline--time', title: 'cherry-timeline--title', desc: 'cherry-timeline--desc',
} as const;
export const cherryTimelineClass = /^cherry-timeline(?:(?:__vertical)|--(?:header|body|item(?:__(?:done|doing|todo|milestone|error))?|node|content|time|title|desc))?$/u;

const statuses = { done: '已完成', doing: '进行中', todo: '待办', milestone: '里程碑', error: '异常' } as const;
type Status = keyof typeof statuses;
const timelineStatuses = new Map<string, Status>([
  ['done', 'done'], ['✓', 'done'], ['x', 'done'], ['doing', 'doing'], ['…', 'doing'], ['...', 'doing'], ['~', 'doing'],
  ['todo', 'todo'], ['milestone', 'milestone'], ['★', 'milestone'], ['*', 'milestone'],
  ['error', 'error'], ['err', 'error'], ['✗', 'error'], ['×', 'error'], ['!', 'error'],
]);

/** Separate the status and date from an item title without shifting source offsets. */
export function timelineItemHead(raw: string) {
  const statusMatch = /^\s*\[([^\]]*)\]\s*/u.exec(raw);
  const status = timelineStatuses.get(statusMatch?.[1]?.trim().toLowerCase() ?? '') ?? 'todo';
  const rest = raw.slice(statusMatch?.[0].length ?? 0).trimStart();
  const restAt = raw.length - rest.length;
  const token = /^(?:\d|v\d)\S*/iu.exec(rest)?.[0] ?? '';
  const title = rest.slice(token.length).trimStart();
  return { status, token, titleAt: restAt + rest.length - title.length };
}

export function timelineLabel(heading: Heading, className: string): Paragraph {
  return { type: 'paragraph', children: heading.children, position: heading.position, data: { hName: 'div', hProperties: { className: [className] } } };
}
export function timelineText(value: string, className: string): Paragraph {
  return { type: 'paragraph', children: [{ type: 'text', value }], data: { hName: 'div', hProperties: { className: [className] } } };
}
export const timelineStatusLabel = (status: Status) => `状态：${statuses[status]}`;

// Default body from Cherry's Timeline.js toolbar (Apache-2.0).
export const timelineTemplateBody = [
  ':: [done] 2024-01-15 项目立项', '  完成需求评审', ':: [doing] 2024-03-20 Alpha 版本', '  正在联调',
  ':: [todo] 2024-06-01 正式上线', ':: [error] 2024-07-01 严重回滚事件', ':: [milestone] 2024-08-01 用户破万',
].join('\n');
