/* Local interactive implementation of Figma's project-manual task flow. */
(() => {
  'use strict';
  const source = window.TASK_FLOW_DATA;
  // Retire persistent drafts: reloading starts a fresh prototype walkthrough.
  try { localStorage.removeItem('tidalhaus-task-flow-v1'); } catch {}
  let savedDraft = null;
  const steps = ['Upload document', 'Review vendor contact information', 'Review work items', 'Review inspections', 'Invite vendors to your project'];
  const suppliers = ['Greenwood Supplies','Silverline Distributors','Blue Horizon Trading','Red Oak Enterprises','Golden Valley Goods','Crystal Clear Supplies','Evergreen Solutions','Summit Supply Co.','Pinnacle Products','Red Oak Enterprises','Golden Valley Goods'];
  const categories = ['Concrete Pouring Agreements','Electrical Service Agreements','Concrete Foundation Contracts','HVAC Maintenance Contracts','HVAC Installation Contracts','Concrete Finishing Agreements','Architectural Design Contracts','Electrical Wiring Contracts','Architectural Services Agreements'];
  const trades = ['Concrete','Electrical','Concrete','HVAC','HVAC','Concrete','Architecture','Electrical','Architecture','HVAC','HVAC'];
  const types = ['Sole Source','Multi-source','Preferred'];
  const people = [
    ['James Hall','Aspen Grove Suppliers','Preferred'],['Autumn Phillips','Aspen Grove Suppliers','Sole Source'],['Daniel Hamilton','Aspen Grove Suppliers','Sole Source'],['Jerry Helfer','Oak Valley Supplies','Multi-source'],['Kathy Pacheco','Pine Ridge Distributors','Preferred'],['Olivia Martinez','Pine Ridge Distributors','Preferred'],['Noah Wilson','Oak Valley Supplies','Sole Source'],['Sophia Lee','Birchwood Trading','Preferred'],['Aiden Brown','Aspen Grove Suppliers','Preferred'],['Matthew Scott','Aspen Grove Suppliers','Sole Source'],['Isabella Davis','Aspen Grove Suppliers','Preferred']
  ].map(([name,supplier,type],id)=>({id:'person-'+id,name,supplier,type}));
  const avatarFiles = {0:'assets/task-avatar-18067-30774.png',2:'assets/task-avatar-18067-30788.png',6:'assets/task-avatar-18067-30816.png',8:'assets/task-avatar-jackson.jpg'};
  const e = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const initials = name => name.trim().split(/\s+/).map(s=>s[0]).slice(0,2).join('');
  const icon = name => `<img class="tf-icon" src="assets/task-${name}Outlined.svg" alt="">`;
  const vendorTypeClass = {'Sole Source':'tf-type-sole','Multi-source':'tf-type-multi','Preferred':'tf-type-preferred'};
  const tag = (text,cls='') => `<span class="tf-tag ${cls} ${cls==='tf-type'?vendorTypeClass[text]||'':''}">${e(text)}</span>`;
  const cleanContact = v => ({...v,email:v.email.split('\n')[0],phone:v.phone.includes('\n')?v.phone.split('\n').at(-1):v.phone});
  function vendor(v,i,prefix='vendor') {
    return {...cleanContact(v),id:prefix+'-'+i,supplier:suppliers[i%suppliers.length],category:categories[i%categories.length],type:types[i%types.length],trade:trades[i%trades.length],contract:String(5781+i),existing:[0,2,6,8].includes(i),avatar:prefix==='vendor'&&avatarFiles[i]?avatarFiles[i]:null};
  }
  function items(list,kind) {
    return Array.from({length:Math.floor(list.length/2)},(_,i)=>({id:kind+'-'+i,reference:list[i*2],title:list[i*2+1],location:i<2?'All door openings':i<4?'All glazed openings':i<7?'Building-wide':'All duct systems',trade:i<4?'Architecture':i<7?'Electrical':'HVAC',phase:'Phase 1',spec:i<2?'08 1113':i<4?'08 8000':i<7?'26 0500':'23 3100',assignee:i<3?null:people[Math.min(i+2,people.length-1)].id,review:i===3||(kind==='work'&&i===4)}));
  }
  function fresh() { return {step:0,file:null,vendors:source.vendors.map((v,i)=>vendor(v,i)),work:items(source.work,'work'),inspections:items(source.inspections,'inspection'),invites:source.invites.map((v,i)=>vendor(v,i,'invite'))}; }
  let state = fresh(), host, popup, modal, loadingTimer, filter='all', type='All', trade='All', selected=new Set(), returnFocus;
  let loading=false, uploadError='', notice='', displayScale=1;
  const tableSorts = new Map([[1,{key:'status',direction:1}]]);
  const sortCollator = new Intl.Collator('en', {numeric:true,sensitivity:'base'});
  function fitDrawer() {
    if(!host)return;
    const parameters=new URLSearchParams(location.search);
    const limit=parameters.get('fit')==='scale-down'||parameters.get('responsive')==='0'?1:Infinity;
    displayScale=Math.min(limit,innerWidth/1728,innerHeight/1146);
    Object.assign(host.style,{width:innerWidth/displayScale+'px',height:innerHeight/displayScale+'px',transform:`scale(${displayScale})`});
    closePopup();
  }
  addEventListener('resize',fitDrawer);
  function save() { savedDraft = structuredClone(state); }
  function restore() { state = savedDraft ? structuredClone(savedDraft) : fresh(); }
  const currentRows = () => state[state.step===1?'vendors':state.step===2?'work':state.step===3?'inspections':'invites'];
  const allPeople = () => [...people,...state.vendors.map(v=>({id:v.id,name:v.name,supplier:v.supplier,type:v.type}))];
  const person = id => allPeople().find(p=>p.id===id);
  function avatar(v) { const file=v.avatar||(v.name==='Sophia Lee'?'assets/task-avatar-18067-33598.png':null);return file?`<img class="tf-avatar" src="${file}" alt="">`:`<span class="tf-avatar tf-initials">${e(initials(v.name))}</span>`; }
  function visibleRows() {
    const rows=currentRows().filter(r=>(type==='All'||r.type===type||((state.step===2||state.step===3)&&type===(state.step===2?'Work items':'Inspections')))&&(trade==='All'||r.trade===trade)&&(filter==='all'||filter==='new'&&!r.existing||filter==='existing'&&r.existing||filter==='attention'&&(!r.assignee||r.review)||filter==='ready'&&r.assignee&&!r.review));
    const sort=tableSorts.get(state.step);
    return sort?rows.sort((a,b)=>sort.direction*sortCollator.compare(sortValue(a,sort.key),sortValue(b,sort.key))):rows;
  }
  function sortValue(row,key) {
    if(key==='status')return row.existing?'Existing member':'Invite required';
    if(key==='item')return row.reference+' '+row.title;
    if(key==='assignee')return person(row.assignee)?.name||'';
    if(key==='related')return relatedItems(row,currentRows().indexOf(row)).map(item=>item.reference).join(', ');
    return String(row[key]??'');
  }
  function counts() {
    const rows=currentRows();
    if(state.step===1) return {all:308+rows.length,new:158+rows.filter(r=>!r.existing).length,existing:150+rows.filter(r=>r.existing).length};
    if(state.step===4) return {all:202+rows.length,existing:94+rows.filter(r=>r.existing).length,new:108+rows.filter(r=>!r.existing).length};
    const total=(state.step===2?944:225)+rows.length,attention=rows.filter(r=>!r.assignee||r.review).length;
    return {all:total,attention,ready:total-attention};
  }
  function summaryCards() {
    const c=counts(), vendorStep=state.step===1,invite=state.step===4;
    return vendorStep?[['all','FileSearch',c.all,'vendors found','Across 58 suppliers'],['new','UserDelete',c.new,'New vendors','Invite required'],['existing','CheckCircle',c.existing,'Existing members','Already in your project']]:invite?[['all','FileSearch',c.all,'Assigned vendors','Linked to work items or inspections'],['existing','CheckCircle',c.existing,'Existing members','Will be added to the project'],['new','UserDelete',c.new,'New vendors','Ready to invite']]:[['all','FileSearch',c.all,state.step===2?'All tasks found':'All inspections found','Extracted from your document'],['attention','ExclamationCircle',c.attention,'Needs attention','Unassigned or needs review'],['ready','CheckCircle',c.ready,'Ready to go','Assigned and ready']];
  }
  function tableHeading() {
    const title=summaryCards().find(([key])=>key===filter)[3];
    return title.charAt(0).toUpperCase()+title.slice(1);
  }
  function stats() {
    const cards=summaryCards();
    return `<div class="tf-summary" aria-label="Filter by status">${cards.map(([key,ic,n,title,detail])=>`<button class="tf-stat ${filter===key?'is-active':''}" data-action="status" data-value="${key}" aria-pressed="${filter===key}"><span class="tf-stat-icon">${icon(ic)}</span><span class="tf-stat-copy"><strong>${n}</strong><b>${title}</b><small>${detail}</small></span></button>`).join('')}</div>`;
  }
  function typeCount(value) {
    const initial=state.step===1?fresh().vendors:fresh().invites;
    const background=state.step===1?(filter==='new'?[27,55,83]:filter==='existing'?[100,46,8]:[127,101,91]):(filter==='new'?[28,47,41]:filter==='existing'?[23,37,38]:[51,84,79]);
    const matches=r=>r.type===value&&(filter==='all'||filter==='new'&&!r.existing||filter==='existing'&&r.existing);
    return background[types.indexOf(value)]-initial.filter(matches).length+currentRows().filter(matches).length;
  }
  function toolbar() {
    const vendorStep=state.step===1||state.step===4;
    const pills=vendorStep?`<div class="tf-pills">${['All',...types].map((t,i)=>`<button class="tf-pill ${type===t?'is-active':''}" data-action="type" data-value="${t}" aria-pressed="${type===t}">${t==='All'?'All types':t} (${i===0?counts()[filter]??counts().all:typeCount(t)})</button>`).join('')}</div>`:`<button class="tf-pill" data-action="filter-type" aria-haspopup="menu">Types: ${e(type)} <svg class="tf-filter-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg></button><button class="tf-pill" data-action="filter-trade" aria-haspopup="menu">Trade: ${e(trade)} <svg class="tf-filter-chevron" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
    return `<div class="tf-toolbar"><div class="tf-filters"><span>Filter by:</span>${pills}</div><div class="tf-actions">${state.step===1?`<button data-action="merge" ${selected.size<2?'disabled':''}>${icon('MergeCells')} Merge</button>`:!vendorStep?`<button class="tf-primary" data-action="ai">✦ Assign ${state.step===3?'inspectors':'vendors'} with AI</button>`:''}<button data-action="edit" ${selected.size!==1?'disabled':''}>${icon('Form')} ${vendorStep?'Edit':'Edit task'}</button><button data-action="delete" ${!selected.size?'disabled':''}>${icon('Delete')} Delete</button></div></div>`;
  }
  function contact(r) {return `<div class="tf-contact">${avatar(r)}<div><b>${e(r.name)}</b><small title="${e(r.email)}">${e(r.email)}</small><small>${e(r.phone)}</small></div></div>`;}
  function assignment(r) {
    const p=person(r.assignee),status=!p?'unassigned':r.review?'review':'ready';
    return `<div class="tf-assignment"><span class="tf-status ${status}" title="${status==='review'?'Needs review':status}" aria-label="${status}">${status==='ready'?'✓':status==='review'?'!':icon('UserDelete')}</span><button class="tf-assignee" data-action="assign" data-id="${r.id}" aria-haspopup="listbox" aria-label="Assign ${state.step===3?'inspector':'vendor'} for ${e(r.reference)}">${p?`${avatar(p)}<span><b>${e(p.name)}</b><small>${e(p.supplier)}</small></span>`:`<span class="tf-muted">Select ${state.step===3?'an inspector':'a vendor'}...</span>`}<svg class="tf-chevron" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m4 6 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`;
  }
  function relatedItems(row,index) {
    index=currentRows().indexOf(row);
    if(row.relatedIds)return [...state.work,...state.inspections].filter(r=>row.relatedIds.includes(r.id));
    const count=Math.min(index%3+2,state.work.length);
    return Array.from({length:count},(_,offset)=>state.work[(index+offset)%state.work.length]);
  }
  function related(r,i) {const items=relatedItems(r,i);return `<div>${tag(items[0]?.reference||'No work items')}${items.length>1?tag('+'+(items.length-1)):''}</div><button class="tf-link" data-action="related" data-id="${r.id}">View work items ↗</button>`;}
  function table() {
    const vendorStep=state.step===1,invite=state.step===4,rows=visibleRows();
    const headers=vendorStep||invite?['Contact information',invite?'Assigned to':'App status','Supplier','Contract category','Type','Trade','Contract number']:['Item',...(state.step===3?['Work items']:[]),'Location','Trade','Phase','Spec Ref','Assignee'];
    const keys=vendorStep||invite?['name',invite?'related':'status','supplier','category','type','trade','contract']:['item',...(state.step===3?['related']:[]),'location','trade','phase','spec','assignee'];
    const sort=tableSorts.get(state.step);
    const widths=vendorStep||invite?['244px','156px','156px','156px','156px','156px','156px']:state.step===2?['28%','13%','11%','10%','10%','28%']:['19%','17%','12%','10%','9%','9%','24%'];
    return `<div class="tf-table-scroll"><table class="tf-table ${vendorStep||invite?'tf-vendors':'tf-items'} ${vendorStep?'tf-vendor-review':''}"><colgroup><col style="width:48px">${widths.map(w=>`<col style="width:${w}">`).join('')}</colgroup><thead><tr><th><input type="checkbox" data-action="select-all" aria-label="Select all visible rows" ${rows.length&&rows.every(r=>selected.has(r.id))?'checked':''}></th>${headers.map((h,i)=>`<th class="tf-sortable" scope="col" aria-sort="${sort?.key===keys[i]?(sort.direction===1?'ascending':'descending'):'none'}"><button class="tf-sort" data-action="sort" data-value="${keys[i]}">${h}<span aria-hidden="true">${sort?.key===keys[i]?(sort.direction===1?'↑':'↓'):'↕'}</span></button></th>`).join('')}</tr></thead><tbody>${rows.length?rows.map((r,i)=>`<tr data-row="${r.id}" class="${selected.has(r.id)?'is-selected':''} ${vendorStep&&r.existing?'tf-existing':''}"><td><input type="checkbox" data-action="select" data-id="${r.id}" aria-label="Select ${e(r.name||r.reference)}" ${selected.has(r.id)?'checked':''}></td>${vendorStep||invite?`<td>${contact(r)}</td><td>${invite?related(r,i):r.existing?'✓ Existing member':'Invite required'}</td><td>${e(r.supplier)}</td><td>${e(r.category)}</td><td>${tag(r.type,'tf-type')}</td><td>${tag(r.trade)}</td><td>${e(r.contract)}</td>`:`<td><small class="tf-reference">${e(r.reference)}</small><b class="tf-item-title">${e(r.title)}</b></td>${state.step===3?`<td>${related(r,i)}</td>`:''}<td class="tf-muted">${e(r.location)}</td><td>${tag(r.trade)}</td><td>${tag(r.phase)}</td><td>${e(r.spec)}</td><td>${assignment(r)}</td>`}</tr>`).join(''):`<tr><td colspan="${headers.length+1}" class="tf-empty">No ${vendorStep||invite?'vendors':'items'} match these filters.<button class="tf-link" data-action="clear-filters">Clear filters</button></td></tr>`}</tbody></table></div>`;
  }
  function upload() {
    return `<h1>Upload document</h1><p class="tf-description">Supported files: PDF, max size 99mb</p><div class="tf-upload-area">${state.file?`<div class="tf-file-card"><span class="tf-pdf">PDF</span><span>${e(state.file.name)}${state.file.demo?' - 1,054 pages':''}</span><button data-action="remove-file" aria-label="Remove uploaded document">${icon('Delete')}</button></div>`:''}<div class="tf-dropzone" tabindex="0" aria-label="Drop a PDF document"><img src="assets/task-upload.svg" alt="" width="48" height="48"><button class="tf-primary" data-action="upload">Upload document</button><span>or drag and drop here.</span><span>Supports single document uploads.</span></div><input type="file" id="tf-file" accept="application/pdf,.pdf" hidden>${uploadError?`<p class="tf-error" role="alert">${e(uploadError)}</p>`:''}</div>`;
  }
  function render() {
    if(!host)return;
    closePopup();
    const titles=['Upload document','Review vendor contact information','Review work items','Review inspections','Invite vendors to your project'];
    const descriptions=['','We found these vendors in your document. Review their contact information before continuing.','Review the work items extracted from your document and assign vendors.','Review the inspections extracted from your document and assign inspectors.','These vendors were assigned to work items or inspections. New members will be invited to your project, existing members will be added automatically.'];
    host.innerHTML=`<section class="tf-drawer ${state.step===0?'tf-upload-step':''}" role="dialog" tabindex="-1" aria-modal="true" aria-label="Create tasks from document"><header class="tf-header"><button data-action="close" aria-label="Close task creation">×</button><b>Create tasks from document</b></header><div class="tf-body"><nav class="tf-steps" aria-label="Task creation progress"><ol>${steps.map((label,i)=>`<li class="${i<state.step?'is-done':i===state.step?'is-current':''}" ${i===state.step?'aria-current="step"':''}><span class="tf-step-number">${i<state.step?'✓':i+1}</span><div><span>${label}</span><small>${i<state.step?'Completed':i===state.step?'In progress':'Waiting'}</small></div></li>`).join('')}</ol></nav><main class="tf-main">${state.step===0?upload():`<h1>${titles[state.step]}</h1><p class="tf-description">${descriptions[state.step]}</p>${stats()}${notice?`<div class="tf-notice" role="status">${e(notice)}<button data-action="dismiss-notice" aria-label="Dismiss notification">×</button></div>`:''}<h2>${tableHeading()}</h2>${toolbar()}${table()}`}</main></div><footer class="tf-footer"><div><button data-action="back">Back</button><button class="tf-primary" data-action="next" ${state.step===0&&!state.file?'disabled':''}>${['Next','Next','Assign vendors','Assign inspectors','Finish and send invites'][state.step]}</button></div><button data-action="save">Save and continue later</button></footer></section>`;
    const master=host.querySelector('[data-action="select-all"]');
    if(master){const visible=visibleRows();master.indeterminate=visible.some(r=>selected.has(r.id))&&!visible.every(r=>selected.has(r.id));}
  }
  function syncInvites() {
    const previous=new Map(state.invites.map(r=>[r.id,r]));
    const assignments=[...state.work,...state.inspections].filter(r=>r.assignedByUser&&r.assignee);
    state.invites=state.invites.filter(r=>!r.fromAssignment);
    for(const id of new Set(assignments.map(r=>r.assignee))){
      const p=person(id);if(!p||state.excludedInvites?.includes('assigned-'+id))continue;
      const known=state.vendors.find(v=>v.id===id);
      let recipient=state.invites.find(v=>v.name===p.name);
      if(!recipient){recipient=previous.get('assigned-'+id)||{...(known||vendor({name:p.name,email:'',phone:''},0,'assigned')),id:'assigned-'+id,supplier:p.supplier,type:p.type,existing:!!known?.existing,avatar:known?.avatar,fromAssignment:true};state.invites.push(recipient);}
      recipient.relatedIds=assignments.filter(r=>r.assignee===id).map(r=>r.id);
    }
  }
  function go(step) {if(step===4)syncInvites();state.step=step;filter='all';type='All';trade='All';selected.clear();notice='';save();render();host.querySelector('h1').setAttribute('tabindex','-1');host.querySelector('h1').focus();}
  function loadThen(message,done) {
    loading=true;closePopup();
    const layer=document.createElement('div');layer.className='tf-loading';layer.setAttribute('role','status');layer.innerHTML=`<span class="tf-spinner"></span><h2>${message}</h2><p>This may take a moment.</p>`;
    host.querySelector('.tf-main').replaceChildren(layer);
    host.querySelectorAll('.tf-footer button').forEach(b=>b.disabled=true);
    loadingTimer=setTimeout(()=>{loading=false;if(host)done();},850);
  }
  function closePopup() {popup?.remove();popup=null;}
  function openPopup(button,content,role='menu') {
    closePopup();popup=document.createElement('div');popup.className='tf-popup';popup.setAttribute('role',role);popup.innerHTML=content;host.append(popup);
    const rect=button.getBoundingClientRect(),width=innerWidth/displayScale,height=innerHeight/displayScale;
    const b={left:rect.left/displayScale,top:rect.top/displayScale,bottom:rect.bottom/displayScale};
    popup.style.width=Math.min(340,width-32)+'px';popup.style.maxHeight=Math.min(420,height-32)+'px';
    const h=popup.getBoundingClientRect().height/displayScale;
    popup.style.left=Math.max(16,Math.min(b.left,width-356))+'px';popup.style.top=Math.max(16,b.bottom+h+8>height?b.top-h-6:b.bottom+6)+'px';
    popup.querySelector('input,button')?.focus();
  }
  function openAssignment(button,row) {
    const label=state.step===3?'inspectors':'vendors',candidates=allPeople();
    const options=query=>{
      const terms=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
      const matches=candidates.filter(p=>terms.every(term=>(p.name+' '+p.supplier).toLocaleLowerCase().includes(term)));
      const option=p=>`<button role="option" aria-selected="${row.assignee===p.id}" data-action="choose-assignee" data-id="${row.id}" data-value="${p.id}">${avatar(p)}<span><b>${e(p.name)}</b><small>${e(p.supplier)}</small></span>${tag(p.type,'tf-type')}<span>${row.assignee===p.id?'✓':''}</span></button>`;
      const recommended=matches.filter(p=>p===candidates[0]),others=matches.filter(p=>p!==candidates[0]);
      const group=(title,people)=>people.length?`<div role="group" aria-label="${e(title)}"><p class="tf-menu-caption">${e(title)}</p>${people.map(option).join('')}</div>`:'';
      const groups=types.map(type=>group(type,others.filter(p=>p.type===type).sort((a,b)=>sortCollator.compare(a.name,b.name)))).join('');
      return `${group('Recommended',recommended)}${groups}${!matches.length?`<p class="tf-search-empty" role="status">No ${label} found.</p>`:''}${row.assignee&&!terms.length?`<button role="option" aria-selected="false" data-action="choose-assignee" data-id="${row.id}" data-value="">Remove assignment</button>`:''}`;
    };
    openPopup(button,`<div class="tf-assignee-search"><input type="search" aria-label="Search ${label}" placeholder="Search by name or supplier" autocomplete="off" aria-controls="tf-assignee-options"></div><div id="tf-assignee-options" role="listbox" aria-label="${label}">${options('')}</div>`,'group');
    popup.setAttribute('aria-label','Choose '+label);
    const search=popup.querySelector('input'),list=popup.querySelector('[role="listbox"]');
    search.addEventListener('input',()=>{list.innerHTML=options(search.value);popup.scrollTop=0;});
  }
  function openModal(title,body,onSubmit,submit='Save changes') {
    closePopup();returnFocus=document.activeElement;modal=document.createElement('div');modal.className='tf-modal-backdrop';modal.innerHTML=`<form class="tf-modal" role="dialog" aria-modal="true" aria-label="${e(title)}"><header><h2>${title}</h2><button type="button" data-action="modal-close" aria-label="Close dialog">×</button></header>${body}<footer><button type="button" data-action="modal-close">Cancel</button>${onSubmit?`<button class="tf-primary" type="submit">${submit}</button>`:''}</footer></form>`;host.append(modal);
    modal.querySelector('form').onsubmit=event=>{event.preventDefault();onSubmit(new FormData(event.currentTarget));closeModal();save();render();};
    modal.querySelector('input,select,button')?.focus();
  }
  function closeModal() {modal?.remove();modal=null;if(returnFocus?.isConnected)returnFocus.focus();}
  function edit() {
    const row=currentRows().find(r=>selected.has(r.id));if(!row)return;
    const vendorStep=state.step===1||state.step===4;
    const fields=vendorStep?[['name','Name'],['email','Email'],['phone','Phone'],['supplier','Supplier'],['category','Contract category'],['trade','Trade'],['contract','Contract number']]:[['title','Item name'],['location','Location'],['trade','Trade'],['phase','Phase'],['spec','Spec reference']];
    openModal(vendorStep?'Edit vendor':'Edit '+(state.step===3?'inspection':'work item'),`<div class="tf-form-grid">${fields.map(([key,label])=>`<label>${label}<input name="${key}" value="${e(row[key])}" ${key==='email'?'type="email"':''} required></label>`).join('')}${vendorStep?`<label>Type<select name="type">${types.map(t=>`<option ${t===row.type?'selected':''}>${t}</option>`).join('')}</select></label>`:`<label class="tf-checkbox-label"><input name="reviewed" type="checkbox" ${!row.review?'checked':''}> Mark assignment as reviewed</label>`}</div>`,form=>{fields.forEach(([key])=>row[key]=String(form.get(key)).trim());if(vendorStep)row.type=form.get('type');else row.review=!form.has('reviewed');notice='Changes saved.';});
  }
  function receiveFile(file,demo=false) {
    if(!file)return;
    if(!/\.pdf$/i.test(file.name)){uploadError='Please choose a PDF document.';render();return;}
    if(file.size>99*1024*1024){uploadError='The document must be 99 MB or smaller.';render();return;}
    uploadError='';loadThen('Uploading document...',()=>{state.file={name:file.name,size:file.size||0,demo};save();render();});
  }
  function finish() {
    loadThen('Creating everything...',()=>{savedDraft=null;close();state=fresh();toast('Tasks created and vendor invitations sent');});
  }
  function toast(message) {document.querySelector('.tf-toast')?.remove();const el=document.createElement('div');el.className='tf-toast';el.setAttribute('role','status');el.innerHTML=`<span>✓</span>${e(message)}`;document.body.append(el);setTimeout(()=>el.remove(),5000);}
  function close() {clearTimeout(loadingTimer);loading=false;closePopup();closeModal();host?.remove();host=null;document.getElementById('viewport').inert=false;document.body.classList.remove('task-flow-open');}
  function open() {if(host)return;restore();filter='all';type='All';trade='All';selected.clear();notice='';uploadError='';host=document.createElement('div');host.id='task-flow';document.body.append(host);fitDrawer();document.getElementById('viewport').inert=true;document.body.classList.add('task-flow-open');host.addEventListener('click',handleClick);host.addEventListener('change',handleChange);host.addEventListener('keydown',handleKey);host.addEventListener('dragover',event=>{if(event.target.closest('.tf-dropzone')){event.preventDefault();event.target.closest('.tf-dropzone').classList.add('is-dragover');}});host.addEventListener('dragleave',event=>event.target.closest('.tf-dropzone')?.classList.remove('is-dragover'));host.addEventListener('drop',event=>{if(event.target.closest('.tf-dropzone')){event.preventDefault();receiveFile(event.dataTransfer.files[0]);}});render();
    const drawer=host.querySelector('.tf-drawer');
    drawer.focus({preventScroll:true});
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const timing={duration:280,easing:'cubic-bezier(0.22, 1, 0.36, 1)'};
      drawer.animate([{transform:'translateX(100%)'},{transform:'translateX(0)'}],timing);
      host.animate([{backgroundColor:'rgba(0,0,0,0)'},{backgroundColor:'rgba(0,0,0,0.6)'}],timing);
    }
  }
  function handleChange(event) {
    const t=event.target;if(t.id==='tf-file')receiveFile(t.files[0]);
    if(t.dataset.action==='select'){t.checked?selected.add(t.dataset.id):selected.delete(t.dataset.id);render();host.querySelector(`[data-action="select"][data-id="${t.dataset.id}"]`)?.focus();}
    if(t.dataset.action==='select-all'){visibleRows().forEach(r=>t.checked?selected.add(r.id):selected.delete(r.id));render();host.querySelector('[data-action="select-all"]')?.focus();}
  }
  function handleKey(event) {
    if(event.key==='Escape'){if(modal)closeModal();else if(popup)closePopup();else{save();close();}return;}
    if((event.key==='Enter'||event.key===' ')&&event.target.matches('.tf-dropzone')){event.preventDefault();host.querySelector('[data-action="upload"]').click();}
    if(popup&&['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();const buttons=[...popup.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);buttons[i<0?(event.key==='ArrowDown'?0:buttons.length-1):(i+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();}
    if(event.key==='Tab'){const container=modal||host,buttons=[...container.querySelectorAll('button:not(:disabled),input:not([type="file"]),select,[tabindex="0"]')].filter(el=>el.getClientRects().length),first=buttons[0],last=buttons.at(-1);if(event.shiftKey&&(document.activeElement===first||document.activeElement===host.querySelector('.tf-drawer'))){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
  }
  function handleClick(event) {
    const button=event.target.closest('[data-action]');if(!button){if(popup&&!popup.contains(event.target))closePopup();return;}
    if(button.disabled)return;const {action,value,id}=button.dataset;
    if(action==='modal-close'){closeModal();return;}if(loading)return;
    switch(action){
      case 'close':save();close();break;
      case 'save':save();close();toast('Progress saved. Continue from Upload from project manual.');break;
      case 'back':if(state.step)go(state.step-1);else{save();close();}break;
      case 'next':if(state.step===4)finish();else if(state.step===0&&!state.file)break;else loadThen(['Extracting vendor information...','Extracting work items...','Extracting inspections...','Creating everything...'][state.step],()=>go(state.step+1));break;
      case 'upload':receiveFile({name:'Project-Manual.pdf',size:0},true);break;
      case 'remove-file':state.file=null;save();render();break;
      case 'sort':{const scrollLeft=host.querySelector('.tf-table-scroll').scrollLeft;const previous=tableSorts.get(state.step);tableSorts.set(state.step,{key:value,direction:previous?.key===value?-previous.direction:1});render();host.querySelector('.tf-table-scroll').scrollLeft=scrollLeft;host.querySelector('[data-action="sort"][data-value="'+value+'"]')?.focus({preventScroll:true});break;}
      case 'status':filter=value;selected.clear();render();break;
      case 'type':type=value;selected.clear();render();break;
      case 'clear-filters':filter='all';type='All';trade='All';selected.clear();render();break;
      case 'filter-type':case 'filter-trade':{const options=action==='filter-type'?['All',state.step===2?'Work items':'Inspections']:['All',...new Set(currentRows().map(r=>r.trade))];openPopup(button,options.map(v=>`<button role="menuitemradio" aria-checked="${(action==='filter-type'?type:trade)===v}" data-action="set-filter" data-key="${action==='filter-type'?'type':'trade'}" data-value="${v}">${v}<span>${(action==='filter-type'?type:trade)===v?'✓':''}</span></button>`).join(''));break;}
      case 'set-filter':if(button.dataset.key==='type')type=value;else trade=value;selected.clear();render();break;
      case 'assign':openAssignment(button,currentRows().find(r=>r.id===id));break;
      case 'choose-assignee':{const row=currentRows().find(r=>r.id===id);row.assignee=value||null;row.review=false;row.assignedByUser=true;save();render();break;}
      case 'ai':loadThen('Assigning '+(state.step===3?'inspectors':'vendors')+'...',()=>{currentRows().forEach((r,i)=>{if(!r.assignee||r.review){r.assignee=people[i%people.length].id;r.review=false;r.assignedByUser=true;}});notice='Assignments are ready. You can review or change any assignee.';save();render();});break;
      case 'edit':edit();break;
      case 'delete':openModal(`Delete ${selected.size} ${selected.size===1?'item':'items'}?`,'<p>The selected items will be removed from this document import.</p>',()=>{const key=state.step===1?'vendors':state.step===2?'work':state.step===3?'inspections':'invites';if(state.step===4)state.excludedInvites=[...(state.excludedInvites||[]),...selected];if(state.step===1)for(const row of [...state.work,...state.inspections])if(selected.has(row.assignee)){row.assignee=null;row.review=false;}state[key]=currentRows().filter(r=>!selected.has(r.id));selected.clear();},'Delete');break;
      case 'merge':{const rows=currentRows().filter(r=>selected.has(r.id));openModal('Merge vendors',`<p>Combine ${rows.length} records into one contact. Choose the contact information to keep.</p><label>Contact<select name="keep">${rows.map(r=>`<option value="${r.id}">${e(r.name)}</option>`).join('')}</select></label>`,form=>{const keep=form.get('keep');for(const row of [...state.work,...state.inspections])if(selected.has(row.assignee))row.assignee=keep;state.vendors=state.vendors.filter(r=>!selected.has(r.id)||r.id===keep);selected.clear();notice='Vendor records merged.';},'Merge vendors');break;}
      case 'related':{const index=currentRows().findIndex(r=>r.id===id),row=currentRows()[index],related=relatedItems(row,index);openModal('Related work items',related.length?related.map(work=>`<article class="tf-related">${tag(work.reference)}<h3>${e(work.title)}</h3><p>${e(work.location)} · ${e(work.trade)} · ${e(work.phase)}</p><p>Assigned to: ${e(person(work.assignee)?.name||'Unassigned')}</p></article>`).join(''):'<p>No related work items.</p>');break;}
      case 'dismiss-notice':notice='';render();break;
    }
  }
  window.TaskFlow={open,close,get state(){return state;},get isOpen(){return !!host;}};
})();
