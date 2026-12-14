const NS = 'http://www.w3.org/2000/svg';
const viewport = document.querySelector('#viewport');
const fit = document.querySelector('#fit');
const stage = document.querySelector('#stage');
const controls = document.querySelector('#debug-controls');
const params = new URLSearchParams(location.search);
const debug = params.get('debug') === '1';
const cache = new Map();
const scenes = new Map();
const paintOrders = new Map();
const log = [];
let data;
let current;
let generation = 0;
let inspecting = params.get('inspect') === '1';
let history = [];
let serial = 0;
let paused = false;
const timers = new Set();
const tabNames = ['Sobre', 'Conversas', 'Discussões', 'Atividade'];
const tabScreens = { Sobre: '15176:14691', Conversas: '15176:14897', Discussões: '15491:9002', Atividade: '15532:14683' };
const appScreens = new Set([...Object.values(tabScreens), '15176:15975']);
const assistantNodes = {
  '15841:22455': '15841:22485', '15340:10931': '15340:10938',
  '15176:14691': '15176:14871', '15176:14897': '15748:80195',
  '17920:9170': '17920:9238', '15176:18539': '15761:80459',
  '15176:16828': '15766:80746', '15176:17121': '15766:80885',
  '15176:17426': '15176:17494', '15176:15975': '15766:81023',
  '15491:9002': '15491:9077', '15532:14683': '15532:14855',
  '15176:17937': 'I15176:18135;15866:12508',
  '15176:18238': 'I15176:18436;15866:12508',
  '15530:10405': 'I15866:13262;15866:12639',
};
const sectionScreens = { Insights: '15340:10931', Relatórios: '15176:19250', Qualidade: '15176:19701' };
const qaEvaluationScreens = ['15176:17937', '15176:18238'];
const qaConfirmationDelay = 3000;
let conversationScreen = '15176:14897';
const localConversation = { draft: '', draftRuns: [], messages: [] };
const dockAttachments = {
  '15176:20901': ['15766:84299'],
  '15176:18539': ['15761:80460', '15761:80461'],
  '15176:16828': ['15766:80747', '15766:80748'],
  '15176:17121': ['15766:80886', '15766:80887'],
  '15176:17937': ['I15176:18135;15859:25169', 'I15176:18135;15859:25167', 'I15176:18135;15859:25168', '15872:13495'],
  '15176:18238': ['I15176:18436;15859:25169', 'I15176:18436;15859:25167', 'I15176:18436;15859:25168', '15872:15511'],
  '15530:10405': ['15866:13262', '15872:13651'],
};

const node = id => data.nodes[id];
const bounds = n => n.absoluteBoundingBox;
const children = n => (n.children ?? []).map(node).filter(Boolean);
const descendants = n => [n, ...children(n).flatMap(descendants)];
const elementId = (screen, id) => `figma-${encodeURIComponent(screen)}-${encodeURIComponent(id)}`;
const easing = t => ({ LINEAR: 'linear', EASE_IN: 'cubic-bezier(.42,0,1,1)', EASE_OUT: 'cubic-bezier(0,0,.58,1)', EASE_IN_AND_OUT: 'cubic-bezier(.42,0,.58,1)', EASE_IN_OUT: 'cubic-bezier(.42,0,.58,1)' })[t?.easing?.type] ?? 'linear';
const duration = t => (t?.duration ?? 0) * 1000;

// Geometry belongs to the exported design. These generated rules only place
// source layers and transparent hit areas; no responsive layout is introduced.
function place(el, rect) {
  el.style.left = `${rect.x}px`; el.style.top = `${rect.y}px`;
  el.style.width = `${rect.width}px`; el.style.height = `${rect.height}px`;
}

function identify(el, n, screenId, context = '') {
  el.dataset.figmaNodeId = n.id;
  el.dataset.figmaLayerName = n.name;
  el.dataset.prototypeScreenId = screenId;
  el.dataset.prototypeElementId = elementId(screenId, context ? `${context}/${n.id}` : n.id);
  if (context) el.dataset.prototypeOriginInstance = context;
}

function schedule(fn, delay, scene) {
  const timer = setTimeout(() => { timers.delete(timer); if (current === scene) fn(); }, delay);
  timers.add(timer); return timer;
}

async function svgAsset(path) {
  if (!cache.has(path)) cache.set(path, fetch(new URL(path, import.meta.url)).then(r => {
    if (!r.ok) throw new Error(`Missing local asset: ${path}`);
    return r.text();
  }));
  const xml = new DOMParser().parseFromString(await cache.get(path), 'image/svg+xml');
  const svg = document.importNode(xml.documentElement, true);
  if (svg.localName !== 'svg') throw new Error(`Invalid SVG: ${path}`);
  isolateSvgIds(svg);
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}

function isolateSvgIds(svg) {
  // Each screen/state can coexist during transitions. Isolate mask, gradient,
  // image and filter IDs while retaining all original data-node-id attributes.
  const prefix = `asset-${serial++}-`;
  const ids = new Map([...svg.querySelectorAll('[id]')].map(el => [el.id, prefix + el.id]));
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      let value = a.value.replace(/url\(#([^)]*)\)/g, (_, id) => `url(#${ids.get(id) ?? id})`);
      if ((a.localName === 'href') && value.startsWith('#')) value = '#' + (ids.get(value.slice(1)) ?? value.slice(1));
      if (a.name === 'id') value = ids.get(a.value);
      if (value !== a.value) el.setAttributeNS(a.namespaceURI, a.name, value);
    }
  }
}

function visual(svg, id) {
  return [...svg.querySelectorAll('[data-node-id]')].find(el => el.dataset.nodeId === id);
}

function annotate(svg, scene, context = '') {
  for (const el of svg.querySelectorAll('[data-node-id]')) {
    const n = node(el.dataset.nodeId);
    if (n) identify(el, n, scene.id, context);
  }
}

function relative(n, root) {
  const b = bounds(n), r = bounds(root);
  return { x: b.x - r.x, y: b.y - r.y, width: b.width, height: b.height };
}

function visible(n) {
  if (n.visible === false) return false;
  let parent = node(n.parentId);
  while (parent) { if (parent.visible === false) return false; parent = node(parent.parentId); }
  return true;
}

function meaningfulText(n) {
  return descendants(n).filter(x => visible(x) && x.characters).map(x => x.characters).join(' ').trim() || n.name;
}

function resize() {
  if (!current) return;
  const b = bounds(current.root);
  const scale = Math.min(1, viewport.clientWidth / b.width, viewport.clientHeight / b.height);
  // Anchor the source artwork at the left. The white main surface fills the
  // remaining viewport width without stretching source text, icons or hit areas.
  fit.style.width = `${viewport.clientWidth}px`; fit.style.height = `${b.height * scale}px`;
  stage.style.width = `${b.width}px`; stage.style.height = `${b.height}px`;
  stage.style.transform = `scale(${scale})`;
  stage.dataset.scale = String(scale);
  if (current.dock) {
    const rect = bounds(current.dock.n), top = stage.getBoundingClientRect().top;
    place(current.dock.container, { x: viewport.clientWidth / scale - 32 - rect.width,
      y: (viewport.clientHeight - top) / scale - 32 - rect.height, width: rect.width, height: rect.height });
  }
  current.layoutComposer?.();
  current.layoutComposerTooltip?.();
  current.layoutSurfaces?.(viewport.clientWidth / scale);
  current.layoutBackdrop?.({ y: -stage.getBoundingClientRect().top / scale, height: viewport.clientHeight / scale });
  for (const divider of current.conversationDividers ?? []) divider.el.style.width = `${Math.max(0, viewport.clientWidth / scale - divider.x)}px`;
}

function sliceVisual(scene, n) {
  const svg = document.createElementNS(NS, 'svg');
  const r = relative(n, scene.root);
  svg.setAttribute('viewBox', `${r.x} ${r.y} ${r.width} ${r.height}`);
  svg.setAttribute('fill', 'none');
  const defs = scene.art.querySelector('defs'); if (defs) svg.append(defs.cloneNode(true));
  const original = visual(scene.art, n.id); if (original) svg.append(original.cloneNode(true));
  return svg;
}

function sliceRaster(scene, n, padding = 0) {
  const svg = scene.art.cloneNode(true), r = relative(n, scene.root);
  svg.setAttribute('viewBox', `${r.x-padding} ${r.y-padding} ${r.width+padding*2} ${r.height+padding*2}`);
  svg.style.overflow = 'hidden';
  // A crop represents this source node, not the entire underlying frame.
  for (const el of svg.querySelectorAll('[data-node-id]')) {
    el.removeAttribute('data-node-id');
    for (const key of ['figmaNodeId','figmaLayerName','prototypeScreenId','prototypeElementId']) delete el.dataset[key];
  }
  identify(svg, n, scene.id);
  return svg;
}

