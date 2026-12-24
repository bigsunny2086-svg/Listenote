import {tr,initLanguage,forAccount} from './i18n.mjs'
const $=id=>document.getElementById(id)
const access=$('access'),gate=$('gate'),workspace=$('workspace')
$('skillHelp').onclick=()=>$('skillGuide').showModal()
export let user=null
let leaving=false,redrawSetup=null
const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('listenote-account'):null
function leave(){
 if(leaving)return
 leaving=true
 document.title='Listenote'
 if($('modal').open)$('modal').close()
 workspace.hidden=true;access.hidden=true
 $('media').pause()
 history.replaceState(null,'','/')
 location.reload()
}
function changed(){channel?.postMessage('account')}
if(channel)channel.onmessage=leave

export async function api(url,method='GET',body,opts={}){
 const headers={'X-Listenote':'1',...(user?{'X-Listenote-User':user.id}:{}),...(body?{'Content-Type':'application/json'}:{}),...opts.headers}
 const res=await fetch(url,{...opts,method,headers,body:body?JSON.stringify(body):opts.body})
 const result=await res.json()
 if(!res.ok){
   if(user&&(res.status===401||res.status===403&&['The active account changed. Refresh the page.','Set a new password before continuing.'].includes(result.error)))leave()
   throw Object.assign(Error(tr(result.error)||tr('Could not complete the action.')),{status:res.status})
 }
 return result
}

