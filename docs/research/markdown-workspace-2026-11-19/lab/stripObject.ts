import {useEffect,useRef,useState} from 'react';
import type {CherryEditorPanelModel as Model} from '/src/editor/cherry/CherryEditorPanel';
import {selectionChangedEvent} from '/src/editor/cherry/markdownSelectionTarget';
import {nativeMarkdownElement} from '/src/editor/markdownInputFocus';
import {busy,snap,target,type Snap} from './actions';
// Measure the real source pane, not the window. If the margin is unavailable or text wraps,
// use the existing statistics rail instead of covering a source glyph or moving the caret.
export function useStripObject(m:Model){
 const current=useRef(m);current.current=m;
 const [obj,set]=useState<{label:string;ticket:Snap;at:{left:number;top:number}|null;host:HTMLElement}|null>(null);
 useEffect(()=>{
  const panel=m.panel.current;if(!panel)return;let frame=0;
  function sync(){const model=current.current, v=model.view.current;
   if(!panel||!v||model.disabled||busy(model)||model.mode==='preview'||model.tableOpen!==null||model.imageOpen!==null){set(null);return}
   const kind=target(model).kind,label=kind==='表格'?'编辑此表格':kind==='图片'?'调整此图片':kind==='链接'?'修改此链接':'';
   if(!label){set(null);return}
   const line=v.state.doc.lineAt(v.state.selection.main.head),end=v.coordsAtPos(line.to),caret=v.coordsAtPos(v.state.selection.main.head),src=model.parent.current;
   const rail=panel.querySelector<HTMLElement>('.markdown-statistics');if(!src||!rail){set(null);return}
   const r=src.getBoundingClientRect(),z=r.width/Math.max(1,src.offsetWidth),space=118*z;
   const local=!nativeMarkdownElement(v)&&end&&caret&&Math.abs(end.top-caret.top)<4*z&&end.top>=r.top&&end.bottom+6*z<=r.bottom&&end.right+space<=r.right;
   set({label,ticket:snap(model),host:local?src:rail,at:local?{left:(end.right-r.left)/z+15,top:(end.top-r.top)/z-3}:null});
  }
  const queue=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(sync)};queue();const ro=new ResizeObserver(queue);ro.observe(panel);
  panel.addEventListener(selectionChangedEvent,queue);panel.addEventListener('scroll',queue,true);window.addEventListener('resize',queue);
  return()=>{cancelAnimationFrame(frame);ro.disconnect();panel.removeEventListener(selectionChangedEvent,queue);panel.removeEventListener('scroll',queue,true);window.removeEventListener('resize',queue)};
 },[m.mode,m.disabled,m.tableOpen,m.imageOpen,m.compatibleInput,m.panel]);return obj;
}
