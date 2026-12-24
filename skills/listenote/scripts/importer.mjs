// Listenote parsing helpers. Times are seconds. Render all returned text as plain text.
const clock = String.raw`(?:\d+:)?\d+:\d{1,2}(?:[.,]\d{1,3})?`
const range = new RegExp('^(' + clock + ')\\s*-->\\s*(' + clock + ')(?:\\s+.*)?$')
const point = new RegExp('^(?:\\[(' + clock + ')\\]|(' + clock + ')(?=\\s|$|[|\uFF1A]))(?:\\s*[-–—:\uFF1A|]\\s*|\\s*)')
const clockOnly = new RegExp('^' + clock + '$')
const glossary = /^\s*\u4E8C\s*Words\s*&\s*phrases in simple English\s*$/im
const handout = /^\s*\u4E00\s*\u82F1\u6587\u542C\u5199\u7A3F\s*$/m
const tips = /^\s*\u4E09\s*\u56DE\u542C\u63D0\u793A\s*$/m

function source(value) {
  const raw = String(value ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim()
  if (/[\u0000\uFFFD]/.test(raw)) throw new Error('Save the file as UTF-8 text and try again.')
  return raw
}
function seconds(value) {
  const units = value.replace(',', '.').split(':').map(Number)
  const time = units.reduce((sum, part) => sum * 60 + part, 0)
  if (!Number.isFinite(time) || units.slice(1).some(n => n >= 60)) {
    throw new Error('Use mm:ss or hh:mm:ss for timestamps.')
  }
  return time
}
function durationOf(n) {
  const total = Number(n)
  if (!Number.isFinite(total) || total <= 0) throw new Error('Cannot read the duration. Choose a playable audio or video file.')
  return total
}
function stamp(s) {
  const m = point.exec(s)
  return m ? {at: seconds(m[1] || m[2]), body: s.slice(m[0].length).trim()} : null
}
function plain(s) {
  const entities = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', lrm:'', rlm:''}
  return s.replace(/<(?:\/?[a-z][^<>\n]*|[0-9:.,]+)>/gi, '')
    .replace(/\{\\[^}]*\}/g, '')
    .replace(/&(amp|lt|gt|quot|apos|nbsp|lrm|rlm|#x[a-f0-9]+|#\d+);/gi, (whole, key) => {
      if (key[0] !== '#') return entities[key.toLowerCase()]
      const n = Number(key.replace(/^#x/i, '0x').replace(/^#/, ''))
      return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole
    }).replace(/\s+/g,' ').trim()
}
function tokens(s) {
  return String(s).normalize('NFKC').toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) || []
}
function key(s) { return tokens(s).join(' ') }

// Rolling WebVTT captions often repeat the previous line, briefly leaving it on
// screen by itself. Only compare nearby cues. Preserve deliberate SRT repeats.
function novelText(prev, cue, rolling) {
  const all = cue.rows.join(' ')
  if (!prev || cue.start > prev.end + .25) return all
  const prior = prev.rows.join(' ')
  const overlaps = cue.start < prev.end - .02
  if (!overlaps && !rolling && cue.rows.length < 2) return all
  const a = key(prior), first = key(cue.rows[0])
  if (!a || !first) return all
  if (a === key(all)) return ''
  if ((cue.rows.length > 1 || rolling) && (' ' + a).endsWith(' ' + first)) {
    return cue.rows.slice(1).join(' ')
  }
  const before = prior.split(' ').slice(-64).map(key)
  const after = all.split(' ')
  const limit = Math.min(before.length, after.length)
  for (let n = limit; n >= (overlaps || rolling ? 2 : 3); n--) {
    if (before.slice(-n).join(' ') === after.slice(0,n).map(key).join(' ')) {
      return after.slice(n).join(' ')
    }
  }
  return all
}
function captions(raw) {
  const rows = raw.split('\n')
  const vtt = /^WEBVTT(?:\s|$)/i.test(raw)
  const rolling = /<\d+:\d+:[\d.]+>/.test(raw)
  const cues = []
  let cue = null, skip = false
  for (let i=0; i<rows.length; i++) {
    const s = rows[i].trim()
    if (!s) { cue = null; skip = false; continue }
    if (vtt && !cue && /^(NOTE|STYLE|REGION)(?:\s|$)/.test(s)) skip = true
    if (skip) continue
    const m = range.exec(s)
    if (m) {
      const start = seconds(m[1]), end = seconds(m[2])
      if (end <= start) throw new Error('The end time on line ' + (i+1) + ' must be later than the start time.')
      cue = {start,end,rows:[]}
      cues.push(cue)
    } else if (s.includes('-->') && /^\d/.test(s)) {
      throw new Error('Check the subtitle timestamp on line ' + (i+1) + '.')
    } else if (cue) {
      if (/^\d+$/.test(s) && range.test(rows[i+1]?.trim() || '')) continue
      const part = plain(s)
      if (part) cue.rows.push(part)
    }
  }
  const result = []
  let prev = null
  for (const c of cues.sort((a,b) => a.start-b.start)) {
    if (!c.rows.length) continue
    const text = novelText(prev,c,rolling || (vtt && (prev?.rows.length > 1 || c.rows.length > 1 || c.end-c.start < .12)))
    if (text) result.push({start:c.start, end:c.end, text})
    else if (result.length) result.at(-1).end = Math.max(result.at(-1).end, c.end)
    prev = c
  }
  return result
}
function timedText(raw, sheet) {
  const result = []
  let current
  for (const row of raw.split('\n')) {
    const s = row.trim()
    const mark = stamp(s)
    if (mark) {
      current = {start: mark.at, text: plain(mark.body)}
      result.push(current)
    } else if (current && s && !sheet) {
      current.text = (current.text + ' ' + plain(s)).trim()
    }
  }
  return result.filter(c => c.text)
}
function tidy(cues, duration) {
  const lines = []
  for (const c of cues.sort((a,b) => a.start-b.start)) {
    if (c.start >= duration) continue
    const last = lines.at(-1)
    if (last?.start === c.start) {
      if (c.text !== last.text) last.text += ' ' + c.text
      if (c.end) last.end = Math.max(last.end || 0, Math.min(c.end,duration))
      continue
    }
    if (last) last.end = Math.min(c.start,last.end)
    lines.push({start:c.start, end:Math.min(c.end ?? duration,duration), text:c.text})
  }
  if (!lines.length) {
    throw new Error(cues.length ? 'All subtitles start after the media ends. Check that the files match.' : 'No valid subtitles found. Check the timestamps and text.')
  }
  return lines
}
// Text-only imports have no audio alignment. Estimate position by phrase length.
function estimated(raw,duration) {
  const pieces = []
  const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en',{granularity:'sentence'}) : null
  for (const row of raw.split('\n')) {
    const s = plain(row)
    if (!s) continue
    const sentences = segmenter ? [...segmenter.segment(s)].map(x=>x.segment.trim()) : s.split(/(?<=[.!?\u3002\uFF01\uFF1F])\s+/)
    for (const sentence of sentences) {
      const words = sentence.split(/\s+/)
      if (words.length <= 22) { pieces.push(sentence); continue }
      const count = Math.ceil(words.length / 18)
      for (let j=0; j<count; j++) {
        pieces.push(words.slice(Math.round(j*words.length/count),Math.round((j+1)*words.length/count)).join(' '))
      }
    }
  }
  if (!pieces.length) throw new Error('No readable text found. Check the file contents.')
  const weights = pieces.map(s => Math.max(1,(s.match(/\p{Script=Han}|[\p{Script=Latin}\p{N}'’]+/gu) || []).length))
  const total = weights.reduce((a,b)=>a+b,0)
  let used = 0
  return pieces.map((text,i)=>{
    const start = used/total*duration
    used += weights[i]
    return {start,end:used/total*duration,text}
  })
}
export function parseText(text,duration) {
  let raw = source(text)
  if (!raw) return []
  const total = durationOf(duration)
  const sheet = handout.test(raw)
  if (sheet) raw = raw.split(handout)[1].split(glossary)[0].split(tips)[0]
  if (/^WEBVTT(?:\s|$)/i.test(raw) || /-->/m.test(raw)) return tidy(captions(raw),total)
  if (sheet || raw.split('\n').some(row => point.test(row.trim()))) return tidy(timedText(raw,sheet),total)
  return estimated(raw,total)
}
export function chunkLines(duration) {
  const total = durationOf(duration)
  const count = Math.max(1, Math.round(total / 7))
  return Array.from({length:count},(_,i)=>({start:i/count*total,end:(i+1)/count*total,text:''}))
}

// Match whole words and allow expressions to span adjacent cues.
function matchTerms(lines, entries) {
  const index = new Map()
  for (const entry of entries) {
    for (const form of [entry.term,...(entry.aliases || [])]) {
      const parts = tokens(form)
      if (!parts.length) continue
      if (!index.has(parts[0])) index.set(parts[0],[])
      index.get(parts[0]).push({parts,entry})
    }
  }
  const stream = []
  let end = null
  for (const line of lines) {
    if (end != null && line.start > end + 1.5) stream.push(null)
    for (const word of tokens(line.text || '')) stream.push({word,at:line.start})
    end = line.end
  }
  const found = new Map()
  stream.forEach((token,i) => {
    if (!token) return
    const choices = index.get(token.word)
    if (!choices) return
    for (const {parts, entry} of choices) {
      if (!found.has(entry) && parts.every((word,j)=>stream[i+j]?.word===word)) found.set(entry,token.at)
    }
  })
  return found
}
function asTime(s) {
  if (clockOnly.test(s)) return seconds(s)
  if (/^\d+(?:\.\d+)?$/.test(s) && Number.isFinite(Number(s))) return Number(s)
  return null
}
export function parseWords(text,lines=[]) {
  const input = source(text)
  if (!input || (handout.test(input) && !glossary.test(input))) return []
  const sheet = glossary.test(input)
  const rows = (sheet ? input.split(glossary)[1].split(tips)[0] : input).split('\n')
  const pairs = []
  const seen = new Set()
  for (let i=0; i<rows.length; i++) {
    const s = rows[i].trim()
    if (!s || s.startsWith('#') || (sheet && !point.test(s))) continue
    const mark = stamp(s)
    let at = mark?.at ?? null
    const value = mark ? mark.body : s
    let fields = value.split(/\t+|\s*\|\s*/).map(s=>s.trim())
    if (fields.length >= 2 && /^(time|timestamp|start|at|\u65F6\u95F4|term|word|\u8BCD\u6C47|\u5355\u8BCD)$/i.test(fields[0]) &&
        fields.some(x=>/^(meaning|definition|explanation|\u91CA\u4E49|\u89E3\u91CA)$/i.test(x))) continue
    if (at == null && fields.length >= 3) {
      at = asTime(fields[0])
      if (at != null) fields.shift()
      else if ((at=asTime(fields.at(-1))) != null) fields.pop()
    }
    if (fields.length < 2) {
      const pair = value.match(/^(.+?)\s*(?:[:\uFF1A=]|\s[–—-]\s)\s*(.+)$/)
      if (pair) fields = pair.slice(1)
      else if (mark && rows[i+1]?.trim() && !point.test(rows[i+1].trim())) {
        fields = [value, rows[++i].trim()]
      }
    }
    const term = fields[0]?.trim(), meaning = fields.slice(1).join(' | ').trim()
    if (!term || !meaning) throw new Error('Glossary line ' + (i+1) + ' needs both a term and a definition. Use the format “term | English definition”.')
    const id = term.toLowerCase() + '\n' + meaning + '\n' + at
    if (seen.has(id)) continue
    seen.add(id)
    pairs.push({term,meaning,at})
  }
  const matches = matchTerms(lines, pairs.filter(x=>x.at == null))
  return pairs.map(p=>({...p,at:p.at ?? matches.get(p) ?? lines[0]?.start ?? 0}))
}

// A compact, offline phrase list. Use this only as a starting point for review.
const bank = [
  ["AIML", "AI means artificial intelligence. ML means machine learning, a way computers learn from examples.", "ai ml", "a i m l"],
  ["senior manager", "A person in charge of a team or a large part of a business.", "senior managers"],
  ["lead … efforts", "To guide the work people do together to reach a goal.", "leads efforts", "led efforts", "leading efforts", "lead the effort", "lead the efforts", "led the effort", "led the efforts", "lead a lot of our ai safety responsible ai efforts"],
  ["responsible AI", "The practice of making and using AI in safe and fair ways.", "responsible a i"],
  ["span", "To cover a period of time or a range of things.", "spans", "spanned", "spanning"],
  ["divided equal parts", "Split into pieces of the same size. People usually say divided into equal parts.", "divided into equal parts", "divide into equal parts"],
  ["experimentation", "Trying out ideas to see what happens."],
  ["policy-compliant", "Following the rules of a company or organization.", "compliant with policy"],
  ["stay up to date with", "To keep learning about the latest changes in something.", "stays up to date with", "staying up to date with", "stayed up to date with", "keep up to date with", "keeping up to date with"],
  ["cutting-edge research", "Studies that use or explore some of the newest ideas and methods."],
  ["run experiments", "To do tests to find out if an idea is right.", "run an experiment", "runs experiments", "ran experiments", "ran an experiment", "running experiments", "running an experiment"],
  ["analytics", "The study of data to find patterns and help people make decisions."],
  ["strategize", "To plan the steps you will take to reach a goal.", "strategizes", "strategizing", "strategized", "strategise", "strategising", "strategised"],
  ["mechanical engineering", "The study of how to design and build machines and how they work."],
  ["a PhD in atmospheric science", "An advanced degree earned by studying the air around Earth, including weather and climate.", "phd in atmospheric science", "a ph d in atmospheric science"],
  ["large-scale mathematical models", "Ways to use math to describe big systems, such as weather over a whole country.", "large scale mathematical model"],
  ["simulate", "To use a model or computer to copy how something works in real life.", "simulates", "simulated", "simulating"],
  ["physical dynamics", "How things move and change, such as how warm air rises."],
  ["come across", "To find or meet someone or something by chance.", "comes across", "came across", "coming across"],
  ["the perfect place for me to land", "A place or job that suits me very well.", "the perfect uh place for me to land", "the perfect place to land", "a perfect place to land"],
  ["high-impact / high-visibility", "High-impact work makes a big difference. High-visibility work gets a lot of attention.", "high impact and high visibility", "high impact", "high visibility"],
  ["across different domains", "In several areas of work or study.", "across domains", "across multiple domains"],
  ["the best of both worlds", "The good parts of two different situations at the same time.", "best of both worlds", "best of the both worlds"],
  ["with the advent of", "When something new first appears or starts to be used.", "the advent of"],
  ["generative models", "AI systems that learn from examples and can produce new text, images or sounds.", "generative model", "generative ai"],
  ["in the agentic sense", "Here it means that AI can choose steps and take action to reach a goal.", "agentic ai", "agentic models", "agentic systems"],
  ["without supervision", "With no one watching to make sure the work goes well.", "without any supervision", "without human supervision"],
  ["be aligned with", "To match or agree with a goal, idea or plan.", "aligned with", "are basically aligned", "is aligned with", "align with", "aligns with"],
  ["ship them in production", "To release software or models for real people to use.", "ship it in production", "ship them to production", "ship it to production", "ship to production"],
  ["interact with", "To communicate with someone or respond to what they do.", "interacts with", "interacted with", "interacting with"],
  ["conduct different tasks", "To do several kinds of work. People also say carry out different tasks.", "conduct tasks", "conducting tasks", "carry out different tasks"],
  ["at the end of the day", "A way to introduce what matters most after thinking about everything."],
  ["harness", "To take control of something powerful and put it to good use.", "harnesses", "harnessed", "harnessing"],
  ["leverage", "To use something you already have to get a better result.", "leverages", "leveraged", "leveraging"],
  ["further scientific discoveries", "To help scientists learn or discover more.", "further scientific discovery", "furthering scientific discoveries"],
  ["day-to-day life", "The usual things you do every day.", "day to day lives"],
  ["be at the helm", "To be in charge and decide what to do, like someone steering a ship.", "at the helm"],
  ["unless", "If something does not happen or is not true."],
  ["the fundamentals", "The basic ideas or skills you need to learn first.", "fundamentals"],
  ["fully grasp", "To understand something completely.", "fully grasps", "fully grasped", "fully grasping"],
  ["be capable of", "To have the skills or power needed to do something.", "capable of"],
  ["components", "The separate parts that make up a system.", "component"],
  ["architectures", "The ways the parts of a system are designed and put together.", "architecture"],
  ["fuel", "To give something the energy or support it needs to grow or continue.", "fuels", "fueled", "fuelled", "fueling", "fuelling"],
  ["figure out", "To find the answer by thinking about a problem.", "figured out", "figuring out", "figures out", "figure it out", "figured it out", "figure that out"],
  ["find out", "To learn something you did not know before.", "found out", "finding out", "finds out"],
  ["point out", "To make someone notice something by talking about it.", "points out", "pointed out", "pointing out", "point this out", "point that out"],
  ["bring up", "To start talking about a subject.", "brings up", "brought up", "bringing up", "bring it up", "brought it up", "bring that up"],
  ["come up with", "To think of a new idea, plan or answer.", "came up with", "coming up with", "comes up with"],
  ["end up", "To finally be in a situation, often one you did not expect.", "ended up", "ends up", "ending up"],
  ["get started", "To begin doing something.", "got started", "getting started", "gets started"],
  ["start out", "To begin an activity or a new part of your life.", "started out", "starts out", "starting out"],
  ["get into", "To begin to take an interest in an activity or to enter a field of work.", "got into", "getting into", "gets into"],
  ["grow up", "To go from being a child to being an adult.", "grew up", "growing up", "grows up"],
  ["look back on", "To think about something that happened in the past.", "looking back on", "looked back on", "looks back on"],
  ["look forward to", "To feel happy about something that will happen later.", "looking forward to", "looks forward to", "looked forward to"],
  ["look into", "To try to learn more about a question or problem.", "looks into", "looking into", "looked into"],
  ["look up to", "To respect someone and want to be like them.", "looks up to", "looked up to", "looking up to"],
  ["look after", "To take care of someone or something.", "looks after", "looking after", "looked after"],
  ["keep up with", "To move or learn fast enough to stay at the same level as someone or something.", "kept up with", "keeping up with", "keeps up with"],
  ["catch up with", "To reach someone who was ahead of you or talk after some time apart.", "caught up with", "catching up with", "catches up with"],
  ["keep track of", "To watch or record changes so you know what is happening.", "kept track of", "keeping track of", "keeps track of"],
  ["lose track of", "To stop noticing where something is or how much time has passed.", "lost track of", "losing track of", "loses track of"],
  ["make sense", "To be easy to understand or seem like a good idea.", "makes sense", "made sense", "making sense"],
  ["make sure", "To check that something is true or do what is needed to make it happen.", "makes sure", "made sure", "making sure"],
  ["make a difference", "To change a situation in a way people can notice.", "makes a difference", "made a difference", "making a difference", "make a big difference", "made a big difference"],
  ["make up your mind", "To decide what you want to do.", "make up my mind", "made up my mind", "made up your mind", "make up our minds", "make up their minds"],
  ["make the most of", "To get as much value or enjoyment as you can from something.", "makes the most of", "made the most of", "making the most of"],
  ["take advantage of", "To use a good chance. With a person, it can mean to treat them unfairly to get what you want.", "takes advantage of", "took advantage of", "taking advantage of", "taken advantage of"],
  ["take part in", "To join other people in an activity.", "took part in", "takes part in", "taking part in", "taken part in"],
  ["take over", "To start doing a job or controlling something that someone else used to control.", "takes over", "took over", "taken over", "taking over"],
  ["take action", "To do something to deal with a problem or reach a goal.", "took action", "takes action", "taking action", "taken action", "taking actions", "take actions"],
  ["take a step back", "To pause and think about the whole situation.", "takes a step back", "took a step back", "taking a step back", "taken a step back"],
  ["take place", "To happen, usually at a particular time or in a particular place.", "takes place", "took place", "taking place", "taken place"],
  ["take it for granted", "To expect something to be there without thinking about its value.", "takes it for granted", "took it for granted", "take for granted", "taking for granted", "taken for granted", "take that for granted"],
  ["deal with", "To face a situation and try to handle it.", "deals with", "dealing with", "dealt with"],
  ["cope with", "To manage a difficult situation as well as you can.", "copes with", "coped with", "coping with"],
  ["struggle with", "To find something difficult to do or understand.", "struggled with", "struggles with", "struggling with"],
  ["run out of", "To use all of something so that none is left.", "ran out of", "runs out of", "running out of"],
  ["run into a problem", "To meet a difficulty that you did not expect.", "run into problems", "ran into a problem", "ran into problems", "running into problems", "run into trouble", "ran into trouble"],
  ["give up", "To stop trying or decide to stop doing something.", "gave up", "giving up", "gives up", "given up"],
  ["stick with", "To continue doing or using something, even when it is hard.", "sticks with", "stuck with", "sticking with"],
  ["stick to", "To keep following a plan, rule or promise.", "sticks to", "stuck to", "sticking to"],
  ["depend on", "To need something or to be decided by it.", "depends on", "depended on", "depending on"],
  ["rely on", "To trust someone or something to help you or do what you need.", "relies on", "relied on", "relying on"],
  ["focus on", "To give most of your attention to one thing.", "focuses on", "focused on", "focusing on", "focussed on", "focussing on"],
  ["pay attention to", "To watch, listen to or think about something carefully.", "pays attention to", "paid attention to", "paying attention to"],
  ["keep in mind", "To remember something when making a decision.", "kept in mind", "keeping in mind", "keep that in mind", "keep this in mind"],
  ["bear in mind", "To remember a fact because it may affect what you do.", "bearing in mind", "bear this in mind", "bear that in mind"],
  ["from scratch", "From the very beginning, without using work that is already done."],
  ["trial and error", "Trying different ways of doing something and learning from mistakes."],
  ["step by step", "One small part at a time, in order."],
  ["in the long run", "Over a long period of time, even if things are different now.", "in the longer term", "in the long term"],
  ["in the meantime", "During the time before something else happens.", "meanwhile"],
  ["so far", "From the beginning until now."],
  ["for the time being", "For now, until things change."],
  ["in the first place", "At the beginning or as the original reason for something."],
  ["in the end", "Finally, after everything else has happened."],
  ["sooner or later", "At some time in the future, even if you do not know when."],
  ["every now and then", "Sometimes, with time between each occasion.", "now and then", "every once in a while", "once in a while", "from time to time"],
  ["over time", "Little by little as time passes."],
  ["all of a sudden", "Very quickly and without warning."],
  ["right away", "Immediately, without waiting.", "straight away"],
  ["back and forth", "From one side to the other and back again, or between two people or ideas."],
  ["by the way", "A way to add a new thought or change the subject."],
  ["to be honest", "A way to introduce what you really think or feel.", "to be perfectly honest", "to be honest with you"],
  ["as far as I know", "Used when you think something is true but may not have all the facts."],
  ["as far as I can tell", "From what I can see or understand.", "as far as i could tell"],
  ["in my opinion", "A way to say what you think about something.", "in my view", "from my point of view"],
  ["as a matter of fact", "A way to add a fact or correct what someone has said.", "in fact"],
  ["in other words", "A way to explain the same idea more clearly."],
  ["for instance", "A way to give an example.", "for example"],
  ["on the other hand", "A way to introduce another side of an idea or situation."],
  ["by contrast", "A way to show how two things are different.", "in contrast"],
  ["as a result", "Because of what happened before."],
  ["in terms of", "When talking about one particular part of a subject."],
  ["when it comes to", "A way to introduce the subject you are about to discuss."],
  ["it turns out", "Used to introduce something you learned, often a surprise.", "it turned out", "turns out that", "turned out that"],
  ["the bottom line", "The main point or final result."],
  ["the big picture", "The whole situation and how its different parts fit together.", "the bigger picture"],
  ["at first glance", "From a quick first look, before you know more.", "at first sight"],
  ["more or less", "Almost, or close to a certain amount."],
  ["to some extent", "Partly, but not completely.", "to a certain extent", "to some degree"],
  ["for the most part", "In most cases or most of the time."],
  ["no matter what", "Whatever happens, even if things get difficult."],
  ["as long as", "If a condition is met. It can also mean for the whole time that something happens.", "so long as"],
  ["even though", "Used to show that two facts are true together, even if that seems surprising."],
  ["on purpose", "Because someone meant to do it.", "deliberately"],
  ["by accident", "Without planning or meaning to do something.", "accidentally"],
  ["get the hang of", "To learn how to do something by trying it.", "got the hang of", "getting the hang of", "gotten the hang of"],
  ["give it a shot", "To try something and see if you can do it.", "gave it a shot", "give it a try", "gave it a try", "give it a go"],
  ["learn the hard way", "To learn from a mistake or a difficult experience.", "learned the hard way", "learnt the hard way", "learning the hard way"],
  ["get in the way", "To make it harder for something to happen.", "gets in the way", "got in the way", "getting in the way"],
  ["out of the blue", "Suddenly, when no one expects it."],
  ["on the same page", "In agreement about what something means or what to do next."],
  ["go hand in hand", "To be closely connected or often happen together.", "goes hand in hand", "went hand in hand", "going hand in hand"],
  ["play a role in", "To be one of the things that helps something happen.", "plays a role in", "played a role in", "playing a role in", "play an important role in", "plays an important role in", "played an important role in"],
  ["have an impact on", "To affect someone or change something.", "has an impact on", "had an impact on", "having an impact on"],
  ["lead to", "To cause something to happen.", "leads to", "led to", "leading to"],
  ["result in", "To cause a particular result.", "results in", "resulted in", "resulting in"],
  ["stand out", "To be easy to notice because something is different.", "stands out", "stood out", "standing out"],
  ["narrow down", "To reduce the number of choices.", "narrows down", "narrowed down", "narrowing down", "narrow it down"],
  ["rule out", "To decide that something cannot be true or is not a possible choice.", "rules out", "ruled out", "ruling out", "rule it out"],
  ["put off", "To decide to do something later. It can also mean to make someone lose interest.", "putting off", "puts off", "put it off"],
  ["set up", "To get something ready to use or start a new group or business.", "sets up", "setting up", "set it up"],
  ["carry out", "To do a task or put a plan into action.", "carries out", "carried out", "carrying out"],
  ["build on", "To use an earlier idea or success to make more progress.", "builds on", "built on", "building on"],
  ["break it down", "To divide a hard idea or task into smaller, simpler parts.", "break this down", "break that down", "breaking it down", "broke it down"],
  ["sum up", "To state the main points in a few words.", "sums up", "summed up", "summing up", "sum it up"],
  ["opportunity", "A chance to do something you want to do.", "opportunities"],
  ["challenge", "Something difficult that needs skill or effort.", "challenges"],
  ["approach", "A way to deal with something. As a verb, it can also mean to move closer.", "approaches"],
  ["perspective", "A way of seeing or understanding a situation.", "perspectives"],
  ["misconception", "A common belief or idea that is wrong.", "misconceptions"],
  ["assumption", "Something you think is true without knowing for sure.", "assumptions"],
  ["feedback", "Comments about how you did something that can help you improve."],
  ["trade-off", "A choice where you give up one benefit to get another.", "trade offs"],
  ["prioritize", "To decide what is most important and do it first.", "prioritizes", "prioritized", "prioritizing", "prioritise", "prioritised", "prioritising"],
  ["underestimate", "To think something is smaller, easier or less important than it really is.", "underestimated", "underestimating", "underestimates"],
  ["unexpected", "Surprising because you thought something else would happen.", "unexpectedly"],
  ["eventually", "In the end, often after a long wait or a lot of work."],
  ["overwhelming", "So great or strong that it is hard to deal with.", "overwhelmed"],
  ["curiosity", "A strong wish to know or learn about something."],
  ["breakthrough", "An important discovery or success after trying for a long time.", "breakthroughs"]
].map(([term,meaning,...aliases])=>({term,meaning,aliases}))
export function suggestWords(lines=[]) {
  return Array.from(matchTerms(lines,bank), ([{term,meaning},at])=>({term,meaning,at}))
}

// Listenote v1 uses a plain, seekable, two-entry ZIP_STORED archive.
// Read bounded slices only. No entry is extracted or resolved as a URL.
const mime = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', flac: 'audio/flac',
  aac: 'audio/aac', m4a: 'audio/mp4'
}
const utf8 = new TextDecoder('utf-8', { fatal: true })
const lessonLimit = 8 * 1024 ** 2
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0)
  return n
})

class CourseError extends Error {}
function check(ok, message = 'The lesson package is invalid or incomplete. Create it again.') {
  if (!ok) throw new CourseError(message)
}

async function bytes(blob, start, size) {
  check(start >= 0 && start + size <= blob.size)
  const data = new Uint8Array(await blob.slice(start, start + size).arrayBuffer())
  check(data.length === size)
  return data
}

async function verify(entry) {
  const chunk = 2 * 1024 ** 2
  let crc = 0xffffffff
  for (let offset = 0; offset < entry.blob.size; offset += chunk) {
    const data = await bytes(entry.blob, offset, Math.min(chunk, entry.blob.size - offset))
    for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 255]
  }
  check((~crc >>> 0) === entry.crc, entry.name + ' failed its integrity check. Create the lesson package again.')
}

async function readEntries(file) {
  check(file instanceof Blob && file.size >= 22 && file.size <= 0xffffffff,
    'Choose a valid Listenote package smaller than 4 GiB.')
  const tail = new DataView((await bytes(file, file.size - 22, 22)).buffer)
  check(tail.getUint32(0, true) === 0x06054b50 && tail.getUint16(20, true) === 0,
    'Choose the complete ZIP file created by the Listenote skill.')
  check(tail.getUint32(4, true) === 0 && tail.getUint16(8, true) === 2 && tail.getUint16(10, true) === 2,
    'A package must contain only lesson.json and one media file.')
  const directory = tail.getUint32(16, true)
  const length = tail.getUint32(12, true)
  // Two fixed headers, each with a filename of at most 11 bytes, no extras or comments.
  check(directory + length === file.size - 22 && length >= 92 && length <= 114)
  const data = await bytes(file, directory, length)
  const view = new DataView(data.buffer)
  const entries = []
  let pos = 0
  for (let i = 0; i < 2; i++) {
    check(pos + 46 <= length && view.getUint32(pos, true) === 0x02014b50)
    const flags = view.getUint16(pos + 8, true)
    check((flags & ~0x800) === 0 && view.getUint16(pos + 10, true) === 0,
      'Use the uncompressed, unencrypted ZIP file created by the Listenote skill.')
    const crc = view.getUint32(pos + 16, true)
    const size = view.getUint32(pos + 24, true)
    const nameLength = view.getUint16(pos + 28, true)
    const offset = view.getUint32(pos + 42, true)
    const mode = view.getUint16(pos + 40, true) & 0xf000
    check(size && size === view.getUint32(pos + 20, true) && pos + 46 + nameLength <= length)
    check(view.getUint32(pos + 30, true) === 0 && view.getUint16(pos + 34, true) === 0 &&
      !(view.getUint8(pos + 38) & 0x10) && (mode === 0 || mode === 0x8000))
    const name = String.fromCharCode(...data.subarray(pos + 46, pos + 46 + nameLength))
    const ext = name.slice(6)
    check(name === 'lesson.json' || (name.startsWith('media.') && Object.hasOwn(mime, ext)),
      'The package contains an unsupported filename or media format.')
    entries.push({ name, ext, size, offset, crc, flags })
    pos += 46 + nameLength
  }
  const manifest = entries.find(e => e.name === 'lesson.json')
  const media = entries.find(e => e.name !== 'lesson.json')
  check(pos === length && manifest && media, 'The package is missing lesson.json or its media file.')
  check(manifest.size <= lessonLimit, 'The lesson.json file must be 8 MiB or smaller.')

  // Cross-check local headers against the directory, rejecting gaps and overlaps.
  let next = 0
  for (const entry of entries.sort((a, b) => a.offset - b.offset)) {
    check(entry.offset === next)
    const header = await bytes(file, next, 30 + entry.name.length)
    const local = new DataView(header.buffer)
    check(local.getUint32(0, true) === 0x04034b50 && local.getUint16(6, true) === entry.flags &&
      local.getUint16(8, true) === 0 && local.getUint32(14, true) === entry.crc &&
      local.getUint32(18, true) === entry.size && local.getUint32(22, true) === entry.size &&
      local.getUint16(26, true) === entry.name.length && local.getUint16(28, true) === 0 &&
      String.fromCharCode(...header.subarray(30)) === entry.name)
    next += header.length
    check(next + entry.size <= directory)
    entry.blob = file.slice(next, next + entry.size)
    next += entry.size
  }
  check(next === directory)
  return { manifest, media }
}

function cleanText(value, max, label, allowEmpty = false) {
  check(typeof value === 'string' && value.trim().length <= max && (allowEmpty || value.trim()),
    label + ' must contain ' + (allowEmpty ? 'up to ' : '1 to ') + max + ' characters.')
  return value.trim()
}

export function cleanLesson(raw, media) {
  check(raw?.format === 'listenote' && raw.version === 1, 'This package format or version is unsupported.')
  check(raw.media === media, 'The media filename in lesson.json must match the file in the package.')
  const title = cleanText(raw.title, 200, 'Title')
  const by = cleanText(raw.by, 120, 'Speaker or creator', true)
  const source = cleanText(raw.source, 30, 'Source', true)
  const duration = raw.duration
  check(Number.isFinite(duration) && duration > 0 && duration <= 86400, 'The lesson duration must be positive and no longer than 24 hours.')
  check(Array.isArray(raw.lines) && raw.lines.length && raw.lines.length <= 50000,
    'The transcript must contain between 1 and 50,000 segments.')
  let previous = -1
  const lines = raw.lines.map((line, i) => {
    const label = 'Segment ' + (i + 1)
    check(Number.isFinite(line?.start) && Number.isFinite(line.end) && line.start >= 0 &&
      line.start > previous && line.end > line.start && line.end <= duration,
      label + ' has invalid timing. Check the segment order and duration.')
    previous = line.start
    const row = { start: line.start, end: line.end, text: cleanText(line.text, 16000, label) }
    for (const key of ['topic', 'question', 'note']) {
      if (line[key] !== undefined) row[key] = cleanText(line[key], 2000, label + ' ' + key, true)
    }
    return row
  })
  check(Array.isArray(raw.words) && raw.words.length <= 5000, 'The glossary must be a list with up to 5,000 entries.')
  const words = raw.words.map((word, i) => {
    const label = 'Glossary entry ' + (i + 1)
    check(Number.isFinite(word?.at) && word.at >= 0 && word.at <= duration, label + ' has an invalid timestamp.')
    return { term: cleanText(word.term, 240, label), meaning: cleanText(word.meaning, 2500, label + ' definition'), at: word.at }
  })
  return { format: 'listenote', version: 1, media, title, by, source, duration, lines, words }
}

export async function readCourse(file) {
  try {
    const { manifest, media } = await readEntries(file)
    await verify(manifest)
    const data = await manifest.blob.arrayBuffer()
    let raw
    try {
      raw = JSON.parse(utf8.decode(data))
    } catch {
      throw new CourseError('The lesson.json file must contain valid UTF-8 JSON.')
    }
    const lesson = cleanLesson(raw, media.name)
    await verify(media)
    return { lesson, media: new File([media.blob], media.name, { type: mime[media.ext] }) }
  } catch (error) {
    if (error instanceof CourseError) throw error
    throw new CourseError('Cannot read the lesson package. Check that the file is complete and accessible.')
  }
}

