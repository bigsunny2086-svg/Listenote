import fs from 'node:fs'
import path from 'node:path'
import {randomBytes, randomUUID, scrypt, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

const derive=promisify(scrypt)
const options={N:32768,r:8,p:3,maxmem:64*1024*1024}
const random=()=>randomBytes(32).toString('base64url')
const lifetime=24*3600
const label=u=>u.username.toLowerCase()
const publicUser=({id,username,role,disabled,mustChange,created})=>({id,username,role,disabled,mustChange,created})
async function hash(password,salt=randomBytes(16).toString('hex')){
 const key=await derive(password,Buffer.from(salt,'hex'),64,options)
 return {salt,hash:key.toString('hex')}
}
async function matches(password,user){
 const candidate=await hash(password,user.salt)
 return timingSafeEqual(Buffer.from(candidate.hash,'hex'),Buffer.from(user.hash,'hex'))
}
export function createAccounts({base,port,save,json,read,fail}){
 const file=path.join(base,'accounts.json')
 const ticket=path.join(base,'admin-initial-password.txt')
 // Older versions wrote first-use credentials under a localized filename.
 const legacyTicket=path.join(base,'管理员初始密码.txt')
 const cookieName='listenote_'+port
 const sessions=new Map(), attempts=new Map()
 let users=[]
 const find=name=>users.find(u=>label(u)===name.toLowerCase())
 const store=list=>{save(file,{version:1,users:list});users=list}
 const revoke=id=>{for(const [key,s] of sessions)if(s.id===id)sessions.delete(key)}
 const replace=(old,changes)=>{
   if(!users.includes(old))fail('Account changed. Refresh the page and try again.',409)
   const updated={...old,...changes}
   store(users.map(u=>u===old?updated:u))
   revoke(old.id);attempts.delete(label(old))
   return updated
 }
 const checkPassword=p=>{
   if(typeof p!=='string'||p.trim().length===0||[...p].length<12||[...p].length>128)fail('Use 12 to 128 characters, including at least one non-space character.')
   return p
 }
 async function boot(reset=false){
   if(fs.existsSync(file)){
     const db=json(file)
     if(db.version!==1||!Array.isArray(db.users)||!db.users.some(u=>u.id==='admin'&&u.role==='admin')||
       db.users.some(u=>!/^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|admin)$/.test(u.id)))throw Error('Account data unavailable. Please contact the admin.')
     users=db.users
   }
   if(fs.existsSync(legacyTicket)){
     if(!fs.existsSync(ticket))fs.renameSync(legacyTicket,ticket)
     else fs.unlinkSync(legacyTicket)
   }
   const initial=process.env.LISTENOTE_ADMIN_PASSWORD
   delete process.env.LISTENOTE_ADMIN_PASSWORD
   if(!users.length||reset){
     const password=initial?checkPassword(initial):randomBytes(15).toString('base64url')
     const secret=await hash(password)
     const admin=users.find(u=>u.id==='admin')
     if(!initial){
       const content='Listenote · First admin sign-in\r\n\r\nUsername    admin\r\nTemporary password    '+password+'\r\n\r\nKeep this password private. Listenote deletes this file after you change it.\r\n'
       fs.writeFileSync(ticket,'\uFEFF'+content,{encoding:'utf8',mode:0o600})
     }else if(fs.existsSync(ticket))fs.unlinkSync(ticket)
     if(admin)replace(admin,{...secret,mustChange:true,disabled:false})
     else store([{id:'admin',username:'admin',role:'admin',disabled:false,mustChange:true,created:Date.now(),...secret}])
   }
   if(!users.find(u=>u.id==='admin').mustChange&&fs.existsSync(ticket))fs.unlinkSync(ticket)
   if(fs.existsSync(ticket))console.log('The temporary admin password is in',ticket)
   return users.map(publicUser)
 }
 function token(req){
   const pair=(req.headers.cookie||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(cookieName+'='))
   return pair?.slice(cookieName.length+1)
 }
 function lookup(key){
   const s=sessions.get(key)
   if(!s||s.expires<=Date.now()){sessions.delete(key);return null}
   return users.find(u=>u.id===s.id&&!u.disabled)||null
 }
 function issue(req,res,user){
   sessions.delete(token(req))
   const key=user?random():''
   if(user)sessions.set(key,{id:user.id,expires:Date.now()+lifetime*1000})
   res.setHeader('Set-Cookie',cookieName+'='+key+'; Path=/api; HttpOnly; SameSite=Strict; Max-Age='+(user?lifetime:0))
 }
 function throttle(name){
   const now=Date.now()
   for(const [n,x] of attempts)if(now>=x.until)attempts.delete(n)
   if(attempts.size>256)fail('Too many sign-in attempts. Try again later.',429)
   const row=attempts.get(name)||{n:0,until:now+60000}
   attempts.set(name,row)
   if(++row.n>8)fail('Too many attempts. Wait one minute and try again.',429)
 }
 async function handle(req,res,ctx){
   const {get,uri,method,respond}=ctx
   const key=token(req),user=lookup(key)
   const body=()=>read(req,8192)
   if(get&&uri==='/api/session')return respond({name:'Listenote',user:user?publicUser(user):null,initial:!!users.find(u=>u.id==='admin')?.mustChange&&fs.existsSync(ticket)})
   if(method==='POST'&&uri==='/api/login'){
      const {username,password}=await body()
      const name=typeof username==='string'?username.trim().toLowerCase().slice(0,64):''
      throttle(name)
      const account=find(name)
      const ok=await matches(typeof password==='string'?password:'',account||users[0])
      if(!ok||!account||account.disabled||!users.includes(account))fail('Incorrect username or password, or this account is disabled.',401)
      attempts.delete(name);issue(req,res,account)
      return respond({user:publicUser(account)})
   }
   const checkSession=()=>{
     if(!user||lookup(key)!==user)fail('Your session expired. Sign in again.',401)
     const expected=req.headers['x-listenote-user']
     if((!get||expected!==undefined)&&expected!==user.id)fail('The active account changed. Refresh the page.',403)
   }
   checkSession()
   if(method==='POST'&&uri==='/api/logout'){
     issue(req,res,null)
     return respond({ok:true})
   }
   if(method==='POST'&&uri==='/api/password'){
     const {currentPassword,newPassword}=await body()
     checkPassword(newPassword)
     throttle(label(user))
     if(typeof currentPassword!=='string'||!await matches(currentPassword,user))fail('Incorrect current password.')
     if(currentPassword===newPassword)fail('Choose a different password.')
     const secret=await hash(newPassword)
     checkSession()
     const updated=replace(user,{...secret,mustChange:false})
     issue(req,res,updated)
     if(user.id==='admin'&&fs.existsSync(ticket)){
       try{fs.unlinkSync(ticket)}catch{console.warn('The temporary password has expired. Remove this file manually',ticket)}
     }
     return respond({user:publicUser(updated)})
   }
   if(user.mustChange)fail('Set a new password before continuing.',403)
   if(uri==='/api/users'||uri.startsWith('/api/users/')){
     if(user.role!=='admin')fail('Only admins can manage accounts.',403)
     if(uri==='/api/users'&&get)return respond({users:users.map(publicUser)})
     if(uri==='/api/users'&&method==='POST'){
       const input=await body()
       const username=typeof input.username==='string'?input.username.trim():''
       if(!/^[\p{L}\p{N}][\p{L}\p{N}_.-]{1,31}$/u.test(username))fail('Use 2 to 32 characters. Start with a letter or number. Dots, hyphens and underscores are also allowed.')
       const secret=await hash(checkPassword(input.password))
       checkSession()
       if(find(username))fail('That username is taken.',409)
       const newUser={id:randomUUID(),username,role:'user',disabled:false,mustChange:true,created:Date.now(),...secret}
       store([...users,newUser])
       return respond({user:publicUser(newUser)})
     }
     if(method==='PATCH'){
       const target=users.find(u=>uri==='/api/users/'+u.id)
       if(!target)fail('Account not found.',404)
       if(target.role==='admin')fail('Use Change password for the admin. The admin cannot be disabled.',403)
       const input=await body()
       let changes
       if(typeof input.disabled==='boolean'&&Object.keys(input).length===1)changes={disabled:input.disabled}
       else if(typeof input.password==='string'&&Object.keys(input).length===1)changes={...await hash(checkPassword(input.password)),mustChange:true}
       else fail('Choose a password reset or an account status change.')
       checkSession()
       return respond({user:publicUser(replace(target,changes))})
     }
     fail('Unsupported action.',405)
   }
   return {user:publicUser(user),checkSession}
 }
 const sweep=setInterval(()=>{for(const [key,s] of sessions)if(s.expires<=Date.now())sessions.delete(key)},60000)
 sweep.unref()
 return {boot,handle,directory:()=>users.map(publicUser)}
}
