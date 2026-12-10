import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { Artwork, Icon } from './art'
import { ext, normalizeOwnershipSource, resolveFile, type Asset } from './studio'

export const input = 'w-full min-h-11 rounded-xl border border-line bg-bg px-3 py-2 text-sm text-ink placeholder:text-muted'
export const panel = 'rounded-3xl border border-line bg-card'
export const section = 'mx-auto w-[min(88%,1440px)] py-9 md:py-12'
export const heading = 'text-[clamp(36px,5vw,72px)] leading-[1.06] font-extrabold tracking-[-.06em]'
export const badge = 'inline-flex w-fit rounded-full bg-soft px-2.5 py-1 text-xs font-bold text-violet'
export const userTag = 'inline-flex w-fit items-center rounded-full bg-[var(--tag-user-bg)] px-2.5 py-1 text-xs font-bold text-[var(--tag-user-ink)]'
export const aiTag = 'inline-flex w-fit items-center rounded-full bg-[var(--tag-ai-bg)] px-2.5 py-1 text-xs font-bold text-[var(--tag-ai-ink)]'
export function sourceBadgeClass(source?:string):string {
  const normalized = normalizeOwnershipSource(source)
  if (normalized === 'AI suggestion' || normalized === 'AI starting point' || normalized === 'AI-suggested edit') return aiTag
  if (normalized === 'Your work' || normalized === 'Your edit' || normalized === 'Your original work' || normalized === 'User' || normalized === 'User-created content' || normalized === 'Original upload') return userTag
  return badge
}
export function OwnershipLegend() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const tooltipId = useId()
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open])
  return (
    <div ref={containerRef} className="relative flex items-center">
      <button
        type="button"
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-8 items-center gap-2.5 rounded-full border border-line bg-card px-3 py-1 text-xs font-semibold text-ink transition-colors hover:bg-soft"
      >
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-gold ring-1 ring-[#24212B]/15" />
          <span>Yours</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-[var(--tag-ai-ink)]" />
          <span>AI suggestion</span>
        </span>
      </button>
      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute top-full right-0 z-30 mt-1.5 w-64 rounded-xl border border-line bg-card p-2.5 text-xs leading-relaxed text-ink shadow-xl"
        >
          Violet means the AI suggested it. Edit or keep it and it becomes yours.
        </div>
      )}
    </div>
  )
}
export const styles = (gold=false) => `inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-bold transition-colors ${gold?'bg-gold text-[#251706] hover:bg-[#ffd25d]':'border border-line bg-card text-ink hover:bg-soft'}`
export function Button({gold=false,className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{gold?:boolean}) {return <button type="button" {...props} className={`${styles(gold)} ${className}`}/>}
export function IconButton({name,label,active=false,className='',...props}:ButtonHTMLAttributes<HTMLButtonElement>&{name:string;label:string;active?:boolean}) {
  return <button type="button" title={label} aria-label={label} {...props} className={`inline-grid min-h-11 min-w-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-soft ${active?'bg-soft text-violet':''} ${className}`}><Icon name={name} size={19}/></button>
}
export function Link({to,children,className='',onClick,current}:{to:string;children:ReactNode;className?:string;onClick?:()=>void;current?:'page'|'location'}) {
  return <a href={to} className={className} aria-current={current} onClick={e=>{if(e.button!==0||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return;e.preventDefault();onClick?.();go(to)}}>{children}</a>
}
type NavigationInterceptor = (to:string, after?:()=>void) => boolean
let navigationInterceptor:NavigationInterceptor|null=null
export function setNavigationInterceptor(fn:NavigationInterceptor|null){navigationInterceptor=fn}
export function navigateDirect(to:string){if(location.pathname+location.search!==to){history.pushState({},'',to);dispatchEvent(new PopStateEvent('popstate'));window.scrollTo(0,0)}}
export function go(to:string,after?:()=>void) {
  if(location.pathname+location.search===to){after?.();return}
  if(navigationInterceptor&&!navigationInterceptor(to,after))return
  navigateDirect(to)
  after?.()
}
export function Modal({title,close,wide=false,children}:{title:string;close:()=>void;wide?:boolean;children:ReactNode}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{const dialog=ref.current; const trigger=document.activeElement as HTMLElement|null;dialog?.showModal();return()=>{dialog?.close();trigger?.focus()}},[])
  return <dialog ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}} className={`m-auto max-h-[86dvh] overflow-auto rounded-3xl border border-line bg-card p-6 text-ink shadow-2xl backdrop:bg-[#120b23a0] md:p-8 ${wide?'w-[min(94%,920px)]':'w-[min(92%,560px)]'}`}><div className="mb-5 flex items-center justify-between gap-3"><h2 className="text-2xl font-extrabold tracking-tight">{title}</h2><IconButton name="close" label="Close dialog" onClick={close}/></div>{children}</dialog>
}
export const menuSurface = 'rounded-xl border border-[var(--menu-border)] bg-[var(--menu-bg)] p-1 text-[var(--menu-ink)] shadow-xl'
export const menuItemBase = 'flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm whitespace-nowrap transition-colors'
export const menuItem = `${menuItemBase} text-[var(--menu-ink)] hover:bg-[var(--menu-hover)]`
export const menuItemDanger = `${menuItemBase} font-bold text-[#E5484D] hover:bg-[#E5484D]/12 disabled:cursor-not-allowed disabled:opacity-40`
export function Menu({label,children,icon='more'}:{label:string;children:ReactNode;icon?:string}) {
  const ref=useRef<HTMLDetailsElement>(null)
  useEffect(()=>{const listener=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))ref.current?.removeAttribute('open')};document.addEventListener('pointerdown',listener);return()=>document.removeEventListener('pointerdown',listener)},[])
  return <details ref={ref} className="relative" onKeyDown={e=>{if(e.key==='Escape'){ref.current?.removeAttribute('open');ref.current?.querySelector('summary')?.focus()}}}><summary aria-label={label} title={label} className="grid size-11 list-none place-items-center rounded-full hover:bg-soft [&::-webkit-details-marker]:hidden">{icon==='avatar'?<span className="grid size-9 place-items-center rounded-full bg-soft text-sm font-extrabold text-violet">A</span>:<Icon name={icon}/>}</summary><div onClick={e=>{if((e.target as HTMLElement).closest('button,a')){ref.current?.removeAttribute('open');ref.current?.querySelector('summary')?.focus()}}} className={`absolute top-full right-0 z-30 mt-1 grid min-w-40 ${menuSurface}`}>{children}</div></details>
}
export function AssetMedia({asset}:{asset:Asset}) {
  const [url,setUrl]=useState<string|undefined>(asset.url)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{setUrl(asset.url);setFailed(false);let ignore=false;if(!asset.url)void resolveFile(asset).then(result=>{if(!ignore)setUrl(result)});return()=>{ignore=true}},[asset.id,asset.url])
  if(url&&!failed&&['Images','Sketches'].includes(asset.type)) return <img className="max-h-52 w-full rounded-xl object-contain" src={url} alt={asset.name} onError={()=>setFailed(true)}/>
  if(url&&!failed&&asset.type==='Audio') return <div className="space-y-2"><div className="flex h-8 items-center justify-center gap-1" aria-hidden="true">{Array.from({length:24},(_,n)=><span key={n} className="w-1 rounded-full bg-violet" style={{height:`${16+(n*39)%83}%`}}/>)}</div><audio className="w-full" controls preload="metadata" src={url} onError={()=>setFailed(true)}/></div>
  if(url&&!failed) return <a className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-violet underline" href={url} download={asset.name}><Icon name="download" size={16}/>Download original</a>
  return <div className="flex flex-col items-center gap-1"><Artwork kind={asset.type==='Documents'?'writing':asset.category} className="mx-auto h-20"/>{(failed||asset.source==='Original upload')&&<span className="text-sm text-muted">Preview unavailable</span>}</div>
}
export function Chips({files,remove}:{files:Asset[];remove?:(id:string)=>void}) {
  return <div className="flex flex-wrap gap-2">{files.map(f=><div key={f.id} className="inline-flex max-w-full items-center gap-2 rounded-xl border border-line bg-soft pl-3 pr-1"><Icon name="file" size={17}/><span className="max-w-40 truncate py-2 text-sm" title={f.name}>{f.name}<small className="ml-1.5 text-xs font-bold text-violet">{ext(f.name)}</small></span>{remove&&<IconButton name="close" label={`Remove ${f.name}`} onClick={()=>remove(f.id)}/>}</div>)}</div>
}
export function AudioCopyrightConsent({checked,onChange,className=''}:{checked:boolean;onChange:(checked:boolean)=>void;className?:string}) {
  const id=useId()
  return <div className={`space-y-1 ${className}`}>
    <p className="text-xs leading-snug text-muted">Only upload audio you own or have permission to use.</p>
    <label htmlFor={id} className="inline-flex cursor-pointer items-start gap-2 text-xs leading-snug font-semibold text-ink">
      <input id={id} type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"/>
      <span>I own this audio or have permission to use it.</span>
    </label>
  </div>
}
export const hasAudioFiles = (files:File[]) => files.some(f=>['mp3','wav','m4a'].includes(ext(f.name).toLowerCase()))
export function AudioCopyrightModal({files,onCancel,onConfirm}:{files:File[];onCancel:()=>void;onConfirm:()=>void}) {
  const [checked,setChecked]=useState(false)
  const audioNames=files.filter(f=>['mp3','wav','m4a'].includes(ext(f.name).toLowerCase())).map(f=>f.name)
  return <Modal title="Audio upload permission" close={onCancel}>
    <div className="space-y-4">
      {audioNames.length>0&&<p className="text-sm text-muted">Selected audio: <strong className="text-ink">{audioNames.join(', ')}</strong></p>}
      <AudioCopyrightConsent checked={checked} onChange={setChecked}/>
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button gold disabled={!checked} onClick={onConfirm}>Upload audio</Button>
      </div>
    </div>
  </Modal>
}