const eye=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.7"><path d="M2 12q10-16 20 0-10 16-20 0Z"/><circle cx="12" cy="12" r="3"/><path class="slash" d="M3 3l18 18"/></svg>`
function field(id,label,auto='new-password'){
 return `<div class="credential"><label for="${id}">${label}</label><div><input type="password" id="${id}" autocomplete="${auto}" required maxlength="256" spellcheck="false" placeholder="${tr('{label}',{label})}"><button type="button" aria-label="${tr('Show {label}',{label})}" data-reveal="${id}" aria-pressed="false">${eye}</button></div></div>`
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-reveal]')
 if(!b)return
 const f=$(b.dataset.reveal),visible=f.type==='password'
 f.type=visible?'text':'password'
 b.setAttribute('aria-pressed',String(visible))
 b.setAttribute('aria-label',visible?tr('Hide {label}',{label:f.labels[0].textContent}):tr('Show {label}',{label:f.labels[0].textContent}))
})
const newFields=()=>field('nextPassword',tr('New password'))+`<small class="passHint">${tr('Use 12 to 128 characters. Spaces are allowed.')}</small>`+field('repeatPassword',tr('Confirm new password'))
const usernameInput=()=>`<label class="username">${tr('Username')}<input id="username" dir="auto" autocomplete="username" placeholder="${tr('Enter your username')}" required maxlength="64" autocapitalize="none" spellcheck="false"></label>`
function checkNew(){
 const next=$('nextPassword').value
 if([...next].length<12||[...next].length>128||!next.trim())throw Error(tr('Use 12 to 128 characters for the new password.'))
 if(next!==$('repeatPassword').value)throw Error(tr('The passwords do not match.'))
 return next
}
function message(e){
 return e instanceof TypeError?tr('Can’t reach the server. Check your connection and try again.'):e.message
}
function gateForm(title,hint,inputs,action,foot,submit){
 document.title=title.includes('Listenote')?title:title+' · Listenote'
 $('boot').hidden=true;access.hidden=false
 gate.innerHTML=`<h1>${title}</h1><p class="sub" id="gateHint"></p>
 <form id="entryForm">${inputs}<p id="gateErr" role="alert" class="error"></p><button class="primary" type="submit">${action}</button></form>${foot}`
 $('gateHint').textContent=hint
 const form=$('entryForm')
 form.onsubmit=async ev=>{
   ev.preventDefault()
   const button=form.querySelector('[type=submit]')
   if(button.disabled)return
   $('gateErr').textContent=''
   button.disabled=true;button.textContent=tr('Please wait…')
   try{await submit()}catch(e){
     $('gateErr').textContent=message(e)
   }finally{button.disabled=false;button.textContent=action}
 }
}
async function logout(){
 await api('/api/logout','POST')
 user=null;changed();leave()
}
function accountCaption(){
 const name=user.username
 $('accountName').textContent=name
 $('avatar').textContent=Array.from(name)[0].toUpperCase()
 $('account').title=name+' · '+(user.role==='admin'?tr('Super admin'):tr('Learner'))
 $('account').setAttribute('aria-label',tr('Account menu · {name}',{name}))
}
async function enter(){
 redrawSetup=null
 await forAccount(user.id)
 accountCaption()
 await import('./app.mjs')
 gate.replaceChildren();access.hidden=true;$('boot').hidden=true;workspace.hidden=false
}
function login(initial){
 const foot=initial?`<p class="firstLogin">${tr('For the first admin sign-in, copy the temporary password from {file} in the site directory on the server.',{file:'<b dir="ltr">data/admin-initial-password.txt</b>'})}</p>`:
 `<details class="loginHelp"><summary>${tr('Need help signing in?')}</summary><p>${tr('Contact the site admin for an account or a password reset.')}</p></details>`
 gateForm(tr('Sign in to Listenote'),tr('Continue your English listening practice.'),usernameInput()+field('password',tr('Password'),'current-password'),tr('Sign in'),foot,async()=>{
   const username=$('username').value.trim(),password=$('password').value
   const result=await api('/api/login','POST',{username,password})
   user=result.user
   changed()
   if(user.mustChange)firstUse(password)
   else await enter()
 })
 if(initial)$('username').value='admin'
}
async function change(currentPassword){
 const newPassword=checkNew()
 user=(await api('/api/password','POST',{currentPassword,newPassword})).user
 changed()
}
function firstUse(temporary){
 redrawSetup=()=>firstUse(temporary)
 gateForm(tr('Set a new password'),tr('{name}, choose a new password before you start.',{name:user.username}),
   (temporary?'':field('temporary',tr('Temporary password'),'current-password'))+newFields(),tr('Save and continue'),`<button class="link" id="backLogin">${tr('Back to sign-in')}</button>`,async()=>{
     await change(temporary||$('temporary').value)
     temporary=null
     await enter()
   })
 $('backLogin').onclick=()=>logout().catch(e=>$('gateErr').textContent=message(e))
}
async function checkActive(){
 if(leaving||!user||document.hidden)return
 try{
   const current=(await api('/api/session')).user
   if(current?.id!==user?.id||current?.mustChange!==user?.mustChange)leave()
 }catch{}
}
async function start(){
 await initLanguage()
 const state=await api('/api/session')
 user=state.user
 document.addEventListener('listenote-language',()=>{
   if(user&&!redrawSetup){accountCaption();return}
   const values=Array.from(gate.querySelectorAll('input'),input=>[input.id,input.value])
   if(redrawSetup)redrawSetup()
   else login(state.initial)
   for(const [id,value] of values)if($(id))$(id).value=value
 })
 if(!user)login(state.initial)
 else if(user.mustChange)firstUse()
 else await enter()
 document.addEventListener('visibilitychange',checkActive)
 window.addEventListener('pageshow',e=>{if(e.persisted)checkActive()})
 setInterval(checkActive,30000)
}
start().catch(e=>{
 $('boot').hidden=false
 $('boot').textContent=message(e)+' '+tr('Refresh the page and try again.')
})

