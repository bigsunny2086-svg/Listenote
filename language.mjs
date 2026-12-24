// Local lookup only. The country affects presentation, never permissions.
import {isIP} from 'node:net'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'

export const locales=['en','zh-CN','zh-TW','ja','ko','es','fr','pt','ar']
const regions={
  en:'US GB IE AU NZ JM TT GH NG KE UG ZM ZW BW MT BS BB BZ FK GI GU IM JE GG BM KY MH VG VI',
  'zh-CN':'CN','zh-TW':'TW HK MO',ja:'JP',ko:'KR KP',
  es:'ES MX AR CL CO VE EC UY PY PE BO PA DO PR HN GT CR NI CU SV GQ',
  fr:'FR MC BF BJ CD CG CI GA GN ML NE SN TD TG RE GP MQ GF YT NC PF PM',
  pt:'PT BR AO CV GW MZ ST TL',
  ar:'SA AE BH EG IQ JO KW LB LY OM PS QA SD SY YE EH'
}
const countryLocales=new Map(Object.entries(regions).flatMap(([lang,list])=>list.split(' ').map(c=>[c,lang])))
const multi={
  CA:['en','fr'],BE:['fr','en'],CH:['fr','en'],SG:['en','zh-CN','zh-TW'],LU:['fr','en'],CM:['fr','en'],HT:['fr','en'],
  MA:['ar','fr'],TN:['ar','fr'],DZ:['ar','fr'],MR:['ar','fr'],TD:['fr','ar'],KM:['fr','ar'],DJ:['fr','ar'],SO:['ar','en']
}
function browserLanguage(header){
  const prefs=String(header||'').slice(0,2048).split(',').map(tag=>{
    const [name,weight]=tag.trim().toLowerCase().split(/\s*;\s*q=/)
    const q=weight===undefined?1:Number(weight)
    const base=name.split('-')[0]
    const traditional=/-hant\b/.test(name)||(!/-hans\b/.test(name)&&/-(tw|hk|mo)\b/.test(name))
    const lang=base==='zh'?(traditional?'zh-TW':'zh-CN'):base
    return {lang,q}
  })
  return prefs.filter(p=>p.q>0&&p.q<=1&&locales.includes(p.lang)).sort((a,b)=>b.q-a.q).map(p=>p.lang)
}
function addressBytes(ip){
  if(isIP(ip)===4)return Buffer.from(ip.split('.').map(Number))
  if(isIP(ip)!==6||ip.includes('%'))return null
  if(ip.includes('.')){
    const pos=ip.lastIndexOf(':')+1
    const v4=addressBytes(ip.slice(pos))
    if(!v4)return null
    ip=ip.slice(0,pos)+v4.readUInt16BE(0).toString(16)+':'+v4.readUInt16BE(2).toString(16)
  }
  const [a,b]=ip.split('::').map(x=>x?x.split(':'):[])
  const groups=b?[...a,...Array(8-a.length-b.length).fill('0'),...b]:a
  const bytes=Buffer.from(groups.map(x=>x.padStart(4,'0')).join(''),'hex')
  if(bytes.subarray(0,12).equals(Buffer.from('00000000000000000000ffff','hex')))return bytes.subarray(12)
  return bytes
}
const tables=new Map()
export function countryForIP(ip){
  const bytes=addressBytes(ip||'')
  if(!bytes)return null
  const width=bytes.length,v=width===4?4:6
  if(v===4){
    const [x,y,z]=bytes
    if([0,10,127].includes(x)||x>=224||x===172&&y>=16&&y<=31||x===169&&y===254||x===100&&y>=64&&y<=127||
      x===192&&(y===168||y===0&&[0,2].includes(z))||x===198&&([18,19].includes(y)||y===51&&z===100)||x===203&&y===0&&z===113)return null
  }else if((bytes[0]&224)!==32||bytes.readUInt32BE(0)===0x20010db8)return null
  const stride=width*2+2
  if(!tables.has(v)){
    try{
      const data=gunzipSync(readFileSync(new URL('./countries'+v+'.gz',import.meta.url)),{maxOutputLength:64*1024**2})
      if(!data.length||data.length%stride)throw Error()
      tables.set(v,data)
    }catch{
      console.warn('No usable local IPv'+v+' country table. Using language preferences.')
      tables.set(v,null)
    }
  }
  const data=tables.get(v)
  if(!data)return null
  let low=0,high=data.length/stride-1
  while(low<=high){
    const mid=(low+high)>>>1,at=mid*stride
    if(bytes.compare(data,at,at+width)<0)high=mid-1
    else if(bytes.compare(data,at+width,at+2*width)>0)low=mid+1
    else return data.toString('ascii',at+width*2,at+stride)
  }
  return null
}
export function automaticLocale(req){
  const headers=req.headers,peer=req.socket.remoteAddress
  const prefs=browserLanguage(headers['accept-language'])
  // A trusted proxy must replace these headers, never pass visitor-supplied values.
  const proxy=process.env.LISTENOTE_TRUST_PROXY==='1'&&['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer)
  const provided=proxy?String(headers['x-listenote-country']||'').toUpperCase():''
  const country=/^[A-Z]{2}$/.test(provided)?provided:countryForIP(proxy?headers['x-real-ip']:peer)
  const choices=multi[country]
  const locale=choices?(prefs.find(p=>choices.includes(p))||choices[0]):countryLocales.get(country)
  return {locale:locale||prefs[0]||'en',source:locale?'country':prefs.length?'browser':'default'}
}
