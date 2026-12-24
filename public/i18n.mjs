// Only translate registered interface strings. The lesson, account names,
// filenames and personal notes are never scanned or rewritten.
const names={en:'English','zh-CN':'简体中文','zh-TW':'繁體中文',ja:'日本語',ko:'한국어',es:'Español',fr:'Français',pt:'Português',ar:'العربية'}
const labels={en:'EN','zh-CN':'简中','zh-TW':'繁中',ja:'JA',ko:'KO',es:'ES',fr:'FR',pt:'PT',ar:'عربي'}
const cache=new Map(),bindings=[]
let messages={},auto='en',choice='auto',key='listenote.ui',changedAtLogin=false,revision=0
export let locale='en'
export function tr(text,params={}){
 if(text==='本地转写未完成。请检查模型及音轨，或导入英文字幕。')text='Server transcription failed. Check the audio track or import English captions.'
 const template=Object.hasOwn(messages,text)?messages[text]:text
 return typeof template==='string'?template.replace(/\{(\w+)\}/g,(s,k)=>Object.hasOwn(params,k)?params[k]:s):template
}
// Translate only recognized metadata labels, including those saved by earlier releases.
const sourceLabels=new Map([
  ['Auto transcript','Auto transcript'],['Lesson package','Lesson package'],
  ['Manually reviewed','Manually reviewed'],['Reviewed','Reviewed'],
  ['Imported captions','Imported captions'],['Estimated timing','Estimated timing'],
  ['Free listening','Free listening'],['Import captions','Imported captions'],
  ['自动转写','Auto transcript'],['精听课包','Lesson package'],['手动校对','Manually reviewed'],
  ['已校对','Reviewed'],['已导入字幕','Imported captions'],['导入字幕','Imported captions'],
  ['估算时间','Estimated timing'],['自由分段','Free listening']
])
export function sourceLabel(value){
 return sourceLabels.has(value)?tr(sourceLabels.get(value)):value
}
export function canonicalByline(name){
 return name==='本地导入'?'Uploaded file':name
}
export function localBy(name){
 return canonicalByline(name)==='Uploaded file'?tr('Uploaded file'):name
}
function readChoice(k){
 try{
  const saved=localStorage.getItem(k)
  if(saved==='auto'||Object.hasOwn(names,saved))return saved
 }catch{}
}
function storeChoice(){
 try{localStorage.setItem(key,choice)}catch{}
}
function bindStatic(){
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
 while(walker.nextNode()){
   const node=walker.currentNode,raw=node.nodeValue,s=raw.trim()
   if(Object.hasOwn(messages,s))bindings.push(()=>node.nodeValue=raw.replace(s,()=>tr(s)))
 }
 for(const a of ['aria-label','title','placeholder']){
   for(const el of document.querySelectorAll('['+a+']')){
     const s=el.getAttribute(a)
     if(Object.hasOwn(messages,s))bindings.push(()=>el.setAttribute(a,tr(s)))
   }
 }
}
function drawMenus(){
 for(const slot of document.querySelectorAll('.langPicker')){
   const select=slot.querySelector('select')
   const setting=tr('Interface language')
   slot.title=setting+' · '+(choice==='auto'?tr('Automatic')+' · ':'')+names[locale]
   select.setAttribute('aria-label',setting)
   select.replaceChildren(new Option(tr('Automatic')+' · '+names[auto],'auto'))
   for(const [code,name] of Object.entries(names)){
     const option=new Option(name,code)
     option.lang=code;option.dir=code==='ar'?'rtl':'ltr';select.append(option)
   }
   select.value=choice
   slot.querySelector('.langName').textContent=slot.closest('#access')?names[locale]:labels[locale]
 }
}
async function use(next,notify=true){
 const code=next==='auto'?auto:next,seq=++revision
 if(!cache.has(code)){
   const res=await fetch('/locales/'+code+'.json')
   if(!res.ok)throw Error('Missing language catalog')
   cache.set(code,await res.json())
 }
 if(seq!==revision)return false
 const different=code!==locale
 locale=code;messages=cache.get(code);choice=next
 if(!bindings.length)bindStatic()
 document.documentElement.lang=locale
 document.documentElement.dir=locale==='ar'?'rtl':'ltr'
 if(!document.getElementById('boot').hidden){
   document.title=tr('Listenote · English Listening')
   document.getElementById('boot').textContent=tr('Opening Listenote…')
 }
 for(const f of bindings)f()
 drawMenus()
 if(notify&&different)document.dispatchEvent(new CustomEvent('listenote-language'))
 return true
}
export async function initLanguage(){
 try{
   const {locale:lang}=await (await fetch('/api/language')).json()
   if(Object.hasOwn(names,lang))auto=lang
 }catch{}
 for(const slot of document.querySelectorAll('.langPicker')){
   slot.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9.4"/><ellipse cx="12" cy="12" rx="4.2" ry="9.4"/><path d="M3 12h18"/></svg><span class="langName" aria-hidden="true"></span><svg class="langArrow" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg><select></select>'
   const select=slot.querySelector('select')
   select.onchange=async()=>{
     try{
       if(await use(select.value)){
         if(key==='listenote.ui')changedAtLogin=true
         storeChoice()
       }
     }catch{
       drawMenus()
       const error=document.getElementById('gateErr')||document.getElementById('toast')
       if(error){error.textContent=tr('Couldn’t switch languages. Try again.');error.hidden=false}
     }
   }
 }
 try{await use(readChoice(key)||'auto',false)}catch{await use('en',false)}
}
export async function forAccount(id){
 key='listenote.ui.'+id
 const next=readChoice(key)
 if(changedAtLogin||!next)storeChoice()
 else if(next!==choice)await use(next,false)
}
