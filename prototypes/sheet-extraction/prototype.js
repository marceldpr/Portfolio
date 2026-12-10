/* Read-only Figma export runtime. No services, credentials, or external resources. */
(() => {
  'use strict';
  const data = window.FIGMA_PROTOTYPE_DATA;
  // The project-manual branch shares the original Sheets upload menu.
  for (const root of data.roots) for (const label of root.layers || []) {
    if (label.text !== 'Upload from project manual') continue;
    const item = root.nodes.find(n => n.id === label.parent);
    if (item) item.reactions.push({trigger:{type:'ON_CLICK'},actions:[{type:'OPEN_TASK_FLOW'}]});
  }
  const roots = new Map(data.roots.map(r => [r.id, r]));
  const inventory = new Map(data.inventory.map(i => [i.id, i]));
  const stage = document.getElementById('stage');
  const assets = new Map(), pending = new Map();
  const surfaces = [], history = [], events = [], failures = [];
  const fieldValues = new Map(), tradeValues = new Map(), sheetViews = new Map();
  let serial = 0, scale = 1, generation = 0, busy = false, testMode = false;
  const ns = 'http://www.w3.org/2000/svg';
  const parameters = new URLSearchParams(location.search);
  const config = { restart: false, fullscreen: false, hotspots: false, frameId: false,
    ...window.PROTOTYPE_CONFIG };
  if (parameters.get('debug') === '1') Object.keys(config).forEach(k => config[k] = true);
  for (const k of Object.keys(config)) if (parameters.has(k)) config[k] = parameters.get(k) === '1';
  const byNode = (root, id) => [...root.querySelectorAll('[data-node-id]')].find(e => e.dataset.nodeId === id);
  const rect = (b, origin = {x:0,y:0}) => ({x:b.x-origin.x,y:b.y-origin.y,width:b.width,height:b.height});
  const contains = (b,x,y) => x>=b.x && y>=b.y && x<b.x+b.width && y<b.y+b.height;
  const cssColor = p => !p ? 'none' : p.type === 'SOLID' ? `rgba(${Math.round(p.color.r*255)},${Math.round(p.color.g*255)},${Math.round(p.color.b*255)},${p.opacity ?? 1})` : null;
  const paint = list => (list || []).find(p => p.visible !== false && p.opacity !== 0);
  const signature = list => JSON.stringify((list||[]).map(({type,color,opacity,visible})=>({type,color,opacity,visible})));
  const ease = t => ({EASE_OUT:'cubic-bezier(0,0,0.58,1)',EASE_IN:'cubic-bezier(0.42,0,1,1)',EASE_IN_AND_OUT:'cubic-bezier(0.42,0,0.58,1)',LINEAR:'linear'}[t?.easing?.type] || 'linear');
  function report(error) {
    const message = String(error?.stack || error); failures.push(message); console.error(error);
    const box = document.getElementById('load-error'); box.textContent = 'Unable to load a local prototype asset. '+String(error.message || error); box.hidden = false;
  }
  window.registerFigmaAsset = (id, svg) => { assets.set(id,svg); pending.get(id)?.resolve(svg); pending.delete(id); };
  function load(id) {
    if (assets.has(id)) return Promise.resolve(assets.get(id));
    if (pending.has(id)) return pending.get(id).promise;
    let resolve, reject;
    const promise = new Promise((a,b)=>{resolve=a;reject=b;}); pending.set(id,{promise,resolve,reject});
    const script = document.createElement('script'); script.src = 'screens/'+id.replace(':','-')+'.js';
    script.onerror = () => { pending.delete(id); reject(Error('Missing '+script.src)); };
    document.head.append(script); return promise;
  }
  function parse(svgText) {
    const svg = new DOMParser().parseFromString(svgText,'image/svg+xml').documentElement;
    if (svg.localName !== 'svg') throw Error('Invalid SVG export');
    const prefix = 's'+(++serial)+'_'; const ids = new Map();
    for (const e of svg.querySelectorAll('[id]')) {
      const id=e.id; ids.set(id,prefix+id); e.dataset.svgId=id; e.id=prefix+id;
      // A few exported layer names contain UTF-8 bytes decoded as Latin-1.
      if(/[\u00c2\u00c3\u00e2]/.test(id)&&[...id].every(c=>c.charCodeAt(0)<256)){
        const decoded=new TextDecoder('utf-8',{fatal:false}).decode(Uint8Array.from(id,c=>c.charCodeAt(0)));
        if(!decoded.includes('\ufffd'))e.dataset.svgId=decoded;
      }
    }
    for (const e of [svg,...svg.querySelectorAll('*')]) for (const a of [...e.attributes]) {
      if (a.name==='id') continue;
      let v=a.value.replace(/url\(#([^)]*)\)/g,(_,id)=>`url(#${ids.get(id)||id})`);
      if ((a.localName==='href') && v.startsWith('#')) v='#'+(ids.get(v.slice(1))||v.slice(1));
      if (v!==a.value) e.setAttributeNS(a.namespaceURI,a.name,v);
    }
    return document.importNode(svg,true);
  }
  function graphics(e) {
    // Exported frames can wrap their own background in an anonymous clipping group.
    // Named descendants belong to separate Figma layers and keep their own paints.
    return [...e.children].flatMap(n => n.localName==='g'&&!n.dataset.svgId ? graphics(n) :
      ['path','rect','ellipse','circle','polygon','line','polyline','use'].includes(n.localName)&&!n.dataset.svgId ? [n] : []);
  }
  function elementBox(e,svg) {
    try {
      const b=e.getBBox(), m=svg.getCTM().inverse().multiply(e.getCTM());
      const p=new DOMPoint(b.x,b.y).matrixTransform(m),q=new DOMPoint(b.x+b.width,b.y+b.height).matrixTransform(m);
      return {x:Math.min(p.x,q.x),y:Math.min(p.y,q.y),width:Math.abs(q.x-p.x),height:Math.abs(q.y-p.y)};
    } catch { return null; }
  }
  function findLayer(surface,node) {
    const direct=byNode(surface.svg,node.id);
    const b=effectiveBounds(surface,{...node,bounds:node.bounds || node.absoluteBoundingBox});
    if (direct) {
      const q=elementBox(direct,surface.svg);
      if (!q || (q.x>=b.x-3 && q.y>=b.y-3 && q.x<b.x+b.width-.5 && q.y<b.y+b.height-.5)) return direct;
    }
    const candidates=[...surface.svg.querySelectorAll('[data-svg-id]')].filter(e=>e.dataset.svgId===node.name || e.dataset.svgId?.replace(/_\d+$/,'')===node.name);
    let found=null,best=Infinity;
    for (const e of candidates) {
      const q=elementBox(e,surface.svg); if (!q) continue;
      if(q.x+q.width<=b.x || q.x>=b.x+b.width || q.y+q.height<=b.y || q.y>=b.y+b.height)continue;
      const cost=Math.abs(q.x-b.x)+Math.abs(q.y-b.y)+Math.abs(q.width-b.width)*.25+Math.abs(q.height-b.height)*.25;
      if (cost<best) {best=cost;found=e;}
    }
    if (found && best < Math.max(32,b.width+b.height)) { found.dataset.nodeId=node.id; return found; }
    return null;
  }
  function fit() {
    const base=surfaces[0]?.root || roots.get(data.source.startNodeId);
    const limit=parameters.get('fit')==='scale-down'||parameters.get('responsive')==='0'?1:Infinity;
    scale=Math.min(limit,innerWidth/base.width,innerHeight/base.height);
    const fill=parameters.get('fit')!=='scale-down'&&!parameters.has('responsive');
    const width=fill?innerWidth/scale:base.width,height=fill?innerHeight/scale:base.height;
    Object.assign(stage.style,{width:width+'px',height:height+'px',transform:`scale(${scale})`,position:'absolute',left:fill?'0px':(innerWidth-width*scale)/2+'px',top:fill?'0px':(innerHeight-height*scale)/2+'px',background:'white'});
    for(const s of surfaces){
      if(s.windowLayout)layoutSheets(s,width,height);
      if(s.drawerLayout&&fill){
        const drawerWidth=s===surfaces[0]?width:width*1544/1728;
        layoutDrawer(s,drawerWidth,height);s.el.style.left=(width-drawerWidth)+'px';s.el.style.top='0px';
      }else if(s.overlayRightInset!==undefined){s.el.style.left=(width-s.root.width-s.overlayRightInset)+'px';s.el.style.top='0px';}
      layoutEditableFields(s);
      s.sheetFilters?.layout();
    }
    document.getElementById('frame-id').textContent=surfaces.at(-1)?.root.id || '';
  }
  function effectiveBounds(s,n) {
    const b=rect(s.boundsOverrides?.get(n.id)||n.bounds,s.root.absoluteBoundingBox);
    for(const pinned of s.pinned||[])if(n.id===pinned.id||n.ancestors?.includes(pinned.id)){b.x+=pinned.dx;b.y+=pinned.dy;}
    for (const scroll of s.scrolls) if (n.ancestors?.includes(scroll.node.id) && !scroll.fixedIds.some(id=>n.id===id||n.ancestors.includes(id))) {b.x-=scroll.x;b.y-=scroll.y;}
    const filtered=s.sheetFilters?.nodeRow(n);if(filtered)b.y+=filtered.shift;
    return b;
  }
  function unclipped(s,n,x,y) {
    if(s.sheetFilters?.isHidden(n))return false;
    const pinned=s.pinned?.find(v=>n.id===v.id||n.ancestors?.includes(v.id));
    for (const id of n.ancestors || []) {
      if(pinned&&id!==pinned.id&&!s.layerMap.get(id)?.ancestors?.includes(pinned.id))continue;
      const scroll=s.scrolls.find(v=>v.node.id===id);
      if (scroll && !contains(effectiveBounds(s,scroll.node),x,y)) return false;
      const ancestor=s.layerMap.get(id);
      if (ancestor?.clipsContent && !contains(effectiveBounds(s,ancestor),x,y)) return false;
    }
    return true;
  }
  function makeHotspots(s) {
    for (const n of s.root.nodes) {
      if (!n.visible || !n.reactions.length || n.id===s.root.id) continue;
      const b=effectiveBounds(s,n),button=document.createElement('button');
      button.className='hit-region'; button.dataset.nodeId=n.id;button.dataset.actionable=String(n.reactions.some(r=>r.actions.length));
      button.setAttribute('aria-label',n.name);button.tabIndex=n.reactions.some(r=>r.trigger?.type==='ON_CLICK'&&r.actions.length)?0:-1;
      Object.assign(button.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
      button.addEventListener('click',e=>{if(e.detail===0)trigger(s,n,'ON_CLICK').catch(report);});
      s.el.append(button);s.hotspots.set(n.id,button);
    }
  }
  function setupScrolling(s) {
    for (const n of s.root.nodes.filter(n=>n.visible && n.overflowDirection && n.overflowDirection!=='NONE')) {
      const layer=findLayer(s,n);if (!layer) continue;
      const metadata=s.layerMap.get(n.id),childIds=metadata?.children || [];
      const fixedIds=childIds.slice(childIds.length-(n.numberOfFixedChildren||0));
      const children=childIds.map(id=>s.layerMap.get(id)).filter(v=>v?.visible!==false && v?.bounds && !fixedIds.includes(v.id));
      const right=Math.max(n.bounds.x+n.bounds.width,...children.map(v=>v.bounds.x+v.bounds.width));
      const bottom=Math.max(n.bounds.y+n.bounds.height,...children.map(v=>v.bounds.y+v.bounds.height));
      const maxX=n.overflowDirection.includes('HORIZONTAL') || n.overflowDirection==='BOTH' ? right-n.bounds.x-n.bounds.width:0;
      const maxY=n.overflowDirection.includes('VERTICAL') || n.overflowDirection==='BOTH' ? bottom-n.bounds.y-n.bounds.height:0;
      if (maxX<.01 && maxY<.01) continue;
      const content=document.createElementNS(ns,'g');content.dataset.scrollContent=n.id;
      const fixedElements=new Set(fixedIds.map(id=>findLayer(s,s.layerMap.get(id))).filter(Boolean));
      // Keep the source clip and stationary background on the viewport group.
      for (const child of [...layer.children]) if (child.localName==='g' && !fixedElements.has(child)) content.append(child);
      if (!content.children.length) continue;
      layer.insertBefore(content,layer.firstChild);
      s.scrolls.push({node:n,layer,content,fixedIds,x:0,y:0,maxX,maxY});
    }
  }
  function pinSheetsTable(s) {
    // Requested web behavior: the page shell, table headings, and pagination stay
    // stationary. Only table records scroll; no wheel hand-off to the outer page.
    if(parameters.get('responsive')==='1')return;
    const body=s.scrolls.find(v=>v.node.name==='Frame 62959');
    const pagination=s.root.layers.find(n=>n.visible&&n.name==='Pagination'&&!n.id.startsWith('I'));
    const footer=pagination&&s.layerMap.get(pagination.parent);
    if(!body||!footer||!s.root.layers.some(n=>n.name==='Page content'))return;
    const footerLayer=findLayer(s,footer);if(!footerLayer)return;
    for(const scroll of [...s.scrolls])if(['Page content','Table rows'].includes(scroll.node.name)){
      scroll.content.replaceWith(...scroll.content.childNodes);
      s.scrolls.splice(s.scrolls.indexOf(scroll),1);
    }
    const footerY=s.root.height-24-footer.bounds.height;
    const bodyBounds=rect(body.node.bounds,s.root.absoluteBoundingBox);
    const height=Math.max(1,footerY-bodyBounds.y);
    body.maxY+=body.node.bounds.height-height;
    s.boundsOverrides.set(body.node.id,{...body.node.bounds,height});
    // Clip the moving rows in the viewport's local coordinate system.
    const clip=document.createElementNS(ns,'clipPath'),clipRect=document.createElementNS(ns,'rect');
    clip.id='table-viewport-'+(++serial);clip.setAttribute('clipPathUnits','userSpaceOnUse');
    const inverse=body.layer.getCTM().inverse().multiply(s.svg.getCTM());
    clipRect.setAttribute('x',bodyBounds.x);clipRect.setAttribute('y',bodyBounds.y);
    clipRect.setAttribute('width',bodyBounds.width);clipRect.setAttribute('height',height);
    clipRect.setAttribute('transform',`matrix(${inverse.a} ${inverse.b} ${inverse.c} ${inverse.d} ${inverse.e} ${inverse.f})`);
    clip.append(clipRect);s.svg.append(clip);body.layer.setAttribute('clip-path',`url(#${clip.id})`);
    // Reparent original footer artwork out of the source's clipping ancestors.
    const matrix=s.svg.getCTM().inverse().multiply(footerLayer.getCTM());
    const dy=footerY-(footer.bounds.y-s.root.absoluteBoundingBox.y);
    const fixed=document.createElementNS(ns,'g');fixed.dataset.fixedFooter=footer.id;
    fixed.setAttribute('transform',`translate(0 ${dy})`);
    footerLayer.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
    fixed.append(footerLayer);s.svg.append(fixed);s.pinned.push({id:footer.id,dx:0,dy});
    s.tableViewport={body,footer,footerLayer,fixed,clipRect,contentHeight:body.node.bounds.height+body.maxY-(body.node.bounds.height-height)};
  }
  function setupWindowLayout(s) {
    if(!s.tableViewport||parameters.get('responsive')==='1')return;
    const visible=n=>n.visible!==false&&n.ancestors.every(id=>s.layerMap.get(id)?.visible!==false);
    const named=name=>s.root.layers.find(n=>visible(n)&&n.name===name);
    const toast=s.root.layers.find(n=>visible(n)&&n.name==='Message'&&!n.ancestors.some(id=>s.layerMap.get(id)?.name==='Message'));
    if(toast){
      const layer=byNode(s.svg,toast.id)||findLayer(s,toast);
      // The source dismisses its message by placing it outside the frame.
      // A wider viewport must not reveal that off-canvas background and shadow.
      if(toast.bounds.x>=s.root.absoluteBoundingBox.x+s.root.width)layer?.setAttribute('display','none');
      else s.completionToast=layer;
    }
    const moves=[],stretches=[];
    function unclip(layer){for(let e=layer;e&&e!==s.svg;e=e.parentElement)if(e!==s.tableViewport.body.layer)e.removeAttribute('clip-path');}
    // Wrap artwork, rather than scaling text and icons. Bounds follow the same
    // translations so source interactions keep their exact visual alignment.
    function move(n,x=()=>0,y=0){
      if(!n)return;const layer=findLayer(s,n);if(!layer)return;
      unclip(layer);
      const wrapper=document.createElementNS(ns,'g');wrapper.dataset.windowLayout=n.id;
      layer.before(wrapper);wrapper.append(layer);moves.push({n,wrapper,x,y});
    }
    function stretch(n,extra){
      if(!n)return;const layer=findLayer(s,n);if(!layer)return;
      unclip(layer);
      const shapes=[...layer.querySelectorAll('path,rect,line')].filter(e=>!e.closest('defs,clipPath,mask')&&!e.dataset.requestedHover);
      const backgrounds=[];
      for(const e of shapes){
        const b=elementBox(e,s.svg);
        if(!b||Math.abs(b.width-n.bounds.width)>1||b.height>n.bounds.height+2)continue;
        // Only full-width fills/borders; never stretch outlined typography.
        if(e.closest('[data-layer-name]')?.dataset.layerName==='Table cell text')continue;
        const wrapper=document.createElementNS(ns,'g');e.before(wrapper);wrapper.append(e);
        const matrix=wrapper.getCTM().inverse().multiply(s.svg.getCTM());
        const origin=new DOMPoint(n.bounds.x-s.root.absoluteBoundingBox.x,0).matrixTransform(matrix);
        backgrounds.push({wrapper,x:origin.x});
      }
      stretches.push({n,extra,backgrounds});
    }
    const search=named('Search bar'),header=named('Header'),tabs=named('Tabs container'),filter=named('Filter & Header'),rows=named('Table rows'),columns=named('Columns');
    move(search,()=>0,-29);move(header,()=>0,-36);move(tabs,()=>0,-44);move(filter,()=>0,-52);move(rows,()=>0,-52);
    const menu=s.root.layers.find(n=>visible(n)&&n.name==='Menu'&&n.ancestors.includes(search.id));move(menu,e=>e);
    // The open-menu frame has no navigation action on Upload. Anchor its
    // visual instance in both states, independently of its reaction list.
    const upload=s.root.layers.find(n=>visible(n)&&n.type==='INSTANCE'&&n.name==='Button'&&n.ancestors.includes(header.id));move(upload,e=>e);
    // Keep the completion message right-aligned with Upload as the canvas grows.
    if(s.completionToast&&upload)move(toast,e=>e+upload.bounds.x+upload.bounds.width-toast.bounds.x-toast.bounds.width,-36);
    const dropdown=named('Dropdown Menu');
    // This menu already inherits the header's vertical spacing adjustment.
    move(dropdown,e=>e,dropdown?.ancestors.includes(header.id)?0:-36);
    const filters=named('Buttons');if(filters)move(s.layerMap.get(filters.children.at(-1)),e=>e);
    for(const n of s.root.layers.filter(n=>visible(n)&&n.name==='Button / Basic'&&n.ancestors.includes(filter.id)&&n.bounds.y>filters.bounds.y&&n.bounds.x>filters.bounds.x+900))move(n,e=>e);
    const pagination=s.layerMap.get(s.tableViewport.footer.children.find(id=>s.layerMap.get(id)?.name==='Pagination'));move(pagination,e=>e);
    const cols=s.root.layers.filter(n=>visible(n)&&n.name==='Column'&&n.ancestors.includes(columns.id)).sort((a,b)=>a.bounds.x-b.bounds.x);
    const tableHead=named('Frame 8');
    const heads=tableHead.children.map(id=>s.layerMap.get(id)).filter(visible).sort((a,b)=>a.bounds.x-b.bounds.x);
    const markupsIndex=heads.findIndex(h=>s.root.layers.some(n=>n.text==='Markups'&&n.ancestors.includes(h.id)));
    // Give the paired markup tags room without increasing the table's total
    // width. Uploaded by has enough spare padding to contribute 40 source px.
    const columnGrowth=(i,e)=>(i?e/(cols.length-1):0)+(markupsIndex<0?0:i===markupsIndex?40:i===cols.length-1?-40:0);
    // The final E-101 record has no exported Markups cell. Reuse the existing
    // Draft artwork inside that column so it follows its scrolling and resizing.
    const targetLabel=s.root.layers.find(n=>n.text==='Lighting plan and schedule');
    const targetRow=targetLabel&&s.webRows.find(row=>row.nodes.some(n=>targetLabel.ancestors.includes(n.id)));
    const markups=cols[markupsIndex];
    if(targetRow&&markups&&!targetRow.nodes.some(n=>n.ancestors.includes(markups.id))){
      const label=s.root.layers.find(n=>n.text==='Draft'&&n.ancestors.includes(markups.id));
      const tag=label&&s.layerMap.get(label.parent),tagLayer=tag&&findLayer(s,tag),column=findLayer(s,markups);
      if(tagLayer&&column){
        const clone=parse(`<svg xmlns="${ns}">${tagLayer.outerHTML}</svg>`).firstElementChild;
        for(const el of [clone,...clone.querySelectorAll('*')])for(const attr of [...el.attributes])if(attr.name.startsWith('data-'))el.removeAttribute(attr.name);
        const row=targetRow.nodes[0],tagBox=tagLayer.getBBox(),columnBox=column.getBBox();
        const wrapper=document.createElementNS(ns,'g');wrapper.dataset.addedDraft='E-101';wrapper.setAttribute('aria-label','Draft');wrapper.style.pointerEvents='none';
        wrapper.setAttribute('transform',`translate(${columnBox.x+16-tagBox.x} ${row.bounds.y-markups.bounds.y+(row.bounds.height-tag.bounds.height)/2-tagBox.y})`);
        wrapper.append(clone);column.append(wrapper);
      }
    }
    const inlineTagGroups=[];
    for(const [i,col] of cols.entries()){
      const offset=e=>cols.slice(0,i).reduce((sum,_,j)=>sum+columnGrowth(j,e),0),extra=e=>columnGrowth(i,e);
      move(col,offset);move(heads[i],offset);
      stretch(heads[i],e=>extra(e)+col.bounds.width-heads[i].bounds.width);
      for(const cell of s.webRows.flatMap(r=>r.nodes).filter(n=>n.ancestors.includes(col.id))){
        stretch(cell,extra);
        if(i!==markupsIndex)continue;
        const tags=s.root.layers.filter(n=>visible(n)&&n.name==='Tag / Status'&&n.ancestors.includes(cell.id)).sort((a,b)=>a.bounds.y-b.bounds.y);
        if(tags.length!==2)continue;
        const group=s.layerMap.get(tags[0].parent),gap=8,width=tags[0].bounds.width+gap+tags[1].bounds.width;
        move(group,()=>0,(cell.bounds.height-tags[0].bounds.height)/2-(group.bounds.y-cell.bounds.y));
        move(tags[1],()=>tags[0].bounds.width+gap,tags[0].bounds.y-tags[1].bounds.y);
        inlineTagGroups.push({node:group,width,height:tags[0].bounds.height});
      }
    }
    for(const n of s.root.layers.filter(n=>visible(n)&&n.name==='Divider Horizontal'&&(n.ancestors.includes(search.id)||n.ancestors.includes(tabs.id))))stretch(n,e=>e);
    stretch(s.tableViewport.footer,e=>e);
    // Clipping belongs to the record viewport. Old page clips cannot constrain
    // the extra width or hide the bottom rows after a window resize.
    const body=s.tableViewport.body;
    for(const id of body.node.ancestors){const n=s.layerMap.get(id),el=n&&findLayer(s,n);el?.removeAttribute('clip-path');}
    const background=document.createElementNS(ns,'g');background.dataset.windowBackground='';
    const panels=[[0,1728,'white'],[0,50,'#f0f0f0'],[50,271,'#f5f5f5']].map(([x,width,fill])=>{
      const r=document.createElementNS(ns,'rect');r.setAttribute('x',x);r.setAttribute('width',width);r.setAttribute('fill',fill);background.append(r);return r;
    });s.svg.prepend(background);
    const searchLayer=findLayer(s,search),filterId=searchLayer?.getAttribute('filter')?.match(/url\(#([^)]*)\)/)?.[1];
    const searchFilter=filterId&&s.svg.querySelector('[id="'+filterId+'"]');
    s.windowLayout={moves,stretches,panels,cols,heads,tableHead,columnGrowth,inlineTagGroups,searchFilter,searchFilterWidth:Number(searchFilter?.getAttribute('width')),baseOverrides:new Map(s.boundsOverrides)};
  }
  function layoutSheets(s,width,height){
    const l=s.windowLayout,extra=Math.max(0,width-s.root.width),origin=s.root.absoluteBoundingBox;
    s.boundsOverrides=new Map(l.baseOverrides);
    const override=(n,change)=>s.boundsOverrides.set(n.id,{...(s.boundsOverrides.get(n.id)||n.bounds),...change});
    for(const {n,wrapper,x,y}of l.moves){
      const dx=x(extra);wrapper.setAttribute('transform',`translate(${dx} ${y})`);
      for(const child of s.root.layers)if(child.id===n.id||child.ancestors.includes(n.id)){
        if(n.name==='Table rows'&&(child.id===s.tableViewport.footer.id||child.ancestors.includes(s.tableViewport.footer.id)))continue;
        const b=s.boundsOverrides.get(child.id)||child.bounds;override(child,{x:b.x+dx,y:b.y+y});
      }
    }
    for(const {n,extra:grow,backgrounds}of l.stretches){
      const dw=grow(extra);override(n,{width:n.bounds.width+dw});
      for(const {wrapper,x}of backgrounds)wrapper.setAttribute('transform',`translate(${x} 0) scale(${(n.bounds.width+dw)/n.bounds.width} 1) translate(${-x} 0)`);
    }
    const {body,footer,fixed,clipRect,contentHeight}=s.tableViewport;
    const footerY=height-24-footer.bounds.height,bodyY=body.node.bounds.y-origin.y-52,bodyHeight=Math.max(1,footerY-bodyY);
    override(body.node,{y:origin.y+bodyY,width:body.node.bounds.width+extra,height:bodyHeight});
    override(l.tableHead,{width:body.node.bounds.width+extra});
    const columnParents=new Set(l.cols.flatMap(n=>n.ancestors.slice(0,n.ancestors.indexOf(body.node.id))));
    for(const id of columnParents){const n=s.layerMap.get(id);if(n)override(n,{width:n.bounds.width+extra});}
    l.cols.forEach((n,i)=>override(n,{width:n.bounds.width+l.columnGrowth(i,extra)}));
    for(const {node,width,height}of l.inlineTagGroups)override(node,{width,height});
    // Broaden hit-test clipping ancestors without moving their artwork.
    for(const id of body.node.ancestors){const n=s.layerMap.get(id);if(n)override(n,{width:n.bounds.width+extra,height:Math.max(n.bounds.height,height-(n.bounds.y-origin.y))});}
    for(const n of s.root.layers)if(n.name==='Page content')override(n,{y:origin.y+64,height:height-64});else if(n.name==='Table'&&n.children.includes(l.tableHead.parent))override(n,{y:origin.y+245,height:height-245});
    const dy=footerY-(footer.bounds.y-origin.y);s.pinned[0].dy=dy;fixed.setAttribute('transform',`translate(0 ${dy})`);
    clipRect.setAttribute('width',body.node.bounds.width+extra);clipRect.setAttribute('height',bodyHeight);
    body.maxY=Math.max(0,(s.sheetFilters?.contentHeight??contentHeight)-bodyHeight);body.y=Math.min(body.y,body.maxY);body.content.setAttribute('transform',`translate(${-body.x} ${-body.y})`);
    s.svg.setAttribute('width',width);s.svg.setAttribute('height',height);s.svg.setAttribute('viewBox',`0 0 ${width} ${height}`);
    Object.assign(s.el.style,{width:width+'px',height:height+'px'});
    l.panels.forEach(r=>r.setAttribute('height',height));l.panels[0].setAttribute('width',width);
    l.searchFilter?.setAttribute('width',l.searchFilterWidth+extra);
    // Full-width hover and selection fills use the same width as the columns.
    for(const row of s.webRows)for(const n of row.nodes){
      const layer=byNode(s.svg,n.id),bg=layer?.querySelector('[data-requested-hover]');
      if(bg)bg.setAttribute('width',(s.boundsOverrides.get(n.id)||n.bounds).width);
    }
    for(const n of s.root.nodes){const e=s.hotspots.get(n.id);if(e){const b=effectiveBounds(s,n);Object.assign(e.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});}}
    paintRequestedHover(s);
  }
  function fixSheetCodeColor(s){
    for(const n of s.root.layers.filter(n=>n.type==='TEXT'&&/^[A-Z]-\d{3}$/.test(n.text||''))){
      const layer=findLayer(s,n);if(!layer)continue;
      for(const shape of [layer,...layer.querySelectorAll('path,text,tspan')])if(['white','#fff','#ffffff'].includes((shape.getAttribute('fill')||'').toLowerCase())){shape.setAttribute('fill','#000');shape.removeAttribute('fill-opacity');}
    }
  }
  function setupDrawerLayout(s){
    const drawer=s.root.layers.find(n=>n.name==='Drawer'&&n.parent===s.root.id);
    if(!drawer||drawer.bounds.width!==s.root.width||parameters.get('responsive')==='1')return;
    // The SVG viewport now provides the outer clip at the responsive size.
    byNode(s.svg,s.root.id)?.removeAttribute('clip-path');
    const children=drawer.children.map(id=>s.layerMap.get(id)),heads=children.filter(n=>n.name==='Head');
    const footer=heads.at(-1),divider=children.find(n=>n.name==='Divider Horizontal'),moves=[],stretches=[];
    const move=(n,dx,dy)=>{
      if(!n)return;const layer=findLayer(s,n);if(!layer)return;
      const wrapper=document.createElementNS(ns,'g');layer.before(wrapper);wrapper.append(layer);moves.push({n,wrapper,dx,dy});
    };
    move(footer,0,1);move(divider,0,1);
    const rightButtons=s.root.layers.find(n=>n.name==='Buttons'&&n.ancestors.includes(footer.id)&&Math.abs(n.bounds.x+n.bounds.width-(s.root.absoluteBoundingBox.x+s.root.width-24))<1);
    move(rightButtons,1,0);
    // Resize only shell artwork; the original control and content geometry stays
    // uniformly scaled. The wider drawer adds room to the white content area.
    for(const n of [...heads,divider].filter(Boolean)){
      const layer=findLayer(s,n);if(!layer)continue;
      for(const shape of layer.querySelectorAll('path,rect,line')){
        if(shape.closest('mask,clipPath,defs'))continue;
        const b=elementBox(shape,s.svg);if(!b||Math.abs(b.width-s.root.width)>1)continue;
        const wrapper=document.createElementNS(ns,'g');shape.before(wrapper);wrapper.append(shape);
        const m=wrapper.getCTM().inverse().multiply(s.svg.getCTM()),p=new DOMPoint(0,0).matrixTransform(m);
        stretches.push({wrapper,x:p.x,width:s.root.width});
      }
    }
    const background=document.createElementNS(ns,'rect');background.setAttribute('fill','white');s.svg.prepend(background);
    const line=document.createElementNS(ns,'rect');line.setAttribute('fill','#d9d9d9');line.setAttribute('height','1');s.svg.append(line);
    const vertical=s.root.layers.find(n=>n.name==='Divider Vertical'&&n.ancestors.includes(drawer.id));
    const verticalExtension=document.createElementNS(ns,'rect');verticalExtension.setAttribute('fill','#d9d9d9');verticalExtension.setAttribute('width','1');s.svg.append(verticalExtension);
    const modal=s.root.layers.find(n=>n.name==='Modal / Basic'&&n.visible);move(modal,.5,.5);
    const overlay=s.root.layers.find(n=>n.name==='Modal / With Overlay'&&n.visible),overlayFills=[];
    if(overlay){const layer=findLayer(s,overlay);for(const shape of layer?.querySelectorAll('path,rect')||[]){if(shape.closest('mask,clipPath,defs'))continue;const b=elementBox(shape,s.svg);if(b&&b.width>=s.root.width&&b.height>=s.root.height-1){const wrapper=document.createElementNS(ns,'g');shape.before(wrapper);wrapper.append(shape);const m=wrapper.getCTM().inverse().multiply(s.svg.getCTM()),p=new DOMPoint(b.x,b.y).matrixTransform(m);overlayFills.push({wrapper,x:p.x,y:p.y,width:b.width,height:b.height});}}}
    s.drawerLayout={drawer,footer,heads,divider,vertical,moves,stretches,background,line,verticalExtension,overlayFills};
  }
  function layoutDrawer(s,width,height){
    const l=s.drawerLayout,dw=width-s.root.width,dh=height-s.root.height,origin=s.root.absoluteBoundingBox;
    s.boundsOverrides.clear();
    for(const {n,wrapper,dx,dy}of l.moves){
      wrapper.setAttribute('transform',`translate(${dw*dx} ${dh*dy})`);
      for(const child of s.root.layers)if(child.id===n.id||child.ancestors.includes(n.id)){const b=s.boundsOverrides.get(child.id)||child.bounds;s.boundsOverrides.set(child.id,{...b,x:b.x+dw*dx,y:b.y+dh*dy});}
    }
    for(const n of s.root.layers)if(n.id===s.root.id||n.id===l.drawer.id||n.bounds.width>=s.root.width-48){const b=s.boundsOverrides.get(n.id)||n.bounds;s.boundsOverrides.set(n.id,{...b,width:b.width+dw,height:n.id===s.root.id||n.id===l.drawer.id?height:b.height});}
    for(const {wrapper,x,width:original}of l.stretches)wrapper.setAttribute('transform',`translate(${x} 0) scale(${(original+dw)/original} 1) translate(${-x} 0)`);
    for(const {wrapper,x,y,width:w,height:h}of l.overlayFills)wrapper.setAttribute('transform',`translate(${x} ${y}) scale(${(w+dw)/w} ${(h+dh)/h}) translate(${-x} ${-y})`);
    l.background.setAttribute('width',width);l.background.setAttribute('height',height);
    l.line.setAttribute('x',s.root.width);l.line.setAttribute('y',55);l.line.setAttribute('width',Math.max(0,dw));
    l.verticalExtension.setAttribute('x',(l.vertical?.bounds.x||origin.x)-origin.x+8);l.verticalExtension.setAttribute('y',s.root.height-65);l.verticalExtension.setAttribute('height',l.vertical?Math.max(0,dh):0);
    s.svg.setAttribute('width',width);s.svg.setAttribute('height',height);s.svg.setAttribute('viewBox',`0 0 ${width} ${height}`);Object.assign(s.el.style,{width:width+'px',height:height+'px'});
    for(const n of s.root.nodes){const e=s.hotspots.get(n.id);if(e){const b=effectiveBounds(s,n);Object.assign(e.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});}}
    paintRequestedHover(s);
  }
  function setupRequestedHovers(s) {
    // User-requested additions, separate from the extracted Figma reactions.
    const cells=s.root.layers.filter(n=>n.visible&&n.ancestors.every(id=>s.layerMap.get(id)?.visible!==false)&&['Table / Table cell','Table / Table Item / Row Control'].includes(n.name));
    const groups=new Map();
    for(const n of cells){
      const table=n.ancestors.find(id=>['Table','Table rows'].includes(s.layerMap.get(id)?.name))||s.root.id;
      const key=table+':'+n.bounds.y+':'+n.bounds.height;
      if(!groups.has(key))groups.set(key,{key:'row-'+groups.size,nodes:[]});groups.get(key).nodes.push(n);
    }
    s.webRows=[...groups.values()];s.webRail=s.root.layers.filter(n=>n.visible&&n.name==='Menu / Menu Item / Inline / Navigation Item'&&n.bounds.width===42);
    // Resolve repeated exported cell names before inserting any backgrounds:
    // added geometry must never influence which source row a layer belongs to.
    const cellLayers=new Map(cells.map(n=>[n.id,findLayer(s,n)]));
    for(const row of s.webRows)row.hoverColor=row.nodes.some(n=>graphics(cellLayers.get(n.id)||s.svg).some(e=>e.getAttribute('fill')?.toLowerCase()==='#fff2f0'))?'#faedeb':'#fafafa';
    for(const row of s.webRows)row.checkbox=s.root.nodes.find(n=>n.name==='Checkbox'&&row.nodes.some(cell=>n.ancestors.includes(cell.id)));
    s.webHeader=s.root.nodes.find(n=>n.name==='Checkbox'&&n.ancestors.some(id=>s.layerMap.get(id)?.name==='Table / Table Item / Header Control'));
    function background(n,key,fill,radius){
      const layer=cellLayers.get(n.id)||findLayer(s,n);if(!layer)return;
      const b=effectiveBounds(s,n),m=layer.getCTM().inverse().multiply(s.svg.getCTM());
      const rect=document.createElementNS(ns,'rect');rect.dataset.requestedHover=key;
      for(const [k,v]of Object.entries({...b,rx:radius,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))rect.setAttribute(k,v);
      rect.style.fill=fill;rect.style.opacity='0';rect.style.pointerEvents='none';
      // Keep text, icons, cell borders, and images above the hover background.
      // An opaque source cell background may precede those contents.
      const ownBackground=graphics(layer).find(e=>{
        const q=elementBox(e,s.svg),f=e.getAttribute('fill');
        return q&&f&&f!=='none'&&!e.hasAttribute('mask')&&q.width>=b.width-.5&&q.height>=b.height-.5;
      });
      if(ownBackground&&ownBackground.parentElement===layer){
        ownBackground.after(rect);
      }else layer.prepend(rect);
      rect.dataset.baseHover=rect.style.fill;
    }
    for(const row of s.webRows)for(const n of row.nodes)background(n,row.key,row.hoverColor,0);
    for(const n of s.webRail)background(n,'rail-'+n.id,'rgba(0,0,0,0.06)',8);
  }
  function paintRequestedHover(s) {
    const p=s.webPointer;
    const inside=n=>p&&contains(effectiveBounds(s,n),p.x,p.y)&&unclipped(s,n,p.x,p.y);
    const row=s.webRows?.find(row=>row.nodes.some(inside));
    const rail=s.webRail?.find(inside);
    const active=new Set([row?.key,rail&&'rail-'+rail.id]);
    for(const rect of s.svg.querySelectorAll('[data-requested-hover]')){
      const selectedRow=s.webRows.find(r=>r.key===rect.dataset.requestedHover);
      const checkbox=selectedRow?.checkbox;
      const state=checkbox&&s.states.get(checkbox.id);
      const component=checkbox&&data.components[state?.target||checkbox.mainComponentId];
      const selected=component?.nodes[0]?.variantProperties?.Status==='Active';
      const hovered=active.has(rect.dataset.requestedHover);
      const issue=selectedRow&&s.reviewFeedback?.activeRow===selectedRow.key;
      if(selectedRow)rect.style.fill=issue?'#f8d5cf':selected?(hovered?'#bae0ff':'#e6f4ff'):rect.dataset.baseHover;
      const value=hovered||selected||issue?'1':'0';
      if(rect.style.opacity!==value)rect.style.opacity=value;
    }
    for(const border of s.svg.querySelectorAll('[data-issue-border]'))border.style.display=border.dataset.issueBorder===s.reviewFeedback?.activeRow?'':'none';
    s.webHoveredRow=row?.key||null;s.webHoveredRail=rail?.id||null;
    paintTableActions(s);
    s.sheetFilters?.paintSelection();
    if(s.webHeader){
      const selectable=s.webRows.filter(r=>r.checkbox&&!r.filterHidden),selected=selectable.filter(r=>checkboxSelected(s,r.checkbox)).length;
      const partial=selected>0&&selected<selectable.length,layer=findLayer(s,s.webHeader);
      let mark=layer?.querySelector('[data-partial-selection]');
      if(partial&&layer){
        if(!mark){mark=document.createElementNS(ns,'g');mark.dataset.partialSelection='';layer.append(mark);}
        const b=effectiveBounds(s,s.webHeader),m=layer.getCTM().inverse().multiply(s.svg.getCTM());
        mark.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);mark.replaceChildren();
        const side=Math.min(b.width,b.height),x=b.x+(b.width-side)/2,y=b.y+(b.height-side)/2;
        for(const attrs of [{x,y,width:side,height:side,rx:4,fill:'#4646e9'},{x:x+side*.25,y:y+side/2-1,width:side*.5,height:2,fill:'white'}]){
          const shape=document.createElementNS(ns,'rect');for(const [k,v]of Object.entries(attrs))shape.setAttribute(k,v);mark.append(shape);
        }
      }else mark?.remove();
    }
  }
  function checkboxSelected(s,n){return data.components[s.states.get(n.id)?.target||n.mainComponentId]?.nodes[0]?.variantProperties?.Status==='Active';}
  function setupTableActions(s){
    s.tableActions=[];
    if(!s.webRows.some(row=>row.checkbox&&!row.filterHidden))return;
    const labels=s.root.layers.filter(n=>n.visible&&/^(Export|Edit|Delete|Edit area for .* extraction)$/.test(n.text||''));
    for(const label of labels){
      const node=label.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Button / Basic');
      if(!node||s.tableActions.some(a=>a.node.id===node.id))continue;
      const layer=findLayer(s,node);if(!layer)continue;
      const shapes=[...layer.querySelectorAll('[fill],[stroke]')].filter(e=>!e.closest('defs,mask,clipPath'));
      if(!shapes.some(e=>e.getAttribute('fill-opacity')==='0.25'))continue;
      const paints=shapes.map(e=>({e,attrs:Object.fromEntries(['fill','stroke','fill-opacity','stroke-opacity'].map(a=>[a,e.getAttribute(a)])),background:graphics(layer).includes(e)}));
      let button=s.hotspots.get(node.id);
      if(!button){button=document.createElement('button');button.className='hit-region';button.dataset.nodeId=node.id;button.setAttribute('aria-label',label.text);s.el.append(button);s.hotspots.set(node.id,button);}
      const action={node,paints,button,enabled:false};s.tableActions.push(action);
      button.addEventListener('focus',()=>paintTableActions(s));button.addEventListener('blur',()=>paintTableActions(s));
    }
    paintTableActions(s);
  }
  function paintTableActions(s){
    const enabled=s.webRows?.some(row=>!row.filterHidden&&row.checkbox&&checkboxSelected(s,row.checkbox));
    for(const action of s.tableActions||[]){
      const {node,paints,button}=action,b=effectiveBounds(s,node);
      const hovered=enabled&&((s.webPointer&&contains(b,s.webPointer.x,s.webPointer.y))||document.activeElement===button);
      action.enabled=!!enabled;button.disabled=!enabled;button.tabIndex=enabled?0:-1;button.setAttribute('aria-disabled',String(!enabled));button.dataset.actionable=String(!!enabled);
      Object.assign(button.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
      for(const {e,attrs,background}of paints){
        for(const [a,v]of Object.entries(attrs))if(v===null)e.removeAttribute(a);else e.setAttribute(a,v);
        if(!enabled)continue;
        if(background){
          if(e.hasAttribute('mask'))e.setAttribute('fill',hovered?'#5C5C5C':'#D9D9D9');
          else if(attrs.fill&&attrs.fill!=='none'){e.setAttribute('fill','white');e.removeAttribute('fill-opacity');}
          if(attrs.stroke)e.setAttribute('stroke',hovered?'#5C5C5C':'#D9D9D9');
        }else if(attrs.fill&&attrs.fill!=='none'){e.setAttribute('fill',hovered?'#5C5C5C':'#000');e.setAttribute('fill-opacity',hovered?'1':'0.88');}
      }
    }
  }
  function checkboxVariant(n,active){return n.mainComponentId==='17991:32192'?(active?'17991:32171':'17991:32192'):(active?'17991:23878':'17991:23899');}
  function scrollBy(s,scroll,dx,dy) {
    const x=Math.max(0,Math.min(scroll.maxX,scroll.x+dx));const y=Math.max(0,Math.min(scroll.maxY,scroll.y+dy));
    if (x===scroll.x&&y===scroll.y) return false;
    scroll.x=x;scroll.y=y;scroll.content.setAttribute('transform',`translate(${-x} ${-y})`);
    for (const n of s.root.nodes) {const e=s.hotspots.get(n.id);if(e){const b=effectiveBounds(s,n);e.style.left=b.x+'px';e.style.top=b.y+'px';}}
    paintRequestedHover(s);
    layoutTradeSelects(s);
    return true;
  }
  function pointerPosition(s,e) {const b=s.el.getBoundingClientRect();return {x:(e.clientX-b.left)/scale,y:(e.clientY-b.top)/scale};}
  function hit(s,p,unrestricted=false) {
    if(s.completedNumberSelection&&contains(s.completedNumberSelection,p.x,p.y))return [];
    if(s.reviewFeedback?.missing===0&&s.issueNavigation?.some(a=>contains(effectiveBounds(s,a.node),p.x,p.y)))return [];
    const nodes=[...s.root.nodes,...s.dynamicNodes];
    return nodes.filter(n=>n.visible && !s.sheetFilters?.isHidden(n) && n.reactions.length && n.id!==s.root.id && contains(effectiveBounds(s,n),p.x,p.y)&&(unrestricted||unclipped(s,n,p.x,p.y))).sort((a,b)=>(b.ancestors?.length||0)-(a.ancestors?.length||0)||nodes.indexOf(b)-nodes.indexOf(a));
  }
  function choose(s,p,type) {return hit(s,p).find(n=>getReactions(s,n).some(r=>r.trigger?.type===type&&r.actions.length));}
  function setupCompletedNumberSelection(s){
    if(!['17991:35367','17991:35588','18522:31979'].includes(s.root.id))return;
    const prior=roots.get('17991:34473');
    const priorImage=prior.layers.find(n=>n.id==='17991:34517').bounds;
    const priorSelection=prior.layers.find(n=>n.id==='17991:34518').bounds;
    const drawing=s.root.layers.find(n=>n.name==='Screenshot 2026-04-02 at 11.06.44 1');
    const layer=drawing&&findLayer(s,drawing);if(!layer)return;
    const image=effectiveBounds(s,drawing),sx=image.width/priorImage.width,sy=image.height/priorImage.height;
    const selected=sheetViews.get('number')?.rectangle;
    const b=selected?{x:image.x+selected.x*image.width,y:image.y+selected.y*image.height,width:selected.width*image.width,height:selected.height*image.height}:{x:image.x+(priorSelection.x-priorImage.x)*sx,y:image.y+(priorSelection.y-priorImage.y)*sy,width:priorSelection.width*sx,height:priorSelection.height*sy};
    const rectangle=document.createElementNS(ns,'rect');rectangle.dataset.completedNumberSelection='';
    const m=layer.parentElement.getCTM().inverse().multiply(s.svg.getCTM());
    for(const [key,value]of Object.entries({...b,fill:'#6ABE39','fill-opacity':.2,stroke:'#52C41A','stroke-width':1,'stroke-dasharray':'2 2',transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))rectangle.setAttribute(key,value);
    rectangle.style.pointerEvents='none';layer.after(rectangle);
    // This completed number area stays visible but cannot start a title selection.
    s.completedNumberSelection=b;
  }
  function setupSheetZoom(s){
    const number=['18522:32165','17991:34473'].includes(s.root.id),title=['17991:35588','18522:31979'].includes(s.root.id);
    if(!number&&!title)return;
    const drawing=s.root.layers.find(n=>n.name==='Screenshot 2026-04-02 at 11.06.44 1'),layer=findLayer(s,drawing),parent=layer?.parentElement;
    if(!parent)return;
    const key=number?'number':'title',state=sheetViews.get(key)||{zoom:1,x:0,y:0,mode:'draw'};sheetViews.set(key,state);
    // Replace the exported example rectangles with the user's actual selection.
    for(const id of ['17991:34518','17991:46614','18522:32163','18522:32024']){const example=s.layerMap.get(id);if(example)findLayer(s,example)?.setAttribute('visibility','hidden');}
    const clip=document.createElementNS(ns,'clipPath'),clipRect=document.createElementNS(ns,'rect'),viewport=document.createElementNS(ns,'g'),content=document.createElementNS(ns,'g');
    clip.id='sheet-clip-'+(++serial);clip.setAttribute('clipPathUnits','userSpaceOnUse');clip.append(clipRect);s.svg.append(clip);viewport.setAttribute('clip-path',`url(#${clip.id})`);
    for(const child of [...parent.children])if(!['defs','mask','clipPath'].includes(child.localName))content.append(child);
    viewport.append(content);parent.append(viewport);
    const rectangle=document.createElementNS(ns,'rect');rectangle.dataset.drawnSelection='';
    for(const [name,value]of Object.entries({fill:title?'#1677FF':'#6ABE39','fill-opacity':.2,stroke:title?'#1677FF':'#52C41A','stroke-width':1,'stroke-dasharray':'2 2','vector-effect':'non-scaling-stroke'}))rectangle.setAttribute(name,value);
    rectangle.style.pointerEvents='none';content.append(rectangle);
    const surface=document.createElement('div');surface.className='sheet-viewport';surface.tabIndex=0;surface.setAttribute('role','region');surface.setAttribute('aria-label','Sheet viewer. Pinch to zoom; scroll to pan.');
    const controls=document.createElement('div');controls.className='sheet-zoom-controls';controls.setAttribute('role','group');controls.setAttribute('aria-label','Sheet zoom');
    const out=document.createElement('button'),value=document.createElement('span'),into=document.createElement('button'),fitButton=document.createElement('button');
    for(const [button,label,text]of [[out,'Zoom out','−'],[into,'Zoom in','+'],[fitButton,'Fit sheet','Fit']]){button.type='button';button.setAttribute('aria-label',label);button.title=label;button.textContent=text;}
    value.setAttribute('aria-live','polite');controls.append(out,value,into,fitButton);surface.append(controls);s.el.append(surface);
    const tools=[];let drag=null,draft=null,confirm;
    const bounds=()=>effectiveBounds(s,drawing);
    const clamp=()=>{const b=bounds();state.x=state.zoom<1?b.width*(1-state.zoom)/2:Math.min(0,Math.max(b.width*(1-state.zoom),state.x));state.y=state.zoom<1?b.height*(1-state.zoom)/2:Math.min(0,Math.max(b.height*(1-state.zoom),state.y));};
    const render=()=>{
      clamp();const b=bounds(),m=parent.getCTM().inverse().multiply(s.svg.getCTM()),t=m.translate(b.x+state.x,b.y+state.y).scale(state.zoom).translate(-b.x,-b.y).multiply(m.inverse());
      content.setAttribute('transform',`matrix(${t.a} ${t.b} ${t.c} ${t.d} ${t.e} ${t.f})`);
      const selection=draft||state.rectangle;rectangle.style.display=selection?'':'none';
      if(selection)for(const [name,value]of Object.entries({x:b.x+selection.x*b.width,y:b.y+selection.y*b.height,width:selection.width*b.width,height:selection.height*b.height,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))rectangle.setAttribute(name,value);
      if(confirm)confirm.disabled=!state.rectangle||!!drag;
      value.textContent=Math.round(state.zoom*100)+'%';out.disabled=state.zoom<=.5;into.disabled=state.zoom>=4;
      surface.style.cursor=state.mode==='move'?'grab':'crosshair';
      for(const {button,label}of tools)if(label!=='Reset')button.setAttribute('aria-pressed',String(state.mode===label.toLowerCase()));
    };
    const zoom=(factor,point)=>{const b=bounds(),p=point||{x:b.x+b.width/2,y:b.y+b.height/2},next=Math.max(.5,Math.min(4,state.zoom*factor)),ratio=next/state.zoom;state.x=p.x-b.x-(p.x-b.x-state.x)*ratio;state.y=p.y-b.y-(p.y-b.y-state.y)*ratio;state.zoom=next;render();};
    const reset=()=>{state.zoom=1;state.x=state.y=0;render();};
    out.onclick=()=>zoom(1/1.25);into.onclick=()=>zoom(1.25);fitButton.onclick=reset;
    for(const type of ['pointerdown','pointermove','pointerup','click','dblclick','keydown','keyup','wheel'])controls.addEventListener(type,e=>e.stopPropagation());
    surface.addEventListener('wheel',e=>{
      e.preventDefault();e.stopPropagation();
      if(drag)return;
      const unit=e.deltaMode===1?16:e.deltaMode===2?surface.clientHeight:1;
      // Chromium reports trackpad pinches as wheel events with Ctrl pressed.
      if(e.ctrlKey){zoom(Math.exp(-Math.max(-200,Math.min(200,e.deltaY*unit))*.003),pointerPosition(s,e));return;}
      state.x-=(e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX)*unit/scale;
      state.y-=(e.shiftKey&&!e.deltaX?0:e.deltaY)*unit/scale;
      render();
    },{passive:false});
    const sheetPoint=e=>{const b=bounds(),p=pointerPosition(s,e);return{x:(p.x-b.x-state.x)/state.zoom/b.width,y:(p.y-b.y-state.y)/state.zoom/b.height};};
    const updateDraft=e=>{const p=sheetPoint(e),x=Math.max(0,Math.min(1,p.x)),y=Math.max(0,Math.min(1,p.y));draft={x:Math.min(drag.start.x,x),y:Math.min(drag.start.y,y),width:Math.abs(x-drag.start.x),height:Math.abs(y-drag.start.y)};};
    surface.addEventListener('pointerdown',e=>{
      e.stopPropagation();if(busy||e.button!==0||drag)return;e.preventDefault();surface.focus({preventScroll:true});
      const start=sheetPoint(e),b=bounds();if(state.mode==='draw'&&(start.x<0||start.x>1||start.y<0||start.y>1||s.completedNumberSelection&&contains(s.completedNumberSelection,b.x+start.x*b.width,b.y+start.y*b.height)))return;
      drag={id:e.pointerId,mode:state.mode,start,x:e.clientX,y:e.clientY,panX:state.x,panY:state.y};
      if(drag.mode==='draw')updateDraft(e);surface.setPointerCapture(e.pointerId);render();
    });
    surface.addEventListener('pointermove',e=>{e.stopPropagation();if(!drag||drag.id!==e.pointerId)return;if(drag.mode==='draw')updateDraft(e);else{state.x=drag.panX+(e.clientX-drag.x)/scale;state.y=drag.panY+(e.clientY-drag.y)/scale;}render();if(drag.mode==='move')surface.style.cursor='grabbing';});
    const end=(e,cancel=false)=>{
      e.stopPropagation();if(!drag||drag.id!==e.pointerId)return;let accepted=false;
      if(drag.mode==='draw'&&!cancel){updateDraft(e);const b=bounds();accepted=draft.width*b.width*state.zoom*scale>=4&&draft.height*b.height*state.zoom*scale>=4;if(accepted)state.rectangle={...draft};}
      drag=null;draft=null;if(surface.hasPointerCapture(e.pointerId))surface.releasePointerCapture(e.pointerId);render();
      const selected=number?'17991:34473':'18522:31979';if(accepted&&s.root.id!==selected)navigate(selected,null,'SWAP').catch(report);
    };
    surface.addEventListener('pointerup',e=>end(e));surface.addEventListener('pointercancel',e=>end(e,true));surface.addEventListener('lostpointercapture',e=>end(e,true));
    surface.addEventListener('click',e=>e.stopPropagation());
    surface.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'&&drag){end({pointerId:drag.id,stopPropagation(){}},true);return;}if(drag)return;if(['+','=','-','0','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))e.preventDefault();if(e.key==='+'||e.key==='=')zoom(1.25);else if(e.key==='-')zoom(1/1.25);else if(e.key==='0')reset();else if(e.key.startsWith('Arrow')){state.x+=e.key==='ArrowLeft'?40:e.key==='ArrowRight'?-40:0;state.y+=e.key==='ArrowUp'?40:e.key==='ArrowDown'?-40:0;render();}});
    for(const label of ['Move','Draw','Reset']){
      const text=s.root.layers.find(n=>n.text===label),node=text?.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Button / Basic');if(!node)continue;
      const button=document.createElement('button');button.type='button';button.className='sheet-tool';button.setAttribute('aria-label',label);button.textContent=(label==='Move'?'✥':label==='Draw'?'+':'↻')+'  '+label;
      const original=findLayer(s,node);if(original)original.style.visibility='hidden';
      for(const type of ['pointerdown','pointermove','pointerup','dblclick'])button.addEventListener(type,e=>e.stopPropagation());
      button.addEventListener('click',e=>{e.stopPropagation();if(label==='Reset')state.rectangle=null;else state.mode=label.toLowerCase();render();});
      s.formButtons.push({node,button});tools.push({button,label});s.el.append(button);
    }
    const confirmText=s.root.layers.find(n=>n.text==='Confirm'),confirmNode=confirmText?.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Button / Basic');
    if(confirmNode){
      confirm=document.createElement('button');confirm.className='prototype-continue';confirm.textContent='Confirm';findLayer(s,confirmNode)?.setAttribute('visibility','hidden');
      const hotspot=s.hotspots.get(confirmNode.id);if(hotspot)hotspot.tabIndex=-1;
      confirm.addEventListener('click',e=>{e.stopPropagation();if(!busy&&state.rectangle)navigate(number?'17991:34688':'17991:36017',null,'NAVIGATE').catch(report);});
      s.formButtons.push({node:confirmNode,button:confirm});s.el.append(confirm);
    }
    const layout=()=>{const b=bounds(),m=parent.getCTM().inverse().multiply(s.svg.getCTM());for(const [k,v]of Object.entries({...b,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))clipRect.setAttribute(k,v);Object.assign(surface.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});render();};
    s.sheetZoom={state,surface,content,layout};layout();layoutEditableFields(s);
  }
  function setupAnimatedHelp(s){
    for(const [id,file]of [['18520:31572','sheet-number-tutorial.gif'],['18522:31932','sheet-title-tutorial.gif']]){
      const still=byNode(s.svg,id);if(!still)continue;
      const image=document.createElementNS(ns,'image');
      for(const attribute of still.attributes)if(attribute.name!=='fill')image.setAttribute(attribute.name,attribute.value);
      image.setAttribute('href','assets/'+file);
      image.setAttribute('preserveAspectRatio','xMidYMid meet');
      still.replaceWith(image);
    }
    const titleHelp=['17991:35588','18522:31979'].includes(s.root.id);
    if(!titleHelp&&!['18522:32165','17991:34473'].includes(s.root.id))return;
    if(titleHelp){const original=s.root.layers.find(n=>n.name==='Popover');if(original)findLayer(s,original)?.setAttribute('display','none');}
    const label=s.root.layers.find(n=>n.text==='Show help');
    const node=label?.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Button / Basic');
    if(!node)return;
    const b=effectiveBounds(s,node),button=document.createElement('button'),card=document.createElement('aside');
    button.className='hit-region extraction-help-toggle';button.setAttribute('aria-label','Show help');
    button.type='button';button.innerHTML='<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor"/><path d="M8 7v4" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="4.5" r=".8" fill="currentColor"/></svg><span>Show help</span>';
    const originalButton=findLayer(s,node);if(originalButton)originalButton.style.visibility='hidden';
    button.setAttribute('aria-expanded','true');button.setAttribute('aria-controls','extraction-help-'+s.root.id);
    Object.assign(button.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
    card.id='extraction-help-'+s.root.id;card.className='extraction-help';card.setAttribute('aria-label',titleHelp?'Sheet title help':'Sheet number help');
    // Figma popover: 265px wide, 12px below the button, 9px past its right edge.
    Object.assign(card.style,{left:(b.x+b.width+9-265)+'px',top:(b.y+b.height+12)+'px'});
    const image=document.createElement('img');image.src='assets/'+(titleHelp?'sheet-title-help.gif':'sheet-number-help.gif');
    image.alt=titleHelp?'Animated example of selecting the sheet title':'Animated example of drawing a rectangle around sheet number A-101';
    const text=document.createElement('p');text.innerHTML=titleHelp?'Sheet titles describe what the drawing shows, like <strong>“Floor Plan”</strong> or <strong>“Electrical Layout”</strong>.':'Sheet numbers identify each sheet in a drawing set, like <strong>”A-101”</strong>, or <strong>”E-402"</strong>.';
    card.append(image,text);
    button.addEventListener('click',event=>{event.stopPropagation();card.hidden=!card.hidden;button.setAttribute('aria-expanded',String(!card.hidden));});
    // Help interactions must not activate the drawing underneath the card.
    for(const element of [button,card])for(const type of ['pointerdown','pointermove','pointerup','click'])element.addEventListener(type,event=>event.stopPropagation());
    s.el.append(button,card);
  }
  function setupEditableFields(s){
    s.editableFields=[];s.formButtons=[];
    const visible=n=>n.visible&&n.ancestors.every(id=>s.layerMap.get(id)?.visible!==false);
    const texts=s.root.layers.filter(n=>n.type==='TEXT'&&visible(n));
    const review=texts.some(n=>/^Review sheet (numbers|information)$/.test(n.text)&&n.bounds.x>s.root.absoluteBoundingBox.x+400);
    const title=review?texts.some(n=>n.text==='Review sheet information'&&n.bounds.x>s.root.absoluteBoundingBox.x+400):texts.some(n=>n.text==='Check the detected sheet title');
    const candidates=s.root.layers.filter(n=>visible(n)&&n.type!=='TEXT'&&['Input','*Input* / Basic'].includes(n.name));
    if(candidates.length)s.svg.removeAttribute('aria-hidden');
    for(const node of candidates){
      const layer=findLayer(s,node);if(!layer)continue;
      const search=node.name==='*Input* / Basic';
      const text=texts.find(n=>n.ancestors.includes(node.id));
      const row=texts.filter(n=>n.bounds.x<node.bounds.x&&Math.abs(n.bounds.y-node.bounds.y-8)<12&&/^(Cover|Page \d+|[A-Z]-\d{3}|filename\d+)$/i.test(n.text||'')).sort((a,b)=>b.bounds.x-a.bounds.x)[0];
      const label=search?'Search':(title?'Sheet title':'Sheet number')+(row?' — '+row.text:'');
      const key=search?'search':review&&row?(title?'title:':'number:')+row.text:s.root.id+':'+node.id;
      const initial=search?'':text?.text||'';
      const error=!search&&(!initial.trim()||graphics(layer).some(e=>/ff4d4f/i.test(e.getAttribute('stroke')||'')));
      const foreign=document.createElementNS(ns,'foreignObject');foreign.dataset.editableField=node.id;
      const input=document.createElement('input');input.className='prototype-input';input.type=search?'search':'text';input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label',label);
      input.value=fieldValues.has(key)?fieldValues.get(key):initial;input.placeholder=search?'Search':'';
      input.style.fontSize=search?'14px':'16px';
      if(search)input.classList.add('prototype-search');
      const update=()=>{input.setAttribute('aria-invalid',String(error&&!input.value.trim()));if(s.formContinue)s.formContinue.button.disabled=s.editableFields.some(f=>!f.search&&!f.input.value.trim());updateReviewFeedback(s);};
      input.addEventListener('input',()=>{fieldValues.set(key,input.value);update();});
      for(const type of ['pointerdown','pointermove','pointerup','click','dblclick','keydown','keyup'])input.addEventListener(type,e=>e.stopPropagation());
      // Insert inside the original SVG hierarchy so clipping and row scrolling
      // remain identical to the artwork, while text selection uses native input.
      for(const child of [...layer.children])if(!['defs','mask','clipPath'].includes(child.localName))child.style.visibility='hidden';
      foreign.append(input);layer.append(foreign);
      s.editableFields.push({node,layer,foreign,input,search,key});update();
      const hotspot=s.hotspots.get(node.id);if(hotspot)hotspot.tabIndex=-1;
    }
    function addButton(label,destination,validate=false){
      const text=texts.find(n=>n.text===label&&(!validate||n.bounds.y>s.root.absoluteBoundingBox.y+s.root.height-100));
      const node=text?.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Button / Basic');if(!node)return;
      const button=document.createElement('button');button.className=validate?'prototype-continue':label==='Back'?'hit-region prototype-back':'hit-region prototype-redraw';button.setAttribute('aria-label',label);
      const hotspot=s.hotspots.get(node.id);if(hotspot)hotspot.tabIndex=-1;
      if(validate){button.textContent=label;findLayer(s,node)?.setAttribute('visibility','hidden');s.formContinue={button};}
      button.addEventListener('click',e=>{e.stopPropagation();if(!busy&&!button.disabled)navigate(destination,null,'NAVIGATE').catch(report);});
      s.formButtons.push({node,button});s.el.append(button);
    }
    const backDestinations={
      '04':'18511:24934','05':'18511:24934','06':'18511:28539','07':'18511:28539','08':'18511:28539',
      '09':'18308:45499','10-a':'18308:45499','10':'18522:32165','11':'17991:34473',
      '12':'17991:34473','13':'17991:34473','14':'18011:10779','15':'18011:10779',
      '16':'17991:35588','17':'18522:31979','18':'18522:31979','19':'17991:36220','20':'17991:36220',
      '21':'17991:36220','22':'17991:36220','23':'17991:36220','24':'17991:36220','25':'17991:36220','26':'17991:36220',
      '27':'18008:8789','28':'18008:8789','29':'18008:8789','30':'18008:8789','31':'18008:8789','32':'18008:8789'
    };
    if(backDestinations[s.root.name])addButton('Back',backDestinations[s.root.name]);
    if(texts.some(n=>/^Check the detected sheet (number|title)$/.test(n.text)))s.initialFocus=s.editableFields.find(f=>!f.search)?.input;
    if(texts.some(n=>n.text==='Redraw area'))addButton('Redraw area',title?'17991:35367':'17991:35147');
    if(review&&s.editableFields.length){
      normalizeReviewThumbnails(s);
      setupReviewTabs(s,texts,title);
      if(title){setupTitleHeaders(s);setupTradeSelects(s,texts);}
      addButton(title?'Finish':'Next',title?'18523:32362':'18011:12432',true);
      if(s.formContinue)s.formContinue.button.disabled=s.editableFields.some(f=>!f.input.value.trim());
      setupReviewFeedback(s,texts,title);
    }
    layoutEditableFields(s);
  }
  function styleUploadedCard(s){
    const card=byNode(s.svg,'18520:31389');if(!card)return;
    const outline=card.querySelector(':scope > path'),shape=card.querySelector(':scope > mask > path');
    if(!outline||!shape)return;
    const background=shape.cloneNode(true);background.setAttribute('fill','#e6f4ff');background.dataset.uploadedCardBackground='';
    card.prepend(background);outline.setAttribute('fill','#1677ff');
  }
  function setupReviewTabs(s,texts,title){
    const allActive=s.editableFields.length>2;
    for(const all of [false,true]){
      const label=all?'All sheets':'Sheets with issues',text=texts.find(n=>n.text.startsWith(label));
      const node=text&&s.layerMap.get(text.parent);if(!node)continue;
      const button=document.createElement('button');button.className='hit-region prototype-review-tab';button.type='button';button.setAttribute('role','tab');button.setAttribute('aria-label',label);button.setAttribute('aria-selected',String(all===allActive));
      for(const event of ['pointerdown','pointermove','pointerup','dblclick'])button.addEventListener(event,e=>e.stopPropagation());
      button.addEventListener('click',e=>{
        e.stopPropagation();if(busy||all===allActive)return;
        for(const f of s.editableFields)fieldValues.set(f.key,f.input.value);
        const missing=s.editableFields.some(f=>!f.input.value.trim());
        const destination=title?(all?'18024:27094':'18008:9599'):(all?(missing?'18024:25997':'18008:8350'):(missing?'18008:8789':'18008:9329'));
        navigate(destination).catch(report);
      });
      const hotspot=s.hotspots.get(node.id);if(hotspot)hotspot.tabIndex=-1;
      s.formButtons.push({node,button});s.el.append(button);
    }
  }
  function setupTitleHeaders(s){
    const headers=s.root.layers.filter(n=>n.visible&&n.name==='Table / Table Item / Header Item').sort((a,b)=>a.bounds.x-b.bounds.x);
    if(headers.length!==3)return;
    const all=s.editableFields.length>2,widths=all?[258,465,307]:[260,464,306],labels=['Sheet number','Sheet title','Tags'];
    let x=effectiveBounds(s,headers[0]).x;
    for(const [i,node]of headers.entries()){
      const layer=findLayer(s,node);if(!layer)continue;
      const b=effectiveBounds(s,node),m=layer.parentElement.getCTM().inverse().multiply(s.svg.getCTM()),foreign=document.createElementNS(ns,'foreignObject');
      layer.style.visibility='hidden';foreign.dataset.reviewHeader=labels[i];
      for(const [key,value]of Object.entries({x,y:b.y,width:widths[i],height:b.height,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))foreign.setAttribute(key,value);
      const cell=document.createElement('div');cell.className='review-column-header';cell.setAttribute('role','columnheader');cell.textContent=labels[i];foreign.append(cell);layer.after(foreign);x+=widths[i];
    }
  }
  function setupTradeSelects(s,texts){
    const trades=['Cover','Architecture','Structural','Civil','Mechanical','Electrical','Plumbing','Fire protection','Fire alarm','HVAC','Telecommunications','Security','Landscape','Interior design','Sitework','Demolition','General'];
    s.tradeSelects=[];
    for(const node of s.root.layers.filter(n=>n.visible&&n.name==='Select'&&n.ancestors.every(id=>s.layerMap.get(id)?.visible!==false&&s.layerMap.get(id)?.name!=='Select'))){
      const field=s.editableFields.find(f=>Math.abs(f.node.bounds.y-node.bounds.y)<2);if(!field)continue;
      const layer=findLayer(s,node);if(!layer)continue;
      const key=field.key,initial=[...new Set(texts.filter(t=>t.ancestors.includes(node.id)&&t.name==='Item'&&trades.includes(t.text)).map(t=>t.text))];
      const selected=[...(tradeValues.get(key)||initial)];
      const foreign=document.createElementNS(ns,'foreignObject'),control=document.createElement('div'),tags=document.createElement('div'),arrow=document.createElement('span'),menu=document.createElement('div');
      foreign.dataset.tradeField=key;control.className='trade-select';control.tabIndex=0;control.setAttribute('role','combobox');control.setAttribute('aria-label','Trades — '+key.replace(/^title:/,''));control.setAttribute('aria-haspopup','listbox');control.setAttribute('aria-expanded','false');
      tags.className='trade-tags';arrow.className='trade-arrow';arrow.textContent='⌄';arrow.setAttribute('aria-hidden','true');control.append(tags,arrow);
      menu.className='trade-menu';menu.hidden=true;menu.id='trade-menu-'+serial+'-'+s.tradeSelects.length;menu.setAttribute('role','listbox');menu.setAttribute('aria-label',control.getAttribute('aria-label'));menu.setAttribute('aria-multiselectable','true');control.setAttribute('aria-controls',menu.id);
      const select={node,layer,foreign,control,tags,menu,selected,key};s.tradeSelects.push(select);
      const close=()=>{menu.hidden=true;control.setAttribute('aria-expanded','false');};select.close=close;
      const render=()=>{
        tags.replaceChildren();
        for(const trade of selected){
          const tag=document.createElement('span');tag.className='trade-tag';tag.append(document.createTextNode(trade));
          const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove '+trade);remove.addEventListener('click',e=>{e.stopPropagation();selected.splice(selected.indexOf(trade),1);tradeValues.set(key,[...selected]);render();});tag.append(remove);tags.append(tag);
        }
        for(const option of menu.children)option.setAttribute('aria-selected',String(selected.includes(option.dataset.trade)));
      };
      for(const trade of trades){
        const option=document.createElement('button');option.type='button';option.setAttribute('role','option');option.setAttribute('aria-label',trade);option.dataset.trade=trade;option.textContent=trade;
        option.addEventListener('click',e=>{e.stopPropagation();const i=selected.indexOf(trade);if(i<0)selected.push(trade);else selected.splice(i,1);tradeValues.set(key,[...selected]);render();});
        option.addEventListener('keydown',e=>{const options=[...menu.children],i=options.indexOf(option);if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();options[(i+(e.key==='ArrowDown'?1:options.length-1))%options.length].focus();}if(e.key==='Escape'){e.preventDefault();close();control.focus();}});menu.append(option);
      }
      const open=()=>{for(const other of s.tradeSelects)other.close();menu.hidden=false;control.setAttribute('aria-expanded','true');layoutTradeSelects(s);};
      control.addEventListener('click',e=>{e.stopPropagation();menu.hidden?open():close();});
      control.addEventListener('keydown',e=>{if(e.target!==control)return;if(['Enter',' ','ArrowDown'].includes(e.key)){e.preventDefault();open();menu.firstElementChild?.focus();}if(e.key==='Escape')close();});
      for(const element of [control,menu])for(const type of ['pointerdown','pointermove','pointerup','dblclick','keyup'])element.addEventListener(type,e=>e.stopPropagation());
      menu.addEventListener('wheel',e=>e.stopPropagation(),{passive:true});
      for(const child of [...layer.children])if(!['defs','mask','clipPath'].includes(child.localName))child.style.visibility='hidden';
      foreign.append(control);layer.append(foreign);s.el.append(menu);render();
    }
    s.el.addEventListener('pointerdown',()=>{for(const select of s.tradeSelects)select.close();});
    s.el.addEventListener('focusout',e=>{for(const select of s.tradeSelects)if(!select.control.contains(e.relatedTarget)&&!select.menu.contains(e.relatedTarget))select.close();});
  }
  function layoutTradeSelects(s){
    for(const {node,layer,foreign,menu}of s.tradeSelects||[]){
      const b=effectiveBounds(s,node),m=layer.getCTM().inverse().multiply(s.svg.getCTM());
      for(const [key,value]of Object.entries({...b,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))foreign.setAttribute(key,value);
      const height=Math.min(256,Number.parseFloat(s.el.style.height)-80),below=b.y+b.height+4,top=below+height<Number.parseFloat(s.el.style.height)-64?below:Math.max(60,b.y-height-4);
      Object.assign(menu.style,{left:b.x+'px',top:top+'px',width:b.width+'px',maxHeight:height+'px'});
    }
  }
  function normalizeReviewThumbnails(s){
    s.reviewThumbnails=[];
    for(const row of s.webRows)for(const cell of row.nodes){
      const thumbnail=(cell.children||[]).map(id=>s.layerMap.get(id)).find(n=>n?.visible&&(n.name==='Avatar'||n.type==='RECTANGLE'));
      if(!thumbnail)continue;
      const layer=findLayer(s,thumbnail);if(!layer)continue;
      const old=elementBox(layer,s.svg),cellBox=effectiveBounds(s,cell);if(!old?.width||!old.height)continue;
      const box={x:cellBox.x+16,y:cellBox.y+(cellBox.height-68)/2,width:100,height:68};
      const parent=layer.parentElement,m=parent.getCTM().inverse().multiply(s.svg.getCTM());
      const local=new DOMMatrix([m.a,m.b,m.c,m.d,m.e,m.f]);
      const transform=local.translate(box.x,box.y).scale(box.width/old.width,box.height/old.height).translate(-old.x,-old.y).multiply(local.inverse());
      const wrapper=document.createElementNS(ns,'g');wrapper.dataset.reviewThumbnail=thumbnail.id;
      wrapper.setAttribute('transform',`matrix(${transform.a} ${transform.b} ${transform.c} ${transform.d} ${transform.e} ${transform.f})`);
      layer.before(wrapper);wrapper.append(layer);s.reviewThumbnails.push(wrapper);
      const field=s.editableFields.find(f=>f.node.parent===cell.id);
      if(field){field.reviewInset=132;}
      else{
        const text=(cell.children||[]).map(id=>s.layerMap.get(id)).find(n=>n?.name==='Text Wrapper');
        const textLayer=text&&findLayer(s,text);
        if(textLayer){const shift=cellBox.x+132-effectiveBounds(s,text).x;const wrap=document.createElementNS(ns,'g');wrap.setAttribute('transform',`translate(${shift} 0)`);textLayer.before(wrap);wrap.append(textLayer);}
      }
    }
  }
  function setupReviewFeedback(s,texts,title){
    function liveText(node){
      if(!node)return null;const layer=findLayer(s,node);if(!layer)return null;
      const b=effectiveBounds(s,node),m=layer.parentElement.getCTM().inverse().multiply(s.svg.getCTM());
      layer.style.visibility='hidden';
      const foreign=document.createElementNS(ns,'foreignObject');
      for(const [key,value]of Object.entries({...b,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))foreign.setAttribute(key,value);
      const text=document.createElement('div');text.className='review-feedback';text.style.fontWeight=node.fontName?.style==='Semibold'?'600':'400';
      foreign.append(text);layer.after(foreign);return text;
    }
    const alert=texts.find(n=>/sheet (numbers?|titles?) need|All sheet numbers look good/.test(n.text||''));
    const tab=texts.find(n=>/^Sheets with issues \(/.test(n.text||''));
    const banner=alert&&liveText(s.layerMap.get(alert.parent));
    let message,icon;
    if(banner){
      banner.className='review-status';banner.setAttribute('role','status');banner.setAttribute('aria-live','polite');
      icon=document.createElement('span');icon.className='review-status-icon';icon.setAttribute('aria-hidden','true');
      message=document.createElement('span');message.className='review-status-message';
      const close=document.createElement('button');close.className='review-status-close';close.type='button';close.textContent='×';close.setAttribute('aria-label','Dismiss review message');
      close.addEventListener('click',event=>{event.stopPropagation();banner.style.visibility='hidden';});
      banner.append(icon,message,close);
    }
    const counter=texts.find(n=>/^\d+ \/ \d+$/.test(n.text||''));
    s.reviewFeedback={title,alert:banner,message,icon,tab:liveText(tab),counter:liveText(counter)};
    s.issueNavigation=[];
    for(const label of ['Previous issue','Next issue']){
      const text=texts.find(n=>n.text===label),node=text?.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Button / Basic');
      if(!node)continue;
      const layer=findLayer(s,node),button=document.createElement('button');button.className='prototype-issue-disabled';button.type='button';button.disabled=true;button.setAttribute('aria-label',label);button.textContent=label==='Previous issue'?'←  Previous issue':'Next issue  →';
      for(const type of ['pointerdown','pointermove','pointerup','dblclick'])button.addEventListener(type,e=>e.stopPropagation());
      button.addEventListener('click',e=>{e.stopPropagation();if(!button.disabled)navigateReviewIssue(s,label==='Next issue'?1:-1);});
      s.issueNavigation.push({node,layer,button});s.formButtons.push({node,button});s.el.append(button);
    }
    // Some exports put cell backgrounds beside their cell group, under the column.
    const errorPaints=[...s.svg.querySelectorAll('[fill]')].filter(e=>e.getAttribute('fill')?.toLowerCase()==='#fff2f0').map(e=>({element:e,bounds:elementBox(e,s.svg)}));
    for(const field of s.editableFields){
      const center=field.node.bounds.y+field.node.bounds.height/2;
      field.reviewRow=s.webRows.find(row=>row.nodes.some(n=>center>=n.bounds.y&&center<n.bounds.y+n.bounds.height&&field.node.bounds.x>=n.bounds.x&&field.node.bounds.x<n.bounds.x+n.bounds.width));
      if(field.reviewRow){
        const cells=field.reviewRow.nodes.map(n=>effectiveBounds(s,n));
        field.reviewPaints=errorPaints.filter(({bounds:b})=>b&&cells.some(c=>Math.abs(b.y-c.y)<2&&Math.abs(b.height-c.height)<2&&b.x<c.x+c.width&&b.x+b.width>c.x)).map(p=>p.element);
      }
    }
    updateReviewFeedback(s);
  }
  function reviewIssues(s){
    return s.editableFields.filter(f=>!f.search&&!f.input.value.trim()).sort((a,b)=>a.node.bounds.y-b.node.bounds.y);
  }
  function navigateReviewIssue(s,direction){
    const issues=reviewIssues(s),current=issues.findIndex(f=>f.key===s.reviewFeedback.activeIssue),next=current+direction;
    if(next<0||next>=issues.length)return;
    const field=issues[next];s.reviewFeedback.activeIssue=field.key;updateReviewFeedback(s);
    // Scroll the row within its existing table viewport, keeping the header fixed.
    const scrolls=s.scrolls.filter(v=>field.node.ancestors.includes(v.node.id)).sort((a,b)=>b.node.ancestors.length-a.node.ancestors.length);
    for(const scroll of scrolls){
      const viewport=effectiveBounds(s,scroll.node),row=effectiveBounds(s,field.reviewRow?.nodes[0]||field.node);
      const dy=row.y<viewport.y?row.y-viewport.y:Math.max(0,row.y+row.height-viewport.y-viewport.height);
      if(dy)scrollBy(s,scroll,0,dy);
    }
  }
  function updateReviewFeedback(s){
    const feedback=s.reviewFeedback;if(!feedback)return;
    const issues=reviewIssues(s),missing=issues.length,index=issues.findIndex(f=>f.key===feedback.activeIssue);
    if(index<0)feedback.activeIssue=null;
    feedback.activeRow=issues[index]?.reviewRow?.key||null;
    if(feedback.tab)feedback.tab.textContent=`Sheets with issues (${missing})`;
    if(feedback.counter)feedback.counter.textContent=`${index+1} / ${missing}`;
    for(const [i,{node,layer,button}]of (s.issueNavigation||[]).entries()){
      button.hidden=false;button.disabled=i===0?index<=0:missing===0||index===missing-1;if(layer)layer.style.visibility='hidden';
      const hotspot=s.hotspots.get(node.id);if(hotspot){hotspot.disabled=true;hotspot.tabIndex=-1;hotspot.setAttribute('aria-disabled','true');}
    }
    if(feedback.alert){
      if(feedback.missing!==missing)feedback.alert.style.visibility='visible';
      feedback.alert.classList.toggle('is-success',missing===0);
      feedback.icon.textContent=missing?'×':'i';
      feedback.missing=missing;
    }
    if(feedback.message){
      const noun=feedback.title?'title':'number',strong=document.createElement('strong');
      strong.textContent=missing?`${missing} sheet ${noun}${missing===1?'':'s'} ${missing===1?'needs':'need'} your attention. `:'All sheet numbers look good. ';
      feedback.message.replaceChildren(strong,document.createTextNode(missing?'Review and correct the highlighted fields to continue.':"You’re ready to continue."));
    }
    for(const field of s.editableFields){
      const invalid=!field.input.value.trim();field.input.setAttribute('aria-invalid',String(invalid));
      for(const paint of field.reviewPaints||[])paint.setAttribute('fill',invalid?'#FFF2F0':'#FFFFFF');
      if(field.reviewRow){
        field.reviewRow.hoverColor=invalid?'#faedeb':'#fafafa';
        const rects=[...s.svg.querySelectorAll('[data-requested-hover]')].filter(r=>r.dataset.requestedHover===field.reviewRow.key);
        const left=Math.min(...rects.map(r=>Number(r.getAttribute('x')))),right=Math.max(...rects.map(r=>Number(r.getAttribute('x'))+Number(r.getAttribute('width'))));
        for(const rect of rects){
          rect.dataset.baseHover=field.reviewRow.hoverColor;
          if(!rect.nextElementSibling?.hasAttribute('data-issue-border')){
            const x=Number(rect.getAttribute('x')),y=Number(rect.getAttribute('y')),w=Number(rect.getAttribute('width')),h=Number(rect.getAttribute('height'));
            const border=document.createElementNS(ns,'path');border.dataset.issueBorder=field.reviewRow.key;border.setAttribute('transform',rect.getAttribute('transform'));border.setAttribute('fill','none');border.setAttribute('stroke','#ff4d4f');border.setAttribute('stroke-width','1');border.style.pointerEvents='none';
            border.setAttribute('d',`M${x} ${y+.5}H${x+w}M${x} ${y+h-.5}H${x+w}${x===left?`M${x+.5} ${y}V${y+h}`:''}${x+w===right?`M${x+w-.5} ${y}V${y+h}`:''}`);rect.after(border);
          }
        }
      }
    }
    paintRequestedHover(s);
  }
  function layoutEditableFields(s){
    for(const {node,layer,foreign,reviewInset}of s.editableFields||[]){
      const b=effectiveBounds(s,node),m=layer.getCTM().inverse().multiply(s.svg.getCTM());
      if(reviewInset){const cell=effectiveBounds(s,s.layerMap.get(node.parent));b.x=cell.x+reviewInset;b.width=cell.width-reviewInset-16;}
      for(const [key,value]of Object.entries({...b,transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))foreign.setAttribute(key,value);
    }
    for(const {node,button}of s.formButtons||[]){const b=effectiveBounds(s,node);Object.assign(button.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});}
    layoutTradeSelects(s);
    s.sheetZoom?.layout();
  }
  function setupUploadMenuDismissal(s) {
    if(s.root.id!=='18511:29163')return;
    const menu=s.root.layers.find(n=>n.name==='Dropdown Menu'&&n.visible!==false);
    s.uploadMenuLayer=menu&&findLayer(s,menu);
  }
  let consumeUploadDismissClick=false;
  // Dismiss on the first press anywhere on the page, before focus or child
  // controls can consume the interaction. The release must not activate a
  // control on the newly revealed page (including reopening Upload).
  document.addEventListener('pointerdown',e=>{
    consumeUploadDismissClick=false;
    const s=surfaces.at(-1),layer=s?.uploadMenuLayer;
    if(!layer||s.disposed||e.button!==0||window.TaskFlow?.isOpen)return;
    const b=layer.getBoundingClientRect();
    if(e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom)return;
    consumeUploadDismissClick=true;
    e.preventDefault();e.stopImmediatePropagation();
    layer.style.visibility='hidden';
    if(busy)s.dismissUploadAfterTransition=true;
    else navigate(data.source.startNodeId).catch(report);
  },true);
  document.addEventListener('click',e=>{
    if(!consumeUploadDismissClick)return;
    consumeUploadDismissClick=false;
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  async function createSurface(id) {
    const root=roots.get(id);if(!root)throw Error('Unknown Figma destination '+id);
    const el=document.createElement('section');el.className='surface';el.dataset.frameId=id;el.setAttribute('aria-label','Frame '+root.name);
    // Keep the connected SVG measurable without painting partially loaded artwork.
    // Scroll exports load asynchronously; reveal only after setup and viewport fit.
    Object.assign(el.style,{width:root.width+'px',height:root.height+'px',visibility:'hidden'});
    const svg=parse(await load(id));svg.classList.add('artwork');svg.setAttribute('aria-hidden','true');el.append(svg);stage.append(el);
    const s={root,el,svg,hotspots:new Map(),layerMap:new Map(root.layers.map(n=>[n.id,n])),states:new Map(),boundsOverrides:new Map(),pinned:[],scrolls:[],timers:[],dynamicNodes:[],hover:null,disposed:false};
    for(const exported of [...(root.scrollExports || [])].sort((a,b)=>(s.layerMap.get(a.id)?.ancestors.length||0)-(s.layerMap.get(b.id)?.ancestors.length||0))){
      const extra=parse(await load(exported.id));
      const group=byNode(extra,exported.id) || [...extra.children].find(e=>e.localName==='g');
      if(!group)continue;
      const original=exported.appendOnly?null:findLayer(s,s.layerMap.get(exported.id));
      const parent=original?.parentElement || findLayer(s,s.layerMap.get(exported.parent));
      if(!parent)continue;
      const wrapper=document.createElementNS(ns,'g');
      const b=rect(exported.bounds,root.absoluteBoundingBox);
      const matrix=parent.getCTM().inverse().multiply(svg.getCTM()).translate(b.x,b.y);
      wrapper.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
      wrapper.append(group);
      for(const defs of extra.querySelectorAll(':scope > defs'))svg.append(defs);
      if(original)original.replaceWith(wrapper);
      else parent.append(wrapper);
    }
    setupScrolling(s);pinSheetsTable(s);fixSheetCodeColor(s);styleUploadedCard(s);setupRequestedHovers(s);setupWindowLayout(s);setupCompletedNumberSelection(s);setupAnimatedHelp(s);setupDrawerLayout(s);makeHotspots(s);setupTableActions(s);setupEditableFields(s);setupSheetZoom(s);
    window.SheetFilters?.setup(s,{findLayer,effectiveBounds,fit,checkboxSelected,syncSelection(){
      if(!s.webHeader)return;
      const rows=s.webRows.filter(row=>row.checkbox&&!row.filterHidden),active=rows.length>0&&rows.every(row=>checkboxSelected(s,row.checkbox));
      if(checkboxSelected(s,s.webHeader)!==active)applyState(s,s.webHeader,checkboxVariant(s.webHeader,active),null).catch(report);
    }});
    setupUploadMenuDismissal(s);
    el.addEventListener('click',e=>{if(e.detail===0||busy)return;const n=choose(s,pointerPosition(s,e),'ON_CLICK');if(n)trigger(s,n,'ON_CLICK').catch(report);});
    el.addEventListener('pointermove',e=>{
      if(busy||e.pointerType==='touch')return;const p=pointerPosition(s,e);s.webPointer=p;paintRequestedHover(s);
      // A hover destination usually has no further ON_HOVER reaction. Retain its
      // owner until the pointer actually leaves, including an opened submenu.
      const retained=s.hover && s.states.get(s.hover.id)?.hoverPrevious!==null &&
        hit(s,p).some(n=>n.id===s.hover.id || n.ownerId===s.hover.id);
      const candidate=choose(s,p,'ON_HOVER');
      const n=retained && (!candidate || candidate.id===s.hover.id || !candidate.ancestors?.includes(s.hover.id)) ? s.hover : candidate;
      el.style.cursor=choose(s,p,'ON_CLICK')||s.tableActions.some(a=>a.enabled&&contains(effectiveBounds(s,a.node),p.x,p.y))?'pointer':'default';
      if(s.hover?.id===n?.id)return;
      if(s.hover){const previous=s.hover;s.hover=null;restoreHover(s,previous);}
      if(n){s.hover=n;trigger(s,n,'ON_HOVER').catch(report);}
    });
    el.addEventListener('pointerleave',()=>{s.webPointer=null;if(s.hover){const n=s.hover;s.hover=null;restoreHover(s,n);}paintRequestedHover(s);});
    el.addEventListener('wheel',e=>{const p=pointerPosition(s,e);const candidates=s.scrolls.filter(v=>contains(effectiveBounds(s,v.node),p.x,p.y)).sort((a,b)=>b.node.ancestors.length-a.node.ancestors.length);for(const v of candidates){if(scrollBy(s,v,e.shiftKey?e.deltaY:e.deltaX,e.shiftKey?0:e.deltaY)){e.preventDefault();break;}}},{passive:false});
    let touch=null;
    el.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')touch={x:e.clientX,y:e.clientY,p:pointerPosition(s,e)};});
    el.addEventListener('pointermove',e=>{if(e.pointerType!=='touch'||!touch)return;const candidates=s.scrolls.filter(v=>contains(effectiveBounds(s,v.node),touch.p.x,touch.p.y)).sort((a,b)=>b.node.ancestors.length-a.node.ancestors.length);for(const v of candidates)if(scrollBy(s,v,(touch.x-e.clientX)/scale,(touch.y-e.clientY)/scale))break;touch.x=e.clientX;touch.y=e.clientY;});
    el.addEventListener('pointerup',()=>touch=null);
    return s;
  }
  function armTimers(s) {
    for(const n of s.root.nodes) if(n.visible) n.reactions.forEach((r,i)=>{
      if(r.trigger?.type==='AFTER_TIMEOUT'&&!testMode)s.timers.push(setTimeout(()=>{if(!s.disposed)executeReaction(s,n,r,n.reactionIds[i]).catch(report);},r.trigger.timeout*1000));
    });
  }
  function dispose(s) {s.sheetFilters?.dispose();s.disposed=true;s.timers.forEach(clearTimeout);s.el.remove();s.backdrop?.remove();}
  function normalName(name) {return name.replace(/Checkbox\/(Active|Inactive)\/(Default|Hover)/g,'CheckboxState').replace(/Icon\s*\/.*$/,'Icon');}
  function keyed(nodes,rootId) {
    const result=new Map(),byId=new Map(nodes.map(n=>[n.id,n]));
    function key(n) {if(n.id===rootId)return '';const p=byId.get(n.parent);if(!p)return null;const siblings=nodes.filter(v=>v.parent===n.parent&&normalName(v.name)===normalName(n.name));return key(p)+'/'+normalName(n.name)+'['+siblings.indexOf(n)+']';}
    for(const n of nodes){const k=key(n);if(k!==null)result.set(k,n);}return result;
  }
  function setPaint(element,target,baseline,field) {
    if(signature(target[field])===signature(baseline?.[field]))return;
    const value=cssColor(paint(target[field]));if(value===null)return;
    const shapes=['path','rect','ellipse','circle','polygon','use'].includes(element.localName)?[element]:graphics(element);
    for(const shape of shapes){
      const attr=field==='fills'?'fill':'stroke';
      if(field==='strokes' && !shape.hasAttribute('stroke'))continue;
      if(field==='fills' && (shape.getAttribute('fill')==='none'||shape.hasAttribute('mask')))continue;
      shape.setAttribute(attr,value);shape.removeAttribute(attr+'-opacity');
    }
    // Figma outlines some strokes as anonymous fill paths.
    if(field==='strokes')for(const shape of graphics(element))if(shape.localName==='path'&&shape.hasAttribute('mask')&&shape.hasAttribute('fill')&&!shape.hasAttribute('stroke'))shape.setAttribute('fill',value);
  }
  function addBackground(s,element,source,target,baseline) {
    if(!['FRAME','COMPONENT','INSTANCE'].includes(target.type) || !paint(target.fills) || paint(baseline?.fills) || graphics(element).some(e=>e.hasAttribute('fill')&&!e.hasAttribute('mask')&&e.getAttribute('fill')!=='none'))return;
    const b=effectiveBounds(s,{...source,bounds:source.bounds||source.absoluteBoundingBox});
    const m=element.getCTM().inverse().multiply(s.svg.getCTM());
    const background=document.createElementNS(ns,'rect');
    for(const [k,v] of Object.entries({...b,rx:target.cornerRadius||0,fill:'rgba(0,0,0,0)',transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))background.setAttribute(k,v);
    element.prepend(background);
  }
  function iconPaints(element,targetElement,baseElement) {
    // Some remote icon instances expose no children through the Plugin API.
    // Their exported paths still contain the authoritative paints. Transfer only
    // changed uniform paints, preserving the instance's overridden icon geometry.
    if(!targetElement||!baseElement)return;
    const shapes=e=>[...e.querySelectorAll('path,rect,circle,ellipse,polygon,use')].filter(p=>!p.closest('defs,mask,clipPath'));
    for(const attr of ['fill','stroke']) {
      const values=e=>[...new Set(shapes(e).filter(p=>p.hasAttribute(attr)&&p.getAttribute(attr)!=='none').map(p=>JSON.stringify([p.getAttribute(attr),p.getAttribute(attr+'-opacity')||'1'])))];
      const to=values(targetElement),from=values(baseElement);
      if(to.length!==1||from.length!==1||to[0]===from[0])continue;
      const [color,opacity]=JSON.parse(to[0]);
      for(const p of shapes(element))if(p.hasAttribute(attr)&&p.getAttribute(attr)!=='none'){p.setAttribute(attr,color);p.setAttribute(attr+'-opacity',opacity);}
    }
  }
  function addEdgeStrokes(s,element,source,target,baseline) {
    if(paint(baseline?.strokes)||!paint(target.strokes)||target.strokeAlign!=='INSIDE')return;
    const b=effectiveBounds(s,{...source,bounds:source.bounds||source.absoluteBoundingBox});
    const m=element.getCTM().inverse().multiply(s.svg.getCTM());
    for(const edge of ['Top','Right','Bottom','Left']){
      const weight=target['stroke'+edge+'Weight'];if(!weight)continue;
      const horizontal=edge==='Top'||edge==='Bottom',line=document.createElementNS(ns,'rect');
      const box={x:b.x+(edge==='Right'?b.width-weight:0),y:b.y+(edge==='Bottom'?b.height-weight:0),width:horizontal?b.width:weight,height:horizontal?weight:b.height};
      for(const [k,v]of Object.entries({...box,fill:cssColor(paint(target.strokes)),transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))line.setAttribute(k,v);
      element.append(line);
    }
  }
  async function applyState(s,n,destination,transition,hover=false) {
    let component=data.components[destination];if(!component)throw Error('Missing state '+destination);
    const buttonHover=/^Button(?: \/|$)/.test(n.name)&&component.nodes[0].variantProperties?.State==='Hover';
    if(buttonHover){
      const gray={r:92/255,g:92/255,b:92/255};
      const primary=component.nodes[0].variantProperties.Type==='Primary'||n.name==='Button';
      // Apply the requested neutral hover theme without changing source defaults,
      // disabled states, selection colors, or white primary-button labels.
      const hoverPaints=(paints=[],background=false)=>paints.map(p=>{
        const blue=p.color&&p.color.b>p.color.r+.1&&p.color.b>p.color.g+.1;
        return p.type==='SOLID'&&(background||blue)?{...p,color:gray}:p;
      });
      component={...component,nodes:component.nodes.map((node,i)=>({
        ...node,fills:hoverPaints(node.fills,i===0&&primary),strokes:hoverPaints(node.strokes,i===0&&primary)
      }))};
    }
    let state=s.states.get(n.id);
    if(!state){const element=findLayer(s,n);state={element,original:element?.cloneNode(true),target:null,hoverPrevious:null,revision:0};s.states.set(n.id,state);}
    const revision=++state.revision;
    if(hover&&state.hoverPrevious===null)state.hoverPrevious=state.target || 'original';
    if(!hover)state.hoverPrevious=null;
    if(!state.element){state.target=destination;return;}
    const sourceMain=data.components[n.mainComponentId];
    const targetSVG=parse(await load(destination));
    const baseSVG=sourceMain?parse(await load(sourceMain.id)):null;
    if(s.disposed||state.revision!==revision)return;
    if(state.element && state.original){state.element.replaceWith(state.original.cloneNode(true));state.element=findLayer(s,n);}
    state.target=destination;
    const baseline=sourceMain?.nodes || [];
    const baseKeys=keyed(baseline,sourceMain?.id);
    const targetKeys=keyed(component.nodes,component.id);
    const sourceNodes=s.root.layers.filter(v=>v.id===n.id || isDescendant(s.layerMap,v,n.id));
    const sourceKeys=keyed(sourceNodes,n.id);
    const componentRoot=component.nodes[0],destinationRoot=roots.get(destination);
    const sourceBox=effectiveBounds(s,n); const targetOrigin=componentRoot.absoluteBoundingBox;
    const exportOrigin=destinationRoot?.absoluteRenderBounds || targetOrigin;
    const inserted=new Set();
    const animations=[];
    for(const [key,target] of targetKeys){
      // The rail uses the light hover requested by the user; retain its dark icons.
      if(key&&s.webRail?.some(v=>v.id===n.id))continue;
      const base=baseKeys.get(key);const source=sourceKeys.get(key);
      if(key && [...inserted].some(k=>key.startsWith(k+'/')))continue;
      let element=source?findLayer(s,{...source,bounds:source.bounds||source.absoluteBoundingBox}):null;
      if(!key)element=state.element;
      const changedVisible=target.visible!==base?.visible;
      if(target.visible===false){if(element && changedVisible)element.setAttribute('display','none');if(changedVisible||source?.visible!==true)continue;}
      if(!element && target.visible && (!base || base.visible===false)){
        const sourceTarget=byNode(targetSVG,target.id);if(!sourceTarget)continue;
        // A hidden instance override stays hidden when the variant doesn't change it.
        if(source?.visible===false && base?.visible!==false)continue;
        const group=document.createElementNS(ns,'g');
        const sourceB=source?.bounds || source?.absoluteBoundingBox;
        const targetB=target.absoluteBoundingBox;
        const x=sourceB?sourceB.x-s.root.absoluteBoundingBox.x:sourceBox.x+targetB.x-targetOrigin.x;
        const y=sourceB?sourceB.y-s.root.absoluteBoundingBox.y:sourceBox.y+targetB.y-targetOrigin.y;
        const matrix=state.element.getCTM().inverse().multiply(s.svg.getCTM()).translate(x-(targetB.x-exportOrigin.x),y-(targetB.y-exportOrigin.y));
        group.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
        for(const defs of targetSVG.querySelectorAll(':scope > defs'))s.svg.append(defs.cloneNode(true));
        if(target.type==='RECTANGLE' && target.parent===component.id && !base){
          // Stretch an added overlay with its resized instance, retaining source
          // offsets and corner radii (e.g. breadcrumb's 4px horizontal overhang).
          const background=document.createElementNS(ns,'rect');
          const m=state.element.getCTM().inverse().multiply(s.svg.getCTM());
          for(const [k,v] of Object.entries({x:sourceBox.x+targetB.x-targetOrigin.x,y:sourceBox.y+targetB.y-targetOrigin.y,width:targetB.width+sourceBox.width-componentRoot.width,height:targetB.height+sourceBox.height-componentRoot.height,rx:target.cornerRadius||0,fill:cssColor(paint(target.fills)),transform:`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`}))background.setAttribute(k,v);
          state.element.prepend(background);
        }else{group.append(sourceTarget.cloneNode(true));state.element?.append(group);}
        inserted.add(key);continue;
      }
      if(!element)continue;
      if(changedVisible&&target.visible&&source?.visible!==false)element.removeAttribute('display');
      addBackground(s,element,source||n,target,base);
      const before=graphics(element).map(e=>({e,fill:e.getAttribute('fill'),stroke:e.getAttribute('stroke')}));
      setPaint(element,target,base,'fills');setPaint(element,target,base,'strokes');
      addEdgeStrokes(s,element,source||n,target,base);
      if(target.type==='INSTANCE'&&target.name.startsWith('Icon')){
        const targetIcon=byNode(targetSVG,target.id);
        if(targetIcon&&source?.name===target.name){
          // Reuse the original SVG when icon identity is unchanged. This also
          // preserves hover strokes that are absent from the default export.
          const b=effectiveBounds(s,source),t=target.absoluteBoundingBox;
          const m=element.getCTM().inverse().multiply(s.svg.getCTM()).translate(b.x,b.y).scale(b.width/t.width,b.height/t.height).translate(exportOrigin.x-t.x,exportOrigin.y-t.y);
          const group=document.createElementNS(ns,'g');group.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
          for(const child of targetIcon.children)group.append(child.cloneNode(true));
          for(const defs of targetSVG.querySelectorAll(':scope > defs'))s.svg.append(defs.cloneNode(true));
          element.replaceChildren(group);
        }else iconPaints(element,targetIcon,base&&byNode(baseSVG,base.id));
      }
      if(transition?.type==='SMART_ANIMATE'&&!testMode)for(const a of before){const fill=a.e.getAttribute('fill'),stroke=a.e.getAttribute('stroke');if(a.fill!==fill&&a.fill&&fill&&!fill.startsWith('url'))animations.push(a.e.animate([{fill:a.fill},{fill}],{duration:transition.duration*1000,easing:ease(transition)}).finished.catch(()=>{}));if(a.stroke!==stroke&&a.stroke&&stroke)animations.push(a.e.animate([{stroke:a.stroke},{stroke}],{duration:transition.duration*1000,easing:ease(transition)}).finished.catch(()=>{}));}
    }
    // Preserve source click navigation; replace only the instance's internal variant actions.
    s.dynamicNodes=s.dynamicNodes.filter(v=>v.ownerId!==n.id);
    for(const targetNode of destinationRoot?.nodes || [])if(targetNode.id!==destination && targetNode.visible){
      const b=targetNode.bounds;
      s.dynamicNodes.push({...targetNode,id:n.id+'::'+targetNode.id,ownerId:n.id,variantSourceId:targetNode.id,variantRootId:destination,
        bounds:{x:n.bounds.x+b.x-targetOrigin.x,y:n.bounds.y+b.y-targetOrigin.y,width:b.width,height:b.height},ancestors:[n.id,...(n.ancestors||[])]});
    }
    paintRequestedHover(s);
    await Promise.all(animations);
  }
  function isDescendant(map,node,id){let p=node.parent;while(p){if(p===id)return true;p=map.get(p)?.parent;}return false;}
  function restoreHover(s,n) {
    const state=s.states.get(n.id);if(!state || state.hoverPrevious===null)return;
    const previous=state.hoverPrevious;state.hoverPrevious=null;++state.revision;
    if(previous==='original'){
      if(state.element&&state.original){const clone=state.original.cloneNode(true);state.element.replaceWith(clone);state.element=clone;}
      state.target=null;s.dynamicNodes=s.dynamicNodes.filter(v=>v.ownerId!==n.id);paintRequestedHover(s);
    }else applyState(s,n,previous,null).catch(report);
  }
  function getReactions(s,n) {
    const target=s.states.get(n.id)?.target;if(!target)return n.reactions;
    const stateReactions=roots.get(target)?.nodes.find(v=>v.id===target)?.reactions || [];
    const types=new Set(stateReactions.map(r=>r.trigger?.type));
    const originals=n.reactions.flatMap(r=>{
      if(!types.has(r.trigger?.type)){
        const actions=r.actions.filter(a=>a.navigation!=='CHANGE_TO');
        return actions.length||!r.actions.length?[{...r,actions}]:[];
      }
      const actions=r.actions.filter(a=>a.navigation!=='CHANGE_TO');
      return actions.length?[{...r,actions}]:[];
    });
    return [...stateReactions,...originals];
  }
  async function trigger(s,n,type) {
    if(s.disposed)return;
    const matches=getReactions(s,n).filter(r=>r.trigger?.type===type);
    // Source reactions can contain both a component change and frame navigation.
    for(const r of matches){if(s.disposed)break;const index=n.reactions.indexOf(r);await executeReaction(s,n,r,index>=0?n.reactionIds?.[index]:null);}
    if(type==='ON_CLICK'&&!s.disposed&&s.webHeader&&n.name==='Checkbox'){
      const rows=s.webRows.filter(row=>row.checkbox&&!row.filterHidden);
      if(n.id===s.webHeader.id){const active=checkboxSelected(s,n);for(const row of rows)await applyState(s,row.checkbox,checkboxVariant(row.checkbox,active),null);}
      else if(rows.some(row=>row.checkbox.id===n.id))await applyState(s,s.webHeader,checkboxVariant(s.webHeader,rows.every(row=>checkboxSelected(s,row.checkbox))),null);
      paintRequestedHover(s);
    }
  }
  async function executeReaction(s,n,reaction,id) {
    events.push({id,rootId:s.root.id,nodeId:n.id,trigger:reaction.trigger?.type,actions:reaction.actions,time:performance.now()});
    for(const action of reaction.actions){if(s.disposed)break;await act(s,n,action,reaction.trigger?.type==='ON_HOVER');}
  }
  async function animateFrames(old,next,transition) {
    if(!transition||testMode)return;
    const options={duration:transition.duration*1000,easing:ease(transition),fill:'both'};
    if(transition.type==='MOVE_IN'){
      const direction=transition.direction;const dx=direction==='LEFT'?next.root.width:direction==='RIGHT'?-next.root.width:0;
      const dy=direction==='TOP'?next.root.height:direction==='BOTTOM'?-next.root.height:0;
      const animation=next.el.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],options);
      await animation.finished;animation.cancel();return;
    }
    if(transition.type==='SMART_ANIMATE'&&old){
      // Opening the Upload menu changes only the dropdown. Responsive wrappers
      // make repeated SVG layer names unsuitable for whole-page matching here.
      if(old.windowLayout&&next.windowLayout){
        const menu=next.root.layers.find(n=>n.name==='Dropdown Menu'&&n.visible);
        if(menu&&!old.root.layers.some(n=>n.name==='Dropdown Menu'&&n.visible)){
          const layer=findLayer(next,menu);
          if(layer){const animation=layer.animate([{opacity:0},{opacity:1}],options);await animation.finished;animation.cancel();}
          return;
        }
        if(old.completionToast&&!next.completionToast){
          const toast=old.completionToast.cloneNode(true),m=old.svg.getCTM().inverse().multiply(old.completionToast.getCTM());
          toast.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);next.svg.append(toast);
          const animation=toast.animate([{opacity:1},{opacity:0}],options);
          await animation.finished;toast.remove();
        }
        // Sheets geometry is unchanged when the success message is dismissed.
        return;
      }
      // Match source hierarchy and names. Unchanged artwork remains fully opaque.
      const oldElements=new Map();
      const key=e=>{const parts=[];let p=e;while(p&&p!==old.svg&&p!==next.svg){if(p.dataset?.layerName){const siblings=[...(p.parentElement?.children||[])].filter(v=>v.dataset?.layerName===p.dataset.layerName);parts.unshift(p.dataset.layerName+'['+siblings.indexOf(p)+']');}p=p.parentElement;}return parts.slice(1).join('/');};
      for(const e of old.svg.querySelectorAll('[data-layer-name]')){const k=key(e);if(!oldElements.has(k))oldElements.set(k,e);}
      const tasks=[];
      for(const e of next.svg.querySelectorAll('[data-layer-name]')){
        const previous=oldElements.get(key(e));
        if(!previous){
          const parent=e.parentElement?.closest('[data-layer-name]');
          if(!parent || oldElements.has(key(parent))){const animation=e.animate([{opacity:0},{opacity:1}],options);tasks.push(animation.finished.then(()=>animation.cancel()).catch(()=>{}));}
          continue;
        }
        const a=elementBox(previous,old.svg),b=elementBox(e,next.svg);if(!a||!b||!b.width||!b.height)continue;
        if(Math.abs(a.x-b.x)+Math.abs(a.y-b.y)>0.25){const animation=e.animate([{transform:`translate(${a.x-b.x}px,${a.y-b.y}px)`},{transform:'translate(0,0)'}],options);tasks.push(animation.finished.then(()=>animation.cancel()).catch(()=>{}));}
      }
      await Promise.all(tasks);
    }
  }
  async function navigate(id,transition=null,mode='NAVIGATE',source=null,action=null) {
    const token=generation;const old=surfaces.at(-1);busy=true;
    const next=await createSurface(id);if(token!==generation){dispose(next);busy=false;return;}
    if(mode==='OVERLAY'){
      const b=next.root.overlayBackground;
      const backdrop=document.createElement('div');backdrop.className='overlay-backdrop';
      if(b?.color){const c=b.color;backdrop.style.background=`rgba(${c.r*255},${c.g*255},${c.b*255},${c.a})`;}
      stage.insertBefore(backdrop,next.el);next.backdrop=backdrop;
      const base=surfaces[0].root;let x=(base.width-next.root.width)/2,y=(base.height-next.root.height)/2;
      if(next.root.overlayPositionType==='MANUAL'&&source){const p=effectiveBounds(old,source);x=p.x+(action.overlayRelativePosition?.x||0);y=p.y+(action.overlayRelativePosition?.y||0);}
      if(old.windowLayout&&next.root.height>=base.height-1){y=0;next.overlayRightInset=Number.parseFloat(stage.style.width)-x-next.root.width;}
      next.el.style.left=x+'px';next.el.style.top=y+'px';next.overlayPosition={x,y};
      if(next.root.overlayBackgroundInteraction==='CLOSE_ON_CLICK_OUTSIDE'){
        backdrop.onclick=closeOverlay;
        next.el.addEventListener('click',e=>{if(busy||next.disposed)return;const p=pointerPosition(next,e);const children=next.root.layers.filter(n=>n.parent===id&&n.visible);if(!children.some(n=>contains(effectiveBounds(next,n),p.x,p.y)))closeOverlay();});
      }
      surfaces.push(next);
    }else if(surfaces.length>1&&(mode==='SWAP'||(mode==='NAVIGATE'&&old.drawerLayout&&next.drawerLayout))){
      // Some exported wizard links use NAVIGATE rather than SWAP. Keep those
      // steps inside the existing drawer; only a destination outside the wizard
      // (such as Sheets after publishing) replaces the full page.
      next.backdrop=old.backdrop;old.backdrop=null;next.overlayPosition=old.overlayPosition;
      next.overlayRightInset=old.overlayRightInset;
      next.el.style.left=(next.overlayPosition?.x||0)+'px';next.el.style.top=(next.overlayPosition?.y||0)+'px';surfaces[surfaces.length-1]=next;
    }else{
      if(old)history.push(old.root.id);
      // Navigate is a full-screen Figma action, including when initiated in an overlay.
      for(const s of surfaces.slice(0,-1))dispose(s);surfaces.length=0;surfaces.push(next);
    }
    fit();
    next.el.style.visibility='visible';
    if(mode!=='OVERLAY'){
      if(action?.resetScrollPosition===false && old)for(let i=0;i<next.scrolls.length;i++){const prior=old.scrolls[i];if(prior)scrollBy(next,next.scrolls[i],prior.x,prior.y);}
      if(old)old.el.style.pointerEvents='none';
    }
    await animateFrames(old,next,transition);
    if(mode!=='OVERLAY'&&old)dispose(old);
    busy=false;
    if(next.dismissUploadAfterTransition){await navigate(data.source.startNodeId);return;}
    next.initialFocus?.focus({preventScroll:true});armTimers(next);
    // Preload only immediate graph destinations. This stays entirely local.
    for(const n of next.root.nodes)for(const r of n.reactions)for(const a of r.actions)if(a.destinationId)load(a.destinationId).catch(report);
  }
  async function closeOverlay() {if(surfaces.length<2)return;dispose(surfaces.pop());fit();}
  async function act(s,n,a,hover=false) {
    if(a.type==='OPEN_TASK_FLOW'){await navigate(data.source.startNodeId);window.TaskFlow.open();return;}
    if(a.type==='CLOSE')return closeOverlay();
    if(a.type==='BACK'){const id=history.pop();if(id)return navigate(id);return;}
    if(a.type!=='NODE')throw Error('Unsupported extracted action '+a.type);
    if(a.navigation==='CHANGE_TO')return applyState(s,n,a.destinationId,a.transition,hover);
    return navigate(a.destinationId,a.transition,a.navigation,n,a);
  }
  async function restart(){window.SheetFilters?.reset();generation++;fieldValues.clear();tradeValues.clear();sheetViews.clear();for(const s of surfaces)dispose(s);surfaces.length=0;history.length=0;busy=false;await navigate(data.source.startNodeId);}
  for(const key of Object.keys(config))if(config[key]){document.getElementById('controls').hidden=false;document.getElementById(key==='frameId'?'frame-id':key).hidden=false;}
  document.getElementById('restart').onclick=()=>restart().catch(report);
  document.getElementById('fullscreen').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
  document.getElementById('hotspots').onclick=()=>stage.classList.toggle('show-hotspots');
  addEventListener('resize',fit);
  window.prototypeRuntime={
    ready:null,restart, data, events, failures,
    get currentFrame(){return surfaces.at(-1)?.root.id;},get scale(){return scale;},get busy(){return busy;},
    get surfaces(){return surfaces;},setTestMode(value){testMode=value;for(const s of surfaces)s.timers.forEach(clearTimeout);},
    layer(rootId,nodeId){const s=surfaces.find(s=>s.root.id===rootId),n=s?.layerMap.get(nodeId);return n?findLayer(s,n):null;},
    bounds(rootId,nodeId){const s=surfaces.find(s=>s.root.id===rootId),n=s?.layerMap.get(nodeId);return n?effectiveBounds(s,n):null;},
    async pointer(rootId,type,p){
      const s=surfaces.find(s=>s.root.id===rootId);if(!s||s.disposed||busy)return;
      if(type==='leave'){s.webPointer=null;if(s.hover){const n=s.hover;s.hover=null;restoreHover(s,n);}paintRequestedHover(s);return;}
      s.webPointer=p;paintRequestedHover(s);
      const candidates=hit(s,p,true);
      if(type==='click'){const n=candidates.find(n=>getReactions(s,n).some(r=>r.trigger?.type==='ON_CLICK'&&r.actions.length));if(n)await trigger(s,n,'ON_CLICK');return;}
      const retained=s.hover&&s.states.get(s.hover.id)?.hoverPrevious!==null&&candidates.some(n=>n.id===s.hover.id||n.ownerId===s.hover.id);
      const n=retained?s.hover:candidates.find(n=>getReactions(s,n).some(r=>r.trigger?.type==='ON_HOVER'&&r.actions.length));
      if(n?.id===s.hover?.id)return;
      if(s.hover){const previous=s.hover;s.hover=null;restoreHover(s,previous);}
      if(n){s.hover=n;await trigger(s,n,'ON_HOVER');}
    },
    async inspectFrame(id){generation++;for(const s of surfaces)dispose(s);surfaces.length=0;await navigate(id);},
    async dispatchReaction(id){const row=inventory.get(id);if(!row)throw Error('Unknown reaction '+id);let s=surfaces.at(-1);if(s?.root.id!==row.rootId)await this.inspectFrame(row.rootId);s=surfaces.at(-1);const n=s.root.nodes.find(n=>n.id===row.sourceNode);const i=n.reactionIds.indexOf(id);await executeReaction(s,n,n.reactions[i],id);return {frame:this.currentFrame,state:s.states.get(n.id)?.target||null,overlays:surfaces.length-1};},
    diagnostics(){return {frame:this.currentFrame,scale,busy,failures:[...failures],surfaces:surfaces.map(s=>({id:s.root.id,scrolls:s.scrolls.map(v=>({id:v.node.id,x:v.x,y:v.y,maxX:v.maxX,maxY:v.maxY})),states:[...s.states].map(([id,v])=>({id,target:v.target})),unmapped:s.root.nodes.filter(n=>n.visible&&n.reactions.some(r=>r.actions.some(a=>a.navigation==='CHANGE_TO'))&&!findLayer(s,n)).map(n=>n.id)}))};}
  };
  window.prototypeRuntime.ready=restart().catch(report);
})();
