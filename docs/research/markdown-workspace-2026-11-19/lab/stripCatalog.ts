import type {MarkdownFormatAction} from '/src/editor/markdownFormatting';
export type Menu = '标题'|'列表'|'插入'|'文字与段落'|'工具'|'写作命令'|'链接';
type Special = 'newImage'|'link'|'tables'|'images'|'undo'|'redo'|'settings'|'outline'|'help'|'search';
export type Item={label:string;action:MarkdownFormatAction|Special;hint?:string};
const basic=(label:string,command:Extract<MarkdownFormatAction,{kind:'basic'}>['command'],hint?:string):Item=>({label,action:{kind:'basic',command},...(hint?{hint}:{})});
export const bold=basic('加粗','bold','Ctrl+B'),italic=basic('斜体','italic','Ctrl+I');
const levels=['一','二','三','四','五','六'];
export const items:Record<Exclude<Menu,'写作命令'|'链接'>,Item[]>={
 标题:levels.map((n,i)=>({label:`${n}级标题 H${i+1}`,action:{kind:'heading',level:i+1},hint:`H${i+1}`})),
 列表:[basic('无序列表','bullet'),basic('有序列表','ordered'),basic('任务列表','task'),
 {label:'增加缩进',action:{kind:'indent',outdent:false,unit:'  '}},{label:'减少缩进',action:{kind:'indent',outdent:true,unit:'  '}}],
 插入:[basic('新建表格','table'),{label:'插入图片',action:'newImage'},basic('代码块','fence'),{label:'独立公式',action:{kind:'math',block:true}},
 {label:'行内公式',action:{kind:'math',block:false}},{label:'自动目录',action:{kind:'toc'}},basic('分隔线','rule'),
 ...(['info','success','warning','danger'] as const).map((tone,i)=>({label:['信息提示','成功提示','警告提示','危险提示'][i]!,action:{kind:'panel' as const,tone}})),
 ...(['flowchart','sequence','mindmap','state','er','gantt','pie','bar','line'] as const).map((diagram,i)=>({label:['流程图','时序图','思维导图','状态图','实体关系图','甘特图','饼图','柱状图','折线图'][i]!,action:{kind:'diagram' as const,diagram}}))],
 文字与段落:[basic('引用','quote'),basic('行内代码','inlineCode'),basic('删除线','strike'),
 ...(['underline','highlight','superscript','subscript'] as const).map((style,i)=>({label:['下划线','高亮','上标','下标'][i]!,action:{kind:'inline' as const,style}})),
 ...(['left','center','right','justify'] as const).map((align,i)=>({label:['左对齐','居中','右对齐','两端对齐'][i]!,action:{kind:'align' as const,align}})),
 ...(['12','14','16','18','24','32'] as const).map(size=>({label:`字号 ${size}px`,action:{kind:'size' as const,size}}))],
 工具:[{label:'撤销编辑',action:'undo',hint:'Ctrl+Z'},{label:'重做编辑',action:'redo',hint:'Ctrl+Shift+Z'},
 {label:'文档目录',action:'outline'},{label:'文中表格…',action:'tables'},{label:'文中图片…',action:'images'},
 {label:'编辑外观',action:'settings'},{label:'键盘帮助',action:'help'},{label:'查找写作命令',action:'search',hint:'Alt+F10'}],
};
export const writing=[bold,italic,{label:'添加链接',action:'link'} as const,...items.标题,...items.列表,...items.插入,...items.文字与段落];
