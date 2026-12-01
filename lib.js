// Dates, saving, CSV, calendar files and backups. Nothing in this app sends data anywhere.
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>iso(new Date());
const now=()=>{const d=new Date();return pad(d.getHours())+':'+pad(d.getMinutes())};
const shift=(s,n)=>{const d=new Date(s+'T12:00');d.setDate(d.getDate()+n);return iso(d)};
const weekOf=s=>shift(s,-new Date(s+'T12:00').getDay());
const clock=t=>{const[a,b]=t.split(':').map(Number);return (a%12||12)+':'+pad(b)+(a<12?' AM':' PM')};
const day=(s,o)=>new Date(s+'T12:00').toLocaleDateString('en-US',o||{weekday:'short',month:'short',day:'numeric',...(s.slice(0,4)===today().slice(0,4)?{}:{year:'numeric'})});
const span=e=>{const a=clock(e.start);if(!e.end)return a;const b=clock(e.end);return (a.slice(-2)===b.slice(-2)?a.slice(0,-3):a)+'–'+b};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const newId=()=>globalThis.crypto&&crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,12);
const status=e=>e.done?null:e.fu==='maybe'?'maybe':e.fu==='yes'?(e.fuDate?'dated':'tbd'):null;
const order=(a,b)=>b.date.localeCompare(a.date)||b.start.localeCompare(a.start)||(b.made||0)-(a.made||0);

// ---- Saving (IndexedDB). Each call is all-or-nothing.
let dbp;
function db(){
  return dbp||(dbp=new Promise((ok,no)=>{
    const r=indexedDB.open('leelogger',1);
    r.onupgradeneeded=()=>{r.result.createObjectStore('entries',{keyPath:'id'});r.result.createObjectStore('meta')};
    r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();dbp=null};r.result.onclose=()=>{dbp=null};ok(r.result)};
    r.onerror=()=>{dbp=null;no(r.error)};
  }));
}
async function loadAll(){
  const t=(await db()).transaction(['entries','meta']);
  const get=q=>new Promise((ok,no)=>{q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)});
  const [entries,cats,set]=await Promise.all([get(t.objectStore('entries').getAll()),get(t.objectStore('meta').get('cats')),get(t.objectStore('meta').get('set'))]);
  return{entries,cats,set};
}
async function write({put=[],del=[],cats,set}){
  const t=(await db()).transaction(['entries','meta'],'readwrite'),e=t.objectStore('entries'),m=t.objectStore('meta');
  put.forEach(x=>e.put(x));del.forEach(id=>e.delete(id));
  if(cats)m.put(cats,'cats');if(set)m.put(set,'set');
  await new Promise((ok,no)=>{t.oncomplete=ok;t.onabort=t.onerror=()=>no(t.error||new Error('Not saved'))});
}