async function attachDockActions(scene) {
  const dock = scene.dock;
  if (!dock) return;
  for (const id of dockAttachments[scene.id] ?? []) {
    const n = node(id), original = visual(scene.art, id), rect = relative(n, dock.n);
    const qaExit = ['15872:13495','15872:15511','15872:13651'].includes(id);
    // Flattened QA exports include the conversation behind the invisible
    // tooltip area. Move and erase only the visible exit icon, not that area.
    const cropNode = qaExit ? {...n,absoluteBoundingBox:{...bounds(n),x:bounds(n).x+rect.width-64,y:bounds(n).y+rect.height-64,width:64,height:64}} : n;
    const holder = localElement('div', 'dock-action'); holder.dataset.dockAction = id;
    place(holder, rect);
    const svg = original ? sliceVisual(scene, n) : sliceRaster(scene, cropNode, 16);
    svg.classList.add('art');
    if (!original) { const crop=relative(cropNode,n);place(svg, {x:crop.x-16,y:crop.y-16,width:crop.width+32,height:crop.height+32}); svg.style.position='absolute'; }
    holder.append(svg); dock.container.append(holder);
    if (original) original.style.visibility = 'hidden';
    else {
      const mask = localElement('div', 'assistant-source-mask'), r = relative(cropNode, scene.root);
      place(mask, {x:r.x-16,y:r.y-16,width:r.width+32,height:r.height+32}); scene.el.append(mask);
    }
    for (const child of descendants(n)) dock.members.add(child.id);
    if (qaExit) {
      scene.nativeExitIds ??= new Set();
      for(const child of descendants(n))scene.nativeExitIds.add(child.id);
      holder.classList.add('qa-exit');
      const hover=await svgAsset('assets/15872-15235.svg');hover.classList.add('art','qa-exit-hover');holder.append(hover);
      const button=localElement('button','qa-exit-button');button.type='button';button.setAttribute('aria-label','Sair da avaliação');identify(button,n,scene.id,'exit');
      place(button,{x:rect.width-64,y:rect.height-64,width:64,height:64});holder.append(button);
      const label=localElement('button','qa-exit-label');label.type='button';label.setAttribute('aria-label','Sair da avaliação');
      place(label,{x:0,y:rect.height-64,width:223,height:64});holder.append(label);
      const show=()=>{if(!holder.classList.contains('is-open'))animateDockOption(visual(hover,'15872:15236'));holder.classList.add('is-open');},hide=()=>holder.classList.remove('is-open');
      button.addEventListener('pointerenter',show);button.addEventListener('focus',show);holder.addEventListener('pointerleave',hide);
      const labelNode=node('15872:15238');
      const labelHover=await styledVariant(scene,labelNode,node('15748:79391'),node('15872:15235'),hover);
      labelHover.classList.add('art','qa-exit-label-hover');place(labelHover,relative(labelNode,node('15872:15235')));holder.append(labelHover);
      label.addEventListener('pointerenter',()=>holder.classList.add('is-label-hovered'));
      label.addEventListener('pointerleave',()=>holder.classList.remove('is-label-hovered'));
      label.addEventListener('focus',()=>holder.classList.add('is-label-hovered'));
      label.addEventListener('blur',()=>holder.classList.remove('is-label-hovered'));
      const confirmation=localElement('div','qa-exit-confirmation');confirmation.hidden=true;
      confirmation.setAttribute('role','dialog');confirmation.setAttribute('aria-label','Deseja sair da avaliação?');
      const confirmationArt=await svgAsset('assets/15872-15171.svg');confirmationArt.classList.add('art');confirmation.append(confirmationArt);holder.append(confirmation);
      const controls=[];
      for(const [id,label,targetId] of [['15872:15185','Voltar','15748:79362'],['15872:15186','Sair','15748:79329']]){
        const n=node(id),control=localElement('button','qa-exit-choice');control.type='button';control.setAttribute('aria-label',label);
        identify(control,n,scene.id,'exit-confirmation');place(control,relative(n,node('15872:15171')));
        const art=await styledVariant(scene,n,node(targetId),node('15872:15171'),confirmationArt);art.classList.add('art');control.append(art);
        confirmation.append(control);controls.push(control);
      }
      const [back,leave]=controls;
      const close=(restoreFocus=true)=>{
        if(confirmation.hidden)return;
        confirmation.hidden=true;holder.classList.remove('is-confirming','is-label-hovered');
        scene.exitConfirmation=null;
        document.removeEventListener('pointerdown',outside,true);
        if(restoreFocus){button.focus();if(scene.states.get('qa-reasons')?.targetId==='15176:21685')timed(scene,node('15176:21685'));}
      };
      const outside=e=>{if(!holder.contains(e.target))close();};
      const open=()=>{
        if(!confirmation.hidden)return;
        clearOtherDockHovers(scene,holder);
        if(scene.qaAdvanceTimer){clearTimeout(scene.qaAdvanceTimer);timers.delete(scene.qaAdvanceTimer);}
        confirmation.hidden=false;holder.classList.add('is-confirming');holder.classList.remove('is-label-hovered');
        scene.exitConfirmation={close};document.addEventListener('pointerdown',outside,true);back.focus();
      };
      back.addEventListener('click',()=>close());
      leave.addEventListener('click',()=>navigate('15176:19701',null,{resetScrollPosition:true}));
      confirmation.addEventListener('keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();close();}
        if(e.key==='Tab'){e.preventDefault();(document.activeElement===back?leave:back).focus();}
      });
      for(const b of [button,label])b.addEventListener('click',open);
    }
  }
}

function fixSourceEdge(scene) {
  if (scene.layoutSurfaces) return;
  if (bounds(scene.root).width < 1800) return;
  // The exported content frame is 2px narrower than the outer canvas. Fill
  // that unused canvas strip using the adjacent surface, including its header.
  const edge = localElement('div', 'source-edge');
  if (!appScreens.has(scene.id)) edge.style.background='white';
  place(edge, {x:bounds(scene.root).width-2,y:0,width:3,height:bounds(scene.root).height});
  scene.el.append(edge);
}

