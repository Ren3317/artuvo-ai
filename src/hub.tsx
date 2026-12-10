import { useState, type ReactNode } from 'react'
import { Artwork, Icon } from './art'
import { FilePicker } from './create'
import { ProjectPrivacyModal } from './ai/creativeConsentUi'
import { assetTypes, capital, content, normalizeOwnershipSource, uid, type Asset, type Kind, type Project } from './studio'
import { AssetMedia, AudioCopyrightModal, badge, Button, go, hasAudioFiles, heading, IconButton, input, Link, Menu, menuItem, Modal, panel, section, sourceBadgeClass, styles } from './ui'

function Intro({title,description,action,kicker}:{title:string;description:string;action?:ReactNode;kicker:string}) {
  return <div className="mb-8 flex flex-wrap items-end justify-between gap-5"><div><span className={badge}>{kicker}</span><h1 className={`${heading} mt-4`}>{title}</h1><p className="mt-3 text-lg text-muted">{description}</p></div>{action}</div>
}
function Search({value,setValue,label}:{value:string;setValue:(s:string)=>void;label:string}){return <label className="flex min-w-0 flex-[1_1_180px] items-center gap-2 rounded-xl border border-line bg-card px-3 text-muted"><Icon name="search" size={19}/><input aria-label={label} placeholder={label} value={value} onChange={e=>setValue(e.target.value)} className="min-h-11 w-full min-w-0 rounded-lg text-sm text-ink placeholder:text-muted"/></label>}
function View({list,change}:{list:boolean;change:(b:boolean)=>void}){return <div className="flex rounded-full border border-line bg-card"><IconButton name="grid" label="Grid view" active={!list} aria-pressed={!list} onClick={()=>change(false)}/><IconButton name="list" label="List view" active={list} aria-pressed={list} onClick={()=>change(true)}/></div>}
const categories=['all','music','design','writing']
function Filters({value,onChange,all}:{value:string;onChange:(s:string)=>void;all:string}) {
  return <div className="my-4 flex flex-wrap gap-2">{categories.map(c=><Button key={c} aria-pressed={value===c} className={value===c?'bg-soft text-violet':''} onClick={()=>onChange(c)}>{c==='all'?all:capital(c)}</Button>)}</div>
}
function Rename({initial,title,close,save}:{initial:string;title:string;close:()=>void;save:(s:string)=>void}) {
  const [value,setValue]=useState(initial)
  return <Modal title={title} close={close}><form className="grid gap-4" onSubmit={e=>{e.preventDefault();if(value.trim())save(value.trim())}}><label className="grid gap-2 text-sm font-bold">Name<input autoFocus className={input} value={value} onChange={e=>setValue(e.target.value)} required/></label><Button gold type="submit" className="justify-self-end">Save name</Button></form></Modal>
}
function Empty({children}:{children:ReactNode}){return <div className={`${panel} col-span-full grid min-h-32 place-items-center p-6 text-center text-sm text-muted`}>{children}</div>}