export function bindAccount({menu,dialog,showError,toast,esc,btn,beforeExit,manageMaterials}){
 const modal=$('modal')
 const isAdmin=user.role==='admin'
 const show=fn=>()=>Promise.resolve().then(fn).catch(showError)
 function form(title,html,submit,action,back=false){
   dialog(title,html,submit,action)
   modal.querySelector('.body').onkeydown=e=>{
     if(e.key==='Enter'&&e.target.matches('input')&&!e.isComposing){e.preventDefault();$('confirm').click()}
   }
   if(back){
     const cancel=modal.querySelector('.dialogbottom [data-close]')
     cancel.textContent=tr('Back to accounts');cancel.onclick=show(manage)
   }
   modal.querySelector('input')?.focus()
 }
 function editPassword(){
   form(tr('Change password'),field('previous',tr('Current password'),'current-password')+newFields(),tr('Save password'),async()=>{
     await change($('previous').value)
     modal.close();toast(tr('Password changed. Sign in again on other devices.'))
   })
 }
 async function finish(text){
   await manage()
   $('updateStatus').textContent=text
 }
 function editUser(target){
   const reset=!!target
   const intro=reset?`<p>${tr('Set a temporary password for {name}. They’ll be signed out and their study records will stay intact.',{name:'<b>'+esc(target.username)+'</b>'})}</p>`:
     usernameInput()+`<small class="passHint">${tr('Use 2 to 32 letters, numbers, dots, hyphens or underscores.')}</small>`
   form(reset?tr('Reset password'):tr('Add learner'),intro+field('temporary',tr('Temporary password'))+
     `<small class="passHint">${tr('Use 12 to 128 characters. Share this temporary password privately. The learner must change it at first sign-in.')}</small>`,
     reset?tr('Confirm reset'):tr('Create account'),async button=>{
       const password=$('temporary').value
       const username=reset?target.username:$('username').value.trim()
       button.disabled=true
       if(reset)await api('/api/users/'+target.id,'PATCH',{password})
       else await api('/api/users','POST',{username,password})
       await finish(reset?tr('Password reset for {name}.',{name:username}):tr('Created account for {name}.',{name:username}))
     },true)
 }
 function toggle(target){
   const next=!target.disabled
   form(next?tr('Disable account'):tr('Enable account'),`<p>${next?tr('Disable the account for {name}?',{name:'<b>'+esc(target.username)+'</b>'}):tr('Enable the account for {name}?',{name:'<b>'+esc(target.username)+'</b>'})} ${next?tr('They’ll be signed out. Their lessons and notes will be kept.'):tr('They can sign in and continue studying.')}</p>`,
     next?tr('Confirm disable'):tr('Confirm enable'),async()=>{
       await api('/api/users/'+target.id,'PATCH',{disabled:next})
       await finish(next?tr('Disabled the account for {name}.',{name:target.username}):tr('Enabled the account for {name}.',{name:target.username}))
     },true)
   if(next)$('confirm').classList.add('deactivate')
 }
 async function manage(){
   const {users}=await api('/api/users')
   const userRows=users.map((u,i)=>{
     const admin=u.role==='admin',status=u.disabled?tr('Disabled'):u.mustChange?tr('Reset due'):tr('Active')
     return `<div class="member"><div class="memberName"><b dir="auto">${esc(u.username)}</b><small>${admin?tr('Admin · You'):tr('Learner')}</small></div>
       <span class="state ${u.disabled?'off':u.mustChange?'pending':''}">${status}</span>
       <div class="memberActions">${admin?btn(tr('Change password'),'id="myPassword"','link'):
        btn(tr('Reset password'),'data-reset="'+i+'"','link')+btn(u.disabled?tr('Enable'):tr('Disable'),'data-toggle="'+i+'"',u.disabled?'link':'danger')}</div></div>`
   }).join('')
   dialog(tr('Manage accounts'),`<div class="spread"><p class="sub">${tr('Accounts · {n}',{n:users.length})}</p>${btn(tr('Add account'),'id="createUser"','primary','plus')}</div>
     <p id="updateStatus" role="status"></p><div class="members">${userRows}</div><small>${tr('Each learner has their own library, notes, saved items and progress.')}</small>`)
   $('createUser').onclick=()=>editUser()
   $('myPassword').onclick=editPassword
   for(const b of modal.querySelectorAll('[data-reset]'))b.onclick=()=>editUser(users[b.dataset.reset])
   for(const b of modal.querySelectorAll('[data-toggle]'))b.onclick=()=>toggle(users[b.dataset.toggle])
 }
 $('account').onclick=e=>{
   const actions=[]
   if(isAdmin)actions.push([tr('All accounts’ lessons'),manageMaterials,'library'],[tr('Manage accounts'),manage,'person'])
   actions.push([tr('Change password'),editPassword,'edit'],[tr('Sign out'),async()=>{await beforeExit();await logout()},'logout'])
   menu(e.currentTarget,actions)
   const mark=document.createElement('div')
   mark.className='userCaption';mark.textContent=user.username+' · '+(isAdmin?tr('Super admin'):tr('Learner'))
   $('popup').prepend(mark)
   const popup=$('popup'),r=e.currentTarget.getBoundingClientRect()
   const left=document.documentElement.dir==='rtl'?r.left:r.right-popup.offsetWidth
   popup.style.left=Math.max(8,Math.min(innerWidth-popup.offsetWidth-8,left))+'px'
 }
}