function createResponsiveSurfaces(scene) {
  const header = descendants(scene.root).find(n => {
    const r = relative(n, scene.root);
    return visible(n) && r.x === 480 && r.y === 0 && r.height === 216 && r.width > 1400;
  });
  if (!header) return;
  const updates = [];
  const extendShape = (shape, r) => {
    if (shape.tagName === 'path') {
      const original = shape.getAttribute('d');
      updates.push(width => shape.setAttribute('d', original.replace(/-?\d*\.?\d+/g, value =>
        Number(value) >= r.x + r.width - 16 ? Number(value) + width - r.x - r.width : value)));
    } else if (shape.tagName === 'rect') {
      updates.push(width => shape.setAttribute('width', width - r.x));
    }
  };
  for (const shape of visual(scene.art, header.id)?.children ?? []) {
    if (['path', 'rect'].includes(shape.tagName)) extendShape(shape, relative(header, scene.root));
  }
  // Extend only background surfaces. Text, cards and their hit regions retain
  // source dimensions; the rounded panel corner follows the viewport edge.
  for (const n of descendants(scene.root)) {
    if (!visible(n)) continue;
    const r = relative(n, scene.root), el = visual(scene.art, n.id);
    if (!el || r.x !== 480 || r.width < 1400) continue;
    if (n.type === 'RECTANGLE' && r.y === 208) extendShape(el, r);
    if (r.y === 0 && r.height === 1080) {
      for (const shape of el.children) if (shape.tagName === 'rect') extendShape(shape, r);
    }
  }
  const rootVisual = visual(scene.art, scene.id);
  const clipId = rootVisual?.getAttribute('clip-path')?.match(/url\(#(.+)\)/)?.[1];
  const clip = clipId && scene.art.querySelector(`[id="${clipId}"] rect`);
  if (clip) updates.push(width => clip.setAttribute('width', width));
  // The completion overlay is part of the exported SVG, below the dialog.
  // Widen that same rectangle to avoid seams or changing its opacity/layering.
  const overlay = descendants(scene.root).find(n => n.name === 'Modal / With Overlay');
  if (overlay) {
    scene.modalNodeIds = new Set(descendants(overlay).map(n => n.id));
    const mask = visual(scene.art, overlay.id)?.querySelector(':scope > rect');
    if (mask) {
      updates.push(width => mask.setAttribute('width', width));
      scene.layoutBackdrop = ({ y, height }) => {
        for (const shape of [mask, clip].filter(Boolean)) {
          shape.setAttribute('y', y); shape.setAttribute('height', height);
        }
      };
    }
  }
  scene.layoutSurfaces = width => updates.forEach(update => update(width));
}

function localElement(tag, className, text) {
  const el = document.createElement(tag); el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

async function openSourcePopup(scene, source, anchor, popupId) {
  const wasOpen = scene.popup?.sourceId === source.id;
  scene.popup?.close();
  if (wasOpen) return;
  const popup = localElement('div', 'source-popup'), r = relative(source, scene.root);
  identify(popup, node(popupId), scene.id, source.id);
  popup.setAttribute('role', 'dialog'); popup.setAttribute('aria-label', popupId==='14989:22515'?'Selecionar período':'Selecionar opção');
  const b = bounds(node(popupId));
  place(popup,{x:r.x,y:r.y+r.height+8,width:popupId==='14989:22515'?b.width:r.width,height:b.height});
  const close = () => { popup.remove(); anchor.setAttribute('aria-expanded','false'); document.removeEventListener('pointerdown',outside,true); document.removeEventListener('keydown',escape); if(scene.popup?.sourceId===source.id)scene.popup=null; };
  const outside = e => { if(!popup.contains(e.target)&&e.target!==anchor)close(); };
  const escape = e => { if(e.key==='Escape'){close();anchor.focus();} };
  scene.popup={sourceId:source.id,element:popup,close}; scene.el.append(popup); anchor.setAttribute('aria-expanded','true');
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
  const art = await svgAsset(`assets/${popupId.replace(':','-')}.svg`);
  if(scene.popup?.element!==popup)return;
  art.classList.add('art');art.setAttribute('preserveAspectRatio','none');popup.append(art);
  // The source select contains generic menu items; retain those exact labels.
  // Calendar cells are the actual December 2020 grid provided by the source.
  const calendar=popupId==='14989:22515';
  for(let i=0;i<(calendar?42:6);i++){
    const button=localElement('button','popup-option');button.type='button';
    const day=new Date(2020,10,29+i),label=calendar?day.toLocaleDateString('pt-BR'):'Select menu item';
    button.setAttribute('aria-label',label);identify(button,node(popupId),scene.id,`${source.id}/option-${i}`);
    place(button,calendar?{x:14+(i%7)*36,y:78+Math.floor(i/7)*30,width:36,height:30}:{x:4,y:4+i*32,width:r.width-8,height:32});
    button.addEventListener('click',()=>{
      if(calendar){
        const input=localElement('span','chosen-date',label);place(input,{x:r.x+12,y:r.y+8,width:r.width-45,height:24});
        scene.el.querySelector(`[data-date-for="${source.id}"]`)?.remove();input.dataset.dateFor=source.id;scene.el.append(input);
      }
      close();anchor.focus();
    });popup.append(button);
  }
}

function readRichText(element) {
  const runs=[];
  const walk=(child,marks={})=>{
    if(child.nodeType===Node.TEXT_NODE){if(child.textContent)runs.push({text:child.textContent,...marks});return;}
    if(child.nodeType!==Node.ELEMENT_NODE)return;
    if(child.tagName==='BR'){runs.push({text:'\n',...marks});return;}
    if(['DIV','P'].includes(child.tagName)&&runs.length&&!runs.at(-1).text.endsWith('\n'))runs.push({text:'\n'});
    const next={bold:marks.bold||['B','STRONG'].includes(child.tagName)||Number(child.style.fontWeight)>=600,
      italic:marks.italic||['I','EM'].includes(child.tagName)||child.style.fontStyle==='italic',
      underline:marks.underline||child.tagName==='U'||child.style.textDecoration.includes('underline')};
    child.childNodes.forEach(n=>walk(n,next));
  };
  element.childNodes.forEach(n=>walk(n));return runs;
}

function animateDockOption(element) {
  if(!element||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  element.animate([{transform:'translateX(48px)',opacity:0},{transform:'translateX(0)',opacity:1}],{duration:160,easing:'cubic-bezier(.16,1,.3,1)'});
}

function clearOtherDockHovers(scene,keep) {
  for(const [key,state] of [...scene.states].reverse()) {
    if(state.transient && state.container.closest('.assistant-dock') && state.host!==keep && !state.host.contains(keep) && !keep.contains(state.host))restoreState(scene,key);
  }
}

function dockActionBlocked(context) {
  if(!context.container?.closest('.assistant-dock'))return false;
  if(context.scene.exitConfirmation)return true;
  const confirmation=[...context.scene.states.values()].find(state=>/^State=Confirmation/.test(node(state.targetId)?.name??''));
  return Boolean(confirmation && !confirmation.host.contains(context.hit??context.container));
}

function sizeConfetti(group) {
  for(const piece of group?.querySelectorAll('path[data-node-id]')??[])piece.classList.add('confetti-piece');
}

function renderRichText(element,runs) {
  element.replaceChildren();
  for(const run of runs){
    let content=document.createTextNode(run.text);
    for(const [mark,tag] of [['underline','u'],['italic','em'],['bold','strong']])if(run[mark]){const wrapper=document.createElement(tag);wrapper.append(content);content=wrapper;}
    element.append(content);
  }
}

function createComposerTooltips(scene,composer) {
  // Warm Tooltip timing and shared travelling label, adapted to the static player.
  const tip=localElement('div','composer-tooltip');tip.id=`composer-tooltip-${scene.id.replace(':','-')}`;
  tip.setAttribute('role','tooltip');tip.hidden=true;composer.append(tip);
  let pending,closing,warmUntil=0,active,pendingButton;
  const position=()=>{
    if(!active||tip.hidden)return;
    const scale=Number(stage.dataset.scale),b=active.getBoundingClientRect(),c=composer.getBoundingClientRect();
    const anchor=(b.x+b.width/2-c.x)/scale,half=tip.offsetWidth/2;
    // Constrain to the viewport, not the editor: the right-hand controls have
    // room above them even when the label extends beyond the editor's edge.
    const x=Math.max((8-c.x)/scale+half,Math.min((viewport.clientWidth-8-c.x)/scale-half,anchor));
    tip.style.left=`${x}px`;tip.style.top=`${(b.y-c.y)/scale-8}px`;
    tip.style.setProperty('--tooltip-arrow-left',`${Math.max(12,Math.min(tip.offsetWidth-12,half+anchor-x))}px`);
  };
  const hide=()=>{clearTimeout(pending);clearTimeout(closing);if(!tip.hidden)warmUntil=performance.now()+300;tip.hidden=true;active?.removeAttribute('aria-describedby');active=null;pendingButton=null;};
  const open=button=>{
    clearTimeout(pending);clearTimeout(closing);
    pendingButton=button;
    const show=()=>{
      if(!composer.isConnected)return;
      const warm=!tip.hidden||performance.now()<warmUntil;
      active?.removeAttribute('aria-describedby');active=button;
      tip.textContent=button.getAttribute('aria-label');tip.hidden=false;
      button.setAttribute('aria-describedby',tip.id);
      tip.classList.toggle('is-travelling',warm);position();
      if(!warm&&!matchMedia('(prefers-reduced-motion: reduce)').matches)tip.animate([{opacity:0,filter:'blur(4px)',scale:.94},{opacity:1,filter:'blur(0)',scale:1}],{duration:160,easing:'ease-out'});
    };
    if(!tip.hidden||performance.now()<warmUntil)show();else pending=setTimeout(show,650);
  };
  const leave=button=>{if(pendingButton!==button&&active!==button)return;clearTimeout(pending);closing=setTimeout(hide,60);};
  tip.addEventListener('pointerenter',()=>clearTimeout(closing));tip.addEventListener('pointerleave',()=>leave(active));
  scene.closeComposerTooltip=hide;
  scene.layoutComposerTooltip=position;
  return button=>{button.addEventListener('pointerenter',()=>open(button));button.addEventListener('pointerleave',()=>leave(button));button.addEventListener('focus',()=>open(button));button.addEventListener('blur',()=>leave(button));button.addEventListener('click',hide);};
}

function createComposer(scene) {
  if(!['15176:18539','15176:16828','15176:17121'].includes(scene.id))return;
  const inputNode=descendants(scene.root).find(n=>n.name==='Texto input');
  const list=descendants(scene.root).find(n=>n.name==='X / Bubble / List');
  if(!inputNode||!list)return;
  const r=relative(inputNode,scene.root), placeholder=descendants(inputNode).find(n=>n.name==='Placeholder');
  if(placeholder)visual(scene.art,placeholder.id)?.setAttribute('visibility','hidden');
  const composerIds=new Set(descendants(inputNode).map(n=>n.id));
  for(const hit of scene.el.querySelectorAll('.hit'))if(composerIds.has(hit.dataset.hitNodeId))hit.remove();
  const composer=localElement('div','message-composer'),composerArt=sliceVisual(scene,inputNode);
  isolateSvgIds(composerArt);composerArt.classList.add('art');composer.append(composerArt);scene.el.append(composer);
  visual(scene.art,inputNode.id)?.setAttribute('visibility','hidden');
  const background=visual(composerArt,inputNode.id);
  const backgroundRects=[...background.children].filter(e=>e.tagName==='rect');
  const toolbar=descendants(inputNode).find(n=>n.name==='Botões-bottom');
  const toolbarRects=[...visual(composerArt,toolbar.id).children].filter(e=>e.tagName==='rect');
  const right=descendants(inputNode).find(n=>n.name==='Dir');
  const rightArt=visual(composerArt,right.id);
  const filterId=background.getAttribute('filter')?.match(/#([^)]*)/)?.[1];
  const shadow=filterId&&[...composerArt.querySelectorAll('filter')].find(e=>e.id===filterId);
  const shadowWidth=shadow&&Number(shadow.getAttribute('width'));
  const resizedRects=[...backgroundRects,...toolbarRects].map(el=>({el,width:Number(el.getAttribute('width'))}));
  const input=localElement('div','message-input');input.contentEditable='true';input.dataset.placeholder='Digite uma mensagem...';input.setAttribute('role','textbox');input.setAttribute('aria-multiline','true');input.setAttribute('aria-label','Mensagem');input.spellcheck=true;
  identify(input,placeholder??inputNode,scene.id,'composer');place(input,{x:r.x+16,y:r.y+16,width:r.width-62,height:44});
  renderRichText(input,localConversation.draftRuns);composer.append(input);
  const sendNode=descendants(inputNode).find(n=>n.name==='Text icons'&&bounds(n).width===24);
  const send=localElement('button','message-send');send.type='button';send.setAttribute('aria-label','Enviar mensagem');
  identify(send,sendNode??inputNode,scene.id,'send');place(send,sendNode?relative(sendNode,scene.root):{x:r.x+r.width-40,y:r.y+73,width:24,height:24});composer.append(send);
  const sendArt=sendNode&&visual(composerArt,sendNode.id);
  const updateSend=()=>{send.disabled=!readRichText(input).some(run=>run.text.trim());sendArt?.classList.toggle('message-send-ready',!send.disabled);input.dataset.empty=String(send.disabled&&!(input.textContent??'').length);};
  const save=()=>{localConversation.draftRuns=readRichText(input);localConversation.draft=localConversation.draftRuns.map(r=>r.text).join('');updateSend();};
  const tooltip=createComposerTooltips(scene,composer),formatButtons=[];
  let savedRange;
  scene.updateFormatting=()=>{
    const selection=getSelection();
    if(!selection?.rangeCount||!input.contains(selection.anchorNode)||!input.contains(selection.focusNode))return;
    savedRange=selection.getRangeAt(0).cloneRange();
    for(const {button,command} of formatButtons)button.setAttribute('aria-pressed',String(document.queryCommandState(command)));
  };
  const format=command=>{
    input.focus();const selection=getSelection();
    if(savedRange&&input.contains(savedRange.commonAncestorContainer)){selection.removeAllRanges();selection.addRange(savedRange);}
    // Browser editing commands retain selection, native undo and typing marks.
    document.execCommand(command,false);save();scene.updateFormatting();
  };
  const labels=['Anexar arquivo','Negrito','Itálico','Sublinhado','Inserir link','Inserir emoji'];
  descendants(toolbar).filter(n=>n.name==='Text icons').forEach((n,index)=>{
    const button=localElement('button','message-format');button.type='button';button.setAttribute('aria-label',labels[index]);place(button,relative(n,inputNode));
    const command=[null,'bold','italic','underline'][index];
    if(command){button.dataset.command=command;button.setAttribute('aria-pressed','false');formatButtons.push({button,command});button.addEventListener('mousedown',e=>e.preventDefault());button.addEventListener('click',()=>format(command));}
    composer.append(button);tooltip(button);
  });
  const expandNode=descendants(right).find(n=>n.name==='Text icons'&&bounds(n).width===20);
  const expand=localElement('button','message-format');expand.type='button';expand.setAttribute('aria-label','Expandir editor');composer.append(expand);tooltip(expand);tooltip(send);
  input.addEventListener('input',()=>{save();scene.updateFormatting();});
  input.addEventListener('paste',e=>{e.preventDefault();document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));save();});
  input.addEventListener('drop',e=>e.preventDefault());
  const region=localElement('div','chat-scroll'),content=localElement('div','chat-content');
  const lr=relative(list,scene.root);place(region,{x:lr.x,y:lr.y,width:lr.width,height:r.y-lr.y-20});
  scene.layoutComposer=()=>{
    const dock=scene.dock.container, dockX=parseFloat(dock.style.left),dockY=parseFloat(dock.style.top);
    const width=dockX-24-r.x,y=dockY+(bounds(scene.dock.n).height-r.height)/2,delta=width-r.width;
    place(composer,{x:r.x,y,width,height:r.height});
    composerArt.setAttribute('viewBox',`${r.x} ${r.y} ${width} ${r.height}`);
    resizedRects.forEach(({el,width:originalWidth})=>el.setAttribute('width',originalWidth+delta));
    rightArt.setAttribute('transform',`translate(${delta} 0)`);
    if(shadow)shadow.setAttribute('width',shadowWidth+delta);
    place(input,{x:16,y:16,width:width-62,height:44});
    const sr=sendNode?relative(sendNode,inputNode):{x:r.width-40,y:73,width:24,height:24};
    place(send,{...sr,x:sr.x+delta});
    const er=relative(expandNode,inputNode);place(expand,{...er,x:er.x+delta});
    region.style.height=`${Math.max(0,y-lr.y-20)}px`;
  };
  const original=visual(scene.art,list.id), art=sliceVisual(scene,list);art.classList.add('art');
  const texts=descendants(list).filter(n=>visible(n)&&n.type==='TEXT');
  const lastBottom=Math.max(...texts.map(n=>bounds(n).y+bounds(n).height))-bounds(list).y;
  const historyArt=localElement('div','chat-history');historyArt.style.height=`${lastBottom+20}px`;historyArt.style.overflow='hidden';
  place(art,{x:0,y:0,width:lr.width,height:lr.height});art.style.position='absolute';historyArt.append(art);content.append(historyArt);
  if(original)original.style.visibility='hidden';
  const messages=localElement('div','local-messages');messages.setAttribute('aria-live','polite');content.append(messages);region.append(content);scene.el.append(region);
  const render=()=>{renderRichText(input,localConversation.draftRuns);savedRange=null;updateSend();formatButtons.forEach(({button})=>button.setAttribute('aria-pressed','false'));messages.replaceChildren();localConversation.messages.forEach((runs,i)=>{
    const bubble=localElement('div','local-message');renderRichText(bubble,runs);identify(bubble,list,scene.id,`local-message-${i}`);messages.append(bubble);
  });};scene.renderMessages=render;render();
  const submit=()=>{save();if(!localConversation.draft.trim())return;localConversation.messages.push(localConversation.draftRuns);localConversation.draft='';localConversation.draftRuns=[];render();region.scrollTop=region.scrollHeight;input.focus();};
  send.addEventListener('click',submit);input.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&['b','i','u'].includes(e.key.toLowerCase())){e.preventDefault();format({b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()]);}
    else if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(e.shiftKey){document.execCommand('insertLineBreak');save();}else submit();}
  });
}