export type StickyColor = 'gold' | 'lavender' | 'rose' | 'green'

export const STICKY_COLORS: Record<
  StickyColor,
  {
    id: StickyColor
    label: string
    lightBg: string
    dotCssVar: string
  }
> = {
  gold: { id: 'gold', label: 'Gold', lightBg: '#FFF2CC', dotCssVar: 'var(--sticky-accent-gold)' },
  lavender: { id: 'lavender', label: 'Lavender', lightBg: '#F0E7FA', dotCssVar: 'var(--sticky-accent-lavender)' },
  rose: { id: 'rose', label: 'Rose', lightBg: '#FBE4E6', dotCssVar: 'var(--sticky-accent-rose)' },
  green: { id: 'green', label: 'Green', lightBg: '#E3F2E8', dotCssVar: 'var(--sticky-accent-green)' },
}

export const STICKY_COLOR_ORDER: readonly StickyColor[] = ['gold', 'lavender', 'rose', 'green']

export function normalizeStickyColor(color?: string): StickyColor {
  const c = (color || '').trim().toLowerCase()
  if (c === 'lavender' || c === 'violet' || c === 'purple' || c === '#f0e7fa') return 'lavender'
  if (c === 'rose' || c === 'pink' || c === 'red' || c === '#fbe4e6') return 'rose'
  if (c === 'green' || c === 'mint' || c === 'emerald' || c === '#e3f2e8') return 'green'
  return 'gold'
}

