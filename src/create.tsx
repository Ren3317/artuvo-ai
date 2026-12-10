import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Artwork, Icon } from './art'
import { KeycapArt } from './keycaps'
import { accepts, capital, content, ext, preferenceNames, type Asset, type Draft, type Kind } from './studio'
import { AudioCopyrightModal, badge, Button, Chips, hasAudioFiles, heading, IconButton, input, Link, Modal, panel, section, styles } from './ui'

const paths = [
  {kind:'music', text:'Explore and develop your own sound.'},
  {kind:'design', text:'Explore ideas and shape your visual direction.'},
  {kind:'writing', text:'Find your voice and shape your story.'},
]
export function Home({navigation,dark,onToggleTheme}:{navigation:ReactNode;dark:boolean;onToggleTheme:()=>void}) {
  const [how,setHow]=useState(false)
  const goToPathways=()=>{
    const target=document.getElementById('pathways')
    if(!target)return
    const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'start'})
    const title=document.getElementById('pathway-title')
    if(title){
      window.setTimeout(()=>{
        title.focus({preventScroll:true})
      },reduceMotion?0:450)
    }
  }
  return <main className="flex flex-1 flex-col bg-[var(--showcase-paper)]">
    <section aria-labelledby="homepage-title" className="w-full border-y border-[var(--showcase-edge)]">
      <div>
        <div className="relative flex min-h-13 items-center justify-end border-b border-[var(--showcase-edge)] px-3 sm:px-5">
          <div className="absolute top-full right-3 z-10 mt-1 md:hidden">{navigation}</div>
          <button type="button" role="switch" aria-checked={dark} aria-label="Dark mode" title={dark?'Switch to light mode':'Switch to dark mode'} onClick={onToggleTheme} className="group flex min-h-11 items-center rounded-full px-1">
            <span aria-hidden="true" className={`relative h-7 w-14 rounded-full border border-[var(--showcase-edge)] motion-safe:transition-colors ${dark?'bg-[#7651a8]':'bg-soft group-hover:bg-line'}`}>
              <span className={`absolute top-0.5 left-0.5 grid size-[22px] place-items-center rounded-full bg-white text-[#251637] shadow-sm motion-safe:transition-transform ${dark?'translate-x-7':'translate-x-0'}`}><Icon name={dark?'moon':'sun'} size={14}/></span>
            </span>
          </button>
        </div>
        <div className="grid @min-[760px]/studio:grid-cols-[1.04fr_.96fr]">
          <div className="relative flex min-w-0 flex-col justify-center px-[clamp(20px,6.3cqw,116px)] py-[clamp(34px,5.2cqw,92px)]">
            <h1 style={{textShadow:'var(--headline-shadow)'}} id="homepage-title" className="headline-enter text-[clamp(40px,6cqw,105px)] leading-[.97] font-extrabold tracking-[-.085em]"><span className="headline-mark headline-mark-1 relative isolate inline-block pr-[.04em] after:absolute after:inset-x-0 after:bottom-[.015em] after:-z-10 after:h-[.27em] after:bg-[var(--headline-mark)]">ideation</span><br/><span className="headline-mark headline-mark-2 relative isolate inline-block pr-[.04em] after:absolute after:inset-x-0 after:bottom-[.015em] after:-z-10 after:h-[.27em] after:bg-[var(--headline-mark)]">for</span> <span className="headline-mark headline-mark-3 headline-mark-final relative isolate inline-block pr-[.08em] after:absolute after:inset-x-0 after:bottom-[.015em] after:-z-10 after:h-[.27em] after:bg-[var(--headline-mark)]">creation</span></h1>
            <p className="mt-5 max-w-[35ch] text-[clamp(16px,1.33cqw,21px)] leading-relaxed font-medium tracking-[-.02em] text-muted">A creative platform to brainstorm, design and bring your ideas to life.</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-2">
              <button type="button" onClick={goToPathways} className="group inline-flex min-h-12 items-stretch rounded-md border border-[#21132e] bg-[#251637] text-sm font-bold whitespace-nowrap text-[#fcf8f0] shadow-[2px_2px_0_var(--showcase-depth)] transition-colors hover:bg-[#453063]"><span className="flex items-center px-3.5">Start Creating</span><span className="grid w-11 place-items-center rounded-r-[5px] border-l border-[#21132e] bg-gold text-[#21132e] transition-colors group-hover:bg-[#ffda77]"><Icon name="arrow" size={19}/></span></button>
              <button type="button" onClick={()=>setHow(true)} className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-bold text-ink underline-offset-4 hover:text-violet hover:underline"><Icon name="play" size={16}/> How It Works</button>
            </div>
          </div>
          <div className="relative grid min-h-0 min-w-0 place-items-center overflow-hidden border-t border-[var(--showcase-edge)] bg-[var(--showcase-well)] @min-[760px]/studio:border-t-0 @min-[760px]/studio:border-l">
            <div className="w-full max-w-[700px]"><KeycapArt/></div>
          </div>
        </div>
      </div>
    </section>
    <section id="pathways" aria-labelledby="pathway-title" className="mx-auto w-[min(91.8%,1512px)] scroll-mt-6 py-[clamp(28px,3.3cqw,56px)]">
      <h2 id="pathway-title" tabIndex={-1} className="mb-[clamp(16px,1.4vw,24px)] text-[clamp(24px,2.6cqw,42px)] leading-tight font-extrabold tracking-[-.055em]">Choose Your Creative Pathway</h2>
      <div className="grid gap-[clamp(14px,1.55vw,28px)] @min-[700px]/studio:grid-cols-3">{paths.map(({kind,text})=>{
        const card=<><Artwork kind={kind} className="pointer-events-none absolute -top-5 right-[-9%] h-[clamp(190px,15vw,250px)] w-auto max-w-[76%] opacity-[.46] transition-transform duration-500 group-hover:scale-[1.03]"/><span aria-hidden="true" style={{background:'linear-gradient(90deg,var(--showcase-paper) 34%,color-mix(in srgb,var(--showcase-paper) 84%,transparent) 55%,transparent 78%)'}} className="pointer-events-none absolute inset-0 z-[1]"/><div className="relative z-[2] grid h-[152px] max-w-[82%] grid-rows-[44px_80px_28px] content-start text-left"><h3 className="text-[clamp(24px,1.78vw,34px)] leading-tight font-extrabold tracking-[-.05em]">{capital(kind)}</h3><p className="mt-2 text-[clamp(14px,1.12vw,21px)] leading-[1.34] font-normal tracking-[-.025em] text-muted">{text}</p><div className="mt-2">{kind==='writing'&&<span className={badge}>Coming soon</span>}</div></div>{kind!=='writing'?<span className="absolute right-[clamp(18px,1.76vw,32px)] bottom-[clamp(18px,1.5vw,28px)] z-[2] grid size-[clamp(34px,2.38vw,44px)] place-items-center rounded-full bg-[var(--arrow-bg)] text-[#24180e] transition-transform group-hover:translate-x-1"><Icon name="arrow" size={20}/></span>:<span aria-hidden="true" style={{backgroundColor:'light-dark(rgb(241 241 241 / .96), rgb(42 39 48 / .96))'}} className="pointer-events-none absolute inset-0 z-[3] grid place-items-center opacity-0 transition-opacity duration-200 group-hover:opacity-100"><span className="rounded-full border border-[var(--showcase-edge)] bg-[var(--showcase-paper)] px-4 py-2 text-sm font-extrabold tracking-wide">Coming soon</span></span>}</>
        const className="group relative flex min-h-[clamp(205px,15vw,240px)] min-w-0 flex-col justify-center overflow-hidden rounded-2xl border border-[var(--showcase-edge)] bg-[var(--showcase-paper)] p-[clamp(24px,2vw,32px)] shadow-[2px_2px_0_var(--showcase-depth)]"
        return kind==='writing'?<article key={kind} className={className}>{card}</article>:<Link key={kind} to={`/create/${kind}`} className={`${className} transition-transform hover:-translate-y-1`}>{card}</Link>
      })}</div>
    </section>
    {how&&<Modal title="How Artuvo works" close={()=>setHow(false)}><p className="mb-5 text-muted">Human-led, AI-assisted creativity.</p><ol className="grid gap-3">{['Choose a creative pathway.','Share your ideas or existing work.','Explore possibilities with AI.','Develop and refine your own creation.'].map((text,i)=><li key={text} className="flex items-center gap-3 rounded-xl bg-soft p-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold text-sm font-bold text-[#251706]">{i+1}</span>{text}</li>)}</ol><Button gold className="mt-6" onClick={()=>{setHow(false);window.setTimeout(()=>goToPathways(),20)}}>Choose a pathway <Icon name="arrow"/></Button></Modal>}
  </main>
}