document.addEventListener('selectionchange',()=>current?.updateFormatting?.());
document.addEventListener('keydown',e=>{if(e.key==='Escape')current?.closeComposerTooltip?.();});

function renderAppPanel(scene) {
  if (!scene.tabs) return;
  for (const button of scene.tabs.buttons) {
    const selected = button.dataset.appTab === scene.activeTab;
    button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1;
  }
}

async function openAppTab(label, focus = false) {
  const destination = label === 'Conversas' ? conversationScreen : tabScreens[label];
  if (current?.id !== destination) await navigate(destination, null, { appTab: label, resetScrollPosition: false });
  else { current.activeTab = label; renderAppPanel(current); }
  if (focus) current.tabs?.buttons.find(b => b.dataset.appTab === label)?.focus();
}

async function restoreInsightConversationCount(scene) {
  if (!['15491:9002', '15532:14683'].includes(scene.id)) return;
  // These two exports omit the shared header counter. Reuse its original glyphs.
  const root = node(tabScreens.Conversas), n = node('17896:42294');
  const art = await svgAsset(data.roots[root.id].asset);
  const counter = sliceVisual({ root, art }, n);
  isolateSvgIds(counter);
  counter.classList.add('insight-conversation-count');
  counter.setAttribute('role', 'img');
  counter.setAttribute('aria-label', meaningfulText(n));
  place(counter, relative(n, root));
  scene.el.append(counter);
}

async function correctDeadlinePlural(scene) {
  const labels=descendants(scene.root).filter(n=>visible(n)&&/^[2-9]\d* dias restante$/.test(n.characters??'')&&visual(scene.art,n.id));
  if(!labels.length)return;
  const glyph=await svgAsset('assets/deadline-plural-s.svg');
  for(const n of labels){
    const original=visual(scene.art,n.id),r=relative(n,scene.root),suffix=glyph.cloneNode(true);
    suffix.setAttribute('x',r.x);suffix.setAttribute('y',r.y);suffix.setAttribute('width','111');suffix.setAttribute('height','22');
    suffix.classList.add('deadline-plural-s');suffix.setAttribute('aria-hidden','true');
    original.setAttribute('role','img');original.setAttribute('aria-label',`${n.characters}s`);
    original.after(suffix);
  }
}

function createAppTabs(scene) {
  if (!appScreens.has(scene.id)) return;
  const tabNodes = descendants(scene.root).filter(n => visible(n) && ['Atom', 'Atom.Tabs'].includes(n.name) && tabNames.includes(meaningfulText(n)));
  if (tabNodes.length !== 4) return;
  const excluded = new Set(tabNodes.flatMap(n => descendants(n).map(n => n.id)));
  scene.appTabNodeIds = excluded;
  const row = localElement('div', 'app-tabs'); row.setAttribute('role', 'tablist'); row.setAttribute('aria-label', 'Seções do insight');
  const buttons = [];
  for (const n of tabNodes) {
    const label = meaningfulText(n), button = localElement('button', 'app-tab');
    button.type = 'button'; button.setAttribute('role', 'tab'); button.setAttribute('aria-label', label);
    button.id = `tab-${scene.id.replace(':', '-')}-${tabNames.indexOf(label)}`;
    button.dataset.appTab = label; button.dataset.hitNodeId = n.id; identify(button, n, scene.id);
    place(button, relative(n, scene.root));
    const svg = sliceVisual(scene, n), group = visual(svg, n.id);
    for (const shape of group ? ownedShapes(group) : []) shape.remove();
    svg.setAttribute('aria-hidden', 'true'); button.append(svg);
    visual(scene.art, n.id).style.visibility = 'hidden';
    button.addEventListener('click', () => openAppTab(label));
    button.addEventListener('keydown', event => {
      const index = tabNames.indexOf(label);
      const next = event.key === 'ArrowRight' ? (index+1)%4 : event.key === 'ArrowLeft' ? (index+3)%4 : event.key === 'Home' ? 0 : event.key === 'End' ? 3 : null;
      if (next !== null) { event.preventDefault(); openAppTab(tabNames[next], true); }
    });
    row.append(button); buttons.push(button);
  }
  scene.tabs = { row, buttons }; scene.el.append(row);
}

