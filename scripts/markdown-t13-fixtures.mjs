import crypto from 'node:crypto';
export function fixtures() {
  const section = n => `## ${n} 实验记录 🧩 e\u0301\n\n中文与 English words, **强调**、~~删除~~ 和 [链接](https://example.com/${n})。  \n\n- 列表 ${n}\n  - 子项\n- [x] 检查\n\n| 项目 | 值 |\n| :--- | ---: |\n| 中文 | ${n} |\n\n\`\`\`ts\nconst item${n} = { value: ${n}, label: "中文 🧩" };\n\`\`\`\n\n> 引用与组合 e\u0301\n\n长行 ${'前端 performance 0123456789 🧩 '.repeat(n % 3 === 0 ? 24 : 3)}\n\n`;
  const make = (target, bytes) => {
    let source = '\uFEFF# T13 混合文档\n\n', n = 0;
    while ((bytes ? Buffer.byteLength(source) : [...source].length) < target) source += section(++n);
    if (bytes) { while (Buffer.byteLength(source) > target) source = source.slice(0, -1); source += ' '.repeat(target - Buffer.byteLength(source)); }
    else source = [...source].slice(0, target).join('');
    return source + '\n\n';
  };
  return [
    { title: 'T13-small', source: section(1) },
    { title: 'T13-100k', source: make(100_000, false) },
    { title: 'T13-1MiB', source: make(1_048_576, true) },
    { title: 'T13-legacy', rich: {type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'旧富文本 🧩 e\u0301',marks:[{type:'bold'}]}]}]} },
  ].map(item => ({...item, id:crypto.randomUUID(), ...(item.source === undefined ? {} : { utf16:item.source.length, characters:[...item.source].length, utf8:Buffer.byteLength(item.source), lines:item.source.split('\n').length, sha256:crypto.createHash('sha256').update(item.source).digest('hex') })}));
}
