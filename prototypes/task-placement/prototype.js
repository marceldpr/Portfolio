/* Read-only Figma export runtime. No services, credentials, or external resources. */
(() => {
  'use strict';
  const data = window.FIGMA_PROTOTYPE_DATA;
  const roots = new Map(data.roots.map(r => [r.id, r]));
  const inventory = new Map(data.inventory.map(i => [i.id, i]));
  const stage = document.getElementById('stage');
  const device = document.getElementById('device');
  const assets = new Map(), pending = new Map();
  const surfaces = [], history = [], events = [], failures = [], componentMemory=new Map();
  let serial = 0, scale = 1, generation = 0, busy = false, testMode = false;
  let stationaryNavigation = null;
  let taskPlacement = null;
  let communicationReturn = null;
  const ns = 'http://www.w3.org/2000/svg';
  // Directional header references: down 18664:38414, up 18664:39256.
  // The photo scrolls with the feed; the status bar remains above it.
  const directionalHeaderPhotos = new Map([
    ['17931:15475','17931:15481'], ['17931:19598','17931:19609'],
    ['18110:64753','18110:64759'], ['18252:17109','18252:17115'],
    ['18391:35506','18391:35512']
  ]);
  const parameters = new URLSearchParams(location.search);
  const config = { restart: false, fullscreen: false, hotspots: false, frameId: false,
    ...window.PROTOTYPE_CONFIG };
  if (parameters.get('debug') === '1') Object.keys(config).forEach(k => config[k] = true);
  for (const k of Object.keys(config)) if (parameters.has(k)) config[k] = parameters.get(k) === '1';
  const byNode = (root, id) => [...root.querySelectorAll('[data-node-id]')].find(e => e.namespaceURI===ns && e.dataset.nodeId === id);
  const rect = (b, origin = {x:0,y:0}) => ({x:b.x-origin.x,y:b.y-origin.y,width:b.width,height:b.height});
  const contains = (b,x,y) => x>=b.x && y>=b.y && x<b.x+b.width && y<b.y+b.height;
  const actionable = r => r.actions.some(a=>a.type!=='NODE'||Boolean(a.destinationId));
  const cssColor = p => !p ? 'none' : p.type === 'SOLID' ? `rgba(${Math.round(p.color.r*255)},${Math.round(p.color.g*255)},${Math.round(p.color.b*255)},${p.opacity ?? 1})` : null;
  const paint = list => (list || []).find(p => p.visible !== false && p.opacity !== 0);
  const signature = list => JSON.stringify((list||[]).map(({type,color,opacity,visible})=>({type,color,opacity,visible})));
  function ease(t) {
    const e=t?.easing||{},b=e.easingFunctionCubicBezier;
    if(b)return `cubic-bezier(${b.x1},${b.y1},${b.x2},${b.y2})`;
    if(e.easingFunctionSpring){
      const {mass,stiffness,damping,initialVelocity=0}=e.easingFunctionSpring;
      const w=Math.sqrt(stiffness/mass),z=damping/(2*Math.sqrt(stiffness*mass)),values=[];
      for(let i=0;i<=100;i++){
        const time=i/100*t.duration;let remaining;
        if(z<1){const d=w*Math.sqrt(1-z*z);remaining=Math.exp(-z*w*time)*(Math.cos(d*time)+(z*w-initialVelocity)/d*Math.sin(d*time));}
        else if(Math.abs(z-1)<1e-6)remaining=(1+(w-initialVelocity)*time)*Math.exp(-w*time);
        else{const a=-w*(z-Math.sqrt(z*z-1)),b=-w*(z+Math.sqrt(z*z-1)),c=(-initialVelocity-b)/(a-b);remaining=c*Math.exp(a*time)+(1-c)*Math.exp(b*time);}
        values.push((i===100?1:1-remaining).toFixed(6)+' '+i+'%');
      }
      return 'linear('+values.join(',')+')';
    }
    return {EASE_OUT:'cubic-bezier(0,0,0.58,1)',EASE_IN:'cubic-bezier(0.42,0,1,1)',EASE_IN_AND_OUT:'cubic-bezier(0.42,0,0.58,1)',LINEAR:'linear',
      EASE_IN_BACK:'cubic-bezier(0.6,-0.28,0.735,0.045)',EASE_OUT_BACK:'cubic-bezier(0.175,0.885,0.32,1.275)',EASE_IN_AND_OUT_BACK:'cubic-bezier(0.68,-0.55,0.265,1.55)',
      SLOW:'cubic-bezier(0.16,1.16,0.3,1)',GENTLE:'cubic-bezier(0.25,0.8,0.25,1)',QUICK:'cubic-bezier(0.2,0.9,0.3,1)',BOUNCY:'cubic-bezier(0.2,1.5,0.5,1)'}[e.type]||'linear';
  }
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
    const script = document.createElement('script'); script.src = 'screens/'+id.replaceAll(':','-')+'.js';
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
    const direct=byNode(surface.el,node.id);
    const b=effectiveBounds(surface,{...node,bounds:node.bounds || node.absoluteBoundingBox});
    if (direct&&(direct.dataset.stateOwner||['COMPONENT','INSTANCE'].includes(node.type)||node.id===surface.root.id)) return direct;
    if (direct) {
      const q=elementBox(direct,surface.svg);
      if (!q || (q.x>=b.x-3 && q.y>=b.y-3 && q.x<b.x+b.width-.5 && q.y<b.y+b.height-.5)) return direct;
    }
    const candidates=[...surface.el.querySelectorAll('[data-svg-id]')].filter(e=>e.dataset.svgId===node.name || e.dataset.svgId?.replace(/_\d+$/,'')===node.name);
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
    const bezel=14, width=base.width+bezel*2, height=base.height+bezel*2;
    const margin=innerWidth<480?8:24;
    scale=Math.max(0.01,Math.min(1,(innerWidth-margin*2)/width,(innerHeight-margin*2)/height));
    Object.assign(device.style,{width:width+'px',height:height+'px',transform:`scale(${scale})`,left:(innerWidth-width*scale)/2+'px',top:(innerHeight-height*scale)/2+'px'});
    Object.assign(stage.style,{width:base.width+'px',height:base.height+'px',position:'absolute',left:bezel+'px',top:bezel+'px',background:'white'});
    document.getElementById('frame-id').textContent=surfaces.at(-1)?.root.id || '';
  }
  function effectiveBounds(s,n) {
    const b=rect(s.boundsOverrides?.get(n.id)||n.bounds,s.root.absoluteBoundingBox);
    for(const pinned of s.pinned||[])if(n.id===pinned.id||n.ancestors?.includes(pinned.id)){b.x+=pinned.dx;b.y+=pinned.dy;}
    for (const scroll of s.scrolls) if (n.ancestors?.includes(scroll.node.id) && !scroll.fixedIds.some(id=>n.id===id||n.ancestors.includes(id))) {b.x-=scroll.x;b.y-=scroll.y;}
    return b;
  }
  function unclipped(s,n,x,y) {
    const header=s.scrollHeader;
    if(header){
      const control=n.id===header.controls.id||n.ancestors?.includes(header.controls.id)||n.ownerId&&s.layerMap.get(n.ownerId)?.ancestors?.includes(header.controls.id);
      if(control&&header.mode==='down')return false;
      if(!control&&header.mode!=='rest'&&n.ancestors?.includes(header.scroll.node.id)&&y<(header.mode==='up'?header.upHeight:header.downHeight))return false;
    }
    const pinned=s.pinned?.find(v=>n.id===v.id||n.ancestors?.includes(v.id));
    for (const id of n.ancestors || []) {
      if(pinned&&id!==pinned.id&&!s.layerMap.get(id)?.ancestors?.includes(pinned.id))continue;
      const scroll=s.scrolls.find(v=>v.node.id===id);
      if (scroll && !scroll.fixedIds.some(fixed=>n.id===fixed||n.ancestors.includes(fixed)) && !contains(scrollViewport(s,scroll),x,y)) return false;
      const ancestor=s.layerMap.get(id);
      if (ancestor?.clipsContent && !s.unclippedNodes?.has(id) && !contains(effectiveBounds(s,ancestor),x,y)) return false;
    }
    return true;
  }
  function scrollViewport(s,scroll) {
    return scroll.presentationViewport||effectiveBounds(s,scroll.node);
  }
  async function setupDirectionalHeader(s) {
    const photo=s.layerMap.get(directionalHeaderPhotos.get(s.root.id));
    const scroll=photo?s.scrolls.find(v=>v.maxY&&photo.ancestors.includes(v.node.id)):
      s.scrolls.filter(v=>v.maxY&&effectiveBounds(s,v.node).y<s.root.height&&effectiveBounds(s,v.node).y>=0).sort((a,b)=>effectiveBounds(s,a.node).y-effectiveBounds(s,b.node).y||a.node.ancestors.length-b.node.ancestors.length)[0];
    if(!scroll)return;
    const status=s.root.layers.find(n=>n.visible&&n.name==='Status Bar'&&Math.abs(n.bounds.y-s.root.absoluteBoundingBox.y-14)<1);
    const controls=photo?s.root.layers.find(n=>n.visible&&n.name==='Group 42'&&!n.ancestors.includes(scroll.node.id)):
      s.root.layers.filter(n=>n.visible&&['Navigation Bar','Headers'].includes(n.name)&&n.bounds&&n.bounds.width>=300&&n.bounds.height<=56&&effectiveBounds(s,n).y>=0&&effectiveBounds(s,n).y+ n.bounds.height<=Math.max(110,effectiveBounds(s,scroll.node).y)&&(!n.ancestors.includes(scroll.node.id)||scroll.fixedIds.includes(n.id))).sort((a,b)=>effectiveBounds(s,b).y-effectiveBounds(s,a).y||a.ancestors.length-b.ancestors.length)[0];
    if(!controls)return;
    // Bottom-sheet actions stay fixed; only full-page headers follow scroll direction.
    if(controls.name==='Headers'&&controls.ancestors.some(id=>s.layerMap.get(id)?.name==='Frame 43')){s.fixedPanelHeader=controls.id;return;}
    const controlsElement=findLayer(s,controls),statusElement=status&&findLayer(s,status);
    if(!controlsElement||(status&&!statusElement))return;
    const downHeight=status?47:0,upControlsY=effectiveBounds(s,controls).y;
    const upHeight=upControlsY+controls.bounds.height+8;
    const layer=document.createElementNS(ns,'g');layer.dataset.directionalHeader='true';
    const glass=document.createElement('div');glass.className='directional-status-backdrop';glass.style.height=downHeight+'px';
    const dark=s.root.id==='17931:19598';
    if(dark)glass.classList.add('dark');
    // CSS has no progressive background blur; sample the source 24-to-0 radius.
    for(let i=0;i<16;i++){const band=document.createElement('div'),radius=12*(1-(i+.5)/16),start=i*100/16,end=(i+1)*100/16;Object.assign(band.style,{position:'absolute',inset:0,backdropFilter:`blur(${radius}px)`,webkitBackdropFilter:`blur(${radius}px)`,maskImage:`linear-gradient(to bottom,transparent ${start}%,black ${start}%,black ${end}%,transparent ${end}%)`});glass.append(band);}
    const tint=document.createElement('div');tint.className='directional-status-tint';glass.append(tint);
    const background=document.createElementNS(ns,'g');
    const backgroundAsset=devicePixelRatio>1?'assets/scroll-header-up-2x.png':'assets/scroll-header-up.png';
    // Keep the exported status bar fixed and move only the button row. Stretch
    // a clean background scanline into the gap without stretching any controls.
    function headerSlice(y,height,sourceY,sourceHeight){
      const slice=document.createElementNS(ns,'svg'),image=document.createElementNS(ns,'image');
      for(const [key,value]of Object.entries({x:0,y,width:402,height,viewBox:`0 ${sourceY} 402 ${sourceHeight}`,preserveAspectRatio:'none',overflow:'hidden'}))slice.setAttribute(key,value);
      for(const [key,value]of Object.entries({x:0,y:0,width:402,height:87,href:backgroundAsset}))image.setAttribute(key,value);
      slice.append(image);background.append(slice);
    }
    headerSlice(0,47,0,47);
    if(upControlsY>47)headerSlice(47,upControlsY-47,46,1);
    headerSlice(upControlsY,40,47,40);
    layer.append(background);
    const nativeBackground=document.createElementNS(ns,'rect');
    const gradient=document.createElementNS(ns,'linearGradient');gradient.id='header-gradient-'+(++serial);
    for(const [key,value]of Object.entries({x1:0,y1:0,x2:0,y2:1}))gradient.setAttribute(key,value);
    for(const [offset,color]of [['0%','#2c2c2e'],['100%','#1c1c1e']]){const stop=document.createElementNS(ns,'stop');stop.setAttribute('offset',offset);stop.setAttribute('stop-color',color);gradient.append(stop);}
    const defs=document.createElementNS(ns,'defs');defs.append(gradient);layer.append(defs);
    for(const [key,value]of Object.entries({x:0,y:0,width:s.root.width,height:upHeight,fill:'url(#'+gradient.id+')'}))nativeBackground.setAttribute(key,value);
    layer.append(nativeBackground);
    function lift(element){
      const position=s.svg.getCTM().inverse().multiply(element.parentElement.getCTM()),wrapper=document.createElementNS(ns,'g');
      wrapper.setAttribute('transform',`matrix(${position.a} ${position.b} ${position.c} ${position.d} ${position.e} ${position.f})`);
      wrapper.append(element);layer.append(wrapper);return wrapper;
    }
    const statusWrapper=statusElement?lift(statusElement):document.createElementNS(ns,'g'),controlsWrapper=lift(controlsElement),originalTransform=controlsWrapper.getAttribute('transform');
    const headerSVG=document.createElementNS(ns,'svg');
    headerSVG.classList.add('directional-header-artwork');headerSVG.setAttribute('width',s.root.width);headerSVG.setAttribute('height',s.root.height);headerSVG.setAttribute('viewBox',`0 0 ${s.root.width} ${s.root.height}`);
    headerSVG.append(layer);s.el.append(glass,headerSVG);
    const pin={id:controls.id,dx:0,dy:0};s.pinned.push(pin);
    s.scrollHeader={scroll,controls,status,layer,glass,background,nativeBackground,statusWrapper,controlsWrapper,controlsElement,originalTransform,pin,mode:'rest',downHeight,upHeight,upControlsY,bitmap:!!photo&&s.root.id!=='17931:19598'};
    if(!photo){
      const fill=s.root.fills?.find(v=>v.type==='SOLID'&&v.visible!==false)?.color;
      const color=fill?`rgb(${Math.round(fill.r*255)} ${Math.round(fill.g*255)} ${Math.round(fill.b*255)})`:'#f2f2f7';
      nativeBackground.setAttribute('fill',color);nativeBackground.setAttribute('height',upHeight);
      // Reveal the live artwork across the screen whenever the header changes.
      s.scrollHeader.generalized=true;
    }
    if(s.scrollHeader.bitmap){const preload=new Image();preload.src=backgroundAsset;await preload.decode();}
    updateDirectionalHeader(s);
  }
  function updateDirectionalHeader(s) {
    const h=s.scrollHeader;if(!h)return;
    const active=h.scroll.x||h.scroll.y||h.directionScroll?.y,up=h.mode==='up',rest=!active;
    h.mode=rest?'rest':h.mode;
    h.layer.setAttribute('mask',rest&&s.raster?'url(#'+s.raster.liveMask.id+')':'');
    h.glass.style.display=!rest&&!up?'':'none';
    h.background.style.display=!rest&&up&&h.bitmap?'':'none';
    h.nativeBackground.style.display=!rest&&up&&!h.bitmap?'':'none';
    h.statusWrapper.style.display=!rest&&up&&h.bitmap?'none':'';
    h.pin.dy=!rest&&up?h.upControlsY-(h.controls.bounds.y-s.root.absoluteBoundingBox.y):0;
    h.controlsWrapper.setAttribute('transform',`translate(0 ${h.pin.dy}) ${h.originalTransform}`);
    h.controlsWrapper.style.display=!rest&&!up?'none':'';
    h.controlsElement.style.visibility=!rest&&up&&h.bitmap?'hidden':'';
    for(const n of s.root.nodes)if(n.id===h.controls.id||n.ancestors.includes(h.controls.id)){const hotspot=s.hotspots.get(n.id);if(hotspot)hotspot.hidden=!rest&&!up;}
    // Expanded menu states are still the original interactive SVG, above the bitmap.
    for(const [id,state]of s.states){const node=s.layerMap.get(id);if(node&&(node.id===h.controls.id||node.ancestors.includes(h.controls.id))&&state.element)state.element.style.visibility=state.target?'visible':'';}
  }
  function makeHotspots(s) {
    for (const n of s.root.nodes) {
      if (!n.visible || !n.reactions.length || (n.id===s.root.id&&!n.reactions.some(r=>r.trigger?.type!=='AFTER_TIMEOUT'&&actionable(r)))) continue;
      const b=effectiveBounds(s,n),button=document.createElement('button');
      button.className='hit-region'; button.dataset.nodeId=n.id;button.dataset.actionable=String(n.reactions.some(actionable));
      button.setAttribute('aria-label',n.name);button.tabIndex=n.reactions.some(r=>r.trigger?.type==='ON_CLICK'&&r.actions.length)?0:-1;
      Object.assign(button.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
      button.addEventListener('click',e=>{if(e.detail===0)trigger(s,n,'ON_CLICK').catch(report);});
      s.el.append(button);s.hotspots.set(n.id,button);
    }
  }
  function setupScrolling(s) {
    const sheet=data.presentation.directionalHeader.sheetPages?.[s.root.id];
    s.unclippedNodes=new Set(sheet?[sheet.list]:[]);
    if(sheet){const list=findLayer(s,s.layerMap.get(sheet.list));list?.removeAttribute('clip-path');}
    const candidates=s.root.nodes.filter(n=>n.visible&&n.overflowDirection&&n.overflowDirection!=='NONE'&&(!sheet||n.id!==sheet.list&&n.id!==sheet.container));
    if(sheet)candidates.unshift({...s.layerMap.get(sheet.container),overflowDirection:'VERTICAL',numberOfFixedChildren:0});
    for (const n of candidates) {
      const layer=findLayer(s,n);if (!layer) continue;
      const metadata=s.layerMap.get(n.id),childIds=metadata?.children || [];
      const fixedIds=sheet&&n.id===sheet.container?sheet.fixed:childIds.slice(childIds.length-(n.numberOfFixedChildren||0));
      const children=s.root.layers.filter(v=>v.visible&&v.bounds&&v.ancestors.includes(n.id)&&!fixedIds.some(id=>id===v.id||v.ancestors.includes(id))).map(v=>{
        let b={...(s.boundsOverrides.get(v.id)||v.bounds)};
        for(const id of v.ancestors){if(id===n.id)break;const a=s.layerMap.get(id);if(s.unclippedNodes.has(id)||!a?.bounds||(!a.clipsContent&&(!a.overflowDirection||a.overflowDirection==='NONE')))continue;
          const right=Math.min(b.x+b.width,a.bounds.x+a.bounds.width),bottom=Math.min(b.y+b.height,a.bounds.y+a.bounds.height);b.x=Math.max(b.x,a.bounds.x);b.y=Math.max(b.y,a.bounds.y);b.width=Math.max(0,right-b.x);b.height=Math.max(0,bottom-b.y);
        }
        return {...v,bounds:b};
      }).filter(v=>v.bounds.width>0&&v.bounds.height>0);
      const right=Math.max(n.bounds.x+n.bounds.width,...children.map(v=>v.bounds.x+v.bounds.width));
      const contentEnd=data.presentation.directionalHeader.contentEnds?.[n.id];
      const last=contentEnd&&s.layerMap.get(contentEnd.lastNode);
      const bottom=last?last.bounds.y+last.bounds.height+(contentEnd.padding||0):Math.max(n.bounds.y,...children.map(v=>v.bounds.y+v.bounds.height));
      const maxX=n.overflowDirection.includes('HORIZONTAL') || n.overflowDirection==='BOTH' ? right-n.bounds.x-n.bounds.width:0;
      const box=effectiveBounds(s,n),footer=bottomNavigation(s)?.bounds;
      const visibleBottom=directionalHeaderPhotos.has(s.root.id)||s.scrolls.some(v=>n.ancestors.includes(v.node.id))?box.y+box.height:Math.min(box.y+box.height,footer?footer.y-8:s.root.height);
      if(box.y>=s.root.height||visibleBottom<=box.y)continue;
      const maxY=n.overflowDirection.includes('VERTICAL') || n.overflowDirection==='BOTH' ? Math.max(0,bottom-s.root.absoluteBoundingBox.y-visibleBottom):0;
      if (maxX<.01 && maxY<.01) continue;
      const scroll={node:n,layer,fixedIds,x:0,y:0,maxX,maxY,presentationViewport:{...box,height:visibleBottom-box.y}};
      if(n.clipsContent){const clip=document.createElementNS(ns,'clipPath'),clipRect=document.createElementNS(ns,'rect');
      clip.id='scroll-clip-'+(++serial);clip.setAttribute('clipPathUnits','userSpaceOnUse');
      const viewport=scrollViewport(s,scroll),clipMatrix=layer.getCTM().inverse().multiply(s.svg.getCTM());
      for(const [k,v] of Object.entries({...viewport,transform:`matrix(${clipMatrix.a} ${clipMatrix.b} ${clipMatrix.c} ${clipMatrix.d} ${clipMatrix.e} ${clipMatrix.f})`}))clipRect.setAttribute(k,v);
      clip.append(clipRect);const clipDefs=document.createElementNS(ns,'defs');clipDefs.append(clip);s.svg.append(clipDefs);layer.setAttribute('clip-path','url(#'+clip.id+')');}
      const content=document.createElementNS(ns,'g');content.dataset.scrollContent=n.id;
      const fixedElements=new Set(fixedIds.map(id=>findLayer(s,s.layerMap.get(id))).filter(Boolean));
      // Keep the source clip and stationary background on the viewport group.
      for (const child of [...layer.children]) if (child.localName==='g' && !fixedElements.has(child)) content.append(child);
      if (!content.children.length) continue;
      let container=content;
      if(fixedIds.length&&layer.hasAttribute('clip-path')){
        container=document.createElementNS(ns,'g');container.setAttribute('clip-path',layer.getAttribute('clip-path'));layer.removeAttribute('clip-path');container.append(content);
      }
      layer.insertBefore(container,[...layer.children].find(child=>fixedElements.has(child))||null);
      s.scrolls.push({...scroll,content});
    }
  }
  function scrollBy(s,scroll,dx,dy) {
    const x=Math.max(0,Math.min(scroll.maxX,scroll.x+dx));const y=Math.max(0,Math.min(scroll.maxY,scroll.y+dy));
    if (x===scroll.x&&y===scroll.y) return false;
    if(s.scrollHeader&&(s.scrollHeader.scroll===scroll||scroll.node.ancestors.includes(s.scrollHeader.scroll.node.id))&&y!==scroll.y){s.scrollHeader.directionScroll=scroll;s.scrollHeader.mode=y===0&&s.scrollHeader.scroll.y===0?'rest':y>scroll.y?'down':'up';}
    scroll.x=x;scroll.y=y;if(x||y)scroll.content.setAttribute('transform',`translate(${-x} ${-y})`);else scroll.content.removeAttribute('transform');
    updateRasterMask(s);
    for (const n of s.root.nodes) {const e=s.hotspots.get(n.id);if(e){const b=effectiveBounds(s,n);e.style.left=b.x+'px';e.style.top=b.y+'px';}}
    return true;
  }
  function pointerPosition(s,e) {const b=s.el.getBoundingClientRect();return {x:(e.clientX-b.left)/scale,y:(e.clientY-b.top)/scale};}
  function hit(s,p,unrestricted=false) {
    const nodes=[...s.root.nodes,...s.dynamicNodes];
    return nodes.filter(n=>n.visible && n.reactions.length && n.bounds && contains(effectiveBounds(s,n),p.x,p.y)&&(unrestricted||unclipped(s,n,p.x,p.y))).sort((a,b)=>(b.ancestors?.length||0)-(a.ancestors?.length||0)||nodes.indexOf(b)-nodes.indexOf(a));
  }
  function productMenu(s) {
    for(const [id,state] of s.states){
      const parts={
        '17931:24885':{panel:'17931:24887',selected:'17931:24910'},
        '17931:24807':{panel:'17931:24809',selected:'17931:24833'}
      }[state.target];
      if(!parts)continue;
      const owner=s.layerMap.get(id),variant=roots.get(state.target),box=effectiveBounds(s,owner);
      const bounds=nodeId=>{const b=variant.layers.find(n=>n.id===nodeId).bounds;return{x:box.x+b.x-variant.absoluteBoundingBox.x,y:box.y+b.y-variant.absoluteBoundingBox.y,width:b.width,height:b.height};};
      return{owner,dismiss:p=>!contains(bounds(parts.panel),p.x,p.y)||contains(bounds(parts.selected),p.x,p.y)};
    }
    return null;
  }
  function choose(s,p,type) {
    const menu=productMenu(s);
    if(menu?.dismiss(p))return;
    return hit(s,p).find(n=>(!menu||n.ownerId===menu.owner.id)&&getReactions(s,n).some(r=>r.trigger?.type===type&&actionable(r)));
  }
  async function placementArtwork(frameId,nodeId) {
    const source=parse(await load(frameId));source.style.visibility='hidden';stage.append(source);
    try{
      const root=roots.get(frameId),element=byNode(source,nodeId),box=rect(root.layers.find(n=>n.id===nodeId).bounds,exportOrigin(source,root)),matrix=source.getCTM().inverse().multiply(element.getCTM());
      const svg=document.createElementNS(ns,'svg');
      for(const [key,value]of Object.entries({width:box.width,height:box.height,viewBox:`${box.x} ${box.y} ${box.width} ${box.height}`}))svg.setAttribute(key,value);
      for(const defs of source.querySelectorAll(':scope > defs'))svg.append(defs.cloneNode(true));
      const artwork=element.cloneNode(true);artwork.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);svg.append(artwork);
      return{svg,width:box.width,height:box.height};
    }finally{source.remove();}
  }
  function clearPlacementPreview(s) {
    ++s.placementPreviewRevision;s.placementPreview?.remove();s.placementPreview=null;s.pendingPlacement=null;
  }
  async function previewTaskPlacement(s,point) {
    const settings=data.presentation.taskPlacement,box=effectiveBounds(s,s.layerMap.get(settings.sheetHitRegion));
    if(!contains(box,point.x,point.y))return;
    const revision=(s.placementPreviewRevision||0)+1;s.placementPreviewRevision=revision;
    const pending={x:(point.x-box.x)/box.width,y:(point.y-box.y)/box.height};
    const config=settings.confirmation;
    const [menu,marker]=await Promise.all([placementArtwork(config.sourceFrame,config.menuNode),placementArtwork(config.markerSourceFrame,config.markerNode)]);
    if(s.disposed||s.placementPreviewRevision!==revision)return;
    s.placementPreview?.remove();s.pendingPlacement=pending;
    const host=document.createElement('div');host.className='placement-preview';
    const pin=document.createElement('div');pin.className='placement-preview-marker';
    Object.assign(pin.style,{left:point.x-marker.width/2+'px',top:point.y-marker.height/2+'px',width:marker.width+'px',height:marker.height+'px'});pin.append(marker.svg);
    const panel=document.createElement('div');panel.className='placement-confirmation';panel.setAttribute('role','group');panel.setAttribute('aria-label','Confirm item placement');
    // Keep the bubble above the chosen point, including near the sheet edges.
    const x=Math.max(8,Math.min(point.x-menu.width/2,s.root.width-menu.width-8)),y=point.y-menu.height-20;
    for(const material of menu.svg.querySelectorAll('[data-layer-name="Thick"] rect')){
      material.setAttribute('fill',config.background);material.removeAttribute('fill-opacity');material.removeAttribute('style');
    }
    for(const blur of menu.svg.querySelectorAll('foreignObject'))blur.remove();
    const tail=byNode(menu.svg,config.tailNode);tail.setAttribute('transform',`translate(${point.x-x-menu.width/2} 0)`);
    Object.assign(panel.style,{left:x+'px',top:y+'px',width:menu.width+'px',height:menu.height+'px'});menu.svg.setAttribute('aria-hidden','true');panel.append(menu.svg);
    for(const label of ['Place','Cancel']){
      const button=document.createElement('button');button.textContent=label;button.setAttribute('aria-label',label);button.className='placement-action';
      button.addEventListener('pointerdown',e=>e.stopPropagation());button.addEventListener('pointerup',e=>e.stopPropagation());
      button.onclick=e=>{
        e.stopPropagation();if(busy||s.disposed||!s.pendingPlacement)return;
        const selected=s.pendingPlacement;clearPlacementPreview(s);
        if(label==='Place'){
          taskPlacement=selected;
          const node=s.root.nodes.find(n=>n.id===settings.sheetHitRegion);trigger(s,node,'ON_CLICK').catch(report);
        }
      };
      panel.append(button);
    }
    host.append(pin,panel);s.el.append(host);s.placementPreview=host;
  }
  async function replacePlacementSuccess(s) {
    const settings=data.presentation.taskPlacement.success;if(s.root.id!==settings.frameId)return;
    const node=s.layerMap.get(settings.targetNode),old=findLayer(s,node),before=effectiveBounds(s,node);
    const source=await placementArtwork(settings.sourceFrame,settings.sourceNode),box={x:(s.root.width-source.width)/2,y:before.y,width:source.width,height:source.height};
    const wrapper=document.createElementNS(ns,'g'),matrix=old.parentElement.getCTM().inverse().multiply(s.svg.getCTM());
    wrapper.dataset.nodeId=node.id;wrapper.dataset.placementSuccess='true';wrapper.setAttribute('role','status');wrapper.setAttribute('aria-label',settings.message);
    wrapper.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
    source.svg.setAttribute('x',box.x);source.svg.setAttribute('y',box.y);wrapper.append(source.svg);old.replaceWith(wrapper);
    s.boundsOverrides.set(node.id,{...box,x:box.x+s.root.absoluteBoundingBox.x,y:box.y+s.root.absoluteBoundingBox.y});
    for(const b of [before,box])s.localLayoutBoxes.push({x:b.x-4,y:b.y-4,width:b.width+8,height:b.height+8});
  }
  function moveArtwork(s,element,dx,dy) {
    const parent=element.parentElement,m=parent.getCTM().inverse().multiply(s.svg.getCTM());
    const origin=new DOMPoint(0,0).matrixTransform(m),target=new DOMPoint(dx,dy).matrixTransform(m);
    const wrapper=document.createElementNS(ns,'g');wrapper.setAttribute('transform',`translate(${target.x-origin.x} ${target.y-origin.y})`);
    element.replaceWith(wrapper);wrapper.append(element);
  }
  async function expandDescription(s) {
    if(s.root.id!=='18110:63633')return;
    const card=s.layerMap.get('18110:64320'),old=findLayer(s,card);if(!old)return;
    const reference=parse(await load('17931:18041')),art=byNode(reference,'17931:18244');
    if(!art)throw Error('Missing full description source card');
    for(const defs of reference.querySelectorAll(':scope > defs'))s.svg.append(defs);
    const box=effectiveBounds(s,card),delta=144-box.height,wrapper=document.createElementNS(ns,'g');
    wrapper.dataset.nodeId=card.id;wrapper.dataset.layerName=card.name;wrapper.dataset.fullDescription='true';
    const m=old.parentElement.getCTM().inverse().multiply(s.svg.getCTM());
    wrapper.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f}) translate(${box.x-16} ${box.y-171})`);
    wrapper.append(art);old.replaceWith(wrapper);
    s.boundsOverrides.set(card.id,{...card.bounds,height:144});
    for(const child of s.root.layers.filter(n=>n.parent===card.parent&&n.bounds.y>card.bounds.y&&n.id!==card.id)){
      const element=findLayer(s,child);if(!element)continue;moveArtwork(s,element,0,delta);
      for(const node of s.root.layers.filter(n=>n.id===child.id||n.ancestors.includes(child.id)))s.boundsOverrides.set(node.id,{...node.bounds,y:node.bounds.y+delta});
    }
    s.descriptionRegion={x:0,y:box.y-8,width:s.root.width,height:s.root.height-box.y+8};
  }
  function applyLocalLayout(s) {
    s.localLayoutRegions=[];s.localLayoutBoxes=s.descriptionRegion?[s.descriptionRegion]:[];
    const greeting=data.presentation.greetingLayout?.frames.find(v=>v.frameId===s.root.id);
    if(greeting){
      const avatar=s.layerMap.get(greeting.avatarId),text=s.layerMap.get(greeting.textId),row=s.layerMap.get(greeting.rowId);
      const box=effectiveBounds(s,row),dx=box.x-effectiveBounds(s,text).x;
      findLayer(s,avatar).remove();moveArtwork(s,findLayer(s,text),dx,0);
      for(const node of s.root.layers.filter(n=>n.id===text.id||n.ancestors.includes(text.id)))s.boundsOverrides.set(node.id,{...node.bounds,x:node.bounds.x+dx});
      s.localLayoutBoxes.push({x:box.x-2,y:box.y-2,width:box.width+4,height:box.height+4});
    }
    const edit=data.presentation.editMode;
    if((s.root.id===edit?.editor||data.presentation.sheetFlow?.layers[s.root.id]?.timestamp)&&edit.timestampTop!==undefined){
      const node=s.layerMap.get((edit.layers[s.root.id]||data.presentation.sheetFlow.layers[s.root.id]).timestamp),element=findLayer(s,node);
      const box=effectiveBounds(s,node),dy=edit.timestampTop-box.y;
      moveArtwork(s,element,0,dy);
      // Include antialiased frame edges and blur beyond the original bounds.
      for(const y of [box.y,box.y+dy])s.localLayoutBoxes.push({x:box.x-16,y:y-16,width:box.width+32,height:box.height+32});
      s.boundsOverrides.set(node.id,{...node.bounds,y:node.bounds.y+dy});
    }
    const markerIds={'18110:60266':'18110:60277','18110:60680':'18110:60691','18110:61321':'18110:61332'};
    const marker=s.layerMap.get(markerIds[s.root.id]);
    if(taskPlacement&&marker){
      const element=findLayer(s,marker),sheet=s.layerMap.get(marker.parent),sheetElement=findLayer(s,sheet);
      if(element&&sheetElement){
        const anchor=marker.ancestors.map(id=>s.layerMap.get(id)).find(n=>n?.name==='Frame 63017')||sheet;
        const b=effectiveBounds(s,anchor),a=elementBox(element,s.svg);
        const x=b.x+taskPlacement.x*b.width-a.width/2,y=b.y+taskPlacement.y*b.height-a.height/2;
        moveArtwork(s,element,x-a.x,y-a.y);s.localLayoutRegions.push(sheetElement);
        s.boundsOverrides.set(marker.id,{x:x+s.root.absoluteBoundingBox.x,y:y+s.root.absoluteBoundingBox.y,width:a.width,height:a.height});
        s.taskPlacement={...taskPlacement,markerId:marker.id,center:{x:x+a.width/2,y:y+a.height/2}};
      }
    }
  }
  async function restorePlacedTask(s) {
    const config=data.presentation.taskPlacement.viewerPersistence;
    if(!taskPlacement||s.root.id!==config?.frameId)return;
    const reference=parse(await load(config.sourceFrame)),marker=byNode(reference,config.sourceMarker);
    const source=roots.get(config.sourceFrame),sourceNode=source.layers.find(n=>n.id===config.sourceMarker);
    const sourceBox=rect(sourceNode.bounds,source.absoluteBoundingBox),sheet=s.layerMap.get(config.sheetNode),sheetElement=findLayer(s,sheet),box=effectiveBounds(s,sheet);
    const center={x:box.x+taskPlacement.x*box.width,y:box.y+taskPlacement.y*box.height};
    const m=sheetElement.getCTM().inverse().multiply(s.svg.getCTM()).translate(center.x-sourceBox.x-sourceBox.width/2,center.y-sourceBox.y-sourceBox.height/2);
    const wrapper=document.createElementNS(ns,'g');wrapper.dataset.persistedTask='true';
    wrapper.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);wrapper.append(marker);
    for(const defs of reference.querySelectorAll(':scope > defs'))s.svg.append(defs);
    sheetElement.append(wrapper);s.localLayoutRegions.push(wrapper);
    s.taskPlacement={...taskPlacement,markerId:config.sourceMarker,sheetId:config.sheetNode,center};
  }
  async function replaceEditorFilter(s) {
    const config=data.presentation.editorFilter;if(!config?.frameIds.includes(s.root.id))return;
    const checks=s.root.layers.filter(n=>n.visible&&n.name==='Icon / CheckCircleFilled'&&effectiveBounds(s,n).y<110);
    if(!checks.length)return;
    const exported=parse(await load(config.sourceFrame)),source=byNode(exported,config.sourceNode);
    for(const node of checks){
      const original=findLayer(s,node);if(!original)continue;
      const b=effectiveBounds(s,node),replacement=source.cloneNode(true),m=original.parentElement.getCTM().inverse().multiply(s.svg.getCTM()).translate(b.x-config.sourceOrigin.x,b.y-config.sourceOrigin.y);
      replacement.dataset.nodeId=node.id;replacement.dataset.editorFilter='true';
      replacement.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
      original.replaceWith(replacement);s.localLayoutBoxes.push({x:b.x-1,y:b.y-1,width:b.width+2,height:b.height+2});
    }
  }
  async function installPlacementHeader(s) {
    const settings=data.presentation.taskPlacement;
    if(s.root.id!==settings.sourceRoot)return;
    const config=settings.header,reference=await createSurface(config.sourceFrame,{vectorOnly:true});
    try{
      const source=reference.layerMap.get(config.sourceNode),element=findLayer(reference,source),box=effectiveBounds(reference,source);
      for(const defs of reference.svg.querySelectorAll(':scope > defs'))s.svg.append(defs.cloneNode(true));
      const wrapper=document.createElementNS(ns,'g'),artwork=element.cloneNode(true),m=reference.svg.getCTM().inverse().multiply(element.getCTM());
      wrapper.dataset.nodeId=config.nodeId;wrapper.dataset.placementHeader='true';wrapper.style.opacity=config.opacity;
      artwork.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);wrapper.append(artwork);s.artwork.append(wrapper);
      s.layerMap.set(config.nodeId,{...source,id:config.nodeId,bounds:{...box,x:box.x+s.root.absoluteBoundingBox.x,y:box.y+s.root.absoluteBoundingBox.y}});
      s.localLayoutBoxes.push({x:box.x-4,y:box.y-4,width:box.width+8,height:box.height+8});
      const instruction=s.layerMap.get(data.presentation.sheetFlow.layers[s.root.id].instruction),before=effectiveBounds(s,instruction),dy=config.instructionTop-before.y;
      moveArtwork(s,findLayer(s,instruction),0,dy);s.boundsOverrides.set(instruction.id,{...instruction.bounds,y:instruction.bounds.y+dy});
      for(const y of [before.y,before.y+dy])s.localLayoutBoxes.push({x:before.x-4,y:y-4,width:before.width+8,height:before.height+8});
    }finally{dispose(reference);}
  }
  function installAvatarAlignment(s) {
    s.avatarPatches=[];
    const overrides=data.presentation.avatarAlignment?.overrides.filter(v=>v.rootId===s.root.id)||[];
    if(!overrides.length)return;
    for(const entry of overrides){
      const avatar=s.layerMap.get(entry.avatarId),card=s.layerMap.get(entry.cardId);if(!avatar||!card)continue;
      const a=effectiveBounds(s,avatar),c=effectiveBounds(s,card),dx=c.x+c.width-entry.rightInset-a.width-a.x;
      if(Math.abs(dx)<.1)continue;
      const original=findLayer(s,avatar);if(!original)continue;
      const originalBox=elementBox(original,s.svg),matrix=s.svg.getCTM().inverse().multiply(original.getCTM());
      const patch=document.createElementNS(ns,'g');patch.dataset.avatarCorrection=avatar.id;
      const erase=document.createElementNS(ns,'rect');erase.setAttribute('fill','white');patch.append(erase);
      const move=document.createElementNS(ns,'g'),art=original.cloneNode(true);
      for(const e of [art,...art.querySelectorAll('*')])for(const attr of [...e.attributes])if(attr.name==='id'||attr.name.startsWith('data-'))e.removeAttribute(attr.name);
      art.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);move.append(art);patch.append(move);
      const cardElement=findLayer(s,card);if(!cardElement)continue;
      cardElement.append(patch);s.localLayoutRegions.push(patch);
      s.avatarPatches.push({avatar,card,entry,patch,erase,move,originalBox});
    }
    updateAvatarAlignment(s);
  }
  function updateAvatarAlignment(s) {
    for(const p of s.avatarPatches||[]){
      const m=p.patch.parentElement.getCTM().inverse().multiply(s.svg.getCTM());
      p.patch.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);
      const a=effectiveBounds(s,p.avatar),c=effectiveBounds(s,p.card),x=c.x+c.width-p.entry.rightInset-a.width;
      for(const [k,v]of Object.entries({x:a.x-1,y:a.y-1,width:a.width+2,height:a.height+2}))p.erase.setAttribute(k,v);
      p.move.setAttribute('transform',`translate(${x-p.originalBox.x} ${a.y-p.originalBox.y})`);
      p.patch.style.display=a.y+a.height<0||a.y>s.root.height?'none':'';
    }
  }
  async function createSurface(id, {vectorOnly=false}={}) {
    const sourceRoot=roots.get(id);if(!sourceRoot)throw Error('Unknown Figma destination '+id);
    const root={...sourceRoot,nodes:[...sourceRoot.nodes]};
    for(const override of data.presentation.interactionOverrides||[])if(override.rootId===id&&override.addAction){
      const layer=root.layers.find(n=>n.id===override.sourceNode);if(!layer)continue;
      const node={...layer,reactions:[{trigger:{type:override.trigger},actions:[{type:'NODE',navigation:'NAVIGATE',destinationId:override.destinationId,transition:override.transition}]}],reactionIds:[]};
      const index=root.nodes.findIndex(n=>n.id===node.id);if(index<0)root.nodes.push(node);else root.nodes[index]=node;
    }
    for(const point of data.presentation.globalControls?.points.filter(p=>p.rootId===id)||[]){
      const index=root.nodes.findIndex(n=>n.id===point.sourceNode),source=index>=0?root.nodes[index]:root.layers.find(n=>n.id===point.sourceNode);if(!source)continue;
      const node={...source,reactions:[...(source.reactions||[]).filter(r=>r.trigger?.type!=='ON_CLICK'&&!(point.navigation==='OVERLAY'&&r.actions.some(a=>a.navigation==='CHANGE_TO'))),{trigger:{type:'ON_CLICK'},actions:[{type:'NODE',destinationId:point.destinationId,navigation:point.navigation||'NAVIGATE',returnCommunication:!!point.returnCommunication,transition:data.presentation.globalControls.transition}]}],reactionIds:[]};
      if(index>=0)root.nodes[index]=node;else root.nodes.push(node);
    }
    const el=document.createElement('section');el.className='surface';el.dataset.frameId=id;el.setAttribute('aria-label','Frame '+root.name);
    // Keep the connected SVG measurable without painting partially loaded artwork.
    // Scroll exports load asynchronously; reveal only after setup and viewport fit.
    Object.assign(el.style,{width:root.width+'px',height:root.height+'px',visibility:'hidden'});
    const svg=parse(await load(id));svg.classList.add('artwork');svg.setAttribute('aria-hidden','true');el.append(svg);stage.append(el);
    const artworkOrigin=exportOrigin(svg,root),artwork=document.createElementNS(ns,'g');
    // Keep raster/live masks in screen coordinates; only the exported artwork
    // receives the shadow-margin offset from Figma's SVG export.
    const exportedArtwork=document.createElementNS(ns,'g');
    exportedArtwork.setAttribute('transform',`translate(${artworkOrigin.x-root.absoluteBoundingBox.x} ${artworkOrigin.y-root.absoluteBoundingBox.y})`);
    for(const child of [...svg.children])if(child.localName!=='defs')exportedArtwork.append(child);
    artwork.append(exportedArtwork);svg.prepend(artwork);svg.setAttribute('width',root.width);svg.setAttribute('height',root.height);svg.setAttribute('viewBox',`0 0 ${root.width} ${root.height}`);
    const s={root,el,svg,artwork,hotspots:new Map(),layerMap:new Map(root.layers.map(n=>[n.id,n])),states:new Map(),boundsOverrides:new Map(),pinned:[],scrolls:[],timers:[],dynamicNodes:[],hover:null,disposed:false};
    for(const exported of [...(root.scrollExports || [])].sort((a,b)=>(s.layerMap.get(a.id)?.ancestors.length||0)-(s.layerMap.get(b.id)?.ancestors.length||0))){
      const extra=parse(await load(exported.id));
      extra.style.visibility='hidden';svg.append(extra);
      const exportLayers=root.layers.filter(n=>n.id===exported.id||n.ancestors.includes(exported.id));
      const origin=exportOrigin(extra,{layers:exportLayers,absoluteBoundingBox:exported.bounds});
      extra.remove();extra.style.visibility='';
      const group=byNode(extra,exported.id) || [...extra.children].find(e=>e.localName==='g');
      if(!group)continue;
      const original=exported.appendOnly?null:findLayer(s,s.layerMap.get(exported.id));
      const parent=original?.parentElement || findLayer(s,s.layerMap.get(exported.parent));
      if(!parent)continue;
      const wrapper=document.createElementNS(ns,'g');
      const b=rect({...exported.bounds,x:origin.x,y:origin.y},root.absoluteBoundingBox);
      const matrix=parent.getCTM().inverse().multiply(svg.getCTM()).translate(b.x,b.y);
      wrapper.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
      wrapper.append(group);
      for(const defs of extra.querySelectorAll(':scope > defs'))svg.append(defs);
      if(original)original.replaceWith(wrapper);
      else parent.append(wrapper);
    }
    for(const id of data.presentation.editMode.excludedLayers?.[s.root.id]||[])byNode(s.svg,id)?.remove();
    await expandDescription(s);setupScrolling(s);makeHotspots(s);applyLocalLayout(s);await replacePlacementSuccess(s);await restorePlacedTask(s);await replaceEditorFilter(s);await installPlacementHeader(s);if(!vectorOnly)await installRaster(s);installAvatarAlignment(s);updateRasterMask(s);await setupDirectionalHeader(s);
    el.addEventListener('click',e=>{if(e.detail===0||busy)return;if(s.suppressClick){s.suppressClick=false;return;}const point=s.pointerReleasePoint||pointerPosition(s,e);s.pointerReleasePoint=null;const menu=productMenu(s);if(menu?.dismiss(point)){applyState(s,menu.owner,menu.owner.mainComponentId,null).catch(report);return;}if(s.root.id===data.presentation.taskPlacement.sourceRoot){previewTaskPlacement(s,point).catch(report);return;}const n=choose(s,point,'ON_CLICK');if(n)trigger(s,n,'ON_CLICK').catch(report);});
    el.addEventListener('pointermove',e=>{
      if(busy||e.pointerType==='touch')return;const p=pointerPosition(s,e);s.webPointer=p;
      // A hover destination usually has no further ON_HOVER reaction. Retain its
      // owner until the pointer actually leaves, including an opened submenu.
      const retained=s.hover && s.states.get(s.hover.id)?.hoverPrevious!==null &&
        hit(s,p).some(n=>n.id===s.hover.id || n.ownerId===s.hover.id);
      const candidate=choose(s,p,'ON_HOVER');
      const n=retained && (!candidate || candidate.id===s.hover.id || !candidate.ancestors?.includes(s.hover.id)) ? s.hover : candidate;
      el.style.cursor=choose(s,p,'ON_CLICK')?'pointer':'default';
      if(s.hover?.id===n?.id)return;
      if(s.hover){const previous=s.hover;s.hover=null;restoreHover(s,previous);}
      if(n){s.hover=n;trigger(s,n,'ON_HOVER').catch(report);}
    });
    el.addEventListener('pointerleave',()=>{s.webPointer=null;if(s.hover){const n=s.hover;s.hover=null;restoreHover(s,n);}});
    el.addEventListener('wheel',e=>{const p=pointerPosition(s,e);const candidates=s.scrolls.filter(v=>contains(scrollViewport(s,v),p.x,p.y)).sort((a,b)=>b.node.ancestors.length-a.node.ancestors.length);for(const v of candidates){if(scrollBy(s,v,e.shiftKey?e.deltaY:e.deltaX,e.shiftKey?0:e.deltaY)){e.preventDefault();break;}}},{passive:false});
    let touch=null,gesture=null,pressed=null,pressTask=null;
    el.addEventListener('pointerdown',e=>{
      if(busy)return;
      s.suppressClick=false;s.pointerReleasePoint=null;
      const p=pointerPosition(s,e);gesture={x:e.clientX,y:e.clientY,p,dragged:false};
      if(e.pointerType==='touch')touch={x:e.clientX,y:e.clientY,p};
      const down=choose(s,p,'MOUSE_DOWN');if(down)trigger(s,down,'MOUSE_DOWN').catch(report);
      const press=choose(s,p,'ON_PRESS');
      if(press){pressed=press;pressTask=trigger(s,press,'ON_PRESS');pressTask.catch(report);}
    });
    el.addEventListener('pointermove',e=>{
      if(!gesture||busy)return;
      const distance=Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y);
      if(distance>4&&!gesture.dragged){gesture.dragged=true;const n=choose(s,gesture.p,'ON_DRAG');if(n){s.suppressClick=true;trigger(s,n,'ON_DRAG').catch(report);}}
      if(e.pointerType!=='touch'||!touch)return;
      const candidates=s.scrolls.filter(v=>contains(scrollViewport(s,v),touch.p.x,touch.p.y)).sort((a,b)=>b.node.ancestors.length-a.node.ancestors.length);
      for(const v of candidates)if(scrollBy(s,v,(touch.x-e.clientX)/scale,(touch.y-e.clientY)/scale)){if(distance>4)s.suppressClick=true;break;}
      touch.x=e.clientX;touch.y=e.clientY;
    });
    const release=e=>{
      s.pointerReleasePoint=e.type==='pointerup'?pointerPosition(s,e):null;
      touch=null;gesture=null;
      if(pressed){const n=pressed;pressed=null;Promise.resolve(pressTask).then(()=>{
        if(s.disposed)return;
        for(const r of n.reactions)if(r.trigger?.type==='ON_PRESS')for(const a of r.actions)if(a.navigation==='CHANGE_TO')restoreHover(s,stateOwner(s,n,a.destinationId));
      }).catch(report);}
      const n=choose(s,pointerPosition(s,e),'MOUSE_UP');if(n)trigger(s,n,'MOUSE_UP').catch(report);
    };
    el.addEventListener('pointerup',release);el.addEventListener('pointercancel',release);
    return s;
  }
  async function installRaster(s) {
    if(s.root.type!=='FRAME')return;
    const path='screens/'+(devicePixelRatio>1?'2x/':'')+s.root.id.replaceAll(':','-')+'.png';
    const preload=new Image();preload.src=path;await preload.decode();
    const defs=document.createElementNS(ns,'defs'),mask=document.createElementNS(ns,'mask');
    mask.id='raster-mask-'+(++serial);mask.setAttribute('maskUnits','userSpaceOnUse');
    mask.setAttribute('x',0);mask.setAttribute('y',0);mask.setAttribute('width',s.root.width);mask.setAttribute('height',s.root.height);
    const white=document.createElementNS(ns,'rect');
    for(const [k,v] of Object.entries({x:0,y:0,width:s.root.width,height:s.root.height,fill:'white'}))white.setAttribute(k,v);
    mask.append(white);defs.append(mask);
    const liveMask=mask.cloneNode(true);liveMask.id='live-mask-'+(++serial);liveMask.firstElementChild.setAttribute('fill','black');defs.append(liveMask);
    s.artwork.setAttribute('mask','url(#'+liveMask.id+')');s.svg.append(defs);
    const image=document.createElementNS(ns,'image');
    const bounds=s.root.absoluteRenderBounds||s.root.absoluteBoundingBox;
    const offset=rect(bounds,s.root.absoluteBoundingBox);
    for(const [k,v] of Object.entries({...offset,href:path,mask:'url(#'+mask.id+')',preserveAspectRatio:'none'}))image.setAttribute(k,v);
    s.svg.append(image);s.raster={image,mask,liveMask};
  }
  function updateRasterMask(s) {
    updateAvatarAlignment(s);
    if(!s.raster){updateDirectionalHeader(s);return;}
    const mask=s.raster.mask;
    while(mask.children.length>1)mask.lastElementChild.remove();
    while(s.raster.liveMask.children.length>1)s.raster.liveMask.lastElementChild.remove();
    const regions=[...(s.localLayoutBoxes||[]),...(s.localLayoutRegions||[]).map(e=>elementBox(e,s.svg)).filter(Boolean)];
    if(s.navigationTransitionRegion)regions.push(s.navigationTransitionRegion);
    if(s.scrollHeader?.generalized&&(s.scrollHeader.scroll.y||s.scrollHeader.directionScroll?.y))regions.push({x:0,y:0,width:s.root.width,height:s.root.height});
    for(const scroll of s.scrolls)if(scroll.x||scroll.y)regions.push(scroll.node.clipsContent?scrollViewport(s,scroll):{x:0,y:0,width:s.root.width,height:s.root.height});
    for(const [id,state] of s.states)if(state.target){
      const node=s.layerMap.get(id)||s.dynamicNodes.find(n=>n.id===id);
      if(!node)continue;
      const b=effectiveBounds(s,node),target=roots.get(state.target);
      const tb=target?.absoluteBoundingBox,tr=target?.absoluteRenderBounds||tb;
      const left=tb&&tr?Math.min(0,tr.x-tb.x):0,top=tb&&tr?Math.min(0,tr.y-tb.y):0;
      const right=tb&&tr?Math.max(0,tr.x+tr.width-tb.x-tb.width):0,bottom=tb&&tr?Math.max(0,tr.y+tr.height-tb.y-tb.height):0;
      regions.push({x:b.x+left-1,y:b.y+top-1,width:Math.max(b.width,target?.width||0)-left+right+2,height:Math.max(b.height,target?.height||0)-top+bottom+2});
      for(const child of s.dynamicNodes.filter(n=>n.ownerId===id))regions.push(effectiveBounds(s,child));
    }
    for(const b of regions){const hole=document.createElementNS(ns,'rect');for(const [k,v] of Object.entries({...b,fill:'black'}))hole.setAttribute(k,v);mask.append(hole);const live=hole.cloneNode(true);live.setAttribute('fill','white');for(const [k,v]of Object.entries({x:b.x-2,y:b.y-2,width:b.width+4,height:b.height+4}))live.setAttribute(k,v);s.raster.liveMask.append(live);}
    updateDirectionalHeader(s);
  }
  function armTimers(s) {
    for(const n of s.root.nodes) if(n.visible) n.reactions.forEach((r,i)=>{
      if(r.trigger?.type==='AFTER_TIMEOUT'&&!testMode)s.timers.push(setTimeout(()=>{
        if(s.disposed)return;
        const run=()=>executeReaction(s,n,r,n.reactionIds[i]);
        // Loading-page timers must not dismiss an open menu or interrupt its motion.
        if(r.actions.some(a=>a.navigation==='NAVIGATE')&&(busy||surfaces.at(-1)!==s))(s.pendingNavigationTimers??=[]).push(run);
        else run().catch(report);
      },r.trigger.timeout*1000));
    });
  }
  async function resumeNavigationTimers(s) {
    while(s?.pendingNavigationTimers?.length&&!s.disposed&&!busy&&surfaces.at(-1)===s)await s.pendingNavigationTimers.shift()();
  }
  function dispose(s) {s.disposed=true;s.timers.forEach(clearTimeout);s.el.remove();s.backdrop?.remove();s.editModeMotion?.cancel();s.addAnimations?.forEach(a=>a.cancel());s.addNavigation?.remove();s.addMenuViewport?.remove();s.editModeToast?.remove();s.restoreAddNavigation?.();}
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
  async function applyPaintState(s,n,destination,transition,hover=false) {
    let component=data.components[destination];if(!component)throw Error('Missing state '+destination);
    let state=s.states.get(n.id);
    if(!state){const element=findLayer(s,n);state={element,original:element?.cloneNode(true),target:null,hoverPrevious:null,revision:0};s.states.set(n.id,state);}
    const revision=++state.revision;
    (state.variantTimers||[]).forEach(clearTimeout);state.variantTimers=[];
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
    // The sheet card's same content container was renamed between variants.
    // Match it to its baseline instead of inserting a second copy of the content.
    const targetNodes=component.id==='17931:15287'&&sourceMain?.id==='17931:15255'
      ?component.nodes.map(v=>v.id==='17931:15288'?{...v,name:'Frame 45'}:v):component.nodes;
    const targetKeys=keyed(targetNodes,component.id);
    const sourceNodes=s.root.layers.filter(v=>v.id===n.id || isDescendant(s.layerMap,v,n.id));
    const sourceKeys=keyed(sourceNodes,n.id);
    const componentRoot=component.nodes[0],destinationRoot=roots.get(destination);
    const sourceBox=effectiveBounds(s,n); const targetOrigin=componentRoot.absoluteBoundingBox;
    const exportOrigin=destinationRoot?.absoluteRenderBounds || targetOrigin;
    const inserted=new Set();
    const animations=[];
    for(const [key,target] of targetKeys){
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
    updateRasterMask(s);
    await Promise.all(animations);
  }
  function stateOwner(s,n,destination) {
    const set=roots.get(destination)?.componentSetId;
    const candidates=[n,...(n.ancestors||[]).map(id=>s.layerMap.get(id)||s.dynamicNodes.find(v=>v.id===id)).filter(Boolean)];
    const match=candidates.find(v=>['INSTANCE','COMPONENT'].includes(v.type) && set && (v.componentSetId||roots.get(v.id)?.componentSetId)===set);
    if(match)return match;
    if(n.ownerId)return s.layerMap.get(n.ownerId)||s.dynamicNodes.find(v=>v.id===n.ownerId)||n;
    return n;
  }
  function exportOrigin(svg,root) {
    // SVG and PNG exporters sometimes include different shadow margins.
    // Recover the SVG origin from exact original vector-layer geometry.
    const viewBox=svg.viewBox.baseVal;
    if(root.type==='FRAME'&&Math.abs(viewBox.width-root.width)<.01&&Math.abs(viewBox.height-root.height)<.01)return root.absoluteBoundingBox;
    const votes=new Map();
    for(const n of root.layers){
      if(!n.visible||!n.bounds||!['RECTANGLE','FRAME','COMPONENT'].includes(n.type))continue;
      const e=byNode(svg,n.id);if(!e)continue;
      const b=elementBox(e,svg);if(!b)continue;
      if(Math.abs(b.width-n.bounds.width)>1||Math.abs(b.height-n.bounds.height)>1)continue;
      const x=n.bounds.x-b.x,y=n.bounds.y-b.y,key=Math.round(x*10)+','+Math.round(y*10);
      const vote=votes.get(key)||{x,y,weight:0};vote.weight+=n.type==='RECTANGLE'?3:1;votes.set(key,vote);
    }
    return [...votes.values()].sort((a,b)=>b.weight-a.weight)[0]||root.absoluteRenderBounds||root.absoluteBoundingBox;
  }
  async function applyState(s,n,destination,transition,hover=false) {
    const target=roots.get(destination);
    if(!target)throw Error('Missing component variant '+destination);
    // Pressed cards retain the instance's original sheet name and thumbnail.
    if(target.name==='State=Clicked' && data.components[n.mainComponentId])return applyPaintState(s,n,destination,transition,hover);
    let state=s.states.get(n.id);
    if(!state){
      const element=findLayer(s,n);
      if(!element)throw Error('Missing interactive component layer '+n.id);
      state={element,original:element.cloneNode(true),target:null,hoverPrevious:null,revision:0};s.states.set(n.id,state);
    }
    const revision=++state.revision;
    (state.variantTimers||[]).forEach(clearTimeout);state.variantTimers=[];
    if(hover&&state.hoverPrevious===null)state.hoverPrevious=state.target||'original';
    if(!hover)state.hoverPrevious=null;
    if(n.componentSetId==='17931:24806'&&destination===n.mainComponentId){
      // Closing the product menu restores the instance artwork, including its
      // original glass treatment, instead of leaving a generic variant export.
      const original=state.original.cloneNode(true);state.element.replaceWith(original);state.element=original;
      state.target=null;state.hoverPrevious=null;
      s.dynamicNodes=s.dynamicNodes.filter(v=>v.ownerId!==n.id);
      updateRasterMask(s);return;
    }
    const svg=parse(await load(destination));
    if(s.disposed||state.revision!==revision)return;
    svg.style.visibility='hidden';s.svg.append(svg);
    const box=effectiveBounds(s,n),origin=target.absoluteBoundingBox,render=exportOrigin(svg,target);
    svg.remove();svg.style.visibility='';
    const parent=state.element.parentElement;
    const matrix=parent.getCTM().inverse().multiply(s.svg.getCTM()).translate(box.x+render.x-origin.x,box.y+render.y-origin.y);
    const wrapper=document.createElementNS(ns,'g');
    wrapper.dataset.nodeId=n.id;wrapper.dataset.stateOwner=n.id;wrapper.dataset.layerName=n.name;
    wrapper.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
    svg.setAttribute('overflow','visible');wrapper.append(svg);
    const old=state.element;
    const variantKey=(e,stop,rootId)=>{
      const parts=[];let p=e;
      while(p&&p!==stop){if(p.dataset?.layerName&&p.dataset.nodeId!==rootId){const siblings=[...(p.parentElement?.children||[])].filter(v=>v.dataset?.layerName===p.dataset.layerName);parts.unshift(p.dataset.layerName+'['+siblings.indexOf(p)+']');}p=p.parentElement;}
      return parts.join('/');
    };
    const previous=new Map([...old.querySelectorAll('[data-layer-name]')].map(e=>[variantKey(e,old,n.id),elementBox(e,s.svg)]));
    old.replaceWith(wrapper);state.element=wrapper;state.target=destination;
    s.dynamicNodes=s.dynamicNodes.filter(v=>v.ownerId!==n.id);
    for(const child of target.nodes)if(child.id!==destination&&child.visible){
      s.dynamicNodes.push({...child,id:n.id+'::'+child.id,ownerId:n.id,variantSourceId:child.id,variantRootId:destination,
        bounds:{x:n.bounds.x+child.bounds.x-origin.x,y:n.bounds.y+child.bounds.y-origin.y,width:child.bounds.width,height:child.bounds.height},ancestors:[n.id,...(n.ancestors||[])]});
    }
    updateRasterMask(s);
    if(transition?.type==='SMART_ANIMATE'&&!testMode){
      // Geometry comes from the matching exported layers, including overflow.
      const clock=wrapper.animate([{opacity:1},{opacity:1}],{duration:transition.duration*1000,easing:ease(transition)});
      const tasks=[clock.finished.catch(()=>{})],moving=new Set();
      for(const e of wrapper.querySelectorAll('[data-layer-name]')){
        if(e.dataset.nodeId===destination)continue;
        const key=variantKey(e,wrapper,destination),before=previous.get(key),after=elementBox(e,s.svg);
        let p=e.parentElement,parentMoves=false,parentNew=false;
        while(p&&p!==wrapper){if(moving.has(p))parentMoves=true;if(p.dataset?.layerName&&p.dataset.nodeId!==destination&&!previous.has(variantKey(p,wrapper,destination)))parentNew=true;p=p.parentElement;}
        if(before&&after&&!parentMoves&&before.width&&before.height&&after.width&&after.height){
          const dx=before.x-after.x,dy=before.y-after.y,sx=before.width/after.width,sy=before.height/after.height;
          if(Math.abs(dx)+Math.abs(dy)+Math.abs(before.width-after.width)+Math.abs(before.height-after.height)>.5){
            e.style.transformBox='fill-box';e.style.transformOrigin='0 0';
            const animation=e.animate([{transform:`translate(${dx}px,${dy}px) scale(${sx},${sy})`},{transform:'none'}],{duration:transition.duration*1000,easing:ease(transition),composite:'add'});
            moving.add(e);tasks.push(animation.finished.then(()=>animation.cancel()).catch(()=>{}));
          }
        }else if(!before&&!parentNew){
          const animation=e.animate([{opacity:0},{opacity:1}],{duration:transition.duration*1000,easing:ease(transition)});tasks.push(animation.finished.catch(()=>{}));
        }
      }
      await Promise.all(tasks);
    }
    if(!testMode&&!s.disposed&&state.revision===revision){
      for(const node of target.nodes)if(node.visible)for(let i=0;i<node.reactions.length;i++){
        const reaction=node.reactions[i];if(reaction.overridden||reaction.trigger?.type!=='AFTER_TIMEOUT')continue;
        const source=node.id===destination?n:s.dynamicNodes.find(v=>v.ownerId===n.id&&v.variantSourceId===node.id);
        if(!source)continue;
        const timer=setTimeout(()=>{if(!s.disposed&&state.revision===revision)executeReaction(s,source,reaction,node.reactionIds[i]).catch(report);},reaction.trigger.timeout*1000);
        state.variantTimers.push(timer);s.timers.push(timer);
      }
    }
  }
  function isDescendant(map,node,id){let p=node.parent;while(p){if(p===id)return true;p=map.get(p)?.parent;}return false;}
  function restoreHover(s,n) {
    const state=s.states.get(n.id);if(!state || state.hoverPrevious===null)return;
    const previous=state.hoverPrevious;state.hoverPrevious=null;++state.revision;
    (state.variantTimers||[]).forEach(clearTimeout);state.variantTimers=[];
    if(previous==='original'){
      if(state.element&&state.original){const clone=state.original.cloneNode(true);state.element.replaceWith(clone);state.element=clone;}
      state.target=null;s.dynamicNodes=s.dynamicNodes.filter(v=>v.ownerId!==n.id);updateRasterMask(s);
    }else applyState(s,n,previous,null).catch(report);
  }
  function getReactions(s,n) {
    const override=data.presentation.interactionOverrides?.find(v=>v.rootId===s.root.id&&v.sourceNode===n.id);
    if(override)return n.reactions.filter(r=>!r.overridden).map(r=>r.trigger?.type===override.trigger?{...r,actions:r.actions.map(a=>a.type==='NODE'&&(!a.destinationId||override.fromDestinationId===a.destinationId)?{...a,destinationId:override.destinationId}:a)}:r);
    const target=s.states.get(n.id)?.target;if(!target)return n.reactions.filter(r=>!r.overridden);
    const stateReactions=(roots.get(target)?.nodes.find(v=>v.id===target)?.reactions || []).filter(r=>!r.overridden);
    const types=new Set(stateReactions.map(r=>r.trigger?.type));
    const originals=n.reactions.filter(r=>!r.overridden).flatMap(r=>{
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
  }
  async function executeReaction(s,n,reaction,id) {
    // Figma instance prototype interactions take precedence over inherited
    // variant reactions when they share a trigger. Keep both in the inventory.
    if(reaction.overridden){events.push({id,rootId:s.root.id,nodeId:n.id,overridden:true,time:performance.now()});return;}
    events.push({id,rootId:s.root.id,nodeId:n.id,trigger:reaction.trigger?.type,actions:reaction.actions,time:performance.now()});
    for(const action of reaction.actions){if(s.disposed)break;await act(s,n,action,['ON_HOVER','ON_PRESS'].includes(reaction.trigger?.type));}
  }
  function bottomNavigation(s) {
    if(!s||s.root.type!=='FRAME')return null;
    const labels=s.root.layers.filter(n=>n.visible&&['For You','Sheets','3D BIM','Work items','Analytics'].includes(n.text));
    const candidates=s.root.layers.filter(n=>n.visible&&n.bounds&&n.bounds.width>300&&n.bounds.height>=50&&n.bounds.height<80&&n.bounds.y-s.root.absoluteBoundingBox.y>s.root.height*.75&&
      ['For You','Work items','Analytics'].every(label=>labels.some(v=>v.text===label&&v.ancestors.includes(n.id))));
    candidates.sort((a,b)=>Number(b.name==='Tab Bar - iPhone')-Number(a.name==='Tab Bar - iPhone')||b.ancestors.length-a.ancestors.length);
    for(const node of candidates){const element=findLayer(s,node);if(element)return {node,element,bounds:effectiveBounds(s,node)};}
    return null;
  }
  function keepNavigationStationary(old,next,transition,mode) {
    if(!transition?.duration||testMode||mode==='OVERLAY'||mode==='SWAP')return null;
    const before=bottomNavigation(old),after=bottomNavigation(next);
    if(!before||!after||old.root.width!==next.root.width||old.root.height!==next.root.height)return null;
    if(!stationaryNavigation){
      const host=document.createElement('div');host.className='stationary-navigation';host.hidden=true;host.setAttribute('aria-hidden','true');stage.append(host);
      stationaryNavigation={host,cleanup:null};
    }
    stationaryNavigation.cleanup?.();
    const host=stationaryNavigation.host,svg=document.createElementNS(ns,'svg');
    for(const [key,value]of Object.entries({width:next.root.width,height:next.root.height,viewBox:`0 0 ${next.root.width} ${next.root.height}`}))svg.setAttribute(key,value);
    // Copy the original destination artwork, including its selected button state.
    for(const defs of next.svg.querySelectorAll(':scope > defs'))svg.append(defs.cloneNode(true));
    const artwork=after.element.cloneNode(true),matrix=next.svg.getCTM().inverse().multiply(after.element.getCTM());
    artwork.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);svg.append(artwork);
    const isolated=parse(new XMLSerializer().serializeToString(svg));
    const glass=document.createElement('div');glass.className='stationary-navigation-glass';
    const b=after.bounds;Object.assign(glass.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
    if(next.root.id==='17931:19598')glass.classList.add('dark');
    host.replaceChildren(glass,isolated);host.dataset.frameId=next.root.id;host.dataset.navigationNode=after.node.id;host.hidden=false;
    for(const [surface,nav]of [[old,before],[next,after]]){
      nav.visibility=nav.element.style.visibility;nav.element.style.visibility='hidden';
      // Reveal the underlying original SVG where the PNG contains the tab bar
      // and its shadow, so no second bar travels with the page animation.
      surface.navigationTransitionRegion={x:0,y:Math.max(0,nav.bounds.y-48),width:surface.root.width,height:surface.root.height-Math.max(0,nav.bounds.y-48)};
      updateRasterMask(surface);
    }
    const cleanup=()=>{
      for(const [surface,nav]of [[old,before],[next,after]]){nav.element.style.visibility=nav.visibility;delete surface.navigationTransitionRegion;if(!surface.disposed)updateRasterMask(surface);}
      if(stationaryNavigation.cleanup===cleanup){host.hidden=true;host.replaceChildren();stationaryNavigation.cleanup=null;}
    };
    stationaryNavigation.cleanup=cleanup;return cleanup;
  }
  async function animateFrames(old,next,transition) {
    if(!transition||testMode)return;
    const options={duration:transition.duration*1000,easing:ease(transition),fill:'both'};
    if(transition.type==='DISSOLVE'){
      const animation=next.el.animate([{opacity:0},{opacity:1}],options);
      await animation.finished.catch(()=>{});animation.cancel();return;
    }
    if(['MOVE_IN','MOVE_OUT','SLIDE_IN','SLIDE_OUT','PUSH'].includes(transition.type)){
      const direction=transition.direction;const dx=direction==='LEFT'?next.root.width:direction==='RIGHT'?-next.root.width:0;
      const dy=direction==='TOP'?next.root.height:direction==='BOTTOM'?-next.root.height:0;
      const animations=[];
      if(['MOVE_OUT','SLIDE_OUT','PUSH'].includes(transition.type)&&old){
        if(transition.type!=='PUSH')stage.insertBefore(next.el,old.el);
        animations.push(old.el.animate([{transform:'translate(0,0)'},{transform:`translate(${-dx}px,${-dy}px)`}],options));
      }
      if(['MOVE_IN','SLIDE_IN','PUSH'].includes(transition.type))animations.push(next.el.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],options));
      await Promise.all(animations.map(a=>a.finished.catch(()=>{})));animations.forEach(a=>a.cancel());return;
    }
    if(transition.type==='SMART_ANIMATE'&&old){
      // Match source hierarchy and names. Unchanged artwork remains fully opaque.
      const oldElements=new Map();
      const key=e=>{const parts=[];let p=e;while(p&&p!==old.svg&&p!==next.svg){if(p.dataset?.layerName){const siblings=[...(p.parentElement?.children||[])].filter(v=>v.dataset?.layerName===p.dataset.layerName);parts.unshift(p.dataset.layerName+'['+siblings.indexOf(p)+']');}p=p.parentElement;}return parts.slice(1).join('/');};
      for(const e of old.svg.querySelectorAll('[data-layer-name]')){const k=key(e);if(!oldElements.has(k))oldElements.set(k,e);}
      const clock=next.el.animate([{opacity:1},{opacity:1}],options);
      const tasks=[clock.finished.then(()=>clock.cancel()).catch(()=>{})],deltas=new Map();
      for(const e of next.svg.querySelectorAll('[data-layer-name]')){
        const previous=oldElements.get(key(e));
        if(!previous){
          const parent=e.parentElement?.closest('[data-layer-name]');
          if(!parent || oldElements.has(key(parent))){const animation=e.animate([{opacity:0},{opacity:1}],options);tasks.push(animation.finished.then(()=>animation.cancel()).catch(()=>{}));}
          continue;
        }
        const a=elementBox(previous,old.svg),b=elementBox(e,next.svg);if(!a||!b||!b.width||!b.height)continue;
        const absolute={x:a.x-b.x,y:a.y-b.y};deltas.set(e,absolute);
        let ancestor=e.parentElement, inherited={x:0,y:0};
        while(ancestor&&ancestor!==next.svg){if(deltas.has(ancestor)){inherited=deltas.get(ancestor);break;}ancestor=ancestor.parentElement;}
        const dx=absolute.x-inherited.x,dy=absolute.y-inherited.y;
        if(Math.abs(dx)+Math.abs(dy)>0.25){const animation=e.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:'translate(0,0)'}],{...options,composite:'add'});tasks.push(animation.finished.then(()=>animation.cancel()).catch(()=>{}));}
      }
      const nextKeys=new Set([...next.svg.querySelectorAll('[data-layer-name]')].map(key));
      for(const [k,e] of oldElements){
        if(nextKeys.has(k))continue;
        const parent=e.parentElement?.closest('[data-layer-name]');
        if(parent&&!nextKeys.has(key(parent)))continue;
        const clone=e.cloneNode(true),matrix=old.svg.getCTM().inverse().multiply(e.getCTM());
        clone.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
        next.svg.append(clone);
        const animation=clone.animate([{opacity:1},{opacity:0}],options);
        tasks.push(animation.finished.then(()=>clone.remove()).catch(()=>clone.remove()));
      }
      await Promise.all(tasks);
    }
  }
  function isEditModeTransition(old,next) {
    return old&&data.presentation.editMode.edges.some(([a,b])=>a===old.root.id&&b===next.root.id);
  }
  function isSheetFlowTransition(old,next){return old&&data.presentation.sheetFlow?.edges.some(([a,b])=>a===old.root.id&&b===next.root.id);}
  async function animateEditMode(old,next,transition,settings=data.presentation.editMode) {
    if(testMode||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const entering=(settings.editors||[settings.editor]).includes(next.root.id),flow=settings===data.presentation.sheetFlow;
    const before=settings.layers[old.root.id],after=settings.layers[next.root.id];
    const host=document.createElement('div');host.className='edit-mode-transition';host.dataset.direction=flow?old.root.id+'>'+next.root.id:entering?'enter':'exit';
    const animations=[],options={duration:transition.duration*1000,easing:ease(transition),fill:'both'};
    const animate=(element,frames)=>{const a=element.animate(frames,options);animations.push(a);return a;};
    function layer(surface,id,role,phase) {
      if(!id)return null;
      const node=surface.layerMap.get(id),element=node&&findLayer(surface,node);if(!element)throw Error('Missing sheet transition layer '+id);
      const box=role==='sheet'?elementBox(element,surface.svg):effectiveBounds(surface,node),svg=document.createElementNS(ns,'svg');
      for(const [k,v]of Object.entries({width:box.width,height:box.height,viewBox:`${box.x} ${box.y} ${box.width} ${box.height}`}))svg.setAttribute(k,v);
      for(const defs of surface.svg.querySelectorAll(':scope > defs'))svg.append(defs.cloneNode(true));
      const artwork=element.cloneNode(true),m=surface.svg.getCTM().inverse().multiply(element.getCTM());
      artwork.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);svg.append(artwork);
      const h=surface.scrollHeader;
      if(h&&h.controls.ancestors.includes(id)){
        const copy=h.controlsElement.cloneNode(true),matrix=surface.svg.getCTM().inverse().multiply(h.controlsElement.getCTM());
        copy.style.visibility='visible';copy.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);svg.append(copy);
      }
      const wrapper=document.createElement('div');wrapper.className='edit-mode-layer';wrapper.dataset.role=role;wrapper.dataset.phase=phase;
      Object.assign(wrapper.style,{left:box.x+'px',top:box.y+'px',width:box.width+'px',height:box.height+'px'});
      wrapper.append(parse(new XMLSerializer().serializeToString(svg)));host.append(wrapper);return {element:wrapper,box};
    }
    const transform=(from,to,resize)=>`translate(${to.x-from.x}px,${to.y-from.y}px)`+(resize?` scale(${to.width/from.width},${to.height/from.height})`:'');
    const cleanup=()=>{animations.forEach(a=>a.cancel());host.remove();old.el.style.visibility='visible';next.el.style.visibility='visible';next.editModeMotion=null;};
    next.editModeMotion={host,animations,cancel:cleanup};
    try{
      stage.append(host);host.style.background=after.background;
      animate(host,[{backgroundColor:before.background},{backgroundColor:after.background}]);
      // Keep the status bar stable. Animate each complete design group once,
      // instead of independently moving nested parents and their descendants.
      layer(next,after.status,'status','fixed');
      for(const role of (flow?['sheet','header','timestamp','tools','workItems','instruction','toast','panel','detail']:['sheet','header','timestamp','toast'])){
        const a=layer(old,before[role],role,'outgoing'),b=layer(next,after[role],role,'incoming');
        if(a&&b){
          const openingPanel=flow&&((!before.panel&&after.panel)||(!before.detail&&after.detail));
          if(role==='sheet'&&openingPanel){b.element.remove();continue;}
          if(flow&&['panel','detail'].includes(role)){a.element.remove();continue;}
          animate(a.element,[{transform:'none',opacity:1},{transform:transform(a.box,b.box,role==='sheet'),opacity:0}]);
          animate(b.element,[{transform:transform(b.box,a.box,role==='sheet'),opacity:0},{transform:'none',opacity:1}]);
        }else{
          const item=a||b;if(!item)continue;
          const panel=['panel','detail'].includes(role),offset=panel?next.root.height-item.box.y:0;
          const visible={transform:'translateY(0)',opacity:1},hidden={transform:`translateY(${offset}px)`,opacity:panel?1:0};
          animate(item.element,a?[visible,hidden]:[hidden,visible]);
        }
      }
      for(const role of (flow?[]:['tools','workItems'])){
        const a=layer(old,before[role],role,'outgoing'),b=layer(next,after[role],role,'incoming');
        if(a)animate(a.element,[{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(8px)'}]);
        if(b)animate(b.element,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'translateY(0)'}]);
      }
      old.el.style.visibility='hidden';next.el.style.visibility='hidden';
      await Promise.all(animations.map(a=>a.finished.catch(()=>{})));
    }finally{cleanup();}
  }
  function showEditModeToast(s) {
    const settings=data.presentation.editMode.toast;
    if(testMode||!settings)return;
    const toast=document.createElement('div');toast.className='edit-mode-toast';toast.textContent='EDIT MODE';toast.setAttribute('role','status');
    Object.assign(toast.style,{left:(s.root.width-settings.width)/2+'px',top:settings.top+'px',width:settings.width+'px',height:settings.height+'px'});
    stage.append(toast);s.editModeToast=toast;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    if(!reduced)toast.animate([{opacity:0},{opacity:1}],{duration:settings.fadeMs,fill:'backwards'});
    s.timers.push(setTimeout(()=>{
      if(s.disposed)return;
      if(reduced){toast.remove();return;}
      const fade=toast.animate([{opacity:1},{opacity:0}],{duration:settings.fadeMs,fill:'forwards'});
      fade.finished.then(()=>toast.remove()).catch(()=>{});
    },settings.visibleMs));
  }
  function presentAddMenu(base,menu) {
    const nav=bottomNavigation(base);if(!nav)return;
    // User-confirmed reference 18391:35506: Rectangle 22 and active nav state.
    menu.backdrop.style.background='rgba(0,0,0,.3)';
    // Figma blur radius is twice the CSS Gaussian standard deviation.
    menu.backdrop.style.backdropFilter='blur(2px)';
    menu.backdrop.style.webkitBackdropFilter='blur(2px)';
    menu.el.style.overflow='visible';
    const position={x:nav.bounds.x,y:nav.bounds.y-menu.root.height-8};
    Object.assign(menu.el.style,{left:position.x+'px',top:position.y+'px'});menu.overlayPosition=position;
    const host=document.createElement('div');host.className='add-navigation';
    const svg=document.createElementNS(ns,'svg');
    for(const [k,v]of Object.entries({width:base.root.width,height:base.root.height,viewBox:`0 0 ${base.root.width} ${base.root.height}`}))svg.setAttribute(k,v);
    for(const defs of base.svg.querySelectorAll(':scope > defs'))svg.append(defs.cloneNode(true));
    const artwork=nav.element.cloneNode(true),matrix=base.svg.getCTM().inverse().multiply(nav.element.getCTM());
    artwork.setAttribute('transform',`matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);svg.append(artwork);
    const plus=base.root.layers.find(n=>n.visible&&n.ancestors.includes(nav.node.id)&&n.bounds?.width===44&&n.bounds?.height===44&&n.name==='Menu items');
    if(!plus)return;
    const b=effectiveBounds(base,plus);byNode(artwork,plus.id)?.setAttribute('visibility','hidden');

    const glass=document.createElement('div');glass.className='stationary-navigation-glass';
    Object.assign(glass.style,{left:nav.bounds.x+'px',top:nav.bounds.y+'px',width:nav.bounds.width+'px',height:nav.bounds.height+'px'});
    if(base.root.id==='17931:19598')glass.classList.add('dark');
    const close=document.createElement('button');close.className='add-close';close.setAttribute('aria-label','Close add menu');
    Object.assign(close.style,{left:b.x+'px',top:b.y+'px',width:b.width+'px',height:b.height+'px'});
    const glyph=document.createElement('img');glyph.src='assets/add-close-glyph.svg';glyph.alt='';glyph.draggable=false;close.append(glyph);
    const viewport=document.createElement('div');viewport.className='add-menu-viewport';
    viewport.style.height=nav.bounds.y+'px';stage.append(viewport);viewport.append(menu.el);menu.addMenuViewport=viewport;
    menu.addMotion={button:close,glyph,distance:nav.bounds.y-position.y};
    close.onclick=()=>closeOverlay().catch(report);
    host.append(glass,parse(new XMLSerializer().serializeToString(svg)),close);stage.append(host);menu.addNavigation=host;
    const visibility=nav.element.style.visibility;nav.element.style.visibility='hidden';
    base.navigationTransitionRegion={x:0,y:nav.bounds.y-48,width:base.root.width,height:base.root.height-nav.bounds.y+48};updateRasterMask(base);
    menu.restoreAddNavigation=()=>{nav.element.style.visibility=visibility;delete base.navigationTransitionRegion;if(!base.disposed)updateRasterMask(base);};
  }
  async function animateAddMenu(menu,opening) {
    // User-requested rise/fade from behind the stationary foreground navigation.
    if(testMode||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const options={duration:220,easing:'cubic-bezier(0.4,0,0.2,1)',fill:'both'};
    const frames=values=>opening?values:[...values].reverse();
    const {button,glyph,distance}=menu.addMotion;
    const animations=[
      menu.el.animate(frames([{opacity:0,transform:`translateY(${distance}px)`},{opacity:1,transform:'translateY(0)'}]),options),
      menu.backdrop.animate(frames([{opacity:0},{opacity:1}]),options),
      glyph.animate(frames([{transform:'rotate(-45deg)'},{transform:'rotate(0deg)'}]),options),
      button.animate(frames([{backgroundColor:'#0057ff'},{backgroundColor:'#000000'}]),options)
    ];
    menu.addAnimations=animations;
    await Promise.all(animations.map(a=>a.finished.catch(()=>{})));
    animations.forEach(a=>a.cancel());menu.addAnimations=null;
  }
  async function navigate(id,transition=null,mode='NAVIGATE',source=null,action=null) {
    const token=generation;const old=surfaces.at(-1);busy=true;
    const persistence=data.presentation.taskPlacement.viewerPersistence;
    if(taskPlacement&&old?.root.id===persistence?.frameId&&id===data.presentation.editMode.editor)id=persistence.placedEditor;
    const communication=data.presentation.communicationMotion;
    if(action?.returnCommunication)id=communicationReturn?.id||id;
    let restoreCommunication=null;
    if(mode==='NAVIGATE'&&old&&communication){
      const from=communication.frameIds.includes(old.root.id),to=communication.frameIds.includes(id);
      if(!from&&to)communicationReturn={id:old.root.id,scrolls:old.scrolls.map(v=>({id:v.node.id,x:v.x,y:v.y})),headerMode:old.scrollHeader?.mode};
      if(from&&!to){if(communicationReturn?.id===id)restoreCommunication=communicationReturn;communicationReturn=null;}
    }
    if(mode==='NAVIGATE'&&old&&transition&&communication){
      const from=communication.frameIds.includes(old.root.id),to=communication.frameIds.includes(id);
      if(from!==to)transition={...transition,...(to?communication.entry:communication.exit)};
    }
    if(old)rememberComponents(old);
    if(action?.resetInteractiveComponents)componentMemory.delete(id);
    const next=await createSurface(id,{vectorOnly:mode==='OVERLAY'&&id==='17931:24804'});if(token!==generation){dispose(next);return;}
    for(const saved of componentMemory.get(id)||[]){const n=next.layerMap.get(saved.id)||next.dynamicNodes.find(n=>n.id===saved.id);if(n)await applyState(next,n,saved.target,null);}
    if(mode==='OVERLAY'){
      const b=next.root.overlayBackground;
      const backdrop=document.createElement('div');backdrop.className='overlay-backdrop';
      if(b?.color){const c=b.color;backdrop.style.background=`rgba(${c.r*255},${c.g*255},${c.b*255},${c.a})`;}
      // Near-full-height issue sheets cover the underlying navigation pill,
      // including the one-pixel strip above their source overlay position.
      if(data.presentation.issueDetailBackdrop.frameIds.includes(id)){
        const status=old.root.layers.find(n=>n.name==='Status Bar'),bounds=status&&effectiveBounds(old,status);
        backdrop.style.background=data.presentation.issueDetailBackdrop.color;
        backdrop.style.clipPath=`inset(${bounds?bounds.y+bounds.height:0}px 0 0)`;
      }
      stage.insertBefore(backdrop,next.el);next.backdrop=backdrop;
      const base=surfaces[0].root;let x=(base.width-next.root.width)/2,y=(base.height-next.root.height)/2;
      const position=next.root.overlayPositionType;
      if(position?.includes('TOP'))y=0;
      if(position?.includes('BOTTOM'))y=base.height-next.root.height;
      if(position?.includes('LEFT'))x=0;
      if(position?.includes('RIGHT'))x=base.width-next.root.width;
      if(position==='MANUAL'&&source){const p=effectiveBounds(old,source);x=p.x+(action.overlayRelativePosition?.x||0);y=p.y+(action.overlayRelativePosition?.y||0);}
      next.el.style.left=x+'px';next.el.style.top=y+'px';next.overlayPosition={x,y};
      if(next.root.overlayBackgroundInteraction==='CLOSE_ON_CLICK_OUTSIDE'){
        backdrop.onclick=closeOverlay;
        next.el.addEventListener('click',e=>{if(busy||next.disposed)return;const p=pointerPosition(next,e);const children=next.root.layers.filter(n=>n.parent===id&&n.visible);if(!children.some(n=>contains(effectiveBounds(next,n),p.x,p.y)))closeOverlay();});
      }
      if(id==='17931:24804')presentAddMenu(old,next);
      next.openingTransition=transition;surfaces.push(next);
    }else if(surfaces.length>1&&mode==='SWAP'){
      next.backdrop=old.backdrop;old.backdrop=null;next.overlayPosition=old.overlayPosition;
      next.overlayRightInset=old.overlayRightInset;
      next.el.style.left=(next.overlayPosition?.x||0)+'px';next.el.style.top=(next.overlayPosition?.y||0)+'px';surfaces[surfaces.length-1]=next;
    }else{
      if(old)history.push(old.root.id);
      // Navigate is a full-screen Figma action, including when initiated in an overlay.
      for(const s of surfaces.slice(0,-1))dispose(s);surfaces.length=0;surfaces.push(next);
    }
    fit();
    if(restoreCommunication){
      for(const saved of restoreCommunication.scrolls){const scroll=next.scrolls.find(v=>v.node.id===saved.id);if(scroll)scrollBy(next,scroll,saved.x,saved.y);}
      if(next.scrollHeader){next.scrollHeader.mode=restoreCommunication.headerMode;updateDirectionalHeader(next);}
    }
    next.el.style.visibility='visible';
    old?.editModeToast?.remove();
    if(old?.root.id===data.presentation.editMode.viewer&&[data.presentation.editMode.editor,persistence?.placedEditor].includes(next.root.id))showEditModeToast(next);
    if(mode!=='OVERLAY'){
      if(action?.resetScrollPosition===false && old)for(let i=0;i<next.scrolls.length;i++){const prior=old.scrolls[i];if(prior)scrollBy(next,next.scrolls[i],prior.x,prior.y);}
      if(old)old.el.style.pointerEvents='none';
    }
    const restoreNavigation=keepNavigationStationary(old,next,transition,mode);
    if(transition?.type==='SMART_ANIMATE'&&next.raster){next.raster.image.style.visibility='hidden';next.artwork.removeAttribute('mask');}
    try{if(next.addMotion)await animateAddMenu(next,true);else if(isEditModeTransition(old,next))await animateEditMode(old,next,transition);else if(isSheetFlowTransition(old,next))await animateEditMode(old,next,transition,data.presentation.sheetFlow);else await animateFrames(old,next,transition);}finally{restoreNavigation?.();}
    if(token!==generation){if(!next.disposed)dispose(next);if(mode!=='OVERLAY'&&old&&!old.disposed)dispose(old);return;}
    if(next.raster){next.raster.image.style.visibility='visible';next.artwork.setAttribute('mask','url(#'+next.raster.liveMask.id+')');}
    if(mode!=='OVERLAY'&&old)dispose(old);
    busy=false;
    await resumeNavigationTimers(next);
    if(next.disposed)return;
    armTimers(next);
    // Preload only immediate graph destinations. This stays entirely local.
    for(const n of next.root.nodes)for(const r of n.reactions)for(const a of r.actions)if(a.destinationId)load(a.destinationId).catch(report);
  }
  async function closeOverlay() {
    if(busy||surfaces.length<2)return;
    const s=surfaces.at(-1),t=s.openingTransition,token=generation;
    busy=true;
    if(s.addMotion)await animateAddMenu(s,false);
    else if(t?.type==='MOVE_IN'&&!testMode){
      const dx=t.direction==='LEFT'?s.root.width:t.direction==='RIGHT'?-s.root.width:0;
      const dy=t.direction==='TOP'?s.root.height:t.direction==='BOTTOM'?-s.root.height:0;
      await s.el.animate([{transform:'translate(0,0)'},{transform:`translate(${dx}px,${dy}px)`}],{duration:t.duration*1000,easing:ease(t)}).finished.catch(()=>{});
    }
    if(token!==generation||s.disposed||surfaces.at(-1)!==s)return;
    rememberComponents(s);surfaces.pop();dispose(s);busy=false;fit();await resumeNavigationTimers(surfaces.at(-1));
  }
  function rememberComponents(s){
    const nav=bottomNavigation(s)?.node;
    componentMemory.set(s.root.id,[...s.states].flatMap(([id,state])=>{
      const node=s.layerMap.get(id);
      if(nav&&(id===nav.id||node?.ancestors.includes(nav.id)||nav.ancestors.includes(id)))return [];
      const target=state.hoverPrevious==='original'?null:state.hoverPrevious||state.target;
      return target?[{id,target}]:[];
    }));
  }
  async function act(s,n,a,hover=false) {
    if(a.type==='CLOSE')return closeOverlay();
    if(a.type==='BACK'){if(surfaces.length>1)return closeOverlay();const id=history.pop();if(id){await navigate(id);history.pop();}return;}
    if(a.type!=='NODE')throw Error('Unsupported extracted action '+a.type);
    // An unconnected Figma reaction has no destination and no visual effect.
    if(!a.destinationId)return;
    if(a.navigation==='CHANGE_TO')return applyState(s,stateOwner(s,n,a.destinationId),a.destinationId,a.transition,hover);
    return navigate(a.destinationId,a.transition,a.navigation,n,a);
  }
  async function restart(){taskPlacement=null;communicationReturn=null;generation++;stationaryNavigation?.cleanup?.();for(const s of surfaces)dispose(s);surfaces.length=0;history.length=0;componentMemory.clear();busy=false;await navigate(data.source.startNodeId);}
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
      if(type==='leave'){s.webPointer=null;if(s.hover){const n=s.hover;s.hover=null;restoreHover(s,n);}return;}
      s.webPointer=p;
      const candidates=hit(s,p,true);
      if(type==='click'){if(s.root.id===data.presentation.taskPlacement.sourceRoot){await previewTaskPlacement(s,p);return;}const n=candidates.find(n=>getReactions(s,n).some(r=>r.trigger?.type==='ON_CLICK'&&r.actions.length));if(n)await trigger(s,n,'ON_CLICK');return;}
      const retained=s.hover&&s.states.get(s.hover.id)?.hoverPrevious!==null&&candidates.some(n=>n.id===s.hover.id||n.ownerId===s.hover.id);
      const n=retained?s.hover:candidates.find(n=>getReactions(s,n).some(r=>r.trigger?.type==='ON_HOVER'&&r.actions.length));
      if(n?.id===s.hover?.id)return;
      if(s.hover){const previous=s.hover;s.hover=null;restoreHover(s,previous);}
      if(n){s.hover=n;await trigger(s,n,'ON_HOVER');}
    },
    async inspectFrame(id){componentMemory.delete(id);generation++;stationaryNavigation?.cleanup?.();for(const s of surfaces)dispose(s);surfaces.length=0;await navigate(id);},
    async dispatchReaction(id){const row=inventory.get(id);if(!row)throw Error('Unknown reaction '+id);let s=surfaces.at(-1);if(s?.root.id!==row.rootId)await this.inspectFrame(row.rootId);s=surfaces.at(-1);const n=s.root.nodes.find(n=>n.id===row.sourceNode);const i=n.reactionIds.indexOf(id);await executeReaction(s,n,n.reactions[i],id);return {frame:this.currentFrame,state:s.states.get(n.id)?.target||null,overlays:surfaces.length-1};},
    diagnostics(){return {frame:this.currentFrame,scale,busy,failures:[...failures],surfaces:surfaces.map(s=>({id:s.root.id,scrolls:s.scrolls.map(v=>({id:v.node.id,x:v.x,y:v.y,maxX:v.maxX,maxY:v.maxY})),states:[...s.states].map(([id,v])=>({id,target:v.target})),unmapped:s.root.nodes.filter(n=>n.visible&&n.reactions.some(r=>r.actions.some(a=>a.navigation==='CHANGE_TO'))&&!findLayer(s,n)).map(n=>n.id)}))};}
  };
  window.prototypeRuntime.ready=restart().catch(report);
})();
