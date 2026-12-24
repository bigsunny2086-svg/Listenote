import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'

// Only the owner's lesson holds the publication decision. The in-memory index
// is rebuilt on startup. No media, transcripts or study files are duplicated.
export function createSharing({directory,library,save,json,read,fail,sendFile,types,uuid,lessonId}){
 const publications=new Map(),streams=new Map()
 let version=randomUUID(),suspended=new Set()
 const revision=l=>String(l.revision??l.updated??l.created??0)
 const unavailable=()=>fail('This lesson is no longer shared or has been removed.',404)
 const isPublic=l=>l.shared===true&&uuid.test(l.shareId)&&!l.archived&&!l.pending
 function interrupt(key){
   for(const res of streams.get(key)||[])res.destroy()
   streams.delete(key)
 }
 function register(ownerId,id,l){
   if(!isPublic(l))return
   publications.set(l.shareId,{ownerId,id})
   version=randomUUID()
 }
 function withdraw(l){
   if(l.shareId&&publications.delete(l.shareId)){
     interrupt(l.shareId)
     version=randomUUID()
   }
 }
 function changed(l){
   l.shared=false
   l.revision=randomUUID()
 }
 // Consult current accounts, including those created or disabled after boot.
 function syncOwners(){
   const next=new Set(directory().filter(u=>u.disabled).map(u=>u.id))
   if(next.size!==suspended.size||[...next].some(id=>!suspended.has(id))){
     suspended=next
     version=randomUUID()
     for(const [key,{ownerId}] of publications)if(suspended.has(ownerId))interrupt(key)
   }
   return version
 }
 function content(l){
   const {title,by,created,updated,duration,ext,poster,source,lines,words}=l
   return {title,by,created,updated,duration,ext,poster:!!poster,source,lines,words}
 }
 function adminSummary(owner,id,l){
   const {lines,words,...details}=content(l)
   return {...details,id:owner.id+'~'+id,ownerId:owner.id,ownerName:owner.username,
     disabled:!!owner.disabled,archived:!!l.archived,pending:!!l.pending,
     revision:revision(l),shared:isPublic(l),count:lines.length,wordCount:words.length}
 }
 function fileResponse(req,res,lib,id,l,action){
   if(action==='media')return sendFile(req,res,lib.mediaFile(id,l.ext),types[l.ext])
   if(!l.poster)fail('File not found.',404)
   return sendFile(req,res,path.join(lib.mediaDir(id),'poster.jpg'),'image/jpeg')
 }
 async function manage(req,res,{user,uri,get,method,respond,checkSession}){
   if(user.role!=='admin'||user.id!=='admin')fail('Only the admin can change who can access this lesson.',403)
   if(uri==='/api/admin/materials'&&get){
     const items=[]
     for(const owner of directory()){
       const lib=library(owner)
       if(!fs.existsSync(lib.dir))continue
       for(const id of lib.getIds())items.push(adminSummary(owner,id,json(lib.meta(id))))
     }
     items.sort((a,b)=>b.created-a.created)
     return respond({items})
   }
   const match=/^\/api\/admin\/materials\/([^/~]+)~([^/~]+)(?:\/(media|poster))?$/.exec(uri)
   if(!match||!lessonId(match[2]))fail('Page not found.',404)
   const [,ownerId,id,action]=match
   if(!get&&(method!=='PATCH'||action))fail('Unsupported action',405)
   const input=get?null:await read(req,1024)
   checkSession()
   const owner=directory().find(u=>u.id===ownerId)
   if(!owner)fail('Account not found.',404)
   const lib=library(owner),file=lib.meta(id)
   if(!fs.existsSync(file))fail('This lesson has been removed.',404)
   const l=json(file)
   if(get){
     if(action)return fileResponse(req,res,lib,id,l,action)
     // This path never reads the owner's study.json.
     return respond({...adminSummary(owner,id,l),lines:l.lines,words:l.words})
   }
   if(typeof input.shared!=='boolean'||Object.keys(input).some(k=>!['shared','revision'].includes(k)))fail('Unsupported action',400)
   if(input.revision!==revision(l))fail('This lesson has changed. Refresh the page and review it again.',409)
   if(input.shared){
     if(owner.disabled)fail('Lessons from disabled accounts can’t be shared.',409)
     if(l.archived)fail('Restore this lesson from the archive first.',409)
     if(l.pending)fail('Wait for transcription to finish before sharing.',409)
     if(!fs.existsSync(lib.mediaFile(id,l.ext)))fail('File not found.',404)
     if(!uuid.test(l.shareId))l.shareId=randomUUID()
   }
   l.shared=input.shared
   l.revision=randomUUID()
   save(file,l)
   if(l.shared)register(owner.id,id,l)
   else withdraw(l)
   return respond({ok:true})
 }
 function findShared(viewer,key){
   const ref=publications.get(key)
   if(!ref||ref.ownerId===viewer.id||suspended.has(ref.ownerId))return null
   const lib=library({id:ref.ownerId}),file=lib.meta(ref.id)
   if(!fs.existsSync(file))return null
   const l=json(file)
   if(!isPublic(l)||l.shareId!==key)return null
   const studyPath=path.join(library(viewer).dir,'shared-study',key+'.json')
   const state=fs.existsSync(studyPath)?json(studyPath):{}
   const lesson={...content(l),id:'shared-'+key,readOnly:true,shared:true,archived:false,revision:revision(l)}
   return {lesson,state,studyPath,lib,id:ref.id}
 }
 function list(viewer,summarize){
   const items=[]
   for(const key of publications.keys()){
     const data=findShared(viewer,key)
     if(data)items.push(summarize(data.lesson,data.state,null))
   }
   return items
 }
 async function handleShared(req,res,{user,get,method,respond,checkSession},key,action,updateState){
   if(!uuid.test(key))return unavailable()
   const stateWrite=method==='PATCH'&&action==='state'
   if(!stateWrite&&(!get||!['media','poster',undefined].includes(action)))fail('Unsupported action',405)
   const input=stateWrite?await read(req):null
   checkSession()
   syncOwners()
   const data=findShared(user,key)
   if(!data)return unavailable()
   const {lesson,state,studyPath,lib,id}=data
   if(stateWrite){
     fs.mkdirSync(path.dirname(studyPath),{recursive:true})
     updateState(studyPath,state,lesson.duration,input)
     return respond({ok:true})
   }
   if(!action)return respond({...lesson,state,job:null})
   if(!streams.has(key))streams.set(key,new Set())
   const active=streams.get(key)
   active.add(res)
   res.on('close',()=>{
     active.delete(res)
     if(!active.size&&streams.get(key)===active)streams.delete(key)
   })
   return fileResponse(req,res,lib,id,lesson,action)
 }
 return {register,withdraw,changed,manage,syncOwners,list,handleShared}
}
