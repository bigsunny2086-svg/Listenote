import {tr,sourceLabel,localBy,canonicalByline} from './i18n.mjs'
import {parseText,parseWords,suggestWords,readCourse} from './importer.mjs'
import {user,api,bindAccount} from './session.mjs'
import {createManager} from './manage.mjs'
const paths={
 logout:'M10 4H5v16h5 M10 12h11m-5-5 5 5-5 5',
 headphones:'M3 14v-3a9 9 0 0 1 18 0v3 M3 14a2 2 0 0 1 2-2h2v9H5a2 2 0 0 1-2-2z M21 14a2 2 0 0 0-2-2h-2v9h2a2 2 0 0 0 2-2z',
 library:'M4 4v16M8 4v16M12 5v15M16 4l4 16',bookmark:'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z',
 plus:'M12 5v14M5 12h14',more:'M5 12h.1M12 12h.1M19 12h.1',edit:'M13 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-7 M10 14l1-4 8-8 3 3-8 8z',
 volume:'M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 5q6 7 0 14',muted:'M3 9h4l5-5v16l-5-5H3zM16 10l5 5M16 15l5-5',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M9 9a3 3 0 1 1 4.8 2.4Q12 12.3 12 14M12 17h.01',
 play:'M6.5 4a1 1 0 0 1 1.5-.8L21 11a1.2 1.2 0 0 1 0 2L8 20.8a1 1 0 0 1-1.5-.8z',pause:'M6 4h4v16H6zM14 4h4v16h-4z',
 prev:'M4.5 5v14M19 5 8 12l11 7z',next:'M19.5 5v14M5 5l11 7-11 7z',list:'M3 6h18M3 12h10M3 18h10M17 11l5 4-5 4z',
 loop:'M3 11V9q0-4 4-4h13l-3-3M20 5l-3 3M21 13v2q0 4-4 4H4l3 3M4 19l3-3M11 11l1.5-1v4',
 expand:'M3 9V4h5M16 4h5v5M3 15v5h5M16 20h5v-5',eye:'M2 12Q12-4 22 12 12 28 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 blind:'M3 3l18 18M6 6Q4 7 2 12q7 10 14 6M10 5q7-1 12 7l-2 3M10 10a3 3 0 0 0 4 4',
 locate:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 1v5M12 18v5M1 12h5M18 12h5M12 12h.1',
 search:'M17.5 10A7.5 7.5 0 1 1 2.5 10 7.5 7.5 0 0 1 17.5 10M15.5 15.5 21 21',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
 person:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21q0-6 8-6t8 6',
 book:'M12 6Q8 3 2 5v14q5-2 10 1 5-3 10-1V5q-6-2-10 1v14',
 close:'M6 6l12 12M6 18 18 6',check:'M4 12l5 5L20 6',wave:'M2 10v4M7 6v12M12 2v20M17 7v10M22 10v4',
 folder:'M3 6a2 2 0 0 1 2-2h5l3 3h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
 download:'M4 16v4h16v-4M12 3v12M7 10l5 5 5-5',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7'
}
const $=id=>document.getElementById(id),all=(s,r=document)=>Array.from(r.querySelectorAll(s))
const icon=n=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="${['play','prev','next','pause'].includes(n)?'currentColor':'none'}" stroke="currentColor" stroke-width="${n==='more'?3.7:1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[n]}"/></svg>`
all('[data-i]').forEach(e=>e.outerHTML=icon(e.dataset.i))
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const isolate=s=>'<bdi>'+esc(s)+'</bdi>'
const pad=n=>String(n).padStart(2,'0')
function fmt(n,ms=false){
 n=Math.max(0,+n||0)
 const v=ms?Math.round(n*1000):Math.floor(n)*1000
 return (v>=3600000||ms?pad(Math.floor(v/3600000))+':':'')+pad(Math.floor(v/60000)%60)+':'+pad(Math.floor(v/1000)%60)+(ms?'.'+String(v%1000).padStart(3,'0'):'')
}
const btn=(name,attr='',cls='light',ic='')=>`<button type="button" class="${cls}" ${attr}>${ic?icon(ic):''}${esc(name)}</button>`
const search=(id,ph)=>`<label class="search">${icon('search')}<input dir="auto" id="${id}" type="search" placeholder="${ph}" aria-label="${ph}"></label>`
const media=$('media'),reader=$('readerBody'),modal=$('modal'),popup=$('popup')
const pref=(k,v)=>{
 const key='listenote.'+(user.id==='admin'?'':user.id+'.')+k
 try{if(v===undefined)return localStorage.getItem(key);localStorage.setItem(key,v)}catch{}
}
let lesson=null,library=[],ready=false,asr=false,view='',tab='text',cur=0,blind=false,mode=pref('mode')||'all',rate=Number(pref('rate'))||1,follow=true,selectedWord=0,notifyTimer,raf,routeId=0,libFilter='active',favFilter='stars',drafts={},lastSaved=0
const endpoint=id=>'/api/items/'+id
const isAdmin=user.role==='admin'&&user.id==='admin'
let sharedFilter='active',catalogVersion='',checkingVisibility=false
function toast(t){clearTimeout(notifyTimer);$('toast').textContent=t;$('toast').hidden=false;notifyTimer=setTimeout(()=>$('toast').hidden=true,3300)}
const report=e=>toast(e.message||tr('Connection lost. Check your network and try again.'))
const manager=isAdmin?createManager({api,tr,esc,btn,icon,fmt,search,dialog,toast,report,onChanged(){ready=false}}):null
function showError(e){if(modal.open&&$('err'))$('err').textContent=e.message;else report(e)}
function dialog(title,html,label,action){
 popup.hidden=true;media.pause()
 modal.innerHTML=`<div class="dialogtop"><h2>${esc(title)}</h2>${btn('',`aria-label="${tr('Close')}" data-close`,'icon','close')}</div><div class="body">${html}<p id="err" class="error" role="alert"></p></div><div class="dialogbottom">${btn(label?tr('Cancel'):tr('Close'),'data-close')}${label?btn(label,'id="confirm"','primary'):''}</div>`
 modal.oncancel=null;modal.showModal()
 all('[data-close]',modal).forEach(b=>b.onclick=()=>modal.close())
 if(label)$('confirm').onclick=async function(){
    this.disabled=true;$('err').textContent=''
    try{await action(this)}catch(e){showError(e)}finally{this.disabled=false}
 }
}
function menu(target,items){
 popup.style.right='auto'
 popup.innerHTML=items.map(([label,fn,ic,cls])=>btn(label,target.id==='speed'?'dir="ltr"':'',cls||'',ic)).join('')
 popup.hidden=false
 const r=target.getBoundingClientRect(),size=popup.getBoundingClientRect()
 const start=document.documentElement.dir==='rtl'?r.left:r.right-size.width
 popup.style.left=Math.max(8,Math.min(innerWidth-size.width-8,start))+'px'
 popup.style.top=(innerHeight-r.bottom>size.height+10?r.bottom+6:Math.max(6,r.top-size.height-6))+'px'
 all('button',popup).forEach((b,i)=>b.onclick=()=>{popup.hidden=true;Promise.resolve().then(items[i][1]).catch(report)})
}
document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target))popup.hidden=true})
window.addEventListener('resize',()=>popup.hidden=true)
window.addEventListener('scroll',()=>popup.hidden=true)
async function refresh(){
 const data=await api('/api/library');library=data.items;asr=data.asr;catalogVersion=data.version;ready=true
}
const recent=()=>library.filter(x=>!x.archived).sort((a,b)=>b.last-a.last)[0]?.id
const getIndex=t=>{
 let a=0,b=lesson.lines.length
 while(a+1<b){let m=(a+b)>>1;if(lesson.lines[m].start<=t+.001)a=m;else b=m}
 return a
}
let saveTimer,saves=Promise.resolve(),pending={}
function save(obj,now=false){
 if(!lesson)return
 Object.assign(lesson.state,obj);Object.assign(pending,obj)
 clearTimeout(saveTimer);if(now)flush();else saveTimer=setTimeout(flush,450)
}
function flush(){
 if(!lesson||!Object.keys(pending).length)return saves
 const id=lesson.id,delta=pending;pending={}
 saves=saves.then(()=>api(endpoint(id)+'/state','PATCH',delta,{keepalive:JSON.stringify(delta).length<14000})).catch(e=>{
   if(id.startsWith('shared-')&&e.status===404){if(lesson?.id===id&&view==='study')unavailable();return}
   if(lesson?.id===id)pending={...delta,...pending};report(e)
 })
 return saves
}
function remember(){
 if(!lesson||!Number.isFinite(media.duration))return
 const t=media.currentTime
 save({position:t,furthest:Math.max(lesson.state.furthest||0,t),complete:!!lesson.state.complete||media.ended},true)
 lastSaved=Date.now()
}
window.addEventListener('pagehide',()=>{if(!media.paused)remember();flush()})
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(!media.paused)remember();flush()}})
async function route(){
 const seq=++routeId
 popup.hidden=true
 if(modal.open)modal.close()
 media.pause();await flush()
 if(!ready||view)await refresh()
 if(seq!==routeId)return
 let [page,id,time]=location.hash.slice(1).split('/')
 if(page==='materials'&&!manager)page='library'
 if(!['library','shared','saved','study','materials'].includes(page))page='study'
 if(page==='study'){
   if(id?.startsWith('shared-')&&!library.some(o=>o.id===id))return unavailable()
   if(!library.some(o=>o.id===id))id=library.find(x=>x.id===pref('current')&&!x.archived)?.id||recent()
   if(!id)page='library'
 }
 view=page
 $('loading').hidden=true;$('study').hidden=view!=='study';$('browse').hidden=view==='study'
 const parent=['shared','materials'].includes(view)?'library':view
 all('nav a').forEach(a=>a.classList.toggle('active',a.dataset.key===parent))
 window.scrollTo(0,0)
 if(view==='materials')return manager.open()
 if(view!=='study')return browse()
 let data
 try{data=await api(endpoint(id))}
 catch(e){if(seq!==routeId)return;if(e.status===404&&id.startsWith('shared-'))return unavailable();throw e}
 if(seq!==routeId)return
 mount(data,time===undefined?null:+time)
}
function navigate(hash){if(location.hash===hash)route().catch(report);else location.hash=hash}
window.addEventListener('hashchange',()=>route().catch(report))
function unavailable(){
 ready=false
 if(lesson?.readOnly){
   clearTimeout(saveTimer);pending={};drafts={};lesson=null
   media.pause();media.onloadedmetadata=null;media.removeAttribute('src');media.removeAttribute('poster');media.load()
   $('backdrop').removeAttribute('src')
   for(const el of [reader,$('focus'),$('tools'),$('title'),$('meta')])el.replaceChildren()
 }
 $('study').hidden=true
 toast(tr('This lesson is no longer shared or has been removed.'))
 navigate('#shared')
}
// An open study player may already have buffered media. Recheck visibility
// on return to the tab and while it stays open, without remounting a valid lesson.
async function checkVisibility(){
 if(checkingVisibility||!ready||!view||view==='materials'||document.hidden)return
 checkingVisibility=true
 const seq=routeId
 try{
   const {version}=await api('/api/sharing')
   if(seq!==routeId||version===catalogVersion)return
   await refresh()
   if(seq!==routeId)return
   if(view!=='study')return browse($('query')?.value)
   if(!lesson)return
   const current=library.find(item=>item.id===lesson.id)
   if(lesson.readOnly&&(!current||lesson.revision!==current.revision))return unavailable()
   if(current&&current.shared!==lesson.shared){lesson.shared=current.shared;renderMeta(lesson)}
 }catch(e){if(seq===routeId)report(e)}
 finally{checkingVisibility=false}
}
document.addEventListener('visibilitychange',checkVisibility)
window.addEventListener('focus',checkVisibility)
setInterval(checkVisibility,8000)
function renderMeta(data){
 $('edit').hidden=$('more').hidden=!!data.readOnly
 $('meta').innerHTML=[data.by?`<span>${icon('person')}${isolate(localBy(data.by))}</span>`:'',`<span>${icon('clock')}${fmt(Math.round(data.duration))}</span>`,`<span>${icon('wave')}${tr('Segments · {n}',{n:data.lines.length})}</span>`,`<span class="tag">${esc(sourceLabel(data.source))}</span>`].filter(Boolean).join('<b class="dot"></b>')
 const label=data.readOnly?tr('Shared lesson'):data.shared?tr('Shared with everyone'):''
 const mark=document.createElement('span')
 mark.className='tag visibility'
 if(label){mark.textContent=label;$('meta').append(mark)}
}
function mount(data,at){
 lesson=data;pref('current',data.id);document.title=data.title+' · Listenote'
 const s=data.state;s.stars??=[];s.book??=[]
 blind=false;tab='text';drafts={};selectedWord=0
 const pos=at??((s.position||0)>=data.duration-.12?0:s.position||0)
 cur=getIndex(pos);$('title').textContent=data.title
 renderMeta(data)
 $('nLines').textContent=data.lines.length;$('nWords').textContent=data.words.length
 $('seek').max=data.duration;$('duration').textContent=fmt(Math.round(data.duration))
 $('backdrop').hidden=!data.poster
 const poster=endpoint(data.id)+'/poster'
 if(data.poster){$('backdrop').src=poster;media.poster=poster}else{media.removeAttribute('poster');$('backdrop').removeAttribute('src')}
 $('cover').querySelector('.waves').innerHTML=Array.from({length:31},(_,i)=>`<b style="height:${8+Math.abs(Math.sin(i*1.84))*Math.sin(i/31*3.14)*68}px;animation-delay:-${i*.11}s"></b>`).join('')
 media.onloadedmetadata=()=>{media.currentTime=pos;media.playbackRate=rate;timeline()}
 media.src=endpoint(data.id)+'/media';media.load();media.playbackRate=rate
 lastSaved=Date.now();modes();render();notice(data)
 if(at!==null){if(location.hash.split('/').length>2)history.replaceState(null,'','#study/'+data.id);media.currentTime=pos}
}
function notice(item){
 const el=$('notice')
 if(item.readOnly){el.hidden=true;el.replaceChildren();return}
 const msg=item.job?(item.job.status==='queued'?tr('Queued for transcription on the server'):tr('Transcribing English on the server · {n}%',{n:item.job.progress})):(tr(item.error)||'')
 el.hidden=!msg;if(!msg)return
 el.innerHTML=`<div class="spread noticeText"><span>${esc(msg)}</span>${btn(item.job?tr('Cancel transcription'):tr('Edit lesson'),'id="jobAction"','link')}</div>`
 $('jobAction').onclick=()=>{if(item.job)api(endpoint(item.id)+'/cancel','POST',{}).then(()=>route()).catch(report);else edit(item.id)}
}
function modes(){
 $('speed').textContent=(rate===1?'1.0':String(rate))+'×'
 all('[data-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.mode===mode);b.setAttribute('aria-pressed',String(b.dataset.mode===mode))})
}
const audioOnly=()=>!['mp4','m4v','webm','mov'].includes(lesson.ext)
function cover(){
 const hide=blind||tab==='dict'||audioOnly()
 $('cover').hidden=!hide;$('coverTitle').textContent=audioOnly()&&!blind&&tab!=='dict'?tr('Original audio'):tr('Focus on listening')
 $('hide').classList.toggle('active',blind);$('hide').innerHTML=icon(blind?'blind':'eye')+(blind?tr('Show'):tr('Audio only'))
 $('hide').hidden=tab!=='text'
}
function timeline(){
 let t=media.currentTime||0
 $('elapsed').textContent=fmt(media.ended?Math.round(t):t);$('seek').value=t
 $('seek').style.setProperty('--progress',Math.min(100,t/lesson.duration*100)+'%')
}
function choose(j,scroll=true){
 if(!lesson||!lesson.lines[j])return
 cur=j;selectedWord=0
 if(tab==='dict')drawDict()
 sync(scroll);focus()
}
function play(){media.play().catch(e=>{if(e.name!=='AbortError')toast(tr('Can’t play this format. Try MP4 (H.264 + AAC), WebM or MP3.'))})}
function jump(i,auto=true,scroll=false){
 if(i<0||i>=lesson.lines.length)return
 choose(i,scroll);media.currentTime=lesson.lines[i].start;timeline();if(auto)play()
}
function togglePlay(){
 if(media.paused){
   if(media.ended)jump(mode==='all'&&tab!=='dict'?0:cur)
   else play()
 }else media.pause()
}
function tick(){
 if(!lesson)return
 timeline()
 if(media.seeking||media.paused)return
 const t=media.currentTime,line=lesson.lines[cur]
 if(mode==='all'&&tab!=='dict'){
   const j=getIndex(t);if(cur!==j)choose(j,follow)
 }else if(t>=line.end-.012){
   if(mode!=='loop')media.pause()
   media.currentTime=line.start
 }
 if(Date.now()-lastSaved>5000)remember()
}
function frame(){tick();if(!media.paused)raf=requestAnimationFrame(frame)}
function running(){
 const n=media.paused?'play':'pause'
 $('play').innerHTML=icon(n);$('onvideo').innerHTML=icon(n);$('play').setAttribute('aria-label',media.paused?tr('Play'):tr('Pause'))
 $('screen').classList.toggle('playing',!media.paused)
 cancelAnimationFrame(raf);if(!media.paused)frame()
}
media.onplay=running;media.onpause=()=>{running();remember()}
media.ontimeupdate=tick
media.onended=()=>{if(mode==='loop')jump(cur);else if(mode==='once'||tab==='dict')jump(cur,false);else{remember();toast(tr('Finished! Revisit the phrases you saved.'))}}
media.onerror=()=>{if(lesson)toast(tr('Can’t load the media. Check the file or try another format.'))}
$('play').onclick=$('onvideo').onclick=togglePlay
$('prev').onclick=()=>jump(cur-1,true,true);$('next').onclick=()=>jump(cur+1,true,true)
$('mute').onclick=()=>{media.muted=!media.muted;$('mute').innerHTML=icon(media.muted?'muted':'volume')}
$('seek').oninput=e=>{media.currentTime=+e.target.value;choose(getIndex(media.currentTime),true);timeline()}
$('seek').onchange=remember
$('speed').onclick=e=>menu(e.currentTarget,[.5,.65,.75,.85,1,1.15,1.25,1.5,2].map(r=>[(r===1?'1.0':r)+'×',()=>{rate=r;media.playbackRate=r;pref('rate',r);modes()},null,r===rate?'active':'']))
$('expand').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else if($('screen').requestFullscreen)await $('screen').requestFullscreen();else if(!blind&&tab!=='dict')media.webkitEnterFullscreen();else toast(tr('Full screen is unavailable in this browser.'))}catch{toast(tr('Full screen is unavailable in this browser.'))}}
all('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;pref('mode',mode);modes();if(tab==='dict'&&mode==='all')switchTab('text')})
$('hide').onclick=()=>{blind=!blind;render()}
$('follow').onclick=()=>{follow=!follow;sync(follow)}
$('locate').onclick=()=>{if(tab!=='text')switchTab('text');sync(true)}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')popup.hidden=true
 if(modal.open||view!=='study'||!lesson||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('textarea,input,select,[contenteditable]'))return
 if(e.key===' '&&!e.target.matches('button,a')){e.preventDefault();togglePlay()}
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();jump(cur+(e.key==='ArrowLeft'?-1:1),true,true)}
 if(e.key.toLowerCase()==='r')jump(cur,true,true)
 if(e.key.toLowerCase()==='b')bookmark('stars',lesson.lines[cur].start)
})

const saveIcon=(saved,attr)=>btn('',`${attr} aria-pressed="${saved}" aria-label="${saved?tr('Remove from saved'):tr('Save')}" title="${saved?tr('Remove from saved'):tr('Save')}"`,'icon save'+(saved?' saved':''),'bookmark')
const timeButton=(t,i)=>btn(fmt(t),`data-play="${i}" title="${tr('Play from here')}"`,'time','play')
function bookmark(type,value){
 const list=new Set(lesson.state[type]);if(list.has(value))list.delete(value);else list.add(value)
 save({[type]:[...list]},true);toast(list.has(value)?tr('Added to Saved'):tr('Removed from Saved'))
 all('[data-save]').forEach(b=>{
   const w=b.dataset.save==='book',i=+b.dataset.n
   const yes=w?lesson.state.book.includes(lesson.words[i].term):lesson.state.stars.includes(lesson.lines[i].start)
   b.classList.toggle('saved',yes);b.setAttribute('aria-pressed',String(yes));b.title=yes?tr('Remove from saved'):tr('Save');b.setAttribute('aria-label',b.title)
 })
}
function sync(scroll){
 $('count').textContent=tr('{n} / {total}',{n:cur+1,total:lesson.lines.length})
 $('prev').disabled=cur===0;$('next').disabled=cur===lesson.lines.length-1
 $('follow').setAttribute('aria-pressed',String(follow))
 all('.active[data-line]',reader).forEach(e=>e.classList.remove('active'))
 const active=all('[data-line="'+cur+'"]',reader)
 active.forEach(e=>e.classList.add('active'))
 if(scroll&&active.length){
  const e=active[0],cr=reader.getBoundingClientRect(),r=e.getBoundingClientRect()
  if(r.top<cr.top+4||r.bottom>cr.bottom-4)reader.scrollTop+=r.top-cr.top-reader.clientHeight*.29
 }
}
function focus(){
 const target=$('focus'),here=lesson.lines[cur],near=lesson.words.filter(w=>getIndex(w.at)===cur)
 if(blind||tab==='dict'){
  target.innerHTML=`<div class="titleline"><h3>${icon('headphones')}${tr('Focus on listening')}</h3>${btn(tr('Replay segment'),'data-play="'+cur+'"','link','loop')}</div><p>${tr('Listen once, say the whole sentence aloud, then check the words you missed.')}</p>`;return
 }
 const context=lesson.lines.slice(0,cur+1).reverse().find(x=>x.note)
 const w=near[selectedWord]
 const caption=`<div class="titleline"><h3>${icon(w?'book':'headphones')}${w?tr('Words in this line'):tr('Listening tip')}</h3>${btn(tr('Replay segment'),'data-play="'+cur+'"','link','loop')}</div>`
 const chips=near.length>1?'<div class="flex wrap">'+near.map((x,j)=>btn(x.term,`data-chip="${j}"`,'chip'+(j===selectedWord?' active':''))).join('')+'</div>':w?`<strong dir="ltr" lang="en">${esc(w.term)}</strong>`:''
 target.innerHTML=caption+chips+`<p${w||context?.note?' dir="ltr" lang="en"':''}>${esc(w?w.meaning:context?.note||tr('Listen and repeat at each pause. Press R to replay this line.'))}</p>`+(w&&here.note?`<aside dir="ltr" lang="en">${esc(here.note)}</aside>`:'')
 all('[data-chip]',target).forEach(b=>b.onclick=()=>{selectedWord=+b.dataset.chip;focus()})
}
function wordsView(query=''){
 const q=query.trim().toLowerCase()
 reader.innerHTML=lesson.words.map(({term,meaning,at},i)=>{
   if(q&&!(term+' '+meaning).toLowerCase().includes(q))return ''
   const j=getIndex(at)
   return `<div class="word" data-line="${j}">${timeButton(at,j)}<button class="definition" data-play="${j}" lang="en" dir="ltr"><b>${esc(term)}</b>${esc(meaning)}</button>${saveIcon(lesson.state.book.includes(term),`data-save="book" data-n="${i}"`)}</div>`
 }).join('')||`<div class="empty">${icon('book')}${q||lesson.readOnly?tr('No matching words'):tr('No words yet. Add simple English definitions in Edit lesson.')}${lesson.readOnly?'':btn(tr('Edit vocabulary'),'data-editor','link','edit')}</div>`
 sync(false)
}
function drawDict(){
 const row=lesson.lines[cur]
 reader.innerHTML=`<div class="pane"><div class="spread"><b>${tr('Segment {n}',{n:cur+1})} · <bdi dir="ltr">${fmt(row.start)} – ${fmt(row.end)}</bdi></b>${btn(tr('Replay segment'),'data-play="'+cur+'"','link','loop')}</div>
 <p class="sub">${tr('Replay the line and type what you hear. Playback pauses at the end. Choose Repeat one to loop the line.')}</p>
 <textarea aria-label="${tr('Your dictation')}" autocomplete="off" lang="en" spellcheck="false" placeholder="${tr('Type what you hear…')}" id="draft">${esc(drafts[cur]||'')}</textarea><div class="flex">${btn(tr('Check answer'),'id="check"','primary','check')}${btn(tr('Next'),'id="continue"'+(cur+1===lesson.lines.length?' disabled':''),'light','next')}</div>
 <section id="answer" hidden class="answer"></section></div>`
 $('draft').oninput=e=>drafts[cur]=e.target.value
 $('continue').onclick=()=>jump(cur+1)
 $('check').onclick=()=>{
    const norm=s=>s.toLowerCase().replace(/’/g,"'").replace(/[^a-z0-9']/gi,'')
    const got=(drafts[cur]||'').split(/\s+/).map(norm).filter(Boolean).slice(0,800)
    const full=row.text.split(/\s+/),tokens=full.map(norm).filter(Boolean).slice(0,800)
    const matrix=Array.from({length:tokens.length+1},()=>new Uint16Array(got.length+1))
    for(let i=1;i<=tokens.length;i++)for(let j=1;j<=got.length;j++)matrix[i][j]=tokens[i-1]===got[j-1]?matrix[i-1][j-1]+1:Math.max(matrix[i-1][j],matrix[i][j-1])
    const matched=new Set();let i=tokens.length,j=got.length
    while(i&&j){if(tokens[i-1]===got[j-1]){matched.add(--i);j--}else if(matrix[i-1][j]>matrix[i][j-1])i--;else j--}
    let n=0
    $('answer').hidden=false
    $('answer').innerHTML=row.text?`<p class="sub">${tr('Words in order · {n} / {total} · Extra words · {extra}',{n:matched.size,total:tokens.length,extra:got.length-matched.size})}</p><div dir="ltr" lang="en">${full.map(s=>!norm(s)||matched.has(n++)?esc(s):'<mark>'+esc(s)+'</mark>').join(' ')}</div>`:`${tr('This line has no transcript yet.')} ${lesson.readOnly?'':btn(tr('Add captions'),'data-editor','link')}`
 }
}
function render(){
 cover()
 all('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-pressed',String(b.dataset.tab===tab))})
 $('tools').hidden=tab!=='words';$('follow').hidden=!['text','words'].includes(tab)
 reader.scrollTop=0
 if(tab==='text'){
  reader.innerHTML=lesson.lines.map(({start,text,topic,question},i)=>`${topic&&!blind?`<div class="chapter" dir="ltr" lang="en"><strong>${esc(topic)}</strong>${question?`<span lang="en">${esc(question)}</span>`:''}</div>`:''}
    <div class="line" data-line="${i}">${timeButton(start,i)}<button class="sentence" data-play="${i}"${!blind&&text?' lang="en" dir="ltr"':''}>${blind?`<span class="sub">${tr('Segment {n} · Play',{n:i+1})}</span>`:esc(text)||`<span class="sub">${tr('Free listening · Segment {n}',{n:i+1})}</span>`}</button>${saveIcon(lesson.state.stars.includes(start),`data-save="stars" data-n="${i}"`)}</div>`).join('')
 }else if(tab==='words'){
  $('tools').innerHTML=search('wordQ',tr('Search words or definitions'))
  $('wordQ').oninput=e=>wordsView(e.target.value);wordsView()
 }else if(tab==='dict')drawDict()
 else{
   reader.innerHTML=`<div class="pane"><div class="spread"><b>${tr('Lesson notes')}</b>${btn(tr('Insert timestamp'),'id="stamp"','link','clock')}</div><textarea dir="auto" maxlength="32000" id="notes" placeholder="${tr('Note sounds that run together, useful phrases or your own summary…')}" aria-label="${tr('Study notes')}">${esc(lesson.state.notes)}</textarea><p class="sub">${tr('Saved to your account automatically · Select a time below to replay')}</p><div id="anchors" class="flex wrap"></div></div>`
   const anchors=()=>{$('anchors').innerHTML=Array.from(new Set($('notes').value.match(/\[(?:\d+:)?\d+:\d\d\]/g)||[])).map(s=>btn(s,`data-time="${s.slice(1,-1).split(':').reduce((a,b)=>a*60+Number(b),0)}"`,'chip','play')).join('')}
   $('notes').oninput=()=>{save({notes:$('notes').value});anchors()}
   $('stamp').onclick=()=>{const n=$('notes');n.setRangeText('['+fmt(media.currentTime)+'] ',n.selectionStart,n.selectionEnd,'end');n.focus();n.oninput()}
   anchors()
 }
 sync(true);focus()
}
function switchTab(key){if(key!==tab){if(key==='dict'){media.pause();media.currentTime=lesson.lines[cur].start}tab=key;if(tab!=='text')blind=false;render()}}
// Refresh interface text in place. Mounting the lesson again would reset playback and drafts.
document.addEventListener('listenote-language',()=>{
 popup.hidden=true;$('toast').hidden=true
 if(view==='study'&&lesson){
   const query=$('wordQ')?.value,checked=tab==='dict'&&$('answer')&&!$('answer').hidden
   const top=reader.scrollTop
   renderMeta(lesson);notice(lesson);render()
   if(tab==='words'&&query){$('wordQ').value=query;wordsView(query)}
   if(checked)$('check').click()
   reader.scrollTop=top
   $('play').setAttribute('aria-label',media.paused?tr('Play'):tr('Pause'))
 }else if(view==='materials')manager.redraw()
 else if(view)browse($('query')?.value)
})
all('[data-tab]').forEach(b=>b.onclick=()=>switchTab(b.dataset.tab))
$('study').addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return
 if(b.hasAttribute('data-play'))jump(+b.dataset.play,true,false)
 if(b.hasAttribute('data-time')){const t=Math.min(+b.dataset.time,lesson.duration);choose(getIndex(t));media.currentTime=t;play()}
 if(b.hasAttribute('data-save')){const key=b.dataset.save;bookmark(key,key==='stars'?lesson.lines[+b.dataset.n].start:lesson.words[+b.dataset.n].term)}
 if(b.hasAttribute('data-editor')&&!lesson.readOnly)edit(lesson.id)
})
function status(x){
 if(x.job)return x.job.status==='queued'?tr('Queued'):tr('Transcribing · {n}%',{n:x.job.progress})
 if(x.error)return tr('Transcription incomplete')
 return sourceLabel(x.source)
}
function browse(query=''){
 const shared=view==='shared',isLib=view!=='saved'
 const count=library.filter(x=>!x.archived&&!x.readOnly).length
 const others=library.filter(x=>x.readOnly).length
 const filters=isLib?[['active',tr('All')],['playing',tr('In progress')],['done',tr('Finished')]]:[['stars',tr('Saved lines')],['book',tr('Saved words')]]
 if(view==='library')filters.push(['archive',tr('Archived')])
 const title=isLib?tr('Library'):tr('Saved')
 const hint=!isLib?tr('Revisit the lines and phrases you want to practice.'):shared?tr('You can practice listening and dictation, save items and take notes. Only the owner can edit a shared lesson.'):isAdmin?tr('Lessons in your library · {n}',{n:count}):tr('The admin can review lessons and share them with everyone. Only you can see your study records.')
 const section=(key,label,n)=>`<a href="#${key}" ${view===key?'aria-current="page"':''}>${label} <span>${n}</span></a>`
 document.title=(shared?tr('Shared with me'):title)+' · Listenote'
 $('browse').innerHTML=`<div class="title libraryTitle"><div><h1>${title}</h1><p class="sub">${hint}</p></div>
   ${isLib&&isAdmin?`<a class="manageBack light" href="#materials">${icon('library')}${tr('All accounts’ lessons')}</a>`:''}</div>
 ${isLib?`<div class="shelves">${section('library',tr('My lessons'),count)}${section('shared',tr('Shared with me'),others)}</div>`:''}
 <div class="collection">${filters.map(([k,t])=>btn(t,`data-filter="${k}"`,'filter')).join('')}${search('query',isLib?tr('Search titles or sources'):tr('Search saved items or lesson titles'))}</div><div id="results"></div>`
 $('query').value=query
 $('query').oninput=results
 all('[data-filter]').forEach(b=>b.onclick=()=>{
   if(shared)sharedFilter=b.dataset.filter
   else if(isLib)libFilter=b.dataset.filter
   else favFilter=b.dataset.filter
   results()
 })
 results()
}
function results(){
 const q=$('query').value.trim().toLowerCase(),isLib=view!=='saved',shared=view==='shared'
 const filter=shared?sharedFilter:isLib?libFilter:favFilter
 all('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===filter))
 const r=$('results');r.className=isLib?'grid':'card results'
 const visible=library.filter(o=>(!isLib||!!o.readOnly===shared)&&(filter==='archive'?o.archived:!o.archived))
 let html=''
 for(const x of visible){
    if(isLib){
     if(!(x.title+' '+localBy(x.by)).toLowerCase().includes(q)||filter==='playing'&&(!x.last||x.complete)||filter==='done'&&!x.complete)continue
     const pct=x.complete?100:Math.min(99,Math.round(100*x.furthest/x.duration))
     const poster=endpoint(x.id)+'/poster',url='#study/'+x.id
     html+=`<article class="tile card"><a href="${url}"><div class="thumb">${x.shared?`<b class="shareFlag">${x.readOnly?tr('Shared lesson'):tr('Shared')}</b>`:''}${x.poster?`<img class="blur" alt="" src="${poster}"><img alt="" loading="lazy" src="${poster}">`:icon('wave')}<span>${fmt(Math.round(x.duration))}</span></div><div class="info"><h3 dir="auto">${esc(x.title)}</h3><div class="sub">${x.by?isolate(localBy(x.by))+' · ':''}${tr('Segments · {n}  /  Words · {words}',{n:x.count,words:x.wordCount})}</div><div class="spread"><small>${esc(status(x))}</small><span class="percent">${pct===0?tr('Not started'):pct===100?tr('Finished'):tr('{n}% complete',{n:pct})}</span></div><div class="progress"><b style="width:${pct}%"></b></div></div></a>${x.readOnly?'':btn('',`aria-label="${tr('Lesson actions')}" data-manage="${x.id}"`,'icon','more')}</article>`
    }else{
     for(const [n,f] of x[filter].entries()){
       const item=filter==='book'?f.term+' '+f.meaning:f.text
       if(!(x.title+' '+item).toLowerCase().includes(q))continue
       const t=f.start??f.at
       html+=`<div class="result flex"><a class="time" href="#study/${x.id}/${t}">${icon('play')}${fmt(t)}</a><a dir="auto" href="#study/${x.id}/${t}">${filter==='book'?'<b>'+esc(f.term)+'</b> · '+esc(f.meaning):esc(f.text)||tr('Listen freely')}<small>${esc(x.title)}</small></a>${saveIcon(true,`data-remove="${x.id}" data-item="${n}"`)}</div>`
     }
    }
 }
 r.innerHTML=html||`<div class="empty">${icon(isLib?'folder':'bookmark')}${q?tr('No results found'):shared&&filter==='active'?tr('No lessons have been shared with you yet.'):isLib?filter==='active'?tr('Choose Import to add your first lesson.'):tr('No lessons here yet.'):tr('Select a bookmark beside a line or word to save it here.')}${view==='library'&&filter==='active'?btn(tr('Import'),'id="addHere"','primary','plus'):''}</div>`
 if($('addHere'))$('addHere').onclick=()=>importer()
 all('[data-manage]').forEach(b=>b.onclick=()=>actions(b,b.dataset.manage))
 all('[data-remove]').forEach(b=>b.onclick=async()=>{
  const x=library.find(o=>o.id===b.dataset.remove),f=x[filter][+b.dataset.item]
  const key=filter==='book'?'term':'start'
  try{await api(endpoint(x.id)+'/state','PATCH',{[filter]:x[filter].filter(a=>a[key]!==f[key]).map(a=>a[key])});await refresh();results();toast(tr('Removed from Saved'))}catch(e){report(e)}
 })
}

const sourceOf=t=>/-->|^\s*\[?\d+:\d\d/m.test(t)?'Imported captions':'Estimated timing'
const readFile=async f=>{if(f.size>8_000_000)throw Error(tr('Choose a text file smaller than 8 MB.'));return f.text()}
function getText(lines){
 return lines.map((l,i)=>`${i+1}\n${fmt(l.start,true).replace('.',',')} --> ${fmt(l.end,true).replace('.',',')}\n${l.text}`).join('\n\n')
}
const wordsText=words=>words.map(w=>`[${fmt(w.at,true)}] ${w.term} | ${w.meaning}`).join('\n')
async function download(id,srt){
 await flush()
 const d=await api(endpoint(id))
 const text=srt?getText(d.lines):[d.title,canonicalByline(d.by),'','1  English transcript',...d.lines.map(l=>(l.question?'Q   '+l.question+'\n':'')+`[${fmt(l.start,true)}]  ${l.text}`),'','2  Words & phrases in simple English',wordsText(d.words),'','3  Listening tips',...d.lines.filter(l=>l.note).map(l=>'['+fmt(l.start)+']  '+l.note),'',d.state.notes||''].join('\n')
 const obj=URL.createObjectURL(new Blob(['\uFEFF'+text],{type:'text/plain;charset=utf-8'}))
 const a=document.createElement('a');a.href=obj;a.download=d.title.replace(/[\\/:*?"<>|]/g,'_')+(srt?'.srt':'.txt');a.click();setTimeout(()=>URL.revokeObjectURL(obj),12000)
}
async function edit(id){
 if(library.find(x=>x.id===id)?.readOnly)return
 media.pause();await flush()
 const d=await api(endpoint(id))
 const plain=getText(d.lines),voc=wordsText(d.words)
 dialog(tr('Edit lesson'),`${d.shared?`<p class="sharingWarning">${tr('Editing, retranscribing or archiving this lesson stops sharing. The admin will need to share it again.')}</p>`:''}<label>${tr('Lesson title')}<input dir="auto" id="edName" maxlength="200"></label><label>${tr('Speaker or source')}<input dir="auto" id="edBy" maxlength="120" placeholder="${tr('e.g. Melissa Rad · TED')}"></label>
 <div class="spread"><b>${tr('Captions and segments')}</b>${btn(tr('Import captions'),'id="edSubPick"','link','folder')}<input id="edSubFile" type="file" hidden accept=".txt,.srt,.vtt"></div>
 <textarea id="edLines" rows="7" aria-label="${tr('Edit captions')}" placeholder="${tr('Paste SRT, VTT, timed TXT or an English transcript')}"></textarea>
 <small>${tr('Adjust the start and end times to change the segments. Untimed text uses estimated timings.')}${d.job?tr('Saving new captions cancels the current transcription.'):''}</small>
 <div class="spread"><b>${tr('Simple English definitions')}</b>${btn(tr('Suggest words'),'id="suggest"','link','book')}</div>
 <textarea id="edVoc" aria-label="${tr('Edit vocabulary')}" rows="5" placeholder="${tr('One per line, for example')}&#10;at the helm | In charge of a group or project."></textarea><small>${tr('Enter one term | definition per line. Add a timestamp such as [00:15] at the start to set a replay point.')}</small>`,tr('Save changes'),async()=>{
  const title=$('edName').value.trim();if(!title)throw Error(tr('Enter a lesson title.'))
  const by=$('edBy').value
  const changes={title,by:by===localBy(d.by)?d.by:by}
  if($('edLines').value!==plain){
    const t=$('edLines').value
    const lines=parseText(t,d.duration)
    if(!lines.length)throw Error(tr('Keep at least one caption.'))
    if(lines.length===d.lines.length)lines.forEach((l,i)=>{for(const k of ['topic','question','note'])if(d.lines[i][k])l[k]=d.lines[i][k]})
    changes.lines=lines;changes.source=sourceOf(t)==='Estimated timing'?'Estimated timing':'Manually reviewed'
  }
  if($('edVoc').value!==voc)changes.words=parseWords($('edVoc').value,changes.lines||d.lines)
  if(changes.lines&&!d.words.length&&!changes.words)changes.words=suggestWords(changes.lines)
  await api(endpoint(id),'PUT',changes);modal.close();await route();toast(tr('Changes saved'))
 })
 $('edName').value=d.title;$('edBy').value=localBy(d.by)||'';$('edLines').value=plain;$('edVoc').value=voc
 $('edSubPick').onclick=()=>$('edSubFile').click()
 $('edSubFile').onchange=async e=>{try{const f=e.target.files[0];if(!f)return;const t=await readFile(f);$('edLines').value=t;if(/Words\s*&\s*phrases in simple English/i.test(t))$('edVoc').value=wordsText(parseWords(t,parseText(t,d.duration)))}catch(e){showError(e)}}
 $('suggest').onclick=()=>{try{
   const lines=$('edLines').value===plain?d.lines:parseText($('edLines').value,d.duration)
   const list=parseWords($('edVoc').value,lines)
   const added=suggestWords(lines).filter(w=>!list.some(y=>y.term.toLowerCase()===w.term.toLowerCase()))
   $('edVoc').value=wordsText(list.concat(added));$('err').textContent=added.length?tr('Definitions added · {n}. Save to keep them.',{n:added.length}):tr('No new matches found.')
 }catch(e){showError(e)}}
}
function actions(b,id){
 const d=library.find(x=>x.id===id)
 if(!d||d.readOnly)return
 const items=[[tr('Edit lesson'),()=>edit(id),'edit'],[tr('Export study notes (TXT)'),()=>download(id,false),'download'],[tr('Export captions (SRT)'),()=>download(id,true),'download']]
 if(asr&&!d.job)items.push([tr('Transcribe again'),()=>dialog(tr('Transcribe this lesson again?'),`${d.shared?`<p class="sharingWarning">${tr('Editing, retranscribing or archiving this lesson stops sharing. The admin will need to share it again.')}</p>`:''}<p>${tr('New captions will replace the current segments. Notes and vocabulary will be kept, but bookmarks may point to different words. Export your study notes first.')}</p>`,tr('Start transcription'),async()=>{await api(endpoint(id)+'/recognize','POST',{});modal.close();await route()}),'wave'])
 if(d.job)items.push([tr('Cancel transcription'),async()=>{await api(endpoint(id)+'/cancel','POST',{});await route()},'close'])
 const archive=async()=>{
   media.pause();await flush()
   await api(endpoint(id),'PUT',{archived:!d.archived})
   if(modal.open)modal.close()
   libFilter='active';navigate('#library');toast(d.archived?tr('Restored'):tr('Moved to Archived'))
 }
 items.push([d.archived?tr('Restore to library'):tr('Archive lesson'),d.shared?()=>dialog(tr('Archive lesson'),`<p>${tr('Editing, retranscribing or archiving this lesson stops sharing. The admin will need to share it again.')}</p>`,tr('Archive lesson'),archive):archive,'folder'])
 if(d.archived&&id!=='melissa-rad')items.push([tr('Delete permanently'),()=>dialog(tr('Delete this lesson permanently?'),`<p>${tr('This permanently deletes “{name}” and its captions, notes and bookmarks from the server. The original file on your device will be kept.',{name:esc(d.title)})}</p>`,tr('Delete permanently'),async()=>{
   if(id===lesson?.id){media.pause();await flush();media.removeAttribute('src');media.load();lesson=null}
   await api(endpoint(id),'DELETE');modal.close();navigate('#library');toast(tr('Server copy deleted'))
 }),'trash','danger'])
 menu(b,items)
}
$('more').onclick=e=>actions(e.currentTarget,lesson.id)
$('edit').onclick=()=>edit(lesson.id).catch(report)
function inspectMedia(file){
 return new Promise((resolve,reject)=>{
  const v=document.createElement('video'),url=URL.createObjectURL(file)
  let ended=false,duration=0,timer=setTimeout(()=>finish(false),18000)
  function finish(ok){
    if(ended)return;ended=true;clearTimeout(timer)
    let poster=''
    if(ok&&v.videoWidth&&v.readyState>=2)try{
      const c=document.createElement('canvas'),q=Math.min(1,620/Math.max(v.videoWidth,v.videoHeight))
      c.width=Math.round(v.videoWidth*q);c.height=Math.round(v.videoHeight*q);c.getContext('2d').drawImage(v,0,0,c.width,c.height)
      poster=c.toDataURL('image/jpeg',.79)
    }catch{}
    v.removeAttribute('src');v.load();URL.revokeObjectURL(url)
    if(ok)resolve({duration,poster});else reject(Error(tr('Can’t read the duration. Try a browser-compatible MP4, WebM, MP3 or M4A.')))
  }
  v.muted=true;v.preload='auto';v.playsInline=true
  v.onloadedmetadata=()=>{duration=v.duration;if(!(duration>0&&isFinite(duration)))return finish(false)
    if(!v.videoWidth)return finish(true)
    clearTimeout(timer);timer=setTimeout(()=>finish(true),3500);v.currentTime=Math.min(duration*.15,2)
  }
  v.onseeked=()=>finish(true);v.onerror=()=>finish(false);v.src=url
 })
}
const ext=f=>f.name.split('.').pop().toLowerCase(),baseName=f=>f.name.replace(/\.[^.]+$/,'')
function importer(dropped=[]){
 let chosen=[],rows=[],busy=false
 dialog(tr('Import lesson files'),`${isAdmin?'':`<p class="sub">${tr('The admin can review lessons and share them with everyone. Only you can see your study records.')}</p>`}<button type="button" class="drop" id="drop">${icon('folder')}${tr('Choose or drop files here')}<span class="sub">${tr('Select lesson ZIPs, videos, audio or matching captions')}</span></button>
 <input type="file" id="picker" multiple hidden accept=".zip,.mp4,.m4v,.webm,.mov,.mp3,.wav,.ogg,.aac,.flac,.m4a,.txt,.srt,.vtt,.tsv">
 <div class="files" id="files"></div>
 <div id="single" hidden><label>${tr('Lesson title')}<input dir="auto" id="newName" maxlength="200"></label></div>
 <details id="extras" hidden><summary>${tr('Paste a transcript or add vocabulary')}</summary><div class="pane"><textarea aria-label="${tr('English transcript')}" id="manual" placeholder="${tr('SRT, VTT or timed text. Plain text uses estimated timings.')}"></textarea><textarea aria-label="${tr('Vocabulary')}" id="glossary" placeholder="${tr('One per line in the format term | simple English definition')}"></textarea></div></details>
 <div id="rawOptions"><label class="check"><input type="checkbox" id="asr" ${asr?'checked':'disabled'}><span>${asr?tr('Use Whisper on the server to transcribe English when captions are missing'):tr('Server transcription is unavailable. Add captions or practice in short segments.')}</span></label>
 <small>${tr('Match captions and TSV vocabulary to the media name, such as talk.mp4 and talk.en.srt. Without captions or transcription, segments last about 7 seconds. Limit 4 GB per file.')}</small></div>
 <small>${tr('Import $listenote packages without unzipping them. The media, English transcript and vocabulary will be uploaded to the server.')}</small>`,tr('Start import'),async button=>{
  if(!rows.length)throw Error(tr('Choose a lesson ZIP, video or audio file first.'))
  busy=true;modal.oncancel=e=>e.preventDefault();all('button,input,textarea',modal).forEach(b=>b.disabled=true)
  const ids=[]
  for(let k=0;k<rows.length;k++){
   const row=rows[k],el=$('file'+k)
   if(row.done){ids.push(row.done);continue}
   let pendingId
   try{
    if(row.file.size>4*1024**3)throw Error(tr('Over 4 GB. Split the recording into shorter files.'))
    button.textContent=tr('Importing {n} / {total}',{n:k+1,total:rows.length});el.textContent=row.pack?tr('Checking lesson package…'):tr('Checking file…')
    const packed=row.pack?await readCourse(row.file):null
    const file=packed?.media??row.file
    const {duration,poster}=await inspectMedia(file)
    let details
    if(packed){
     const {title,by,source,lines,words,duration:declared}=packed.lesson
     if(Math.abs(duration-declared)>Math.max(.5,declared*.001)||lines.at(-1).start>=duration)throw Error(tr('The timeline doesn’t match the recording. Create the package again.'))
     details={title,by,source:source||'Lesson package',lines,words,asr:false}
    }else{
     const title=rows.length===1?$('newName').value.trim():baseName(file)
     if(!title)throw Error(tr('Enter a lesson title.'))
     const sub=(rows.length===1?$('manual').value.trim():'')||(row.sub?await readFile(row.sub):'')
     const voc=(rows.length===1?$('glossary').value.trim():'')||(row.voc?await readFile(row.voc):'')
     const lines=parseText(sub,duration)
     const glossary=voc||(/Words\s*&\s*phrases in simple English/i.test(sub)?sub:'')
     const words=glossary?parseWords(glossary,lines):suggestWords(lines)
     details={title,by:'Uploaded file',source:lines.length?sourceOf(sub):'Free listening',asr:!lines.length&&$('asr').checked&&asr,lines,words}
    }
    el.textContent=tr('Uploading to your library…')
    const result=await api('/api/import','POST',undefined,{body:file,headers:{'X-Listenote':'1','X-Format':ext(file),'X-Duration':String(duration)}})
    pendingId=result.id
    await api(endpoint(pendingId),'PUT',{...details,poster})
    ids.push(pendingId);row.done=pendingId;pendingId=null;el.textContent=details.asr?tr('Queued for transcription on the server'):tr('Import complete');el.parentElement.classList.remove('problem')
   }catch(e){
     if(pendingId)await api(endpoint(pendingId),'DELETE').catch(()=>{})
     el.textContent=e.message;el.parentElement.classList.add('problem')
   }
  }
  busy=false;modal.oncancel=null;all('button,input,textarea',modal).forEach(b=>b.disabled=false);$('asr').disabled=!asr
  if(ids.length!==rows.length){button.textContent=tr('Retry failed imports');throw Error(tr('Check the messages above. Successful imports have been kept.'))}
  modal.close();libFilter='active';navigate(ids.length===1?'#study/'+ids[0]:'#library');toast(tr('Lessons imported · {n}',{n:ids.length}))
 })
 const box=$('drop'),picker=$('picker')
 function ingest(files){
   if(busy||!files.length)return
   for(const f of files)if(!chosen.some(item=>item.name===f.name&&item.size===f.size))chosen.push(f)
   const videos=chosen.filter(f=>/^(mp4|webm|m4v|mov|mp3|wav|m4a|flac|aac|ogg)$/.test(ext(f)))
   const texts=chosen.filter(f=>['srt','vtt','txt'].includes(ext(f)))
   const vocs=chosen.filter(f=>ext(f)==='tsv')
   const match=(f,list)=>list.find(t=>baseName(t).toLowerCase()===baseName(f).toLowerCase())||list.find(t=>baseName(t).toLowerCase().replace(/[._-]en(?:[-_](?:us|gb))?$/,'')===baseName(f).toLowerCase())||(videos.length===1&&list.length===1?list[0]:null)
   rows=chosen.filter(f=>videos.includes(f)||ext(f)==='zip').map(file=>{
    const pack=ext(file)==='zip'
    return {file,pack,sub:!pack&&match(file,texts),voc:!pack&&match(file,vocs),done:rows.find(r=>r.file===file)?.done}
   })
   $('files').innerHTML=rows.map(({file,sub,voc,pack,done},k)=>`<div class="file">${isolate(file.name)}<span id="file${k}">${done?tr('Imported'):pack?tr('Lesson package · Ready to study'):isolate(sub?.name||tr('No captions'))+(voc?' · '+isolate(voc.name):'')}</span></div>`).join('')
   const left=[...texts,...vocs].filter(f=>!rows.some(r=>r.sub===f||r.voc===f))
   $('err').textContent=!rows.length?tr('Choose a lesson ZIP, video or audio file.'):left.length?tr('Skipping unmatched files — {files}',{files:left.map(f=>f.name).join(', ')}):''
   $('rawOptions').hidden=!videos.length&&rows.length>0
   $('single').hidden=$('extras').hidden=rows.length!==1||rows[0].pack
   if(rows.length===1&&!rows[0].pack)$('newName').value=baseName(rows[0].file)
   $('confirm').textContent=rows.length?tr('Import ({n})',{n:rows.length}):tr('Start import')
 }
 box.onclick=()=>picker.click();picker.onchange=()=>{ingest([...picker.files]);picker.value=''}
 box.ondragover=e=>{e.preventDefault();box.classList.add('over')};box.ondragleave=()=>box.classList.remove('over')
 box.ondrop=e=>{e.preventDefault();box.classList.remove('over');ingest([...e.dataTransfer.files])}
 ingest(dropped)
}
$('add').onclick=()=>importer()
window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()})
window.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();if(!modal.open)importer([...e.dataTransfer.files])}})
$('help').onclick=()=>dialog(tr('Using Listenote'),`<h3>${tr('Start with a lesson')}</h3><p>${tr('Attach your videos in Codex and ask “$listenote Make listening lessons from these videos.” Drop the .listenote.zip files here without extracting them. Each includes a transcript and definitions.')}</p>
<a class="skillDownload" href="/downloads/Listenote-Skill.zip" download="Listenote-Skill.zip">${icon('download')}${tr('Download Listenote Skill')}</a>
<p>${tr('You can also upload a video with matching captions. If server transcription is available, generate an English transcript and correct it in Edit lesson.')}</p>
<h3>${tr('Listen, replay and write')}</h3><p>${tr('Click a time or sentence to jump there. Choose Repeat one to loop a segment. Audio only hides the text and video. Dictation helps you find missed words. Italic questions appear on screen only.')}</p>
<h3>${tr('Vocabulary and review')}</h3><p>${tr('New recordings use the built-in glossary. Add more words as needed. Bookmark lines or words and add timestamps to your notes.')}</p>
<h3>${tr('Keyboard shortcuts')}</h3><div class="keys"><span><kbd>${tr('Space')}</kbd> ${tr('Play / Pause')}</span><span><kbd>←</kbd> <kbd>→</kbd> ${tr('Change segment')}</span><span><kbd>R</kbd> ${tr('Replay')}</span><span><kbd>B</kbd> ${tr('Saved lines')}</span></div>
<p class="sub">${tr('Server status · {model}. Media and study records are stored on the server.',{model:asr?tr('Whisper available'):tr('Transcription unavailable')})}</p>`)
let polling=false
setInterval(async()=>{
 if(view==='materials'||polling||checkingVisibility||!ready||modal.open||!library.some(x=>x.job||x.pending))return
 polling=true
 try{
   const seq=routeId,version=catalogVersion
   await refresh()
   if(seq!==routeId)return
   if(view!=='study'){if($('results')){if(version!==catalogVersion)browse($('query')?.value);else results()}return}
   if(lesson?.readOnly&&!library.some(x=>x.id===lesson.id&&x.revision===lesson.revision))return unavailable()
   const item=library.find(x=>x.id===lesson?.id);if(!item)return
   if(lesson.job||lesson.pending){
     if(item.job){lesson.job=item.job;notice(item)}
     else{
       const d=await api(endpoint(item.id));if(lesson.id!==d.id)return
       Object.assign(lesson,{lines:d.lines,words:d.words,source:d.source,job:null,pending:false,error:d.error})
       $('nLines').textContent=d.lines.length;$('nWords').textContent=d.words.length
       renderMeta(lesson)
       cur=getIndex(media.currentTime);selectedWord=0;notice(d);if(tab!=='notes')render()
       toast(d.error?tr('No transcript yet. Add captions in Edit lesson.'):tr('Transcript and vocabulary updated'))
     }
   }
 }catch(e){report(e)}finally{polling=false}
},3000)
bindAccount({menu,dialog,showError,toast,esc,btn,manageMaterials:()=>navigate('#materials'),async beforeExit(){
 if(!media.paused){media.pause();remember()}await flush()
 if(Object.keys(pending).length)throw Error(tr('Some changes haven’t been saved. Check your connection and try again.'))
}})
route().catch(e=>{$('loading').hidden=false;$('loading').textContent=tr('Can’t open the lesson. Check your connection and refresh the page.');report(e)})