export interface StickyNoteProps {
  title: string
  text: string
  color?: string
  source?: string
  titleId?: string
  nodeId?: string
  isBoardNode?: boolean
  bodyPlaceholder: string
  selected?: boolean
  dragging?: boolean
  isArrowSource?: boolean
  cursorClass?: string
  style?: CSSProperties
  className?: string
  onCardPointerDown?: (e: ReactPointerEvent<HTMLElement>) => void
  onHeaderPointerDown?: (e: ReactPointerEvent<HTMLElement>) => void
  onHeaderKeyDown?: (e: ReactKeyboardEvent<HTMLElement>) => void
  onCardClick?: (e: ReactMouseEvent<HTMLElement>) => void
  onTitleChange?: (title: string) => void
  onTitleBlur?: (title: string) => void
  onTextChange?: (text: string) => void
  onTextBlur?: (text: string) => void
  onColorChange: (color: StickyColor) => void
  onDuplicate: () => void
  onExport: () => void
  onDelete: () => void
  onAskArtuvo: (draft: { title: string; text: string }) => void
  askDisabled?: boolean
  isSyncing?: boolean
  isSynced?: boolean
  onKeep?: () => void
  onDismiss?: () => void
  extraMenuItems?: ReactNode
  resizeHandle?: ReactNode
}