function activeRootCandidates(root) {
  return descendants(root).filter(n => visible(n) && n.interactions?.some(i => i.trigger?.type !== 'AFTER_TIMEOUT'))
    .filter(n => {
      let p = node(n.parentId);
      while (p && p.id !== root.id) {
        if (p.interactions?.some(i => i.trigger?.type === 'ON_HOVER')) return false;
        p = node(p.parentId);
      }
      return true;
    });
}

function baseReaction(n, trigger) {
  return n.interactions?.find(i => i.trigger?.type === trigger);
}

function paintOrder(n) {
  if (!paintOrders.has(n.rootId)) paintOrders.set(n.rootId, new Map(descendants(node(n.rootId)).map((layer, index) => [layer.id, index])));
  return 100 + (paintOrders.get(n.rootId).get(n.id) ?? 0);
}

async function run(reaction, context) {
  if (!reaction || context.scene !== current) return;
  log.push({ interactionId: reaction.id, sourceNodeId: context.node.id, screenId: current.id, time: performance.now() });
  window.dispatchEvent(new CustomEvent('prototype:interaction', { detail: log.at(-1) }));
  for (const action of reaction.actions) {
    if (!action.destinationId || !data.roots[action.destinationId]) {
      log.at(-1).status = 'unresolved-source';
      continue;
    }
    if (action.navigation === 'NAVIGATE') await navigate(action.destinationId, action.transition, action);
    else if (action.navigation === 'CHANGE_TO') await changeState(context, action.destinationId, action.transition, reaction.trigger.type === 'ON_HOVER');
  }
}

function sectionLabel(n) {
  if (n?.name !== 'Atom.Section buttons') return null;
  return Object.keys(sectionScreens).find(label => meaningfulText(n) === label) ?? null;
}

function navigationDestination(n) {
  if (n?.name === 'Breadcrumb / Breadcrumb Link') {
    const destinations = {
      ...sectionScreens,
      'Objetivos do seu time': sectionScreens.Insights,
      'Aumentar a taxa de engajamento': sectionScreens.Insights,
      Clientes: sectionScreens.Relatórios,
      Avaliações: sectionScreens.Qualidade,
    };
    return destinations[meaningfulText(n)];
  }
  if (n?.name === 'Atom.MenuItems') {
    const destinations = {
      'Aumentar taxa de engajamento': sectionScreens.Insights,
      'Experiência do Cliente': sectionScreens.Relatórios,
      'Conversas automáticas': sectionScreens.Qualidade,
    };
    return destinations[meaningfulText(n).replace(/\s+\d+$/, '')];
  }
}

async function openSection(label) {
  log.push({ kind: 'section-navigation', section: label, screenId: current.id, destinationId: sectionScreens[label], time: performance.now() });
  await navigate(sectionScreens[label], null, { resetScrollPosition: false });
}

function bindHit(hit, context, reactions, fallback) {
  const sourceField = fallback ?? context.instance ?? context.node;
  const fieldHover = /^(DatePicker|Select|Input)(\s*\/|$)/.test(sourceField.name);
  if (fieldHover) hit.classList.add('field-hit');
  const isReasonBack = context.stateKey?.startsWith('qa-reasons') && ['15859:25417','15859:25471'].includes((fallback??context.instance??context.node).id);
  const get = type => {
    // Once a variant is active, only its own hover reactions apply. Inheriting
    // the base hover here would immediately undo a click's Selected state.
    if (type === 'ON_HOVER') return reactions.find(i => i.trigger?.type === type);
    const original = fallback?.interactions?.find(i => i.trigger?.type === type && (context.stateKey?.startsWith('qa-reasons') || i.actions.some(a => a.navigation === 'NAVIGATE')));
    const own = original ?? reactions.find(i => i.trigger?.type === type) ?? fallback?.interactions?.find(i => i.trigger?.type === type);
    if (own || type !== 'ON_CLICK') return own;
    let parent = node((fallback ?? context.node).parentId);
    while (parent) {
      const inherited = baseReaction(parent, type);
      if (inherited) return inherited;
      if (parent.type === 'COMPONENT') break;
      parent = node(parent.parentId);
    }
  };
  hit.addEventListener('pointerenter', () => { if(!isReasonBack && !fieldHover && !dockActionBlocked(context))run(get('ON_HOVER'), context); });
  const section = sectionLabel(fallback ?? context.instance ?? context.node);
  if (section) hit.dataset.section = section;
  const destination = navigationDestination(fallback ?? context.instance ?? context.node);
  if (destination) {
    hit.dataset.navigationDestination = destination;
    hit.setAttribute('aria-label', meaningfulText(fallback ?? context.instance ?? context.node));
  }
  const activate = () => {
    if(dockActionBlocked(context))return;
    if (destination) return navigate(destination, null, { resetScrollPosition: true });
    if(isReasonBack){
      if(context.scene.id==='15530:10405')return navigate('15176:17937',null,{resetInteractiveComponents:true});
      for(const key of [...context.scene.states.keys()].reverse())if(key.startsWith('qa-reasons'))restoreState(context.scene,key);
      for(const el of context.scene.dock.container.children)el.style.visibility='';
      return;
    }
    const source = fallback ?? context.instance ?? context.node;
    if (source.id.endsWith(';15859:25167') && context.scene.dock) {
      return changeState(context, '15176:21685', null, false);
    }
    if(fieldHover&&['15176:19250','15176:20901'].includes(context.scene.id)){
      let field=source;
      while(field&&!['DatePicker','Select'].includes(field.name))field=node(field.parentId);
      if(field)return openSourcePopup(context.scene,field,hit,field.name==='DatePicker'?'14989:22515':'14989:20905');
    }
    const click=get('ON_CLICK');
    if(fieldHover){
      // Without a screen-defined menu, retain the original field artwork.
      // Generic component variants have different widths and no usable menu.
      const actions=click?.actions.filter(action=>action.navigation!=='CHANGE_TO')??[];
      if(actions.length)return run({...click,actions},context);
      return;
    }
    return section ? openSection(section) : run(click, context);
  };
  hit.addEventListener('click', event => { event.stopPropagation(); activate(); });
  hit.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(); }
  });
}

function addHit(scene, n, container, rect, context = {}) {
  const hit = document.createElement('button');
  hit.type = 'button'; hit.className = 'hit';
  identify(hit, n, scene.id, context.identifierContext ?? context.instance?.id ?? '');
  hit.setAttribute('aria-label', meaningfulText(n));
  place(hit, rect);
  hit.dataset.hitNodeId = n.id;
  hit.style.zIndex = String(paintOrder(n));
  container.append(hit);
  const ctx = { scene, node: n, hit, container, rect, ...context };
  bindHit(hit, ctx, n.interactions ?? [], context.fallback);
  return ctx;
}

