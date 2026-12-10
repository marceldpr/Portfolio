/* Native filters over the exported Sheets records. */
(() => {
  const state={version:'All',tags:'All',issues:'All',markups:'All',uploader:'Anyone'};
  const defaults={...state};
  const chevron='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="m2 4.5 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function setup(s,api){
    if(!s.windowLayout)return;
    const visible=n=>n.visible&&n.ancestors.every(id=>s.layerMap.get(id)?.visible!==false);
    const texts=s.root.layers.filter(n=>n.type==='TEXT'&&visible(n));
    const specs=[['version','Version set','All'],['tags','Tags','All'],['issues','Issues','All'],['markups','Markups','All'],['uploader','Uploaded by','Anyone']];
    const nodes=specs.map(([key,label,initial])=>{
      const text=texts.find(n=>n.text===label+': '+initial);
      return text?.ancestors.map(id=>s.layerMap.get(id)).find(n=>n.name==='Button / Basic');
    });
    if(nodes.some(n=>!n))return;
    const cols=s.windowLayout.cols;
    const values=(row,index)=>texts.filter(n=>n.ancestors.includes(cols[index].id)&&row.nodes.some(cell=>n.ancestors.includes(cell.id))).map(n=>n.text.trim());
    const rows=s.webRows.filter(row=>row.checkbox).map(row=>{
      const names=values(row,1),marks=values(row,6);
      if(names.includes('Lighting plan and schedule'))marks.push('Draft');
      return {row,y:row.nodes[0].bounds.y,height:row.nodes[0].bounds.height,version:values(row,2).filter(t=>!/^\d/.test(t)),tags:values(row,4).filter(t=>!t.startsWith('+')),issues:parseInt(values(row,5)[0])||0,markups:marks,uploader:values(row,7),name:names.join(' '),layers:row.nodes.map(n=>api.findLayer(s,n)).filter(Boolean),shift:0,hidden:false};
    }).sort((a,b)=>a.y-b.y);
    // Resolve every cell before wrapping, so repeated exported names remain unambiguous.
    for(const item of rows){
      item.wrappers=item.layers.map(layer=>{const wrapper=document.createElementNS('http://www.w3.org/2000/svg','g');layer.before(wrapper);wrapper.append(layer);wrapper.dataset.sheetFilterRow=item.name;return wrapper;});
    }
    const added=s.svg.querySelector('[data-added-draft]');
    const finalRow=rows.find(item=>item.name.includes('Lighting plan and schedule'));
    if(added&&finalRow){const wrapper=document.createElementNS('http://www.w3.org/2000/svg','g');added.before(wrapper);wrapper.append(added);finalRow.wrappers.push(wrapper);}
    const controls=[],layer=document.createElement('div');layer.className='sheet-filters';s.el.append(layer);
    const stop=event=>event.stopPropagation();
    for(const type of ['click','pointerdown','pointermove','pointerup','keydown','keyup','wheel'])layer.addEventListener(type,stop);
    const close=()=>{controller.menu?.remove();controller.menu=null;controls.forEach(c=>c.button.setAttribute('aria-expanded','false'));};
    function choices(key){
      if(key==='issues')return ['All','Has issues','No issues'];
      if(key==='markups')return ['All','Draft','Published','No markups'];
      return [defaults[key],...new Set(rows.flatMap(item=>item[key]))];
    }
    function open(control){
      const wasOpen=controller.menu&&control.button.getAttribute('aria-expanded')==='true';close();if(wasOpen)return;
      const menu=document.createElement('div');menu.className='sheet-filter-menu';menu.setAttribute('role','menu');menu.setAttribute('aria-label',control.label);controller.menu=menu;controller.anchor=control;
      control.button.setAttribute('aria-expanded','true');
      for(const value of choices(control.key)){
        const option=document.createElement('button');option.type='button';option.setAttribute('role','menuitemradio');option.setAttribute('aria-checked',String(state[control.key]===value));option.textContent=value;
        option.addEventListener('click',()=>{state[control.key]=value;close();apply();control.button.focus();});menu.append(option);
      }
      menu.addEventListener('keydown',event=>{
        const options=[...menu.querySelectorAll('button')],i=options.indexOf(document.activeElement);
        if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();options[event.key==='Home'?0:event.key==='End'?options.length-1:(i+(event.key==='ArrowDown'?1:-1)+options.length)%options.length].focus();}
        if(event.key==='Escape'){event.preventDefault();close();control.button.focus();}
        if(event.key==='Tab')close();
      });
      layer.append(menu);layout();menu.querySelector('[aria-checked="true"]')?.focus();
    }
    specs.forEach(([key,label],i)=>{
      api.findLayer(s,nodes[i])?.setAttribute('visibility','hidden');
      const button=document.createElement('button');button.className='sheet-filter-pill';button.type='button';button.dataset.sheetFilter=key;button.setAttribute('aria-haspopup','menu');button.setAttribute('aria-expanded','false');
      const copy=document.createElement('span');button.append(copy);button.insertAdjacentHTML('beforeend',chevron);
      const control={key,label,node:nodes[i],button,copy};controls.push(control);layer.append(button);button.addEventListener('click',()=>open(control));
      button.addEventListener('keydown',event=>{if(event.key==='ArrowDown'){event.preventDefault();open(control);}if(event.key==='Escape')close();});
      const hotspot=s.hotspots.get(nodes[i].id);if(hotspot)hotspot.tabIndex=-1;
    });
    const clearText=texts.find(n=>n.text==='Clear all filters');
    const clearNode=clearText.ancestors.map(id=>s.layerMap.get(id)).find(n=>n.name==='Button / Basic');
    const clear=document.createElement('button');clear.type='button';clear.className='sheet-filter-pill sheet-filter-clear';clear.innerHTML='<span aria-hidden="true">⊗</span><span>Clear all filters</span>';clear.addEventListener('click',()=>{Object.assign(state,defaults);close();apply();});layer.append(clear);api.findLayer(s,clearNode)?.setAttribute('visibility','hidden');
    const countNode=texts.find(n=>/^Showing \d+ results/.test(n.text));
    const count=document.createElement('div');count.className='sheet-filter-count';count.setAttribute('role','status');layer.append(count);api.findLayer(s,countNode)?.setAttribute('visibility','hidden');
    const empty=document.createElement('div');empty.className='sheet-filter-empty';empty.textContent='No sheets match these filters.';empty.hidden=true;layer.append(empty);
    const pagination=s.layerMap.get(s.tableViewport.footer.children.find(id=>s.layerMap.get(id)?.name==='Pagination'));
    const paginationLayer=api.findLayer(s,pagination),paginationLabel=document.createElement('span');paginationLabel.className='sheet-filter-page';paginationLabel.textContent='1';paginationLabel.hidden=true;layer.append(paginationLabel);
    const controller={rows,controls,menu:null,close,layout,apply,nodeRow(n){return rows.find(item=>item.row.nodes.some(cell=>n.id===cell.id||n.ancestors?.includes(cell.id)));}};
    controller.isHidden=n=>controller.nodeRow(n)?.hidden||(controller.active&&(n.id===pagination.id||n.ancestors?.includes(pagination.id)));
    controller.paintSelection=()=>{
      for(const item of rows){
        if(!api.checkboxSelected(s,item.row.checkbox)){item.selection?.remove();item.selection=null;continue;}
        if(!item.selection){item.selection=document.createElementNS('http://www.w3.org/2000/svg','g');item.selection.dataset.filteredSelection='';item.wrappers[0].append(item.selection);}
        const b=api.effectiveBounds(s,item.row.checkbox),m=item.wrappers[0].getCTM().inverse().multiply(s.svg.getCTM());
        item.selection.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f}) translate(${b.x} ${b.y})`);
        item.selection.innerHTML=`<rect width="${b.width}" height="${b.height}" rx="4" fill="#4646e9"/><path d="m4 8 3 3 5-6" fill="none" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
    };
    s.sheetFilters=controller;
    function apply(){
      let y=rows[0].y,shown=0;const active=specs.some(([key])=>state[key]!==defaults[key]);controller.active=active;
      for(const item of rows){
        item.hidden=!specs.every(([key])=>state[key]===defaults[key]||(key==='issues'?(state[key]==='Has issues'?item.issues>0:item.issues===0):key==='markups'&&state[key]==='No markups'?item.markups.length===0:item[key].includes(state[key])));
        item.shift=item.hidden?0:y-item.y;item.row.filterHidden=item.hidden;
        for(const wrapper of item.wrappers){wrapper.style.display=item.hidden?'none':'';wrapper.setAttribute('transform',`translate(0 ${item.shift})`);}
        if(!item.hidden){shown++;y+=item.height;}
      }
      controller.contentHeight=active?y-rows[0].y:s.tableViewport.contentHeight;
      s.tableViewport.body.y=0;
      controls.forEach(c=>{c.copy.textContent=c.label+': '+state[c.key];c.button.title=c.copy.textContent;c.button.classList.toggle('is-active',state[c.key]!==defaults[c.key]);});
      count.textContent=active?`Showing ${shown} ${shown===1?'result':'results'}`:countNode.text;
      empty.hidden=shown!==0;paginationLayer.style.visibility=active?'hidden':'';paginationLabel.hidden=!active;
      api.syncSelection();api.fit();
    }
    function position(el,b){Object.assign(el.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});}
    function layout(){
      let x=api.effectiveBounds(s,controls[0].node).x;
      controls.forEach(c=>{const b=api.effectiveBounds(s,c.node);c.button.style.width='auto';const width=Math.max(b.width,c.button.offsetWidth);c.bounds={...b,x,width};position(c.button,c.bounds);x+=width+8;});
      position(clear,api.effectiveBounds(s,clearNode));position(count,api.effectiveBounds(s,countNode));
      const body=api.effectiveBounds(s,s.tableViewport.body.node);position(empty,{x:body.x,y:body.y+40,width:body.width,height:40});
      const page=api.effectiveBounds(s,pagination);position(paginationLabel,{x:page.x+page.width-40,y:page.y,width:32,height:32});
      for(const n of s.root.nodes){const hot=s.hotspots.get(n.id),item=controller.nodeRow(n);if(hot&&item)hot.hidden=item.hidden;else if(hot&&(n.id===pagination.id||n.ancestors.includes(pagination.id)))hot.hidden=controller.active;}
      if(controller.menu){const b=controller.anchor.bounds,width=Math.max(220,b.width),max=Number.parseFloat(s.el.style.width);Object.assign(controller.menu.style,{left:Math.min(b.x,max-width-16)+'px',top:b.y+b.height+6+'px',width:width+'px'});}
    }
    const outside=event=>{if(controller.menu&&!layer.contains(event.target))close();};document.addEventListener('pointerdown',outside,true);
    controller.dispose=()=>document.removeEventListener('pointerdown',outside,true);
    apply();
  }
  window.SheetFilters={setup,reset(){Object.assign(state,defaults);}};
})();
