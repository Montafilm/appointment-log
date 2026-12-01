// The screens. Data rules live in lib.js.
const FEEDBACK_URL=''; // Google Form link goes here; the button stays hidden until then.
const $=id=>document.getElementById(id);
const DAYS=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const count=n=>n+(n===1?' appointment':' appointments');
const START_CATS=[['students','Students','#2563EB'],['faculty','Faculty','#7C3AED'],['companies','Companies','#7A5C00'],['alumni','Alumni','#4D7C0F'],['parents','Parents','#BE185D'],['staff','Staff','#4B5563']];
const PALETTE=['#0E7490','#92400E','#A21CAF','#1D4ED8','#15803D','#9F1239','#374151','#6D28D9'];
const S={entries:[],cats:[],set:{},tab:'log',page:'',draft:null,orig:'',modal:null,q:'',qc:'',qr:'all',from:'',to:'',need:false,broken:false};
const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const chan='BroadcastChannel'in window?new BroadcastChannel('leelogger'):null;
let toastNow=null,timer;

const cat=id=>S.cats.find(c=>c.id===id)||{id,name:'(removed)',color:'#6B7280',hidden:true};
const byId=id=>S.entries.find(e=>e.id===id);
const shown=()=>S.cats.filter(c=>!c.hidden);
const blank=x=>({id:'',cat:'',date:today(),start:now(),end:'',notes:'',fu:null,fuDate:'',fuTime:'',done:false,link:null,sent:false,made:0,...x});
const when=e=>day(e.fuDate)+(e.fuTime?', '+clock(e.fuTime):'');
const inkOn=h=>{const[a,b,c]=[1,3,5].map(i=>{const v=parseInt(h.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*a+.7152*b+.0722*c>.19?'#2B231A':'#fff'};

async function load(){
  const d=await loadAll();
  S.entries=d.entries;
  S.cats=d.cats||START_CATS.map(([id,name,color])=>({id,name,color,hidden:false}));
  S.set={title:'Lee Logger',notes:true,rem:{days:[1,2,3,4,5],time:'16:00',sent:null},lastBackup:0,...d.set};
}
// Saves first, then updates the screen, so the screen never shows something that wasn't saved.
async function commit(ch){
  try{await write(ch)}
  catch(e){S.modal={k:'msg',title:'That couldn’t be saved',text:'This device may be out of space, or the browser is blocking storage. Nothing was changed. Please try again.'};return false}
  if(ch.put||ch.del){const p=new Map((ch.put||[]).map(e=>[e.id,e])),x=new Set(ch.del||[]);S.entries=[...S.entries.filter(e=>!p.has(e.id)&&!x.has(e.id)),...p.values()]}
  if(ch.cats)S.cats=ch.cats;if(ch.set)S.set=ch.set;
  if(chan)chan.postMessage(1);
  return true;
}
const saveSet=x=>commit({set:{...S.set,...x}});
const saveCats=f=>{const c=S.cats.map(x=>({...x}));f(c);return commit({cats:c})};
function backupDue(){
  if(!S.entries.length)return false;
  const since=S.set.lastBackup||Math.min(...S.entries.map(e=>e.made||Date.now()));
  return Date.now()-since>14*864e5;
}

// ---- Rows and lists
function chip(e){const k=status(e);return k?`<div class="chip ${k}">${{dated:()=>'Follow-up '+when(e),tbd:()=>'Follow-up TBD',maybe:()=>'⚠ Possible Follow-Up'}[k]()}</div>`:''}
function row(e,act){
  const c=cat(e.cat),p=e.link&&byId(e.link);
  const b=`<button class="entry" style="--c:${c.color}" data-act="${act||'edit'}" data-id="${e.id}"><div><span class="date">${day(e.date)}</span> <b class="cname">${esc(c.name)}</b> · <span class="span">${span(e)}</span></div>${e.notes&&S.set.notes?`<div class="note">${esc(e.notes)}</div>`:''}${chip(e)}${p?`<div class="small">Follow-up to ${day(p.date)}</div>`:''}</button>`;
  return act?b:`<div class="swipe"><button class="swdel" data-act="swdel" data-id="${e.id}" aria-label="Delete">Delete</button>${b}</div>`;
}
function grouped(l){
  const months=new Map();
  for(const e of l){const m=e.date.slice(0,7),w=weekOf(e.date);if(!months.has(m))months.set(m,new Map());const g=months.get(m);if(!g.has(w))g.set(w,[]);g.get(w).push(e)}
  let h='';
  for(const[m,weeks]of months){
    h+=`<div class="month"><b>${day(m+'-01',{month:'long',year:'numeric'})}</b><span class="small">${count([...weeks.values()].reduce((n,x)=>n+x.length,0))}</span></div>`;
    for(const[w,es]of weeks)h+=`<div class="week"><span>Week of ${day(w,{month:'short',day:'numeric'})} – ${day(shift(w,6),{month:'short',day:'numeric'})}</span><span>${es.length}</span></div><div class="cards">${es.map(e=>row(e)).join('')}</div>`;
  }
  return h;
}
function logView(){
  const tip=S.broken?'<div class="cards tip">⚠ This browser isn’t letting the app save. Private browsing can cause this.</div>':ios&&!installed?'<div class="cards tip"><b>Add this to your Home Screen before logging.</b> In Safari, tap the button at the left of the address bar, then Share, View More, Add to Home Screen. Then open it from the new icon. Entries made here may not carry over.</div>':'';
  return `<div class="row between"><h1>${esc(S.set.title)}</h1><button class="plus" data-act="add" aria-label="Log an appointment">+</button></div>${tip}${grouped([...S.entries].sort(order))||'<div class="empty">Tap + to log an appointment.</div>'}<div class="brand">A Montafilm App</div>`;
}

// ---- Search
function range(){
  const t=today(),m=t.slice(0,8)+'01',lm=shift(m,-1).slice(0,8)+'01',w=weekOf(t);
  return{all:['',''],today:[t,t],week:[w,shift(w,6)],lastweek:[shift(w,-7),shift(w,-1)],month:[m,t.slice(0,8)+'31'],lastmonth:[lm,shift(m,-1)],custom:[S.from,S.to]}[S.qr];
}
function results(){
  const[a,b]=range(),q=S.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return S.entries.filter(e=>(!a||e.date>=a)&&(!b||e.date<=b)&&(!S.qc||e.cat===S.qc)&&(!S.need||status(e))&&(!q.length||q.every(w=>((S.set.notes?e.notes:'')+' '+cat(e.cat).name+' '+day(e.date,{weekday:'long',month:'long',day:'numeric',year:'numeric'})).toLowerCase().includes(w)))).sort(order);
}
function resultHTML(){
  const l=results();
  return `<div class="row between" style="margin-top:14px"><b>${count(l.length)}</b>${l.length?'<button class="link" data-act="csv">Export</button>':''}</div><div class="small">${S.cats.map(c=>[c,l.filter(e=>e.cat===c.id).length]).filter(x=>x[1]).map(([c,n])=>esc(c.name)+' '+n).join(' · ')}</div><div class="cards">${l.map(e=>row(e)).join('')||'<div class="empty">No matches.</div>'}</div>`;
}
const opts=(o,v)=>o.map(([k,n])=>`<option value="${esc(k)}" ${v===k?'selected':''}>${esc(n)}</option>`).join('');
const searchView=()=>`<h1>Search</h1><input type="text" aria-label="Search" enterkeyhint="search" autocomplete="off" style="margin-top:14px" placeholder="Name or words in the notes" data-in="q" value="${esc(S.q)}"><div class="pair"><select aria-label="Category" data-in="qc">${opts([['','All categories'],...S.cats.map(c=>[c.id,c.name])],S.qc)}</select><select aria-label="Dates" data-in="qr">${opts([['all','All dates'],['today','Today'],['week','This week'],['lastweek','Last week'],['month','This month'],['lastmonth','Last month'],['custom','Custom dates']],S.qr)}</select></div>${S.qr==='custom'?`<div class="pair"><input type="date" aria-label="From" data-in="from" value="${S.from}"><input type="date" aria-label="To" data-in="to" value="${S.to}"></div>`:''}<div class="seg"><button data-act="need" aria-pressed="${S.need}">Needs follow-up</button></div><div id="res">${resultHTML()}</div>`;

// ---- Settings
const dayText=d=>d.join()==='1,2,3,4,5'?'weekdays':d.length===7?'every day':d.map(x=>DAYS[x]).join(', ');
const PAGES={
  rem:['Daily reminder',()=>{const r=S.set.rem;return `<div class="cards"><label class="field"><span>Time</span><input type="time" data-in="rt" value="${r.time}"></label></div><div class="seg days">${DAYS.map((d,i)=>`<button data-act="remday" data-n="${i}" aria-label="${d}" aria-pressed="${r.days.includes(i)}">${d}</button>`).join('')}</div><p class="small">“Did you have any appointments today?” Delivered once a day by your calendar.</p>${r.sent?`<div class="chip dated">✓ Sent to Calendar: ${clock(r.sent.time)}, ${dayText(r.sent.days)}</div><button class="plain" data-act="remchange">Add again or change</button><button class="plain danger" data-act="remoff">Turn reminders off</button>`:'<button class="big" data-act="remadd">Add to my calendar</button>'}`}],
  cats:['Categories',()=>`<div class="cards" style="padding:4px 10px 12px">${S.cats.map((c,i)=>`<div class="row catrow ${c.hidden?'off':''}"><input type="color" aria-label="Color for ${esc(c.name)}" data-ch="cc" data-id="${c.id}" value="${c.color}"><input type="text" maxlength="40" aria-label="Category name" data-ch="cn" data-id="${c.id}" value="${esc(c.name)}"><button class="icon" data-act="cup" data-n="${i}" aria-label="Move ${esc(c.name)} up" ${i?'':'disabled style="opacity:.3"'}>↑</button>${S.entries.some(e=>e.cat===c.id)||c.hidden?`<button class="link" data-act="chide" data-id="${c.id}">${c.hidden?'Show':'Hide'}</button>`:`<button class="link danger" data-act="cdel" data-id="${c.id}">Delete</button>`}</div>`).join('')}</div><button class="plain" data-act="cadd">+ Add category</button><p class="small">A category with appointments can be hidden but not deleted.</p>`],
  look:['Customize',()=>`<div class="cards"><label class="field"><span>App name</span><input type="text" maxlength="30" data-ch="title" value="${esc(S.set.title)}"></label><label class="field"><span>Use notes</span><input type="checkbox" data-ch="notes" ${S.set.notes?'checked':''}></label></div><p class="small">Turning notes off hides the notes box and any notes already written. They aren’t deleted, and backups still include them.</p>`],
  back:['Backup',()=>`${backupDue()?'<div class="cards tip maybe">⚠ It’s been more than 2 weeks. Please save a backup.</div>':''}<p class="small">${S.set.lastBackup?'Last backup: '+day(iso(new Date(S.set.lastBackup))):'No backup yet.'}</p><button class="big" data-act="backup">Save a backup file</button><button class="plain" data-act="restore">Restore from a backup</button><input type="file" id="file" accept=".json,application/json" hidden><p class="small">Entries are kept only on this device. Removing the app or clearing browser data can erase them, so keep a backup somewhere else. The file isn’t locked, and it includes your notes.</p>`],
  about:['About',()=>`<p>Lee Logger is a new app from Montafilm, designed to track daily work and personal appointments. It allows for easy customization to fit your specific needs, and exports your log data for use in spreadsheets and other documents.</p><p>At Montafilm, our mission is to build on existing concepts to create better, more effective tools for our users. We are also excited to announce that we will soon be launching an app designed to offer more structure and support than standard reminder tools.</p>${FEEDBACK_URL?'<button class="plain" data-act="feedback">Send feedback or an app idea</button>':''}<p class="small">Entries stay on this device.</p><p class="small">A Montafilm App</p>`]
};
function settingsView(){
  if(S.page)return `<button class="link" style="padding-left:0" data-act="page" data-k="">‹ Settings</button><h1>${PAGES[S.page][0]}</h1>${PAGES[S.page][1]()}`;
  const info={rem:S.set.rem.sent?clock(S.set.rem.sent.time):'Off',back:backupDue()?'⚠ Due':''};
  return `<h1>Settings</h1><div class="cards">${Object.entries(PAGES).map(([k,p])=>`<button class="choice" data-act="page" data-k="${k}"><span>${p[0]}</span><span>${info[k]||''} ›</span></button>`).join('')}</div>`;
}

// ---- The form
function check(d){
  if(!okDate(d.date)||!okTime(d.start))return'Choose a date and start time.';
  if(d.date>today()||(d.date===today()&&(d.start>now()||d.end>now())))return'Appointments can’t be in the future. Check the date and times.';
  if(d.end&&d.end<d.start)return'The end time is before the start time.';
  return'';
}
function fuSection(d){
  if(!d.openFu)return `<button class="choice" data-act="openfu"><span>Follow Up Needed?</span><span>${d.done?'Done':{dated:()=>when(d),tbd:()=>'TBD',maybe:()=>'⚠ Maybe'}[status(d)]?.()||(d.fu==='no'?'No':'')} ›</span></button>`;
  return `<div class="box"><b>Follow Up Needed?</b><div class="seg">${[['yes','Yes'],['no','No'],['maybe','Maybe']].map(([k,n])=>`<button data-act="dfu" data-k="${k}" aria-pressed="${d.fu===k}">${n}</button>`).join('')}</div>${d.fu==='maybe'?'<div class="chip maybe">⚠ Possible Follow-Up: Choose Yes or No</div>':''}${d.fu==='yes'?`<div class="seg"><button data-act="dtbd" aria-pressed="${!d.fuDate}">TBD</button><button data-act="dset" aria-pressed="${!!d.fuDate}">Date and time</button></div>${d.fuDate?`<div class="pair"><input type="date" aria-label="Follow-up date" data-in="fuDate" value="${d.fuDate}"><input type="time" aria-label="Follow-up time" data-in="fuTime" value="${d.fuTime}"></div><button class="link" data-act="addcal">${d.sent?'✓ Sent to Calendar':'Add to Calendar'}</button>`:''}${d.id?`<button class="link" data-act="ddone">${d.done?'✓ Done (tap to reopen)':'Mark done'}</button>`:''}`:''}</div>`;
}
function sheet(){
  const d=S.draft;if(!d)return'';
  const p=d.link&&byId(d.link),err=check(d);
  return `<div class="over" data-layer="sheet"><section class="sheet" tabindex="-1" role="dialog" aria-modal="true" aria-label="Appointment"><div class="bar-top"><button class="link" data-act="cancel">Cancel</button><b>${esc(cat(d.cat).name)}</b><button class="link" data-act="save">Save</button></div><div class="body" id="body">
<div class="cards">${d.id?`<label class="field"><span>Category</span><select data-in="cat">${opts(S.cats.filter(x=>!x.hidden||x.id===d.cat).map(x=>[x.id,x.name]),d.cat)}</select></label>`:''}<label class="field"><span>Date</span><input type="date" max="${today()}" data-in="date" value="${d.date}"></label><label class="field"><span>Start Time</span><input type="time" data-in="start" value="${d.start}"></label><label class="field"><span>End Time <span class="small">(optional)</span></span><input type="time" data-in="end" value="${d.end}"></label></div><div class="chip maybe" id="err" role="alert">${err?'⚠ '+err:''}</div>
${S.set.notes?`<label class="f" for="dn">Notes</label><textarea id="dn" maxlength="500" placeholder="Name, topic… (optional)" data-in="notes">${esc(d.notes)}</textarea><div class="small" id="count" style="text-align:right">${d.notes.length}/500</div>`:''}
<div class="cards">${p?`<div class="box"><span class="small">Follow-up to</span><br><b>${day(p.date)} · ${esc(cat(p.cat).name)}</b>${d.markDone?'<div class="chip dated">✓ Will be marked done</div>':''}<div><button class="link" data-act="jump" data-id="${p.id}">Open</button><button class="link danger" data-act="unlink">Remove</button></div></div>`:'<button class="choice" data-act="pick"><span>Is this a follow-up meeting?</span><span>›</span></button>'}${S.entries.filter(x=>d.id&&x.link===d.id).sort(order).map(x=>`<button class="choice" data-act="jump" data-id="${x.id}"><span>✓ Followed up</span><span>${day(x.date)} ›</span></button>`).join('')}${fuSection(d)}</div>
${d.id?'<button class="link danger" style="width:100%;margin-top:22px" data-act="del">Delete</button>':''}</div></section></div>`;
}
// Earlier logs that could be what this meeting follows up. Never itself or one of its own follow-ups.
function pickList(){
  const d=S.draft,m=S.modal,q=(m.q||'').trim().toLowerCase(),after=new Set([d.id]);
  if(d.id)for(let n=0;n!==after.size;){n=after.size;S.entries.forEach(e=>{if(e.link&&after.has(e.link))after.add(e.id)})}
  const l=S.entries.filter(e=>!after.has(e.id)&&e.date+e.start<=d.date+d.start&&(m.all||status(e))&&(!q||(e.notes+' '+cat(e.cat).name).toLowerCase().includes(q))).sort((a,b)=>(b.cat===d.cat)-(a.cat===d.cat)||order(a,b));
  return l.map(e=>row(e,'picked')).join('')||'<div class="empty">None found.</div>';
}
function modal(){
  const m=S.modal;if(!m)return'';
  const box=h=>`<div class="over" data-layer="modal" style="z-index:6"><section class="dialog" tabindex="-1" role="dialog" aria-modal="true">${h}</section></div>`;
  const sh=(t,h)=>`<div class="over" data-layer="modal" style="z-index:6"><section class="sheet" tabindex="-1" role="dialog" aria-modal="true" aria-label="${t}"><div class="bar-top"><button class="link" data-act="close">Cancel</button><b>${t}</b><span style="width:60px"></span></div><div class="body">${h}</div></section></div>`;
  if(m.k==='cats')return sh('Who was it with?',`<div class="catbtns">${shown().map(c=>`<button class="catbtn" style="background:${c.color};color:${inkOn(c.color)}" data-act="choose" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>`);
  if(m.k==='pick')return sh('Follow-up to…',`<input type="text" aria-label="Search earlier logs" autocomplete="off" style="margin-top:10px" placeholder="Search names in notes" data-in="pq" value="${esc(m.q||'')}"><div class="cards" id="plist">${pickList()}</div><button class="link" style="width:100%" data-act="all">${m.all?'Show only open follow-ups':'Show all past logs'}</button>`);
  if(m.k==='done')return box('<h2>Mark that follow-up as done?</h2><p class="small">This happens when you tap Save.</p><button class="big" data-act="mdone" data-n="1">Yes</button><button class="plain" data-act="mdone" data-n="0">No, keep it open</button>');
  if(m.k==='discard')return box('<h2>Discard your changes?</h2><button class="plain danger" data-act="discard">Discard</button><button class="big" data-act="close">Keep editing</button>');
  if(m.k==='off')return box(`<h2>${m.change?'Change the reminder':'Turn reminders off'}</h2><p>First, remove the old reminder:</p><ol><li>Open Calendar.</li><li>Tap the reminder.</li><li>Tap Delete Event.</li><li>Tap Delete All Future Events.</li></ol><button class="big" data-act="offok">I deleted it${m.change?', add the new one':''}</button><button class="plain" data-act="close">Cancel</button>`);
  if(m.k==='restore'){const r=m.plan;return box(`<h2>Restore this backup?</h2><p>${r.put.length?count(r.put.length)+' will be added.':'Nothing new to add.'}${r.already?'<br>'+r.already+' already here and kept as they are.':''}${r.added?'<br>'+r.added+(r.added===1?' category':' categories')+' will be added.':''}${r.fresh?'<br>Categories and settings come from the backup.':''}${r.bad?'<br>⚠ '+r.bad+' couldn’t be read and will be skipped.':''}</p><button class="big" data-act="restoreok">Restore</button><button class="plain" data-act="close">Cancel</button>`)}
  if(m.k==='msg')return box(`<h2>${esc(m.title)}</h2><p>${esc(m.text)}</p><button class="big" data-act="close">OK</button>`);
  return'';
}

// ---- Drawing
let lastLayer='';
function draw(keep){
  const y=keep&&$('body')?$('body').scrollTop:0,vy=keep?$('view').scrollTop:0,a=document.activeElement,key=a&&a.dataset&&(a.dataset.act||a.dataset.in||a.dataset.ch)?['act','in','ch','id','n','k'].filter(k=>a.dataset[k]!==undefined).map(k=>`[data-${k}="${CSS.escape(a.dataset[k])}"]`).join(''):'';
  document.title=S.set.title;
  $('view').innerHTML='<div>'+{log:logView,search:searchView,settings:settingsView}[S.tab]()+'</div>';
  $('tabs').innerHTML=[['log','Log'],['search','Search'],['settings','Settings']].map(([k,n])=>`<button data-act="tab" data-k="${k}" ${S.tab===k?'aria-current="page"':''}>${n}${k==='settings'&&backupDue()?'<i role="img" aria-label="Backup due"></i>':''}</button>`).join('');
  $('layers').innerHTML=sheet()+modal();
  const top=[...document.querySelectorAll('#layers .over')];
  $('app').inert=!!top.length;top.forEach((x,i)=>x.inert=i<top.length-1);
  $('view').scrollTop=vy;if($('body'))$('body').scrollTop=y;
  const layer=(S.draft?'d'+S.draft.id:'')+(S.modal?S.modal.k:''),root=top.at(-1)||$('app');
  if(layer!==lastLayer&&top.length)root.querySelector('section').focus({preventScroll:true});
  else if(key)root.querySelector(key)?.focus({preventScroll:true});
  lastLayer=layer;
}
function drawToast(){$('toast').innerHTML=toastNow?`<div class="toast"><span>${esc(toastNow.t)}</span>${toastNow.fn?`<button data-act="toastfn">${toastNow.label}</button>`:''}</div>`:''}
function toast(t,label,fn,stay){toastNow={t,label,fn};clearTimeout(timer);drawToast();if(!stay)timer=setTimeout(()=>{toastNow=null;drawToast()},6000)}
const snap=d=>JSON.stringify({...d,openFu:0});
function edit(e){S.draft={...e,openFu:status(e)==='maybe',markDone:false};S.orig=snap(S.draft)}
const start=(x)=>{S.draft={...blank(x),openFu:false,markDone:false};S.orig=snap(S.draft)};
async function remove(id){
  const gone=byId(id);if(!gone)return;
  const links=S.entries.filter(e=>e.link===id);
  if(await commit({del:[id],put:links.map(e=>({...e,link:null}))}))toast('Deleted','Undo',async()=>{await commit({put:[gone,...links.map(l=>({...(byId(l.id)||l),link:byId(l.id)?.link||id}))]})});
}
const safeName=()=>S.set.title.replace(/[^\p{L}\p{N} _-]/gu,'').trim()||'Lee Logger';
async function give(text,name,type){
  try{return await(type==='text/calendar'?openCalendar(text,name):handOff(text,name,type))}
  catch(e){S.modal={k:'msg',title:'That didn’t open',text:'Please tap the button once more.'};return false}
}
async function sendReminder(){
  const r=S.set.rem;if(!r.days.length){toast('Choose at least one day');return}
  if(await give(makeICS({title:'Did you have any appointments today?',date:firstDay(r.days,r.time),time:r.time,days:r.days}),'Daily reminder.ics','text/calendar'))await saveSet({rem:{...S.set.rem,sent:{days:[...r.days],time:r.time}}});
}

// ---- Everything a tap can do
const A={
  tab(d){S.tab=d.k;S.page=''},page(d){S.page=d.k},
  add(){S.modal={k:'cats'}},choose(d){S.modal=null;start({cat:d.id})},
  edit(d){const e=byId(d.id);if(e)edit(e)},
  cancel(){if(snap(S.draft)!==S.orig)S.modal={k:'discard'};else S.draft=null},discard(){S.modal=S.draft=null},
  close(){S.modal=null},
  async save(){
    if(check(S.draft)){$('body').scrollTop=0;return false}
    const{markDone,openFu,...e}=S.draft,put=[];
    if(e.fu!=='yes'){e.fuDate=e.fuTime='';e.done=e.sent=false}
    if(!e.fuDate){e.fuTime='';e.sent=false}
    if(!e.id){e.id=newId();e.made=Date.now()}
    const p=e.link&&byId(e.link);if(!p)e.link=null;
    if(p&&markDone)put.push({...p,fu:'yes',done:true});
    put.push(e);
    if(!await commit({put}))return false;
    S.draft=null;toast('Saved');
    if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
    return true;
  },
  async del(){const id=S.draft.id;S.draft=null;await remove(id)},
  async swdel(d){await remove(d.id)},
  async toastfn(){const f=toastNow&&toastNow.fn;toastNow=null;drawToast();if(f)await f()},
  openfu(){S.draft.openFu=true},dfu(d){S.draft.fu=S.draft.fu===d.k?null:d.k;S.draft.done=false},
  dtbd(){S.draft.fuDate=S.draft.fuTime='';S.draft.sent=false},dset(){if(!S.draft.fuDate){S.draft.fuDate=shift(today(),1);S.draft.fuTime='09:00'}},ddone(){S.draft.done=!S.draft.done},
  pick(){S.modal={k:'pick'}},all(){S.modal.all=!S.modal.all},picked(d){S.draft.link=d.id;S.modal=status(byId(d.id))?{k:'done'}:null},
  mdone(d){S.draft.markDone=d.n==='1';S.modal=null},unlink(){S.draft.link=null;S.draft.markDone=false},
  async jump(d){const changed=snap(S.draft)!==S.orig;if(changed&&!await A.save())return;const e=byId(d.id);if(e)edit(e)},
  async addcal(){const d=S.draft;if(await give(makeICS({title:'Follow-up: '+cat(d.cat).name,date:d.fuDate,time:d.fuTime}),'Follow-up.ics','text/calendar'))if(S.draft===d)d.sent=true},
  remadd:sendReminder,remoff(){S.modal={k:'off'}},remchange(){if(!S.set.rem.days.length)toast('Choose at least one day');else S.modal={k:'off',change:true}},
  async offok(){const c=S.modal.change;S.modal=null;const send=c?sendReminder():null;if(send)await send;else if(await saveSet({rem:{...S.set.rem,sent:null}}))toast('Reminders are off')},
  async remday(d){const n=+d.n,r=S.set.rem;await saveSet({rem:{...r,days:(r.days.includes(n)?r.days.filter(x=>x!==n):[...r.days,n]).sort()}})},
  need(){S.need=!S.need},
  async cup(d){const i=+d.n;if(i)await saveCats(c=>{[c[i-1],c[i]]=[c[i],c[i-1]]})},
  async chide(d){const c=cat(d.id);if(!c.hidden&&shown().length<2)toast('Keep at least one category');else await saveCats(l=>{const x=l.find(y=>y.id===d.id);x.hidden=!x.hidden})},
  async cdel(d){if(shown().length<2){toast('Keep at least one category');return}const old=S.cats;if(await commit({cats:S.cats.filter(c=>c.id!==d.id)}))toast('Category deleted','Undo',()=>commit({cats:[...S.cats,old.find(c=>c.id===d.id)]}))},
  async cadd(){await saveCats(c=>c.push({id:newId(),name:'New category',color:PALETTE[c.length%PALETTE.length],hidden:false}))},
  async csv(){await give(makeCSV(S.set.notes?results():results().map(e=>({...e,notes:''})),S.cats,byId),safeName()+' '+today()+'.csv','text/csv')},
  async backup(){if(await give(makeBackup(S),safeName()+' backup '+today()+'.json','application/json'))await saveSet({lastBackup:Date.now()})},
  restore(){$('file').click()},
  async restoreok(){const r=S.modal.plan;S.modal=null;if(await commit({put:r.put,cats:r.cats,set:r.set}))toast(count(r.put.length)+' restored')},
  feedback(){window.open(FEEDBACK_URL,'_blank','noopener,noreferrer')}
};
let busy=false;
document.addEventListener('click',async ev=>{
  if(block){block=false;if(ev.target.closest('.swipe')&&!ev.target.closest('.swdel'))return}
  const b=ev.target.closest('[data-act]');
  if(!b){if(ev.target.dataset.layer==='modal'&&S.modal&&!['done','restore'].includes(S.modal.k)){S.modal=null;draw(true)}return}
  if(b.disabled||busy||!A[b.dataset.act])return;
  const a=b.dataset.act;busy=true;
  try{await A[a](b.dataset)}catch(e){console.error(e);toast('Something went wrong. Please try again.')}finally{busy=false}
  draw(!['tab','page','edit','choose','jump'].includes(a));
});
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&!busy){if(S.modal)S.modal=null;else if(S.draft)A.cancel();else return;draw(true)}});
document.addEventListener('input',ev=>{
  const t=ev.target,k=t.dataset.in,v=t.value,d=S.draft;if(!k)return;
  if(['q','qc','from','to'].includes(k)){S[k]=v;$('res').innerHTML=resultHTML();return}
  if(k==='qr'){S.qr=v;draw(true);return}
  if(k==='pq'){S.modal.q=v;$('plist').innerHTML=pickList();return}
  if(k==='rt'){if(okTime(v))saveSet({rem:{...S.set.rem,time:v}});return}
  if(!d)return;
  d[k]=k==='notes'?v.slice(0,500):v;
  if(k==='fuDate'||k==='fuTime')d.sent=false;
  if(k==='notes')$('count').textContent=d.notes.length+'/500';
  const er=check(d);$('err').textContent=er?'⚠ '+er:'';
});
document.addEventListener('change',async ev=>{
  const t=ev.target,k=t.dataset.ch,id=t.dataset.id;
  if(t.id==='file'){
    const f=t.files[0];t.value='';if(!f)return;
    try{if(f.size>3e7)throw new Error('That file is too large.');S.modal={k:'restore',plan:planRestore(readBackup(await f.text()),S)}}
    catch(e){S.modal={k:'msg',title:'Couldn’t restore',text:e.message}}
    draw(true);return;
  }
  if(t.dataset.in==='cat'||t.dataset.in==='fuDate'){draw(true);return}
  if(!k)return;
  const v=t.value.trim();
  if(k==='cc'&&okColor(v))await saveCats(c=>{c.find(x=>x.id===id).color=v});
  if(k==='cn'&&v)await saveCats(c=>{c.find(x=>x.id===id).name=v.slice(0,40)});
  if(k==='title')await saveSet({title:v.slice(0,30)||'Lee Logger'});
  if(k==='notes')await saveSet({notes:t.checked});
  if(S.modal||!['cn','title'].includes(k)||!v)draw(true);else document.title=S.set.title;
});

// ---- Swipe left on a row to show Delete
let sw=null,block=false;
document.addEventListener('pointerdown',ev=>{
  block=false;const el=ev.target.closest('.swipe');
  document.querySelectorAll('.swipe.open').forEach(x=>{if(x!==el)x.classList.remove('open')});
  if(el&&ev.isPrimary&&ev.target.closest('.entry'))sw={el,x:ev.clientX,y:ev.clientY,base:el.classList.contains('open')?-92:0,on:false,pos:0};
});
document.addEventListener('pointermove',ev=>{
  if(!sw)return;const dx=ev.clientX-sw.x,dy=ev.clientY-sw.y;
  if(!sw.on){if(Math.abs(dy)>10&&Math.abs(dy)>=Math.abs(dx)){sw=null;return}if(Math.abs(dx)<10)return;sw.on=true;sw.el.classList.add('drag')}
  sw.pos=Math.max(-110,Math.min(0,sw.base+dx));sw.el.querySelector('.entry').style.transform=`translateX(${sw.pos}px)`;
});
function endSwipe(ev){
  if(!sw)return;const{el,on,pos,base}=sw;sw=null;
  if(!on){if(base&&ev.type==='pointerup'){el.classList.remove('open');block=true}return}
  el.classList.remove('drag');el.querySelector('.entry').style.transform='';
  el.classList.toggle('open',ev.type==='pointerup'&&pos<-46);block=ev.type==='pointerup';
}
document.addEventListener('pointerup',endSwipe);document.addEventListener('pointercancel',endSwipe);

// ---- Start
const quiet=()=>!S.draft&&!S.modal&&!busy&&!(document.activeElement&&/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
if(chan)chan.onmessage=async()=>{try{await load();if(quiet())draw(true)}catch{}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&S.cats.length&&quiet())draw(true)});
(async()=>{
  try{await load()}catch(e){console.error(e);S.broken=true;S.cats=START_CATS.map(([id,name,color])=>({id,name,color,hidden:false}));S.set={title:'Lee Logger',notes:true,rem:{days:[1,2,3,4,5],time:'16:00',sent:null},lastBackup:0}}
  draw();
  if('serviceWorker'in navigator&&isSecureContext){
    try{
      const reg=await navigator.serviceWorker.register('sw.js');
      const had=!!navigator.serviceWorker.controller;let going=false;
      const offer=w=>{if(had&&w)toast('An update is ready','Reload',()=>{going=true;w.postMessage('go')},true)};
      navigator.serviceWorker.addEventListener('controllerchange',()=>{if(going)location.reload()});
      offer(reg.waiting);
      reg.addEventListener('updatefound',()=>{const w=reg.installing;w.addEventListener('statechange',()=>{if(w.state==='installed')offer(w)})});
    }catch(e){console.warn('Offline use is unavailable',e)}
  }
})();
