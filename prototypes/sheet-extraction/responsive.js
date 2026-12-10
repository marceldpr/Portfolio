/* Responsive presentation of the same local Figma graph and artwork. */
(() => {
  'use strict';
  const runtime=window.prototypeRuntime,stage=document.getElementById('stage');
  const host=document.createElement('main');host.id='responsive-prototype';host.hidden=true;host.setAttribute('aria-label','Sheets prototype');document.body.append(host);
  const ns='http://www.w3.org/2000/svg',query=new URLSearchParams(location.search);
  let active=false,current='',currentSurface=null,regions=[],serial=0,scheduled=false;
  const element=(tag,className,parent)=>{const e=document.createElement(tag);if(className)e.className=className;if(parent)parent.append(e);return e;};
  const visible=n=>n.visible!==false;
  const children=(s,n)=>s.root.layers.filter(v=>v.parent===n.id&&visible(v));
  const descendants=(s,n)=>s.root.layers.filter(v=>visible(v)&&(v.id===n.id||v.ancestors?.includes(n.id)));
  const textOf=(s,n)=>descendants(s,n).filter(v=>v.type==='TEXT'&&v.text).map(v=>v.text).join(' ');
  const named=(s,name)=>s.root.layers.find(n=>visible(n)&&n.name===name);
  function point(s,n){const b=runtime.bounds(s.root.id,n.id);return{x:b.x+b.width/2,y:b.y+b.height/2};}
  function send(s,type,p){runtime.pointer(s.root.id,type,p).catch(e=>console.error(e));}
  function bind(e,s,n,coordinate){
    const p=event=>coordinate?coordinate(event):point(s,n);
    e.addEventListener('pointermove',event=>{if(event.pointerType!=='touch')send(s,'move',p(event));});
    e.addEventListener('pointerleave',()=>send(s,'leave'));
    e.addEventListener('click',event=>{event.stopPropagation();send(s,'click',p(event));});
  }
  function region(s,n,parent,{wide=false,fit=false,interactive=true,height=null}={}){
    const wrapper=element('div','r-art'+(wide?' r-scroll':'')+(fit?' r-fit':''),parent);
    wrapper.dataset.sourceNode=n.id;
    const svg=document.createElementNS(ns,'svg');svg.classList.add('r-svg');svg.setAttribute('aria-hidden','true');svg.setAttribute('fill','none');wrapper.append(svg);
    const item={s,n,wrapper,svg,signature:'',wide,fit,height};regions.push(item);
    if(wide){wrapper.tabIndex=0;wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label',n.name+' — scroll to view all columns');}
    if(interactive){
      const actionable=descendants(s,n).some(l=>s.root.nodes.find(v=>v.id===l.id)?.reactions.some(r=>r.actions.length));
      if(actionable&&!wide){wrapper.tabIndex=0;wrapper.setAttribute('role','button');wrapper.setAttribute('aria-label',textOf(s,n)||n.name);wrapper.classList.add('r-control');}
      bind(wrapper,s,n,event=>{const b=runtime.bounds(s.root.id,n.id),r=svg.getBoundingClientRect();if(!event.detail&&event.type==='click')return point(s,n);return{x:b.x+(event.clientX-r.x)*item.width/r.width,y:b.y+(event.clientY-r.y)*item.heightValue/r.height};});
      wrapper.addEventListener('keydown',event=>{if(!wide&&['Enter',' '].includes(event.key)){event.preventDefault();send(s,'click',point(s,n));}});
    }
    updateRegion(item);return wrapper;
  }
  function updateRegion(item){
    const {s,n,svg,wrapper}=item,source=runtime.layer(s.root.id,n.id);if(!source)return;
    const b=runtime.bounds(s.root.id,n.id),signature=source.outerHTML;
    if(signature===item.signature)return;item.signature=signature;
    let width=b.width,height=item.height||b.height;
    if(!item.wide&&!item.fit&&width>500){
      const box=source.getBBox(),m=s.svg.getCTM().inverse().multiply(source.getCTM());
      const right=new DOMPoint(box.x+box.width,box.y).matrixTransform(m).x;
      width=Math.min(width,Math.max(1,right-b.x));
    }
    // Native scroll areas expose source content outside the Figma scroll viewport.
    const scrolls=s.scrolls.filter(v=>v.node.id===n.id||v.node.ancestors.includes(n.id));
    if(item.wide)for(const scroll of scrolls){const q=runtime.bounds(s.root.id,scroll.node.id);height=Math.max(height,q.y-b.y+scroll.node.bounds.height+scroll.maxY);width=Math.max(width,q.x-b.x+scroll.node.bounds.width+scroll.maxX);}
    item.width=width;item.heightValue=height;
    svg.setAttribute('viewBox',`${b.x} ${b.y} ${width} ${height}`);svg.setAttribute('width',width);svg.setAttribute('height',height);
    if(item.fit){svg.style.width='100%';svg.style.height='auto';wrapper.style.maxWidth=width+'px';}else{svg.style.width=width+'px';svg.style.height=height+'px';if(!item.wide)wrapper.style.width=width+'px';}
    const defs=document.createElementNS(ns,'defs');
    for(const d of s.svg.querySelectorAll('defs > *, mask, clipPath, filter'))if(!d.parentElement.closest('defs,mask,clipPath,filter')||d.parentElement.localName==='defs')defs.append(d.cloneNode(true));
    const copy=source.cloneNode(true),group=document.createElementNS(ns,'g');
    const m=s.svg.getCTM().inverse().multiply(source.getCTM());copy.removeAttribute('transform');group.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);group.append(copy);
    if(item.wide)for(const scroll of scrolls){const cloned=[copy,...copy.querySelectorAll('[data-node-id]')].find(v=>v.dataset.nodeId===scroll.node.id);cloned?.removeAttribute('clip-path');}
    svg.replaceChildren(defs,group);
    const prefix='r'+(++serial)+'_',ids=new Map();for(const e of svg.querySelectorAll('[id]')){ids.set(e.id,prefix+e.id);e.id=prefix+e.id;}
    for(const e of svg.querySelectorAll('*'))for(const a of [...e.attributes]){let v=a.value.replace(/url\(#([^)]*)\)/g,(_,id)=>`url(#${ids.get(id)||id})`);if(a.localName==='href'&&v.startsWith('#'))v='#'+(ids.get(v.slice(1))||v.slice(1));if(v!==a.value)e.setAttributeNS(a.namespaceURI,a.name,v);}
    // Keep source paint animation timing on cloned artwork where paths still match.
    for(const animation of source.getAnimations({subtree:true})){
      const target=animation.effect?.target;if(!target||!source.contains(target))continue;
      const path=[];let p=target;while(p!==source){path.unshift([...p.parentElement.children].indexOf(p));p=p.parentElement;}
      let destination=copy;for(const index of path)destination=destination?.children[index];
      if(destination){const mirrored=destination.animate(animation.effect.getKeyframes(),animation.effect.getTiming());mirrored.currentTime=animation.currentTime;}
    }
  }
  function nativeText(s,n,parent,tag='p',className=''){
    const e=element(tag,className,parent);e.textContent=n.text||textOf(s,n);
    const style=n.fontName?.style||'';if(/semibold|bold/i.test(style))e.style.fontWeight='600';return e;
  }
  function card(s,n,parent){
    const e=element('button','r-card',parent);e.type='button';e.dataset.sourceNode=n.id;e.setAttribute('aria-label',textOf(s,n));
    const icon=descendants(s,n).find(v=>v.name==='Image with Fixed Ratio');if(icon)region(s,icon,e,{interactive:false});
    const body=element('span','r-card-body',e),texts=descendants(s,n).filter(v=>v.type==='TEXT'&&v.text);
    texts.forEach((v,i)=>nativeText(s,v,body,i?'span':'strong',i?'r-muted':''));bind(e,s,n);return e;
  }
  function flow(s,n,parent,depth=0){
    if(!n||!visible(n)||depth>16)return;
    const kids=children(s,n),b=n.bounds;
    if(n.type==='TEXT'){nativeText(s,n,parent);return;}
    if(n.name==='Text'&&textOf(s,n)){nativeText(s,n,parent,'p','r-description');return;}
    if(n.name==='Title'&&textOf(s,n)){nativeText(s,n,parent,'h2');return;}
    if(n.name==='Card'){card(s,n,parent);return;}
    if(n.name.startsWith('Divider'))return;
    if(n.name==='Alert'){
      const box=element('div','r-alert',parent);for(const child of kids){if(child.type==='TEXT')nativeText(s,child,box);else region(s,child,box);}return;
    }
    if(n.name==='Upload / Upload List Item / Picture card'){
      const box=element('div','r-upload-item',parent);for(const child of kids)flow(s,child,box,depth+1);return;
    }
    if(n.name==='Progress / Standard'){
      const box=element('div','r-progress',parent);for(const child of kids){if(child.type==='TEXT')nativeText(s,child,box);else region(s,child,box,{fit:true});}return;
    }
    if(n.type==='INSTANCE'){region(s,n,parent,{fit:b.width>500,wide:b.width>500&&/Select/.test(n.name)});return;}
    // Keep drawings and tables intact and readable inside native pan/scroll areas.
    if(/^(Table|Loading table|Pending table content|Table loading state|Frame 63032|Frame 63026)$/.test(n.name)&&b.width>500&&b.height>100){region(s,n,parent,{wide:true});return;}
    if(n.type==='RECTANGLE'||n.type==='VECTOR'||n.type==='GROUP'||!kids.length){if(b.width>1&&b.height>1)region(s,n,parent,{fit:true});return;}
    if(kids.length===1){flow(s,kids[0],parent,depth+1);return;}
    const horizontal=kids.length>1&&kids.every(c=>Math.abs(c.bounds.y-kids[0].bounds.y)<Math.min(25,c.bounds.height));
    const box=element('div',horizontal?'r-row':'r-stack',parent);
    for(const child of kids)flow(s,child,box,depth+1);
  }
  function heading(s,n,parent){
    const texts=descendants(s,n).filter(v=>v.type==='TEXT'&&v.text);
    for(const [i,t]of texts.entries())nativeText(s,t,parent,i?'p':'h1',i?'r-description':'');
  }
  function drawer(s,parent){
    const drawer=named(s,'Drawer');if(!drawer)return flow(s,s.root.layers[0],parent);
    const parts=children(s,drawer),heads=parts.filter(n=>n.name==='Head'),head=heads[0],footer=heads.at(-1),content=parts.find(n=>n.name==='Content Wrapper');
    const shell=element('section','r-drawer',parent),bar=element('header','r-drawer-head',shell);
    for(const n of children(s,head)){if(n.type==='TEXT')nativeText(s,n,bar,'strong');else region(s,n,bar);}
    const body=element('div','r-drawer-body',shell);
    const steps=descendants(s,content).find(n=>n.name==='Steps');
    if(steps){const details=element('details','r-steps',body),summary=element('summary','',details);summary.textContent='Upload progress';region(s,steps,details);}
    const columns=children(s,content).filter(n=>n.name==='Content Wrapper');
    const main=columns.at(-1)||content,panel=element('div','r-panel',body);
    for(const child of children(s,main)){
      if(/^Frame 5[56]$/.test(child.name)&&descendants(s,child).some(n=>n.name==='Title')){
        const kids=children(s,child),top=kids.find(n=>/^Frame 55$/.test(n.name));
        if(child.name==='Frame 56'&&top){heading(s,top,panel);for(const n of kids.filter(n=>n!==top))flow(s,n,panel);}else heading(s,child,panel);
      }else flow(s,child,panel);
    }
    const foot=element('footer','r-drawer-footer',shell);
    for(const n of descendants(s,footer).filter(n=>n.type==='INSTANCE'&&n.name==='Button / Basic'))region(s,n,foot);
    return shell;
  }
  function home(s,parent){
    const shell=element('section','r-home',parent),top=element('header','r-topbar',shell);
    const logo=s.root.layers.find(n=>visible(n)&&n.name==='Menu / Menu Item / TruScope Logo');if(logo)region(s,logo,top,{interactive:false});
    const title=s.root.layers.find(n=>n.type==='TEXT'&&n.text==='Project Demo');if(title)nativeText(s,title,top,'strong');
    const navigation=element('details','r-navigation',top),summary=element('summary','',navigation);summary.textContent='Menu';summary.setAttribute('aria-label','Project navigation');
    const menuPanel=element('div','r-navigation-panel',navigation);
    const rail=element('div','r-row',menuPanel);
    for(const n of s.root.layers.filter(n=>visible(n)&&n.name==='Menu / Menu Item / Inline / Navigation Item'&&n.bounds.width<100))region(s,n,rail);
    const menu=s.root.layers.find(n=>n.name==='*Menu*'&&n.bounds.width>200);if(menu)region(s,menu,menuPanel);
    const utilities=element('div','r-row',menuPanel);
    for(const n of s.root.layers.filter(n=>visible(n)&&['Menu / Menu Item / Horizontal','Menu / Menu Item / Logo placeholder','App Shells Menu Avatar'].includes(n.name)))region(s,n,utilities);
    const main=element('div','r-main',shell);
    const search=named(s,'Input / Search');
    if(search){const bar=element('div','r-search',main);bar.textContent='Search';const icon=descendants(s,search).find(n=>n.name==='Icon / SearchOutlined');if(icon)region(s,icon,bar);bind(bar,s,search);}
    const crumbs=s.root.layers.find(n=>visible(n)&&n.name==='Breadcrumb');if(crumbs)region(s,crumbs,main);
    const titleRow=element('div','r-title-row',main);element('h1','',titleRow).textContent='Sheets';
    const upload=s.root.nodes.find(n=>n.name==='Button'&&n.reactions.some(r=>r.actions.some(a=>a.navigation==='NAVIGATE')));if(upload)region(s,s.layerMap.get(upload.id),titleRow);
    const dropdown=s.root.layers.find(n=>visible(n)&&n.name==='Dropdown Menu');if(dropdown){const menu=element('div','r-upload-menu',main);region(s,dropdown,menu);}
    const description=s.root.layers.find(n=>n.type==='TEXT'&&n.text?.startsWith('Manage every project sheet'));if(description)nativeText(s,description,main,'p','r-description');
    const tabs=named(s,'Tab item');if(tabs)region(s,tabs,main);
    const filters=s.root.layers.filter(n=>n.parent===named(s,'Buttons')?.id&&visible(n));
    const filterBar=element('div','r-filters',main);for(const n of filters)flow(s,n,filterBar);
    const filterHeader=named(s,'Filter & Header');
    const summaryRow=filterHeader&&descendants(s,filterHeader).find(n=>n.name==='Frame 7');if(summaryRow)flow(s,summaryRow,main);
    const table=element('div','r-table-scroll',main);table.tabIndex=0;table.setAttribute('role','region');table.setAttribute('aria-label','Project sheets — scroll to view all columns');
    const header=named(s,'Frame 8'),rows=named(s,'Table rows');if(header)region(s,header,table,{interactive:true});if(rows)region(s,rows,table,{wide:true});
    const message=s.root.layers.find(n=>visible(n)&&n.name==='Message');if(message&&message.bounds.x<s.root.absoluteBoundingBox.x+s.root.width)region(s,message,main,{fit:true});
  }
  function modal(s,parent){
    const overlay=s.root.layers.find(n=>visible(n)&&n.name==='Modal / With Overlay');if(!overlay)return;
    const source=descendants(s,overlay).find(n=>n.name==='Modal / Basic');if(!source)return;
    const backdrop=element('div','r-modal-backdrop',parent),dialog=element('section','r-modal',backdrop);dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',textOf(s,source).slice(0,80));
    for(const n of children(s,source)){
      if(n.name==='_Button Close'){const close=element('div','r-modal-close',dialog);region(s,n,close);}
      else flow(s,n,dialog);
    }
  }
  function sync(){
    scheduled=false;if(!active||!runtime.surfaces.length)return;
    const s=runtime.surfaces.at(-1),key=s.root.id+':'+runtime.surfaces.length;
    if(key!==current||s!==currentSurface){
      current=key;currentSurface=s;regions=[];host.replaceChildren();host.scrollTop=0;
      if(s.root.width===1728)home(s,host);else drawer(s,host);
      modal(s,host);
      host.dataset.frameId=s.root.id;
    }
    for(const item of regions)updateRegion(item);
    for(const card of host.querySelectorAll('.r-card'))card.classList.toggle('is-hovered',!!s.states.get(card.dataset.sourceNode)?.target);
  }
  function schedule(){if(!scheduled){scheduled=true;requestAnimationFrame(sync);}}
  function resize(){
    // Reflow is explicitly opt-in; window resizing preserves the source layout.
    const enabled=query.get('responsive')==='1';
    active=enabled;document.body.classList.toggle('responsive-mode',active);host.hidden=!active;
    const viewport=document.getElementById('viewport');viewport.inert=active;viewport.setAttribute('aria-hidden',String(active));
    if(active)schedule();
  }
  new MutationObserver(schedule).observe(stage,{subtree:true,childList:true,attributes:true});
  addEventListener('resize',resize);runtime.ready.then(resize);resize();
})();
