import React,{useEffect,useLayoutEffect,useRef,useState,type RefObject} from 'react';
import {createPortal} from 'react-dom';
import {Bold,Italic,Heading,List,Link2,Plus,ChevronDown,Search,Type,SlidersHorizontal,Table2,Image as ImageIcon,ArrowUpRight,X,Eye,PanelLeft} from 'lucide-react';
import {undo,redo} from '@codemirror/commands';
import {syntaxTree} from '@codemirror/language';
import type {CherryEditorPanelModel as Model} from '/src/editor/cherry/CherryEditorPanel';
import type {DisplayMode} from '/src/editor/cherry/markdownDisplayModeOptions';
import {selectionChangedEvent,proseSelection} from '/src/editor/cherry/markdownSelectionTarget';
import {valid,snap,focus,busy,target,applyLink,offerSample,type Snap} from './actions';
import {items,writing,bold,italic,type Item,type Menu} from './stripCatalog';
import {useStripObject} from './stripObject';
import './strip.css';

type Props={m:Model;host:RefObject<HTMLDivElement|null>;mode:(v:DisplayMode)=>void;resume:()=>void;find:()=>void};
const objects=['表格','图片','链接','不支持'];
export function WritingStrip({m,host,mode,resume,find}:Props){
 const [panel,show]=useState<Menu|null>(null),[term,filter]=useState(''),[url,address]=useState(''),[label,caption]=useState(''),[err,error]=useState('');
 const [meta,setMeta]=useState({kind:'段落',strong:false,em:false}),[left,offset]=useState(0),[tabStop,roving]=useState('标题');
 const frozen=useRef<Snap>(null),button=useRef<HTMLElement|null>(null),pop=useRef<HTMLElement|null>(null),inputIME=useRef(false);
 const obj=useStripObject(m), writable=!m.disabled&&m.mode!=='preview', locked=m.tableOpen!==null||m.imageOpen!==null;
 const close=(back=true)=>{show(null);error('');if(back)focus(m)};
 const start=(name:Menu,anchor?:HTMLElement,ticket=snap(m))=>{
  if(busy(m)||locked||document.querySelector('dialog[open]')||(!writable&&name!=='工具'))return;
  if(name===panel){close();return}frozen.current=ticket;button.current=anchor??host.current?.querySelector('[aria-label="标题"]')??null;
  const kind=target(m);if(name==='链接'){
   if(!m.view.current||!ticket||(!ticket.sel.main.empty&&!kind.link&&!proseSelection(ticket.v.state))||['表格','图片','不支持'].includes(kind.kind)){m.setNotice('请在普通段落内选择单行文字，或定位到已有链接。');return}
   address(kind.link?.url||'');caption(ticket.v.state.sliceDoc(ticket.sel.main.from,ticket.sel.main.to));
  }filter('');error('');show(name);
 };
 useEffect(()=>{close(false)},[m.mode,m.disabled,m.tableOpen,m.imageOpen]);
 useEffect(()=>{const v=m.view.current,p=m.panel.current;if(!p||!v)return;const update=()=>{
   if(busy(m))return;const {from,to}=v.state.selection.main;let strong=false,em=false;
   for(let n:ReturnType<ReturnType<typeof syntaxTree>['resolveInner']>|null=syntaxTree(v.state).resolveInner(from,1);n;n=n.parent){if(to<=n.to){strong ||= n.name==='StrongEmphasis';em ||= n.name==='Emphasis'}}
   const kind=target(m).kind;setMeta(old=>old.kind===kind&&old.strong===strong&&old.em===em?old:{kind,strong,em});
 };update();p.addEventListener(selectionChangedEvent,update);return()=>p.removeEventListener(selectionChangedEvent,update)},[m.view.current,m.mode,m.compatibleInput]);
 useLayoutEffect(()=>{if(!panel)return;const measure=()=>{const h=host.current,a=button.current,n=pop.current;if(!h||!a||!n)return;const z=h.getBoundingClientRect().width/h.offsetWidth||1;
    offset(Math.max(4,Math.min((a.getBoundingClientRect().left-h.getBoundingClientRect().left)/z,h.clientWidth-n.offsetWidth-4)))};
   measure();const ro=new ResizeObserver(measure);if(host.current)ro.observe(host.current);
   pop.current?.querySelector<HTMLElement>('input:not([readonly]),button:not(:disabled)')?.focus({preventScroll:true});return()=>ro.disconnect()
 },[panel,host]);
 useEffect(()=>{const panelNode=m.panel.current;
  const key=(e:KeyboardEvent)=>{const el=e.target as HTMLElement;if(busy(m)||inputIME.current||e.isComposing||e.keyCode===229||!panelNode?.contains(el)||document.querySelector('dialog[open]'))return;
   if(writable&&!locked&&el.closest('.markdown-source')&&e.altKey&&e.key==='F10'){e.preventDefault();e.stopPropagation();start('写作命令')}
   else if(e.key==='Escape'&&(panel||el.closest('.strip-format'))){e.preventDefault();e.stopPropagation();close()}};
  const outside=(e:Event)=>{if(!host.current?.contains(e.target as Node)&&!(e.target as HTMLElement).closest('.strip-object'))close(false)};
  window.addEventListener('keydown',key,true);if(panel){window.addEventListener('pointerdown',outside,true);window.addEventListener('focusin',outside,true)}
  return()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('pointerdown',outside,true);window.removeEventListener('focusin',outside,true)}
 });
 const available=(item:Item)=>{const a=item.action;if(a==='settings'||a==='outline'||a==='help')return !locked;
  if(!writable||locked)return false;if(a==='undo'||a==='redo')return !!m.depth[a];if(a==='tables'||a==='images'||a==='search')return true;
  if(a==='link')return !['表格','图片','不支持'].includes(meta.kind);return !objects.includes(meta.kind)};
 const run=(item:Item,one=false)=>{if(!available(item)||busy(m))return;const a=item.action;
  if(a==='settings'||a==='outline'||a==='help'){close(false);m.setOutlineOpen(a==='outline');m.setHelpOpen(a==='help');m.setSettingsOpen(a==='settings');return}
  if(!valid(m,one?snap(m):frozen.current)||!m.canEdit.current){close();m.setNotice('目标已变，未修改。请重新打开动作。');return}
  if(a==='link'){start('链接',button.current??undefined);return}if(a==='search'){start('写作命令');return}
  // Check again at activation; the painted toolbar can be one frame behind the editor.
  if((typeof a==='object'||a==='newImage')&&objects.includes(target(m).kind)){close();return}
  close(false);if(typeof a==='object')m.run(a);else if(a==='tables')m.openTable();else if(a==='images')m.openImage();else if(a==='newImage')offerSample(m);
  else if(m.view.current){(a==='undo'?undo:redo)(m.view.current);focus(m)}
 };
 const submit=()=>{if(busy(m)||inputIME.current)return;if(!writable||!valid(m,frozen.current)){close();m.setNotice('目标已变，未提交链接。');return}try{applyLink(m,url,label);close()}catch(e){error((e as Error).message)}};
 const objClick=(el:HTMLElement)=>{if(!obj||!valid(m,obj.ticket)||!writable)return;if(obj.label==='修改此链接'){start('链接',el,obj.ticket);return}close(false);m.openObjectAtCaret()};
 const tool=(name:string,Icon:typeof Heading,invoke:(el:HTMLElement)=>void,word='',drop=false,disabled=false,pressed?:boolean)=>
  <button type="button" data-strip-key={name} aria-label={name} title={name+(name==='加粗'?' · Ctrl+B':name==='斜体'?' · Ctrl+I':'')} tabIndex={tabStop===name?0:-1}
    disabled={locked||disabled} aria-expanded={drop?panel===name:undefined} aria-pressed={pressed} onFocus={()=>roving(name)} onMouseDown={e=>e.preventDefault()} onClick={e=>invoke(e.currentTarget)}>
    <Icon aria-hidden="true"/>{word&&<span>{word}</span>}{drop&&<ChevronDown className="strip-chevron" aria-hidden="true"/>}</button>;
 const move=(e:React.KeyboardEvent<HTMLElement>,selector:string,keys:string[])=>{if(inputIME.current||e.nativeEvent.isComposing||!keys.includes(e.key))return;
  const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(selector)).filter(b=>b.offsetWidth>0);if(!buttons.length)return;
  const i=buttons.indexOf(document.activeElement as HTMLButtonElement);e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1)+buttons.length)%buttons.length;buttons[next]?.focus()};
 const row=(it:Item)=> <button type="button" key={it.label} aria-label={it.label} disabled={!available(it)} onClick={()=>run(it)}><span>{it.label.replace(/ H[1-6]$/,'')}</span>{it.hint&&<kbd>{it.hint}</kbd>}</button>;
 const result=writing.filter(it=>it.label.toLowerCase().includes(term.trim().toLowerCase()));
 const loc=targetForForm();function targetForForm(){return panel==='链接'?target(m):null}
 return <div ref={host} className="strip-shell" data-lab="E" onCompositionStart={()=>{inputIME.current=true}} onCompositionEnd={()=>{inputIME.current=false}}>
  <div className="strip-line"><div className="strip-title">{m.context}</div>
  {writable&&<div className="strip-format" role="toolbar" aria-label="写作工具" onKeyDown={e=>move(e,'button:enabled',['ArrowLeft','ArrowRight','Home','End'])}>
   {tool('标题',Heading,el=>start('标题',el),'标题',true)}{tool('列表',List,el=>start('列表',el),'列表',true)}<i/>
   {tool('加粗',Bold,()=>run(bold,true),'',false,!available(bold),meta.strong)}{tool('斜体',Italic,()=>run(italic,true),'',false,!available(italic),meta.em)}
   {tool('链接',Link2,el=>start('链接',el),'',false,!available({label:'链接',action:'link'}))}{tool('文字与段落',Type,el=>start('文字与段落',el),'',true)}<i/>
   {tool('插入',Plus,el=>start('插入',el),'插入',true)}
  </div>}
  <div className="strip-environment">{m.compatibleInput&&<small>兼容输入</small>}
    <button type="button" aria-label="查找正文" title="查找正文 · Ctrl+F" onClick={()=>{close(false);find()}}><Search/></button>
    <button type="button" aria-label="文档工具" title="文档工具：撤销、定位、外观" aria-expanded={panel==='工具'} onClick={e=>start('工具',e.currentTarget)}><SlidersHorizontal/></button><i/>
    <label className="strip-mode" title="正文显示">{m.mode==='preview'?<Eye/>:<PanelLeft/>}<select aria-label="正文显示" value={m.mode} disabled={locked} onChange={e=>mode(e.target.value as DisplayMode)}>
    <option value="source">源码</option><option value="split">源码与预览</option><option value="live">即时编辑</option><option value="preview">阅读 · 只读</option></select><ChevronDown/></label>
    {!writable&&m.mode==='preview'&&!m.disabled&&<button onClick={resume}>继续写作</button>}{m.disabled&&<small>只读</small>}</div></div>
  {obj&&writable&&!panel&&!locked&&createPortal(<button type="button" className={'strip-object '+(obj.at?'at-line':'at-rail')} style={obj.at??undefined} aria-label={obj.label}
   onMouseDown={e=>e.preventDefault()} onClick={e=>objClick(e.currentTarget)}>{obj.label==='编辑此表格'?<Table2/>:obj.label==='调整此图片'?<ImageIcon/>:<Link2/>}{obj.label}<ArrowUpRight/></button>,obj.host)}
  {panel&&<section ref={pop} style={{left}} className={'strip-pop '+(panel==='链接'?'strip-link':'')} aria-label={panel} onKeyDown={e=>{if(panel!=='链接'&&!(e.target instanceof HTMLInputElement))move(e,'button:enabled',['ArrowUp','ArrowDown','Home','End'])}}>
   {panel==='链接'?<form onSubmit={e=>{e.preventDefault();submit()}} onKeyDown={e=>{if((e.nativeEvent.isComposing||e.keyCode===229)&&e.key==='Enter')e.preventDefault()}}><header><strong>{loc?.link?'修改此链接':'添加链接'}</strong><button type="button" aria-label="关闭链接" onClick={()=>close()}><X/></button></header>
    {!loc?.link&&<label>显示文字<input value={label} readOnly={!frozen.current?.sel.main.empty} onChange={e=>caption(e.target.value)}/></label>}
    <label>链接地址<input aria-label="链接地址" value={url} onChange={e=>address(e.target.value)} placeholder="https://"/></label>{err&&<span role="alert">{err}</span>}
    <footer><button type="button" onClick={()=>close()}>取消</button><button className="strip-apply" type="submit">应用链接</button></footer></form>
   :panel==='写作命令'?<><input aria-label="筛选正文动作" placeholder="查找写作命令" value={term} onChange={e=>filter(e.target.value)} onKeyDown={e=>{if(e.nativeEvent.isComposing||e.keyCode===229||inputIME.current)return;if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(term.trim()&&result.length===1&&available(result[0]!))run(result[0]!)}if(e.key==='ArrowDown'){e.preventDefault();pop.current?.querySelector<HTMLButtonElement>('button:enabled')?.focus()}}}/>{result.map(row)}{!result.length&&<p>没有匹配项</p>}</>
   :panel==='插入'?<>{items.插入.slice(0,7).map(row)}<details><summary>提示块</summary>{items.插入.slice(7,11).map(row)}</details><details><summary>图示模板</summary>{items.插入.slice(11).map(row)}</details></>
   :panel==='文字与段落'?<>{items.文字与段落.slice(0,7).map(row)}<details><summary>段落对齐</summary>{items.文字与段落.slice(7,11).map(row)}</details><details><summary>选区字号</summary>{items.文字与段落.slice(11).map(row)}</details></>:items[panel].map(row)}
  </section>}
 </div>
}