function MusicPathArt({task}:{task:number}) {
  return <svg aria-hidden="true" viewBox="0 0 240 112" className="h-24 w-full" fill="none">
    {task===0?<><path d="M20 78C48 78 54 34 82 34s34 51 62 51 36-58 76-58" stroke="var(--violet)" strokeWidth="3" strokeLinecap="round"/><circle cx="20" cy="78" r="7" fill="#FFBF26"/><circle cx="82" cy="34" r="7" fill="var(--card)" stroke="var(--violet)" strokeWidth="2"/><circle cx="144" cy="85" r="7" fill="var(--card)" stroke="var(--violet)" strokeWidth="2"/><circle cx="220" cy="27" r="7" fill="#FFBF26"/><path d="M38 92h164" stroke="var(--line)" strokeWidth="2" strokeDasharray="5 6"/></>:<><rect x="15" y="20" width="210" height="72" rx="12" fill="var(--card)" stroke="var(--line)" strokeWidth="2"/>{[0,1,2].map(track=><g key={track}><rect x="28" y={31+track*18} width={track===1?128:170} height="10" rx="5" fill={track===1?'#FFBF26':'var(--wave-violet)'}/>{Array.from({length:track===1?12:16},(_,i)=><path key={i} d={`M${35+i*9} ${34+track*18}v4`} stroke="var(--violet)" strokeWidth="2" strokeLinecap="round"/>)}</g>)}<path d="M176 16v82" stroke="var(--violet)" strokeWidth="2"/><path d="m170 16 6-6 6 6" fill="var(--violet)"/></>}</svg>
}


