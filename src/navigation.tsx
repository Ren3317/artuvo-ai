import { useEffect, useId, useRef, useState } from 'react'
import { Icon, LogoMark } from './art'
import type { Profile } from './hub'
import { Link, menuItem } from './ui'

export const appearances = [
  {value:'light',label:'Light mode',icon:'sun'},
  {value:'dark',label:'Dark mode',icon:'moon'},
  {value:'system',label:'System default',icon:'monitor'},
] as const
export type Appearance = typeof appearances[number]['value']

const destinations = [
  {label:'Home',to:'/',icon:'home'},
  {label:'Dashboard',to:'/dashboard',icon:'grid'},
  {label:'Pricing',to:'/pricing',icon:'card'},
] as const

function Tooltip({label}:{label:string}) {
  return <span aria-hidden="true" className="pointer-events-none invisible absolute top-1/2 left-full z-20 ml-3 -translate-y-1/2 rounded-lg border border-line bg-card px-2.5 py-1.5 text-sm font-semibold whitespace-nowrap text-ink opacity-0 shadow-md transition-opacity group-hover/rail:visible group-hover/rail:opacity-100 group-focus-visible/rail:visible group-focus-visible/rail:opacity-100">{label}</span>
}
const railButton = 'group/rail relative flex min-h-11 items-center rounded-xl text-sm font-semibold transition-colors hover:bg-soft'
type SidebarProps = {path:string; expanded:boolean; toggle:()=>void; mobile?:boolean; profile:Profile|null; logout:()=>void; appearance:Appearance; dark:boolean; setAppearance:(value:Appearance)=>void; onOpenContact:()=>void}