export function Dashboard({projects,persistedProjects,assets,change,del,duplicate,showAssets,assetLibrary,onConsentUpdated}:{projects:Project[];persistedProjects:Project[];assets:Asset[];change:(p:Project)=>void;del:(id:string)=>Promise<{ok:boolean;error?:string}>;duplicate:(p:Project)=>void;showAssets:boolean;assetLibrary:ReactNode;onConsentUpdated:(result:{deletedEntireProject:boolean;nextProject?:Project;nextPersistedProjects:Project[];nextAssets:Asset[];statusMessage:string},projectId:string)=>void}) {
  const [query,setQuery]=useState(''),[cat,setCat]=useState('all'),[list,setList]=useState(false),[archived,setArchived]=useState(false),[sort,setSort]=useState('new')
  const [renaming,setRenaming]=useState<Project|null>(null),[deleting,setDeleting]=useState<Project|null>(null),[deleteError,setDeleteError]=useState(''),[deleteBusy,setDeleteBusy]=useState(false),[privacyProject,setPrivacyProject]=useState<Project|null>(null),[status,setStatus]=useState(''),[fresh,setFresh]=useState(false)
  const visible=projects.filter(p=>!!p.archived===archived&&(cat==='all'||cat===p.kind)&&p.title.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='new'?b.updated-a.updated:a.updated-b.updated)
  const href=(p:Project)=>`/workspace/${p.kind}?project=${encodeURIComponent(p.id)}`
  const views=[{label:'Projects',to:'/dashboard',icon:'grid',active:!showAssets},{label:'Saved assets',to:'/dashboard?view=assets',icon:'file',active:showAssets}]
  return <main className={section}><Intro kicker="Your studio" title="Welcome back, creator." description="Pick up where your imagination left off." action={<Button gold onClick={()=>setFresh(true)}><Icon name="plus" size={18}/>New Project</Button>}/>
    <nav aria-label="Dashboard views" className="mb-5 flex flex-wrap gap-2 border-b border-line">{views.map(({label,to,icon,active})=><Link key={to} to={to} current={active?'page':undefined} className={`-mb-px inline-flex min-h-11 items-center gap-2 rounded-t-lg border-b-2 px-3 text-sm font-bold hover:bg-soft ${active?'border-violet text-violet':'border-transparent text-muted'}`}><Icon name={icon} size={17}/>{label}</Link>)}</nav>
    {status&&<p role="status" className="mb-4 rounded-xl border border-line bg-card px-4 py-2.5 text-sm font-semibold text-violet">{status}</p>}
    <section aria-label="Projects" hidden={showAssets}>
    <div className="flex flex-wrap items-center gap-2"><Search value={query} setValue={setQuery} label="Search projects"/><select value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort projects" className={`${input} w-auto`}><option value="new">Last edited: newest</option><option value="old">Last edited: oldest</option></select><View list={list} change={setList}/></div>
    <Filters all="All Projects" value={cat} onChange={setCat}/>
    <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-xl font-extrabold">{archived?'Archived projects':'Recent projects'}</h2><Button aria-pressed={archived} onClick={()=>setArchived(!archived)}>{archived?'Show active':'Show archived'}</Button></div>
    <div className={list?'grid gap-3':'grid gap-5 sm:grid-cols-2 lg:grid-cols-3'}>{visible.map(p=>{const isPersisted=persistedProjects.some(saved=>saved.id===p.id);const consentLabel=p.consent?.status==='partial'?'Partial retention':p.consent?.status==='retained'||isPersisted?'Retained':p.consent?.status==='temporary'?'Temporary':'Starter';return <article key={p.id} className={`${panel} relative min-w-0 ${list?'flex items-center p-2':'p-3'}`}><Link to={href(p)} className={`group flex min-w-0 flex-1 rounded-2xl ${list?'flex-row items-center gap-3 pr-2':'flex-col gap-3'}`}><div className={`grid shrink-0 place-items-center rounded-2xl bg-soft ${list?'h-16 w-20':'h-36'}`}><Artwork kind={p.kind} className={`${list?'h-12':'h-28'} transition-transform group-hover:scale-105`}/></div><div className={list?'min-w-0':'px-2 pb-2 pr-11'}><div className="flex flex-wrap items-center gap-1.5"><span className={badge}>{capital(p.kind)}</span><span className="rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-muted">{consentLabel}</span></div><h3 className="mt-1 break-words font-extrabold">{p.title}</h3><p className="mt-1 text-sm text-muted">Edited {new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(p.updated)}</p></div></Link><div className={list?'':'absolute right-3 bottom-4'}><Menu label={`Options for ${p.title}`}><Link className={menuItem} to={href(p)}>Open</Link><button className={menuItem} onClick={()=>setRenaming(p)}>Rename</button><button className={menuItem} onClick={()=>{duplicate(p);setArchived(false)}}>Duplicate</button><button className={menuItem} onClick={()=>setPrivacyProject(p)}>Privacy &amp; consent</button><button className={menuItem} onClick={()=>change({...p,archived:!p.archived})}>{p.archived?'Unarchive':'Archive'}</button><button className={menuItem} onClick={()=>{setDeleteError('');setDeleting(p)}}>Delete</button></Menu></div></article>})}
    {!visible.length&&<Empty>No projects match this view.</Empty>}</div>
    </section>
    <section aria-label="Saved assets" hidden={!showAssets}>{assetLibrary}</section>
    {fresh&&<Modal title="Choose a creative pathway" close={()=>setFresh(false)}><div className="grid gap-2 sm:grid-cols-2">{(['music','design'] as const).map(kind=><Link to={`/create/${kind}`} className={`${panel} grid justify-items-center p-4 hover:bg-soft`} key={kind}><Artwork kind={kind} className="h-20"/><strong>{capital(kind)}</strong></Link>)}</div></Modal>}
    {renaming&&<Rename initial={renaming.title} title="Rename project" close={()=>setRenaming(null)} save={title=>{change({...renaming,title,updated:Date.now()});setRenaming(null)}}/>}
    {deleting&&<Modal title="Delete this project?" close={()=>{if(!deleteBusy){setDeleteError('');setDeleting(null)}}}><p className="mb-4 break-words text-muted">“{deleting.title}” and its project-only uploads will be permanently removed from this browser.</p>{deleteError&&<p role="alert" className="mb-4 rounded-xl bg-soft p-3 text-xs font-semibold text-violet">{deleteError}</p>}<div className="flex flex-wrap justify-end gap-2"><Button disabled={deleteBusy} onClick={()=>{setDeleteError('');setDeleting(null)}}>Cancel</Button><Button gold disabled={deleteBusy} onClick={async()=>{setDeleteBusy(true);setDeleteError('');const res=await del(deleting.id);setDeleteBusy(false);if(res.ok){setStatus(`Deleted “${deleting.title}” and verified removal from browser storage.`);setDeleting(null)}else{setDeleteError(res.error||'Could not verify deletion. Please retry.')}}}>{deleteBusy?'Deleting & verifying…':deleteError?'Retry deletion':'Delete project'}</Button></div></Modal>}
    {privacyProject&&<ProjectPrivacyModal project={privacyProject} persistedProjects={persistedProjects} assets={assets} close={()=>setPrivacyProject(null)} onUpdated={result=>{onConsentUpdated(result,privacyProject.id);setStatus(result.statusMessage)}}/>}
  </main>
}

