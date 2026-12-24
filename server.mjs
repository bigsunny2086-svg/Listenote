// Local only. No external services, package installation or cloud account required.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {spawn} from 'node:child_process'
import {createAccounts} from './accounts.mjs'
import {createLibraries} from './library.mjs'
import {automaticLocale,locales} from './language.mjs'
const root=path.dirname(fileURLToPath(import.meta.url))
const port=Number(process.env.LISTENOTE_PORT || 3000)
if(!Number.isInteger(port)||port<1||port>65535)throw new Error('LISTENOTE_PORT must be an integer from 1 to 65535.')
const base=path.resolve(process.env.LISTENOTE_DATA||path.join(root,'data'))
fs.mkdirSync(base,{recursive:true})
const json=(p)=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''))
function save(p,v){
 const tmp=p+'.'+randomUUID()+'.tmp'
 try{fs.writeFileSync(tmp,JSON.stringify(v),{mode:0o600});fs.renameSync(tmp,p)}
 finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp)}
}
const staticFiles={'/':['index.html','text/html; charset=utf-8'],'/session.mjs':['session.mjs','text/javascript; charset=utf-8'],'/account.css':['account.css','text/css; charset=utf-8'],'/app.mjs':['app.mjs','text/javascript; charset=utf-8'],'/importer.mjs':['importer.mjs','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/logo.svg':['logo.svg','image/svg+xml']}
staticFiles['/headphones.svg']=['headphones.svg','image/svg+xml']
staticFiles['/i18n.mjs']=['i18n.mjs','text/javascript; charset=utf-8']
staticFiles['/language.css']=['language.css','text/css; charset=utf-8']
staticFiles['/manage.mjs']=['manage.mjs','text/javascript; charset=utf-8']
staticFiles['/manage.css']=['manage.css','text/css; charset=utf-8']
for(const code of locales)staticFiles['/locales/'+code+'.json']=['locales/'+code+'.json','application/json; charset=utf-8']
function fail(message,status=400){throw Object.assign(Error(message),{status})}
async function read(req,limit=12*1024*1024){
 let n=0,buf=[]
 for await(const c of req){n+=c.length;if(n>limit)fail('Text too large.',413);buf.push(c)}
 try{
   const data=JSON.parse(Buffer.concat(buf).toString('utf8'))
   if(!data||typeof data!=='object'||Array.isArray(data))throw Error()
   return data
 }catch{fail('Check the imported data.')}
}
function sendFile(req,res,p,type){
 if(!fs.existsSync(p))fail('File not found.',404)
 const size=fs.statSync(p).size
 let a=0,b=size-1
 res.setHeader('Content-Type',type);res.setHeader('Accept-Ranges','bytes')
 if(req.headers.range){
   const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range)
   if(m){if(!m[1])a=Math.max(0,size-Number(m[2]));else{a=Number(m[1]);if(m[2])b=Math.min(+m[2],size-1)}}
   if(!m||a>b||a>=size||!Number.isSafeInteger(a)){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
   res.statusCode=206;res.setHeader('Content-Range',`bytes ${a}-${b}/${size}`)
 }
 res.setHeader('Content-Length',b-a+1)
 if(req.method==='HEAD')return res.end()
 const f=fs.createReadStream(p,{start:a,end:b})
 f.on('error',()=>res.destroy());res.on('close',()=>f.destroy());f.pipe(res)
}

const deps={root,base,port,save,json,read,fail,sendFile}
const accounts=createAccounts(deps)
const libraries=createLibraries({...deps,directory:accounts.directory})
let ready=false
async function api(req,res){
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Cache-Control','no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
 const host=req.headers.host
 if(!['127.0.0.1:'+port,'localhost:'+port].includes(host))fail('Please use the site’s configured address.',403)
 const method=req.method,get=method==='GET'||method==='HEAD'
 if(!get&&(req.headers['x-listenote']!=='1'||(req.headers.origin&&req.headers.origin!=='http://'+host)))fail('Invalid request origin.',403)
 const uri=new URL(req.url,'http://'+host).pathname
 const respond=obj=>{res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(obj));return null}
 if(get&&uri==='/downloads/Listenote-Skill.zip'){
   res.setHeader('Content-Disposition','attachment; filename="Listenote-Skill.zip"')
   return sendFile(req,res,path.join(root,'public','downloads','Listenote-Skill.zip'),'application/zip')
 }
 if(get&&Object.hasOwn(staticFiles,uri)){
   const [file,type]=staticFiles[uri];return sendFile(req,res,path.join(root,'public',file),type)
 }
 if(!ready)fail('Starting up. Try again shortly.',503)
 if(get&&uri==='/api/language'){
   res.setHeader('Vary','Accept-Language')
   return respond(automaticLocale(req))
 }
 const ctx={get,uri,method,respond}
 const auth=await accounts.handle(req,res,ctx)
 if(auth)return libraries.handle(req,res,{...ctx,...auth})
}
const server=http.createServer((req,res)=>{api(req,res).catch(err=>{
 if(!err.status)console.error(err)
 if(!res.headersSent)res.writeHead(err.status||500,{'Content-Type':'application/json; charset=utf-8'})
 res.end(JSON.stringify({error:err.status?err.message:'Server file error. Please contact the admin.'}))
})})
server.requestTimeout=0
const url='http://127.0.0.1:'+port
function openSite(){
 if(process.argv.includes('--open')&&process.platform==='win32')spawn('explorer.exe',[url],{windowsHide:true,stdio:'ignore'}).unref()
}
server.on('error',async e=>{
 if(e.code==='EADDRINUSE'&&!process.argv.includes('--reset-admin')){
   try{if((await (await fetch(url+'/api/session',{signal:AbortSignal.timeout(2000)})).json()).name==='Listenote'){openSite();return}}catch{}
 }
 console.error('Unable to start. Check port',port,e.message);process.exitCode=1
})
server.listen(port,'127.0.0.1',async()=>{
 try{
   const users=await accounts.boot(process.argv.includes('--reset-admin'))
   libraries.boot(users)
   ready=true
   console.log('Listenote  '+url+'   Keep this window open. Press Ctrl+C to stop.')
   openSite()
 }catch(e){
   console.error('Startup failed',e.message)
   server.close();process.exitCode=1
 }
})
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{libraries.shutdown();process.exit(0)})
