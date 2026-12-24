// Offline preparation. Paths are passed as arguments, never interpolated in a shell.
import fs from 'node:fs'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {parseText,parseWords,suggestWords} from './importer.mjs'

const root=path.dirname(fileURLToPath(import.meta.url))
const formats='mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi,asf,mpeg,mpegts,flv,ogg,mp3,wav,flac,aac,aiff,amr'
const inputFlags=['-protocol_whitelist','file,pipe','-format_whitelist',formats]
// Allow English punctuation, numbers, accented names and combining marks.
// Language and meaning still need to be checked when editing the draft.
export const needsEnglish=text=>/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]|[\u3000-\u303f\ufe30-\ufe4f\uff01-\uffef]/u.test(text)
function command(name) {
  return process.env[name.toUpperCase()] || name
}
function run(binary,args,show=false) {
  const res=spawnSync(binary,args,{encoding:'utf8',windowsHide:true,maxBuffer:48*1024**2,
    stdio:['ignore','pipe',show?'inherit':'pipe'],env:{...process.env,PYTHONUTF8:'1'}})
  if(res.error)throw res.error
  if(res.status!==0)throw Error(res.stderr?.trim()?.slice(-800)||'Processing failed. Check the messages above.')
  return res.stdout
}
export function probe(file) {
  const meta=JSON.parse(run(command('ffprobe'),['-v','error',...inputFlags,'-show_entries',
    'stream=codec_type,codec_name,pix_fmt,index:stream_disposition=attached_pic,default:format=duration,format_name','-of','json',file]))
  const duration=Number(meta.format.duration)
  if(!Number.isFinite(duration)||duration<=0||duration>86400)throw Error('The duration is missing or exceeds 24 hours.')
  const video=meta.streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic)
  const tracks=meta.streams.filter(s=>s.codec_type==='audio')
  const audio=tracks.find(s=>s.disposition?.default)||tracks[0]
  if(!audio)throw Error('The recording has no audio track.')
  const kind=meta.format.format_name.split(',')[0]
  const ext=path.extname(file).toLowerCase()
  const compatible=tracks.length===1&&(video?
    (kind==='mov'&&ext==='.mp4'&&video.codec_name==='h264'&&video.pix_fmt==='yuv420p'&&audio.codec_name==='aac'):
    (kind==='mov'&&ext==='.m4a'&&audio.codec_name==='aac')||(kind==='mp3'&&ext==='.mp3'))
  return {duration,video,audio,compatible,ext}
}
export function stemOf(name) {
  const s=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim()
  return (Array.from(s).slice(0,72).join('').replace(/[ .]+$/,'')||'Lesson').replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i,'_$1')
}
export function unique(dir,stem,suffix){
  fs.mkdirSync(dir,{recursive:true})
  let out=path.resolve(dir,stem+suffix)
  for(let n=2;fs.existsSync(out);n++)out=path.resolve(dir,stem+'-'+n+suffix)
  return out
}
function makePlayable(file,work,name) {
  const {compatible,video,audio}=probe(file)
  if(compatible&&fs.statSync(file).size<0xffffffff-8*1024**2-512)return file
  const out=unique(work,name,video?'.playable.mp4':'.playable.m4a')
  const v=video?['-map','0:'+video.index,'-c:v','libx264','-preset','veryfast','-crf','21',
    '-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2','-pix_fmt','yuv420p']:['-vn']
  console.error('Creating a playable copy',out)
  run(command('ffmpeg'),['-v','error','-nostdin','-n',...inputFlags,'-i',file,...v,
    '-map','0:'+audio.index,'-c:a','aac','-b:a','160k','-ac','2','-map_metadata','-1',
    '-map_chapters','-1','-movflags','+faststart',out],true)
  return out
}
function recognize(media){
  const python=process.env.LISTENOTE_PYTHON || (process.platform==='win32' ? 'python' : 'python3')
  return JSON.parse(run(python,['-I','-B',path.join(root,'transcribe.py'),media],true)).lines
}
function sibling(input,suffixes){
  const {dir,name}=path.parse(input)
  for(const suffix of suffixes){
    const file=path.join(dir,name+suffix)
    if(!fs.existsSync(file))continue
    if(fs.statSync(file).size>8*1024**2)throw Error('Captions or vocabulary exceed 8 MiB. Split the lesson first.')
    return fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim()
  }
  return ''
}
export function prepare(input,work,options){
  if(!fs.statSync(input).isFile())throw Error('Select a local audio or video file.')
  const stem=stemOf(path.parse(input).name)
  const mediaPath=makePlayable(input,work,stem)
  if(fs.statSync(mediaPath).size>=0xffffffff-8*1024**2-512)throw Error('Split this recording to keep the package under 4 GiB.')
  const {duration,ext}=probe(mediaPath)
  const subs=options.asr?'':sibling(input,['.en.srt','.en.vtt','.en-US.srt','.en-US.vtt','.en-GB.srt','.en-GB.vtt','.srt','.vtt','.en.txt','.txt'])
  const glossary=sibling(input,['.en.tsv','.tsv'])
  let lines,source,reference
  const timed=/-->|^\s*\[?\d+:\d\d/m.test(subs)
  if(subs&&(timed||options.estimate)){
    lines=parseText(subs,duration)
    source=timed?'Imported captions':'Estimated timing'
    const text=lines.map(l=>l.text).join(' ')
    if(!/[a-z]/i.test(text)||needsEnglish(text)){
      console.error('The captions appear to contain other languages. Transcribing the recording instead.')
      lines=null
    }
  }
  if(!lines?.length){
    source='Auto transcript'
    if(subs)reference=subs
    lines=recognize(mediaPath)
  }
  const words=glossary?parseWords(glossary,lines):/Words\s*&\s*phrases in simple English/i.test(subs)?parseWords(subs,lines):suggestWords(lines)
  const title=needsEnglish(stem)?'Listening Practice':stem
  const lesson={format:'listenote',version:1,media:'media'+ext,title,by:'',source,duration,lines,words}
  const out=unique(work,stem,'.draft.json')
  fs.writeFileSync(out,JSON.stringify({mediaPath,reference,lesson},null,2)+'\n',{flag:'wx'})
  console.log(JSON.stringify({draft:out,source,duration,lines:lines.length,suggestedWords:words.length}))
}
