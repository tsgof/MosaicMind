
export const documentFixtureSource = `
import { VectorDocument } from '/src/ui/VectorDocument';
window.mountVectorDocuments = () => {
  const host=document.createElement('div');host.id='vector-document-fixture';
  host.style.cssText='position:fixed;inset:20px;z-index:10002;background:var(--bg);padding:15px;overflow:auto';
  document.body.append(host);
  const source=Array.from({length:12000},(_,i)=>String(i).padStart(5,'0')+' Source 中文证据 **bold** 😀 exact CRLF \\r\\n and whitespace '+ 'long text '.repeat(4)).join('\\n');
  window.vectorDocumentSource=source;
  const root=createRoot(host);
  root.render(<><VectorDocument tabIndex={0} aria-label="长源码验证" style={{height:330,overflow:'auto',whiteSpace:'pre-wrap',fontFamily:'Consolas, monospace',fontSize:15,lineHeight:'25px',padding:12,margin:0,color:'var(--text)'}}>{source}</VectorDocument>
    <VectorDocument aria-label="证据标记验证" style={{whiteSpace:'pre-wrap',color:'var(--text)'}}>原始证据<mark tabIndex={-1}>重要定位范围</mark>结束\n第二行 literal &lt;html&gt;</VectorDocument>
    <VectorDocument aria-label="制表符验证" style={{whiteSpace:'pre',tabSize:8,fontFamily:'Consolas, monospace',fontSize:15}}>{'a\\tb\\t中文'}</VectorDocument></>);
  window.unmountVectorDocuments=()=>{root.unmount();host.remove();delete window.vectorDocumentSource;};
};
`;
