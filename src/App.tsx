import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Icon, LogoMark } from './art'
import { CategoryPage, Home, Loading, Placeholder, PromptPage } from './create'
import { AssetLibrary, Auth, ContactModal, Dashboard, Settings, Templates, type Profile } from './hub'
import { appearances, NavigationDrawer, Sidebar, type Appearance } from './navigation'
import {
  collectProjectAssetIds,
  deleteAndRetainProjectData,
  hasUnsavedSessionChanges,
  readPersistedProjectsFromStorage,
  resetSampleProjectIfApplicable,
  retainProjectSession,
  STORAGE_KEYS,
  writePersistedAssetsWithVerification,
  type WorkspaceConsentBridge,
} from './ai/creativeConsent'
import { ExitConsentModal } from './ai/creativeConsentUi'
import { accepts, assetFrom, assetNode, capital, content, defaultDraft, ext, makeProject, sampleAssets, sampleProjects, uid, type Asset, type Draft, type Kind, type Project } from './studio'
import { Button, go, IconButton, input, Link, navigateDirect, section, setNavigationInterceptor, styles } from './ui'
import { Workspace } from './workspace'

const getLocation=()=>location.pathname+location.search
function useLocal<T,>(key:string,initial:()=>T) {
  const [value,setValue]=useState<T>(()=>{try {const saved=localStorage.getItem(`artuvo:${key}`);return saved?JSON.parse(saved):initial()}catch{return initial()}})
  useEffect(()=>{try{localStorage.setItem(`artuvo:${key}`,JSON.stringify(value,(k,v)=>k==='url'?undefined:v))}catch{/* Browser storage may be restricted. */}},[key,value])
  return [value,setValue] as const
}
function readPersistedAssetsFromStorage():Asset[] {
  try {
    const saved=localStorage.getItem(STORAGE_KEYS.assets)
    if(!saved)return sampleAssets
    const parsed=JSON.parse(saved)
    return Array.isArray(parsed)?(parsed as Asset[]):sampleAssets
  } catch {
    return sampleAssets
  }
}
function mergeInitialProjects(persisted:Project[],samples:Project[]):Project[] {
  const byId=new Map(persisted.map(p=>[p.id,p]))
  const missingSamples=samples.filter(s=>!byId.has(s.id))
  return [...persisted,...missingSamples]
}
function initialAppearance():Appearance {
  try {
    const previous=localStorage.getItem('artuvo:dark')
    if(previous==='true'||previous==='false')return previous==='true'?'dark':'light'
  } catch { /* Defaults to the device setting if browser storage is restricted. */ }
  return 'system'
}

