import {localBy} from './i18n.mjs'
// Admin previews use their own read-only endpoints and never enter the study player.
export function createManager({api,tr,esc,btn,icon,fmt,search,dialog,toast,report,onChanged}){
 const $=id=>document.getElementById(id)
 const browse=$('browse'),modal=$('modal')
 const base='/api/admin/materials'
 const endpoint=row=>base+'/'+encodeURIComponent(row.id)
 const active=()=>location.hash==='#materials'
 const ownerName=row=>`<bdi>${esc(row.ownerName)}</bdi>`
 const byline=row=>localBy(row.by)
 const action=row=>row.shared?tr('Stop sharing'):tr('Share with everyone')
 const status=row=>row.shared?(row.disabled?'paused':'shared'):row.archived?'archived':'private'
 const states=()=>({all:tr('All statuses'),private:tr('Private'),shared:tr('Shared'),archived:tr('Archived'),paused:tr('Sharing paused')})
 const blocked=row=>row.shared?'':row.archived?tr('Restore this lesson from the archive first.'):row.pending?tr('Wait for transcription to finish before sharing.'):row.disabled?tr('Lessons from disabled accounts can’t be shared.'):''
 const refreshIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10a8.3 8.3 0 1 0-.8 6M20 4v6h-6"/></svg>'
 let rows=[],owner='',filter='all',query='',loading=false,error='',request=0,previewRequest=0

 async function open(){
   if(!active())return
   const seq=++request
   previewRequest++
   loading=true;error='';redraw()
   try{
     const data=await api(base)
     if(seq!==request||!active())return
     rows=data.items
     if(owner&&!rows.some(r=>r.ownerId===owner))owner=''
   }catch(e){
     if(seq!==request||!active())return
     error=e.message||tr('Could not complete the action.')
   }finally{
     if(seq===request&&active()){loading=false;redraw()}
   }
 }

 function redraw(){
   if(!active())return
   document.title=tr('All accounts’ lessons')+' · Listenote'
   const owners=new Map(rows.map(row=>[row.ownerId,row]))
   const ownerOptions=[...owners.values()].sort((a,b)=>a.ownerName.localeCompare(b.ownerName))
   browse.innerHTML=`<section class="manager">
     <div class="title"><div><h1>${tr('All accounts’ lessons')}</h1><p class="sub">${tr('Preview lessons from all accounts and choose which ones to share with everyone.')}</p></div>
       <a class="manageBack light" href="#library">${icon('library')}${tr('Back to library')}</a></div>
     <div class="card managePanel">
       <div class="manageFilters">
         ${search('manageQuery',tr('Search lessons or accounts'))}
         <select id="manageOwner" aria-label="${tr('Filter by account')}">
           <option value="">${tr('All accounts')}</option>
           ${ownerOptions.map(row=>`<option dir="auto" value="${esc(row.ownerId)}">${esc(row.ownerName)}${row.disabled?' · '+tr('Disabled'):''}</option>`).join('')}
         </select>
         <select id="manageFilter" aria-label="${tr('Sharing status')}">${Object.entries(states()).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
         <button type="button" class="plain" id="manageRefresh">${refreshIcon}${tr('Refresh')}</button>
       </div>
       <p id="manageCount" class="sub" role="status"></p>
       <div id="manageRows"></div>
     </div>
   </section>`
   const q=$('manageQuery'),o=$('manageOwner'),f=$('manageFilter'),refresh=$('manageRefresh')
   q.value=query;o.value=owner;f.value=filter
   q.oninput=()=>{query=q.value;results()}
   o.onchange=()=>{owner=o.value;results()}
   f.onchange=()=>{filter=f.value;results()}
   refresh.onclick=open
   refresh.disabled=loading
   $('manageRows').onclick=e=>{
     const button=e.target.closest('button[data-row]')
     if(!button||button.disabled||!active())return
     const row=rows[Number(button.dataset.row)]
     if(button.hasAttribute('data-preview'))preview(row,button)
     else{previewRequest++;confirmShare(row)}
   }
   results()
 }

 function results(){
   const list=$('manageRows'),count=$('manageCount')
   if(loading||error){
     count.textContent=error||tr('Loading your library…')
     count.classList.toggle('error',!!error)
     list.replaceChildren()
     return
   }
   const q=query.trim().toLowerCase(),labels=states()
   let n=0,shared=0,paused=false
   const html=rows.map((row,index)=>{
     const key=status(row)
     if(owner&&row.ownerId!==owner||filter!=='all'&&key!==filter)return ''
     if(q&&![row.title,row.ownerName,byline(row)].some(v=>v?.toLowerCase().includes(q)))return ''
     n++
     if(key==='shared')shared++
     if(key==='paused')paused=true
     const reason=blocked(row)
     const ref=`data-row="${index}" aria-describedby="manageTitle${index} manageUser${index}"`
     const thumb=row.poster?`<img src="${endpoint(row)}/poster" loading="lazy" alt="">`:icon('wave')
     return `<article class="manageRow">
       <div class="manageThumb">${thumb}<span dir="ltr">${fmt(Math.round(row.duration))}</span></div>
       <div class="manageInfo">
         <h3 dir="auto" id="manageTitle${index}">${esc(row.title)}</h3>
         <div class="manageDetails sub">
           <span id="manageUser${index}" title="${tr('Owner')}">${icon('person')}${ownerName(row)}${row.disabled?' · '+tr('Disabled'):''}</span>
           ${row.by?`<bdi>${esc(byline(row))}</bdi>`:''}
         </div>
         ${reason?`<small>${reason}</small>`:''}
       </div>
       <span class="manageBadge ${key}">${labels[key]}</span>
       <div class="manageActions">
         ${btn(tr('Preview'),ref+' data-preview','link','play')}
         ${btn(action(row),ref+(reason?' disabled':''),row.shared?'light':'manageShare')}
       </div>
     </article>`
   }).join('')
   count.textContent=tr('Lessons · {n} / Shared · {shared}',{n,shared})+(paused?' · '+tr('Sharing resumes when the owner’s account is reactivated.'):'')
   list.innerHTML=html||`<div class="empty">${icon('folder')}${rows.length?tr('No results found'):tr('No lessons here yet.')}</div>`
 }

 function summary(row){
   return `<div class="manageSummary"><h3 dir="auto">${esc(row.title)}</h3>
     <p class="sub">${tr('Owner')} · ${ownerName(row)} ${row.by?' · <bdi>'+esc(byline(row))+'</bdi>':''}</p></div>`
 }

 function confirmShare(row){
   if(!active()||blocked(row))return
   const enable=!row.shared
   const message=enable?tr('Anyone signed in can study this lesson. Notes, saved items and progress stay private.'):tr('Other users will lose access to this lesson. The original lesson and everyone’s study records will be kept.')
   dialog(enable?tr('Share this lesson?'):tr('Stop sharing this lesson?'),summary(row)+`<p>${message}</p>`,action(row),async button=>{
     try{
       await api(endpoint(row),'PATCH',{shared:enable,revision:row.revision})
     }catch(e){
       if(active())open()
       if(modal.open&&button.isConnected)throw e
       report(e)
       return
     }
     if(button.isConnected)modal.close()
     toast(enable?tr('This lesson is now available to everyone.'):tr('Sharing stopped.'))
     onChanged()
     if(active())await open()
   })
 }

 async function preview(row,button){
   const seq=++previewRequest
   button.disabled=true
   try{
     const details=await api(endpoint(row))
     if(seq!==previewRequest||!active()||!button.isConnected||modal.open)return
     showPreview({...row,...details})
   }catch(e){
     if(seq===previewRequest&&active())report(e)
   }finally{button.disabled=false}
 }

 function showPreview(row){
   const reason=blocked(row),tag=['mp4','m4v','webm','mov'].includes(row.ext)?'video':'audio'
   const poster=tag==='video'&&row.poster?`poster="${endpoint(row)}/poster"`:''
   const html=summary(row)+`<${tag} id="adminPreview" dir="ltr" controls playsinline preload="metadata" ${poster} aria-label="${tr('Play preview')}" src="${endpoint(row)}/media"></${tag}>
     ${reason?`<small>${reason}</small>`:''}
     <div class="previewTabs">${btn(tr('Transcript')+' · '+row.lines.length,'id="previewText"','plain')}${btn(tr('Words')+' · '+row.words.length,'id="previewWords"','plain')}</div>
     <div id="previewBody" tabindex="0"></div>`
   dialog(tr('Preview lesson'),html,reason?null:action(row),()=>{
     stop()
     modal.close()
     confirmShare(row)
   })
   const player=$('adminPreview'),body=$('previewBody'),text=$('previewText'),words=$('previewWords')
   function stop(){
     modal.removeEventListener('close',stop)
     window.removeEventListener('pagehide',stop)
     player.onerror=null
     player.pause()
     player.removeAttribute('src')
     player.load()
   }
   modal.addEventListener('close',stop)
   window.addEventListener('pagehide',stop)
   player.onerror=()=>{if(player.isConnected)$('err').textContent=tr('Can’t load the media. Check the file or try another format.')}
   if(!reason)modal.querySelector('.dialogbottom [data-close]').textContent=tr('Close')
   function render(wordsMode){
     text.setAttribute('aria-pressed',String(!wordsMode))
     words.setAttribute('aria-pressed',String(wordsMode))
     const entries=wordsMode?row.words:row.lines
     body.innerHTML=entries.map((entry,i)=>{
       if(!wordsMode&&!(entry.text||entry.question||entry.topic||entry.note))return ''
       const time=btn(fmt(wordsMode?entry.at:entry.start),`data-cue="${i}" title="${tr('Play from here')}"`,'time','play')
       const content=wordsMode?`<b>${esc(entry.term)}</b> ${esc(entry.meaning)}`:
         (entry.topic?`<b>${esc(entry.topic)}</b>`:'')+(entry.question?`<em>${esc(entry.question)}</em>`:'')+
         esc(entry.text)+(entry.note?`<small>${esc(entry.note)}</small>`:'')
       return `<div class="previewCue" dir="ltr">${time}<div lang="en">${content}</div></div>`
     }).join('')||`<p class="sub">${wordsMode?tr('No matching words'):tr('No transcript available for preview.')}</p>`
     body.scrollTop=0
     body.onclick=e=>{
       const cue=e.target.closest('button[data-cue]')
       if(!cue)return
       const entry=entries[Number(cue.dataset.cue)]
       player.currentTime=wordsMode?entry.at:entry.start
       player.play().catch(e=>{if(e.name!=='AbortError'&&player.isConnected&&modal.open)report(e)})
     }
   }
   text.onclick=()=>render(false)
   words.onclick=()=>render(true)
   render(false)
   modal.scrollTop=0
 }
 return {open,redraw}
}