async function createScene(id) {
  const root = node(id);
  const el = document.createElement('section'); el.className = 'screen';
  identify(el, root, id);
  const art = await svgAsset(data.roots[id].asset); art.classList.add('art');
  const scene = { id, root, el, art, states: new Map(), scrolls: new Map() };
  annotate(art, scene); el.append(art);
  for(const n of descendants(root).filter(n=>n.name==='Confetti 1'))sizeConfetti(visual(art,n.id));
  if (!assistantNodes[id] && data.assets[id]?.sectionImport) {
    const r = bounds(root);
    const assistant = descendants(root).find(n => n.name === 'Group' && visible(n) && Math.abs(bounds(n).width-80)<.01 && Math.abs(bounds(n).height-80)<.01 && bounds(n).x-r.x > 1700 && bounds(n).y-r.y > 900 && visual(art, n.id));
    if (assistant) assistantNodes[id] = assistant.id;
  }
  if (assistantNodes[id]) {
    const n = node(assistantNodes[id]), container = localElement('div', 'assistant-dock');
    container.dataset.assistantDock = n.id;
    const original = visual(art, n.id);
    const dockArt = original ? sliceVisual(scene, n) : await svgAsset(`assets/assistant-${id.replace(':','-')}.svg`);
    annotate(dockArt, scene); dockArt.classList.add('art'); container.append(dockArt);
    if (original) original.style.visibility = 'hidden';
    else {
      const mask = localElement('div', 'assistant-source-mask'), r = relative(n, root);
      place(mask, { x:r.x-14, y:r.y-14, width:r.width+28, height:r.height+28 }); el.append(mask);
    }
    // This frame contains an older duplicate underneath the main content.
    if (id === '15176:14691') visual(art, '15176:14692').style.visibility = 'hidden';
    el.append(container); scene.dock = { n, container, art: dockArt, members: new Set(descendants(n).map(n => n.id)) };
  }
  // Figma rasterizes some effect groups. Keep their meaningful children
  // identifiable without changing the raster or intercepting pointer events.
  if (data.assets[id]?.sectionImport) {
    const identities = localElement('div', 'source-identities');
    for (const n of descendants(root).filter(n => visible(n) && ['TEXT','FRAME','INSTANCE','GROUP'].includes(n.type) && !visual(art, n.id))) {
      const item = localElement('span', 'source-identity'); identify(item, n, id);
      place(item, relative(n, root)); identities.append(item);
    }
    el.append(identities);
  }
  await correctDeadlinePlural(scene);
  await restoreInsightConversationCount(scene);
  createAppTabs(scene);
  createResponsiveSurfaces(scene);
  fixSourceEdge(scene);
  scene.conversationDividers = [];
  for (const header of descendants(root).filter(n => n.name === 'Type = Ongoing' && visible(n) && descendants(n).some(child => child.characters === 'Idioma'))) {
    const r = relative(header, root);
    const divider = localElement('div', 'conversation-divider');
    place(divider, {x:r.x,y:r.y+r.height-1,width:r.width,height:1});el.append(divider);
    scene.conversationDividers.push({el:divider,x:r.x});
  }
  await attachDockActions(scene);
  // Figma's SVG exporter drops backdrop blur. Rasterize only the three static
  // blurred table groups; preserve their identified SVG descendants underneath.
  for (const id of ['I15466:15686;15466:15338', '15176:15550', '15176:16032']) {
    const original = visual(art, id), asset = data.assets[id]?.png;
    if (!original || !asset) continue;
    const raster = document.createElementNS(NS, 'image');
    const rect = relative(node(id), root);
    for (const key of ['x', 'y', 'width', 'height']) raster.setAttribute(key, rect[key]);
    raster.setAttribute('href', new URL(asset, import.meta.url).href);
    raster.setAttribute('preserveAspectRatio', 'none');
    original.style.opacity = '0';
    original.after(raster);
  }
  const scrollNodes = descendants(root).filter(n => visible(n) && n.overflowDirection && n.overflowDirection !== 'NONE');
  for (const n of scrollNodes) {
    const rect = relative(n, root);
    const region = document.createElement('div'); region.className = 'scroll-region';
    identify(region, n, id, 'scroll');
    place(region, { ...rect, height: Math.min(rect.height, bounds(root).height - rect.y) });
    const content = document.createElement('div'); content.className = 'scroll-content';
    const report = n.id === '15176:21025';
    const contentHeight = report ? bounds(node('15176:21026')).height : rect.height;
    content.style.width = `${rect.width}px`; content.style.height = `${contentHeight}px`;
    const asset = report ? 'assets/15176-21026.svg' : data.assets[n.id]?.svg;
    if (asset) {
      const scrolledArt = await svgAsset(asset); scrolledArt.classList.add('art');
      await correctDeadlinePlural({root:n,art:scrolledArt});
      annotate(scrolledArt, scene); content.append(scrolledArt);
      const original = visual(art, n.id); if (original) original.style.visibility = 'hidden';
    }
    region.append(content); el.append(region);
    scene.scrolls.set(n.id, { n, region, content });
  }
  const candidates = new Map(activeRootCandidates(root).map(n => [n.id, n]));
  const shiftedSidebarIds = id === '15340:10931' ? new Set(descendants(node('I15340:10941;15340:6717')).map(n=>n.id)) : new Set();
  for (const n of descendants(root).filter(n => visible(n) && (sectionLabel(n) || navigationDestination(n)))) candidates.set(n.id, n);
  for (const n of candidates.values()) {
    if (scene.modalNodeIds && !scene.modalNodeIds.has(n.id)) continue;
    if (n.id === root.id || scene.appTabNodeIds?.has(n.id) || scene.nativeExitIds?.has(n.id)) continue;
    if (scene.dock?.members.has(n.id)) {
      addHit(scene, n, scene.dock.container, relative(n, scene.dock.n), { sourceRoot: root }); continue;
    }
    let scroller;
    let p = node(n.parentId);
    while (p) { if (scene.scrolls.has(p.id)) { scroller = scene.scrolls.get(p.id); break; } p = node(p.parentId); }
    const container = scroller?.content ?? el;
    // Scroll exports use coordinates relative to their own source node. Keep
    // that same origin when a hover variant clones the exported visual layer.
    const sourceRoot = scroller?.n ?? root;
    const hitRect=relative(n, sourceRoot);
    if(shiftedSidebarIds.has(n.id))hitRect.y-=22.5;
    addHit(scene, n, container, hitRect, { sourceRoot });
  }
  createComposer(scene);
  return scene;
}

function timed(scene, root = scene.root, context) {
  if (paused) return;
  const qaLoaders={'15176:17599':'15176:17937','15176:17768':'15176:18238'};
  if(qaLoaders[root.id]){
    scene.el.setAttribute('aria-busy','true');scene.el.setAttribute('aria-label','Carregando conversas');
    schedule(()=>navigate(qaLoaders[root.id],null,{resetInteractiveComponents:true,resetScrollPosition:true}),800,scene);
    return;
  }
  if (root.id === '15176:21685') {
    if(scene.exitConfirmation)return;
    if(scene.qaAdvanceTimer){clearTimeout(scene.qaAdvanceTimer);timers.delete(scene.qaAdvanceTimer);}
    scene.qaAdvanceTimer=schedule(() => {
      if (scene.states.get('qa-reasons')?.targetId !== root.id) return;
      const index = qaEvaluationScreens.indexOf(scene.id === '15530:10405' ? '15176:17937' : scene.id);
      const next = qaEvaluationScreens[(index + 1) % qaEvaluationScreens.length];
      navigate(next==='15176:18238'?'15176:17768':'15176:17599', null, { resetScrollPosition: true });
    }, qaConfirmationDelay, scene);
    return;
  }
  for (const n of descendants(root)) {
    if (!visible(n)) continue;
    const reaction = baseReaction(n, 'AFTER_TIMEOUT');
    const dock = scene.dock?.members.has(n.id) ? scene.dock : null;
    if (reaction) schedule(() => run(reaction, context ?? { scene, node: n, container: dock?.container ?? scene.el, sourceRoot: scene.root, rect: relative(n, dock?.n ?? scene.root) }), n.name==='Confetti 1'?800:(reaction.trigger.timeout ?? 0) * 1000, scene);
  }
}

function rgba(paint) {
  if (paint?.type !== 'SOLID' || !paint.color) return null;
  const c = paint.color;
  return `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${(paint.opacity ?? 1) * (c.a ?? 1)})`;
}

function pairs(source, target) {
  const output = [[source, target]];
  const used = new Set();
  // Hidden alternative icons can share the visible icon's layer name.
  const targets = children(target).filter(x=>x.visible!==false);
  for (const a of children(source)) {
    const b = targets.find(x => !used.has(x.id) && x.name === a.name && x.type === a.type)
      ?? targets.find(x => !used.has(x.id) && x.name === a.name);
    if (b) { used.add(b.id); output.push(...pairs(a, b)); }
  }
  return output;
}

function ownedShapes(group) {
  return [group, ...group.querySelectorAll('path,rect,circle,ellipse,polygon,use')].filter(el =>
    ['path', 'rect', 'circle', 'ellipse', 'polygon', 'use'].includes(el.localName) &&
    !el.closest('defs,mask,clipPath') && el.closest('[data-node-id]') === group);
}

function patchStyle(group, source, target, rootRect) {
  if (!group) return;
  const paints = (target.fills ?? []).filter(p => p.visible !== false).map(rgba).filter(Boolean);
  const strokes = (target.strokes ?? []).filter(p => p.visible !== false).map(rgba).filter(Boolean);
  const fill = paints[0];
  const stroke = strokes[0];
  const sourceFill = rgba(source.fills?.find(p => p.visible !== false));
  const shapes = ownedShapes(group);
  if (fill) {
    const fillShapes = shapes.filter(s => s.hasAttribute('fill') && s.getAttribute('fill') !== 'none' && !s.hasAttribute('mask'));
    if (fillShapes.length) for (const [index, shape] of fillShapes.entries()) { shape.setAttribute('fill', paints[Math.min(index, paints.length - 1)]); shape.removeAttribute('fill-opacity'); }
    else if (!sourceFill && !['TEXT', 'VECTOR', 'BOOLEAN_OPERATION'].includes(target.type)) {
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', rootRect.x); rect.setAttribute('y', rootRect.y);
      rect.setAttribute('width', rootRect.width); rect.setAttribute('height', rootRect.height);
      rect.setAttribute('rx', target.cornerRadius ?? 0); rect.setAttribute('fill', fill);
      group.prepend(rect);
    }
  }
  if (stroke) for (const shape of shapes) {
    if (shape.hasAttribute('stroke')) { shape.setAttribute('stroke', stroke); shape.removeAttribute('stroke-opacity'); }
    else if (shape.hasAttribute('mask') && shape.hasAttribute('fill')) shape.setAttribute('fill', stroke);
  }
}

async function styledVariant(scene, source, target, sourceRoot = scene.root, sourceArt = scene.art) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('fill', 'none');
  const sceneRect = bounds(sourceRoot), b = bounds(source);
  const x = b.x - sceneRect.x, y = b.y - sceneRect.y;
  svg.setAttribute('viewBox', `${x} ${y} ${b.width} ${b.height}`);
  const sourceVisual = visual(sourceArt, source.id) ?? [...scene.scrolls.values()].map(s => visual(s.content, source.id)).find(Boolean);
  const defs = sourceArt.querySelector('defs') ?? scene.art.querySelector('defs'); if (defs) svg.append(defs.cloneNode(true));
  if (sourceVisual) svg.append(sourceVisual.cloneNode(true));
  const matched = pairs(source, target);
  for (const [a, t] of matched) {
    const el = visual(svg, a.id); if (!el) continue;
    const r = relative(a, sourceRoot);
    patchStyle(el, a, t, r);
    el.style.visibility = '';
    el.dataset.stateFigmaNodeId = t.id;
  }
  isolateSvgIds(svg);
  return svg;
}

