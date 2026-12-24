import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {randomUUID} from 'node:crypto'
import {spawn} from 'node:child_process'
import {pipeline} from 'node:stream/promises'
import {chunkLines, suggestWords} from './public/importer.mjs'
import {createSharing} from './sharing.mjs'

const sample='melissa-rad'
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const lessonId=id=>id===sample||uuid.test(id)
const types={mp4:'video/mp4',m4v:'video/mp4',webm:'video/webm',mov:'video/quicktime',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4',aac:'audio/aac',flac:'audio/flac'}
const str=(x,max=500)=>typeof x==='string'?x.trim().slice(0,max):''

export function createLibraries({root,base,save,json,read,fail,sendFile,directory}){
 const sharing=createSharing({directory,library,save,json,read,fail,sendFile,types,uuid,lessonId})
 const python=[process.env.LISTENOTE_PYTHON,path.join(root,'.venv','Scripts','python.exe'),path.join(root,'.venv','bin','python')].find(x=>x&&fs.existsSync(x))
 const hf=path.join(os.homedir(),'.cache','huggingface','hub','models--mobiuslabsgmbh--faster-whisper-large-v3-turbo','snapshots')
 const canASR=!!(python&&fs.existsSync(path.join(root,'transcribe.py'))&&(fs.existsSync(hf)||fs.existsSync(process.env.LISTENOTE_MODEL||'')))

 function cleanLines(lines,duration){
   if(!Array.isArray(lines)||!lines.length||lines.length>50000)fail('Provide valid listening segments.')
   let prev=-1
   const result=[]
   for(const row of lines){
     const start=Math.max(0,Number(row?.start)),end=Math.min(Number(row?.end),duration)
     if(start>=duration)continue
     if(!Number.isFinite(start+end)||end<=start||start<=prev)fail('Check the segment order and start and end times.')
     prev=start
     const obj={start,end,text:str(row.text,16000)}
     for(const key of ['question','topic','note'])if(row[key])obj[key]=str(row[key],2000)
     result.push(obj)
   }
   if(!result.length)fail('Captions fall outside the recording.')
   return result
 }
 function cleanWords(list,duration){
   if(!Array.isArray(list)||list.length>5000)fail('Check the format and size of the vocabulary list.')
   return list.map(w=>({at:Math.min(Math.max(0,+w?.at||0),duration),term:str(w?.term,240),meaning:str(w?.meaning,2500)})).filter(w=>w.term&&w.meaning)
 }

 // One CPU worker for the whole site. The metadata path identifies both the
 // account and lesson, including the sample whose ID is identical for everyone.
 const queue=[],jobs=new Map()
 let running=null,closing=false
 function enqueue(file,media){
   if(jobs.has(file))return
   jobs.set(file,{status:'queued',progress:0})
   queue.push({file,media})
   pump()
 }
 function pump(){
   if(closing||running||!queue.length)return
   const {file,media}=queue.shift()
   if(!fs.existsSync(file)){jobs.delete(file);return pump()}
   const job=jobs.get(file)
   job.status='running'
   const proc=spawn(python,['-I','-B',path.join(root,'transcribe.py'),media],{windowsHide:true,cwd:root,env:{...process.env,HF_HUB_OFFLINE:'1',PYTHONUTF8:'1'}})
   running={file,proc}
   let out='',error='',failed=false
   proc.stdout.setEncoding('utf8');proc.stderr.setEncoding('utf8')
   proc.stdout.on('data',chunk=>{out+=chunk;if(out.length>25_000_000){failed=true;proc.kill()}})
   proc.stderr.on('data',chunk=>{
     error=(error+chunk).slice(-1000)
     for(const m of chunk.matchAll(/PROGRESS\s+(\d+)/g))job.progress=Math.min(99,Number(m[1]))
   })
   proc.on('error',()=>{failed=true})
   proc.on('close',code=>{
     running=null
     try{
       if(closing||jobs.get(file)!==job||!fs.existsSync(file))return
       const current=json(file)
       try{
         if(code!==0||failed)throw Error('Transcription failed.')
         const lines=cleanLines(JSON.parse(out).lines,current.duration)
         if(!lines.some(x=>x.text))throw Error('No English speech detected.')
         const defaults=suggestWords(lines),prior=current.words||[]
         current.words=[...prior,...defaults.filter(w=>!prior.some(p=>p.term.toLowerCase()===w.term.toLowerCase()))]
         current.lines=lines;current.source='Auto transcript';current.updated=Date.now()
         delete current.pending;delete current.error
       }catch(err){
         current.error='Server transcription failed. Check the audio track or import English captions.'
         delete current.pending;console.error('[Whisper]',err.message,error)
       }
       saveContent(file,current)
     }catch(err){console.error('[Whisper]',err.message)}
     finally{
       if(jobs.get(file)===job)jobs.delete(file)
       pump()
     }
   })
 }
 function stop(file){
   const k=queue.findIndex(item=>item.file===file)
   if(k>=0)queue.splice(k,1)
   jobs.delete(file)
   if(running?.file===file)running.proc.kill()
 }
 function shutdown(){closing=true;running?.proc.kill()}
 function saveContent(file,l){
   // Only a reviewed version may remain public. Saving notes uses a different file.
   sharing.changed(l)
   save(file,l)
   sharing.withdraw(l)
 }
 function updateState(file,s,duration,post){
   const clamp=t=>Math.min(duration,Math.max(0,Number(t)||0))
   if('position'in post){s.position=clamp(post.position);s.furthest=Math.max(s.furthest||0,clamp(post.furthest));s.last=Date.now()}
   if('complete'in post)s.complete=!!post.complete
   if('notes'in post)s.notes=String(post.notes).slice(0,32000)
   if(Array.isArray(post.stars))s.stars=post.stars.filter(Number.isFinite).slice(0,50000)
   if(Array.isArray(post.book))s.book=post.book.map(t=>str(t,240)).slice(0,5000)
   save(file,s)
 }
 function ownLesson(l){
   const {shareId,...data}=l
   return {...data,shared:l.shared===true,readOnly:false}
 }
 function summarize(l,s,job){
   const {lines,words,...rest}=l,stars=new Set(s.stars||[]),book=new Set(s.book||[])
   return {...rest,count:lines.length,wordCount:words.length,position:s.position||0,furthest:s.furthest||0,last:s.last||0,complete:!!s.complete,job,
     stars:lines.filter(l=>stars.has(l.start)).map(({start,text})=>({start,text})),book:words.filter(w=>book.has(w.term))}
 }

 // A stable internal ID determines ownership. Changing a name or role never
 // grants access to the original administrator's existing on-disk library.
 function library(user){
   if(typeof user?.id!=='string'||(user.id!=='admin'&&!uuid.test(user.id)))fail('Account unavailable.',403)
   const dir=user.id==='admin'?base:path.join(base,'users',user.id)
   const location=(id,f)=>path.join(dir,id,f)
   const meta=id=>location(id,'lesson.json')
   const statefile=id=>location(id,'study.json')
   const state=id=>fs.existsSync(statefile(id))?json(statefile(id)):{}
   const mediaDir=id=>id===sample?path.join(root,'sample'):path.join(dir,id)
   const mediaFile=(id,ext)=>path.join(mediaDir(id),'media.'+ext)
   const getIds=()=>fs.readdirSync(dir).filter(id=>lessonId(id)&&fs.existsSync(meta(id)))
   const transcribe=(id,ext)=>enqueue(meta(id),mediaFile(id,ext))
   function seed(){
     // Empty installs need a writable account directory even without the optional demo.
     fs.mkdirSync(dir,{recursive:true})
     if(fs.existsSync(meta(sample)))return
     if(!['lesson.json','media.mp4','poster.jpg'].every(f=>fs.existsSync(path.join(root,'sample',f))))return
     const groups=json(path.join(root,'sample','lesson.json')),duration=149.86
     const lines=groups.flatMap(g=>g.lines.map(([start,text],i)=>({start,text,...(!i?{topic:g.name,question:g.question,note:g.note}:{})})))
     lines.forEach((line,i)=>line.end=lines[i+1]?.start??duration)
     const words=groups.flatMap(g=>g.words.map(([i,term,meaning])=>({at:g.lines[i][0],term,meaning})))
     fs.mkdirSync(path.join(dir,sample),{recursive:true})
     save(meta(sample),{id:sample,duration,ext:'mp4',title:'How I Became an AI Safety Expert',by:'Melissa Rad · TED',created:Date.now(),source:'Reviewed',lines,words,poster:true})
   }
   function info(id){
     return summarize(ownLesson(json(meta(id))),state(id),jobs.get(meta(id))||null)
   }
   return {dir,location,meta,statefile,state,mediaDir,mediaFile,getIds,transcribe,seed,info}
 }
 function boot(users){
   for(const user of users){
     const own=library(user)
     if(user.id==='admin')own.seed()
     if(!fs.existsSync(own.dir))continue
     for(const id of own.getIds()){
       const l=json(own.meta(id))
       sharing.register(user.id,id,l)
       if(canASR&&l.pending)own.transcribe(id,l.ext)
     }
   }
 }
 async function handle(req,res,ctx){
   const {uri,method,get,respond,user,checkSession}=ctx
   if(uri==='/api/admin/materials'||uri.startsWith('/api/admin/materials/'))return sharing.manage(req,res,ctx)
   if(get&&uri==='/api/sharing')return respond({version:sharing.syncOwners()})
   const {dir,location,meta,statefile,state,mediaDir,mediaFile,getIds,transcribe,seed,info}=library(user)
   seed()
   if(get&&uri==='/api/library'){
     const version=sharing.syncOwners()
     const items=[...getIds().map(info),...sharing.list(user,summarize)]
     return respond({name:'Listenote',asr:canASR,version,items:items.sort((a,b)=>(b.last||b.created)-(a.last||a.created))})
   }
   if(uri==='/api/import'&&method==='POST'){
     const ext=req.headers['x-format'],duration=Number(req.headers['x-duration']),size=Number(req.headers['content-length'])
     if(typeof ext!=='string'||!Object.hasOwn(types,ext)||!(duration>0&&duration<=24*3600)||!(size>0&&size<=4*1024**3))fail('Unsupported format, duration or file size.')
     const id=randomUUID(),folder=path.join(dir,id)
     fs.mkdirSync(folder)
     try{
       await pipeline(req,fs.createWriteStream(location(id,'media.'+ext),{flags:'wx'}))
       checkSession()
       save(location(id,'new.json'),{id,ext,duration,created:Date.now()})
     }catch(e){fs.rmSync(folder,{recursive:true,force:true});throw e}
     return respond({id})
   }
   const m=/^\/api\/items\/([^/]+)(?:\/(media|poster|state|recognize|cancel))?$/.exec(uri)
   if(m&&m[1].startsWith('shared-'))return sharing.handleShared(req,res,ctx,m[1].slice(7),m[2],updateState)
   if(!m||!lessonId(m[1]))fail('Page not found.',404)
   const [,id,action]=m
   const post=!get&&method!=='DELETE'?await read(req):{}
   checkSession()
   if(!post||typeof post!=='object'||Array.isArray(post))fail('Check the imported data.')
   if(['shared','shareId','ownerId','readOnly','revision'].some(k=>Object.hasOwn(post,k)))fail('Only the admin can change who can access this lesson.',403)
   const file=meta(id),exists=fs.existsSync(file)
   const initial=!exists&&fs.existsSync(location(id,'new.json'))
   if(!exists&&!initial)fail('This lesson has been removed.',404)
   const l=json(exists?file:location(id,'new.json'))
   if(method==='DELETE'&&!action){
     if(id===sample)fail('You can archive the sample lesson.')
     stop(file);sharing.withdraw(l);fs.rmSync(path.join(dir,id),{recursive:true,force:true});return respond({ok:true})
   }
   if(!exists&&(method!=='PUT'||action))fail('The import is still in progress.',409)
   if(get){
     if(action==='media')return sendFile(req,res,mediaFile(id,l.ext),types[l.ext])
     if(action==='poster')return sendFile(req,res,path.join(mediaDir(id),'poster.jpg'),'image/jpeg')
     if(!action)return respond({...ownLesson(l),state:state(id),job:jobs.get(file)||null})
   }
   if(method==='PATCH'&&action==='state'){
     updateState(statefile(id),state(id),l.duration,post)
     return respond({ok:true})
   }
   if(action==='cancel'&&method==='POST'){
     stop(file);delete l.pending;delete l.error;saveContent(file,l);return respond({ok:true})
   }
   if(action==='recognize'&&method==='POST'){
     if(!canASR)fail('Speech recognition is unavailable on this server.')
     l.pending=true;delete l.error;saveContent(file,l);transcribe(id,l.ext);return respond({ok:true})
   }
   if(method==='PUT'&&!action){
     if('title'in post||!exists){l.title=str(post.title,200);if(!l.title)fail('A lesson title is required.')}
     if('by'in post)l.by=str(post.by,120)
     if('archived'in post)l.archived=!!post.archived
     if('lines'in post||!exists){
       l.lines=post.lines?.length?cleanLines(post.lines,l.duration):chunkLines(l.duration)
       l.source=str(post.source,30)||'Free listening';delete l.pending;delete l.error
     }
     if('words'in post||!exists)l.words=cleanWords(post.words??suggestWords(l.lines),l.duration)
     if(!exists&&typeof post.poster==='string'&&post.poster.startsWith('data:image/jpeg;base64,')&&post.poster.length<500000){
       fs.writeFileSync(location(id,'poster.jpg'),Buffer.from(post.poster.split(',')[1],'base64'));l.poster=true
     }
     if('lines'in post)stop(file)
     if(post.asr&&canASR)l.pending=true
     l.updated=Date.now();saveContent(file,l)
     if(initial)fs.unlinkSync(location(id,'new.json'))
     if(l.pending)transcribe(id,l.ext)
     return respond(info(id))
   }
   fail('Unsupported action',405)
 }
 return {handle,boot,shutdown}
}
