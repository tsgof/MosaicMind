import { builtinLineShortcuts } from './builtinLineShortcuts';
import { builtinWordShortcutRows } from './builtinWordShortcuts';
import { writingShortcutUsesMeta } from '../markdownShortcutSettings';

export function MarkdownBuiltinShortcuts({ writingPrototype }: { writingPrototype: boolean }) {
  const mod = writingShortcutUsesMeta() ? '⌘' : 'Ctrl';
  const rows = [
    ['新建文档', `${mod}+N`], ['工作区搜索', `${mod}+K`], ['保存文档', `${mod}+S`],
    ['整行向左缩进', `${mod}+[`], ['整行向右缩进', `${mod}+]`],
    ['在下方插入空行（源码／分栏）', `${mod}+Enter`], ['删除一行', `${mod}+⇧+K`],
    ...builtinLineShortcuts.map(({ label, display }) => [label, `${mod}+⇧+${display}`]),
    ...builtinWordShortcutRows(),
    ['按行拆分光标（标准源码／分栏）', `${mod}+⇧+L`],
    ['撤销', `${mod}+Z`], ['重做', mod === '⌘' ? '⌘+Shift+Z' : 'Ctrl+Y'], ['缩进／取消缩进', 'Tab / Shift+Tab'],
    ['快捷键帮助', `${mod}+Shift+?`], ['纯文本粘贴', `${mod}+Shift+V`], ['粘贴后切换格式', 'Alt+Shift+F10'],
    ['空行插入栏／选区工具', 'Alt+F10'], ['当前段落操作', 'Ctrl+Shift+F10'], ['编辑光标处的表格或图片', `${mod}+Alt+Enter`],
  ];
  return <><ul className="cherry-shortcut-key-config-panel-ul">{rows.map(([label, key]) =>
    <li key={label} className="shortcut-key-item"><span>{label}</span><kbd>{key}</kbd></li>)}</ul>
  <details className="shortcut-writing-help"><summary>写作与表格操作</summary>
    <p>粘贴默认将 Word／网页富内容转为 Markdown，图片须通过插入资源确认。</p>
    <p>源码查找 Enter：下一项，Shift+Enter：换行；阅读查找 Enter / Shift+Enter：下一个／上一个，Esc 返回正文。{mod}+L 选中当前源码行。</p>
    <p>在空行插入栏或选区工具中按 Esc 返回正文。输入三个反引号可选择围栏语言。即时编辑链接可用 Ctrl+单击或 Ctrl+Enter 打开；图片按钮进入源码。</p>
    <p>{writingPrototype ? '从「表格 → 文中表格」选择目标，或在分栏直接编辑。可视表格' : '工具栏「表格」打开可视编辑，'}支持单元格、增删行列与对齐，应用后共用正文撤销。</p>
    <p>分栏普通表格：未改动时 Tab / Shift+Tab 切格；Ctrl+Shift+Enter 应用并前往下一格。待应用时 Tab 不写正文；开启 Tab 焦点模式后 Tab 只移动焦点。</p>
  </details></>;
}
