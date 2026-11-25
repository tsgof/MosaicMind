(() => {
  const $ = s => document.querySelector(s);
  const folders = ['现场研究', '空间方案', '项目记录', '未分类'];
  const notes = [
    ['a',0,'读者访谈','周六下午，靠窗的长桌总是最先坐满。读者愿意多走几步换取自然光，却不愿背对入口。','带孩子来的读者通常在门口停一会儿，等眼睛适应室内的光线，再决定往哪边走。','把安静阅读的位置留给河岸一侧；入口保留能看见服务台的短暂停留区。'],
    ['b',0,'入口观察记录','开门后的前半小时，读者常在入口收起雨伞，再寻找临时存放书包的位置。'],
    ['c',0,'周末客流笔记','午后两点，靠河的座位已经坐满。'],
    ['d',1,'读者访谈','这次拿着两套平面草案，请读者在图上指出自己最可能选择的座位。靠窗的位置很受欢迎，临窗走道的宽度反而容易被忽略。','试走时用纸胶带在地板上贴出桌边。有人拿着书停下，也有人需要推车转身。最后一轮才有人提到，雨天推来的婴儿车要在门内停靠，不能堵住返回服务台的路线。','把停车位置标进 B 版平面图，下一次试走时再次核实。'],
    ['e',1,'平面布局 B 版','书架沿墙布置，中央保留一条通往阅览区的直线。'],
    ['f',2,'十一月现场复盘','先解决入口堵塞，再安排下一轮样板区试走。'],
    ['g',3,'灯具样品清单','等待供应商补充台灯的色温与功率。'],
    ['h',2,'旧版踏勘清单','已用新版清单替代。']
  ].map(([id,folder,title,...paragraphs])=>({id,folder,title,paragraphs}));
  const deleted = new Set(['h']), stars = new Set(['a','e']);
  const expanded = new Set([0,1]), narrow = matchMedia('(max-width:1050px)');
  const list=$('#list'), input=$('#query'), drawer=$('#drawer'), lib=$('#library'), create=$('#create');
  let active='a', term='', fav=false, trash=false, folded=false, composing=false, origin=3, seq=0, browseScroll=0;
  const get=id=>notes.find(n=>n.id===id);
  const el=(tag,cls,text)=>{const n=document.createElement(tag); if(cls)n.className=cls; if(text!==undefined)n.textContent=text; return n;};
  function glyph(key) { const s=document.createElementNS('http://www.w3.org/2000/svg','svg'); s.classList.add('icon'); s.setAttribute('aria-hidden','true'); const u=document.createElementNS(s.namespaceURI,'use'); u.setAttribute('href','#i-'+key); s.append(u); return s; }
  function btn(cls,label,action) { const b=el('button',cls); b.type='button'; b.setAttribute('aria-label',label); b.addEventListener('click',action); return b; }
  function announce(text){$('#notice').textContent=text;}
  function filtered(){return !!(term||fav||trash);}
  function go(mode){const before=filtered(); if(!before)browseScroll=list.scrollTop; mode(); render(); list.scrollTop=filtered()?0:browseScroll;}
  function reset(){term=''; input.value=''; fav=false; trash=false;}
  function restore(id){deleted.delete(id);render();announce('已恢复：'+get(id).title);$('#trash').focus();}
  function highlight(text){const f=document.createDocumentFragment(), i=term?text.toLowerCase().indexOf(term.toLowerCase()):-1; if(i<0){f.append(text);return f;}f.append(text.slice(0,i),el('mark','',text.slice(i,i+term.length)),text.slice(i+term.length));return f;}
  function docRow(n,result){
    const row=el('div',result?'row':'row doc'); if(n.id===active)row.classList.add('current');
    const b=btn(result?'item result':'item',n.title+'，'+folders[n.folder],()=>open(n.id)); b.dataset.open=n.id; b.setAttribute('aria-current',n.id===active?'page':'false');
    b.title=n.title+' · '+folders[n.folder]; if(!result)b.append(glyph('file')); const text=el('span','clip');text.append(highlight(n.title)); b.append(text);
    if(result){const excerpt=n.paragraphs.join(' ').slice(0,100), sub=el('span','sub clip'); sub.append(folders[n.folder]);
      if(term && !n.title.toLowerCase().includes(term.toLowerCase())) {const i=excerpt.toLowerCase().indexOf(term.toLowerCase());sub.append(' · ');if(i<0)sub.append('正文匹配');else sub.append(highlight(excerpt.slice(Math.max(0,i-4),i+term.length+10)));} b.append(sub);}
    else if(stars.has(n.id))b.append(glyph('star'));
    row.append(b); if(trash){const r=btn('','恢复 '+n.title,()=>restore(n.id));r.textContent='恢复';row.append(r);}return row;
  }
  function folderRow(i){
    const row=el('div','row group'), b=btn('item',folders[i],()=>toggle(i)); b.dataset.folder=i; b.setAttribute('aria-expanded',String(expanded.has(i)));b.append(glyph('cherv'),el('span','clip',folders[i]));row.append(b);
    const add=btn('extra','在'+folders[i]+'新建文档',()=>startCreate(i));add.dataset.tip='在此新建文档';add.append(glyph('plus'));row.append(add);return row;
  }
  const focusFolder=i=>list.querySelector(`[data-folder="${i}"]`)?.focus();
  function toggle(i){if(expanded.has(i))expanded.delete(i);else expanded.add(i);render();focusFolder(i);}
  function render(){
    $('#star').setAttribute('aria-pressed',String(fav));$('#trash').setAttribute('aria-pressed',String(trash));list.replaceChildren();
    if(filtered()){
      const bar=el('div','listhead'), back=btn('','返回目录',()=>{go(reset);input.focus();});back.textContent='返回目录';bar.append(el('span','',trash?'回收站':term?'搜索结果':'收藏'),back);list.append(bar);
      const hits=notes.filter(n=>deleted.has(n.id)===trash && (!fav||stars.has(n.id)) && [n.title,...n.paragraphs].some(v=>v.toLowerCase().includes(term.toLowerCase())));
      for(const n of hits)list.append(docRow(n,true));if(!hits.length)list.append(el('p','empty',trash?'回收站为空':term?'没有匹配「'+term+'」': '还没有收藏的文档'));return;
    }
    folders.forEach((_,i)=>{list.append(folderRow(i));if(!expanded.has(i))return; const hits=notes.filter(n=>n.folder===i&&!deleted.has(n.id));hits.forEach(n=>list.append(docRow(n,false)));if(!hits.length)list.append(el('p','empty','暂无文档'));});
  }
  function closeNav(focus){if(drawer.open){drawer.close();$('#dock').append(lib);}focus?.focus();}
  function showNav(){if(narrow.matches){if(!drawer.open){drawer.append(lib);drawer.showModal();}}else {folded=false;$('#dock').hidden=false;} $('#toggle').setAttribute('aria-expanded','true');}
  function hideNav(focus){if(narrow.matches)closeNav(focus);else{folded=true;$('#dock').hidden=true;focus?.focus();}$('#toggle').setAttribute('aria-expanded','false');}
  function open(id,fromUser=true){const n=get(id);active=id;$('#tab').textContent=n.title;$('#title').textContent=n.title;$('#path').textContent='河岸书房改造 / '+folders[n.folder];const paper=$('#paper');paper.replaceChildren();n.paragraphs.forEach((p,i)=>{if(i===2)paper.append(el('h2','','下一次现场验证'));paper.append(el('p','',p));});render();if(fromUser){if(drawer.open)hideNav($('#title'));else $('#title').focus();announce('已打开：'+folders[n.folder]+' / '+n.title);}}
  function locate(){const n=get(active);go(()=>{reset();trash=deleted.has(active);expanded.add(n.folder);});const b=list.querySelector(`[data-open="${active}"]`);b?.focus();b?.scrollIntoView({block:'nearest'});announce('已定位：'+folders[n.folder]+' / '+n.title);}
  function startCreate(i){origin=i;$('#target').textContent='位置：河岸书房改造 / '+folders[i];$('#name').value='';$('#name').setCustomValidity('');create.showModal();$('#name').focus();}
  $('#form').onsubmit=e=>{e.preventDefault();if(composing)return;const title=$('#name').value.trim();if(!title){$('#name').setCustomValidity('请输入文档名称');$('#name').reportValidity();return;}const id='new-'+ ++seq;notes.unshift({id,title,folder:origin,paragraphs:[]});create.close();expanded.add(origin);reset();open(id);};
  $('#name').oninput=()=>$('#name').setCustomValidity('');$('#cancel').onclick=()=>create.close();
  $('#new').onclick=()=>startCreate(3);$('#locate').onclick=locate;$('#star').onclick=()=>go(()=>{fav=!fav;trash=false;});$('#trash').onclick=()=>go(()=>{const next=!trash;reset();trash=next;});
  function search(){go(()=>{term=input.value.trim();trash=false;});}input.oninput=()=>{if(!composing)search();};
  document.addEventListener('compositionstart',()=>composing=true);document.addEventListener('compositionend',e=>{composing=false;if(e.target===input)search();});
  $('#toggle').onclick=()=>{if(narrow.matches||folded){showNav();input.focus();}else hideNav($('#toggle'));};
  $('#closeDrawer').onclick=()=>hideNav($('#toggle'));drawer.addEventListener('cancel',e=>{e.preventDefault();if(!composing)hideNav($('#toggle'));});drawer.onclick=e=>{if(e.target===drawer&&e.clientX>=drawer.getBoundingClientRect().right)hideNav($('#toggle'));};
  narrow.addEventListener('change',()=>{if(drawer.open)closeNav($('#toggle'));$('#dock').hidden=folded;$('#toggle').setAttribute('aria-expanded',String(!narrow.matches&&!folded));});
  $('#theme').onclick=()=>document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.addEventListener('keydown',e=>{
    if(composing||e.isComposing||e.keyCode===229)return;
    if(create.open)return;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();showNav();input.focus();input.select();return;}
    if(e.key==='Escape' && lib.contains(e.target)){if(filtered()){e.preventDefault();go(reset);input.focus();}else if(drawer.open){e.preventDefault();hideNav($('#toggle'));}return;}
    const rows=[...list.querySelectorAll('.item')], i=rows.indexOf(e.target);
    if(e.target===input&&e.key==='ArrowDown'){e.preventDefault();rows[0]?.focus();return;}
    if(i<0)return; const dest={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:rows.length-1}[e.key];
    if(dest!==undefined){e.preventDefault();rows[Math.max(0,Math.min(dest,rows.length-1))]?.focus();}
    else if(!filtered()&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();const b=rows[i];if(b.dataset.folder!==undefined){const f=+b.dataset.folder;if((e.key==='ArrowRight')!==expanded.has(f))toggle(f);else if(e.key==='ArrowRight'&&rows[i+1]?.dataset.open)rows[i+1].focus();}else if(e.key==='ArrowLeft')focusFolder(get(b.dataset.open).folder);}
  });
  document.querySelectorAll('[data-icon]').forEach(n=>n.append(glyph(n.dataset.icon)));$('#toggle').setAttribute('aria-expanded',String(!narrow.matches));open('a',false);
})();
