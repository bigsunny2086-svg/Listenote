// Run with Node.js 22+. The reader and validator are the same ones used on the site.
import fs from 'node:fs'
import path from 'node:path'
import {crc32} from 'node:zlib'
import {parseArgs} from 'node:util'
import {prepare,probe,stemOf,unique,needsEnglish} from './prepare.mjs'
import {cleanLesson,readCourse} from './importer.mjs'

function checkEnglish(value,field){
  if(value&&needsEnglish(value))throw Error('Use English only in '+field+'.')
}
function validate(lesson,allowEmpty){
  const {lines,words}=lesson
  for(const key of ['title','by','source'])checkEnglish(lesson[key],key)
  if(!lesson.source)throw Error('Include the source of the transcript in English.')
  const starts=new Set(lines.map(l=>l.start))
  for(let i=0;i<lines.length;i++){
    const l=lines[i]
    for(const key of ['text','topic','question','note'])checkEnglish(l[key],'segment '+(i+1)+' ('+key+')')
    if(i&&l.start<lines[i-1].end)throw Error('Overlapping times at segment '+(i+1)+'.')
    if(l.question&&!l.topic)throw Error('Place the on-screen question on a line with a chapter title.')
  }
  if(!words.length&&!allowEmpty)throw Error('Add simple English definitions. Use --allow-empty if no glossary is needed.')
  for(const [i,w] of words.entries()){
    for(const key of ['term','meaning'])checkEnglish(w[key],'vocabulary entry '+(i+1)+' ('+key+')')
    if(!starts.has(w.at))throw Error('Set the replay time for "'+w.term+'" to the start of its segment.')
    if(!/[a-z]/i.test(w.meaning))throw Error('Explain "'+w.term+'" in simple English.')
  }
}

// A learner may want the dictionary form or a phrase spanning two lines.
// Flag these for listening review instead of rejecting valid teaching choices.
function reviewTerms({words,lines}){
  const normalize=s=>' '+s.normalize('NFKC').toLowerCase().replace(/['’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '
  const speech=new Map(lines.map(l=>[l.start,normalize(l.text)]))
  const review=words.filter(w=>!speech.get(w.at).includes(normalize(w.term)))
  if(review.length)console.error('Check word forms, phrases across segments and replay times for these entries.',
    JSON.stringify(review.map(w=>[w.at,w.term])))
}

// Streaming ZIP_STORED, fixed filenames and DOS date, no local paths or extra entries.
async function writeArchive(out,manifest,file,name,size){
  const fd=fs.openSync(out,'wx')
  let position=0
  function write(buffer,offset=position){
    let done=0
    while(done<buffer.length){
      const n=fs.writeSync(fd,buffer,done,buffer.length-done,offset+done)
      if(!n)throw Error('Could not write the lesson package.')
      done+=n
    }
    position=Math.max(position,offset+done)
  }
  const entries=[]
  async function entry(filename,length,chunks){
    const start=position,header=Buffer.alloc(30+filename.length)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20,4)
    header.writeUInt16LE(33,12)
    header.writeUInt32LE(length,18)
    header.writeUInt32LE(length,22)
    header.writeUInt16LE(filename.length,26)
    header.write(filename,30,'ascii')
    write(header)
    let crc=0
    for await(const part of chunks){crc=crc32(part,crc);write(part)}
    if(position-start!==header.length+length)throw Error('The size of the media file changed. Please try again.')
    header.writeUInt32LE(crc,14)
    write(header,start)
    const record=Buffer.alloc(46+filename.length)
    record.writeUInt32LE(0x02014b50)
    record.writeUInt16LE(20,4)
    header.copy(record,6,4,30)
    record.writeUInt32LE(start,42)
    record.write(filename,46,'ascii')
    entries.push(record)
  }
  try{
    await entry('lesson.json',manifest.length,[manifest])
    await entry(name,size,fs.createReadStream(file,{highWaterMark:2*1024**2}))
    const offset=position
    for(const e of entries)write(e)
    const tail=Buffer.alloc(22)
    tail.writeUInt32LE(0x06054b50)
    tail.writeUInt16LE(entries.length,8)
    tail.writeUInt16LE(entries.length,10)
    tail.writeUInt32LE(position-offset,12)
    tail.writeUInt32LE(offset,16)
    write(tail)
  }catch(e){
    fs.closeSync(fd)
    fs.unlinkSync(out)
    throw e
  }
  fs.closeSync(fd)
}

async function verify(out,allowEmpty){
  const {lesson}=await readCourse(await fs.openAsBlob(out))
  validate(lesson,allowEmpty)
  console.log(JSON.stringify({verified:out,title:lesson.title,duration:lesson.duration,
    lines:lesson.lines.length,words:lesson.words.length,source:lesson.source}))
}
async function pack(draft,dir,allowEmpty){
  const data=JSON.parse(fs.readFileSync(draft,'utf8').replace(/^\uFEFF/,''))
  if(!path.isAbsolute(data.mediaPath))throw Error('Include the absolute path to the recording in the draft.')
  const media=data.mediaPath
  const {duration,ext,compatible}=probe(media)
  if(!compatible)throw Error('Run prepare to make a compatible media copy.')
  const lesson=cleanLesson(data.lesson,'media'+ext)
  if(Math.abs(duration-lesson.duration)>.01)throw Error('The recording and the draft have different durations.')
  validate(lesson,allowEmpty)
  reviewTerms(lesson)
  const json=Buffer.from(JSON.stringify(lesson))
  const size=fs.statSync(media).size
  if(json.length>8*1024**2||json.length+size+512>0xffffffff)throw Error('This package is too large. Split the recording into shorter lessons.')
  const name=path.basename(draft).replace(/(?:\.draft)?\.json$/i,'')
  const out=unique(dir,stemOf(needsEnglish(name)?lesson.title:name),'.listenote.zip')
  await writeArchive(out,json,media,lesson.media,size)
  try{await verify(out,allowEmpty)}
  catch(e){fs.unlinkSync(out);throw e}
}

const {values,positionals:[action,...files]}=parseArgs({allowPositionals:true,options:{
  work:{type:'string',default:'work/listenote'},out:{type:'string',default:'outputs'},
  asr:{type:'boolean'},estimate:{type:'boolean'},'allow-empty':{type:'boolean'},help:{type:'boolean',short:'h'}
}})
if(values.help||!['prepare','pack','verify'].includes(action)||!files.length){
  console.log('node lesson.mjs prepare MEDIA... [--work DIR] [--asr | --estimate]\nnode lesson.mjs pack DRAFT... [--out DIR] [--allow-empty]\nnode lesson.mjs verify PACKAGE... [--allow-empty]')
  if(!values.help)process.exitCode=1
}else{
  for(const f of files){
    try{
      const file=path.resolve(f)
      if(action==='prepare')prepare(file,values.work,values)
      if(action==='pack')await pack(file,values.out,values['allow-empty'])
      if(action==='verify')await verify(file,values['allow-empty'])
    }catch(e){console.error(f,'—',e.message);process.exitCode=1}
  }
}