export function Sidebar({path,expanded,toggle,mobile=false,profile,logout,appearance,dark,setAppearance,onOpenContact}:SidebarProps) {
  const active=path.startsWith('/create/')?'/':path.startsWith('/workspace/')?'/dashboard':path
  const [popup,setPopup]=useState<'appearance'|'profile'|null>(null)
  const popupId=useId(), bottom=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!popup)return
    const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node&&!bottom.current?.contains(event.target))setPopup(null)}
    document.addEventListener('pointerdown',dismiss)
    return ()=>document.removeEventListener('pointerdown',dismiss)
  },[popup])
  const navigate=()=>{setPopup(null);if(mobile)toggle()}
  const rail=`${railButton} w-full ${expanded?'gap-3 px-3':'justify-center'}`
  const popover=`absolute z-20 grid gap-0.5 rounded-2xl border border-line bg-card p-1.5 shadow-xl ${expanded?'inset-x-0 bottom-full mb-2':'bottom-0 left-full ml-3 w-48'}`
  return <div className="flex min-h-full flex-col gap-3 p-[11px]">
    <div className={`flex ${expanded?'items-center justify-between gap-2':'flex-col items-center gap-2'}`}>
      <div className={`flex h-11 shrink-0 items-center gap-2.5 ${expanded?'pl-2':''}`} aria-label={expanded?undefined:'Artuvo'}>
        <LogoMark className="w-8 shrink-0"/>{expanded&&<span className="text-[24px] font-extrabold leading-none tracking-[-.055em]">Artuvo</span>}
      </div>
      <button type="button" autoFocus={mobile} className={`${railButton} w-11 shrink-0 justify-center text-muted`} aria-label={mobile?'Close navigation drawer':expanded?'Collapse sidebar':'Expand sidebar'} aria-expanded={!mobile?expanded:undefined} onClick={()=>{setPopup(null);toggle()}}><Icon name={mobile?'close':'panel'}/>{!expanded&&<Tooltip label="Expand sidebar"/>}</button>
    </div>
    <nav aria-label="Main navigation" className="grid gap-1">
      {destinations.map(({label,to,icon})=><Link key={to} to={to} current={path===to?'page':active===to?'location':undefined} className={`${rail} ${active===to?'bg-soft text-violet':'text-ink'}`} onClick={navigate}><Icon name={icon}/><span className={expanded?'':'sr-only'}>{label}</span>{!expanded&&<Tooltip label={label}/>}</Link>)}
    </nav>
    <div className="mt-auto grid gap-1 border-t border-line pt-3" ref={bottom} onKeyDown={event=>{if(event.key==='Escape'&&popup){event.preventDefault();event.stopPropagation();bottom.current?.querySelector<HTMLButtonElement>(`[data-popup="${popup}"]`)?.focus();setPopup(null)}}}>
      <div className="relative">
        <button type="button" data-popup="appearance" aria-expanded={popup==='appearance'} aria-controls={popup==='appearance'?popupId:undefined} onClick={()=>setPopup(popup==='appearance'?null:'appearance')} className={`${rail} ${popup==='appearance'?'bg-soft text-violet':''}`}><Icon name={dark?'moon':'sun'}/><span className={expanded?'':'sr-only'}>Appearance</span>{!expanded&&popup!== 'appearance'&&<Tooltip label="Appearance"/>}</button>
        {popup==='appearance'&&<div id={popupId} role="group" aria-label="Choose appearance" className={popover}>{appearances.map(({value,label,icon})=><button key={value} type="button" aria-pressed={value===appearance} className={`${menuItem} gap-2.5 ${value===appearance?'bg-soft font-bold text-violet':''}`} onClick={()=>{setAppearance(value);bottom.current?.querySelector<HTMLButtonElement>('[data-popup="appearance"]')?.focus();setPopup(null)}}><Icon name={icon} size={17}/>{label}{value===appearance&&<span className="ml-auto"><Icon name="check" size={15}/></span>}</button>)}</div>}
      </div>
      <div className="relative">
        <button type="button" data-popup="profile" aria-expanded={popup==='profile'} aria-controls={popup==='profile'?popupId:undefined} onClick={()=>setPopup(popup==='profile'?null:'profile')} className={`${rail} ${popup==='profile'||path==='/settings'?'bg-soft text-violet':''}`}>
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-soft text-xs font-extrabold text-violet ring-1 ring-inset ring-line">{profile?(profile.name.trim()||profile.email||'A')[0].toUpperCase():<Icon name="user" size={16}/>}</span>
          <span className={expanded?'':'sr-only'}>Profile</span>{!expanded&&popup!=='profile'&&<Tooltip label="Profile"/>}
        </button>
        {popup==='profile'&&<div id={popupId} role="group" aria-label="Profile actions" className={popover}>
          {profile&&<span className="truncate px-3 py-2 text-sm font-bold" title={profile.email}>{profile.name||profile.email}</span>}
          <Link to="/settings" className={menuItem} onClick={navigate}>Profile settings</Link>
          <button type="button" className={menuItem} onClick={()=>{navigate();onOpenContact()}}>Contact Artuvo</button>
          {profile?<button type="button" className={menuItem} onClick={()=>{navigate();logout()}}>Log out</button>:<><Link to="/login" className={menuItem} onClick={navigate}>Log in</Link><Link to="/signup" className={menuItem} onClick={navigate}>Create account</Link></>}
        </div>}
      </div>
    </div>
  </div>
}

export function NavigationDrawer({close,...props}:Omit<SidebarProps,'mobile'|'expanded'|'toggle'>&{close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null)
  const closeRef=useRef(close)
  closeRef.current=close
  useEffect(()=>{
    const dialog=ref.current
    dialog?.showModal()
    const desktop=window.matchMedia('(min-width: 48rem)')
    const resize=()=>{if(desktop.matches)closeRef.current()}
    desktop.addEventListener('change',resize)
    return ()=>{desktop.removeEventListener('change',resize);dialog?.close()}
  },[])
  return <dialog id="artuvo-navigation-drawer" ref={ref} aria-label="Studio navigation" className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[min(232px,88vw)] max-w-none overflow-y-auto border-r border-line bg-card text-ink shadow-xl backdrop:bg-[#120b2366]" onCancel={event=>{event.preventDefault();close()}} onClick={event=>{if(event.target===event.currentTarget)close()}}><Sidebar {...props} expanded mobile toggle={close}/></dialog>
}