export function StickyNote({
  title,
  text,
  color,
  source,
  titleId,
  nodeId,
  isBoardNode,
  bodyPlaceholder,
  selected = false,
  dragging = false,
  isArrowSource = false,
  cursorClass = 'cursor-grab',
  style,
  className = '',
  onCardPointerDown,
  onHeaderPointerDown,
  onHeaderKeyDown,
  onCardClick,
  onTitleChange,
  onTitleBlur,
  onTextChange,
  onTextBlur,
  onColorChange,
  onDuplicate,
  onExport,
  onDelete,
  onAskArtuvo,
  askDisabled = false,
  isSyncing = false,
  isSynced = false,
  onKeep,
  onDismiss,
  extraMenuItems,
  resizeHandle,
}: StickyNoteProps) {
  const activeColor = normalizeStickyColor(color)
  const displaySource = normalizeOwnershipSource(source)
  const isAiSuggestion = displaySource === 'AI suggestion'

  const [draftTitle, setDraftTitle] = useState(title)
  const [draftText, setDraftText] = useState(text)
  const [menuOpen, setMenuOpen] = useState(false)
  const [colourPickerOpen, setColourPickerOpen] = useState(false)

  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)
  const menuContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setDraftTitle(title)
  }, [title])

  useEffect(() => {
    setDraftText(text)
  }, [text])

  useLayoutEffect(() => {
    const el = bodyRef.current
    if (!el) return
    el.style.minHeight = '0px'
    el.style.height = 'auto'
    const sh = Math.max(el.scrollHeight, 64)
    el.style.minHeight = `${sh}px`
    el.style.height = ''
  }, [draftText, style?.width, style?.minHeight])

  useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (!menuContainerRef.current?.contains(e.target as Node)) {
        setMenuOpen(false)
        setColourPickerOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setColourPickerOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen])

  const commitTitleIfChanged = () => {
    if (draftTitle !== title) {
      onTitleBlur?.(draftTitle)
    }
  }

  const commitTextIfChanged = () => {
    if (draftText !== text) {
      onTextBlur?.(draftText)
    }
  }

  const handleRenameClick = () => {
    setMenuOpen(false)
    setColourPickerOpen(false)
    requestAnimationFrame(() => {
      titleRef.current?.focus()
      titleRef.current?.select()
    })
  }

  const handleAskClick = () => {
    onAskArtuvo({ title: draftTitle, text: draftText })
  }

  const ringClass = isArrowSource
    ? 'ring-2 ring-violet shadow-xl z-20'
    : dragging
      ? 'ring-2 ring-violet shadow-xl z-30 cursor-grabbing'
      : selected
        ? 'ring-2 ring-violet shadow-lg z-20'
        : 'shadow-[0_3px_10px_rgba(33,16,61,0.06)] hover:shadow-md z-10'

  const badgeRingClass =
    displaySource === 'AI suggestion'
      ? 'ring-1 ring-[#7651A8]/20 [html[data-theme="dark"]_&]:ring-[#A77BE8]/35'
      : 'ring-1 ring-[#24212B]/15 [html[data-theme="dark"]_&]:ring-[#FFBF26]/30'

  return (
    <article
      {...(isBoardNode ? { 'data-board-node': '' } : {})}
      {...(nodeId ? { 'data-node-id': nodeId } : {})}
      onPointerDown={onCardPointerDown}
      onClick={onCardClick}
      style={{
        backgroundColor: `var(--sticky-bg-${activeColor})`,
        backgroundImage: `linear-gradient(var(--sticky-tint-${activeColor}), var(--sticky-tint-${activeColor}))`,
        borderTopWidth: '1px',
        borderRightWidth: '1px',
        borderBottomWidth: '1px',
        borderLeftWidth: 'var(--sticky-left-width)',
        borderTopStyle: isAiSuggestion ? 'dashed' : 'solid',
        borderRightStyle: isAiSuggestion ? 'dashed' : 'solid',
        borderBottomStyle: isAiSuggestion ? 'dashed' : 'solid',
        borderLeftStyle: 'solid',
        borderTopColor: 'var(--sticky-border)',
        borderRightColor: 'var(--sticky-border)',
        borderBottomColor: 'var(--sticky-border)',
        borderLeftColor: `var(--sticky-left-${activeColor})`,
        ...style,
      }}
      className={`flex flex-col gap-2.5 rounded-[16px] p-4 text-[var(--sticky-ink)] transition-shadow [html[data-theme='dark']_&]:[--tag-ai-ink:#D4BCFF] ${ringClass} ${cursorClass} ${className}`}
    >
      {/* Header: sticky note icon, optional editable title, colour dots, and "⋯" menu */}
      <div
        data-drag-handle={onHeaderPointerDown ? '' : undefined}
        onPointerDown={onHeaderPointerDown}
        onKeyDown={onHeaderKeyDown}
        className={`flex items-center gap-1.5 ${onHeaderPointerDown ? 'cursor-move touch-none' : ''}`}
      >
        <span
          aria-hidden="true"
          className="grid size-5 shrink-0 place-items-center text-[var(--sticky-ink)]/85"
        >
          <Icon name="note" size={16} />
        </span>

        <input
          ref={titleRef}
          id={titleId}
          type="text"
          value={draftTitle}
          data-no-drag="true"
          aria-label="Sticky note title"
          placeholder="Title (optional)"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const val = e.target.value
            setDraftTitle(val)
            onTitleChange?.(val)
          }}
          onBlur={commitTitleIfChanged}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              e.currentTarget.blur()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              setDraftTitle(title)
              e.currentTarget.blur()
            }
          }}
          className="min-w-0 flex-1 rounded-md bg-transparent px-1 py-0.5 text-[13px] font-extrabold leading-snug text-[var(--sticky-ink)] outline-none placeholder:font-semibold placeholder:text-[var(--sticky-placeholder)] placeholder:opacity-100 focus:bg-black/[0.04] [html[data-theme='dark']_&]:focus:bg-white/[0.06]"
        />

        <div
          data-no-drag="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="flex shrink-0 items-center gap-1"
        >
          {STICKY_COLOR_ORDER.map((key) => {
            const opt = STICKY_COLORS[key]
            const isCurrent = activeColor === key
            return (
              <button
                key={key}
                type="button"
                title={opt.label}
                aria-label={`Sticky colour ${opt.label}`}
                aria-pressed={isCurrent}
                onClick={() => onColorChange(key)}
                style={{ backgroundColor: opt.dotCssVar }}
                className={`size-3 shrink-0 rounded-full transition-transform ${
                  isCurrent
                    ? 'scale-110 ring-2 ring-[var(--sticky-ink)] ring-offset-1 ring-offset-transparent'
                    : 'opacity-75 hover:scale-110 hover:opacity-100'
                }`}
              />
            )
          })}
        </div>

        <div
          ref={menuContainerRef}
          data-no-drag="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="relative shrink-0"
        >
          <button
            type="button"
            aria-label={draftTitle.trim() ? `${draftTitle.trim()} actions` : 'Sticky note actions'}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title="Note options"
            onClick={() => {
              setMenuOpen((prev) => !prev)
              setColourPickerOpen(false)
            }}
            className="grid size-7 place-items-center rounded-lg text-[var(--sticky-ink)] transition-colors hover:bg-black/[0.07] [html[data-theme='dark']_&]:hover:bg-white/10"
          >
            <Icon name="more" size={16} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Sticky note menu"
              className={`absolute top-full right-0 z-40 mt-1 grid min-w-44 ${menuSurface}`}
            >
              <button type="button" role="menuitem" className={menuItem} onClick={handleRenameClick}>
                Rename
              </button>

              <button
                type="button"
                role="menuitem"
                aria-expanded={colourPickerOpen}
                className={`${menuItem} justify-between`}
                onClick={() => setColourPickerOpen((prev) => !prev)}
              >
                <span>Change colour</span>
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: STICKY_COLORS[activeColor].dotCssVar }}
                  className="size-3 rounded-full ring-1 ring-black/15"
                />
              </button>

              {colourPickerOpen && (
                <div className="grid grid-cols-2 gap-1 px-2 py-1.5" role="group" aria-label="Choose sticky colour">
                  {STICKY_COLOR_ORDER.map((key) => {
                    const opt = STICKY_COLORS[key]
                    const isCurrent = activeColor === key
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={isCurrent}
                        onClick={() => {
                          onColorChange(key)
                          setMenuOpen(false)
                          setColourPickerOpen(false)
                        }}
                        className={`flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-[var(--menu-ink)] transition-colors hover:bg-[var(--menu-hover)] ${
                          isCurrent ? 'bg-[var(--menu-hover)] font-bold' : ''
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: opt.dotCssVar }}
                          className="size-3 shrink-0 rounded-full ring-1 ring-black/15"
                        />
                        <span>{opt.label}</span>
                      </button>
                    )
                  })}
                </div>
              )}

              <button
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={() => {
                  setMenuOpen(false)
                  setColourPickerOpen(false)
                  onDuplicate()
                }}
              >
                Duplicate
              </button>

              <button
                type="button"
                role="menuitem"
                className={menuItem}
                onClick={() => {
                  setMenuOpen(false)
                  setColourPickerOpen(false)
                  onExport()
                }}
              >
                Export
              </button>

              {extraMenuItems && (
                <div
                  onClick={() => {
                    setMenuOpen(false)
                    setColourPickerOpen(false)
                  }}
                >
                  {extraMenuItems}
                </div>
              )}

              <div role="separator" className="my-1 h-px bg-[var(--menu-border)]" />

              <button
                type="button"
                role="menuitem"
                className={menuItemDanger}
                onClick={() => {
                  setMenuOpen(false)
                  setColourPickerOpen(false)
                  onDelete()
                }}
              >
                Delete
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Ownership tag under header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className={`${sourceBadgeClass(displaySource)} ${badgeRingClass}`}>{displaySource}</span>
        {isAiSuggestion && (onKeep || onDismiss) && (
          <div
            data-no-drag="true"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            className="flex items-center gap-1.5"
          >
            {onKeep && (
              <button
                type="button"
                onClick={onKeep}
                className="inline-flex min-h-7 items-center gap-1 rounded-lg bg-[var(--tag-ai-bg)] px-2 text-xs font-bold text-[var(--tag-ai-ink)] transition-colors hover:bg-[#7651A8] hover:text-white"
              >
                <Icon name="check" size={12} />
                Keep
              </button>
            )}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="inline-flex min-h-7 items-center rounded-lg px-2 text-xs font-bold text-[var(--sticky-ink)]/80 transition-colors hover:bg-black/5 hover:text-[var(--sticky-ink)] [html[data-theme='dark']_&]:hover:bg-white/10"
              >
                Dismiss
              </button>
            )}
          </div>
        )}
      </div>

      {/* Body text area: fills the rest of the card, grows with content, no inner scrollbars */}
      <textarea
        ref={bodyRef}
        rows={3}
        value={draftText}
        data-no-drag="true"
        aria-label={draftTitle.trim() ? `Edit ${draftTitle.trim()}` : 'Sticky note text'}
        placeholder={bodyPlaceholder}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const val = e.target.value
          setDraftText(val)
          onTextChange?.(val)
        }}
        onBlur={commitTextIfChanged}
        className="block w-full flex-1 resize-none overflow-hidden rounded-lg bg-transparent text-[13px] leading-[1.55] text-[var(--sticky-ink)] outline-none placeholder:text-[var(--sticky-placeholder)] placeholder:opacity-100"
      />

      {/* Footer: one "Ask Artuvo" button */}
      <div
        data-no-drag="true"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className={`flex items-center justify-between gap-2 border-t border-[var(--sticky-divider)] pt-2.5 ${
          resizeHandle ? 'pr-7' : ''
        }`}
      >
        <span aria-live="polite" className="text-[11px] font-semibold text-[var(--sticky-placeholder)]">
          {isSyncing ? 'Sending…' : isSynced ? 'Sent to chat' : ''}
        </span>
        <button
          type="button"
          disabled={!draftText.trim() || askDisabled || isSyncing}
          onClick={handleAskClick}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-[var(--sticky-btn-bg)] px-3 py-1.5 text-xs font-bold text-[var(--sticky-btn-ink)] transition-colors hover:bg-[var(--sticky-btn-hover)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="up" size={12} />
          {isSyncing ? 'Sending…' : 'Ask Artuvo'}
        </button>
      </div>

      {resizeHandle}
    </article>
  )
}