// ---- CSV: exactly what is shown, oldest first.
function makeCSV(list,cats,byId){
  const name=id=>(cats.find(c=>c.id===id)||{}).name||'';
  // A leading = + - @ would run as a formula in a spreadsheet, so it gets a ' in front.
  const cell=v=>{v=String(v??'');if(/^[=+\-@\t\r]/.test(v))v="'"+v;return /[",\r\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const rows=[['Date','Day','Category','Start','End','Notes','Follow Up Needed','Follow-up Date','Follow-up Time','Follow-up Done','Follow-up to']];
  [...list].sort((a,b)=>order(b,a)).forEach(e=>{
    const p=e.link&&byId(e.link),y=e.fu==='yes';
    rows.push([e.date,day(e.date,{weekday:'short'}),name(e.cat),clock(e.start),e.end?clock(e.end):'',e.notes,{yes:'Yes',no:'No',maybe:'Maybe'}[e.fu]||'',y?e.fuDate||(e.done?'':'TBD'):'',y&&e.fuTime?clock(e.fuTime):'',e.done?'Yes':'',p?p.date+' '+clock(p.start)+' '+name(p.cat):'']);
  });
  return '\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}

// ---- Calendar files
const icsText=s=>String(s).replace(/([\\;,])/g,'\\$1').replace(/\r?\n/g,'\\n');
function fold(line){
  const out=[];let cur='',n=0;
  for(const ch of line){const b=new TextEncoder().encode(ch).length;if(n+b>73){out.push(cur);cur=' ';n=1}cur+=ch;n+=b}
  out.push(cur);return out.join('\r\n');
}
function makeICS({title,date,time,days}){
  const D=date.replace(/-/g,''),stamp=new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'');
  const l=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Montafilm//Lee Logger//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','BEGIN:VEVENT','UID:'+newId()+'@leelogger','DTSTAMP:'+stamp];
  if(time)l.push('DTSTART:'+D+'T'+time.replace(':','')+'00','DURATION:PT15M');
  else l.push('DTSTART;VALUE=DATE:'+D,'DTEND;VALUE=DATE:'+shift(date,1).replace(/-/g,''));
  if(days)l.push('RRULE:FREQ=WEEKLY;BYDAY='+days.map(d=>['SU','MO','TU','WE','TH','FR','SA'][d]).join(','));
  l.push('SUMMARY:'+icsText(title),'TRANSP:TRANSPARENT','BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+icsText(title),'TRIGGER:'+(time?'PT0S':'PT9H'),'END:VALARM','END:VEVENT','END:VCALENDAR');
  return l.map(fold).join('\r\n')+'\r\n';
}
function firstDay(days,time){for(let i=0;i<8;i++){const d=shift(today(),i);if(days.includes(new Date(d+'T12:00').getDay())&&(i||time>now()))return d}return shift(today(),7)}

// Gives a file to the person: the Share screen on phones, a download on computers.
async function handOff(text,name,type){
  const file=new File([text],name,{type});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare&&navigator.canShare({files:[file]})){
    try{await navigator.share({files:[file]});return true}
    catch(e){if(e.name==='AbortError')return false;if(e.name==='NotAllowedError')throw e}
  }
  const u=URL.createObjectURL(file),a=document.createElement('a');
  a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
  return true;
}

// iPhones: a plain link to the file opens the Add to Calendar screen (the Share screen has no Calendar choice).
async function openCalendar(text,name){
  if(!ios)return handOff(text,name,'text/calendar');
  const u=URL.createObjectURL(new Blob([text],{type:'text/calendar'})),a=document.createElement('a');
  a.href=u;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);
  return true;
}

// ---- Backup. Everything read from a file is checked before it is used.
const okDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&iso(new Date(s+'T12:00'))===s;
const okTime=s=>typeof s==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const okId=s=>typeof s==='string'&&/^[\w-]{1,64}$/.test(s);
const okColor=s=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s);
const makeBackup=s=>JSON.stringify({app:'leelogger',version:1,made:new Date().toISOString(),cats:s.cats,settings:{title:s.set.title,notes:s.set.notes,rem:{days:s.set.rem.days,time:s.set.rem.time}},entries:s.entries},null,1);
function readBackup(text){
  let b;try{b=JSON.parse(text)}catch{throw new Error('That file isn’t a Lee Logger backup.')}
  if(!b||b.app!=='leelogger'||!Array.isArray(b.entries)||!Array.isArray(b.cats))throw new Error('That file isn’t a Lee Logger backup.');
  if(b.version!==1)throw new Error('That backup was made by a newer version of the app.');
  const seen=new Set(),cats=b.cats.filter(c=>c&&okId(c.id)&&!seen.has(c.id)&&seen.add(c.id)&&typeof c.name==='string'&&c.name.trim()&&okColor(c.color)).map(c=>({id:c.id,name:c.name.trim().slice(0,40),color:c.color,hidden:!!c.hidden}));
  const ids=new Set(),entries=[];let bad=0;
  for(const e of b.entries){
    if(!e||!okId(e.id)||ids.has(e.id)||!okDate(e.date)||!okTime(e.start)||!seen.has(e.cat)||!cats.some(c=>c.id===e.cat)){bad++;continue}
    ids.add(e.id);
    const fu=['yes','no','maybe'].includes(e.fu)?e.fu:null,fd=fu==='yes'&&okDate(e.fuDate)?e.fuDate:'';
    entries.push({id:e.id,cat:e.cat,date:e.date,start:e.start,end:okTime(e.end)&&e.end>=e.start?e.end:'',notes:typeof e.notes==='string'?e.notes.slice(0,500):'',fu,fuDate:fd,fuTime:fd&&okTime(e.fuTime)?e.fuTime:'',done:fu==='yes'&&!!e.done,link:okId(e.link)&&e.link!==e.id?e.link:null,sent:!!e.sent,made:Number.isFinite(e.made)?e.made:0});
  }
  const st=b.settings||{},r=st.rem||{};
  const settings={title:typeof st.title==='string'&&st.title.trim()?st.title.trim().slice(0,30):'Lee Logger',notes:st.notes!==false,days:Array.isArray(r.days)?[...new Set(r.days.filter(d=>Number.isInteger(d)&&d>=0&&d<7))].sort():null,time:okTime(r.time)?r.time:null};
  return{cats,entries,bad,settings};
}
// Works out what a restore would do, without changing anything.
function planRestore(b,s){
  const fresh=!s.entries.length,have=new Set(s.entries.map(e=>e.id)),map={};
  let cats=fresh&&b.cats.length?b.cats.map(c=>({...c})):s.cats.map(c=>({...c})),added=0;
  for(const c of b.cats){
    const same=cats.find(x=>x.id===c.id)||cats.find(x=>x.name.toLowerCase()===c.name.toLowerCase());
    if(same)map[c.id]=same.id;else{cats.push({...c});map[c.id]=c.id;added++}
  }
  if(!cats.some(c=>!c.hidden))cats[0].hidden=false;
  const put=b.entries.filter(e=>!have.has(e.id)).map(e=>({...e,cat:map[e.cat]})),all=new Set([...have,...put.map(e=>e.id)]);
  put.forEach(e=>{if(e.link&&!all.has(e.link))e.link=null});
  const set={...s.set};
  if(fresh){set.title=b.settings.title;set.notes=b.settings.notes;set.rem={...set.rem,days:b.settings.days||set.rem.days,time:b.settings.time||set.rem.time}}
  return{put,cats,set,added,fresh,already:b.entries.length-put.length,bad:b.bad};
}