export default function App() {
  const baselineSamplesRef=useRef<Project[]>(sampleProjects())
  const [url,setUrl]=useState(getLocation)
  const [appearance,setAppearance]=useLocal<Appearance>('appearance',initialAppearance)
  const [systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches)
  const [expanded,setExpanded]=useState(false)
  const [drawer,setDrawer]=useState(false)
  // Keep new drafts strictly in memory until the user grants session retention consent.
  const [drafts,setDrafts]=useState<Record<Kind,Draft>>(()=>({music:defaultDraft(),design:defaultDraft()}))
  const [persistedProjects,setPersistedProjects]=useState<Project[]>(readPersistedProjectsFromStorage)
  const [projects,setProjects]=useState<Project[]>(()=>mergeInitialProjects(readPersistedProjectsFromStorage(),baselineSamplesRef.current))
  const [persistedAssets,setPersistedAssets]=useState<Asset[]>(readPersistedAssetsFromStorage)
  const [assets,setAssets]=useState<Asset[]>(readPersistedAssetsFromStorage)
  const [profile,setProfile]=useLocal<Profile|null>('profile',()=>null)
  const [running,setRunning]=useState<{kind:Kind;draft:Draft}|null>(null)
  const [filesError,setFilesError]=useState('')
  const [contactOpen,setContactOpen]=useState(false)

  // Creative Consent exit interception & data management state
  const [exitPrompt,setExitPrompt]=useState<{projectId:string;pendingContinue:()=>void}|null>(null)
  const [exitBusy,setExitBusy]=useState(false)
  const [exitError,setExitError]=useState('')
  const [manageDataProjectId,setManageDataProjectId]=useState<string|null>(null)
  const [consentToast,setConsentToast]=useState('')
  const pendingAfterManageRef=useRef<(()=>void)|null>(null)
  const bypassGuardRef=useRef(false)
  const urlRef=useRef(url)
  const currentProjectRef=useRef<Project|undefined>(undefined)
  const persistedProjectsRef=useRef(persistedProjects)

  useEffect(()=>{
    const device=window.matchMedia('(prefers-color-scheme: dark)')
    const followDevice=()=>setSystemDark(device.matches)
    followDevice()
    device.addEventListener('change',followDevice)
    return ()=>device.removeEventListener('change',followDevice)
  },[])
  const dark=appearance==='dark'||(appearance==='system'&&systemDark)
  useLayoutEffect(()=>{document.documentElement.dataset.theme=dark?'dark':'light'},[dark])
  const rawPath=url.split('?')[0].replace(/\/$/,'')||'/'
  const path=rawPath==='/library'?'/dashboard':rawPath
  const query=new URLSearchParams(url.split('?')[1])
  useLayoutEffect(()=>{if(rawPath==='/library'){history.replaceState(history.state,'','/dashboard?view=assets');setUrl(getLocation())}},[rawPath])
  const parts=path.slice(1).split('/')
  const kind:Kind=parts[1]==='design'?'design':'music'
  const validKind=parts[1]==='design'||parts[1]==='music'
  const isDesignPrompt=parts[0]==='create'&&parts[1]==='design'&&(!parts[2]||parts[2]==='prompt')
  const isMusicPrompt=parts[0]==='create'&&parts[1]==='music'&&parts[2]==='prompt'
  const isPrompt=isDesignPrompt||isMusicPrompt
  const isWorkspace=parts[0]==='workspace'&&validKind
  const requestedId=query.get('project')
  const currentProject=isWorkspace?projects.find(p=>p.kind===kind&&p.id===(requestedId||`sample-${kind}`)):undefined

  useLayoutEffect(()=>{
    urlRef.current=url
    currentProjectRef.current=currentProject
    persistedProjectsRef.current=persistedProjects
  },[url,currentProject,persistedProjects])

  useEffect(()=>{
    const listener=()=>{
      const nextUrl=getLocation()
      const active=currentProjectRef.current
      if(
        !bypassGuardRef.current&&
        active&&
        nextUrl!==urlRef.current&&
        hasUnsavedSessionChanges(active,persistedProjectsRef.current,baselineSamplesRef.current)
      ){
        history.pushState(history.state,'',urlRef.current)
        setDrawer(false)
        setExitError('')
        setManageDataProjectId(null)
        setExitPrompt({
          projectId:active.id,
          pendingContinue:()=>{
            bypassGuardRef.current=true
            navigateDirect(nextUrl)
            bypassGuardRef.current=false
          },
        })
        return
      }
      setUrl(nextUrl)
      setRunning(null)
      setFilesError('')
      setDrawer(false)
      setExitPrompt(null)
      setExitError('')
      setManageDataProjectId(null)
      pendingAfterManageRef.current=null
    }
    window.addEventListener('popstate',listener)
    return()=>window.removeEventListener('popstate',listener)
  },[])

  useEffect(()=>{
    setNavigationInterceptor((to,after)=>{
      const active=currentProjectRef.current
      if(
        !bypassGuardRef.current&&
        active&&
        to!==urlRef.current&&
        hasUnsavedSessionChanges(active,persistedProjectsRef.current,baselineSamplesRef.current)
      ){
        setDrawer(false)
        setExitError('')
        setManageDataProjectId(null)
        setExitPrompt({
          projectId:active.id,
          pendingContinue:()=>{
            bypassGuardRef.current=true
            navigateDirect(to)
            after?.()
            bypassGuardRef.current=false
          },
        })
        return false
      }
      return true
    })
    return()=>setNavigationInterceptor(null)
  },[])

  useEffect(()=>{const name=currentProject?.title||(path==='/'?'ideation for creation':path==='/signup'?'Create account':path==='/login'?'Log in':capital(parts[1]||parts[0]));document.title=`Artuvo — ${name}`},[path,currentProject?.title])
  useEffect(()=>{if(!consentToast)return;const timer=window.setTimeout(()=>setConsentToast(''),5000);return()=>window.clearTimeout(timer)},[consentToast])

  const edit=(k:Kind,d:Partial<Draft>)=>setDrafts(all=>({...all,[k]:{...all[k],...d}}))
  function start(k:Kind,task:number,text?:string) {edit(k,{task:k==='design'?0:task,...(text!==undefined?{text}: {})});go(k==='design'?'/create/design':`/create/${k}/prompt`)}
  const upsertAsset=useCallback((asset:Asset,persist=false)=>{
    setAssets(old=>old.some(a=>a.id===asset.id)?old.map(a=>a.id===asset.id?asset:a):[asset,...old])
    if(persist){
      setPersistedAssets(old=>{
        const next=old.some(a=>a.id===asset.id)?old.map(a=>a.id===asset.id?asset:a):[asset,...old]
        writePersistedAssetsWithVerification(next,[])
        return next
      })
    }
  },[])
  const removeAsset=useCallback((id:string)=>{
    setAssets(old=>old.filter(a=>a.id!==id))
    setPersistedAssets(old=>{
      if(!old.some(a=>a.id===id))return old
      const next=old.filter(a=>a.id!==id)
      writePersistedAssetsWithVerification(next,[id])
      return next
    })
  },[])
  function upload(files:File[],k?:Kind,persistToLibrary=false){
    const types=k?accepts[k]:accepts.music+','+accepts.design
    const allowed=files.filter(f=>types.split(',').includes('.'+ext(f.name).toLowerCase()))
    const made=allowed.map(file=>assetFrom(file,k,persistToLibrary))
    if(persistToLibrary&&made.length){
      setAssets(old=>[...made,...old])
      setPersistedAssets(old=>{
        const next=[...made,...old]
        writePersistedAssetsWithVerification(next,[])
        return next
      })
    }
    return made
  }
  function uploadDraft(k:Kind,files:File[],task?:number) {
    const filesIn=upload(files,k)
    setDrafts(all=>({...all,[k]:{...all[k],task:k==='design'?0:(task??all[k].task),files:[...all[k].files,...filesIn]}}))
    if(task!==undefined){go(k==='design'?'/create/design':`/create/${k}/prompt`);if(filesIn.length!==files.length)setFilesError('Some files were skipped because their format is not supported.')}
  }
  function change(p:Project){setProjects(old=>old.some(project=>project.id===p.id)?old.map(project=>project.id===p.id?p:project):[p,...old])}
  function open(p:Project){go(`/workspace/${p.kind}?project=${encodeURIComponent(p.id)}`)}
  const logout=()=>{go('/',()=>setProfile(null))}

  function syncSavedProjectAssets(savedProject:Project){
    const projectFileIds=new Set(collectProjectAssetIds(savedProject))
    const liveProjectAssets=assets.filter(a=>a.id.startsWith(`${savedProject.id}-`)||projectFileIds.has(a.id))
    if(!liveProjectAssets.length)return
    setPersistedAssets(old=>{
      const byId=new Map(old.map(a=>[a.id,a]))
      let changed=false
      for(const a of liveProjectAssets){
        if(!byId.has(a.id)){
          byId.set(a.id,a)
          changed=true
        }
      }
      if(!changed)return old
      const next=[...byId.values()]
      writePersistedAssetsWithVerification(next,[])
      return next
    })
  }

  async function handleConfirmSaveSession(projectToSave:Project,afterSave?:()=>void){
    setExitBusy(true)
    setExitError('')
    const res=await retainProjectSession({project:projectToSave,persistedProjects})
    setExitBusy(false)
    if(!res.ok||!res.savedProject||!res.nextPersistedProjects){
      setExitError(res.error||'Could not verify saving your session. Please retry.')
      return
    }
    const saved=res.savedProject
    setPersistedProjects(res.nextPersistedProjects)
    setProjects(old=>old.some(p=>p.id===saved.id)?old.map(p=>p.id===saved.id?saved:p):[saved,...old])
    syncSavedProjectAssets(saved)
    setExitPrompt(null)
    setConsentToast(`Saved “${saved.title}” in this browser with your consent.`)
    afterSave?.()
  }

  async function handleDirectSaveFromWorkspace(projectToSave:Project){
    const res=await retainProjectSession({project:projectToSave,persistedProjects})
    if(!res.ok||!res.savedProject||!res.nextPersistedProjects){
      setExitError(res.error||'Could not verify saving your session. Please retry.')
      setExitPrompt({projectId:projectToSave.id,pendingContinue:()=>{}})
      return
    }
    const saved=res.savedProject
    setPersistedProjects(res.nextPersistedProjects)
    setProjects(old=>old.some(p=>p.id===saved.id)?old.map(p=>p.id===saved.id?saved:p):[saved,...old])
    syncSavedProjectAssets(saved)
    setConsentToast(`Saved “${saved.title}” in this browser with your consent.`)
  }

  function applyConsentUpdate(
    result:{deletedEntireProject:boolean;nextProject?:Project;nextPersistedProjects:Project[];nextAssets:Asset[];statusMessage:string},
    projectId:string,
    removeOnFullDelete=true,
  ){
    setPersistedProjects(result.nextPersistedProjects)
    setAssets(result.nextAssets)
    setPersistedAssets(old=>{
      const allowed=new Set(result.nextAssets.map(a=>a.id))
      return old.filter(a=>allowed.has(a.id))
    })
    if(result.deletedEntireProject){
      const resetSample=!removeOnFullDelete?resetSampleProjectIfApplicable(projectId):undefined
      if(resetSample){
        setProjects(old=>old.map(p=>p.id===projectId?resetSample:p))
      }else{
        setProjects(old=>old.filter(p=>p.id!==projectId))
      }
    }else if(result.nextProject){
      const nextProj=result.nextProject
      setProjects(old=>old.map(p=>p.id===projectId?nextProj:p))
    }
    setConsentToast(result.statusMessage)
  }

  async function handleDeleteProjectFromDashboard(id:string):Promise<{ok:boolean;error?:string}>{
    const target=projects.find(p=>p.id===id)
    if(!target)return {ok:false,error:'Project not found.'}
    const res=await deleteAndRetainProjectData({
      project:target,
      persistedProjects,
      assets,
      categoriesToDelete:[],
      deleteEntireSession:true,
      confirmRetention:true,
    })
    if(!res.ok){
      return {ok:false,error:res.error||'Could not verify project deletion.'}
    }
    setPersistedProjects(res.nextPersistedProjects)
    setAssets(res.nextAssets)
    setPersistedAssets(old=>{
      const allowed=new Set(res.nextAssets.map(a=>a.id))
      return old.filter(a=>allowed.has(a.id))
    })
    setProjects(old=>old.filter(p=>p.id!==id))
    return {ok:true}
  }

  const exitPromptProject=exitPrompt?projects.find(p=>p.id===exitPrompt.projectId):undefined
  const currentUnsaved=Boolean(currentProject&&hasUnsavedSessionChanges(currentProject,persistedProjects,baselineSamplesRef.current))
  const consentBridge:WorkspaceConsentBridge|undefined=currentProject?{
    hasUnsavedChanges:currentUnsaved,
    manageDataOpen:manageDataProjectId===currentProject.id,
    persistedProjects,
    assets,
    onRequestSave:()=>{void handleDirectSaveFromWorkspace(currentProject)},
    onCancelManageData:()=>{
      setManageDataProjectId(null)
      pendingAfterManageRef.current=null
    },
    onCompleteManageData:result=>{
      applyConsentUpdate(result,currentProject.id,true)
      setManageDataProjectId(null)
      const cont=pendingAfterManageRef.current
      pendingAfterManageRef.current=null
      cont?.()
    },
  }:undefined

  const theme=<select aria-label="Appearance" className={`${input} w-auto max-w-full`} value={appearance} onChange={e=>setAppearance(e.target.value as Appearance)}>{appearances.map(({value,label})=><option value={value} key={value}>{label}</option>)}</select>
  const navigationProps={path,profile,logout,appearance,dark,setAppearance,onOpenContact:()=>setContactOpen(true)}
  const drawerButton=<IconButton name="panel" label="Open navigation drawer" aria-haspopup="dialog" aria-expanded={drawer} aria-controls={drawer?'artuvo-navigation-drawer':undefined} className="md:hidden" onClick={()=>setDrawer(true)}/>

  let body:ReactNode
  if(currentProject&&consentBridge) body=<Workspace key={currentProject.id} project={currentProject} update={change} navigation={drawerButton} upload={upload} saveAsset={upsertAsset} removeAsset={removeAsset} consentBridge={consentBridge}/>
  else if(path==='/') body=<Home navigation={drawerButton} dark={dark} onToggleTheme={()=>setAppearance(dark?'light':'dark')}/>
  else if(path==='/create/writing') body=<Placeholder writing/>
  else if(path==='/pricing') body=<Placeholder/>
  else if(path==='/create/music') body=<CategoryPage key={kind} kind={kind} start={(task,text)=>start(kind,task,text)} upload={(task,files)=>uploadDraft(kind,files,task)}/>
  else if(isPrompt) body=running?<Loading kind={running.kind} cancel={()=>setRunning(null)} complete={()=>{const p:Project={...makeProject(running.kind,running.draft),consent:{status:'temporary',updatedAt:Date.now()}};change(p);setDrafts(all=>({...all,[running.kind]:defaultDraft()}));setRunning(null);open(p)}}/>:<><PromptPage key={kind} kind={kind} draft={drafts[kind]} edit={d=>edit(kind,d)} add={files=>uploadDraft(kind,files)} submit={()=>{if(drafts[kind].text.trim()||drafts[kind].files.length)setRunning({kind,draft:{...drafts[kind]}})}}/>{filesError&&<p role="status" className="mx-auto pb-5 text-sm text-violet">{filesError}</p>}</>
  else if(path==='/dashboard') body=<Dashboard projects={projects} persistedProjects={persistedProjects} assets={assets} change={change} del={handleDeleteProjectFromDashboard} duplicate={p=>change({...p,id:uid(),title:`${p.title} (copy)`,updated:Date.now(),archived:false,history:[...p.history,'Duplicated project'],consent:{status:'temporary',updatedAt:Date.now()}})} showAssets={rawPath==='/library'||query.get('view')==='assets'} onConsentUpdated={(res,projectId)=>applyConsentUpdate(res,projectId,false)} assetLibrary={<AssetLibrary assets={assets} upload={files=>upload(files,undefined,true)} change={a=>upsertAsset(a,true)} remove={removeAsset} projects={projects} add={(asset,p)=>change({...p,nodes:[...p.nodes,assetNode(asset,p.nodes.length)],updated:Date.now(),history:[...p.history,`Added ${asset.name} from saved assets`]})}/>}/>
  else if(path==='/templates') body=<Templates start={start}/>
  else if(path==='/login'||path==='/signup') body=<Auth key={path} signup={path==='/signup'} enter={next=>setProfile(old=>old?.email===next.email?old:next)}/>
  else if(path==='/settings') body=<Settings profile={profile} change={setProfile} logout={logout} theme={theme} persistedProjects={persistedProjects} assets={persistedAssets} onConsentUpdated={(res,projectId)=>applyConsentUpdate(res,projectId,false)} onOpenContact={()=>setContactOpen(true)}/>
  else body=<main className={section}><h1 className="mb-4 text-3xl font-extrabold">{isWorkspace?'Project not found':'Page not found'}</h1><Link to={isWorkspace?'/dashboard':'/'} className={styles(true)}><Icon name="back" size={17}/> {isWorkspace?'Back to Dashboard':'Back to Home'}</Link></main>

  return <div className={`min-h-dvh transition-[padding] duration-200 ease-out ${expanded?'md:pl-[232px]':'md:pl-[68px]'}`}>
    <aside aria-label="Studio sidebar" className={`fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-card transition-[width,background-color] duration-200 ease-out md:block ${expanded?'w-[232px]':'w-[68px]'}`}>
      <Sidebar key={path} {...navigationProps} expanded={expanded} toggle={()=>setExpanded(!expanded)}/>
    </aside>
    {drawer&&<NavigationDrawer {...navigationProps} close={()=>setDrawer(false)}/>}
    <div className="@container/studio flex min-h-dvh min-w-0 flex-col bg-bg transition-colors">
      {isPrompt?<header className="border-b border-line bg-card"><div className="mx-auto flex min-h-16 w-[min(94%,1470px)] flex-wrap items-center gap-2 py-1 sm:gap-4">{drawerButton}<div className="flex min-w-0 flex-1 items-center gap-1 text-sm text-muted">{kind==='design'?<><Link to="/" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-1 font-bold text-violet"><Icon name="back" size={17}/>Home</Link><span>/</span><span className="min-w-0 break-words">Design Studio</span></>:<><Link to={`/create/${kind}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-1 font-bold text-violet"><Icon name="back" size={17}/>Home</Link><span>/</span><span className="min-w-0 break-words">{content[kind].tasks[drafts[kind].task][0]}</span></>}</div>{running&&<Button onClick={()=>setRunning(null)}>Cancel</Button>}</div></header>:path!=='/'&&!currentProject&&<div className="flex items-center gap-2 px-3 pt-2 md:hidden">{drawerButton}<span className="inline-flex items-center gap-2 text-lg font-extrabold tracking-tight"><LogoMark className="w-7"/>Artuvo</span></div>}
      {body}
    </div>
    {exitPrompt&&exitPromptProject&&<ExitConsentModal projectTitle={exitPromptProject.title} busy={exitBusy} error={exitError} onSaveSession={()=>{void handleConfirmSaveSession(exitPromptProject,exitPrompt.pendingContinue)}} onManageData={()=>{pendingAfterManageRef.current=exitPrompt.pendingContinue;setManageDataProjectId(exitPromptProject.id);setExitPrompt(null);setExitError('')}} onCancelExit={()=>{setExitPrompt(null);setExitError('');pendingAfterManageRef.current=null}}/>}
    {consentToast&&<p role="status" className="fixed right-4 bottom-4 z-50 max-w-md rounded-2xl border border-violet/40 bg-card px-4 py-2.5 text-xs font-semibold text-ink shadow-xl">{consentToast}</p>}
    {contactOpen&&<ContactModal profile={profile} close={()=>setContactOpen(false)}/>}
  </div>
}