async function createReasonControls(scene, state, host, svg) {
  const source = node('15176:21651');
  const rows = descendants(source).filter(n => n.name === 'Motivo');
  const selected = scene.selectedReasons ??= [];
  const buttons = [];
  for (const [index, row] of rows.entries()) {
    const text = descendants(row).find(n => n.type === 'TEXT')?.characters ?? '';
    visual(svg, row.id)?.setAttribute('visibility', 'hidden');
    const button = localElement('button', 'reason-option');
    button.type = 'button';button.setAttribute('role', 'checkbox');
    button.setAttribute('aria-label', text);identify(button,row,scene.id,'reason');button.dataset.hitNodeId=row.id;
    place(button,relative(row,source));
    button.append(localElement('span','reason-check','✓'),localElement('span','reason-label',`${index+1}. ${text}`));
    button.addEventListener('click',()=>{
      const position=selected.indexOf(index);
      if(position<0)selected.push(index);else selected.splice(position,1);
      update();
    });host.append(button);buttons.push({button,text,index});
  }
  visual(svg,'15176:21665')?.setAttribute('visibility','hidden');
  const summary=localElement('span','reason-summary');summary.setAttribute('aria-live','polite');
  place(summary,{x:156,y:384,width:420,height:24});host.append(summary);
  visual(svg,'15859:25416')?.setAttribute('visibility','hidden');
  const confirm=localElement('button','reason-confirm');confirm.type='button';confirm.setAttribute('aria-label','Confirmar motivos');
  confirm.dataset.hitNodeId='15859:25472';place(confirm,{x:651,y:360,width:134,height:72});
  const selectedArt=await svgAsset('assets/15176-21668.svg');
  const confirmArt=document.createElementNS(NS,'svg');confirmArt.setAttribute('viewBox','651 360 134 72');confirmArt.setAttribute('fill','none');confirmArt.classList.add('art');
  const defs=selectedArt.querySelector('defs');if(defs)confirmArt.append(defs);
  const group=visual(selectedArt,'15859:25472');if(group)confirmArt.append(group);
  confirmArt.classList.add('reason-confirm-default');
  const confirmHover=await svgAsset('assets/15858-25019.svg');confirmHover.classList.add('art','reason-confirm-hover');
  confirm.append(confirmArt,confirmHover);host.append(confirm);
  confirm.addEventListener('click',()=>changeState({scene,node:node('15859:25472'),instance:state.base,stateKey:'qa-reasons',container:host,rect:state.rect},'15176:21685',null,false));
  function update() {
    for(const {button,index} of buttons)button.setAttribute('aria-checked',String(selected.includes(index)));
    const first=selected[0];
    summary.textContent=first===undefined?'Selecione um ou mais motivos':`${first+1}. ${buttons[first].text}${selected.length>1?` +${selected.length-1}`:''}`;
    summary.title=selected.map(i=>buttons[i].text).join('; ');
    confirm.disabled=selected.length===0;
    state.targetId=selected.length?'15176:21668':'15176:21651';
  }
  update();
}

async function changeState(context, targetId, transition, transient) {
  const { scene } = context;
  const reasonPanel = ['15176:21651','15176:21668','15176:21685'].includes(targetId) && scene.dock;
  if(reasonPanel)for(const [key,state] of [...scene.states])if(state.transient)restoreState(scene,key);
  const target = node(targetId);
  const set = data.componentSets[targetId];
  let instance = context.instance ?? context.node;
  if (set) {
    let p = context.node;
    while (p) {
      if (data.componentSets[p.componentId] === set) { instance = p; break; }
      p = node(p.parentId);
    }
  }
  const parentState = context.stateKey ? scene.states.get(context.stateKey) : null;
  let matchingStateKey;
  for (let cursor = context.stateKey; cursor; cursor = cursor.includes('/') ? cursor.slice(0, cursor.lastIndexOf('/')) : null) {
    const candidate = scene.states.get(cursor);
    if (candidate && set && data.componentSets[candidate.targetId] === set) { matchingStateKey = cursor; break; }
  }
  const key = reasonPanel ? 'qa-reasons' : matchingStateKey ?? (parentState ? `${context.stateKey}/${instance.id}` : instance.id);
  if (debug && log.length) Object.assign(log.at(-1), { stateKey: key, instanceId: instance.id, destinationId: targetId });
  let state = scene.states.get(key);
  if (state?.targetId === targetId) return;
  const base = state?.base ?? instance;
  const container = reasonPanel ? scene.dock.container : state?.container ?? context.container ?? scene.el;
  let rect = state?.rect ?? context.rect ?? relative(base, scene.root);
  if (reasonPanel) {
    rect = { x:bounds(scene.dock.n).width-bounds(target).width, y:bounds(scene.dock.n).height-bounds(target).height, width:bounds(target).width, height:bounds(target).height };
    for (const el of scene.dock.container.children) if (!el.classList.contains('variant-host') && !el.classList.contains('qa-exit')) el.style.visibility='hidden';
  }
  const sourceRoot = state?.sourceRoot ?? context.sourceRoot ?? scene.root;
  const sourceArt = state?.sourceArt ?? container;
  const version = (state?.version ?? 0) + 1;
  const host = state?.host ?? document.createElement('div'); host.className = 'variant-host';
  if (base.name === 'Atom.MenuItems') {
    host.classList.add('menu-hover');
    host.style.borderRadius = `0 ${rect.height/2}px ${rect.height/2}px 0`;
  }
  if (!state) {
    place(host, rect);
    // A variant replaces its source in the same layer order. Elevating every
    // hover above the whole frame lets background regions swallow foreground tabs.
    host.style.zIndex = context.hit?.style.zIndex || String(paintOrder(base));
    container.append(host);
    const old = visual(sourceArt, base.id) ?? visual(scene.art, base.id) ?? [...scene.scrolls.values()].map(s => visual(s.content, base.id)).find(Boolean);
    const replacedIds = new Set(descendants(base).map(n => n.id));
    const replacedHits = [...container.querySelectorAll('.hit')]
      .filter(hit => !host.contains(hit) && replacedIds.has(hit.dataset.hitNodeId))
      .map(hit => ({ hit, visibility: hit.style.visibility }));
    state = { base, rect, container, host, old, oldVisibility: old?.style.visibility ?? '', originalHit: context.hit, replacedHits, version, persistent: null, sourceRoot, sourceArt };
    scene.states.set(key, state);
    state.leave = () => {
      const active = scene.states.get(key);
      if (!active || !active.transient) return;
      if (active.persistent) changeState({ ...context, instance: base, stateKey: key }, active.persistent, transition, false);
      else restoreState(scene, key);
    };
    host.addEventListener('pointerleave', state.leave);
  }
  state.version = version; state.targetId = targetId; state.transient = transient;
  if(/^State=Confirmation/.test(target.name))clearOtherDockHovers(scene,host);
  if(reasonPanel){
    state.rect=rect;place(host,rect);host.style.zIndex='13000';
    for(const el of scene.dock.container.children)if(el!==host)el.style.visibility=el.classList.contains('qa-exit')?'':'hidden';
  }
  if (!transient) state.persistent = targetId;
  // This tooltip's exported hover is taller than its instance (59px vs 55px).
  // Recolor the instance so its original typography and geometry stay fixed.
  const exported = Boolean(data.roots[targetId]?.asset) && targetId !== '15748:79391';
  const nativeReasons = reasonPanel && targetId !== '15176:21685';
  const svg = exported ? await svgAsset(data.roots[nativeReasons?'15176:21651':targetId].asset) : await styledVariant(scene, base, target, sourceRoot, sourceArt);
  if (scene.states.get(key)?.version !== version || current !== scene) return;
  svg.classList.add('variant-art');
  if(data.componentSets[targetId]==='15766:81066')sizeConfetti(svg);
  annotate(svg, scene, key);
  const previous = host.firstElementChild ?? state.old;
  const previousRoot = state.displayedRoot ?? base;
  state.displayedRoot = exported ? target : base;
  for (const childKey of [...scene.states.keys()]) if (childKey.startsWith(key + '/')) scene.states.delete(childKey);
  host.replaceChildren(svg);
  if(transient&&container.closest('.assistant-dock')&&/State=Hover/.test(target.name)){
    const option=children(target).find(n=>bounds(n)?.width>100&&n.name==='Group 853');
    if(option)animateDockOption(visual(svg,option.id));
  }
  if (state.old) state.old.style.visibility = 'hidden';
  for (const { hit } of state.replacedHits) hit.style.visibility = 'hidden';
  if (state.originalHit) state.originalHit.style.visibility = 'hidden';
  const candidates = activeRootCandidates(target);
  if (!reasonPanel && [...(target.interactions ?? []), ...(base.interactions ?? [])].some(i => i.trigger.type !== 'AFTER_TIMEOUT')) {
    const rootHit = addHit(scene, target, host, { x: 0, y: 0, width: rect.width, height: rect.height }, { instance: base, stateKey: key, identifierContext: key, fallback: base, sourceRoot: target });
    rootHit.hit.style.zIndex = '1';
  }
  for (const n of candidates) {
    if (n.id === target.id) continue;
    if (nativeReasons && !['15859:25417','15859:25471'].includes(n.id)) continue;
    const r = relative(n, target);
    addHit(scene, n, host, r, { instance: n, stateKey: key, identifierContext: key, sourceRoot: target });
  }
  if(nativeReasons)await createReasonControls(scene,state,host,svg);
  if (duration(transition) && previous && transition?.type === 'SMART_ANIMATE') animateMatched(previous, svg, transition, { from: previousRoot, to: state.displayedRoot });
  await new Promise(resolve => schedule(resolve, duration(transition), scene));
  if (scene.states.get(key)?.version === version) timed(scene, target, { scene, node: target, instance: base, stateKey: key, container, rect });
}