export function CategoryPage({kind,start,upload}:{kind:Kind;start:(task:number,text?:string)=>void;upload:(task:number,files:File[])=>void}) {
  const c=content[kind]
  const picker=useRef<HTMLInputElement>(null)
  const taskRef=useRef(0)
  const [pendingUpload,setPendingUpload]=useState<{task:number;files:File[]}|null>(null)
  useEffect(()=>{setPendingUpload(null)},[kind])
  return <main className={section}><p className="text-sm font-bold text-muted"><Link to="/" className="inline-flex min-h-11 items-center text-violet hover:underline">Home</Link> / {capital(kind)}</p>
    <div className="mb-9 flex flex-wrap items-center justify-between gap-4 rounded-[32px] border border-line bg-card px-5 py-6 sm:px-6 md:px-10 md:py-9"><div className="min-w-0 max-w-3xl"><span className="inline-flex w-fit max-w-full items-center rounded-full bg-soft px-5 py-2 text-xl leading-tight font-extrabold tracking-tight text-violet md:px-6 md:py-2.5 md:text-2xl">{capital(kind)} studio</span><h1 className={`${heading} mt-4`}>{c.title}</h1><p className="mt-4 max-w-2xl text-lg text-muted">{c.description}</p></div><Artwork kind={kind} className="h-28 w-44 md:h-36 md:w-56"/></div>
    <h2 className="mb-5 text-2xl font-extrabold tracking-tight">What would you like to explore?</h2>
    <input type="file" ref={picker} hidden multiple accept={accepts[kind]} onChange={e=>{const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';if(!files.length)return;if(kind==='music'&&hasAudioFiles(files)){setPendingUpload({task:taskRef.current,files})}else{upload(taskRef.current,files)}}}/>
    <div className={`grid gap-5 ${kind==='music'?'md:grid-cols-2':'md:grid-cols-3'}`}>{c.tasks.map(([title,desc,...actions],i)=><article key={title} className={`${panel} flex min-w-0 flex-col p-5 md:p-6`}><div className="grid h-28 place-items-center overflow-hidden rounded-2xl bg-soft">{kind==='music'?<MusicPathArt task={i}/>:<svg aria-hidden="true" viewBox="0 0 240 112" className="h-24 w-full" fill="none" strokeLinecap="round" strokeLinejoin="round">{i===0?<><rect x="28" y="20" width="112" height="72" rx="12" fill="var(--card)" stroke="var(--line)" strokeWidth="2"/><rect x="64" y="31" width="116" height="72" rx="12" fill="var(--wave-violet)" stroke="var(--violet)" strokeWidth="2"/><path d="M89 67s16-22 38-22 38 22 38 22-16 22-38 22-38-22-38-22Z" fill="var(--card)" stroke="var(--violet)" strokeWidth="2.5"/><circle cx="127" cy="67" r="9" fill="#FFBF26" stroke="var(--violet)" strokeWidth="2"/><path d="m192 27 7-12m3 22 13-7m-13 20 13 2" stroke="var(--violet)" strokeWidth="3"/></>:i===1?<><path d="M120 19v28M65 84l32-20m78 20-32-20" stroke="var(--violet)" strokeWidth="3"/><circle cx="120" cy="20" r="14" fill="#FFBF26" stroke="var(--violet)" strokeWidth="2"/><circle cx="60" cy="88" r="21" fill="var(--card)" stroke="var(--violet)" strokeWidth="2.5"/><circle cx="180" cy="88" r="21" fill="var(--wave-violet)" stroke="var(--violet)" strokeWidth="2.5"/><rect x="96" y="45" width="48" height="38" rx="10" fill="var(--card)" stroke="var(--violet)" strokeWidth="2.5"/><path d="M108 64h24m-12-12v24" stroke="var(--violet)" strokeWidth="2"/></>:<><rect x="22" y="20" width="196" height="72" rx="12" fill="var(--card)" stroke="var(--line)" strokeWidth="2"/><path d="M42 42h112M42 59h88M42 76h105" stroke="var(--wave-violet)" strokeWidth="6"/><path d="M167 25v62m-17-48h34m-34 25h34m-34 18h34" stroke="var(--violet)" strokeWidth="2"/><circle cx="160" cy="39" r="5" fill="#FFBF26" stroke="var(--violet)" strokeWidth="2"/><circle cx="176" cy="64" r="5" fill="#FFBF26" stroke="var(--violet)" strokeWidth="2"/><path d="m72 94 42-58 12 9-42 58-18 5Z" fill="#FFBF26" stroke="var(--violet)" strokeWidth="2.5"/><path d="m114 36 7-10 12 9-7 10Z" fill="var(--wave-violet)" stroke="var(--violet)" strokeWidth="2"/></>}</svg>}</div><h3 className="mt-5 text-xl font-extrabold">{title}</h3><p className="mt-2 text-sm text-muted">{desc}</p><ul className="my-3 grid grow">{actions.map(action=><li key={action}><button type="button" className="flex min-h-11 items-center gap-2 text-left text-sm font-semibold text-violet hover:underline" onClick={()=>{if(action.startsWith('Upload')){taskRef.current=i;picker.current?.click()}else start(i,action)}}><Icon name={action.startsWith('Upload')?'attach':'arrow'} size={15}/>{action}</button></li>)}</ul><Button className="self-start" gold onClick={()=>start(i)}>{kind==='music'&&i===1?'Start Remixing':'Start Exploring'} <Icon name="arrow" size={17}/></Button></article>)}</div>
    {pendingUpload&&<AudioCopyrightModal files={pendingUpload.files} onCancel={()=>setPendingUpload(null)} onConfirm={()=>{const item=pendingUpload;setPendingUpload(null);upload(item.task,item.files)}}/>}
  </main>
}

export function Placeholder({writing=false}:{writing?:boolean}) {
  return <main className={`${section} flex grow flex-col items-center justify-center gap-5 pb-24 text-center`}><Artwork kind={writing?'writing':'design'} className="h-40"/><span className={badge}>Coming soon</span><h1 className={heading}>{writing?'Shape your story.':'Room to grow.'}</h1><p className="text-lg text-muted">{writing?'A creative space for writers is coming soon.':'Artuvo is a demo for now. Plans will be shared when they’re ready.'}</p><Link to="/" className={styles(true)}><Icon name="back" size={17}/> Back to Home</Link></main>
}

const designStages = [
  ['Explore', 'I have references or a vibe', 'Moodboards, palettes & visual vibe'],
  ['Concept', 'I have an idea or brief', 'Briefs, sketches & structured concepts'],
  ['Refine', 'I have a draft to improve', 'Critique, hierarchy & brand checks'],
] as const

const designStarterChips = [
  "Help me name the vibe I'm after",
  'Help me test my idea against the brief',
  'What feels unclear in my draft?',
] as const

const promptExperiences = {
  music:[
    {heading:"What's your story?",subtitle:'Let your music tell it.',suggestions:[['Explore emotions','Help me explore an emotional journey from anticipation through vulnerability to release.'],['Develop a melody','Help me develop an existing melody into a musical story with a clear progression.'],['Shape a narrative','Help me shape a musical narrative with an opening, turning point, climax and resolution.']]},
    {heading:'Reshape your sound.',subtitle:'Bring your sounds together.',suggestions:[['Arrange clips','Help me arrange my uploaded clips into a cohesive musical sequence.'],['Sync beats','Help me identify how these clips could align rhythmically and transition on the beat.'],['Explore transitions','Suggest a few smooth and energetic transition approaches between my audio clips.']]},
  ],
  design:[
    {heading:'Give your ideas a shape.',subtitle:'Three stages, one canvas. Just start typing and Artuvo will meet you where you are.',suggestions:designStarterChips.map(s=>[s,s])},
  ],
}

function PromptCategoryIcon({kind,task}:{kind:Kind;task:number}) {
  if(kind==='design')return <div className="grid size-14 place-items-center rounded-2xl bg-soft"><svg aria-hidden="true" viewBox="0 0 64 64" className="size-12" fill="none"><path d="M32 17Q20 24 17 40M32 17Q44 24 47 40M17 40Q32 44 47 40" stroke="var(--violet)" strokeWidth="3" strokeLinecap="round"/><path d="M13 52h38" stroke="var(--line)" strokeWidth="2" strokeDasharray="5 6"/><circle cx="32" cy="17" r="8" fill="var(--card)" stroke="var(--violet)" strokeWidth="2"/><path d="M29 17h6M32 14v6" stroke="var(--violet)" strokeWidth="2" strokeLinecap="round"/><circle cx="17" cy="40" r="7" fill="var(--card)" stroke="var(--violet)" strokeWidth="2"/><circle cx="47" cy="40" r="7" fill="var(--color-gold)"/></svg></div>
  return <div className="grid size-14 place-items-center rounded-2xl border border-line bg-soft text-violet"><svg aria-hidden="true" viewBox="0 0 48 48" className="size-9" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">{task===0?<><path d="M7 29c6 0 7-13 13-13s7 18 13 18 7-20 11-20"/><circle cx="7" cy="29" r="2.5" fill="#FFBF26" stroke="none"/><circle cx="44" cy="14" r="2.5" fill="#FFBF26" stroke="none"/></>:<><path d="M7 14h31M7 24h35M7 34h25"/><path d="M15 10v8m15 2v8m-9 2v8" stroke="#FFBF26"/></>}</svg></div>
}

function PromptIconWithTooltip({
  name,
  label,
  tooltip,
  active=false,
  pressed,
  onClick,
}:{
  name:string
  label:string
  tooltip?:string
  active?:boolean
  pressed?:boolean
  onClick:()=>void
}) {
  const tipId=useId()
  return <span className="group/tip relative inline-flex">
    <IconButton
      name={name}
      label={label}
      title={tooltip?undefined:label}
      aria-describedby={tooltip?tipId:undefined}
      active={active}
      aria-pressed={pressed}
      onClick={onClick}
    />
    {tooltip&&<span
      id={tipId}
      role="tooltip"
      className="pointer-events-none absolute bottom-full left-0 z-20 mb-1.5 w-max max-w-[min(250px,72vw)] rounded-lg border border-line bg-ink px-2.5 py-1.5 text-xs leading-snug font-semibold text-card opacity-0 shadow-md transition-opacity duration-150 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100"
    >
      {tooltip}
    </span>}
  </span>
}

export function PromptPage({kind,draft,edit,add,submit}:{kind:Kind;draft:Draft;edit:(draft:Partial<Draft>)=>void;add:(files:File[])=>void;submit:()=>void}) {
  const c=content[kind], picker=useRef<HTMLInputElement>(null), composer=useRef<HTMLTextAreaElement>(null), linkField=useRef<HTMLInputElement>(null), isComposingRef=useRef(false)
  const [drop,setDrop]=useState(false), [error,setError]=useState(''), [linkOpen,setLinkOpen]=useState(()=>Boolean(draft.link)), [pendingAudioFiles,setPendingAudioFiles]=useState<File[]|null>(null)
  const experience=kind==='design'?promptExperiences.design[0]:(promptExperiences[kind][draft.task]||promptExperiences[kind][0])
  const remix=kind==='music'&&draft.task===1
  const musicFields=remix?['Creative objective','Target duration','Preferred tempo or BPM','Intended mood or energy','Performance or project context']:['Story or message','Audience emotions','Intended musical direction','Context or purpose','Elements to preserve']
  useEffect(()=>{setPendingAudioFiles(null)},[kind])
  useEffect(()=>{const el=composer.current;if(el){el.style.height='auto';el.style.height=`${Math.min(240,Math.max(88,el.scrollHeight))}px`}},[draft.text])
  useEffect(()=>{if(linkOpen)linkField.current?.focus()},[linkOpen])
  function receive(files:File[]) {
    const good=files.filter(f=>accepts[kind].split(',').includes('.'+ext(f.name).toLowerCase()))
    setError(good.length!==files.length?'Some files were skipped because their format is not supported.':'')
    if(!good.length) return
    if(kind==='music'&&hasAudioFiles(good)){setPendingAudioFiles(good);return}
    add(good)
  }
  const formats=accepts[kind].replaceAll('.','').replaceAll(',',', ').toUpperCase()
  const attachLabel=kind==='music'?'Attach audio (MP3, WAV or M4A, up to 20 MB)':`Attach files · ${formats}`
  const linkLabel=kind==='music'?'Paste a link to a reference':'Add a reference link'
  return <main className="mx-auto w-[min(91%,760px)] py-6 md:py-8"><header className="mb-6 flex flex-col items-center text-center"><PromptCategoryIcon kind={kind} task={draft.task}/><h1 className="mt-4 text-[clamp(36px,4vw,48px)] leading-[1.05] font-extrabold tracking-[-.055em]">{experience.heading}</h1><p className="mt-2 max-w-[52ch] text-base text-muted md:text-lg">{experience.subtitle}</p></header>
    {kind==='design'&&<div aria-label="Three stages, one canvas" className="mb-4 grid gap-3 sm:grid-cols-3">{designStages.map(([tag,bold,muted])=><div key={tag} className="cursor-default rounded-2xl border border-line bg-card p-3.5 text-left"><span className="inline-flex rounded-full border border-line bg-bg px-2.5 py-0.5 text-[11px] font-bold text-muted">{tag}</span><p className="mt-2 text-sm leading-snug font-extrabold text-ink">{bold}</p><p className="mt-1 text-xs leading-snug text-muted">{muted}</p></div>)}</div>}
    <form onSubmit={e=>{e.preventDefault();submit()}} className={`overflow-visible rounded-[24px] border bg-card shadow-sm transition-[border-color,box-shadow] ${drop?'border-violet ring-2 ring-violet':'border-line'}`} onDragOver={e=>{e.preventDefault();setDrop(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrop(false)}} onDrop={e=>{e.preventDefault();setDrop(false);receive(Array.from(e.dataTransfer.files))}}>
      <div className="p-3 pb-1 md:p-4 md:pb-1"><textarea ref={composer} rows={1} aria-label="Creative prompt" value={draft.text} onChange={e=>edit({text:e.target.value})} onCompositionStart={()=>{if(remix)isComposingRef.current=true}} onCompositionEnd={()=>{if(remix)isComposingRef.current=false}} onKeyDown={e=>{if(!remix||e.key!=='Enter'||e.shiftKey)return;if(e.nativeEvent.isComposing||isComposingRef.current||e.keyCode===229)return;e.preventDefault();if(draft.text.trim()||(!draft.text&&draft.files.length>0))submit()}} placeholder="Describe your idea or drop in a reference…" className="block min-h-[88px] max-h-60 w-full resize-none overflow-y-auto rounded-xl bg-transparent p-2 text-base leading-relaxed outline-none placeholder:text-muted"/>{draft.files.length>0&&<div className="px-2 pb-2"><Chips files={draft.files} remove={id=>edit({files:draft.files.filter(f=>f.id!==id)})}/></div>}{linkOpen&&<label className="mx-2 mb-2 flex items-center gap-2 rounded-xl bg-soft px-3"><Icon name="link" size={17}/><input ref={linkField} type="url" aria-label="Optional reference link" placeholder="Paste a reference URL…" value={draft.link} onChange={e=>edit({link:e.target.value})} onCompositionStart={()=>{if(remix)isComposingRef.current=true}} onCompositionEnd={()=>{if(remix)isComposingRef.current=false}} onKeyDown={e=>{if(!remix||e.key!=='Enter')return;if(e.nativeEvent.isComposing||isComposingRef.current||e.keyCode===229||(!draft.text.trim()&&!draft.files.length))e.preventDefault()}} className="min-h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"/><IconButton name="close" label="Hide reference link" onClick={()=>setLinkOpen(false)}/></label>}{error&&<p role="status" className="px-2 pb-2 text-sm text-violet">{error}</p>}</div>
      <input ref={picker} type="file" hidden multiple accept={accepts[kind]} onChange={e=>{receive(Array.from(e.currentTarget.files||[]));e.currentTarget.value=''}}/>
      <div className="flex items-center gap-1 border-t border-line px-2 py-1.5"><PromptIconWithTooltip name="attach" label={attachLabel} tooltip={kind==='music'?attachLabel:undefined} onClick={()=>picker.current?.click()}/><PromptIconWithTooltip name="link" label={linkLabel} tooltip={kind==='music'?linkLabel:undefined} active={linkOpen} pressed={linkOpen} onClick={()=>setLinkOpen(true)}/>{kind==='music'&&<label className="min-w-0"><span className="sr-only">Creative task</span><select aria-label="Creative task" className="h-9 max-w-[180px] rounded-lg border border-line bg-bg px-2 text-xs font-bold text-ink outline-none focus:border-violet" value={draft.task} onChange={e=>edit({task:+e.target.value})}>{c.tasks.map(([t],i)=><option value={i} key={t}>{t}</option>)}</select></label>}<span className="flex-1"/><IconButton type="submit" name="up" label="Start creative workspace" disabled={!draft.text.trim()&&!draft.files.length} className="size-11 bg-gold text-[#251706] hover:bg-[#ffd25d]"/></div>
    </form>
    <div className="mt-4 flex flex-wrap justify-center gap-2">{experience.suggestions.map(([label,prompt])=><button type="button" key={label} className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-xs font-bold text-ink transition-colors hover:bg-soft hover:text-violet" onClick={()=>{edit({text:prompt});composer.current?.focus()}}><Icon name="sparkle" size={14}/>{label}</button>)}</div>
    <details className="mt-4 rounded-2xl border border-transparent open:border-line open:bg-card open:px-4"><summary className="mx-auto flex min-h-11 w-fit list-none items-center gap-2 rounded-full px-3 text-sm font-bold text-muted transition-colors hover:bg-soft hover:text-violet [&::-webkit-details-marker]:hidden"><Icon name="sliders" size={16}/>Creative preferences <Icon name="chevron" size={14}/></summary><div className="grid gap-3 pb-4 pt-2 sm:grid-cols-2">{(kind==='music'?musicFields:preferenceNames).map(p=><label key={p} className="grid gap-1 text-sm font-semibold">{p}<input className={input} value={draft.prefs[p]||''} onChange={e=>edit({prefs:{...draft.prefs,[p]:e.target.value}})} onCompositionStart={()=>{if(remix)isComposingRef.current=true}} onCompositionEnd={()=>{if(remix)isComposingRef.current=false}} onKeyDown={e=>{if(!remix||e.key!=='Enter')return;if(e.nativeEvent.isComposing||isComposingRef.current||e.keyCode===229)return;e.preventDefault();if(draft.text.trim()||(!draft.text&&draft.files.length>0))submit()}}/></label>)}</div></details>
    {pendingAudioFiles&&<AudioCopyrightModal files={pendingAudioFiles} onCancel={()=>setPendingAudioFiles(null)} onConfirm={()=>{const files=pendingAudioFiles;setPendingAudioFiles(null);add(files)}}/>}
  </main>
}

export function Loading({kind,cancel,complete}:{kind:Kind;cancel:()=>void;complete:()=>void}) {
  const [stage,setStage]=useState(0)
  const callback=useRef(complete)
  callback.current=complete
  useEffect(()=>{const tick=setInterval(()=>setStage(s=>Math.min(s+1,3)),650);const end=setTimeout(()=>callback.current(),2700);return()=>{clearInterval(tick);clearTimeout(end)}},[])
  return <main className="mx-auto flex min-h-[70dvh] w-[90%] flex-col items-center justify-center gap-5 text-center">
    <div aria-hidden="true" className="grid h-44 w-64 place-items-center rounded-[32px] border border-line bg-soft">{kind==='music'?<div className="flex h-20 items-center gap-2">{[31,55,38,74,98,56,81,42,60,31,52].map((h,i)=><span key={i} style={{height:h,animationDelay:`${i*-.12}s`}} className={`w-2.5 animate-[wave_1s_ease-in-out_infinite] rounded-full ${i%2?'bg-gold':'bg-violet'}`}/>)}</div>:<svg width="198" height="120" viewBox="0 0 198 120"><rect x="49" y="14" width="89" height="82" rx="13" fill="var(--ill-dark)" className="origin-center animate-[build-art_2s_ease-in-out_infinite]"/><circle cx="117" cy="65" r="33" fill="#FFBF26" className="origin-center animate-[build-art_2s_.3s_ease-in-out_infinite]"/><path d="M34 87C58 18 127 20 164 79" stroke="var(--ink)" fill="none" strokeWidth="2" strokeDasharray="270" className="animate-[draw-path_2s_ease-in-out_infinite]"/>{[[34,87],[98,37],[164,79]].map(([x,y])=><rect key={x} x={x-3} y={y-3} width="6" height="6" fill="var(--card)" stroke="var(--ink)"/>)}</svg>}</div>
    <span className={badge}>Prototype preview</span><h1 role="status" className="text-2xl font-extrabold md:text-4xl">{content[kind].loading[stage]}</h1><Button onClick={cancel}><Icon name="back" size={17}/> Back to prompt</Button>
  </main>
}

export function FilePicker({accept,onFiles,children}:{accept:string;onFiles:(files:File[])=>void;children:(open:()=>void)=>React.ReactNode}) {
  const el=useRef<HTMLInputElement>(null)
  return <><input type="file" ref={el} hidden multiple accept={accept} onChange={e=>{onFiles(Array.from(e.currentTarget.files||[]));e.currentTarget.value=''}}/>{children(()=>el.current?.click())}</>
}
