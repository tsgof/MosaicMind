import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
export function gallery(dir) {
  const rows = [
      ['0', '当前版'],
      ['A', '行旁动作'],
      ['B', '固定动作册'],
      ['C', '任务视图'],
      ['D', '可复用动作'],
    ],
    scenes = [
      ['empty', '空文档'],
      ['paragraph', '普通段落'],
      ['selection', '选中文字'],
      ['table', '已有表格'],
      ['read', '阅读只读'],
      ['narrow', '560px 窄区'],
    ];
  if (!rows.every(([v]) => scenes.every(([s]) => fs.existsSync(path.join(dir, `${v}-${s}.png`))))) return;
  const cards = rows
    .map(
      ([v, name]) =>
        `<section><h2>${v}　${name}</h2><div>${scenes.map(([s, n]) => `<figure><a href="${v}-${s}.png"><img loading="lazy" alt="${name} · ${n}" src="${v}-${s}.png"></a><figcaption>${n}</figcaption></figure>`).join('')}</div></section>`,
    )
    .join('');
  fs.writeFileSync(
    path.join(dir, 'gallery.html'),
    `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>五套工作台对照</title><style>body{margin:4vw;color:#17352d;background:#f9faf9;font:16px system-ui}h1{margin-bottom:0}section{margin:32px 0}section div{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}figure{margin:0}img{width:100%;height:145px;object-fit:contain;background:#e6ecea}figcaption{padding:4px 0}</style><h1>同一份写入协议笔记</h1><p>每列是同一个起始状态。点击缩略图检查原尺寸；此页是证据，不是可操作原型。</p>${cards}</html>`,
  );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  gallery(path.resolve(process.argv[2]));