function restoreState(scene, key) {
  const state = scene.states.get(key); if (!state) return;
  state.version++; state.host.remove();
  if (state.old) state.old.style.visibility = state.oldVisibility;
  if (state.originalHit) state.originalHit.style.visibility = '';
  for (const { hit, visibility } of state.replacedHits) hit.style.visibility = visibility;
  scene.states.delete(key);
  for (const childKey of [...scene.states.keys()]) if (childKey.startsWith(key + '/')) scene.states.delete(childKey);
}

// Replacing a hovered button synchronously can prevent Chromium from sending
// pointerenter/leave to its new host. Restore by the actual clipped bounds too.
let lastPointer;
function releaseOutsideHovers() {
  if (!lastPointer || !current) return;
  const pointed = document.elementFromPoint(lastPointer.x, lastPointer.y);
  for (const state of [...current.states.values()]) {
    if (!state.transient) continue;
    // Browser hit testing rounds transformed edges differently from DOMRect.
    // Respect an actual hit before comparing fractional pixel coordinates.
    if (pointed && (state.host.contains(pointed) || pointed === state.originalHit)) continue;
    const regions = [state.host, state.host.closest('.scroll-region')].filter(Boolean);
    if (regions.some(el => {
      const b = el.getBoundingClientRect();
      return lastPointer.x < b.left || lastPointer.x >= b.right || lastPointer.y < b.top || lastPointer.y >= b.bottom;
    })) state.leave();
  }
}
document.addEventListener('pointermove', event => {
  lastPointer = { x: event.clientX, y: event.clientY };
  releaseOutsideHovers();
});
document.addEventListener('scroll', releaseOutsideHovers, true);
document.addEventListener('pointerleave', () => {
  lastPointer = null;
  for (const state of [...(current?.states.values() ?? [])]) if (state.transient) state.leave();
});

function animateMatched(oldSvg, nextSvg, transition, origins) {
  const oldByName = new Map();
  for (const el of [oldSvg, ...oldSvg.querySelectorAll('[data-figma-layer-name]')].filter(el => el.dataset.figmaLayerName)) {
    const name = el.dataset.figmaLayerName;
    if (!oldByName.has(name)) oldByName.set(name, []);
    oldByName.get(name).push(el);
  }
  for (const el of nextSvg.querySelectorAll('[data-figma-layer-name]')) {
    const old = oldByName.get(el.dataset.figmaLayerName)?.shift();
    if (!old) continue;
    const a = node(old.dataset.figmaNodeId), b = node(el.dataset.figmaNodeId);
    if (!a || !b) continue;
    const before = ownedShapes(old), after = ownedShapes(el);
    after.forEach((shape, index) => {
      const previous = before[index]; if (!previous) return;
      for (const property of ['fill', 'stroke', 'opacity']) {
        const from = previous.getAttribute(property), to = shape.getAttribute(property);
        if (from && to && from !== to && !from.includes('url(') && !to.includes('url(')) {
          shape.animate([{ [property]: from }, { [property]: to }], { duration: duration(transition), easing: easing(transition) });
        }
      }
    });

  }
}

async function navigate(id, transition, action = {}) {
  current?.closeComposerTooltip?.();
  current?.popup?.close();
  current?.exitConfirmation?.close(false);
  const token = ++generation;
  for (const timer of timers) clearTimeout(timer); timers.clear();
  const previous = current;
  if (action.resetInteractiveComponents && scenes.has(id)) { scenes.get(id).el.remove(); scenes.delete(id); }
  let next = scenes.get(id);
  if (!next) { next = await createScene(id); scenes.set(id, next); }
  if (token !== generation) return;
  if (previous && previous.id !== id) history.push(previous.id);
  current = next;
  if (id === '15176:15975') conversationScreen = id;
  next.activeTab = action.appTab ?? Object.entries(tabScreens).find(([, screen]) => screen === id)?.[0] ?? 'Conversas';
  renderAppPanel(next);
  next.renderMessages?.();
  stage.append(next.el); next.el.style.zIndex = '2';
  if (action.resetScrollPosition !== false) for (const s of next.scrolls.values()) { s.region.scrollTop = 0; s.region.scrollLeft = 0; }
  resize();
  if (id === '15530:10405' && !next.states.has('qa-reasons')) {
    await changeState({scene:next,node:node('15866:13262'),container:next.dock.container},'15176:21651',null,false);
  }
  document.querySelector('#frame-id').textContent = id;
  document.documentElement.dataset.prototypeScreenId = id;
  window.dispatchEvent(new CustomEvent('prototype:navigate', { detail: { screenId: id } }));
  if (previous && previous !== next && duration(transition)) {
    previous.el.style.zIndex = '1'; previous.el.inert = true;
    if (transition.type === 'DISSOLVE') {
      await next.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration(transition), easing: easing(transition) }).finished;
    } else if (transition.type === 'SMART_ANIMATE') {
      // Only color/opacity changes remain; spatial motion was removed by request.
      animateMatched(previous.art, next.art, transition);
      await new Promise(resolve => setTimeout(resolve, duration(transition)));
    }
  }
  if (previous && previous !== next) { previous.el.remove(); previous.el.inert = false; }
  if (token === generation) timed(next);
}

async function restart() {
  current?.exitConfirmation?.close(false);current?.popup?.close();
  generation++;
  for (const timer of timers) clearTimeout(timer); timers.clear();
  scenes.clear(); stage.replaceChildren(); current = null; history = []; log.length = 0; paused = false;
  conversationScreen = '15176:14897';
  localConversation.draft = ''; localConversation.draftRuns=[]; localConversation.messages.length = 0;
  await navigate(data.startNodeId);
}

controls.addEventListener('click', async event => {
  const command = event.target.closest('[data-command]')?.dataset.command;
  if (command === 'restart') await restart();
  if (command === 'hotspots') document.body.classList.toggle('hotspots');
  if (command === 'inspect') inspecting = !inspecting;
  if (command === 'fullscreen') {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }
});
document.addEventListener('pointermove', event => {
  if (!inspecting) return;
  const target = [...(current?.el.querySelectorAll('[data-figma-node-id]') ?? [])]
    .map(el => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.height > 0 && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom)
    .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0]?.el;
  if (target) document.querySelector('#node-id').textContent = `${target.dataset.figmaNodeId} · ${target.dataset.figmaLayerName}`;
});
window.addEventListener('resize', resize);
window.prototype = {
  restart,
  get currentScreenId() { return current?.id; },
  get interactionLog() { return [...log]; },
  get state() { return { screenId: current?.id, activeTab: current?.activeTab, history: [...history], variables: {}, componentStates: [...(current?.states ?? [])].map(([id, s]) => ({ id, targetId: s.targetId })) }; },
};

try {
  const response = await fetch(new URL('./prototype-data.json', import.meta.url), { cache: 'no-store' });
  if (!response.ok) throw new Error('Unable to load prototype-data.json');
  data = await response.json();
  controls.hidden = !debug;
  if (debug) {
    const enabled = params.has('controls') ? params.get('controls').split(',') : ['restart', 'fullscreen', 'hotspots', 'inspect', 'frame'];
    for (const button of controls.querySelectorAll('[data-command]')) button.hidden = !enabled.includes(button.dataset.command);
    document.querySelector('#frame-id').hidden = !enabled.includes('frame');
    document.querySelector('#node-id').hidden = !enabled.includes('inspect');
  }
  if (params.get('hotspots') === '1') document.body.classList.add('hotspots');
  if (debug) window.prototype.debugNavigate = id => navigate(id);
  if (debug) window.prototype.debugResetFrame = async id => {
    current?.exitConfirmation?.close(false);current?.popup?.close();
    generation++;
    for (const timer of timers) clearTimeout(timer); timers.clear();
    scenes.clear(); stage.replaceChildren(); current = null; history = []; log.length = 0; paused = true;
    await navigate(id);
  };
  if (debug) window.prototype.debugSetPaused = value => {
    const wasPaused = paused;
    paused = value; for (const timer of timers) clearTimeout(timer); timers.clear();
    if (wasPaused && !paused && current) {
      timed(current);
      for (const [key, state] of current.states) timed(current, node(state.targetId), { scene:current, node:node(state.targetId), instance:state.base, stateKey:key, container:state.container, rect:state.rect });
    }
  };
  await navigate(data.startNodeId);
  document.documentElement.dataset.prototypeReady = 'true';
} catch (error) {
  const message = document.querySelector('#load-error'); message.hidden = false;
  message.textContent = `Não foi possível carregar o protótipo. Sirva esta pasta por HTTP. ${error.message}`;
  console.error(error);
}