export function AssetLibrary({assets,upload,change,remove,projects,add}:{assets:Asset[];upload:(files:File[])=>Asset[];change:(a:Asset)=>void;remove:(id:string)=>void;projects:Project[];add:(asset:Asset,project:Project)=>void}) {
  const [query,setQuery]=useState(''),[cat,setCat]=useState('all'),[list,setList]=useState(false),[type,setType]=useState('all'),[status,setStatus]=useState('')
  const [preview,setPreview]=useState<Asset|null>(null),[rename,setRename]=useState<Asset|null>(null),[organise,setOrganise]=useState<Asset|null>(null)
  const [target,setTarget]=useState(''),[pendingAudioUpload,setPendingAudioUpload]=useState<File[]|null>(null)
  const matches=assets.filter(a=>(cat==='all'||a.category===cat)&&(type==='all'||a.type===type)&&a.name.toLowerCase().includes(query.toLowerCase()))
  const commitUpload=(files:File[])=>{if(files.length){const added=upload(files);setStatus(added.length?`${added.length} ${added.length===1?'asset':'assets'} added to this browser.`:'No supported files selected.')}}
  return <><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-extrabold">Saved assets</h2><p className="mt-1 text-sm text-muted">Manage your uploads, references and saved ideas.</p></div><FilePicker accept=".mp3,.wav,.m4a,.pdf,.txt,.docx,.png,.jpg,.jpeg,.svg" onFiles={files=>{if(!files.length)return;if(hasAudioFiles(files)){setPendingAudioUpload(files)}else{commitUpload(files)}}}>{open=><Button gold onClick={open}><Icon name="attach" size={17}/>Upload</Button>}</FilePicker></div>
    <div className="flex flex-wrap items-center gap-2"><Search value={query} setValue={setQuery} label="Search assets"/><select aria-label="Asset type" className={`${input} w-auto`} value={type} onChange={e=>setType(e.target.value)}><option value="all">All asset types</option>{assetTypes.map(t=><option key={t}>{t}</option>)}</select><View list={list} change={setList}/></div><Filters all="All categories" value={cat} onChange={setCat}/><p role="status" className="mb-3 text-sm text-violet">{status}</p>
    <div className={list?'grid gap-3':'grid gap-4 sm:grid-cols-2 @min-[1060px]/studio:grid-cols-4'}>{matches.map(a=>{const assetSource=normalizeOwnershipSource(a.source);return <article key={a.id} className={`${panel} relative min-w-0 ${list?'flex items-center p-2':'p-3'}`}><button onClick={()=>{setPreview(a);setTarget('')}} className={`flex min-w-0 flex-1 rounded-2xl text-left ${list?'flex-row items-center gap-3':'w-full flex-col gap-3'}`}><div className={`grid shrink-0 place-items-center rounded-xl bg-soft ${list?'h-16 w-20':'h-28 w-full'}`}><Artwork kind={a.type==='Documents'?'writing':a.category} className={list?'h-12':'h-20'}/></div><div className={list?'min-w-0':'w-full min-w-0 px-1 pb-2 pr-10'}><span className={sourceBadgeClass(assetSource)}>{assetSource}</span><h3 className="mt-1 break-words font-extrabold">{a.name}</h3><p className="text-sm text-muted">{a.type} · {capital(a.category)}</p></div></button><div className={list?'':'absolute right-2 bottom-3'}><Menu label={`Options for ${a.name}`}><button className={menuItem} onClick={()=>{setPreview(a);setTarget('')}}>Preview / Add to project</button><button className={menuItem} onClick={()=>setRename(a)}>Rename</button><button className={menuItem} onClick={()=>setOrganise(a)}>Organise</button><button className={menuItem} onClick={()=>{remove(a.id);setStatus('Removed from saved assets. Copies in projects are unchanged.')}}>Remove</button></Menu></div></article>})}{!matches.length&&<Empty>No assets match your filters.</Empty>}</div>
    {preview&&<Modal title={preview.name} close={()=>setPreview(null)}><div className="mb-4 rounded-xl bg-soft p-4"><AssetMedia asset={preview}/></div><p className="mb-3 text-sm text-muted">{preview.type} · {normalizeOwnershipSource(preview.source)}</p><form className="grid gap-2" onSubmit={e=>{e.preventDefault();const project=projects.find(p=>p.id===target);if(project){add(preview,project);setStatus(`Added to ${project.title}.`);setPreview(null)}}}><label className="grid gap-1 text-sm font-bold">Add to existing project<select required className={input} value={target} onChange={e=>setTarget(e.target.value)}><option value="">Choose a project</option>{projects.filter(p=>!p.archived).map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></label><Button type="submit" gold className="justify-self-end" disabled={!target}>Add to project</Button></form></Modal>}
    {rename&&<Rename title="Rename asset" initial={rename.name} close={()=>setRename(null)} save={name=>{change({...rename,name});setRename(null)}}/>}
    {organise&&<Modal title="Organise asset" close={()=>setOrganise(null)}><div className="grid gap-3"><label className="grid gap-1 text-sm font-bold">Category<select className={input} value={organise.category} onChange={e=>setOrganise({...organise,category:e.target.value as Asset['category']})}>{categories.slice(1).map(c=><option key={c} value={c}>{capital(c)}</option>)}</select></label><label className="grid gap-1 text-sm font-bold">Asset type<select className={input} value={organise.type} onChange={e=>setOrganise({...organise,type:e.target.value})}>{assetTypes.map(t=><option key={t}>{t}</option>)}</select></label><Button gold className="justify-self-end" onClick={()=>{change(organise);setOrganise(null)}}>Save changes</Button></div></Modal>}
    {pendingAudioUpload&&<AudioCopyrightModal files={pendingAudioUpload} onCancel={()=>setPendingAudioUpload(null)} onConfirm={()=>{const files=pendingAudioUpload;setPendingAudioUpload(null);commitUpload(files)}}/>}
  </>
}

export function Templates({start}:{start:(kind:Kind,task:number,text:string)=>void}) {
  return <main className={section}><Intro kicker="Starting points" title="Every idea starts somewhere." description="Use a starting point and make it your own."/>
    {(['music','design'] as const).map(kind=><section className="mb-8" key={kind}><h2 className="mb-3 text-xl font-extrabold">{capital(kind)} templates</h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{content[kind].templates.map(([title,task,desc])=><article key={title} className={`${panel} flex flex-col p-4`}><div className="grid h-24 place-items-center rounded-xl bg-soft"><Artwork kind={kind} className="h-20"/></div><h3 className="mt-3 font-extrabold">{title}</h3><p className="my-2 grow text-sm text-muted">{desc}</p><Button className="mt-2 self-start" onClick={()=>start(kind,task,`${title}: `)}>Use Template <Icon name="arrow" size={16}/></Button></article>)}</div></section>)}<section className={`${panel} flex items-center gap-3 px-4 py-2`}><Artwork kind="writing" className="h-20"/><div><h2 className="text-lg font-extrabold">Writing templates</h2><span className={badge}>Coming soon</span></div></section>
  </main>
}
export type Profile={email:string;name:string;updates:boolean;private:boolean}
export function Auth({signup,enter}:{signup:boolean;enter:(profile:Profile)=>void}) {
  const [reset,setReset]=useState(false),[email,setEmail]=useState(''),[notice,setNotice]=useState('')
  const access=(address:string)=>{enter({email:address,name:address.split('@')[0],updates:false,private:true});go('/dashboard')}
  return <main className="mx-auto grid w-[min(90%,500px)] grow content-center py-8"><div className={`${panel} p-5 sm:p-8`}><Artwork kind="design" className="mx-auto h-24"/><div className="text-center"><span className={badge}>Demo account</span><h1 className="mt-3 text-4xl font-extrabold tracking-tight">{signup?'Create an account':'Welcome back.'}</h1><p className="mt-2 text-sm text-muted">Prototype sign-in only. Please don’t use a real password.</p></div><form className="mt-5 grid gap-3" onSubmit={e=>{e.preventDefault();access(email)}}><label className="grid gap-1 text-sm font-bold">Email address<input required type="email" className={input} value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label><label className="grid gap-1 text-sm font-bold">Password<input required type="password" className={input} autoComplete={signup?'new-password':'current-password'}/></label><button type="button" className="min-h-11 justify-self-end text-sm font-bold text-violet" onClick={()=>{setNotice('');setReset(true)}}>Forgot password?</button><Button type="submit" gold>{signup?'Create account':'Log in'}</Button></form><Button className="mt-3 w-full" onClick={()=>access('creator@example.com')}>Continue with Google · Demo</Button><p className="mt-4 text-center text-sm text-muted">{signup?'Already have an account?':'New to Artuvo?'} <Link className="inline-flex min-h-11 items-center font-extrabold text-violet" to={signup?'/login':'/signup'}>{signup?'Log in':'Sign up'}</Link></p></div>
    {reset&&<Modal title="Reset your password" close={()=>setReset(false)}><p className="mb-4 text-sm text-muted">No email is sent from this prototype.</p><form className="grid gap-3" onSubmit={e=>{e.preventDefault();setNotice('This demo doesn’t store passwords. You can log in with any demo password.')}}><label className="grid gap-1 text-sm font-bold">Email address<input type="email" required defaultValue={email} className={input}/></label><Button type="submit" gold className="justify-self-end">Preview reset</Button></form>{notice&&<p role="status" className="mt-3 text-sm text-violet">{notice}</p>}</Modal>}
  </main>
}

const CONTACT_TOPICS = [
  'Report an AI suggestion',
  'Data or privacy',
  'Billing',
  'Other',
] as const

const CONTACT_SUBMISSIONS_KEY = 'artuvo:contact-submissions'

export function ContactModal({profile,close}:{profile:Profile|null;close:()=>void}) {
  const [name,setName]=useState(profile?.name||'')
  const [email,setEmail]=useState(profile?.email||'')
  const [topic,setTopic]=useState<string>(CONTACT_TOPICS[0])
  const [message,setMessage]=useState('')
  const [submitted,setSubmitted]=useState(false)

  function handleSubmit(e:React.FormEvent) {
    e.preventDefault()
    if(!email.trim()||!message.trim())return
    try {
      const existingRaw=localStorage.getItem(CONTACT_SUBMISSIONS_KEY)
      const existing=existingRaw?JSON.parse(existingRaw):[]
      const list=Array.isArray(existing)?existing:[]
      const next=[...list,{id:uid(),name:name.trim(),email:email.trim(),topic,message:message.trim(),submittedAt:Date.now()}]
      localStorage.setItem(CONTACT_SUBMISSIONS_KEY,JSON.stringify(next))
    } catch { /* Browser storage may be restricted. */ }
    setSubmitted(true)
  }

  return <Modal title="Contact Artuvo" close={close}>
    {submitted?<div className="space-y-4">
      <p role="status" className="rounded-2xl bg-soft p-4 text-sm font-semibold text-ink">Thanks, the Artuvo team will get back to you.</p>
      <div className="flex justify-end">
        <Button gold onClick={close}>Done</Button>
      </div>
    </div>:<form className="grid gap-3" onSubmit={handleSubmit}>
      <label className="grid gap-1 text-sm font-bold">
        Name (optional)
        <input type="text" value={name} onChange={e=>setName(e.target.value)} className={input} placeholder="Your name"/>
      </label>
      <label className="grid gap-1 text-sm font-bold">
        Email
        <input type="email" required value={email} onChange={e=>setEmail(e.target.value)} className={input} placeholder="you@example.com"/>
      </label>
      <label className="grid gap-1 text-sm font-bold">
        Topic
        <select value={topic} onChange={e=>setTopic(e.target.value)} className={input}>
          {CONTACT_TOPICS.map(t=><option key={t} value={t}>{t}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm font-bold">
        Message
        <textarea required value={message} onChange={e=>setMessage(e.target.value)} className={`${input} min-h-28 resize-y`} placeholder="Tell us how we can help…"/>
      </label>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        <Button onClick={close}>Cancel</Button>
        <Button gold type="submit" disabled={!email.trim()||!message.trim()}>Send message</Button>
      </div>
    </form>}
  </Modal>
}

export function Settings({profile,change,logout,theme,persistedProjects,assets,onConsentUpdated,onOpenContact}:{profile:Profile|null;change:(profile:Profile)=>void;logout:()=>void;theme:ReactNode;persistedProjects:Project[];assets:Asset[];onConsentUpdated:(result:{deletedEntireProject:boolean;nextProject?:Project;nextPersistedProjects:Project[];nextAssets:Asset[];statusMessage:string},projectId:string)=>void;onOpenContact:()=>void}) {
  const [privacyProject,setPrivacyProject]=useState<Project|null>(null)
  const [status,setStatus]=useState('')
  return <main className={`${section} max-w-3xl`}><Intro kicker="Preferences" title="Account settings" description="Make this studio feel like yours."/><div className="grid gap-3">
    <section className={`${panel} p-5`}><h2 className="mb-3 font-extrabold">Profile</h2>{profile?<div className="grid gap-2 sm:grid-cols-2"><label className="grid gap-1 text-sm font-bold">Display name<input value={profile.name} onChange={e=>change({...profile,name:e.target.value})} className={input}/></label><label className="grid gap-1 text-sm font-bold">Email<input type="email" value={profile.email} onChange={e=>change({...profile,email:e.target.value})} className={input}/></label></div>:<Link to="/login" className={styles(true)}>Log in to demo account</Link>}</section>
    <section className={`${panel} flex items-center justify-between p-5`}><div><h2 className="font-extrabold">Appearance</h2><p className="text-sm text-muted">Switch studio theme.</p></div>{theme}</section>
    <section className={`${panel} space-y-3 p-5`}>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-soft text-violet"><Icon name="shield" size={18}/></span>
        <div>
          <h2 className="font-extrabold">Creative Consent &amp; Retained Data</h2>
          <p className="mt-0.5 text-sm text-muted">Review projects you consented to keep in this browser, delete specific session data, or withdraw retention consent.</p>
        </div>
      </div>
      {status&&<p role="status" className="rounded-xl bg-soft p-3 text-xs font-semibold text-violet">{status}</p>}
      {persistedProjects.length>0?<div className="grid gap-2">{persistedProjects.map(p=><div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-bg p-3"><div className="min-w-0"><strong className="block truncate text-sm font-extrabold">{p.title}</strong><span className="text-xs text-muted">{capital(p.kind)} · {p.consent?.status==='partial'?'Partial retention':'Retained with consent'} · Updated {new Intl.DateTimeFormat(undefined,{dateStyle:'medium'}).format(p.updated)}</span></div><Button onClick={()=>setPrivacyProject(p)}>Manage / withdraw consent</Button></div>)}</div>:<p className="rounded-xl bg-soft p-3 text-sm text-muted">No project sessions are currently retained in persistent browser storage.</p>}
      <div className="rounded-xl bg-soft p-3 text-xs leading-relaxed text-muted">
        <strong className="block text-ink">Scope &amp; limitations</strong>
        <p className="mt-1">Retained projects and approved uploads are stored locally in your browser (<code>localStorage</code> and <code>IndexedDB</code>). Deleting or withdrawing consent removes Artuvo&apos;s stored copies on this device, but cannot remotely erase prompts or files previously processed by the third-party Gemini API, and browser storage is not encrypted by Artuvo.</p>
      </div>
    </section>
    <section className={`${panel} flex flex-wrap items-center justify-between gap-3 p-5`}>
      <div>
        <h2 className="font-extrabold">Support</h2>
        <p className="mt-0.5 text-sm text-muted">Need help with your data, billing or an AI suggestion? Contact Artuvo.</p>
      </div>
      <Button onClick={onOpenContact}>Contact Artuvo</Button>
    </section>
    {profile&&<><section className={`${panel} p-5`}><h2 className="font-extrabold">Notifications</h2><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={profile.updates} onChange={e=>change({...profile,updates:e.target.checked})} className="size-5 accent-gold"/> Studio updates (preference only)</label></section><section className={`${panel} p-5`}><h2 className="font-extrabold">Privacy</h2><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={profile.private} onChange={e=>change({...profile,private:e.target.checked})} className="size-5 accent-gold"/> Prefer a private profile</label><p className="text-sm text-muted">Projects and uploads are stored in this browser, not shared.</p></section><Button className="justify-self-start" onClick={logout}>Log out</Button></>}
  </div>
  {privacyProject&&<ProjectPrivacyModal project={privacyProject} persistedProjects={persistedProjects} assets={assets} close={()=>setPrivacyProject(null)} onUpdated={result=>{onConsentUpdated(result,privacyProject.id);setStatus(result.statusMessage)}}/>}
  </main>
}
