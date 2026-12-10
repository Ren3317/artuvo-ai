import { memo, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { Mp3Encoder } from '@breezystack/lamejs'
import { FilePicker } from './create'
import { Icon } from './art'
import { accepts, ext, getStoredFile, normalizeOwnershipSource, resolveFile, uid, type Asset, type AudioClip, type Kind, type MusicProjectData, type Project, type StoryboardArrowEdge, type StoryboardCanvas, type StoryboardCardKind, type StoryboardFreeformCard, type StoryboardToolState } from './studio'
import { aiTag, AudioCopyrightConsent, AudioCopyrightModal, badge, Button, hasAudioFiles, IconButton, input, Link, Modal, normalizeStickyColor, OwnershipLegend, sourceBadgeClass, STICKY_COLORS } from './ui'
import { requestAiPartner, requestAiPartnerStream } from './ai/client'
import { AiErrorBanner, AiThinkingIndicator, scrollChatToMessageTop, scrollChatToRevealElement } from './ai/chatFeedback'
import { ConsentPromptCard, executeConsentAction, type ConsentAction } from './ai/consent'
import type { WorkspaceConsentBridge } from './ai/creativeConsent'
import { CreativeDataManagerPanel } from './ai/creativeConsentUi'
import { buildProjectAiContext, collectProjectAttachments, collectRemixAttachments, isRemixingEditRequest, selectRemixAudioTargets } from './ai/contextBuilder'
import { routeAssistant } from './ai/router'
import type { AiAudioTimelineActionPayload, AiConversationEntry, AiResponseChoice, AiStructuredSuggestion, AiSuggestionStatus, StoryboardToolId } from './ai/types'
import { analyzeRelevantStoryboardTools, getDefaultStoryboardCardPosition, STORYBOARD_OPENED_MESSAGE, STORYBOARD_TOOL_CATALOG, type StoryboardToolCard } from './storyboardTools'
import { InteractiveStoryboardToolBody } from './storyboardToolsUi'
import { CARD_LABEL_BY_KIND, formatFreeformCardOutput, FreeformCanvasCardView, StoryboardArrowsLayer, StoryboardFloatingToolbar, type CanvasToolMode } from './storyboardCanvasToolbar'
import { CanvasTabBar, CanvasTabMenu, DeleteCanvasModal, escapeSvgText, getDuplicateCanvasName, getNextCanvasName, sanitizeExportFileBase, triggerFileDownload, type CanvasTabMenuState } from './canvasTabs'

type Props={project:Project;update:(project:Project)=>void;navigation:ReactNode;upload:(files:File[],kind:Kind)=>Asset[];saveAsset:(asset:Asset,persist?:boolean)=>void;removeAsset?:(id:string)=>void;consentBridge:WorkspaceConsentBridge}
const fallbackMusic=(project:Project):MusicProjectData=>({
  emotions:['Anticipation','Tension','Release'],
  sections:['Opening','Development','Turning Point','Climax','Resolution'].map(title=>({id:uid(),title,note:'',references:[]})),
  notes:'',
  clips:project.original.files.filter(file=>file.type==='Audio').map((file,index)=>({id:uid(),assetId:file.id,name:file.name,track:index,start:index*8,duration:24,trimStart:0,trimEnd:0,volume:85,fadeIn:0,fadeOut:0,speed:1,source:'Original upload'})),
  markers:[],bpm:120,duration:180,
})
const smallButton='inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-violet hover:bg-soft disabled:opacity-40'

type StoredChoice=AiResponseChoice&{status?:'accepted'|'rejected'}
type ChatMessageEntry=AiConversationEntry&{
  choices?:StoredChoice[]
  quickReplyUsed?:boolean
}

const STORYBOARD_TOOL_BY_ID=new Map(STORYBOARD_TOOL_CATALOG.map(tool=>[tool.id,tool]))

const KNOWN_SECTION_HEADING_RE=
  /(?:\*\*|__)\s*(What I hear|What['’]s working|What['’]s unclear|Ideas to try|One thing to try|Next step)(:?)\s*(?:\*\*|__)(:?)/gi

function formatAiReplyMarkdown(rawText:string):string{
  if(!rawText)return ''
  let text=rawText.replace(/\r\n?/g,'\n')
  text=text.replace(KNOWN_SECTION_HEADING_RE,(_match,heading:string,colonIn:string,colonOut:string)=>{
    const colon=colonIn||colonOut?':':''
    return `\n\n**${heading}${colon}**\n\n`
  })
  text=text.replace(/([^\n])\n[ \t]*(\*\*[^*\n]{2,45}\*\*)[ \t]*\n([^\n])/g,'$1\n\n$2\n\n$3')
  text=text.replace(/^[ \t]*(\*\*[^*\n]{2,45}\*\*)[ \t]*\n([^\n])/gm,'$1\n\n$2')
  text=text.replace(/([^\n])\n[ \t]*(\*\*[^*\n]{2,45}\*\*)[ \t]*$/gm,'$1\n\n$2')
  return text.replace(/\n{3,}/g,'\n\n').trim()
}

function continueOrderedLists(){
  return (tree:{children?:unknown[]})=>{
    let nextIndex=1
    const walk=(node:{type?:string;ordered?:boolean;start?:number;children?:unknown[]})=>{
      if(!node||!Array.isArray(node.children))return
      for(const rawChild of node.children){
        const child=rawChild as {type?:string;ordered?:boolean;start?:number;children?:unknown[]}
        if(child.type==='list'&&child.ordered){
          const itemCount=Array.isArray(child.children)?child.children.length:0
          if(typeof child.start!=='number'||child.start<=1){
            child.start=nextIndex
          }else{
            nextIndex=Math.max(nextIndex,child.start)
            child.start=nextIndex
          }
          nextIndex+=itemCount
        }else{
          walk(child)
        }
      }
    }
    walk(tree)
  }
}

const chatMarkdownHeadingClass='pt-1.5 first:pt-0 text-[13.5px] font-extrabold leading-snug tracking-tight text-ink'

const chatMarkdownComponents:Components={
  h1:({children})=><h3 className={chatMarkdownHeadingClass}>{children}</h3>,
  h2:({children})=><h3 className={chatMarkdownHeadingClass}>{children}</h3>,
  h3:({children})=><h3 className={chatMarkdownHeadingClass}>{children}</h3>,
  h4:({children})=><h4 className={chatMarkdownHeadingClass}>{children}</h4>,
  h5:({children})=><h5 className={chatMarkdownHeadingClass}>{children}</h5>,
  h6:({children})=><h6 className={chatMarkdownHeadingClass}>{children}</h6>,
  p:({children})=><p className="break-words leading-relaxed">{children}</p>,
  strong:({children})=><strong className="font-extrabold text-ink">{children}</strong>,
  em:({children})=><em className="italic">{children}</em>,
  ul:({children})=><ul className="list-disc space-y-1.5 pl-5 text-ink">{children}</ul>,
  ol:({children,start})=><ol start={start} className="list-decimal space-y-1.5 pl-5 text-ink">{children}</ol>,
  li:({children})=><li className="space-y-1 break-words [&>ol]:mt-1.5 [&>ul]:mt-1.5">{children}</li>,
  a:({href,children})=>{
    const safeHref=href&&/^(https?:|mailto:|\/)/i.test(href)?href:undefined
    if(!safeHref)return <span className="underline">{children}</span>
    return <a href={safeHref} target="_blank" rel="noopener noreferrer" className="font-semibold text-violet underline underline-offset-2 hover:opacity-80">{children}</a>
  },
  code:({children,className})=><code className={`rounded bg-soft px-1 py-0.5 font-mono text-[12px] text-ink ${className||''}`}>{children}</code>,
  pre:({children})=><pre className="overflow-x-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-xs text-ink [&_code]:bg-transparent [&_code]:p-0">{children}</pre>,
  blockquote:({children})=><blockquote className="space-y-1.5 border-l-2 border-violet pl-3 text-muted">{children}</blockquote>,
  hr:()=><hr className="border-line"/>,
}

function ChatReplyMarkdown({text,className='text-sm leading-relaxed'}:{text:string;className?:string}){
  const formatted=formatAiReplyMarkdown(text)
  if(!formatted)return null
  return (
    <div className={`space-y-3 text-ink ${className}`}>
      <Markdown remarkPlugins={[remarkBreaks,continueOrderedLists]} components={chatMarkdownComponents}>
        {formatted}
      </Markdown>
    </div>
  )
}

function normalizeForComparison(value:string):string{
  return value
    .toLowerCase()
    .replace(/[*_`#[\]()]/g,' ')
    .replace(/[^a-z0-9\s]/g,' ')
    .replace(/\s+/g,' ')
    .trim()
}

function getDistinctLimitationsNote(limitationsNote?:string,replyText?:string):string|null{
  const note=(limitationsNote||'').replace(/\s+/g,' ').trim()
  if(!note)return null
  const reply=(replyText||'').trim()
  if(!reply)return note

  const normNote=normalizeForComparison(note)
  const normReply=normalizeForComparison(reply)
  if(!normNote)return null
  if(normReply.includes(normNote))return null
  if(normNote.includes('metadata')&&normReply.includes('metadata'))return null
  if(
    (normNote.includes('audio')||normNote.includes('hear')||normNote.includes('listen'))&&
    (normReply.includes('cannot hear')||
      normReply.includes('cant hear')||
      normReply.includes('cannot listen')||
      normReply.includes('cant listen')||
      normReply.includes('no audio'))
  ){
    return null
  }

  const stopWords=new Set([
    'that','this','with','from','your','have','been','were','only','some',
    'could','would','cannot','cant','they','them','their','about','because',
    'which','when','where','there','here','will','into','more','than','also',
  ])
  const noteWords=normNote.split(' ').filter(w=>w.length>=4&&!stopWords.has(w))
  if(noteWords.length===0)return null
  const overlapCount=noteWords.filter(w=>normReply.includes(w)).length
  if(overlapCount/noteWords.length>=0.65)return null
  return note
}

function isQuestionAlreadyInReply(candidate:string,replyText:string):boolean{
  const normCandidate=normalizeForComparison(candidate)
  if(!normCandidate)return false
  const normReply=normalizeForComparison(replyText)
  if(!normReply)return false
  if(normReply.includes(normCandidate))return true
  const questions=replyText.match(/[^.!?\n]*\?/g)||[]
  const lastQuestion=questions.at(-1)
  if(lastQuestion){
    const normLast=normalizeForComparison(lastQuestion)
    if(normLast&&(normLast.includes(normCandidate)||normCandidate.includes(normLast))){
      return true
    }
  }
  return false
}

function isRefusalLegalHealthOrSafetyReply(text:string):boolean{
  if(!text)return false
  return (
    /\bfindahelpline\.com\b|\bcrisis\s+line\b|\bemergency\s+(?:number|services|help)\b|\bsafe\s+right\s+now\b|\bself[- ]harm\b|\bsuicide\b|\bhurt\s+(?:yourself|someone)\b/i.test(text)||
    /\bnot\s+a\s+(?:therapist|doctor|medical|financial)\b|\b(?:doctor|counsellor|counselor|therapist|qualified\s+financial\s+adviser|financial\s+adviser)\b|\bmedical\s+(?:care|advice|emergency)\b|\bchest\s+pain\b|\bdifficulty\s+breathing\b/i.test(text)||
    /\bnot\s+a\s+lawyer\b|\blegal\s+(?:advice|aid|notice|reply|replies)\b|\bcopyright\s+(?:dispute|reporting|infringement)\b|\bfreelancer\s+association\b|\bresponse\s+deadline\b|\bdisputed\s+work\b/i.test(text)||
    /\boutside\s+(?:my|creative)\s+(?:focus|scope|support)\b|\bforbids?\s+ai\b|\bfalse\s+ai[- ]use\b|\bcontact\s+artuvo\b|\bwriting\s+is\s+not\s+available\b|\b(?:can't|cannot|won't|decline\s+to|unable\s+to)\s+(?:help\s+with|assist\s+with|fulfil|generate|draft\s+legal|reproduce|trace|copy|imitate|bypass|investigate|delete\s+data|process\s+refunds|give\s+(?:medical|legal|financial)\s+advice)\b/i.test(text)
  )
}

function filterDisplayChoices(choices:StoredChoice[]|undefined,replyText:string):StoredChoice[]{
  if(!Array.isArray(choices)||choices.length===0)return []
  if(isRefusalLegalHealthOrSafetyReply(replyText))return []
  return choices
    .filter(choice=>{
      const trimmedText=(choice.text||'').trim()
      if(!trimmedText||/[?？]$/.test(trimmedText))return false
      if(isQuestionAlreadyInReply(trimmedText,replyText))return false
      if(choice.title&&isQuestionAlreadyInReply(choice.title,replyText))return false
      return true
    })
    .slice(0,3)
}

function WorkspaceHeader({project,navigation,update,hasUnsavedChanges,confirmTitleOnEnter=false,onCommitTitle,children}:{project:Project;navigation:ReactNode;update:(p:Project)=>void;hasUnsavedChanges:boolean;confirmTitleOnEnter?:boolean;onCommitTitle?:(title:string)=>void;children?:ReactNode}) {
  const titleComposingRef=useRef(false)
  return <header className="z-20 flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-card px-2 py-1.5 sm:px-4">
    {navigation}<Link to="/dashboard" className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-extrabold"><Icon name="back" size={17}/><span className="hidden sm:inline">Dashboard</span></Link>
    <input aria-label="Project title" key={project.title} defaultValue={project.title} onCompositionStart={()=>{if(confirmTitleOnEnter)titleComposingRef.current=true}} onCompositionEnd={()=>{if(confirmTitleOnEnter)titleComposingRef.current=false}} onKeyDown={e=>{if(!confirmTitleOnEnter||e.key!=='Enter')return;if(e.nativeEvent.isComposing||titleComposingRef.current||e.keyCode===229)return;e.currentTarget.blur()}} onBlur={e=>{const title=e.target.value.trim();if(title&&title!==project.title){if(onCommitTitle)onCommitTitle(title);else update({...project,title,updated:Date.now(),history:[...project.history,'Renamed project']})}}} className="min-h-11 min-w-[130px] flex-1 rounded-lg px-2 text-sm font-extrabold"/>
    <span className="hidden text-xs text-muted lg:inline">{hasUnsavedChanges?(project.consent?.status==='temporary'?'Temporary session':'Unsaved changes'):'Saved locally'}</span>{children}
  </header>
}
function SideHeading({title,subtitle,close}:{title:string;subtitle?:string;close:()=>void}) {
  return <div className="flex items-center justify-between border-b border-line px-4 py-2"><div><h2 className="text-sm font-extrabold">{title}</h2>{subtitle&&<p className="text-xs text-muted">{subtitle}</p>}</div><IconButton name="panel" label={`Collapse ${title}`} onClick={close}/></div>
}

export function MusicWorkspace(props:Props) {
  return props.project.original.task===1?<RemixWorkspace {...props}/>:<SongwritingWorkspace {...props}/>
}

function SongwritingExportDialog({
  project,
  canvases,
  activeId,
  storyboardTools,
  targetCanvasId,
  targetCardId,
  close,
}: {
  project: Project
  canvases: StoryboardCanvas[]
  activeId: string
  storyboardTools: StoryboardToolCard[]
  targetCanvasId?: string | null
  targetCardId?: string | null
  close: () => void
}) {
  const active = canvases.find((canvas) => canvas.id === (targetCanvasId || activeId)) || canvases[0]
  const hasTargetCard = Boolean(targetCardId && active.freeformCards.some((card) => card.id === targetCardId))
  const [scope, setScope] = useState<'selected' | 'current' | 'canvases' | 'project'>(hasTargetCard ? 'selected' : 'current')
  const [canvasIds, setCanvasIds] = useState<string[]>([active.id])
  const [format, setFormat] = useState<'png' | 'jpeg' | 'json' | 'pdf' | 'zip'>('png')
  const included: StoryboardCanvas[] =
    scope === 'selected' && hasTargetCard
      ? [
          {
            ...active,
            freeformCards: active.freeformCards.filter((card) => card.id === targetCardId),
            arrows: [],
            includeAutoTools: false,
          },
        ]
      : scope === 'current'
        ? [active]
        : scope === 'canvases'
          ? canvases.filter((canvas) => canvasIds.includes(canvas.id))
          : canvases
  const getToolsForTab = (tab: StoryboardCanvas) =>
    tab.includeAutoTools === false ? [] : storyboardTools
  const count = included.reduce(
    (sum, tab) => sum + tab.freeformCards.length + getToolsForTab(tab).length,
    0,
  )
  const toggleCanvas = (id: string) =>
    setCanvasIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]))

  function exportData() {
    included.forEach((tab, index) => {
      const toolsForTab = getToolsForTab(tab)
      const payload = {
        project: project.title,
        canvas: tab.name,
        scope,
        exportedAt: new Date().toISOString(),
        freeformCards: tab.freeformCards,
        arrows: tab.arrows,
        toolState: tab.toolState || {},
        ...(toolsForTab.length ? { storyboardTools: toolsForTab } : {}),
      }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const filename = `${sanitizeExportFileBase(tab.name)}.json`
      if (index === 0) triggerFileDownload(blob, filename)
      else window.setTimeout(() => triggerFileDownload(blob, filename), index * 180)
    })
  }

  function renderTabImage(tab: StoryboardCanvas, kind: 'png' | 'jpeg', delayMs = 0) {
    const toolsForTab = getToolsForTab(tab)
    if (!tab.freeformCards.length && !toolsForTab.length) return
    const boxes: {
      id: string
      x: number
      y: number
      w: number
      h: number
      title: string
      subtitle: string
      body: string
      fill: string
      stroke: string
      dashed: boolean
    }[] = []
    tab.freeformCards.forEach((card) => {
      const isSection = card.kind === 'section-frame'
      const isSticky = card.kind === 'sticky-note'
      const isAi = normalizeOwnershipSource(card.source) === 'AI suggestion'
      const stickyFill = STICKY_COLORS[normalizeStickyColor(card.color)].lightBg
      boxes.push({
        id: card.id,
        x: card.x,
        y: card.y,
        w: isSection ? 360 : 296,
        h: isSection ? 260 : isSticky ? 220 : 190,
        title: card.title.trim() || CARD_LABEL_BY_KIND[card.kind],
        subtitle: `${CARD_LABEL_BY_KIND[card.kind]} · ${normalizeOwnershipSource(card.source)}`,
        body: formatFreeformCardOutput(card),
        fill: isSticky ? stickyFill : '#fffdfb',
        stroke: isAi ? '#7651A8' : isSection ? '#9b7ec4' : '#d8cde6',
        dashed: isAi || isSection,
      })
    })
    toolsForTab.forEach((tool, idx) => {
      const pos = tab.cardPositions?.[tool.id] || getDefaultStoryboardCardPosition(idx, 940)
      boxes.push({
        id: tool.id,
        x: pos.x,
        y: pos.y,
        w: 336,
        h: 220,
        title: tool.title,
        subtitle: `${tool.category} · Guided storyboard tool`,
        body: tool.subtitle,
        fill: '#fffdfb',
        stroke: '#d8cde6',
        dashed: false,
      })
    })
    const minX = Math.min(...boxes.map((b) => b.x))
    const minY = Math.min(...boxes.map((b) => b.y))
    const maxX = Math.max(...boxes.map((b) => b.x + b.w))
    const maxY = Math.max(...boxes.map((b) => b.y + b.h))
    const width = Math.max(360, maxX - minX + 48)
    const height = Math.max(260, maxY - minY + 48)
    const boxMap = new Map(boxes.map((b) => [b.id, b]))
    const arrowSvg = tab.arrows
      .map((edge) => {
        const from = boxMap.get(edge.fromId)
        const to = boxMap.get(edge.toId)
        if (!from || !to) return ''
        const x1 = from.x - minX + 24 + from.w / 2
        const y1 = from.y - minY + 24 + from.h / 2
        const x2 = to.x - minX + 24 + to.w / 2
        const y2 = to.y - minY + 24 + to.h / 2
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#7651A8" stroke-width="2" marker-end="url(#arrow-head)"/>`
      })
      .join('')
    const cardsSvg = boxes
      .map((b) => {
        const lines = b.body.split(/\r?\n/).filter(Boolean).slice(0, 4)
        const bodySvg = lines
          .map(
            (line, i) =>
              `<text x="16" y="${78 + i * 18}" font-family="Arial,sans-serif" font-size="11" fill="#534d62">${escapeSvgText(line.slice(0, 52))}</text>`,
          )
          .join('')
        return `<g transform="translate(${b.x - minX + 24} ${b.y - minY + 24})"><rect width="${b.w}" height="${b.h}" rx="16" fill="${b.fill}" stroke="${b.stroke}" stroke-width="2"${b.dashed ? ' stroke-dasharray="6 4"' : ''}/><text x="16" y="28" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="#21103D">${escapeSvgText(b.title.slice(0, 36))}</text><text x="16" y="48" font-family="Arial,sans-serif" font-size="10" fill="#694291">${escapeSvgText(b.subtitle)}</text>${bodySvg}</g>`
      })
      .join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs><marker id="arrow-head" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><path d="M0,0 L8,3 L0,6 Z" fill="#7651A8"/></marker></defs><rect width="100%" height="100%" fill="#FAF7F4"/>${arrowSvg}${cardsSvg}</svg>`
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const image = new Image()
    image.onload = () => {
      const canvasEl = document.createElement('canvas')
      canvasEl.width = width * 2
      canvasEl.height = height * 2
      const context = canvasEl.getContext('2d')
      context?.scale(2, 2)
      context?.drawImage(image, 0, 0)
      canvasEl.toBlob(
        (blob) => {
          if (!blob) return
          const filename = `${sanitizeExportFileBase(tab.name)}.${kind === 'jpeg' ? 'jpg' : 'png'}`
          if (delayMs === 0) triggerFileDownload(blob, filename)
          else window.setTimeout(() => triggerFileDownload(blob, filename), delayMs)
        },
        `image/${kind}`,
        0.92,
      )
      URL.revokeObjectURL(url)
    }
    image.src = url
  }

  function exportImage(kind: 'png' | 'jpeg') {
    if (!count) return
    const tabsWithContent = included.filter(
      (tab) => tab.freeformCards.length > 0 || getToolsForTab(tab).length > 0,
    )
    tabsWithContent.forEach((tab, index) => {
      renderTabImage(tab, kind, index * 180)
    })
  }

  const copyText = () =>
    navigator.clipboard.writeText(
      included
        .flatMap((tab) => [
          ...tab.freeformCards.map(
            (card) =>
              `${tab.name} — ${card.title.trim() || CARD_LABEL_BY_KIND[card.kind]}\n${formatFreeformCardOutput(card)}\nSource: ${normalizeOwnershipSource(card.source)}`,
          ),
          ...getToolsForTab(tab).map((tool) => `${tab.name} — ${tool.title}\n${tool.subtitle}`),
        ])
        .join('\n\n'),
    )

  return (
    <Modal title="Export your work" close={close}>
      <p className="mb-5 text-sm text-muted">Choose which storyboard tabs you want to take with you.</p>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-extrabold">Export scope</legend>
        {([
          ...(hasTargetCard ? ([['selected', 'Selected note']] as const) : []),
          ['current', 'Current tab'],
          ['canvases', 'Selected tabs'],
          ['project', 'All tabs'],
        ] as const).map(([value, label]) => (
          <label
            key={value}
            className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 text-sm font-bold ${scope === value ? 'border-violet bg-soft' : 'border-line'}`}
          >
            <input
              type="radio"
              name="songwriting-export-scope"
              value={value}
              checked={scope === value}
              onChange={() => setScope(value)}
              className="size-4 accent-violet"
            />
            {label}
          </label>
        ))}
      </fieldset>
      {scope === 'canvases' && (
        <div className="mt-4 grid gap-1 rounded-xl border border-line p-3">
          {canvases.map((tab) => {
            const tabCount = tab.freeformCards.length + getToolsForTab(tab).length
            return (
              <label key={tab.id} className="flex min-h-10 items-center gap-2 text-sm font-bold">
                <input
                  type="checkbox"
                  checked={canvasIds.includes(tab.id)}
                  onChange={() => toggleCanvas(tab.id)}
                />
                {tab.name}
                <span className="ml-auto text-xs font-normal text-muted">
                  {tabCount} card{tabCount === 1 ? '' : 's'}
                </span>
              </label>
            )
          })}
        </div>
      )}
      <div className="mt-5">
        <h3 className="text-sm font-extrabold">Format</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {([
            ['png', 'PNG'],
            ['jpeg', 'JPG'],
            ['json', 'Project data'],
            ['pdf', 'PDF · unavailable'],
            ['zip', 'ZIP · unavailable'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              disabled={value === 'pdf' || value === 'zip'}
              onClick={() => setFormat(value)}
              className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${format === value ? 'border-violet bg-soft text-violet' : 'border-line'} disabled:opacity-45`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-5 rounded-xl bg-soft p-3">
        <span className={badge}>Preview</span>
        <p className="mt-2 text-sm font-bold">
          {included.length} tab{included.length === 1 ? '' : 's'} · {count} card{count === 1 ? '' : 's'} ·{' '}
          {format === 'jpeg' ? 'JPG' : format.toUpperCase()}
        </p>
        <p className="mt-1 line-clamp-2 text-xs text-muted">
          {included.map((tab) => `${sanitizeExportFileBase(tab.name)}.${format === 'jpeg' ? 'jpg' : format}`).join(' · ') || 'Nothing selected yet'}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={copyText} disabled={!count}>Copy text</Button>
        <Button
          gold
          disabled={(format === 'json' ? !included.length : !count) || format === 'pdf' || format === 'zip'}
          onClick={() => (format === 'json' ? exportData() : exportImage(format as 'png' | 'jpeg'))}
          className="ml-auto"
        >
          <Icon name="download" size={16} />
          Export
        </Button>
      </div>
    </Modal>
  )
}

function SongwritingWorkspace({project,update,navigation,saveAsset,removeAsset,consentBridge}:Props) {
  const rawMusic=project.music||fallbackMusic(project)
  const migratedTab:StoryboardCanvas={
    id:'overview',
    name:'Overview',
    freeformCards:rawMusic.storyboardFreeformCards||[],
    arrows:rawMusic.storyboardArrows||[],
    cardPositions:rawMusic.storyboardCardPositions||{},
    toolState:rawMusic.storyboardToolState||{},
    includeAutoTools:true,
  }
  const storyboardCanvases:StoryboardCanvas[]=rawMusic.storyboardCanvases?.length?rawMusic.storyboardCanvases:[migratedTab]
  const activeTab=storyboardCanvases.find(c=>c.id===rawMusic.activeStoryboardCanvasId)||storyboardCanvases[0]
  const freeformCards=activeTab.freeformCards
  const storyboardArrows=activeTab.arrows
  const activeCardPositions=activeTab.cardPositions||{}
  const activeToolState=activeTab.toolState||{}
  const music:MusicProjectData={
    ...rawMusic,
    storyboardCanvases,
    activeStoryboardCanvasId:activeTab.id,
    storyboardFreeformCards:freeformCards,
    storyboardArrows,
    storyboardCardPositions:activeCardPositions,
    storyboardToolState:activeToolState,
  }
  const [left,setLeft]=useState(()=>innerWidth>=1024),[message,setMessage]=useState(''),[sending,setSending]=useState(false),[status,setStatus]=useState(''),[aiError,setAiError]=useState(''),[failedSend,setFailedSend]=useState<{text:string;musicOverride?:MusicProjectData}|null>(null)
  const [collapsedCards,setCollapsedCards]=useState<Record<string,boolean>>({})
  const [activeCardId,setActiveCardId]=useState<string|null>(null)
  const [draggingCard,setDraggingCard]=useState<{id:string;x:number;y:number}|null>(null)
  const [boardSize,setBoardSize]=useState<{w:number;h:number}>({w:760,h:520})
  const [syncingCardId,setSyncingCardId]=useState<string|null>(null)
  const [syncedCardIds,setSyncedCardIds]=useState<Record<string,boolean>>({})
  const [canvasMode,setCanvasMode]=useState<CanvasToolMode>('pointer')
  const [arrowStartId,setArrowStartId]=useState<string|null>(null)
  const [isPanning,setIsPanning]=useState(false)
  const [tabMenu,setTabMenu]=useState<CanvasTabMenuState|null>(null)
  const [renamingTabId,setRenamingTabId]=useState<string|null>(null)
  const [renameTabDraft,setRenameTabDraft]=useState('')
  const [confirmDeleteCanvasId,setConfirmDeleteCanvasId]=useState<string|null>(null)
  const [confirmDeleteCardId,setConfirmDeleteCardId]=useState<string|null>(null)
  const [exportOpen,setExportOpen]=useState(false)
  const [exportTargetCanvasId,setExportTargetCanvasId]=useState<string|null>(null)
  const [exportTargetCardId,setExportTargetCardId]=useState<string|null>(null)
  const [past,setPast]=useState<Project[]>([])
  const [future,setFuture]=useState<Project[]>([])
  const [canUndoStatus,setCanUndoStatus]=useState(false)
  useEffect(()=>{
    setCollapsedCards({})
    setActiveCardId(null)
    setDraggingCard(null)
    setSyncingCardId(null)
    setSyncedCardIds({})
    setCanvasMode('pointer')
    setArrowStartId(null)
    setIsPanning(false)
    setTabMenu(null)
    setRenamingTabId(null)
    setConfirmDeleteCanvasId(null)
    setConfirmDeleteCardId(null)
    setExportOpen(false)
    setExportTargetCanvasId(null)
    setExportTargetCardId(null)
    setPast([])
    setFuture([])
    setCanUndoStatus(false)
    setAiError('')
    setFailedSend(null)
  },[project.id])
  const seededInitial=useRef<string|null>(null), inFlight=useRef(false), activeProjectRef=useRef(project.id), chat=useRef<HTMLDivElement>(null), thinkingRef=useRef<HTMLDivElement>(null), manageDataRef=useRef<HTMLDivElement>(null), messageInputRef=useRef<HTMLTextAreaElement>(null), pendingBotScrollId=useRef<string|null>(null)
  const boardRef=useRef<HTMLDivElement>(null)
  const dragMetaRef=useRef<{id:string;startX:number;startY:number;origX:number;origY:number;moved:boolean}|null>(null)
  const panMetaRef=useRef<{startX:number;startY:number;origScrollLeft:number;origScrollTop:number}|null>(null)
  const suppressClickRef=useRef<string|null>(null)
  const latestProjectRef=useRef<Project>({...project,music})
  latestProjectRef.current={...project,music}
  useEffect(()=>{activeProjectRef.current=project.id;pendingBotScrollId.current=null;return()=>{activeProjectRef.current='';pendingBotScrollId.current=null}},[project.id])
  useEffect(()=>{if(!sending||!left)return;const frame=requestAnimationFrame(()=>scrollChatToRevealElement(chat.current,thinkingRef.current));return()=>cancelAnimationFrame(frame)},[sending,left])
  useEffect(()=>{if(!consentBridge.manageDataOpen)return;setLeft(true);const frame=requestAnimationFrame(()=>scrollChatToRevealElement(chat.current,manageDataRef.current));return()=>cancelAnimationFrame(frame)},[consentBridge.manageDataOpen])
  useEffect(()=>{const id=pendingBotScrollId.current;if(!id)return;pendingBotScrollId.current=null;const frame=requestAnimationFrame(()=>scrollChatToMessageTop(chat.current,id));return()=>cancelAnimationFrame(frame)},[project.messages])
  useEffect(()=>{
    const el=boardRef.current
    if(!el)return
    const syncSize=()=>setBoardSize({w:el.clientWidth||720,h:el.clientHeight||520})
    syncSize()
    if(typeof ResizeObserver==='undefined'){
      window.addEventListener('resize',syncSize)
      return()=>window.removeEventListener('resize',syncSize)
    }
    const ro=new ResizeObserver(syncSize)
    ro.observe(el)
    return()=>ro.disconnect()
  },[])
  const routedBot=routeAssistant(project)
  const autoStoryboardTools=analyzeRelevantStoryboardTools(project,music)
  const storyboardTools=activeTab.includeAutoTools===false?[]:autoStoryboardTools
  const hasPersistedStoryboardMsg=project.messages.some(m=>m.text===STORYBOARD_OPENED_MESSAGE)
  const showVirtualStoryboardMsg=storyboardTools.length>0&&!hasPersistedStoryboardMsg&&!sending
  const buildSyncedMusic=(patch:Partial<MusicProjectData>,baseMusic:MusicProjectData=music,canvasesList:StoryboardCanvas[]=storyboardCanvases,targetTabId:string=activeTab.id):MusicProjectData=>{
    const tabPatch:Partial<StoryboardCanvas>={}
    if(patch.storyboardFreeformCards!==undefined)tabPatch.freeformCards=patch.storyboardFreeformCards
    if(patch.storyboardArrows!==undefined)tabPatch.arrows=patch.storyboardArrows
    if(patch.storyboardCardPositions!==undefined)tabPatch.cardPositions=patch.storyboardCardPositions
    if(patch.storyboardToolState!==undefined)tabPatch.toolState=patch.storyboardToolState
    const nextCanvases=canvasesList.map(c=>c.id===targetTabId?{...c,...tabPatch}:c)
    const nextActive=nextCanvases.find(c=>c.id===targetTabId)||nextCanvases[0]
    return {
      ...baseMusic,
      ...patch,
      storyboardCanvases:nextCanvases,
      activeStoryboardCanvasId:nextActive.id,
      storyboardFreeformCards:nextActive.freeformCards,
      storyboardArrows:nextActive.arrows,
      storyboardCardPositions:nextActive.cardPositions||{},
      storyboardToolState:nextActive.toolState||{},
    }
  }
  const pushUndoAndUpdate=(nextProject:Project,allowStatusUndo=false)=>{
    setPast(old=>[...old.slice(-39),{...project,music}])
    setFuture([])
    setCanUndoStatus(allowStatusUndo)
    update(nextProject)
  }
  const commit=(patch:Partial<MusicProjectData>,event:string,allowStatusUndo=false)=>pushUndoAndUpdate({...project,music:buildSyncedMusic(patch),updated:Date.now(),history:[...project.history,event]},allowStatusUndo)
  const saveStoryboardCanvases=(nextCanvases:StoryboardCanvas[],nextActiveId:string,event:string,withUndo=false)=>{
    const nextActive=nextCanvases.find(c=>c.id===nextActiveId)||nextCanvases[0]
    const nextProject:Project={
      ...project,
      music:{
        ...music,
        storyboardCanvases:nextCanvases,
        activeStoryboardCanvasId:nextActive.id,
        storyboardFreeformCards:nextActive.freeformCards,
        storyboardArrows:nextActive.arrows,
        storyboardCardPositions:nextActive.cardPositions||{},
        storyboardToolState:nextActive.toolState||{},
      },
      updated:Date.now(),
      history:[...project.history,event],
    }
    if(withUndo)pushUndoAndUpdate(nextProject)
    else update(nextProject)
  }
  const switchCanvas=(id:string)=>{
    setTabMenu(null)
    if(id===activeTab.id)return
    const target=storyboardCanvases.find(c=>c.id===id)
    if(!target)return
    saveStoryboardCanvases(storyboardCanvases,id,`Opened canvas: ${target.name}`)
    setActiveCardId(null)
    setArrowStartId(null)
    setDraggingCard(null)
    setSyncedCardIds({})
    requestAnimationFrame(()=>boardRef.current?.scrollTo(0,0))
  }
  const addCanvas=()=>{
    setTabMenu(null)
    const created:StoryboardCanvas={
      id:uid(),
      name:getNextCanvasName(storyboardCanvases),
      freeformCards:[],
      arrows:[],
      cardPositions:{},
      toolState:{},
      includeAutoTools:false,
    }
    saveStoryboardCanvases([...storyboardCanvases,created],created.id,`Created canvas: ${created.name}`)
    setActiveCardId(null)
    setArrowStartId(null)
    setDraggingCard(null)
    setSyncedCardIds({})
    requestAnimationFrame(()=>boardRef.current?.scrollTo(0,0))
  }
  const commitTabRename=(canvasId:string,rawName:string)=>{
    setRenamingTabId(null)
    const trimmed=rawName.trim()
    const target=storyboardCanvases.find(c=>c.id===canvasId)
    if(!target||!trimmed||trimmed===target.name)return
    const nextCanvases=storyboardCanvases.map(c=>c.id===canvasId?{...c,name:trimmed}:c)
    saveStoryboardCanvases(nextCanvases,activeTab.id,`Renamed canvas “${target.name}” to “${trimmed}”`)
  }
  const duplicateCanvas=(canvasId:string)=>{
    const sourceIndex=storyboardCanvases.findIndex(c=>c.id===canvasId)
    if(sourceIndex===-1)return
    const source=storyboardCanvases[sourceIndex]
    const idMap=new Map(source.freeformCards.map(c=>[c.id,uid()]))
    const clonedCards=source.freeformCards.map(c=>({
      ...c,
      id:idMap.get(c.id)!,
      ...(c.tags?{tags:[...c.tags]}:{}),
    }))
    const clonedArrows=source.arrows.map(edge=>({
      id:uid(),
      fromId:idMap.get(edge.fromId)||edge.fromId,
      toId:idMap.get(edge.toId)||edge.toId,
    }))
    const clonedPositions=source.cardPositions?JSON.parse(JSON.stringify(source.cardPositions)):{}
    const clonedToolState=source.toolState?JSON.parse(JSON.stringify(source.toolState)):{}
    const duplicated:StoryboardCanvas={
      id:uid(),
      name:getDuplicateCanvasName(storyboardCanvases,source.name),
      freeformCards:clonedCards,
      arrows:clonedArrows,
      cardPositions:clonedPositions,
      toolState:clonedToolState,
      includeAutoTools:source.includeAutoTools,
    }
    const nextCanvases=[...storyboardCanvases.slice(0,sourceIndex+1),duplicated,...storyboardCanvases.slice(sourceIndex+1)]
    saveStoryboardCanvases(nextCanvases,duplicated.id,`Duplicated canvas: ${source.name}`)
    setActiveCardId(null)
    setArrowStartId(null)
    setDraggingCard(null)
    setSyncedCardIds({})
    requestAnimationFrame(()=>boardRef.current?.scrollTo(0,0))
  }
  const deleteCanvas=(canvasId:string)=>{
    if(storyboardCanvases.length<=1)return
    const targetIndex=storyboardCanvases.findIndex(c=>c.id===canvasId)
    if(targetIndex===-1)return
    const target=storyboardCanvases[targetIndex]
    const remaining=storyboardCanvases.filter(c=>c.id!==canvasId)
    const nextActive=activeTab.id===canvasId?(remaining[Math.max(0,targetIndex-1)]||remaining[0]):(remaining.find(c=>c.id===activeTab.id)||remaining[0])
    saveStoryboardCanvases(remaining,nextActive.id,`Deleted canvas: ${target.name}`)
    if(activeTab.id===canvasId){
      setActiveCardId(null)
      setArrowStartId(null)
      setDraggingCard(null)
      setSyncedCardIds({})
      requestAnimationFrame(()=>boardRef.current?.scrollTo(0,0))
    }
    setCanUndoStatus(false)
    setStatus(`Deleted “${target.name}”.`)
  }
  const openExportDialog=(targetCanvasId?:string,targetCardId?:string)=>{
    setExportTargetCanvasId(targetCanvasId||null)
    setExportTargetCardId(targetCardId||null)
    setExportOpen(true)
  }
  const undo=()=>{
    const prev=past.at(-1)
    if(!prev)return
    setPast(old=>old.slice(0,-1))
    setFuture(old=>[project,...old])
    setCanUndoStatus(false)
    update(prev)
    setStatus('Undid last change.')
  }
  const redo=()=>{
    const next=future[0]
    if(!next)return
    setFuture(old=>old.slice(1))
    setPast(old=>[...old.slice(-39),project])
    setCanUndoStatus(false)
    update(next)
  }
  useEffect(()=>{
    const listener=(e:KeyboardEvent)=>{
      if((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable],dialog'))return
      if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())){
        e.preventDefault()
        if(e.shiftKey||e.key.toLowerCase()==='y')redo()
        else undo()
      }
    }
    window.addEventListener('keydown',listener)
    return ()=>window.removeEventListener('keydown',listener)
  })
  const suggestions=[
    ['Build tension gradually','Introduce a restrained pulse in the development, then add percussion in stages so the turning point feels earned.'],
    ['Create an intimate contrast','Reduce the instrumentation before the climax. A smaller sound can make the next expansion feel more emotionally significant.'],
    ['Resolve with a changed motif','Return to the opening melody in a warmer register so the listener hears how the story has changed.'],
  ]
  const createStoryboardOpenedEntry=():AiConversationEntry=>({
    id:uid(),
    role:routedBot.assistantName,
    text:STORYBOARD_OPENED_MESSAGE,
    assistantId:routedBot.assistantId,
    pathway:routedBot.pathway,
    knowledgeBaseId:routedBot.knowledgeBaseId,
    timestamp:Date.now(),
  })
  async function askSongwritingBot(rawText:string,appendUser=true,musicOverride?:MusicProjectData,messagesOverride?:AiConversationEntry[]){
    const text=rawText.trim()
    if(!text||sending||inFlight.current)return
    inFlight.current=true
    const requestProjectId=project.id
    const activeMusic=musicOverride||music
    const sourceMessages=messagesOverride??project.messages
    const baseMessages=showVirtualStoryboardMsg?[...sourceMessages,createStoryboardOpenedEntry()]:sourceMessages
    const withUser=appendUser?[...baseMessages,{id:uid(),role:'You',text,assistantId:routedBot.assistantId,pathway:routedBot.pathway,knowledgeBaseId:routedBot.knowledgeBaseId,timestamp:Date.now()}]:baseMessages
    const nextProjectBase:Project={...project,music:activeMusic,messages:sourceMessages}
    setSending(true)
    setAiError('')
    setFailedSend(null)
    if(appendUser&&!musicOverride)setMessage('')
    if(appendUser)update({...nextProjectBase,messages:withUser,updated:Date.now(),history:[...project.history,`Asked ${routedBot.assistantName}`]})
    try {
      const attachments=await collectProjectAttachments(nextProjectBase)
      const context=buildProjectAiContext(nextProjectBase,{musicData:activeMusic,attachments})
      const reply=await requestAiPartner({context,userMessage:text,attachments})
      if(activeProjectRef.current!==requestProjectId)return
      const latest=latestProjectRef.current
      const latestMusic=latest.music||activeMusic
      const latestStoryboardTools=activeTab.includeAutoTools===false?[]:analyzeRelevantStoryboardTools({...latest,messages:withUser},latestMusic)
      const botId=uid()
      pendingBotScrollId.current=botId
      const botEntry={id:botId,role:reply.assistantName,text:reply.reply,assistantId:reply.assistantId,pathway:reply.pathway,knowledgeBaseId:reply.knowledgeBaseId,reasoningSummary:reply.reasoningSummary,followUpQuestion:reply.followUpQuestion,limitationsNote:reply.limitationsNote,...(reply.choices?.length?{choices:reply.choices}:{}),suggestions:reply.suggestions,storyboardTools:reply.storyboardTools,consentRequest:reply.consentRequest,timestamp:Date.now()} as ChatMessageEntry
      const shouldAppendOpened=!withUser.some(m=>m.text===STORYBOARD_OPENED_MESSAGE)&&(latestStoryboardTools.length>0||analyzeRelevantStoryboardTools({...nextProjectBase,messages:[...withUser,botEntry]},activeMusic).length>0)
      const finalMessages=shouldAppendOpened?[...withUser,botEntry,createStoryboardOpenedEntry()]:[...withUser,botEntry]
      const nextDecisions:Record<string,string>={...latest.decisions,'ai:initial-seeded':'yes',...(shouldAppendOpened?{'storyboard:opened-message':'yes'}:{})}
      update({...latest,messages:finalMessages,decisions:nextDecisions,updated:Date.now(),history:[...latest.history,`Received response from ${reply.assistantName}`]})
    } catch (error) {
      if(activeProjectRef.current===requestProjectId){
        const latest=latestProjectRef.current
        if(appendUser&&!withUser.some(m=>m.text===STORYBOARD_OPENED_MESSAGE)&&analyzeRelevantStoryboardTools({...nextProjectBase,messages:withUser},activeMusic).length>0){
          update({...latest,messages:[...withUser,createStoryboardOpenedEntry()],decisions:{...latest.decisions,'storyboard:opened-message':'yes'},updated:Date.now(),history:[...latest.history,`Asked ${routedBot.assistantName}`]})
        }
        const msg=error instanceof Error&&error.message?error.message:`Unable to reach ${routedBot.assistantName} right now. Please try again.`
        setAiError(msg)
        setFailedSend({text,musicOverride})
      }
    } finally {
      inFlight.current=false
      if(activeProjectRef.current===requestProjectId){
        setSending(false)
        setSyncingCardId(null)
      }
    }
  }
  useEffect(()=>{
    if(project.id.startsWith('sample-')||project.messages.length>0||project.decisions['ai:initial-seeded'])return
    const initialPrompt=project.original.text.trim()||(project.original.files.length?`I uploaded ${project.original.files.map(f=>f.name).join(', ')} as creative references.`:'')
    if(!initialPrompt||seededInitial.current===project.id)return
    seededInitial.current=project.id
    void askSongwritingBot(initialPrompt)
  },[project.id])
  function nextBoardCardPosition(){
    const scrollLeft=boardRef.current?.scrollLeft||0
    const scrollTop=boardRef.current?.scrollTop||0
    const offset=(freeformCards.length%5)*28
    return {
      x:Math.max(220,Math.round(scrollLeft+230+offset)),
      y:Math.round(scrollTop+40+offset),
    }
  }
  function mixIdeaInChat(title:string){
    setLeft(true)
    setMessage(`How could I mix “${title}” with my idea? `)
    requestAnimationFrame(()=>messageInputRef.current?.focus())
  }
  function addStarterSuggestionToBoard(title:string,text:string){
    const existing=freeformCards.find(c=>c.title===title)
    if(existing){
      setActiveCardId(existing.id)
      setStatus(`“${title}” is already on your Musical Storyboard.`)
      return
    }
    const {x,y}=nextBoardCardPosition()
    const newCard:StoryboardFreeformCard={
      id:uid(),
      kind:'sticky-note',
      title,
      text,
      source:'AI suggestion',
      x,
      y,
      color:'lavender',
    }
    pushUndoAndUpdate({
      ...project,
      music:buildSyncedMusic({storyboardFreeformCards:[...freeformCards,newCard]}),
      decisions:{...project.decisions,[title]:'accepted'},
      updated:Date.now(),
      history:[...project.history,`Added AI starting point: ${title}`],
    })
    setActiveCardId(newCard.id)
    setStatus(`Added “${title}” to your Musical Storyboard.`)
  }
  function patchSongwritingSuggestion(entryId:string|undefined,suggestionId:string,statusValue:'accepted'|'rejected'){
    return project.messages.map(msg=>entryId&&msg.id===entryId?{...msg,suggestions:msg.suggestions?.map(s=>s.id===suggestionId?{...s,status:statusValue}:s)}:msg)
  }
  function applySongwritingSuggestion(entryId:string|undefined,suggestion:AiStructuredSuggestion){
    const nextMessages=patchSongwritingSuggestion(entryId,suggestion.id,'accepted')
    const {x,y}=nextBoardCardPosition()
    if(suggestion.kind==='storyboard-section'&&suggestion.storyboardSection){
      const sec=suggestion.storyboardSection
      const nextEmotions=sec.emotionalStage&&!music.emotions.includes(sec.emotionalStage)?[...music.emotions,sec.emotionalStage]:music.emotions
      const nextSections=[...music.sections,{id:uid(),title:sec.title,note:sec.roleNote,references:[]}]
      const cardText=[sec.emotionalStage?`Emotional stage: ${sec.emotionalStage}`:'',sec.roleNote].filter(Boolean).join('\n')
      const newCard:StoryboardFreeformCard={
        id:uid(),
        kind:'section-frame',
        title:sec.title,
        text:cardText,
        source:'AI suggestion',
        x,
        y,
      }
      pushUndoAndUpdate({
        ...project,
        music:buildSyncedMusic({
          emotions:nextEmotions,
          sections:nextSections,
          emotionsCustomized:Boolean(sec.emotionalStage)||music.emotionsCustomized,
          sectionsCustomized:true,
          storyboardFreeformCards:[...freeformCards,newCard],
        }),
        messages:nextMessages,
        decisions:{...project.decisions,[suggestion.title]:'accepted'},
        updated:Date.now(),
        history:[...project.history,`Added storyboard section: ${sec.title}`],
      })
      setActiveCardId(newCard.id)
      setStatus(`Added “${sec.title}” to your Musical Storyboard.`)
      return
    }
    const newCard:StoryboardFreeformCard={
      id:uid(),
      kind:'sticky-note',
      title:suggestion.title,
      text:suggestion.description,
      source:'AI suggestion',
      x,
      y,
      color:'lavender',
    }
    pushUndoAndUpdate({
      ...project,
      music:buildSyncedMusic({storyboardFreeformCards:[...freeformCards,newCard]}),
      messages:nextMessages,
      decisions:{...project.decisions,[suggestion.title]:'accepted'},
      updated:Date.now(),
      history:[...project.history,`Added AI starting point: ${suggestion.title}`],
    })
    setActiveCardId(newCard.id)
    setStatus(`Added “${suggestion.title}” to your Musical Storyboard.`)
  }
  function dismissSongwritingSuggestion(entryId:string|undefined,suggestion:AiStructuredSuggestion){
    update({...project,messages:patchSongwritingSuggestion(entryId,suggestion.id,'rejected'),decisions:{...project.decisions,[suggestion.title]:'rejected'},updated:Date.now()})
  }
  function patchSongwritingChoice(entryId:string|undefined,choiceIndex:number,statusValue:'accepted'|'rejected'){
    return project.messages.map(msg=>{
      if(!entryId||msg.id!==entryId)return msg
      const entry=msg as ChatMessageEntry
      if(!entry.choices)return msg
      return {...entry,choices:entry.choices.map((c,idx)=>idx===choiceIndex?{...c,status:statusValue}:c)}
    })
  }
  function applySongwritingChoice(entryId:string|undefined,choiceIndex:number,choice:StoredChoice){
    const nextMessages=patchSongwritingChoice(entryId,choiceIndex,'accepted')
    const {x,y}=nextBoardCardPosition()
    const newCard:StoryboardFreeformCard={
      id:uid(),
      kind:'sticky-note',
      title:choice.title,
      text:choice.text,
      source:'AI suggestion',
      x,
      y,
      color:'lavender',
    }
    pushUndoAndUpdate({
      ...project,
      music:buildSyncedMusic({storyboardFreeformCards:[...freeformCards,newCard]}),
      messages:nextMessages,
      decisions:{...project.decisions,[choice.title]:'accepted'},
      updated:Date.now(),
      history:[...project.history,`Added AI starting point: ${choice.title}`],
    })
    setActiveCardId(newCard.id)
    setStatus(`Added “${choice.title}” to your Musical Storyboard.`)
  }
  function dismissSongwritingChoice(entryId:string|undefined,choiceIndex:number,choice:StoredChoice){
    update({...project,messages:patchSongwritingChoice(entryId,choiceIndex,'rejected'),decisions:{...project.decisions,[choice.title]:'rejected'},updated:Date.now()})
  }
  function handleSongwritingQuickReply(entryId:string|undefined,text:string){
    const patchedMessages=project.messages.map(msg=>entryId&&msg.id===entryId?({...msg,quickReplyUsed:true} as ChatMessageEntry):msg)
    void askSongwritingBot(text,true,undefined,patchedMessages)
  }
  function focusStoryboardTool(toolId:StoryboardToolId){
    setCollapsedCards(prev=>({...prev,[toolId]:false}))
    setActiveCardId(toolId)
    const pos=positionById.get(toolId)
    if(pos&&boardRef.current){
      boardRef.current.scrollTo({left:Math.max(0,pos.x-40),top:Math.max(0,pos.y-40),behavior:'smooth'})
    }
  }
  async function handleConsentAction(entryId:string|undefined,actionType:ConsentAction){
    const entry=project.messages.find(msg=>entryId?msg.id===entryId:Boolean(msg.consentRequest))
    if(!entry?.consentRequest)return
    const result=await executeConsentAction({assets:project.original.files,consentRequest:entry.consentRequest,action:actionType,saveAsset,removeAsset})
    const nextMessages=project.messages.map(msg=>msg===entry?{...msg,consentRequest:result.nextConsentRequest}:msg)
    update({...project,messages:nextMessages,updated:Date.now(),history:[...project.history,result.historyEvent]})
    setStatus(result.statusMessage)
  }

  const cardPositions=storyboardTools.map((tool,index)=>{
    const saved=activeCardPositions[tool.id]
    if(draggingCard?.id===tool.id)return {id:tool.id,x:draggingCard.x,y:draggingCard.y}
    if(saved)return {id:tool.id,x:saved.x,y:saved.y}
    const fallback=getDefaultStoryboardCardPosition(index,boardSize.w)
    return {id:tool.id,x:fallback.x,y:fallback.y}
  })
  const positionById=new Map(cardPositions.map(pos=>[pos.id,pos]))
  const freeformPositions=freeformCards.map(card=>
    draggingCard?.id===card.id
      ?{id:card.id,x:draggingCard.x,y:draggingCard.y,kind:card.kind}
      :{id:card.id,x:card.x,y:card.y,kind:card.kind}
  )
  const freeformPosById=new Map(freeformPositions.map(pos=>[pos.id,pos]))
  const nodeCenters=new Map<string,{x:number;y:number}>()
  for(const pos of cardPositions){
    nodeCenters.set(pos.id,{
      x:pos.x+168,
      y:pos.y+(collapsedCards[pos.id]?36:160),
    })
  }
  for(const pos of freeformPositions){
    nodeCenters.set(pos.id,{
      x:pos.x+(pos.kind==='section-frame'?180:148),
      y:pos.y+(pos.kind==='section-frame'?130:95),
    })
  }
  const boardCanvasW=Math.max(
    boardSize.w,
    ...cardPositions.map(pos=>pos.x+368),
    ...freeformPositions.map(pos=>pos.x+(pos.kind==='section-frame'?390:330))
  )
  const boardCanvasH=Math.max(
    boardSize.h,
    ...cardPositions.map(pos=>pos.y+(collapsedCards[pos.id]?110:420)),
    ...freeformPositions.map(pos=>pos.y+320)
  )

  useEffect(()=>{
    const handlePointerMove=(e:PointerEvent)=>{
      const pan=panMetaRef.current
      if(pan&&boardRef.current){
        boardRef.current.scrollLeft=Math.max(0,pan.origScrollLeft-(e.clientX-pan.startX))
        boardRef.current.scrollTop=Math.max(0,pan.origScrollTop-(e.clientY-pan.startY))
        return
      }
      const drag=dragMetaRef.current
      if(!drag)return
      const dx=e.clientX-drag.startX
      const dy=e.clientY-drag.startY
      if(!drag.moved&&Math.hypot(dx,dy)<5)return
      drag.moved=true
      setDraggingCard({id:drag.id,x:Math.max(12,Math.round(drag.origX+dx)),y:Math.max(12,Math.round(drag.origY+dy))})
    }
    const handlePointerUp=(e:PointerEvent)=>{
      if(panMetaRef.current){
        panMetaRef.current=null
        setIsPanning(false)
      }
      const drag=dragMetaRef.current
      if(!drag)return
      dragMetaRef.current=null
      if(drag.moved){
        const nextX=Math.max(12,Math.round(drag.origX+(e.clientX-drag.startX)))
        const nextY=Math.max(12,Math.round(drag.origY+(e.clientY-drag.startY)))
        suppressClickRef.current=drag.id
        const dragId=drag.id
        window.setTimeout(()=>{if(suppressClickRef.current===dragId)suppressClickRef.current=null},0)
        setDraggingCard(null)
        if(freeformCards.some(c=>c.id===drag.id)){
          commit({
            storyboardFreeformCards:freeformCards.map(c=>c.id===drag.id?{...c,x:nextX,y:nextY}:c),
          },'Moved storyboard card on canvas')
        }else{
          commit({storyboardCardPositions:{...activeCardPositions,[drag.id]:{x:nextX,y:nextY}}},'Arranged storyboard tool on grid')
        }
      }else{
        setDraggingCard(null)
      }
    }
    const handlePointerCancel=()=>{
      if(panMetaRef.current){
        panMetaRef.current=null
        setIsPanning(false)
      }
      dragMetaRef.current=null
      setDraggingCard(null)
    }
    window.addEventListener('pointermove',handlePointerMove)
    window.addEventListener('pointerup',handlePointerUp)
    window.addEventListener('pointercancel',handlePointerCancel)
    return()=>{
      window.removeEventListener('pointermove',handlePointerMove)
      window.removeEventListener('pointerup',handlePointerUp)
      window.removeEventListener('pointercancel',handlePointerCancel)
    }
  },[music,project])

  function changeCanvasMode(nextMode:CanvasToolMode){
    setCanvasMode(nextMode)
    if(nextMode!=='arrow')setArrowStartId(null)
  }
  function handleBoardPointerDown(e:ReactPointerEvent<HTMLDivElement>){
    if(canvasMode!=='hand'||e.button!==0)return
    const target=e.target as HTMLElement|null
    if(target?.closest('nav,textarea,input,button,select,option,label,[data-no-drag]'))return
    if(!boardRef.current)return
    panMetaRef.current={
      startX:e.clientX,
      startY:e.clientY,
      origScrollLeft:boardRef.current.scrollLeft,
      origScrollTop:boardRef.current.scrollTop,
    }
    setIsPanning(true)
  }
  function startCardDrag(e:ReactPointerEvent,cardId:string){
    if(e.button!==0||canvasMode!=='pointer')return
    if((e.target as HTMLElement)?.closest('textarea,input,button,select,option,label,[data-no-drag]'))return
    const pos=positionById.get(cardId as StoryboardToolId)||freeformPosById.get(cardId)||{x:24,y:24}
    setActiveCardId(cardId)
    dragMetaRef.current={id:cardId,startX:e.clientX,startY:e.clientY,origX:pos.x,origY:pos.y,moved:false}
  }
  function handleCardClickInArrowMode(cardId:string){
    if(canvasMode!=='arrow')return
    if(!arrowStartId){
      setArrowStartId(cardId)
      setActiveCardId(cardId)
      return
    }
    if(arrowStartId===cardId){
      setArrowStartId(null)
      return
    }
    const alreadyConnected=storyboardArrows.some(edge=>edge.fromId===arrowStartId&&edge.toId===cardId)
    if(!alreadyConnected){
      const nextEdge:StoryboardArrowEdge={id:uid(),fromId:arrowStartId,toId:cardId}
      commit({storyboardArrows:[...storyboardArrows,nextEdge]},'Connected storyboard cards')
    }
    setArrowStartId(null)
    setActiveCardId(cardId)
  }
  function addFreeformCard(kind:StoryboardCardKind){
    const {x,y}=nextBoardCardPosition()
    const defaultTitle=kind==='lyrics'?'Verse 1':kind==='section-frame'?'Section 1':''
    const newCard:StoryboardFreeformCard={
      id:uid(),
      kind,
      title:defaultTitle,
      text:'',
      source:'Your work',
      x,
      y,
      ...(kind==='sticky-note'?{color:'gold'}:{}),
    }
    commit({storyboardFreeformCards:[...freeformCards,newCard]},`Added ${CARD_LABEL_BY_KIND[kind]} card`)
    setActiveCardId(newCard.id)
    setCanvasMode('pointer')
    setArrowStartId(null)
  }
  function keepFreeformCard(cardId:string){
    const target=freeformCards.find(c=>c.id===cardId)
    if(!target)return
    const label=target.title.trim()||CARD_LABEL_BY_KIND[target.kind]
    commit(
      {storyboardFreeformCards:freeformCards.map(c=>c.id===cardId?{...c,source:'Your work'}:c)},
      `Kept ${label} as your work`,
    )
    setStatus(`Kept “${label}” as your work.`)
  }
  function patchFreeformCard(cardId:string,patch:Partial<StoryboardFreeformCard>){
    setSyncedCardIds(prev=>prev[cardId]?{...prev,[cardId]:false}:prev)
    const target=freeformCards.find(c=>c.id===cardId)
    const wasAi=target&&normalizeOwnershipSource(target.source)==='AI suggestion'
    const isOwnershipEdit=Boolean(
      patch.text!==undefined||
      patch.title!==undefined||
      patch.color!==undefined||
      patch.tags!==undefined||
      patch.imageDataUrl!==undefined||
      patch.audioName!==undefined,
    )
    if(target&&wasAi&&isOwnershipEdit){
      const nextCards=freeformCards.map(c=>c.id===cardId?{...c,...patch,source:'Your work'}:c)
      const label=(patch.title??target.title).trim()||CARD_LABEL_BY_KIND[target.kind]
      pushUndoAndUpdate({
        ...project,
        music:buildSyncedMusic({storyboardFreeformCards:nextCards}),
        updated:Date.now(),
        history:[...project.history,`Made AI suggestion your own: ${label}`],
      })
      setStatus(`Made “${label}” your own.`)
      return
    }
    update({
      ...project,
      music:buildSyncedMusic({
        storyboardFreeformCards:freeformCards.map(c=>c.id===cardId?{...c,...patch}:c),
      }),
      updated:Date.now(),
    })
  }
  function duplicateFreeformCard(cardId:string){
    const target=freeformCards.find(c=>c.id===cardId)
    if(!target)return
    const copy:StoryboardFreeformCard={
      ...target,
      id:uid(),
      x:target.x+28,
      y:target.y+28,
      title:target.title.trim()?`${target.title.trim()} copy`:'',
      ...(target.tags?{tags:[...target.tags]}:{}),
    }
    const label=target.title.trim()||CARD_LABEL_BY_KIND[target.kind]
    commit({storyboardFreeformCards:[...freeformCards,copy]},`Duplicated ${label}`)
    setActiveCardId(copy.id)
    setStatus(`Duplicated ${label}.`)
  }
  function deleteFreeformCard(cardId:string){
    const target=freeformCards.find(c=>c.id===cardId)
    const isAi=target&&normalizeOwnershipSource(target.source)==='AI suggestion'
    const label=target?(target.title.trim()||CARD_LABEL_BY_KIND[target.kind]):'card'
    const nextCards=freeformCards.filter(c=>c.id!==cardId)
    const nextArrows=storyboardArrows.filter(edge=>edge.fromId!==cardId&&edge.toId!==cardId)
    commit(
      {
        storyboardFreeformCards:nextCards,
        storyboardArrows:nextArrows,
      },
      isAi?`Dismissed ${label}`:'Removed storyboard card',
      true,
    )
    setStatus(isAi?`Dismissed ${label}.`:'Removed storyboard card.')
    if(activeCardId===cardId)setActiveCardId(null)
    if(arrowStartId===cardId)setArrowStartId(null)
  }
  function deleteArrow(arrowId:string){
    commit({storyboardArrows:storyboardArrows.filter(edge=>edge.id!==arrowId)},'Removed storyboard arrow')
  }
  function toggleCardCollapse(toolId:StoryboardToolId){
    if(canvasMode==='arrow'){
      handleCardClickInArrowMode(toolId)
      return
    }
    if(suppressClickRef.current===toolId){suppressClickRef.current=null;return}
    setActiveCardId(toolId)
    setCollapsedCards(prev=>({...prev,[toolId]:!prev[toolId]}))
  }
  function handleCardKeyDown(e:ReactKeyboardEvent,toolId:StoryboardToolId){
    if(e.key==='Enter'||e.key===' '){
      e.preventDefault()
      toggleCardCollapse(toolId)
      return
    }
    const step=e.shiftKey?66:22
    const pos=positionById.get(toolId)||{x:24,y:24}
    let nextX=pos.x
    let nextY=pos.y
    if(e.key==='ArrowLeft')nextX=Math.max(12,pos.x-step)
    else if(e.key==='ArrowRight')nextX=pos.x+step
    else if(e.key==='ArrowUp')nextY=Math.max(12,pos.y-step)
    else if(e.key==='ArrowDown')nextY=pos.y+step
    else return
    e.preventDefault()
    setActiveCardId(toolId)
    commit({storyboardCardPositions:{...activeCardPositions,[toolId]:{x:nextX,y:nextY}}},'Arranged storyboard tool on grid')
  }
  function patchStoryboardToolState(toolId:StoryboardToolId,patch:Partial<StoryboardToolState>){
    setSyncedCardIds(prev=>prev[toolId]?{...prev,[toolId]:false}:prev)
    update({
      ...project,
      music:buildSyncedMusic({
        storyboardToolState:{...activeToolState,...patch},
      }),
      updated:Date.now(),
    })
  }
  async function submitToolOutput(tool:StoryboardToolCard,formattedOutput:string){
    const trimmed=formattedOutput.trim()
    if(!trimmed||sending||inFlight.current)return
    setActiveCardId(tool.id)
    setSyncingCardId(tool.id)
    setSyncedCardIds(prev=>({...prev,[tool.id]:true}))
    if(innerWidth<1024)setLeft(true)
    const payload=`[${tool.title} Output]: ${trimmed}`
    await askSongwritingBot(payload,true,music)
  }
  async function submitFreeformOutput(card:StoryboardFreeformCard,formattedOutput:string){
    const trimmed=formattedOutput.trim()
    if(!trimmed||sending||inFlight.current)return
    setActiveCardId(card.id)
    setSyncingCardId(card.id)
    setSyncedCardIds(prev=>({...prev,[card.id]:true}))
    if(innerWidth<1024)setLeft(true)
    const payload=`[${CARD_LABEL_BY_KIND[card.kind]} Output]: ${trimmed}`
    await askSongwritingBot(payload,true,music)
  }

  return <div className="flex h-dvh min-h-[420px] flex-col bg-bg">
    <WorkspaceHeader project={project} navigation={navigation} update={update} hasUnsavedChanges={consentBridge.hasUnsavedChanges}><IconButton name="undo" label="Undo" disabled={!past.length} onClick={undo}/><IconButton name="redo" label="Redo" disabled={!future.length} onClick={redo}/><Button onClick={()=>openExportDialog(activeTab.id)}><Icon name="download" size={16}/>Export</Button><Button onClick={consentBridge.onRequestSave}><Icon name="check" size={16}/>Save Project</Button></WorkspaceHeader>
    <div className="relative flex min-h-0 flex-1">
      {left&&<aside className="absolute inset-y-0 left-0 z-10 flex w-[min(90vw,360px)] flex-col border-r border-line bg-card shadow-xl lg:static lg:w-[28%] lg:max-w-[370px] lg:shadow-none">
        <SideHeading title="AI Creative Partner" subtitle={`${routedBot.assistantName} · Suggestions are optional`} close={()=>setLeft(false)}/>
        <div ref={chat} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          <div className="rounded-xl bg-soft p-3"><span className={sourceBadgeClass('Your original work')}>Your original work</span><p className="mt-2 text-sm">{project.original.text||'Add a story concept in the canvas.'}</p></div>
          {suggestions.map(([title,text])=>{
            const onBoard=freeformCards.some(c=>c.title===title)
            const isRejected=project.decisions[title]==='rejected'
            return <article key={title} className="rounded-xl border border-line p-3"><div className="flex items-start justify-between gap-2"><h3 className="text-sm font-extrabold">{title}</h3><span className={aiTag}>{onBoard||project.decisions[title]==='accepted'?'Added':isRejected?'Dismissed':'AI starting point'}</span></div><p className="mt-2 text-sm text-muted">{text}</p><div className="mt-2 flex flex-wrap gap-1"><button type="button" className={smallButton} onClick={()=>addStarterSuggestionToBoard(title,text)}>{onBoard?'Added to board':'Use as starting point'}</button><button type="button" className={smallButton} onClick={()=>mixIdeaInChat(title)}>Mix with my idea</button><button type="button" className={smallButton} onClick={()=>update({...project,decisions:{...project.decisions,[title]:'rejected'},updated:Date.now()})}>Dismiss</button></div></article>
          })}
          {project.messages.map((rawEntry,i)=>{
            const entry=rawEntry as ChatMessageEntry
            const isUser=entry.role==='You'
            const distinctLimitation=!isUser?getDistinctLimitationsNote(entry.limitationsNote,entry.text):null
            const showFollowUp=!isUser&&Boolean(entry.followUpQuestion)&&!isRefusalLegalHealthOrSafetyReply(entry.text)&&!isQuestionAlreadyInReply(entry.followUpQuestion||'',entry.text)
            const visibleChoices=!isUser?filterDisplayChoices(entry.choices,entry.text):[]
            const indexedChoices=(entry.choices||[]).map((choice,idx)=>({choice,idx}))
            const visibleChoiceSet=new Set(visibleChoices)
            const optionChoices=indexedChoices.filter(({choice})=>visibleChoiceSet.has(choice)&&choice.type!=='quick-reply')
            const quickReplyChoices=indexedChoices.filter(({choice})=>visibleChoiceSet.has(choice)&&choice.type==='quick-reply')
            const toolItems=!isUser&&Array.isArray(entry.storyboardTools)?entry.storyboardTools.map(id=>STORYBOARD_TOOL_BY_ID.get(id)).filter((t):t is NonNullable<typeof t>=>Boolean(t)):[]
            return <div key={entry.id||i} data-message-id={entry.id} className={`space-y-2 rounded-xl p-3 text-sm ${isUser?'bg-soft':'border border-line'}`}>
              {isUser&&<span className={badge}>{entry.role}</span>}
              {isUser?<p className="whitespace-pre-wrap">{entry.text}</p>:<ChatReplyMarkdown text={entry.text}/>}
              {distinctLimitation&&<p className="text-[11px] leading-snug text-muted">{distinctLimitation}</p>}
              {showFollowUp&&<button type="button" className="block text-left text-xs font-semibold text-violet hover:underline" onClick={()=>setMessage(entry.followUpQuestion||'')}>{entry.followUpQuestion}</button>}
              {entry.consentRequest&&<ConsentPromptCard consent={entry.consentRequest} onAction={consentAction=>handleConsentAction(entry.id,consentAction)}/>}
              {optionChoices.length>0&&<div className="space-y-2 pt-1">
                {optionChoices.map(({choice,idx})=><div key={`${choice.title}-${idx}`} className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs font-extrabold">{choice.title}</strong>
                    <span className={aiTag}>{choice.status==='accepted'?'Added':choice.status==='rejected'?'Dismissed':'AI starting point'}</span>
                  </div>
                  {choice.status!=='rejected'&&<>
                    <p className="text-xs leading-relaxed text-muted">{choice.text}</p>
                    <div className="flex flex-wrap gap-1">
                      <button type="button" className={smallButton} disabled={choice.status==='accepted'} onClick={()=>applySongwritingChoice(entry.id,idx,choice)}>{choice.status==='accepted'?'Added to board':'Use as starting point'}</button>
                      <button type="button" className={smallButton} onClick={()=>mixIdeaInChat(choice.title)}>Mix with my idea</button>
                      <button type="button" className={smallButton} onClick={()=>dismissSongwritingChoice(entry.id,idx,choice)}>Dismiss</button>
                    </div>
                  </>}
                </div>)}
              </div>}
              {quickReplyChoices.length>0&&<div className="flex flex-wrap gap-1.5 pt-1">
                {quickReplyChoices.map(({choice,idx})=><button key={`${choice.title}-${idx}`} type="button" disabled={sending||Boolean(entry.quickReplyUsed)} onClick={()=>handleSongwritingQuickReply(entry.id,choice.text)} className="inline-flex min-h-8 items-center rounded-full border border-line bg-soft px-3 py-1 text-xs font-bold text-violet transition-colors hover:border-violet disabled:opacity-45">{choice.text}</button>)}
              </div>}
              {toolItems.length>0&&<div className="flex flex-wrap items-center gap-1.5 pt-1 text-xs">
                <span className="font-semibold text-muted">Try a tool:</span>
                {toolItems.map(tool=><button key={tool.id} type="button" onClick={()=>focusStoryboardTool(tool.id)} className="inline-flex items-center rounded-full border border-line bg-soft px-2.5 py-0.5 text-[11px] font-bold text-violet transition-colors hover:border-violet">{tool.title}</button>)}
              </div>}
              {entry.suggestions&&entry.suggestions.length>0&&<div className="space-y-2 pt-1">{entry.suggestions.map(s=><div key={s.id} className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5"><div className="flex items-center justify-between gap-2"><strong className="text-xs font-extrabold">{s.title}</strong><span className={aiTag}>{s.status==='accepted'?'Added':s.status==='rejected'?'Dismissed':'AI starting point'}</span></div>{s.status!=='rejected'&&<><p className="text-xs text-muted">{s.storyboardSection?s.storyboardSection.roleNote:s.description}</p>{s.storyboardSection?.emotionalStage&&<p className="text-[11px] font-semibold">Emotional stage: {s.storyboardSection.emotionalStage}</p>}<div className="flex flex-wrap gap-1"><button type="button" className={smallButton} disabled={s.status==='accepted'} onClick={()=>applySongwritingSuggestion(entry.id,s)}>{s.status==='accepted'?'Added to board':'Use as starting point'}</button><button type="button" className={smallButton} onClick={()=>mixIdeaInChat(s.title)}>Mix with my idea</button><button type="button" className={smallButton} onClick={()=>dismissSongwritingSuggestion(entry.id,s)}>Dismiss</button></div></>}</div>)}</div>}
            </div>
          })}
          {showVirtualStoryboardMsg&&<div className="space-y-2 rounded-xl border border-line p-3 text-sm"><ChatReplyMarkdown text={STORYBOARD_OPENED_MESSAGE}/></div>}
          {sending&&<AiThinkingIndicator ref={thinkingRef} assistantName={routedBot.assistantName}/>}
          {!sending&&aiError&&<AiErrorBanner message={aiError} onRetry={failedSend?()=>{void askSongwritingBot(failedSend.text,false,failedSend.musicOverride)}:undefined} onDismiss={()=>{setAiError('');setFailedSend(null)}}/>}
          {consentBridge.manageDataOpen&&<div ref={manageDataRef}><CreativeDataManagerPanel assistantName={routedBot.assistantName} project={project} persistedProjects={consentBridge.persistedProjects} assets={consentBridge.assets} onCancel={consentBridge.onCancelManageData} onCompleted={consentBridge.onCompleteManageData}/></div>}
        </div>
        <form className="border-t border-line p-3" onSubmit={e=>{e.preventDefault();void askSongwritingBot(message)}}><textarea ref={messageInputRef} value={message} onChange={e=>setMessage(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){if(e.nativeEvent.isComposing||e.keyCode===229)return;e.preventDefault();void askSongwritingBot(message)}}} aria-label="Ask your creative partner" placeholder="Ask about emotion, rhythm or progression…" className={`${input} min-h-20 resize-none`}/><Button gold className="mt-2" type="submit" disabled={!message.trim()||sending}>{sending?'Thinking…':'Ask Artuvo'} <Icon name="up" size={15}/></Button></form>
      </aside>}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="z-[2] flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-line bg-bg/95 px-2 sm:px-4">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {!left&&<IconButton name="panel" label="Open creative partner" onClick={()=>setLeft(true)}/>}
            <CanvasTabBar
              ariaLabel="Songwriting canvases"
              canvases={storyboardCanvases}
              activeCanvasId={activeTab.id}
              renamingTabId={renamingTabId}
              renameTabDraft={renameTabDraft}
              onRenameDraftChange={setRenameTabDraft}
              onStartRename={canvas=>{
                setTabMenu(null)
                setRenamingTabId(canvas.id)
                setRenameTabDraft(canvas.name)
              }}
              onCommitRename={commitTabRename}
              onCancelRename={()=>setRenamingTabId(null)}
              onSwitchCanvas={switchCanvas}
              onAddCanvas={addCanvas}
              tabMenu={tabMenu}
              onToggleTabMenu={(canvasId,rect)=>setTabMenu(prev=>prev?.canvasId===canvasId?null:{canvasId,top:rect.bottom+4,left:rect.left})}
              onCloseTabMenu={()=>setTabMenu(null)}
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <strong className="hidden text-sm whitespace-nowrap sm:inline">Musical Storyboard</strong>
            <OwnershipLegend/>
          </div>
        </div>
        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div className="pointer-events-none absolute left-3 top-3 z-20">
            <StoryboardFloatingToolbar
              mode={canvasMode}
              onChangeMode={changeCanvasMode}
              onAddCard={addFreeformCard}
              arrowStartActive={Boolean(arrowStartId)}
            />
          </div>
          <div
            ref={boardRef}
            onPointerDown={handleBoardPointerDown}
            aria-label="Musical Storyboard grid"
            className={`relative h-full w-full overflow-auto [background-image:radial-gradient(var(--line)_1.25px,transparent_1.25px)] [background-size:22px_22px] ${
              canvasMode==='hand'?(isPanning?'cursor-grabbing select-none':'cursor-grab select-none'):canvasMode==='arrow'?'cursor-crosshair':''
            }`}
          >
            {storyboardTools.length===0&&freeformCards.length===0?(
              <div className="pointer-events-none grid h-full min-h-[260px] place-items-center p-6 pl-[200px] text-center">
                <p className="max-w-sm rounded-2xl border border-line bg-card/90 px-5 py-4 text-sm text-muted shadow-sm">
                  Share a prompt or example verses in chat, or add cards from the toolbar to build your Musical Storyboard.
                </p>
              </div>
            ):(
              <div className="relative min-h-full min-w-full" style={{width:boardCanvasW,height:boardCanvasH}}>
                <StoryboardArrowsLayer
                  arrows={storyboardArrows}
                  nodeCenters={nodeCenters}
                  onDeleteArrow={deleteArrow}
                />
                {freeformCards.map(card=>{
                  const pos=freeformPosById.get(card.id)||{x:card.x,y:card.y}
                  const isDragging=draggingCard?.id===card.id
                  const isActive=activeCardId===card.id
                  const isSyncingThis=sending&&syncingCardId===card.id
                  const isSynced=Boolean(syncedCardIds[card.id])&&!isSyncingThis
                  return <FreeformCanvasCardView
                    key={card.id}
                    card={card}
                    pos={pos}
                    isDragging={isDragging}
                    isActive={isActive}
                    isArrowSource={arrowStartId===card.id}
                    mode={canvasMode}
                    onPointerDown={e=>startCardDrag(e,card.id)}
                    onClickCard={()=>handleCardClickInArrowMode(card.id)}
                    onPatch={patch=>patchFreeformCard(card.id,patch)}
                    onKeep={()=>keepFreeformCard(card.id)}
                    onDelete={()=>deleteFreeformCard(card.id)}
                    onRequestDelete={()=>setConfirmDeleteCardId(card.id)}
                    onDuplicate={()=>duplicateFreeformCard(card.id)}
                    onExport={()=>openExportDialog(activeTab.id,card.id)}
                    onUpdateAi={(activeCard,output)=>void submitFreeformOutput(activeCard,output)}
                    isSyncing={isSyncingThis}
                    isSynced={isSynced}
                    disableSend={sending}
                  />
                })}
                {storyboardTools.map(tool=>{
                  const pos=positionById.get(tool.id)||{x:224,y:28}
                  const isCollapsed=Boolean(collapsedCards[tool.id])
                  const isDragging=draggingCard?.id===tool.id
                  const isActive=activeCardId===tool.id
                  const isArrowSource=arrowStartId===tool.id
                  const isSyncingThis=sending&&syncingCardId===tool.id
                  const isSynced=Boolean(syncedCardIds[tool.id])&&!isSyncingThis
                  return <article
                    key={tool.id}
                    onPointerDown={e=>startCardDrag(e,tool.id)}
                    onClick={()=>handleCardClickInArrowMode(tool.id)}
                    style={{left:pos.x,top:pos.y}}
                    className={`absolute w-[min(336px,calc(100vw-48px))] touch-none select-none rounded-2xl border bg-card p-3.5 transition-shadow ${
                      isArrowSource?'z-20 cursor-crosshair border-violet ring-2 ring-violet shadow-xl':isDragging?'z-30 cursor-grabbing border-violet shadow-xl':isActive?'z-20 border-violet/70 shadow-lg':'z-10 border-line shadow-[0_3px_10px_rgba(33,16,61,0.06)] hover:border-violet/60 hover:shadow-md'
                    } ${canvasMode==='arrow'?'cursor-crosshair':'cursor-grab'}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span aria-hidden="true" className="grid size-2.5 shrink-0 rounded-full bg-gold ring-2 ring-gold/30"/>
                          <h3 className="truncate text-sm font-extrabold text-ink">{tool.title}</h3>
                        </div>
                        <p className="mt-0.5 pl-4.5 text-[11px] text-muted">{tool.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        aria-expanded={!isCollapsed}
                        aria-label={`${tool.title}. ${isCollapsed?'Collapsed. Click to expand':'Expanded. Click to collapse'}. Drag card to move on grid.`}
                        onClick={e=>{e.stopPropagation();toggleCardCollapse(tool.id)}}
                        onKeyDown={e=>handleCardKeyDown(e,tool.id)}
                        className="grid size-7 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-soft hover:text-ink"
                      >
                        <span aria-hidden="true" className={`transition-transform duration-150 ${isCollapsed?'':'rotate-180 text-violet'}`}>
                          <Icon name="chevron" size={14}/>
                        </span>
                      </button>
                    </div>
                    {!isCollapsed&&(
                      <InteractiveStoryboardToolBody
                        tool={tool}
                        music={music}
                        onPatchToolState={patch=>patchStoryboardToolState(tool.id,patch)}
                        onUpdateAi={(activeTool,output)=>void submitToolOutput(activeTool,output)}
                        isSyncing={isSyncingThis}
                        isSynced={isSynced}
                        disableSend={sending}
                      />
                    )}
                  </article>
                })}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>{status&&<div role="status" className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-line bg-card px-4 py-2 text-sm shadow-lg"><span>{status}</span>{canUndoStatus&&past.length>0&&<button type="button" onClick={undo} className="font-bold text-violet underline hover:opacity-80">Undo</button>}</div>}
    {exportOpen&&<SongwritingExportDialog project={project} canvases={storyboardCanvases} activeId={activeTab.id} storyboardTools={autoStoryboardTools} targetCanvasId={exportTargetCanvasId} targetCardId={exportTargetCardId} close={()=>setExportOpen(false)}/>}
    <CanvasTabMenu
      tabMenu={tabMenu}
      canvases={storyboardCanvases}
      onClose={()=>setTabMenu(null)}
      onRename={canvas=>{
        setRenamingTabId(canvas.id)
        setRenameTabDraft(canvas.name)
      }}
      onDuplicate={duplicateCanvas}
      onExport={canvasId=>openExportDialog(canvasId)}
      onRequestDelete={canvasId=>setConfirmDeleteCanvasId(canvasId)}
    />
    {confirmDeleteCardId&&(()=>{
      const targetCard=freeformCards.find(c=>c.id===confirmDeleteCardId)
      if(!targetCard)return null
      const label=targetCard.title.trim()||CARD_LABEL_BY_KIND[targetCard.kind]
      return <Modal title="Delete sticky note?" close={()=>setConfirmDeleteCardId(null)}>
        <p className="mb-5 text-sm text-muted">
          “{label}” will be removed from this storyboard. You can still undo this action.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={()=>setConfirmDeleteCardId(null)}>Cancel</Button>
          <button
            type="button"
            onClick={()=>{
              const id=confirmDeleteCardId
              setConfirmDeleteCardId(null)
              deleteFreeformCard(id)
            }}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#E5484D] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#cf393e]"
          >
            Delete
          </button>
        </div>
      </Modal>
    })()}
    {(()=>{
      const targetCanvas=confirmDeleteCanvasId?storyboardCanvases.find(c=>c.id===confirmDeleteCanvasId)||null:null
      const cardCount=targetCanvas?targetCanvas.freeformCards.length+(targetCanvas.includeAutoTools===false?0:autoStoryboardTools.length):0
      return <DeleteCanvasModal
        targetCanvas={targetCanvas}
        description={targetCanvas?`${cardCount} card${cardCount===1?'':'s'} on this tab will be removed from the project.`:''}
        onCancel={()=>setConfirmDeleteCanvasId(null)}
        onConfirmDelete={id=>{
          setConfirmDeleteCanvasId(null)
          deleteCanvas(id)
        }}
      />
    })()}
  </div>
}

const PEAKS_PER_SECOND=250
const WAVEFORM_TILE_WIDTH=2048
const BASE_PX_PER_SECOND=20
const MIN_REMIX_ZOOM=0.02
const MAX_REMIX_ZOOM=10

type WaveformPeaks={
  peaksPerSec:number
  mins:Float32Array
  maxs:Float32Array
  duration:number
  maxAbs:number
}
type DecodedAudioInfo={
  buffer:AudioBuffer
  duration:number
  peaks:WaveformPeaks
}

function computeWaveformPeaks(buffer:AudioBuffer):WaveformPeaks {
  const duration=buffer.duration
  const totalBuckets=Math.max(1,Math.ceil(duration*PEAKS_PER_SECOND))
  const mins=new Float32Array(totalBuckets)
  const maxs=new Float32Array(totalBuckets)
  const channelCount=Math.max(1,buffer.numberOfChannels)
  const channels=Array.from({length:channelCount},(_,c)=>buffer.getChannelData(c))
  const sampleRate=buffer.sampleRate
  const totalSamples=buffer.length
  let maxAbs=0

  for(let b=0;b<totalBuckets;b++){
    const startSample=Math.floor((b/PEAKS_PER_SECOND)*sampleRate)
    const endSample=Math.min(totalSamples,Math.max(startSample+1,Math.floor(((b+1)/PEAKS_PER_SECOND)*sampleRate)))
    if(startSample>=totalSamples)break
    const span=endSample-startSample
    const stride=span>128?Math.floor(span/64):1
    let minVal=1
    let maxVal=-1
    for(let s=startSample;s<endSample;s+=stride){
      let mixed=0
      for(let c=0;c<channelCount;c++)mixed+=channels[c][s]
      mixed/=channelCount
      if(mixed<minVal)minVal=mixed
      if(mixed>maxVal)maxVal=mixed
    }
    if(minVal>maxVal){minVal=0;maxVal=0}
    mins[b]=minVal
    maxs[b]=maxVal
    const abs=Math.max(Math.abs(minVal),Math.abs(maxVal))
    if(abs>maxAbs)maxAbs=abs
  }
  return {peaksPerSec:PEAKS_PER_SECOND,mins,maxs,duration,maxAbs}
}

async function createTimeStretchedBuffer(
  ctx:BaseAudioContext,
  buffer:AudioBuffer,
  speed:number,
  shouldAbort:()=>boolean,
):Promise<AudioBuffer> {
  const safeSpeed=Math.max(0.25,Math.min(4,speed||1))
  if(Math.abs(safeSpeed-1)<=0.001)return buffer
  const inLen=buffer.length
  const numChannels=Math.max(1,buffer.numberOfChannels)
  const sampleRate=buffer.sampleRate
  if(inLen<128)return buffer
  const outLen=Math.max(1,Math.round(inLen/safeSpeed))

  let frameSize=sampleRate>=32000?2048:1024
  while(frameSize>inLen&&frameSize>128)frameSize>>=1
  const halfFrame=frameSize>>1
  const hopSynth=Math.max(32,halfFrame)
  const searchRadius=Math.min(Math.round(0.012*sampleRate),Math.max(32,halfFrame))

  const inChannels=Array.from({length:numChannels},(_,c)=>buffer.getChannelData(c))
  const mono=new Float32Array(inLen)
  if(numChannels===1){
    mono.set(inChannels[0])
  }else{
    for(let i=0;i<inLen;i++){
      let sum=0
      for(let c=0;c<numChannels;c++)sum+=inChannels[c][i]
      mono[i]=sum/numChannels
    }
  }

  const win=new Float32Array(frameSize)
  for(let i=0;i<frameSize;i++){
    win[i]=0.5*(1-Math.cos((2*Math.PI*i)/frameSize))
  }

  const outChannels=Array.from({length:numChannels},()=>new Float32Array(outLen))
  const norm=new Float32Array(outLen)
  const maxInStart=Math.max(0,inLen-frameSize)
  let prevAnalysisStart=0
  let frameCount=0

  for(let outPos=0;outPos<outLen;outPos+=hopSynth){
    if(shouldAbort())return buffer
    let bestStart=0
    if(outPos===0||maxInStart===0){
      bestStart=0
    }else{
      const targetStart=Math.max(0,Math.min(maxInStart,Math.round(outPos*safeSpeed)))
      const refStart=Math.max(0,Math.min(maxInStart,prevAnalysisStart+hopSynth))
      const matchLen=Math.min(halfFrame,512,inLen-refStart)
      let eRef=0
      for(let j=0;j<matchLen;j+=4){
        const v=mono[refStart+j]
        eRef+=v*v
      }
      if(eRef<1e-8){
        bestStart=targetStart
      }else{
        const minCand=Math.max(0,targetStart-searchRadius)
        const maxCand=Math.min(maxInStart,targetStart+searchRadius)
        let bestCoarse=targetStart
        let bestScore=-1
        for(let cand=minCand;cand<=maxCand;cand+=4){
          let dot=0
          let eCand=0
          for(let j=0;j<matchLen;j+=4){
            const r=mono[refStart+j]
            const cVal=mono[cand+j]
            dot+=r*cVal
            eCand+=cVal*cVal
          }
          if(eCand<1e-10)continue
          const score=dot/Math.sqrt(eRef*eCand)
          if(score>bestScore){
            bestScore=score
            bestCoarse=cand
          }
        }
        const fineMin=Math.max(minCand,bestCoarse-4)
        const fineMax=Math.min(maxCand,bestCoarse+4)
        bestStart=bestCoarse
        let bestFineScore=-1
        let eRefFine=0
        for(let j=0;j<matchLen;j+=2){
          const v=mono[refStart+j]
          eRefFine+=v*v
        }
        if(eRefFine>1e-8){
          for(let cand=fineMin;cand<=fineMax;cand++){
            let dot=0
            let eCand=0
            for(let j=0;j<matchLen;j+=2){
              const r=mono[refStart+j]
              const cVal=mono[cand+j]
              dot+=r*cVal
              eCand+=cVal*cVal
            }
            if(eCand<1e-10)continue
            const score=dot/Math.sqrt(eRefFine*eCand)
            if(score>bestFineScore){
              bestFineScore=score
              bestStart=cand
            }
          }
        }
      }
    }

    prevAnalysisStart=bestStart
    const copyLen=Math.min(frameSize,outLen-outPos,inLen-bestStart)
    for(let i=0;i<copyLen;i++){
      const w=win[i]
      norm[outPos+i]+=w
      for(let ch=0;ch<numChannels;ch++){
        outChannels[ch][outPos+i]+=inChannels[ch][bestStart+i]*w
      }
    }

    frameCount++
    if(frameCount%250===0){
      await new Promise<void>(resolve=>setTimeout(resolve,0))
    }
  }

  if(shouldAbort())return buffer

  for(let i=0;i<outLen;i++){
    const n=norm[i]
    if(n>1e-4){
      const inv=1/n
      for(let ch=0;ch<numChannels;ch++){
        outChannels[ch][i]*=inv
      }
    }
  }

  const stretched=ctx.createBuffer(numChannels,outLen,sampleRate)
  for(let ch=0;ch<numChannels;ch++){
    stretched.copyToChannel(outChannels[ch],ch)
  }
  return stretched
}

const CLIP_TONES=[
  {bg:'bg-[#d9c1f2] text-[#28153d]',wave:'rgba(40, 21, 61, 0.72)',fade:'rgba(40, 21, 61, 0.14)',badge:'bg-white/85 text-[#21103D]'},
  {bg:'bg-[#ffe091] text-[#2d1e0b]',wave:'rgba(45, 30, 11, 0.72)',fade:'rgba(45, 30, 11, 0.14)',badge:'bg-white/85 text-[#21103D]'},
  {bg:'bg-[#b9d8d2] text-[#14302c]',wave:'rgba(20, 48, 44, 0.72)',fade:'rgba(20, 48, 44, 0.14)',badge:'bg-white/85 text-[#21103D]'},
]

function WaveformTileCanvas({
  peaks,
  tileLeft,
  tileWidth,
  clipWidth,
  trimStart,
  duration,
  speed,
  fadeIn,
  fadeOut,
  toneIndex,
}:{
  peaks:WaveformPeaks
  tileLeft:number
  tileWidth:number
  clipWidth:number
  trimStart:number
  duration:number
  speed:number
  fadeIn:number
  fadeOut:number
  toneIndex:number
}) {
  const canvasRef=useRef<HTMLCanvasElement>(null)
  useLayoutEffect(()=>{
    const canvas=canvasRef.current
    if(!canvas)return
    const ctx=canvas.getContext('2d')
    if(!ctx)return
    const height=Math.max(24,canvas.parentElement?.clientHeight||64)
    const cssWidth=Math.max(1,Math.ceil(tileWidth))
    const dpr=Math.min(2,window.devicePixelRatio||1)
    canvas.width=Math.max(1,Math.round(cssWidth*dpr))
    canvas.height=Math.max(1,Math.round(height*dpr))
    ctx.setTransform(dpr,0,0,dpr,0,0)
    ctx.clearRect(0,0,cssWidth,height)

    const tone=CLIP_TONES[toneIndex%CLIP_TONES.length]
    const norm=peaks.maxAbs>0.02?Math.min(3.5,0.94/peaks.maxAbs):1
    const midY=height/2
    const halfH=Math.max(4,height/2-1)
    const safeClipWidth=Math.max(1,clipWidth)
    const safeSpeed=Math.max(0.25,speed||1)
    const totalBuckets=peaks.mins.length

    ctx.fillStyle=tone.wave
    for(let px=0;px<cssWidth;px++){
      const globalX=tileLeft+px
      const t0=(globalX/safeClipWidth)*duration
      const t1=((globalX+1)/safeClipWidth)*duration
      const srcStart=trimStart+t0*safeSpeed
      const srcEnd=trimStart+t1*safeSpeed
      if(srcStart>=peaks.duration||totalBuckets===0){
        ctx.fillRect(px,midY-0.75,1,1.5)
        continue
      }
      const b0=Math.max(0,Math.min(totalBuckets-1,Math.floor(srcStart*peaks.peaksPerSec)))
      const b1=Math.max(b0,Math.min(totalBuckets-1,Math.floor(srcEnd*peaks.peaksPerSec)))
      let minV=1
      let maxV=-1
      for(let b=b0;b<=b1;b++){
        if(peaks.mins[b]<minV)minV=peaks.mins[b]
        if(peaks.maxs[b]>maxV)maxV=peaks.maxs[b]
      }
      const minScaled=Math.max(-1,minV*norm)
      const maxScaled=Math.min(1,maxV*norm)
      const topY=midY-maxScaled*halfH
      const botY=midY-minScaled*halfH
      const barH=Math.max(1.5,botY-topY)
      ctx.fillRect(px,Math.min(height-1.5,topY),1,barH)
    }

    if(fadeIn>0&&duration>0){
      const fadeInPx=Math.min(safeClipWidth,(fadeIn/duration)*safeClipWidth)
      if(tileLeft<fadeInPx){
        const endPx=Math.min(cssWidth,fadeInPx-tileLeft)
        ctx.fillStyle=tone.fade
        ctx.beginPath()
        ctx.moveTo(0,0)
        ctx.lineTo(endPx,0)
        const endRatio=Math.min(1,(tileLeft+endPx)/fadeInPx)
        ctx.lineTo(endPx,height*(1-endRatio))
        const startRatio=tileLeft/fadeInPx
        ctx.lineTo(0,height*(1-startRatio))
        ctx.closePath()
        ctx.fill()
      }
    }
    if(fadeOut>0&&duration>0){
      const fadeOutStartPx=Math.max(0,safeClipWidth-(fadeOut/duration)*safeClipWidth)
      const fadeOutWidth=safeClipWidth-fadeOutStartPx
      if(fadeOutWidth>0&&tileLeft+cssWidth>fadeOutStartPx){
        const startPx=Math.max(0,fadeOutStartPx-tileLeft)
        ctx.fillStyle=tone.fade
        ctx.beginPath()
        ctx.moveTo(startPx,0)
        ctx.lineTo(cssWidth,0)
        const endRatio=Math.min(1,(tileLeft+cssWidth-fadeOutStartPx)/fadeOutWidth)
        const startRatio=Math.max(0,(tileLeft+startPx-fadeOutStartPx)/fadeOutWidth)
        ctx.lineTo(cssWidth,height*endRatio)
        ctx.lineTo(startPx,height*startRatio)
        ctx.closePath()
        ctx.fill()
      }
    }
  },[peaks,tileLeft,tileWidth,clipWidth,trimStart,duration,speed,fadeIn,fadeOut,toneIndex])

  return <canvas
    ref={canvasRef}
    aria-hidden="true"
    style={{left:tileLeft,width:tileWidth}}
    className="pointer-events-none absolute inset-y-0 h-full"
  />
}

const ClipWaveform=memo(function ClipWaveform({
  peaks,
  widthPx,
  trimStart,
  duration,
  speed,
  fadeIn,
  fadeOut,
  isDecoding,
  isUnavailable,
  toneIndex,
}:{
  peaks?:WaveformPeaks
  widthPx:number
  trimStart:number
  duration:number
  speed:number
  fadeIn:number
  fadeOut:number
  isDecoding:boolean
  isUnavailable:boolean
  toneIndex:number
}) {
  if(!peaks){
    return <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden px-2" aria-hidden="true">
      <div className="absolute inset-0 opacity-20 [background-image:repeating-linear-gradient(-45deg,currentColor_0,currentColor_1px,transparent_1px,transparent_8px)]"/>
      {widthPx>=88&&<span className="relative rounded bg-white/75 px-1.5 py-0.5 text-[10px] font-semibold text-[#21103D]">
        {isDecoding?'Decoding waveform…':isUnavailable?'Audio unavailable':'Loading audio…'}
      </span>}
    </div>
  }

  const tileCount=Math.max(1,Math.ceil(widthPx/WAVEFORM_TILE_WIDTH))
  const tiles:number[]=[]
  for(let i=0;i<tileCount;i++)tiles.push(i)

  return <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
    {tiles.map(idx=>{
      const tileLeft=idx*WAVEFORM_TILE_WIDTH
      const tileRight=Math.min(widthPx,(idx+1)*WAVEFORM_TILE_WIDTH)
      const tileWidth=Math.max(1,tileRight-tileLeft)
      return <WaveformTileCanvas
        key={idx}
        peaks={peaks}
        tileLeft={tileLeft}
        tileWidth={tileWidth}
        clipWidth={widthPx}
        trimStart={trimStart}
        duration={duration}
        speed={speed}
        fadeIn={fadeIn}
        fadeOut={fadeOut}
        toneIndex={toneIndex}
      />
    })}
  </div>
})

const MAX_REMIX_ATTACHMENTS=3
const MAX_REMIX_AUDIO_BYTES=20*1024*1024
const MAX_REMIX_HISTORY=50
const MAX_REMIX_NAME_LENGTH=40
const MIN_REMIX_BPM=40
const MAX_REMIX_BPM=220
const REMIX_AUDIO_ACCEPT='.mp3,.wav,.m4a,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a'
const VALID_AUDIO_MIMES=new Set(['audio/mpeg','audio/mp3','audio/wav','audio/wave','audio/x-wav','audio/mp4','audio/x-m4a','audio/m4a','audio/aac'])

type QueuedRemixAudio={id:string;file:File}
type RemixSnapshot={title:string;music:MusicProjectData;files:Asset[];selected:string|null;selectedTrack:number|null;suggestionStatuses:Record<string,AiSuggestionStatus|undefined>}

function clampRemixBpm(value:number):number {
  if(!Number.isFinite(value))return 120
  return Math.max(MIN_REMIX_BPM,Math.min(MAX_REMIX_BPM,Math.round(value)))
}
function getSoloTracks(music:MusicProjectData):number[] {
  if(Array.isArray(music.soloTracks))return music.soloTracks
  if(music.soloTrack!==null&&music.soloTrack!==undefined)return [music.soloTrack]
  return []
}
function isTrackAudible(trackIndex:number,mutedTracks:readonly number[],soloTracks:readonly number[]):boolean {
  if(mutedTracks.includes(trackIndex))return false
  if(soloTracks.length>0&&!soloTracks.includes(trackIndex))return false
  return true
}
function computeProjectDuration(clips:readonly AudioClip[],music:MusicProjectData):number {
  const maxClipEnd=clips.reduce((max,clip)=>Math.max(max,clip.start+clip.duration),0)
  if(clips.length===0||maxClipEnd<=0){
    return music.durationCustomized?(music.duration||180):180
  }
  const roundedEnd=Number(maxClipEnd.toFixed(2))
  if(music.durationCustomized){
    return Math.max(music.duration||180,roundedEnd)
  }
  return roundedEnd
}
function getAdaptiveTickStep(pxPerSecond:number):number {
  const candidates=[1,2,5,10,15,30,60,120,300]
  for(const step of candidates){
    if(step*pxPerSecond>=56)return step
  }
  return 300
}
function collectSuggestionStatuses(messages:AiConversationEntry[]):Record<string,AiSuggestionStatus|undefined> {
  const map:Record<string,AiSuggestionStatus|undefined>={}
  for(const msg of messages){
    for(const s of msg.suggestions||[])map[s.id]=s.status
  }
  return map
}
function applySuggestionStatuses(messages:AiConversationEntry[],statuses:Record<string,AiSuggestionStatus|undefined>):AiConversationEntry[] {
  return messages.map(msg=>msg.suggestions?.length?{...msg,suggestions:msg.suggestions.map(s=>Object.prototype.hasOwnProperty.call(statuses,s.id)?{...s,status:statuses[s.id]}:s)}:msg)
}
function isSupportedRemixAudio(file:File):boolean {
  const hasDot=file.name.includes('.')
  const suffix=hasDot?ext(file.name).toLowerCase():''
  const hasValidExt=['mp3','wav','m4a'].includes(suffix)
  const mime=(file.type||'').toLowerCase()
  if(mime)return VALID_AUDIO_MIMES.has(mime)&&(!hasDot||hasValidExt)
  return hasValidExt
}
function formatFileSize(bytes:number):string {
  if(bytes<1024)return `${bytes} B`
  if(bytes<1024*1024)return `${Math.max(1,Math.round(bytes/1024))} KB`
  return `${(bytes/(1024*1024)).toFixed(1)} MB`
}
function buildClipsForAssets(existingClips:AudioClip[],assets:Asset[]):AudioClip[] {
  const usedTracks=new Set(existingClips.map(clip=>clip.track))
  return assets.map((asset):AudioClip=>{
    let track=0
    while(usedTracks.has(track))track++
    usedTracks.add(track)
    return {id:uid(),assetId:asset.id,name:asset.name.slice(0,MAX_REMIX_NAME_LENGTH),track,start:0,duration:24,trimStart:0,trimEnd:0,volume:85,fadeIn:0,fadeOut:0,speed:1,source:'Original upload'}
  })
}
function formatTimestamp(seconds:number):string {
  const clamped=Math.max(0,Math.floor(seconds))
  return `${Math.floor(clamped/60)}:${String(clamped%60).padStart(2,'0')}`
}
function formatPreciseTimestamp(seconds:number):string {
  const clamped=Math.max(0,seconds)
  const totalWhole=Math.floor(clamped+1e-6)
  const mins=Math.floor(totalWhole/60)
  const secs=totalWhole%60
  const frac=Math.round((clamped-totalWhole)*100)
  const base=`${mins}:${String(secs).padStart(2,'0')}`
  return frac>0&&frac<100?`${base}.${String(frac).padStart(2,'0')}`:base
}
function formatSplitPieceName(baseName:string,pieceIndex:1|2):string {
  const suffix=` (${pieceIndex})`
  const head=baseName.slice(0,Math.max(1,MAX_REMIX_NAME_LENGTH-suffix.length)).trimEnd()
  return `${head}${suffix}`.slice(0,MAX_REMIX_NAME_LENGTH)
}
function resolveSuggestedClip(currentMusic:MusicProjectData,action:AiAudioTimelineActionPayload|undefined,selectedClipId:string|null):AudioClip|undefined {
  if(!currentMusic.clips.length)return undefined
  if(action?.targetClipName){
    const needle=action.targetClipName.trim().toLowerCase()
    const exact=currentMusic.clips.find(c=>c.name.toLowerCase()===needle)
    if(exact)return exact
    const partial=currentMusic.clips.find(c=>c.name.toLowerCase().includes(needle)||needle.includes(c.name.toLowerCase()))
    if(partial)return partial
  }
  if(typeof action?.targetTrackNumber==='number'){
    const onTrack=currentMusic.clips.find(c=>c.track===action.targetTrackNumber!-1)
    if(onTrack)return onTrack
  }
  if(selectedClipId){
    const selectedClip=currentMusic.clips.find(c=>c.id===selectedClipId)
    if(selectedClip)return selectedClip
  }
  return currentMusic.clips.length===1?currentMusic.clips[0]:undefined
}
function getSuggestionBadgeLabel(s:AiStructuredSuggestion):string {
  if(s.status==='accepted')return 'Applied'
  switch(s.timelineAction?.actionType){
    case 'marker':return 'Marker'
    case 'trim-clip':return 'Trim clip'
    case 'move-clip':return 'Move clip'
    case 'rename-track':return 'Rename track'
    case 'change-bpm':return 'Tempo'
    default:return s.timelineAction?.isSimulated?'Advisory':'Timeline cue'
  }
}
function getSuggestionAcceptLabel(s:AiStructuredSuggestion):string {
  if(s.status==='accepted')return 'Applied'
  switch(s.timelineAction?.actionType){
    case 'trim-clip':return 'Accept trim'
    case 'move-clip':return 'Accept move'
    case 'rename-track':return 'Accept rename'
    case 'change-bpm':return 'Accept tempo'
    default:return 'Accept marker'
  }
}

function InlineEditableName({
  value,
  ariaLabel,
  onSave,
  maxLength=MAX_REMIX_NAME_LENGTH,
  className='',
  inputClassName='',
  buttonClassName='',
  stopPropagation=false,
  onEditingChange,
}:{
  value:string
  ariaLabel:string
  onSave:(nextName:string)=>void
  maxLength?:number
  className?:string
  inputClassName?:string
  buttonClassName?:string
  stopPropagation?:boolean
  onEditingChange?:(editing:boolean)=>void
}) {
  const [editing,setEditing]=useState(false)
  const [draft,setDraft]=useState(value)
  const inputRef=useRef<HTMLInputElement>(null)
  const buttonRef=useRef<HTMLButtonElement>(null)
  const composingRef=useRef(false)
  const settledRef=useRef(false)
  useEffect(()=>{if(!editing)setDraft(value)},[value,editing])
  useEffect(()=>{if(editing){inputRef.current?.focus();inputRef.current?.select()}},[editing])
  function startEdit(){
    settledRef.current=false
    setDraft(value.slice(0,maxLength))
    setEditing(true)
    onEditingChange?.(true)
  }
  function commitEdit(){
    if(settledRef.current)return
    settledRef.current=true
    const trimmed=draft.trim().slice(0,maxLength)
    setEditing(false)
    onEditingChange?.(false)
    if(trimmed&&trimmed!==value)onSave(trimmed)
    else setDraft(value)
    requestAnimationFrame(()=>buttonRef.current?.focus())
  }
  function cancelEdit(){
    if(settledRef.current)return
    settledRef.current=true
    setDraft(value)
    setEditing(false)
    onEditingChange?.(false)
    requestAnimationFrame(()=>buttonRef.current?.focus())
  }
  if(editing){
    return <input
      ref={inputRef}
      type="text"
      aria-label={`Edit ${ariaLabel}`}
      maxLength={maxLength}
      value={draft}
      draggable={false}
      onChange={e=>setDraft(e.target.value.slice(0,maxLength))}
      onCompositionStart={()=>{composingRef.current=true}}
      onCompositionEnd={()=>{composingRef.current=false}}
      onMouseDown={e=>{if(stopPropagation)e.stopPropagation()}}
      onClick={e=>{if(stopPropagation)e.stopPropagation()}}
      onBlur={commitEdit}
      onKeyDown={e=>{
        e.stopPropagation()
        if(e.key==='Enter'){
          if(e.nativeEvent.isComposing||composingRef.current||e.keyCode===229)return
          e.preventDefault()
          commitEdit()
        }else if(e.key==='Escape'){
          e.preventDefault()
          cancelEdit()
        }
      }}
      className={`min-w-0 flex-1 rounded border border-violet bg-card px-1.5 py-0.5 text-xs font-bold text-ink focus:outline-none ${inputClassName}`}
    />
  }
  return <div className={`flex min-w-0 items-center gap-0.5 ${className}`}>
    <span
      onDoubleClick={e=>{if(stopPropagation)e.stopPropagation();startEdit()}}
      title={`${value} · double-click or click pencil to rename`}
      className="min-w-0 flex-1 truncate"
    >
      {value}
    </span>
    <button
      ref={buttonRef}
      type="button"
      draggable={false}
      aria-label={`Rename ${ariaLabel}: ${value}`}
      title={`Rename ${ariaLabel}`}
      onMouseDown={e=>{if(stopPropagation)e.stopPropagation()}}
      onClick={e=>{if(stopPropagation)e.stopPropagation();startEdit()}}
      className={`grid size-5 shrink-0 place-items-center rounded transition-colors hover:bg-soft/80 ${buttonClassName}`}
    >
      <Icon name="squarePen" size={11}/>
    </button>
  </div>
}

const REMIX_COLLAPSE_WORD_LIMIT=120

function countWords(text:string):number {
  const trimmed=text.trim()
  return trimmed?trimmed.split(/\s+/).length:0
}

function CollapsibleRemixReply({text}:{text:string}) {
  const [expanded,setExpanded]=useState(false)
  const words=countWords(text)
  const isLong=words>REMIX_COLLAPSE_WORD_LIMIT
  if(!isLong){
    return <ChatReplyMarkdown text={text} className="text-[13.5px] leading-[1.55]"/>
  }
  return <div className="space-y-2">
    <div className={expanded?'':'relative max-h-40 overflow-hidden'}>
      <ChatReplyMarkdown text={text} className="text-[13.5px] leading-[1.55]"/>
      {!expanded&&<div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-card via-card/85 to-transparent"/>}
    </div>
    <button
      type="button"
      aria-expanded={expanded}
      onClick={()=>setExpanded(prev=>!prev)}
      className="inline-flex min-h-7 items-center rounded-lg border border-line bg-soft px-2.5 py-1 text-xs font-bold text-violet transition-colors hover:bg-bg"
    >
      {expanded?'Show less':'Show more'}
    </button>
  </div>
}

type NumericPropKey='start'|'trimStart'|'trimEnd'|'fadeIn'|'fadeOut'

function RemixWorkspace({project,update,navigation,upload,saveAsset,removeAsset,consentBridge}:Props) {
  const music=project.music||fallbackMusic(project)
  const effectiveBpm=clampRemixBpm(music.bpm)
  const mutedTracks=music.mutedTracks||[]
  const soloTracks=getSoloTracks(music)
  const projectDuration=computeProjectDuration(music.clips,music)
  const [left,setLeft]=useState(()=>innerWidth>=1024),[right,setRight]=useState(()=>innerWidth>=768),[selected,setSelected]=useState<string|null>(music.clips[0]?.id||null),[selectedTrack,setSelectedTrack]=useState<number|null>(()=>music.clips[0]?.track??0)
  const [activeTool,setActiveTool]=useState<'pointer'|'scissors'>('pointer')
  const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[zoom,setZoom]=useState(1),[snap,setSnap]=useState(true),[metronome,setMetronome]=useState(false),[metronomeVolume,setMetronomeVolume]=useState(75),[beatFlash,setBeatFlash]=useState<{count:number;isAccent:boolean;id:number;pulse:boolean}|null>(null),[countGrid,setCountGrid]=useState(false),[status,setStatus]=useState(''),[message,setMessage]=useState(''),[sending,setSending]=useState(false),[audioWarning,setAudioWarning]=useState(''),[pendingTrackFiles,setPendingTrackFiles]=useState<File[]|null>(null)
  const [bpmDraft,setBpmDraft]=useState(String(effectiveBpm))
  const [attachedAudio,setAttachedAudio]=useState<QueuedRemixAudio[]>([]),[audioConsent,setAudioConsent]=useState(false),[attachError,setAttachError]=useState(''),[dragActive,setDragActive]=useState(false)
  const [editingClipId,setEditingClipId]=useState<string|null>(null)
  const [dragLabel,setDragLabel]=useState<{clipId:string;text:string}|null>(null)
  const [draggingClipId,setDraggingClipId]=useState<string|null>(null)
  const [propDrafts,setPropDrafts]=useState<Partial<Record<NumericPropKey,string>>>({})
  const [propErrors,setPropErrors]=useState<Partial<Record<NumericPropKey,string>>>({})
  const [hasPendingGesture,setHasPendingGesture]=useState(false)
  const [streamingReply,setStreamingReply]=useState(''),[streamStatus,setStreamStatus]=useState<'thinking'|'retrying'>('thinking'),[elapsedSeconds,setElapsedSeconds]=useState(0),[aiError,setAiError]=useState(''),[failedSend,setFailedSend]=useState<{text:string;isInitialSeed?:boolean}|null>(null)
  const [past,setPast]=useState<RemixSnapshot[]>([]),[future,setFuture]=useState<RemixSnapshot[]>([])
  const [decodedAudio,setDecodedAudio]=useState<Record<string,DecodedAudioInfo>>({})
  const [decodingAssetIds,setDecodingAssetIds]=useState<Record<string,boolean>>({})
  const [unavailableAssetIds,setUnavailableAssetIds]=useState<Record<string,boolean>>({})
  const [exporting,setExporting]=useState(false)
  const [viewportWidth,setViewportWidth]=useState(920)
  useEffect(()=>{
    setPendingTrackFiles(null);setAttachedAudio([]);setAudioConsent(false);setAttachError('');setAudioWarning('');setDragActive(false);setEditingClipId(null);setDragLabel(null);setDraggingClipId(null);setActiveTool('pointer');setPropDrafts({});setPropErrors({});setHasPendingGesture(false);setStreamingReply('');setStreamStatus('thinking');setElapsedSeconds(0);setAiError('');setFailedSend(null);setSending(false);setPast([]);setFuture([]);setPlaying(false);setTime(0);setExporting(false)
    setDecodedAudio({});setDecodingAssetIds({});setUnavailableAssetIds({})
    const initialClips=(project.music||fallbackMusic(project)).clips
    setSelected(initialClips[0]?.id||null)
    setSelectedTrack(initialClips[0]?.track??0)
  },[project.id])
  useEffect(()=>{setBpmDraft(String(effectiveBpm))},[effectiveBpm])
  useEffect(()=>{
    if(!sending){setElapsedSeconds(0);return}
    setElapsedSeconds(0)
    const startedAt=Date.now()
    const timer=window.setInterval(()=>{setElapsedSeconds(Math.floor((Date.now()-startedAt)/1000))},1000)
    return()=>window.clearInterval(timer)
  },[sending])

  const seededInitial=useRef<string|null>(null), inFlight=useRef(false), mountedRef=useRef(true), activeProjectRef=useRef(project.id), projectRef=useRef(project), selectedRef=useRef(selected), selectedTrackRef=useRef(selectedTrack), chat=useRef<HTMLDivElement>(null), thinkingRef=useRef<HTMLDivElement>(null), streamingRef=useRef<HTMLDivElement>(null), manageDataRef=useRef<HTMLDivElement>(null), chatInputRef=useRef<HTMLTextAreaElement>(null), pendingBotScrollId=useRef<string|null>(null), sideAttachInputRef=useRef<HTMLInputElement>(null), chatComposingRef=useRef(false), fieldComposingRef=useRef(false), clipNameInputRef=useRef<HTMLInputElement>(null)
  const timelineScrollRef=useRef<HTMLDivElement>(null), timelineAreaRef=useRef<HTMLDivElement>(null), lanesRef=useRef<HTMLDivElement>(null)
  const focusedPropKeyRef=useRef<NumericPropKey|null>(null), didDragClipRef=useRef(false), dragMinDurationRef=useRef<number|null>(null)
  useLayoutEffect(()=>{projectRef.current=project},[project])
  useLayoutEffect(()=>{selectedRef.current=selected},[selected])
  useLayoutEffect(()=>{selectedTrackRef.current=selectedTrack},[selectedTrack])
  useEffect(()=>{
    const session=++decodeSessionRef.current
    const stretchSession=++stretchSessionRef.current
    mountedRef.current=true
    activeProjectRef.current=project.id
    inFlight.current=false
    pendingBotScrollId.current=null
    decodingInFlightRef.current.clear()
    decodeAttemptedRef.current.clear()
    stretchedAudioRef.current={}
    stretchingInFlightRef.current.clear()
    setStretchedVersion(0)
    return()=>{
      mountedRef.current=false
      if(decodeSessionRef.current===session)decodeSessionRef.current++
      if(stretchSessionRef.current===stretchSession)stretchSessionRef.current++
      inFlight.current=false
      pendingBotScrollId.current=null
      decodingInFlightRef.current.clear()
      stretchingInFlightRef.current.clear()
    }
  },[project.id])
  useEffect(()=>{if(!sending||!left)return;const frame=requestAnimationFrame(()=>scrollChatToRevealElement(chat.current,streamingReply?streamingRef.current:thinkingRef.current));return()=>cancelAnimationFrame(frame)},[sending,streamingReply,left])
  useEffect(()=>{if(!consentBridge.manageDataOpen)return;setLeft(true);if(innerWidth<768)setRight(false);const frame=requestAnimationFrame(()=>scrollChatToRevealElement(chat.current,manageDataRef.current));return()=>cancelAnimationFrame(frame)},[consentBridge.manageDataOpen])
  useEffect(()=>{const id=pendingBotScrollId.current;if(!id)return;pendingBotScrollId.current=null;const frame=requestAnimationFrame(()=>scrollChatToMessageTop(chat.current,id));return()=>cancelAnimationFrame(frame)},[project.messages])

  useEffect(()=>{
    const el=timelineScrollRef.current
    if(!el)return
    const updateWidth=()=>setViewportWidth(el.clientWidth)
    updateWidth()
    if(typeof ResizeObserver==='undefined'){
      window.addEventListener('resize',updateWidth)
      return()=>window.removeEventListener('resize',updateWidth)
    }
    const ro=new ResizeObserver(updateWidth)
    ro.observe(el)
    return()=>ro.disconnect()
  },[])

  const routedBot=routeAssistant(project)
  const [urls,setUrls]=useState<Record<string,string>>({}),inspectorAudioRef=useRef<HTMLAudioElement>(null),previewStopTimerRef=useRef<number|null>(null)
  const gestureSnapRef=useRef<RemixSnapshot|null>(null),gestureEventRef=useRef<string>('Edited workspace')

  // Shared Web Audio engine (single context, per-clip source -> fadeGain -> volGain -> per-track gain -> master output -> destination)
  const audioCtxRef=useRef<AudioContext|null>(null)
  const masterOutputGainRef=useRef<GainNode|null>(null)
  const metronomeGainRef=useRef<GainNode|null>(null)
  const trackGainsRef=useRef<Map<number,GainNode>>(new Map())
  const activeClipSourcesRef=useRef<Set<{clipId:string;source:AudioBufferSourceNode;fadeGain:GainNode;volGain:GainNode}>>(new Set())
  const scheduledOscsRef=useRef<Set<OscillatorNode>>(new Set())
  const pendingVisualsRef=useRef<{audioTime:number;beatIndex:number;isAccent:boolean}[]>([])
  const rafRef=useRef<number|null>(null)
  const playOriginRef=useRef<{songTime:number;audioTime:number}>({songTime:0,audioTime:0})
  const timeRef=useRef(time)
  const nextBeatIndexRef=useRef(0)
  const flashExpiryRef=useRef(0)
  const bpmRef=useRef(effectiveBpm)
  const metronomeRef=useRef(metronome)
  const metronomeVolRef=useRef(metronomeVolume)
  const durationRef=useRef(projectDuration)
  const mutedTracksRef=useRef(mutedTracks)
  const soloTracksRef=useRef(soloTracks)
  const decodedAudioRef=useRef(decodedAudio)
  const decodingInFlightRef=useRef<Set<string>>(new Set())
  const decodeAttemptedRef=useRef<Set<string>>(new Set())
  const decodeSessionRef=useRef(0)
  const stretchedAudioRef=useRef<Record<string,AudioBuffer>>({})
  const stretchingInFlightRef=useRef<Set<string>>(new Set())
  const stretchSessionRef=useRef(0)
  const [stretchedVersion,setStretchedVersion]=useState(0)
  const urlsRef=useRef(urls)
  const playingRef=useRef(playing)

  const selectedClip=music.clips.find(clip=>clip.id===selected),selectedAsset=project.original.files.find(file=>file.id===selectedClip?.assetId)
  useEffect(()=>{
    focusedPropKeyRef.current=null
    setPropDrafts({})
    setPropErrors({})
  },[selectedClip?.id])
  const tracks=music.trackCount!==undefined?Math.max(1,music.trackCount,...music.clips.map(clip=>clip.track+1)):Math.max(2,...music.clips.map(clip=>clip.track+1))
  const pxPerSecond=BASE_PX_PER_SECOND*zoom
  const timelineWidth=Math.max(Math.max(320,viewportWidth-128),Math.ceil(projectDuration*pxPerSecond))
  const pxPerSecondRef=useRef(pxPerSecond)
  const beatSeconds=60/effectiveBpm
  const beatPx=beatSeconds*pxPerSecond
  const totalBeats=Math.ceil(projectDuration/beatSeconds)

  useLayoutEffect(()=>{bpmRef.current=effectiveBpm},[effectiveBpm])
  useLayoutEffect(()=>{metronomeRef.current=metronome},[metronome])
  useLayoutEffect(()=>{metronomeVolRef.current=metronomeVolume},[metronomeVolume])
  useLayoutEffect(()=>{durationRef.current=projectDuration},[projectDuration])
  useLayoutEffect(()=>{pxPerSecondRef.current=pxPerSecond},[pxPerSecond])
  useLayoutEffect(()=>{mutedTracksRef.current=mutedTracks},[mutedTracks])
  useLayoutEffect(()=>{soloTracksRef.current=soloTracks},[soloTracks])
  useLayoutEffect(()=>{decodedAudioRef.current=decodedAudio},[decodedAudio])
  useLayoutEffect(()=>{urlsRef.current=urls},[urls])
  useLayoutEffect(()=>{playingRef.current=playing},[playing])
  useLayoutEffect(()=>{if(!playing)timeRef.current=time},[time,playing])

  const getTrackName=(trackIndex:number)=>{
    const custom=music.trackNames?.[trackIndex]?.trim()
    return custom||`Track ${trackIndex+1}`
  }
  const selectClipAndTrack=(clipId:string|null,trackIdx?:number|null)=>{
    setSelected(clipId)
    if(trackIdx!==undefined){
      setSelectedTrack(trackIdx)
    }else if(clipId){
      const found=(projectRef.current.music||music).clips.find(c=>c.id===clipId)
      if(found)setSelectedTrack(found.track)
    }
  }
  const selectTrackOnly=(trackIdx:number)=>{
    setSelectedTrack(trackIdx)
    const clipsOnTrack=(projectRef.current.music||music).clips.filter(c=>c.track===trackIdx)
    if(clipsOnTrack.length>0){
      if(!selectedRef.current||!clipsOnTrack.some(c=>c.id===selectedRef.current))setSelected(clipsOnTrack[0].id)
    }else{
      setSelected(null)
    }
  }
  const snapshotFrom=(p:Project,sel:string|null,selTrack:number|null=selectedTrackRef.current):RemixSnapshot=>({
    title:p.title,
    music:p.music||fallbackMusic(p),
    files:p.original.files,
    selected:sel,
    selectedTrack:selTrack,
    suggestionStatuses:collectSuggestionStatuses(p.messages),
  })
  const pushSnapshot=(snapToPush:RemixSnapshot)=>{
    setPast(old=>[...old.slice(-(MAX_REMIX_HISTORY-1)),snapToPush])
    setFuture([])
  }
  const commit=(patch:Partial<MusicProjectData>,event:string)=>{
    const current=projectRef.current,currentMusic=current.music||fallbackMusic(current)
    pushSnapshot(snapshotFrom(current,selectedRef.current,selectedTrackRef.current))
    const merged={...currentMusic,...patch}
    const nextDuration=patch.duration!==undefined?patch.duration:computeProjectDuration(merged.clips,merged)
    const nextProject:Project={...current,music:{...merged,duration:nextDuration},updated:Date.now(),history:[...current.history,event]}
    projectRef.current=nextProject;update(nextProject)
  }
  const silentPatchMusic=(patch:Partial<MusicProjectData>)=>{
    const current=projectRef.current,currentMusic=current.music||fallbackMusic(current)
    const merged={...currentMusic,...patch}
    const computedDuration=patch.duration!==undefined?patch.duration:computeProjectDuration(merged.clips,merged)
    const nextDuration=dragMinDurationRef.current!==null?Math.max(dragMinDurationRef.current,computedDuration):computedDuration
    const nextProject:Project={...current,music:{...merged,duration:nextDuration},updated:Date.now()}
    projectRef.current=nextProject;update(nextProject)
  }
  const beginGesture=(eventLabel:string,attachWindowCommit=false)=>{
    if(!gestureSnapRef.current)gestureSnapRef.current=snapshotFrom(projectRef.current,selectedRef.current,selectedTrackRef.current)
    gestureEventRef.current=eventLabel
    if(attachWindowCommit){
      const finish=()=>endGesture()
      window.addEventListener('pointerup',finish,{once:true})
      window.addEventListener('pointercancel',finish,{once:true})
    }
  }
  const endGesture=(forceCommit=false)=>{
    const snapBefore=gestureSnapRef.current
    gestureSnapRef.current=null
    setHasPendingGesture(false)
    if(!snapBefore)return
    const current=projectRef.current
    const currentMusic=current.music||fallbackMusic(current)
    const settledDuration=computeProjectDuration(currentMusic.clips,currentMusic)
    const changed=forceCommit||JSON.stringify(snapBefore.music)!==JSON.stringify({...currentMusic,duration:settledDuration})
    if(!changed){
      if(settledDuration!==currentMusic.duration){
        const nextProject:Project={...current,music:{...currentMusic,duration:settledDuration},updated:Date.now()}
        projectRef.current=nextProject;update(nextProject)
      }
      return
    }
    pushSnapshot(snapBefore)
    const nextProject:Project={...current,music:{...currentMusic,duration:settledDuration},updated:Date.now(),history:[...current.history,gestureEventRef.current]}
    projectRef.current=nextProject;update(nextProject)
  }
  const patchClip=(id:string,patch:Partial<AudioClip>,event='Edited an audio clip')=>commit({clips:(projectRef.current.music||music).clips.map(clip=>clip.id===id?{...clip,...patch,source:clip.source==='Original upload'?'Your edit':clip.source}:clip)},event)
  const silentPatchClip=(id:string,patch:Partial<AudioClip>)=>{
    const currentMusic=projectRef.current.music||fallbackMusic(projectRef.current)
    silentPatchMusic({clips:currentMusic.clips.map(clip=>clip.id===id?{...clip,...patch,source:clip.source==='Original upload'?'Your edit':clip.source}:clip)})
    if(gestureSnapRef.current)setHasPendingGesture(true)
  }
  function commitProjectTitle(nextTitle:string){
    const trimmed=nextTitle.trim()
    const current=projectRef.current
    if(!trimmed||trimmed===current.title)return
    pushSnapshot(snapshotFrom(current,selectedRef.current))
    const nextProject:Project={...current,title:trimmed,updated:Date.now(),history:[...current.history,'Renamed project']}
    projectRef.current=nextProject;update(nextProject)
  }
  function undo(){
    const current=projectRef.current
    const uncommittedSnap=gestureSnapRef.current
    if(uncommittedSnap){
      gestureSnapRef.current=null
      setHasPendingGesture(false)
      if(JSON.stringify(uncommittedSnap.music)!==JSON.stringify(current.music||fallbackMusic(current))){
        setFuture(old=>[snapshotFrom(current,selectedRef.current,selectedTrackRef.current),...old].slice(0,MAX_REMIX_HISTORY))
        const nextMessages=applySuggestionStatuses(current.messages,uncommittedSnap.suggestionStatuses||{})
        const nextProject:Project={...current,title:uncommittedSnap.title,original:{...current.original,files:uncommittedSnap.files},music:uncommittedSnap.music,messages:nextMessages,updated:Date.now(),history:[...current.history,'Undid workspace change']}
        projectRef.current=nextProject;update(nextProject);setSelected(uncommittedSnap.selected);setSelectedTrack(uncommittedSnap.selectedTrack)
        setPropDrafts({});setPropErrors({})
        return
      }
    }
    const prev=past.at(-1);if(!prev)return
    setPast(old=>old.slice(0,-1))
    setFuture(old=>[snapshotFrom(current,selectedRef.current,selectedTrackRef.current),...old].slice(0,MAX_REMIX_HISTORY))
    const nextMessages=applySuggestionStatuses(current.messages,prev.suggestionStatuses||{})
    const nextProject:Project={...current,title:prev.title,original:{...current.original,files:prev.files},music:prev.music,messages:nextMessages,updated:Date.now(),history:[...current.history,'Undid workspace change']}
    projectRef.current=nextProject;update(nextProject);setSelected(prev.selected);setSelectedTrack(prev.selectedTrack)
    setPropDrafts({});setPropErrors({})
  }
  function redo(){
    const nextSnap=future[0];if(!nextSnap)return
    const current=projectRef.current
    gestureSnapRef.current=null
    setHasPendingGesture(false)
    setFuture(old=>old.slice(1))
    setPast(old=>[...old.slice(-(MAX_REMIX_HISTORY-1)),snapshotFrom(current,selectedRef.current,selectedTrackRef.current)])
    const nextMessages=applySuggestionStatuses(current.messages,nextSnap.suggestionStatuses||{})
    const nextProject:Project={...current,title:nextSnap.title,original:{...current.original,files:nextSnap.files},music:nextSnap.music,messages:nextMessages,updated:Date.now(),history:[...current.history,'Redid workspace change']}
    projectRef.current=nextProject;update(nextProject);setSelected(nextSnap.selected);setSelectedTrack(nextSnap.selectedTrack)
    setPropDrafts({});setPropErrors({})
  }
  const undoRef=useRef(undo),redoRef=useRef(redo),splitAtPlayheadRef=useRef<()=>void>(()=>{})
  useLayoutEffect(()=>{undoRef.current=undo;redoRef.current=redo})
  useEffect(()=>{
    const listener=(e:KeyboardEvent)=>{
      const target=e.target as HTMLElement|null
      if(target?.closest('textarea,select,[contenteditable],dialog'))return
      const inputEl=target?.closest('input') as HTMLInputElement|null
      if(inputEl&&!['range','checkbox','radio','button','submit'].includes(inputEl.type))return
      const key=e.key.toLowerCase()
      if((e.ctrlKey||e.metaKey)&&!e.altKey){
        if(key==='z'){
          e.preventDefault()
          if(e.shiftKey)redoRef.current();else undoRef.current()
        }else if(key==='y'&&!e.shiftKey){
          e.preventDefault()
          redoRef.current()
        }
      }else if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.shiftKey&&key==='s'&&!e.repeat){
        e.preventDefault()
        splitAtPlayheadRef.current()
      }
    }
    window.addEventListener('keydown',listener)
    return()=>window.removeEventListener('keydown',listener)
  },[])

  function ensureAudioContext(resume=true):AudioContext {
    if(!audioCtxRef.current||audioCtxRef.current.state==='closed'){
      const Ctor=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext
      const ctx=new Ctor()
      const masterOut=ctx.createGain()
      masterOut.gain.value=1
      masterOut.connect(ctx.destination)
      const metroGain=ctx.createGain()
      metroGain.gain.value=metronomeVolRef.current/100
      metroGain.connect(masterOut)
      audioCtxRef.current=ctx
      masterOutputGainRef.current=masterOut
      metronomeGainRef.current=metroGain
      trackGainsRef.current.clear()
    }
    const ctx=audioCtxRef.current
    if(resume&&ctx.state==='suspended')void ctx.resume().catch(()=>{})
    return ctx
  }
  function getOrCreateTrackGain(ctx:AudioContext,trackIdx:number):GainNode {
    const existing=trackGainsRef.current.get(trackIdx)
    if(existing)return existing
    const masterOut=masterOutputGainRef.current
    const gainNode=ctx.createGain()
    gainNode.gain.value=isTrackAudible(trackIdx,mutedTracksRef.current,soloTracksRef.current)?1:0
    if(masterOut)gainNode.connect(masterOut)
    trackGainsRef.current.set(trackIdx,gainNode)
    return gainNode
  }
  function stopActiveClipSources(){
    for(const item of activeClipSourcesRef.current){
      try{item.source.onended=null}catch{/* Ignore */}
      try{item.source.stop()}catch{/* Source may have already finished */}
      try{item.source.disconnect()}catch{/* Ignore */}
      try{item.fadeGain.disconnect()}catch{/* Ignore */}
      try{item.volGain.disconnect()}catch{/* Ignore */}
    }
    activeClipSourcesRef.current.clear()
  }
  function ensureStretchedBuffer(assetId:string,sourceBuffer:AudioBuffer,speed:number){
    const safeSpeed=Math.max(0.25,Math.min(4,speed||1))
    if(Math.abs(safeSpeed-1)<=0.001)return
    const key=`${assetId}:${safeSpeed.toFixed(4)}`
    if(stretchedAudioRef.current[key]||stretchingInFlightRef.current.has(key))return
    const ctx=ensureAudioContext(false)
    const session=stretchSessionRef.current
    const runProjectId=projectRef.current.id
    stretchingInFlightRef.current.add(key)
    void createTimeStretchedBuffer(
      ctx,
      sourceBuffer,
      safeSpeed,
      ()=>!mountedRef.current||activeProjectRef.current!==runProjectId||stretchSessionRef.current!==session,
    ).then(stretched=>{
      if(!mountedRef.current||activeProjectRef.current!==runProjectId||stretchSessionRef.current!==session)return
      stretchedAudioRef.current={...stretchedAudioRef.current,[key]:stretched}
      setStretchedVersion(v=>v+1)
    }).catch(()=>{
      // Ignore allocation or abort errors
    }).finally(()=>{
      if(stretchSessionRef.current===session)stretchingInFlightRef.current.delete(key)
    })
  }
  function scheduleClipsFrom(ctx:AudioContext,songTime:number,audioOriginTime:number){
    stopActiveClipSources()
    const currentClips=(projectRef.current.music||music).clips
    const buffers=decodedAudioRef.current
    for(const clip of currentClips){
      const decoded=buffers[clip.assetId]
      if(!decoded)continue
      const speed=Math.max(0.25,Math.min(4,clip.speed||1))
      const needsStretch=Math.abs(speed-1)>0.001
      const stretchKey=`${clip.assetId}:${speed.toFixed(4)}`
      let buffer=decoded.buffer
      if(needsStretch){
        const stretched=stretchedAudioRef.current[stretchKey]
        if(!stretched){
          ensureStretchedBuffer(clip.assetId,decoded.buffer,speed)
          continue
        }
        buffer=stretched
      }
      const clipStart=Math.max(0,clip.start)
      const clipDur=Math.max(0,clip.duration)
      const clipEnd=clipStart+clipDur
      if(songTime>=clipEnd-0.001)continue

      let when=audioOriginTime
      let elapsedInClip=0
      if(songTime<clipStart){
        when=audioOriginTime+(clipStart-songTime)
      }else{
        elapsedInClip=songTime-clipStart
      }
      const offset=needsStretch
        ? Math.max(0,clip.trimStart/speed+elapsedInClip)
        : Math.max(0,clip.trimStart+elapsedInClip)
      if(offset>=buffer.duration-0.001)continue

      const remainingTimeline=clipEnd-Math.max(songTime,clipStart)
      const maxTimelineFromBuffer=buffer.duration-offset
      const playTimelineDuration=Math.min(remainingTimeline,maxTimelineFromBuffer)
      if(playTimelineDuration<=0.001)continue

      const stopAt=when+playTimelineDuration
      const source=ctx.createBufferSource()
      source.buffer=buffer
      source.playbackRate.setValueAtTime(1,when)

      const fadeGain=ctx.createGain()
      const volGain=ctx.createGain()
      const baseVol=Math.max(0,Math.min(1,(clip.volume??85)/100))
      volGain.gain.setValueAtTime(baseVol,when)

      const fadeIn=Math.max(0,Math.min(clipDur/2,clip.fadeIn||0))
      const fadeOut=Math.max(0,Math.min(clipDur/2,clip.fadeOut||0))
      const clipAudioStart=audioOriginTime+(clipStart-songTime)
      const clipAudioEnd=audioOriginTime+(clipEnd-songTime)

      const fadeAtElapsed=(t:number)=>{
        let g=1
        if(fadeIn>0&&t<fadeIn)g*=Math.max(0,t/fadeIn)
        if(fadeOut>0&&t>clipDur-fadeOut)g*=Math.max(0,(clipDur-t)/fadeOut)
        return g
      }

      if(fadeIn===0&&fadeOut===0){
        fadeGain.gain.setValueAtTime(1,when)
      }else{
        fadeGain.gain.setValueAtTime(fadeAtElapsed(elapsedInClip),when)
        if(fadeIn>0&&elapsedInClip<fadeIn){
          fadeGain.gain.linearRampToValueAtTime(1,clipAudioStart+fadeIn)
        }
        if(fadeOut>0){
          const fadeOutStartAudio=clipAudioEnd-fadeOut
          if(fadeOutStartAudio>when){
            fadeGain.gain.setValueAtTime(1,fadeOutStartAudio)
          }
          fadeGain.gain.linearRampToValueAtTime(0,clipAudioEnd)
        }
      }

      const trackGain=getOrCreateTrackGain(ctx,clip.track)
      source.connect(fadeGain)
      fadeGain.connect(volGain)
      volGain.connect(trackGain)

      const entry={clipId:clip.id,source,fadeGain,volGain}
      activeClipSourcesRef.current.add(entry)
      source.onended=()=>{
        activeClipSourcesRef.current.delete(entry)
        try{source.disconnect();fadeGain.disconnect();volGain.disconnect()}catch{/* Ignore */}
      }
      source.start(when,offset)
      source.stop(stopAt)
    }
  }
  function cancelScheduledMetronome(){
    for(const osc of scheduledOscsRef.current){
      try{osc.stop()}catch{/* Oscillator may have already finished */}
      try{osc.disconnect()}catch{/* Ignore disconnect */}
    }
    scheduledOscsRef.current.clear()
    pendingVisualsRef.current=[]
    flashExpiryRef.current=0
    setBeatFlash(null)
  }
  function scheduleBeatClick(ctx:AudioContext,beatIndex:number,audioTime:number){
    const metroGain=metronomeGainRef.current
    if(!metroGain)return
    const beatInBar=(beatIndex%4)+1
    const isAccent=beatInBar===1
    const isTick=beatInBar===1||beatInBar===3

    const osc=ctx.createOscillator()
    const env=ctx.createGain()
    osc.type='triangle'
    const startFreq=isAccent?1780:isTick?1340:880
    const endFreq=isAccent?1240:isTick?960:610
    const decaySec=isAccent?0.044:isTick?0.036:0.040
    const peak=isAccent?0.95:isTick?0.70:0.65

    osc.frequency.setValueAtTime(startFreq,audioTime)
    osc.frequency.exponentialRampToValueAtTime(endFreq,audioTime+0.014)
    env.gain.setValueAtTime(0.0001,audioTime)
    env.gain.linearRampToValueAtTime(peak,audioTime+0.0015)
    env.gain.exponentialRampToValueAtTime(0.0001,audioTime+decaySec)
    osc.connect(env)
    env.connect(metroGain)
    scheduledOscsRef.current.add(osc)
    osc.onended=()=>{
      scheduledOscsRef.current.delete(osc)
      try{env.disconnect();osc.disconnect()}catch{/* Ignore */}
    }
    osc.start(audioTime)
    osc.stop(audioTime+decaySec+0.01)

    if(isAccent){
      const transient=ctx.createOscillator()
      const transientEnv=ctx.createGain()
      transient.type='sine'
      transient.frequency.setValueAtTime(2600,audioTime)
      transient.frequency.exponentialRampToValueAtTime(1600,audioTime+0.008)
      transientEnv.gain.setValueAtTime(0.0001,audioTime)
      transientEnv.gain.linearRampToValueAtTime(0.35,audioTime+0.001)
      transientEnv.gain.exponentialRampToValueAtTime(0.0001,audioTime+0.014)
      transient.connect(transientEnv)
      transientEnv.connect(metroGain)
      scheduledOscsRef.current.add(transient)
      transient.onended=()=>{
        scheduledOscsRef.current.delete(transient)
        try{transientEnv.disconnect();transient.disconnect()}catch{/* Ignore */}
      }
      transient.start(audioTime)
      transient.stop(audioTime+0.02)
    }

    pendingVisualsRef.current.push({audioTime,beatIndex,isAccent})
  }
  function clearPreviewPlayback(){
    if(previewStopTimerRef.current!==null){
      window.clearTimeout(previewStopTimerRef.current)
      previewStopTimerRef.current=null
    }
  }
  function seekTo(nextTime:number){
    const clamped=Math.max(0,Math.min(durationRef.current,nextTime))
    timeRef.current=clamped
    setTime(clamped)
    if(playingRef.current&&audioCtxRef.current){
      const ctx=audioCtxRef.current
      const originAudioTime=ctx.currentTime+0.015
      playOriginRef.current={songTime:clamped,audioTime:originAudioTime}
      cancelScheduledMetronome()
      scheduleClipsFrom(ctx,clamped,originAudioTime)
      const beatSec=60/bpmRef.current
      nextBeatIndexRef.current=Math.max(0,Math.ceil((clamped-0.002)/beatSec))
    }
  }
  function togglePlay(){
    clearPreviewPlayback()
    if(inspectorAudioRef.current&&!inspectorAudioRef.current.paused){
      inspectorAudioRef.current.pause()
    }
    if(!playing){
      ensureAudioContext(true)
      if(timeRef.current>=durationRef.current-0.01){
        timeRef.current=0
        setTime(0)
      }
      setPlaying(true)
    }else{
      setPlaying(false)
    }
  }
  function previewAt(seconds:number){
    clearPreviewPlayback()
    if(inspectorAudioRef.current&&!inspectorAudioRef.current.paused){
      inspectorAudioRef.current.pause()
    }
    const clamped=Math.max(0,Math.min(durationRef.current,seconds))
    ensureAudioContext(true)
    timeRef.current=clamped
    setTime(clamped)
    if(playingRef.current){
      seekTo(clamped)
    }else{
      setPlaying(true)
    }
    setStatus(`Previewing multitrack mix for 4s from ${formatTimestamp(clamped)}…`)
    previewStopTimerRef.current=window.setTimeout(()=>{
      previewStopTimerRef.current=null
      setPlaying(false)
    },4000)
  }
  async function exportMixToMp3(){
    if(exporting)return
    const runProjectId=projectRef.current.id
    const currentMusic=projectRef.current.music||music
    const currentMuted=currentMusic.mutedTracks||[]
    const currentSolo=getSoloTracks(currentMusic)
    const audibleClips=currentMusic.clips.filter(clip=>isTrackAudible(clip.track,currentMuted,currentSolo)&&clip.duration>0.01)

    if(!currentMusic.clips.length){
      setStatus('Add at least one audio clip to the timeline before exporting an MP3.')
      return
    }
    if(!audibleClips.length){
      setStatus('Unmute at least one track with audio before exporting an MP3.')
      return
    }

    setExporting(true)
    setStatus('Preparing multitrack audio for MP3 export…')
    try{
      const ctx=ensureAudioContext(false)
      const neededAssetIds=Array.from(new Set(audibleClips.map(c=>c.assetId)))
      for(const assetId of neededAssetIds){
        if(!mountedRef.current||activeProjectRef.current!==runProjectId)return
        if(decodedAudioRef.current[assetId])continue
        let arrayBuf:ArrayBuffer|undefined
        const stored=await getStoredFile(assetId)
        if(stored){
          arrayBuf=await stored.arrayBuffer()
        }else{
          const fallbackUrl=urlsRef.current[assetId]
          if(fallbackUrl){
            const resp=await fetch(fallbackUrl)
            arrayBuf=await resp.arrayBuffer()
          }
        }
        if(!arrayBuf)continue
        const decoded=await ctx.decodeAudioData(arrayBuf.slice(0))
        if(!mountedRef.current||activeProjectRef.current!==runProjectId)return
        const info:DecodedAudioInfo={buffer:decoded,duration:decoded.duration,peaks:computeWaveformPeaks(decoded)}
        decodedAudioRef.current={...decodedAudioRef.current,[assetId]:info}
        setDecodedAudio(old=>({...old,[assetId]:info}))
      }

      const renderableClips=audibleClips.filter(clip=>Boolean(decodedAudioRef.current[clip.assetId]))
      const skippedCount=audibleClips.length-renderableClips.length
      if(!renderableClips.length){
        setStatus('Local audio for these clips is not available to export in this browser.')
        return
      }

      const mixEnd=renderableClips.reduce((max,clip)=>Math.max(max,Math.max(0,clip.start)+Math.max(0,clip.duration)),0)
      if(mixEnd<=0.02){
        setStatus('Nothing audible to export yet.')
        return
      }

      const sampleRate=44100
      const totalFrames=Math.max(1,Math.ceil(mixEnd*sampleRate))
      const OfflineCtor=window.OfflineAudioContext||(window as unknown as {webkitOfflineAudioContext:typeof OfflineAudioContext}).webkitOfflineAudioContext
      if(!OfflineCtor){
        setStatus('Offline audio rendering is not supported in this browser.')
        return
      }
      const offlineCtx=new OfflineCtor(2,totalFrames,sampleRate)

      for(const clip of renderableClips){
        if(!mountedRef.current||activeProjectRef.current!==runProjectId)return
        const decoded=decodedAudioRef.current[clip.assetId]
        if(!decoded)continue
        const speed=Math.max(0.25,Math.min(4,clip.speed||1))
        const needsStretch=Math.abs(speed-1)>0.001
        const stretchKey=`${clip.assetId}:${speed.toFixed(4)}`
        let buffer=decoded.buffer
        if(needsStretch){
          let stretched=stretchedAudioRef.current[stretchKey]
          if(!stretched){
            setStatus(`Applying pitch-preserving tempo to “${clip.name}”…`)
            stretched=await createTimeStretchedBuffer(
              offlineCtx,
              decoded.buffer,
              speed,
              ()=>!mountedRef.current||activeProjectRef.current!==runProjectId,
            )
            if(!mountedRef.current||activeProjectRef.current!==runProjectId)return
            stretchedAudioRef.current={...stretchedAudioRef.current,[stretchKey]:stretched}
            setStretchedVersion(v=>v+1)
          }
          buffer=stretched
        }

        const clipStart=Math.max(0,clip.start)
        const clipDur=Math.max(0,clip.duration)
        const clipEnd=clipStart+clipDur
        const offset=needsStretch?Math.max(0,clip.trimStart/speed):Math.max(0,clip.trimStart)
        if(offset>=buffer.duration-0.001)continue
        const playDuration=Math.min(clipDur,buffer.duration-offset)
        if(playDuration<=0.001)continue

        const source=offlineCtx.createBufferSource()
        source.buffer=buffer
        source.playbackRate.setValueAtTime(1,clipStart)

        const fadeGain=offlineCtx.createGain()
        const volGain=offlineCtx.createGain()
        const baseVol=Math.max(0,Math.min(1,(clip.volume??85)/100))
        volGain.gain.setValueAtTime(baseVol,clipStart)

        const fadeIn=Math.max(0,Math.min(clipDur/2,clip.fadeIn||0))
        const fadeOut=Math.max(0,Math.min(clipDur/2,clip.fadeOut||0))
        if(fadeIn===0&&fadeOut===0){
          fadeGain.gain.setValueAtTime(1,clipStart)
        }else{
          fadeGain.gain.setValueAtTime(fadeIn>0?0:1,clipStart)
          if(fadeIn>0){
            fadeGain.gain.linearRampToValueAtTime(1,clipStart+fadeIn)
          }
          if(fadeOut>0){
            const fadeOutStart=Math.max(clipStart+fadeIn,clipEnd-fadeOut)
            if(fadeOutStart>clipStart){
              fadeGain.gain.setValueAtTime(1,fadeOutStart)
            }
            fadeGain.gain.linearRampToValueAtTime(0,clipEnd)
          }
        }

        source.connect(fadeGain)
        fadeGain.connect(volGain)
        volGain.connect(offlineCtx.destination)
        source.start(clipStart,offset)
        source.stop(clipStart+playDuration)
      }

      setStatus('Rendering multitrack mix…')
      const rendered=await offlineCtx.startRendering()
      if(!mountedRef.current||activeProjectRef.current!==runProjectId)return

      const left=rendered.getChannelData(0)
      const right=rendered.numberOfChannels>1?rendered.getChannelData(1):left
      const totalSamples=rendered.length
      let maxPeak=0
      for(let i=0;i<totalSamples;i++){
        const al=Math.abs(left[i])
        const ar=Math.abs(right[i])
        if(al>maxPeak)maxPeak=al
        if(ar>maxPeak)maxPeak=ar
      }
      const scale=maxPeak>0.98?0.98/maxPeak:1

      setStatus('Encoding MP3… 0%')
      const encoder=new Mp3Encoder(2,sampleRate,192)
      const blockSize=1152
      const mp3Buffers:ArrayBuffer[]=[]
      const leftPcm=new Int16Array(blockSize)
      const rightPcm=new Int16Array(blockSize)
      let lastReportedPct=-1

      for(let i=0;i<totalSamples;i+=blockSize){
        if(!mountedRef.current||activeProjectRef.current!==runProjectId)return
        const count=Math.min(blockSize,totalSamples-i)
        for(let j=0;j<count;j++){
          const l=Math.max(-1,Math.min(1,left[i+j]*scale))
          const r=Math.max(-1,Math.min(1,right[i+j]*scale))
          leftPcm[j]=l<0?Math.round(l*0x8000):Math.round(l*0x7fff)
          rightPcm[j]=r<0?Math.round(r*0x8000):Math.round(r*0x7fff)
        }
        const lSlice=count===blockSize?leftPcm:leftPcm.subarray(0,count)
        const rSlice=count===blockSize?rightPcm:rightPcm.subarray(0,count)
        const encoded=encoder.encodeBuffer(lSlice,rSlice)
        if(encoded.length>0){
          const copy=new Uint8Array(encoded.length)
          copy.set(encoded)
          mp3Buffers.push(copy.buffer)
        }
        if((i/blockSize)%45===0){
          const pct=Math.min(99,Math.round((i/totalSamples)*100))
          if(pct!==lastReportedPct){
            lastReportedPct=pct
            setStatus(`Encoding MP3… ${pct}%`)
          }
          await new Promise<void>(resolve=>setTimeout(resolve,0))
        }
      }
      const tail=encoder.flush()
      if(tail.length>0){
        const copy=new Uint8Array(tail.length)
        copy.set(tail)
        mp3Buffers.push(copy.buffer)
      }

      const mp3Blob=new Blob(mp3Buffers,{type:'audio/mpeg'})
      const safeBase=(projectRef.current.title||'artuvo-remix')
        .trim()
        .replace(/[\\/:*?"<>|]+/g,'')
        .replace(/\s+/g,' ')
        .slice(0,60)||'artuvo-remix'
      const fileName=`${safeBase}.mp3`
      const objectUrl=URL.createObjectURL(mp3Blob)
      const anchor=document.createElement('a')
      anchor.href=objectUrl
      anchor.download=fileName
      anchor.style.display='none'
      document.body.appendChild(anchor)
      anchor.click()
      document.body.removeChild(anchor)
      window.setTimeout(()=>URL.revokeObjectURL(objectUrl),4000)

      setStatus(
        skippedCount>0
          ? `Exported “${fileName}” (${formatTimestamp(mixEnd)}, ${formatFileSize(mp3Blob.size)}). Skipped ${skippedCount} clip${skippedCount===1?'':'s'} without local audio.`
          : `Exported “${fileName}” (${formatTimestamp(mixEnd)}, ${formatFileSize(mp3Blob.size)}).`,
      )
    }catch(err){
      if(mountedRef.current&&activeProjectRef.current===runProjectId){
        setStatus(err instanceof Error?`MP3 export failed: ${err.message}`:'Unable to export MP3 for this arrangement.')
      }
    }finally{
      if(mountedRef.current&&activeProjectRef.current===runProjectId){
        setExporting(false)
      }
    }
  }

  // Decode audio assets into Web Audio buffers and hydrate real clip/project durations
  useEffect(()=>{
    const assetIdSet=new Set<string>()
    for(const a of project.original.files){
      if(a.type==='Audio')assetIdSet.add(a.id)
    }
    for(const c of music.clips){
      if(c.assetId)assetIdSet.add(c.assetId)
    }
    const audioAssetIds=[...assetIdSet]
    if(!audioAssetIds.length)return

    const session=decodeSessionRef.current
    const runProjectId=project.id

    for(const assetId of audioAssetIds){
      if(decodedAudioRef.current[assetId]||decodingInFlightRef.current.has(assetId))continue
      if(decodeAttemptedRef.current.has(assetId)&&!urls[assetId])continue
      decodingInFlightRef.current.add(assetId)
      setDecodingAssetIds(old=>old[assetId]?old:{...old,[assetId]:true})
      void (async()=>{
        try{
          let arrayBuf:ArrayBuffer|undefined
          const stored=await getStoredFile(assetId)
          if(stored){
            arrayBuf=await stored.arrayBuffer()
          }else{
            const fallbackUrl=urlsRef.current[assetId]
            if(fallbackUrl){
              const resp=await fetch(fallbackUrl)
              arrayBuf=await resp.arrayBuffer()
            }
          }
          if(!mountedRef.current||activeProjectRef.current!==runProjectId||decodeSessionRef.current!==session)return
          if(!arrayBuf){
            if(urlsRef.current[assetId])decodeAttemptedRef.current.add(assetId)
            setUnavailableAssetIds(old=>old[assetId]?old:{...old,[assetId]:true})
            return
          }
          const ctx=ensureAudioContext(false)
          const decoded=await ctx.decodeAudioData(arrayBuf.slice(0))
          const peaks=computeWaveformPeaks(decoded)
          if(!mountedRef.current||activeProjectRef.current!==runProjectId||decodeSessionRef.current!==session)return

          decodeAttemptedRef.current.delete(assetId)
          const info:DecodedAudioInfo={buffer:decoded,duration:decoded.duration,peaks}
          decodedAudioRef.current={...decodedAudioRef.current,[assetId]:info}
          setDecodedAudio(old=>({...old,[assetId]:info}))
          setUnavailableAssetIds(old=>{
            if(!old[assetId])return old
            const next={...old}
            delete next[assetId]
            return next
          })

          // Hydrate real durations on clips referencing this asset without polluting undo history
          const latest=projectRef.current
          const latestMusic=latest.music||fallbackMusic(latest)
          let changedClips=false
          const realDuration=Number(decoded.duration.toFixed(2))
          const hydratedClips=latestMusic.clips.map(clip=>{
            if(clip.assetId!==assetId)return clip
            if(clip.sourceDuration===undefined){
              changedClips=true
              const speed=Math.max(0.25,clip.speed||1)
              const isUntouchedDefault=clip.source==='Original upload'&&clip.trimStart===0&&clip.trimEnd===0
              const nextClipDuration=isUntouchedDefault?Math.max(0.25,Number((decoded.duration/speed).toFixed(2))):clip.duration
              return {...clip,sourceDuration:realDuration,duration:nextClipDuration}
            }
            return clip
          })
          const nextProjDuration=computeProjectDuration(hydratedClips,latestMusic)
          if(changedClips||Math.abs(nextProjDuration-latestMusic.duration)>0.01){
            silentPatchMusic({clips:hydratedClips,duration:nextProjDuration})
          }
        }catch{
          if(mountedRef.current&&activeProjectRef.current===runProjectId&&decodeSessionRef.current===session){
            decodeAttemptedRef.current.add(assetId)
            setUnavailableAssetIds(old=>old[assetId]?old:{...old,[assetId]:true})
          }
        }finally{
          if(decodeSessionRef.current===session){
            decodingInFlightRef.current.delete(assetId)
            if(mountedRef.current&&activeProjectRef.current===runProjectId){
              setDecodingAssetIds(old=>{
                if(!old[assetId])return old
                const next={...old}
                delete next[assetId]
                return next
              })
            }
          }
        }
      })()
    }
  },[project.id,project.original.files,music.clips,urls])

  // Sync metronome master volume
  useEffect(()=>{
    if(metronomeGainRef.current&&audioCtxRef.current){
      metronomeGainRef.current.gain.setTargetAtTime(metronomeVolume/100,audioCtxRef.current.currentTime,0.01)
    }
  },[metronomeVolume])

  // Sync per-track Mute/Solo gain nodes live without interrupting playback or selection
  useEffect(()=>{
    const ctx=audioCtxRef.current
    if(!ctx)return
    const now=ctx.currentTime
    for(const [trackIdx,gainNode] of trackGainsRef.current.entries()){
      const targetGain=isTrackAudible(trackIdx,mutedTracks,soloTracks)?1:0
      gainNode.gain.cancelScheduledValues(now)
      gainNode.gain.setTargetAtTime(targetGain,now,0.008)
    }
  },[mutedTracks,soloTracks,tracks])

  // Sync per-clip volume live without interrupting playback
  const clipsVolumeSignature=music.clips.map(c=>`${c.id}:${c.volume}`).join('|')
  useEffect(()=>{
    const ctx=audioCtxRef.current
    if(!ctx)return
    const clipMap=new Map(music.clips.map(c=>[c.id,c]))
    const now=ctx.currentTime
    for(const item of activeClipSourcesRef.current){
      const c=clipMap.get(item.clipId)
      if(!c)continue
      const targetVol=Math.max(0,Math.min(1,(c.volume??85)/100))
      item.volGain.gain.setTargetAtTime(targetVol,now,0.008)
    }
  },[clipsVolumeSignature])

  // Pre-compute pitch-preserving time-stretched buffers for clips with speed != 1 and prune unused cache entries
  const clipsSpeedSignature=music.clips.map(c=>`${c.assetId}:${Math.max(0.25,Math.min(4,c.speed||1)).toFixed(4)}`).join('|')
  const decodedKeysSignature=Object.keys(decodedAudio).sort().join(',')
  useEffect(()=>{
    const needed=new Set<string>()
    for(const clip of music.clips){
      const speed=Math.max(0.25,Math.min(4,clip.speed||1))
      if(Math.abs(speed-1)<=0.001)continue
      const key=`${clip.assetId}:${speed.toFixed(4)}`
      needed.add(key)
      const decoded=decodedAudio[clip.assetId]
      if(decoded)ensureStretchedBuffer(clip.assetId,decoded.buffer,speed)
    }
    const cachedKeys=Object.keys(stretchedAudioRef.current)
    if(cachedKeys.length>needed.size+2){
      const nextCache:Record<string,AudioBuffer>={}
      for(const k of cachedKeys){
        if(needed.has(k))nextCache[k]=stretchedAudioRef.current[k]
      }
      stretchedAudioRef.current=nextCache
    }
  },[clipsSpeedSignature,decodedKeysSignature])

  // Reschedule active clip sources if clip timing/fades/speed/track or decoded/stretched buffers change while playing
  const clipsTimingSignature=music.clips.map(c=>`${c.id}:${c.assetId}:${c.track}:${c.start}:${c.duration}:${c.trimStart}:${c.trimEnd}:${c.fadeIn}:${c.fadeOut}:${c.speed}`).join('|')
  useEffect(()=>{
    if(!playingRef.current||!audioCtxRef.current)return
    const ctx=audioCtxRef.current
    const originAudioTime=ctx.currentTime+0.015
    playOriginRef.current={songTime:timeRef.current,audioTime:originAudioTime}
    scheduleClipsFrom(ctx,timeRef.current,originAudioTime)
  },[clipsTimingSignature,decodedKeysSignature,stretchedVersion])

  // Main transport rAF loop & clip + metronome scheduler
  useEffect(()=>{
    if(!playing){
      if(rafRef.current!==null)cancelAnimationFrame(rafRef.current)
      rafRef.current=null
      stopActiveClipSources()
      cancelScheduledMetronome()
      return
    }
    const ctx=ensureAudioContext(true)
    const originAudioTime=ctx.currentTime+0.015
    playOriginRef.current={songTime:timeRef.current,audioTime:originAudioTime}
    scheduleClipsFrom(ctx,timeRef.current,originAudioTime)
    nextBeatIndexRef.current=Math.max(0,Math.ceil((timeRef.current-0.002)/(60/bpmRef.current)))
    if(ctx.state==='suspended'){
      void ctx.resume().then(()=>{
        if(!playingRef.current||audioCtxRef.current!==ctx)return
        if(ctx.currentTime>playOriginRef.current.audioTime+0.04){
          const resumedOrigin=ctx.currentTime+0.015
          playOriginRef.current={songTime:timeRef.current,audioTime:resumedOrigin}
          cancelScheduledMetronome()
          scheduleClipsFrom(ctx,timeRef.current,resumedOrigin)
          nextBeatIndexRef.current=Math.max(0,Math.ceil((timeRef.current-0.002)/(60/bpmRef.current)))
        }
      }).catch(()=>{})
    }
    const tick=()=>{
      const now=ctx.currentTime
      const songNow=playOriginRef.current.songTime+Math.max(0,now-playOriginRef.current.audioTime)
      if(songNow>=durationRef.current){
        timeRef.current=0
        setTime(0)
        setPlaying(false)
        stopActiveClipSources()
        cancelScheduledMetronome()
        if(timelineScrollRef.current)timelineScrollRef.current.scrollLeft=0
        return
      }
      timeRef.current=songNow
      setTime(songNow)

      const scroller=timelineScrollRef.current
      if(scroller){
        const playheadX=songNow*pxPerSecondRef.current
        const viewWidth=Math.max(0,scroller.clientWidth-128)
        if(viewWidth>40){
          if(playheadX>scroller.scrollLeft+viewWidth-28){
            scroller.scrollLeft=Math.max(0,playheadX-viewWidth*0.2)
          }else if(playheadX<scroller.scrollLeft){
            scroller.scrollLeft=Math.max(0,playheadX-24)
          }
        }
      }

      if(metronomeRef.current){
        const curBeatSec=60/bpmRef.current
        const horizon=now+0.12
        while(true){
          const beatSongTime=nextBeatIndexRef.current*curBeatSec
          if(beatSongTime>=durationRef.current)break
          const beatAudioTime=playOriginRef.current.audioTime+(beatSongTime-playOriginRef.current.songTime)
          if(beatAudioTime>horizon)break
          if(beatAudioTime>=now-0.02){
            scheduleBeatClick(ctx,nextBeatIndexRef.current,Math.max(now,beatAudioTime))
          }
          nextBeatIndexRef.current++
        }
      }
      let triggered:{audioTime:number;beatIndex:number;isAccent:boolean}|null=null
      while(pendingVisualsRef.current.length&&pendingVisualsRef.current[0].audioTime<=now+0.008){
        triggered=pendingVisualsRef.current.shift()||null
      }
      if(triggered){
        flashExpiryRef.current=now+0.13
        setBeatFlash({count:(triggered.beatIndex%4)+1,isAccent:triggered.isAccent,id:triggered.beatIndex,pulse:true})
      }else if(flashExpiryRef.current&&now>=flashExpiryRef.current){
        flashExpiryRef.current=0
        setBeatFlash(old=>old?{...old,pulse:false}:null)
      }
      rafRef.current=requestAnimationFrame(tick)
    }
    rafRef.current=requestAnimationFrame(tick)
    return()=>{
      if(rafRef.current!==null)cancelAnimationFrame(rafRef.current)
      rafRef.current=null
      stopActiveClipSources()
      cancelScheduledMetronome()
    }
  },[playing])

  useEffect(()=>{
    if(!playing||!audioCtxRef.current)return
    const ctx=audioCtxRef.current
    playOriginRef.current={songTime:timeRef.current,audioTime:ctx.currentTime+0.01}
    cancelScheduledMetronome()
    nextBeatIndexRef.current=Math.max(0,Math.ceil((timeRef.current-0.002)/(60/effectiveBpm)))
  },[effectiveBpm])

  useEffect(()=>{
    if(!playing)return
    if(!metronome){
      cancelScheduledMetronome()
    }else if(audioCtxRef.current){
      const ctx=audioCtxRef.current
      const songNow=playOriginRef.current.songTime+Math.max(0,ctx.currentTime-playOriginRef.current.audioTime)
      nextBeatIndexRef.current=Math.max(0,Math.ceil((songNow-0.002)/(60/bpmRef.current)))
    }
  },[metronome])

  useEffect(()=>()=>{
    clearPreviewPlayback()
    if(rafRef.current!==null)cancelAnimationFrame(rafRef.current)
    stopActiveClipSources()
    cancelScheduledMetronome()
    trackGainsRef.current.clear()
    decodingInFlightRef.current.clear()
    masterOutputGainRef.current=null
    metronomeGainRef.current=null
    if(audioCtxRef.current){void audioCtxRef.current.close().catch(()=>{});audioCtxRef.current=null}
  },[])

  useEffect(()=>{let active=true;Promise.all(project.original.files.filter(a=>a.type==='Audio').map(async asset=>[asset.id,await resolveFile(asset)] as const)).then(entries=>{if(active)setUrls(Object.fromEntries(entries.filter((entry):entry is [string,string]=>Boolean(entry[1]))))});return()=>{active=false}},[project.original.files])

  function addEmptyTrack(){
    const nextCount=tracks+1
    commit({trackCount:nextCount},`Added Track ${nextCount}`)
  }
  function deleteTrack(trackIndex:number){
    if(tracks<=1){setStatus('At least one track is required in the arrangement.');return}
    const removedName=getTrackName(trackIndex)
    const nextClips=music.clips
      .filter(c=>c.track!==trackIndex)
      .map(c=>c.track>trackIndex?{...c,track:c.track-1}:c)
    const nextTrackNames:Record<number,string>={}
    for(const [k,v] of Object.entries(music.trackNames||{})){
      const idx=Number(k)
      if(idx<trackIndex)nextTrackNames[idx]=v
      else if(idx>trackIndex)nextTrackNames[idx-1]=v
    }
    const nextMuted=mutedTracks
      .filter(t=>t!==trackIndex)
      .map(t=>t>trackIndex?t-1:t)
    const nextSoloTracks=soloTracks
      .filter(t=>t!==trackIndex)
      .map(t=>t>trackIndex?t-1:t)
    if(selectedClip&&selectedClip.track===trackIndex)setSelected(null)
    if(selectedTrack===trackIndex)setSelectedTrack(0)
    else if(selectedTrack!==null&&selectedTrack>trackIndex)setSelectedTrack(selectedTrack-1)
    commit({
      clips:nextClips,
      trackCount:Math.max(1,tracks-1),
      trackNames:nextTrackNames,
      mutedTracks:nextMuted,
      soloTracks:nextSoloTracks,
      soloTrack:nextSoloTracks.length===1?nextSoloTracks[0]:null,
    },`Deleted ${removedName}`)
  }
  function renameTrack(trackIndex:number,nextName:string){
    const trimmed=nextName.trim().slice(0,MAX_REMIX_NAME_LENGTH)
    if(!trimmed||trimmed===getTrackName(trackIndex))return
    commit({trackNames:{...(music.trackNames||{}),[trackIndex]:trimmed}},`Renamed Track ${trackIndex+1} to ${trimmed}`)
  }
  function renameClip(clipId:string,nextName:string){
    const currentClip=music.clips.find(c=>c.id===clipId)
    const trimmed=nextName.trim().slice(0,MAX_REMIX_NAME_LENGTH)
    if(!currentClip||!trimmed||trimmed===currentClip.name)return
    patchClip(clipId,{name:trimmed},`Renamed clip to ${trimmed}`)
  }
  function toggleMuteTrack(trackIndex:number){
    const wasMuted=mutedTracks.includes(trackIndex)
    const nextMuted=wasMuted?mutedTracks.filter(item=>item!==trackIndex):[...mutedTracks,trackIndex]
    commit({mutedTracks:nextMuted},`${wasMuted?'Unmuted':'Muted'} ${getTrackName(trackIndex)}`)
  }
  function toggleSoloTrack(trackIndex:number){
    const wasSolo=soloTracks.includes(trackIndex)
    const nextSoloTracks=wasSolo?soloTracks.filter(item=>item!==trackIndex):[...soloTracks,trackIndex]
    commit({
      soloTracks:nextSoloTracks,
      soloTrack:nextSoloTracks.length===1?nextSoloTracks[0]:null,
    },wasSolo?`Unsoloed ${getTrackName(trackIndex)}`:`Soloed ${getTrackName(trackIndex)}`)
  }
  function commitBpmInput(rawText:string){
    const parsed=Number(rawText)
    if(!rawText.trim()||!Number.isFinite(parsed)){
      setBpmDraft(String(effectiveBpm))
      return
    }
    const clamped=clampRemixBpm(parsed)
    setBpmDraft(String(clamped))
    if(clamped!==effectiveBpm)commit({bpm:clamped,bpmCustomized:true},`Changed BPM to ${clamped}`)
  }
  function zoomIn(){
    setZoom(z=>Math.min(MAX_REMIX_ZOOM,Number((z*1.35).toFixed(4))))
  }
  function zoomOut(){
    setZoom(z=>Math.max(MIN_REMIX_ZOOM,Number((z/1.35).toFixed(4))))
  }
  function fitToProject(){
    const available=Math.max(200,(timelineScrollRef.current?.clientWidth||viewportWidth)-128-20)
    const dur=Math.max(1,projectDuration)
    const nextZoom=Math.max(MIN_REMIX_ZOOM,Math.min(MAX_REMIX_ZOOM,available/(dur*BASE_PX_PER_SECOND)))
    setZoom(Number(nextZoom.toFixed(4)))
    if(timelineScrollRef.current)timelineScrollRef.current.scrollLeft=0
  }
  function clientXToTime(clientX:number):number {
    const box=timelineAreaRef.current?.getBoundingClientRect()
    if(!box)return timeRef.current
    const raw=(clientX-box.left)/pxPerSecondRef.current
    return Math.max(0,Math.min(durationRef.current,raw))
  }
  function startTimelineScrub(e:ReactPointerEvent<HTMLElement>){
    if(e.button!==0)return
    e.preventDefault()
    e.stopPropagation()
    seekTo(clientXToTime(e.clientX))
    const onMove=(moveEvent:PointerEvent)=>{
      seekTo(clientXToTime(moveEvent.clientX))
    }
    const onUp=()=>{
      window.removeEventListener('pointermove',onMove)
      window.removeEventListener('pointerup',onUp)
      window.removeEventListener('pointercancel',onUp)
    }
    window.addEventListener('pointermove',onMove)
    window.addEventListener('pointerup',onUp)
    window.addEventListener('pointercancel',onUp)
  }
  function startClipMove(e:ReactPointerEvent<HTMLDivElement>,clip:AudioClip){
    if(e.button!==0||activeTool==='scissors'||editingClipId===clip.id)return
    const target=e.target as HTMLElement|null
    if(target?.closest('input,button,[data-trim-handle]'))return
    e.preventDefault()
    e.stopPropagation()
    selectClipAndTrack(clip.id,clip.track)

    const areaEl=timelineAreaRef.current
    if(!areaEl)return
    const startClientX=e.clientX
    const startClientY=e.clientY
    const startAnchorX=e.clientX-areaEl.getBoundingClientRect().left
    const origStart=clip.start
    const origTrack=clip.track
    const trackCount=tracks
    const beat=60/effectiveBpm
    let dragStarted=false
    let lastClientX=e.clientX
    let lastClientY=e.clientY
    let autoScrollRaf:number|null=null

    const applyPosition=(clientX:number,clientY:number)=>{
      const currentArea=timelineAreaRef.current
      if(!currentArea)return
      const anchorX=clientX-currentArea.getBoundingClientRect().left
      const deltaSec=(anchorX-startAnchorX)/pxPerSecondRef.current
      const rawStart=Math.max(0,origStart+deltaSec)
      const snappedStart=snap?Math.max(0,Math.round(rawStart/beat)*beat):rawStart
      const nextStart=Number(snappedStart.toFixed(2))
      const lanesRect=lanesRef.current?.getBoundingClientRect()
      const nextTrack=lanesRect?Math.max(0,Math.min(trackCount-1,Math.floor((clientY-lanesRect.top)/96))):origTrack
      silentPatchClip(clip.id,{start:nextStart,track:nextTrack})
      setSelectedTrack(nextTrack)
      setDragLabel({clipId:clip.id,text:`${formatPreciseTimestamp(nextStart)} · ${getTrackName(nextTrack)}`})
    }

    const stepAutoScroll=()=>{
      autoScrollRaf=null
      if(!dragStarted)return
      const scroller=timelineScrollRef.current
      if(scroller){
        const rect=scroller.getBoundingClientRect()
        const visibleLeft=rect.left+128
        const edgeZone=56
        let deltaScroll=0
        if(lastClientX>rect.right-edgeZone){
          const ratio=Math.min(1.5,(lastClientX-(rect.right-edgeZone))/edgeZone)
          deltaScroll=Math.ceil(6+ratio*16)
        }else if(lastClientX<visibleLeft+edgeZone){
          const ratio=Math.min(1.5,((visibleLeft+edgeZone)-lastClientX)/edgeZone)
          deltaScroll=-Math.ceil(6+ratio*16)
        }
        if(deltaScroll!==0){
          if(deltaScroll>0){
            const maxScroll=Math.max(0,scroller.scrollWidth-scroller.clientWidth)
            if(scroller.scrollLeft+deltaScroll>maxScroll){
              const currentMinDur=dragMinDurationRef.current??durationRef.current
              dragMinDurationRef.current=currentMinDur+(deltaScroll/pxPerSecondRef.current)
              silentPatchMusic({})
            }
            scroller.scrollLeft=Math.min(Math.max(0,scroller.scrollWidth-scroller.clientWidth),scroller.scrollLeft+deltaScroll)
          }else{
            scroller.scrollLeft=Math.max(0,scroller.scrollLeft+deltaScroll)
          }
          applyPosition(lastClientX,lastClientY)
        }
      }
      autoScrollRaf=requestAnimationFrame(stepAutoScroll)
    }

    const onMove=(moveEvent:PointerEvent)=>{
      lastClientX=moveEvent.clientX
      lastClientY=moveEvent.clientY
      if(!dragStarted){
        if(Math.hypot(lastClientX-startClientX,lastClientY-startClientY)<=4)return
        dragStarted=true
        didDragClipRef.current=true
        dragMinDurationRef.current=durationRef.current
        setPropDrafts({});setPropErrors({})
        setDraggingClipId(clip.id)
        beginGesture('Moved an audio clip')
        setDragLabel({clipId:clip.id,text:`${formatPreciseTimestamp(origStart)} · ${getTrackName(origTrack)}`})
        autoScrollRaf=requestAnimationFrame(stepAutoScroll)
      }
      applyPosition(lastClientX,lastClientY)
    }

    const onUp=()=>{
      window.removeEventListener('pointermove',onMove)
      window.removeEventListener('pointerup',onUp)
      window.removeEventListener('pointercancel',onUp)
      if(autoScrollRaf!==null)cancelAnimationFrame(autoScrollRaf)
      dragMinDurationRef.current=null
      setDraggingClipId(null)
      setDragLabel(null)
      if(dragStarted){
        endGesture()
        window.setTimeout(()=>{didDragClipRef.current=false},60)
      }
    }
    window.addEventListener('pointermove',onMove)
    window.addEventListener('pointerup',onUp)
    window.addEventListener('pointercancel',onUp)
  }
  function startEdgeTrim(e:ReactPointerEvent<HTMLDivElement>,clip:AudioClip,edge:'left'|'right'){
    if(e.button!==0||activeTool==='scissors')return
    e.stopPropagation()
    e.preventDefault()
    selectClipAndTrack(clip.id,clip.track)
    const startX=e.clientX
    const origStart=clip.start
    const origDuration=clip.duration
    const origTrimStart=clip.trimStart
    const origTrimEnd=clip.trimEnd
    const speed=Math.max(0.25,clip.speed||1)
    const sourceDur=clip.sourceDuration??decodedAudioRef.current[clip.assetId]?.duration
    const beat=60/effectiveBpm
    didDragClipRef.current=true
    setPropDrafts({});setPropErrors({})
    beginGesture(edge==='left'?'Trimmed clip start':'Trimmed clip end')
    setDragLabel({clipId:clip.id,text:edge==='left'?`Trim start: ${origTrimStart.toFixed(2)}s`:`Trim end: ${origTrimEnd.toFixed(2)}s`})
    const onMove=(moveEvent:PointerEvent)=>{
      const deltaSec=(moveEvent.clientX-startX)/pxPerSecondRef.current
      if(edge==='left'){
        const minStartByAudio=Math.max(0,origStart-origTrimStart/speed)
        const maxStart=origStart+origDuration-0.1
        const rawNewStart=Math.max(minStartByAudio,Math.min(maxStart,origStart+deltaSec))
        const snappedStart=snap?Math.max(minStartByAudio,Math.min(maxStart,Math.round(rawNewStart/beat)*beat)):rawNewStart
        const appliedDelta=snappedStart-origStart
        const nextTrimStart=Number(Math.max(0,origTrimStart+appliedDelta*speed).toFixed(2))
        const nextDuration=Number(Math.max(0.1,origDuration-appliedDelta).toFixed(2))
        const maxFade=Number((nextDuration/2).toFixed(2))
        silentPatchClip(clip.id,{
          start:Number(snappedStart.toFixed(2)),
          duration:nextDuration,
          trimStart:nextTrimStart,
          fadeIn:Math.min(clip.fadeIn,maxFade),
          fadeOut:Math.min(clip.fadeOut,maxFade),
        })
        setDragLabel({clipId:clip.id,text:`Trim start: ${nextTrimStart.toFixed(2)}s`})
      }else{
        const maxDuration=sourceDur!==undefined?Math.max(0.1,(sourceDur-origTrimStart)/speed):origDuration+origTrimEnd/speed
        const rawNewDuration=Math.max(0.1,Math.min(maxDuration,origDuration+deltaSec))
        const snappedEnd=snap?Math.max(origStart+0.1,Math.min(origStart+maxDuration,Math.round((origStart+rawNewDuration)/beat)*beat)):origStart+rawNewDuration
        const nextDuration=Number(Math.max(0.1,Math.min(maxDuration,snappedEnd-origStart)).toFixed(2))
        const nextTrimEnd=sourceDur!==undefined
          ? Number(Math.max(0,sourceDur-origTrimStart-nextDuration*speed).toFixed(2))
          : Number(Math.max(0,origTrimEnd-(nextDuration-origDuration)*speed).toFixed(2))
        const maxFade=Number((nextDuration/2).toFixed(2))
        silentPatchClip(clip.id,{
          duration:nextDuration,
          trimEnd:nextTrimEnd,
          fadeIn:Math.min(clip.fadeIn,maxFade),
          fadeOut:Math.min(clip.fadeOut,maxFade),
        })
        setDragLabel({clipId:clip.id,text:`Trim end: ${nextTrimEnd.toFixed(2)}s`})
      }
    }
    const onUp=()=>{
      window.removeEventListener('pointermove',onMove)
      window.removeEventListener('pointerup',onUp)
      window.removeEventListener('pointercancel',onUp)
      setDragLabel(null)
      endGesture()
      window.setTimeout(()=>{didDragClipRef.current=false},60)
    }
    window.addEventListener('pointermove',onMove)
    window.addEventListener('pointerup',onUp)
    window.addEventListener('pointercancel',onUp)
  }

  function addAudio(files:File[]){
    const assets=upload(files,'music').filter(asset=>asset.type==='Audio');if(!assets.length){setStatus('Choose MP3, WAV or M4A audio files.');return}
    const current=projectRef.current,currentMusic=current.music||fallbackMusic(current)
    const clips=buildClipsForAssets(currentMusic.clips,assets)
    const maxTrack=Math.max(currentMusic.trackCount??2,...clips.map(c=>c.track+1),...currentMusic.clips.map(c=>c.track+1))
    const mergedClips=[...currentMusic.clips,...clips]
    const nextDuration=computeProjectDuration(mergedClips,currentMusic)
    pushSnapshot(snapshotFrom(current,selectedRef.current,selectedTrackRef.current))
    const nextProject:Project={...current,original:{...current.original,files:[...current.original.files,...assets]},music:{...currentMusic,clips:mergedClips,trackCount:maxTrack,duration:nextDuration},updated:Date.now(),history:[...current.history,'Uploaded original audio tracks']}
    projectRef.current=nextProject;update(nextProject);selectClipAndTrack(clips[0].id,clips[0].track)
  }
  function handleSidePanelFiles(incoming:File[]){
    if(sending||inFlight.current)return
    if(!incoming.length)return
    const errors:string[]=[]
    const accepted:QueuedRemixAudio[]=[]
    let slotsLeft=MAX_REMIX_ATTACHMENTS-attachedAudio.length
    if(slotsLeft<=0){setAttachError(`You can attach up to ${MAX_REMIX_ATTACHMENTS} audio files per message. Remove one to add another.`);return}
    for(const file of incoming){
      if(!isSupportedRemixAudio(file)){errors.push(`“${file.name}” is not a supported audio format. Use MP3, WAV or M4A.`);continue}
      if(file.size===0){errors.push(`“${file.name}” is empty and could not be attached.`);continue}
      if(file.size>MAX_REMIX_AUDIO_BYTES){errors.push(`“${file.name}” is ${formatFileSize(file.size)}, which exceeds the 20 MB limit.`);continue}
      if(slotsLeft<=0){errors.push(`Only ${MAX_REMIX_ATTACHMENTS} audio attachments are allowed per message; extra files were skipped.`);break}
      accepted.push({id:uid(),file})
      slotsLeft--
    }
    if(accepted.length)setAttachedAudio(old=>[...old,...accepted])
    setAttachError(errors[0]||'')
  }
  function splitClipAt(targetClip:AudioClip,rawSplitTime:number){
    const current=projectRef.current,currentMusic=current.music||fallbackMusic(current)
    const minSlice=0.05
    if(rawSplitTime<=targetClip.start+minSlice||rawSplitTime>=targetClip.start+targetClip.duration-minSlice){
      setStatus('Choose a split point inside the clip away from its edges.')
      return
    }
    const speed=Math.max(0.25,targetClip.speed||1)
    const firstDuration=Number((rawSplitTime-targetClip.start).toFixed(2))
    const secondDuration=Number((targetClip.duration-firstDuration).toFixed(2))
    if(firstDuration<minSlice||secondDuration<minSlice){
      setStatus('Choose a split point inside the clip away from its edges.')
      return
    }
    const secondStart=Number((targetClip.start+firstDuration).toFixed(2))
    const firstMaxFade=Number((firstDuration/2).toFixed(2))
    const secondMaxFade=Number((secondDuration/2).toFixed(2))
    const first:AudioClip={
      ...targetClip,
      name:formatSplitPieceName(targetClip.name,1),
      duration:firstDuration,
      trimEnd:Number((targetClip.trimEnd+secondDuration*speed).toFixed(2)),
      fadeIn:Math.min(targetClip.fadeIn,firstMaxFade),
      fadeOut:0,
      source:'Your edit',
    }
    const second:AudioClip={
      ...targetClip,
      id:uid(),
      name:formatSplitPieceName(targetClip.name,2),
      start:secondStart,
      duration:secondDuration,
      trimStart:Number((targetClip.trimStart+firstDuration*speed).toFixed(2)),
      fadeIn:0,
      fadeOut:Math.min(targetClip.fadeOut,secondMaxFade),
      source:'Your edit',
    }
    const nextClips=currentMusic.clips.flatMap(clip=>clip.id===targetClip.id?[first,second]:[clip])
    setPropDrafts({});setPropErrors({})
    commit({clips:nextClips},'Split an audio clip non-destructively')
    selectClipAndTrack(first.id,first.track)
  }
  function splitAtPlayhead(){
    const currentMusic=projectRef.current.music||fallbackMusic(projectRef.current)
    const playhead=timeRef.current
    const currentSelected=currentMusic.clips.find(c=>c.id===selectedRef.current)
    const candidate=(currentSelected&&playhead>currentSelected.start+0.05&&playhead<currentSelected.start+currentSelected.duration-0.05)
      ? currentSelected
      : currentMusic.clips.find(c=>c.track===selectedTrackRef.current&&playhead>c.start+0.05&&playhead<c.start+c.duration-0.05)
        || currentMusic.clips.find(c=>playhead>c.start+0.05&&playhead<c.start+c.duration-0.05)
    if(!candidate){
      setStatus('Place the playhead inside a clip to split it (or click a clip with the Scissors tool).')
      return
    }
    splitClipAt(candidate,playhead)
  }
  useLayoutEffect(()=>{splitAtPlayheadRef.current=splitAtPlayhead})
  function duplicate(){if(!selectedClip)return;const copy={...selectedClip,id:uid(),name:`${selectedClip.name} copy`.slice(0,MAX_REMIX_NAME_LENGTH),start:Number((selectedClip.start+selectedClip.duration+1).toFixed(2)),source:'Your edit' as const};commit({clips:[...music.clips,copy]},'Duplicated an audio clip');selectClipAndTrack(copy.id,copy.track)}
  const tools=[['pointer','Select / Move'],['scissors','Split (click clip or press S)'],['sliders','Trim in properties'],['copy','Duplicate'],['trash','Delete'],['magnet','Snap to beat'],['fade','Fade in properties'],['flag','Add marker']]
  const canSendMessage=(Boolean(message.trim())||attachedAudio.length>0)&&!sending&&(attachedAudio.length===0||audioConsent)
  async function askRemixingBot(rawText:string,appendUser=true,queuedFiles:QueuedRemixAudio[]=[],options?:{isInitialSeed?:boolean}){
    const trimmed=rawText.trim()
    const text=trimmed||(queuedFiles.length>0?`Please listen to the attached audio (${queuedFiles.map(item=>item.file.name).join(', ')}) and share feedback for arrangement and remixing.`:'')
    if(!text||sending||inFlight.current)return
    if(queuedFiles.length>0&&!audioConsent){setAttachError('Please tick “I own this audio or have permission to use it.” before sending attached audio.');return}
    inFlight.current=true
    const currentProject=projectRef.current
    const requestProjectId=currentProject.id
    const currentMusic=currentProject.music||fallbackMusic(currentProject)
    let newAssets:Asset[]=[]
    let newClips:AudioClip[]=[]
    if(queuedFiles.length>0){
      newAssets=upload(queuedFiles.map(item=>item.file),'music').filter(asset=>asset.type==='Audio')
      if(newAssets.length>0)newClips=buildClipsForAssets(currentMusic.clips,newAssets)
    }
    const nextTrackCount=newClips.length>0?Math.max(currentMusic.trackCount??2,...currentMusic.clips.map(c=>c.track+1),...newClips.map(c=>c.track+1)):currentMusic.trackCount
    const mergedClipsForSend=newClips.length>0?[...currentMusic.clips,...newClips]:currentMusic.clips
    const nextMusic:MusicProjectData=newClips.length>0?{...currentMusic,clips:mergedClipsForSend,duration:computeProjectDuration(mergedClipsForSend,currentMusic),...(nextTrackCount!==undefined?{trackCount:nextTrackCount}:{})}:currentMusic
    const nextFiles=newAssets.length>0?[...currentProject.original.files,...newAssets]:currentProject.original.files
    const nextSelectedId=newClips.length>0?newClips[0].id:selectedRef.current
    const nextSelectedTrack=newClips.length>0?newClips[0].track:selectedTrackRef.current
    if(newClips.length>0){
      pushSnapshot(snapshotFrom(currentProject,selectedRef.current,selectedTrackRef.current))
      selectClipAndTrack(nextSelectedId,nextSelectedTrack)
    }
    const attachedMeta=newClips.map(clip=>({name:clip.name,trackNumber:clip.track+1}))
    const baseMessages=currentProject.messages
    const userEntry:AiConversationEntry={id:uid(),role:'You',text,assistantId:routedBot.assistantId,pathway:routedBot.pathway,knowledgeBaseId:routedBot.knowledgeBaseId,...(attachedMeta.length>0?{attachedFiles:attachedMeta}:{}),timestamp:Date.now()}
    const withUser=appendUser?[...baseMessages,userEntry]:baseMessages
    const addedEvents=newClips.length>0?[`Added ${newClips.length} audio clip${newClips.length===1?'':'s'} to timeline`]:[]
    const updatedForSend:Project={...currentProject,original:{...currentProject.original,files:nextFiles},music:nextMusic,messages:withUser,updated:Date.now(),history:appendUser?[...currentProject.history,...addedEvents,`Asked ${routedBot.assistantName}`]:currentProject.history}
    setAudioWarning('')
    setAttachError('')
    setAiError('')
    setFailedSend(null)
    setStreamingReply('')
    setStreamStatus('thinking')
    setSending(true)
    if(appendUser){
      setMessage('')
      setAttachedAudio([])
      projectRef.current=updatedForSend
      update(updatedForSend)
    }
    try {
      const audioResult=await collectRemixAttachments({
        project:updatedForSend,
        musicData:nextMusic,
        userMessage:text,
        selectedClipId:nextSelectedId,
        selectedTrack:nextSelectedTrack,
        playheadTime:timeRef.current,
        newlyAttachedAssetIds:newAssets.map(a=>a.id),
      })
      if(audioResult.skippedTracks.length>0&&mountedRef.current&&activeProjectRef.current===requestProjectId){
        setAudioWarning(audioResult.skippedTracks.map(item=>`${item.label}: ${item.reason}`).join(' '))
      }
      const newlyAddedTracks=newClips.map(clip=>({name:clip.name,trackNumber:clip.track+1,start:clip.start}))
      const editProposalsRequested=options?.isInitialSeed?false:isRemixingEditRequest(text)
      const context=buildProjectAiContext(updatedForSend,{
        musicData:nextMusic,
        selectedClipId:nextSelectedId,
        selectedTrack:nextSelectedTrack,
        metronomeOn:metronomeRef.current,
        playheadTime:timeRef.current,
        attachments:audioResult.attachments,
        audioListeningReport:{
          sentTracks:audioResult.sentTracks,
          skippedTracks:audioResult.skippedTracks,
        },
        editProposalsRequested,
        newlyAddedTracks:newlyAddedTracks.length>0?newlyAddedTracks:undefined,
      })
      const reply=await requestAiPartnerStream(
        {context,userMessage:text,attachments:audioResult.attachments},
        {
          onStatus:(phase)=>{
            if(mountedRef.current&&activeProjectRef.current===requestProjectId){
              setStreamStatus(phase)
            }
          },
          onDelta:(partialReply)=>{
            if(mountedRef.current&&activeProjectRef.current===requestProjectId){
              setStreamingReply(partialReply)
            }
          },
        },
      )
      if(!mountedRef.current||activeProjectRef.current!==requestProjectId)return
      setStreamingReply('')
      const botId=uid()
      pendingBotScrollId.current=botId
      const botEntry={
        id:botId,
        role:reply.assistantName,
        text:reply.reply,
        assistantId:reply.assistantId,
        pathway:reply.pathway,
        knowledgeBaseId:reply.knowledgeBaseId,
        reasoningSummary:reply.reasoningSummary,
        followUpQuestion:reply.followUpQuestion,
        limitationsNote:reply.limitationsNote,
        ...(reply.choices?.length?{choices:reply.choices}:{}),
        suggestions:editProposalsRequested?reply.suggestions:[],
        consentRequest:reply.consentRequest,
        listenedTracks:audioResult.sentTracks,
        timestamp:Date.now(),
      } as ChatMessageEntry
      const latest=projectRef.current
      const completedProject:Project={...latest,messages:[...latest.messages,botEntry],decisions:{...latest.decisions,'ai:initial-seeded':'yes'},updated:Date.now(),history:[...latest.history,`Received response from ${reply.assistantName}`]}
      projectRef.current=completedProject
      update(completedProject)
    } catch (error) {
      if(mountedRef.current&&activeProjectRef.current===requestProjectId){
        setStreamingReply('')
        const msg=error instanceof Error&&error.message?error.message:`Unable to reach ${routedBot.assistantName} right now. Please try again.`
        setAiError(msg)
        setFailedSend({text,isInitialSeed:options?.isInitialSeed})
      }
    } finally {
      inFlight.current=false
      if(mountedRef.current&&activeProjectRef.current===requestProjectId){
        setSending(false)
        setStreamStatus('thinking')
      }
    }
  }
  function handleChatKeyDown(e:ReactKeyboardEvent<HTMLTextAreaElement>){
    if(e.key!=='Enter'||e.shiftKey)return
    if(e.nativeEvent.isComposing||chatComposingRef.current||e.keyCode===229)return
    e.preventDefault()
    if(canSendMessage)void askRemixingBot(message,true,attachedAudio)
  }
  function handleFieldKeyDown(e:ReactKeyboardEvent<HTMLInputElement>){
    if(e.key!=='Enter')return
    if(e.nativeEvent.isComposing||fieldComposingRef.current||e.keyCode===229)return
    e.currentTarget.blur()
  }
  useEffect(()=>{
    if(project.id.startsWith('sample-')||project.messages.length>0||project.decisions['ai:initial-seeded'])return
    const initialPrompt=project.original.text.trim()||(project.original.files.length?`I uploaded ${project.original.files.map(f=>f.name).join(', ')} for arrangement and remixing.`:'')
    if(!initialPrompt||seededInitial.current===project.id)return
    seededInitial.current=project.id
    void askRemixingBot(initialPrompt,true,[],{isInitialSeed:true})
  },[project.id])
  function patchRemixSuggestion(entryId:string|undefined,suggestionId:string,statusValue:'accepted'|'rejected'){
    return projectRef.current.messages.map(msg=>entryId&&msg.id===entryId?{...msg,suggestions:msg.suggestions?.map(s=>s.id===suggestionId?{...s,status:statusValue}:s)}:msg)
  }
  function applyRemixSuggestion(entryId:string|undefined,suggestion:AiStructuredSuggestion){
    const current=projectRef.current,currentMusic=current.music||fallbackMusic(current)
    const action=suggestion.timelineAction
    const nextMessages=patchRemixSuggestion(entryId,suggestion.id,'accepted')
    const saveAccepted=(musicPatch:Partial<MusicProjectData>,historyLabel:string,statusText:string,nextClipSel?:string|null,nextTrackSel?:number|null)=>{
      pushSnapshot(snapshotFrom(current,selectedRef.current,selectedTrackRef.current))
      const mergedMusic={...currentMusic,...musicPatch}
      const nextDuration=musicPatch.duration!==undefined?musicPatch.duration:computeProjectDuration(mergedMusic.clips,mergedMusic)
      const nextProject:Project={
        ...current,
        music:{...mergedMusic,duration:nextDuration},
        messages:nextMessages,
        decisions:{...current.decisions,[suggestion.title]:'accepted'},
        updated:Date.now(),
        history:[...current.history,historyLabel],
      }
      projectRef.current=nextProject
      update(nextProject)
      if(nextClipSel!==undefined||nextTrackSel!==undefined){
        selectClipAndTrack(nextClipSel!==undefined?nextClipSel:selectedRef.current,nextTrackSel!==undefined?nextTrackSel:selectedTrackRef.current)
      }
      setStatus(statusText)
    }

    if(action?.actionType==='trim-clip'){
      const target=resolveSuggestedClip(currentMusic,action,selectedRef.current)
      if(!target){setStatus('Could not find a matching clip to trim.');return}
      const sourceDur=target.sourceDuration??decodedAudioRef.current[target.assetId]?.duration
      const speed=Math.max(0.25,target.speed||1)
      const nextTrimStart=action.trimStartSeconds!==undefined?Math.max(0,action.trimStartSeconds):target.trimStart
      const nextTrimEnd=action.trimEndSeconds!==undefined?Math.max(0,action.trimEndSeconds):target.trimEnd
      const maxDur=sourceDur!==undefined?Math.max(0.25,(sourceDur-nextTrimStart)/speed):Infinity
      const nextDuration=action.newDurationSeconds!==undefined
        ?Math.max(0.25,Math.min(maxDur,action.newDurationSeconds))
        :Math.max(0.25,Math.min(maxDur,target.duration-(nextTrimStart-target.trimStart)-(nextTrimEnd-target.trimEnd)))
      const nextClips=currentMusic.clips.map(clip=>clip.id===target.id?{...clip,trimStart:Number(nextTrimStart.toFixed(2)),trimEnd:Number(nextTrimEnd.toFixed(2)),duration:Number(nextDuration.toFixed(2)),source:'AI-suggested edit' as const}:clip)
      saveAccepted({clips:nextClips},`Confirmed AI trim on ${target.name}`,`Trimmed “${target.name}” to ${nextDuration.toFixed(1)}s.`,target.id,target.track)
      return
    }

    if(action?.actionType==='move-clip'){
      const target=resolveSuggestedClip(currentMusic,action,selectedRef.current)
      if(!target){setStatus('Could not find a matching clip to move.');return}
      const nextStart=Math.max(0,Math.min(Math.max(0,currentMusic.duration-0.25),action.newStartSeconds??action.timeSeconds??target.start))
      const nextTrack=typeof action.targetTrackNumber==='number'&&action.targetTrackNumber>=1?action.targetTrackNumber-1:target.track
      const nextTrackCount=Math.max(currentMusic.trackCount??2,nextTrack+1,...currentMusic.clips.map(c=>c.track+1))
      const nextClips=currentMusic.clips.map(clip=>clip.id===target.id?{...clip,start:Number(nextStart.toFixed(2)),track:nextTrack,source:'AI-suggested edit' as const}:clip)
      saveAccepted({clips:nextClips,trackCount:nextTrackCount},`Confirmed AI move on ${target.name}`,`Moved “${target.name}” to Track ${nextTrack+1} at ${formatTimestamp(nextStart)}.`,target.id,nextTrack)
      return
    }

    if(action?.actionType==='rename-track'){
      const trackIdx=typeof action.targetTrackNumber==='number'&&action.targetTrackNumber>=1?action.targetTrackNumber-1:(selectedTrackRef.current??0)
      const trimmed=(action.newTrackName||'').trim().slice(0,MAX_REMIX_NAME_LENGTH)
      if(!trimmed){setStatus('Suggested track name was empty.');return}
      saveAccepted({trackNames:{...(currentMusic.trackNames||{}),[trackIdx]:trimmed}},`Confirmed AI rename of Track ${trackIdx+1} to ${trimmed}`,`Renamed Track ${trackIdx+1} to “${trimmed}”.`,selectedRef.current,trackIdx)
      return
    }

    if(action?.actionType==='change-bpm'){
      if(typeof action.newBpm!=='number'||!Number.isFinite(action.newBpm)){setStatus('Suggested BPM was invalid.');return}
      const clamped=clampRemixBpm(action.newBpm)
      setBpmDraft(String(clamped))
      saveAccepted({bpm:clamped,bpmCustomized:true},`Confirmed AI tempo change to ${clamped} BPM`,`Updated tempo to ${clamped} BPM.`)
      return
    }

    const rawTime=action?.timeSeconds??timeRef.current
    const markerTime=Math.max(0,Math.min(currentMusic.duration,rawTime))
    saveAccepted({markers:[...currentMusic.markers,{id:uid(),time:markerTime,label:suggestion.title.slice(0,MAX_REMIX_NAME_LENGTH),source:'AI suggestion' as const}]},`Confirmed AI-suggested marker: ${suggestion.title}`,`Added marker “${suggestion.title}” at ${formatTimestamp(markerTime)}.`)
  }
  function rejectRemixSuggestion(entryId:string|undefined,suggestion:AiStructuredSuggestion){
    const current=projectRef.current
    const nextProject={...current,messages:patchRemixSuggestion(entryId,suggestion.id,'rejected'),decisions:{...current.decisions,[suggestion.title]:'rejected'},updated:Date.now()}
    projectRef.current=nextProject;update(nextProject)
    setStatus('Suggestion dismissed. No audio was changed.')
  }
  function patchRemixChoice(entryId:string|undefined,choiceIndex:number,statusValue:'accepted'|'rejected'){
    return projectRef.current.messages.map(msg=>{
      if(!entryId||msg.id!==entryId)return msg
      const entry=msg as ChatMessageEntry
      if(!entry.choices)return msg
      return {...entry,choices:entry.choices.map((c,idx)=>idx===choiceIndex?{...c,status:statusValue}:c)}
    })
  }
  function applyRemixChoice(entryId:string|undefined,choiceIndex:number,choice:StoredChoice){
    const current=projectRef.current
    const currentMusic=current.music||fallbackMusic(current)
    const noteEntry=`${choice.title}: ${choice.text}`
    const existingNotes=(currentMusic.notes||'').trim()
    const nextNotes=existingNotes.includes(noteEntry)?existingNotes:[existingNotes,noteEntry].filter(Boolean).join('\n')
    const nextMessages=patchRemixChoice(entryId,choiceIndex,'accepted')
    const nextProject:Project={
      ...current,
      music:{...currentMusic,notes:nextNotes},
      messages:nextMessages,
      decisions:{...current.decisions,[choice.title]:'accepted'},
      updated:Date.now(),
      history:[...current.history,`Applied AI starting point: ${choice.title}`],
    }
    projectRef.current=nextProject
    update(nextProject)
    setStatus(`Applied “${choice.title}” as your arrangement starting point.`)
  }
  function mixRemixChoiceInChat(title:string){
    setLeft(true)
    setMessage(`How could I mix “${title}” with my idea? `)
    requestAnimationFrame(()=>chatInputRef.current?.focus())
  }
  function dismissRemixChoice(entryId:string|undefined,choiceIndex:number,choice:StoredChoice){
    const current=projectRef.current
    const nextProject:Project={
      ...current,
      messages:patchRemixChoice(entryId,choiceIndex,'rejected'),
      decisions:{...current.decisions,[choice.title]:'rejected'},
      updated:Date.now(),
    }
    projectRef.current=nextProject
    update(nextProject)
    setStatus(`Dismissed “${choice.title}”.`)
  }
  function handleRemixQuickReply(entryId:string|undefined,text:string){
    const current=projectRef.current
    const patchedMessages=current.messages.map(msg=>entryId&&msg.id===entryId?({...msg,quickReplyUsed:true} as ChatMessageEntry):msg)
    const patchedProject:Project={...current,messages:patchedMessages}
    projectRef.current=patchedProject
    void askRemixingBot(text,true,[])
  }
  async function handleConsentAction(entryId:string|undefined,actionType:ConsentAction){
    const current=projectRef.current
    const entry=current.messages.find(msg=>entryId?msg.id===entryId:Boolean(msg.consentRequest))
    if(!entry?.consentRequest)return
    const result=await executeConsentAction({assets:current.original.files,consentRequest:entry.consentRequest,action:actionType,saveAsset,removeAsset})
    const latest=projectRef.current
    const nextMessages=latest.messages.map(msg=>msg.id===entry.id?{...msg,consentRequest:result.nextConsentRequest}:msg)
    const nextProject={...latest,messages:nextMessages,updated:Date.now(),history:[...latest.history,result.historyEvent]}
    projectRef.current=nextProject;update(nextProject)
    setStatus(result.statusMessage)
  }
  function applyTool(name:string){
    if(name==='pointer')setActiveTool('pointer')
    else if(name==='scissors')setActiveTool(t=>t==='scissors'?'pointer':'scissors')
    else if(name==='copy')duplicate()
    else if(name==='trash'&&selectedClip){commit({clips:music.clips.filter(c=>c.id!==selectedClip.id)},'Deleted an edited clip; original audio preserved');setSelected(null)}
    else if(name==='magnet')setSnap(!snap)
    else if(name==='sliders'||name==='fit'||name==='fade'){setRight(true);if(!selectedClip)setStatus('Select a clip to edit its trim and fade properties.')}
    else if(name==='flag')commit({markers:[...music.markers,{id:uid(),time,label:'New marker',source:'User'}]},'Added a performance marker')
    else if(name==='plus')zoomIn()
    else if(name==='minus')zoomOut()
  }
  const isMac=typeof navigator!=='undefined'&&/Mac|iPhone|iPad|iPod/i.test(navigator.platform||navigator.userAgent||'')
  const modKeyLabel=isMac?'Cmd':'Ctrl'
  const showAllCountNumbers=beatPx>=14
  const tickStep=getAdaptiveTickStep(pxPerSecond)

  const talkingAboutLabel=(()=>{
    if(selectedTrack===null)return 'No track selected'
    const custom=music.trackNames?.[selectedTrack]?.trim()
    if(custom)return `Track ${selectedTrack+1} '${custom}'`
    const trackClip=(selectedClip&&selectedClip.track===selectedTrack)?selectedClip:music.clips.find(c=>c.track===selectedTrack)
    if(trackClip)return `Track ${selectedTrack+1} '${trackClip.name}'`
    return `Track ${selectedTrack+1}`
  })()
  const liveTargets=selectRemixAudioTargets({
    project,
    musicData:music,
    userMessage:message,
    selectedClipId:selected,
    selectedTrack,
  })
  const liveAudioTargetLabels=[
    ...attachedAudio.map(item=>`Attached '${item.file.name}'`),
    ...liveTargets.filter(t=>t.assetIds.length>0).map(t=>t.label),
  ]
  const listeningLabel=liveAudioTargetLabels.length>0
    ? liveAudioTargetLabels.join(', ')
    : selectedTrack!==null
      ? `No audio clip on Track ${selectedTrack+1}`
      : 'No track selected'

  return <div className="flex h-dvh min-h-[460px] flex-col bg-bg">
    <WorkspaceHeader project={project} navigation={navigation} update={update} hasUnsavedChanges={consentBridge.hasUnsavedChanges} confirmTitleOnEnter onCommitTitle={commitProjectTitle}><Button onClick={consentBridge.onRequestSave}><Icon name="check" size={16}/>Save Session</Button><Button gold disabled={exporting} onClick={()=>{void exportMixToMp3()}}><Icon name="download" size={16}/>{exporting?'Exporting…':'Export MP3'}</Button></WorkspaceHeader>
    <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-card px-2 py-1.5">
      <IconButton name={playing?'pause':'play'} label={playing?'Pause':'Play'} onClick={togglePlay}/>
      <IconButton name="restart" label="Restart" onClick={()=>{seekTo(0);if(timelineScrollRef.current)timelineScrollRef.current.scrollLeft=0}}/>
      <span className="mx-1 font-mono text-xs tabular-nums">{formatTimestamp(time)} / {formatTimestamp(projectDuration)}</span>
      <div className="flex items-center gap-1.5 rounded-lg border border-line/70 bg-bg px-2 py-0.5">
        <label className="flex items-center gap-1 text-xs font-bold">BPM
          <input
            type="number"
            aria-label="BPM"
            min={MIN_REMIX_BPM}
            max={MAX_REMIX_BPM}
            value={bpmDraft}
            onCompositionStart={()=>{fieldComposingRef.current=true}}
            onCompositionEnd={()=>{fieldComposingRef.current=false}}
            onChange={e=>{
              const val=e.target.value
              setBpmDraft(val)
              const parsed=Number(val)
              if(val.trim()&&Number.isFinite(parsed)&&parsed>=MIN_REMIX_BPM&&parsed<=MAX_REMIX_BPM){
                const rounded=Math.round(parsed)
                if(rounded!==effectiveBpm)commit({bpm:rounded,bpmCustomized:true},`Changed BPM to ${rounded}`)
              }
            }}
            onBlur={e=>commitBpmInput(e.currentTarget.value)}
            onKeyDown={e=>{
              if(e.key==='Enter'){
                if(e.nativeEvent.isComposing||fieldComposingRef.current||e.keyCode===229)return
                e.currentTarget.blur()
              }else if(e.key==='Escape'){
                setBpmDraft(String(effectiveBpm))
                e.currentTarget.blur()
              }
            }}
            className="h-7 w-14 rounded border border-line bg-card px-1.5 text-xs font-bold text-ink"
          />
        </label>
        <input
          type="range"
          aria-label="BPM control (40 to 220)"
          title={`BPM: ${effectiveBpm}`}
          min={MIN_REMIX_BPM}
          max={MAX_REMIX_BPM}
          value={effectiveBpm}
          onPointerDown={()=>beginGesture('Changed BPM',true)}
          onPointerUp={()=>endGesture()}
          onPointerCancel={()=>endGesture()}
          onChange={e=>{
            const nextBpm=clampRemixBpm(Number(e.target.value))
            setBpmDraft(String(nextBpm))
            if(gestureSnapRef.current)silentPatchMusic({bpm:nextBpm,bpmCustomized:true})
            else if(nextBpm!==effectiveBpm)commit({bpm:nextBpm,bpmCustomized:true},`Changed BPM to ${nextBpm}`)
          }}
          className="w-16 accent-violet sm:w-20"
        />
      </div>
      <div className="flex items-center gap-2 rounded-lg border border-line/70 bg-bg px-2 py-0.5">
        <button
          type="button"
          className={`${smallButton} h-7 min-h-0 px-2 ${metronome?'bg-soft ring-1 ring-violet/40':''}`}
          aria-pressed={metronome}
          onClick={()=>{
            if(!metronome)ensureAudioContext()
            setMetronome(!metronome)
          }}
        >
          <span
            aria-hidden="true"
            className={`inline-block size-2.5 shrink-0 rounded-full transition-colors duration-75 ${
              beatFlash?.pulse
                ? beatFlash.isAccent
                  ? 'bg-gold ring-2 ring-gold/45'
                  : 'bg-violet ring-2 ring-violet/35'
                : metronome
                  ? 'bg-violet/65'
                  : 'bg-line'
            }`}
          />
          <span>Metronome</span>
          <span
            aria-hidden="true"
            className={`inline-grid h-5 w-6 shrink-0 place-items-center rounded text-[10px] font-extrabold tabular-nums transition-colors duration-75 ${
              metronome&&beatFlash
                ? beatFlash.pulse
                  ? beatFlash.isAccent
                    ? 'bg-gold text-[#251706]'
                    : 'bg-violet text-white'
                  : 'bg-card text-ink'
                : metronome
                  ? 'bg-card/80 text-muted'
                  : 'text-muted/70'
            }`}
          >
            {metronome?(beatFlash?beatFlash.count:'·'):'4/4'}
          </span>
        </button>
        <label className="flex items-center gap-1.5 text-[11px] font-semibold text-muted" title={`Metronome click volume: ${metronomeVolume}%`}>
          <span className="whitespace-nowrap">Click vol</span>
          <input
            type="range"
            aria-label="Metronome volume"
            min={0}
            max={100}
            value={metronomeVolume}
            onChange={e=>setMetronomeVolume(Number(e.target.value))}
            className="w-14 accent-gold sm:w-16"
          />
          <span className="w-[3.5ch] text-right font-mono tabular-nums">{metronomeVolume}%</span>
        </label>
      </div>
      <button type="button" className={`${smallButton} ${snap?'bg-soft':''}`} aria-pressed={snap} onClick={()=>setSnap(!snap)}>Snap</button>
      <button type="button" className={`${smallButton} ${countGrid?'bg-soft':''}`} aria-pressed={countGrid} onClick={()=>setCountGrid(!countGrid)}>8-count grid</button>
      <div className="ml-auto flex">
        <IconButton name="undo" label={(past.length||hasPendingGesture)?`Undo (${modKeyLabel}+Z)`:`Nothing to undo (${modKeyLabel}+Z)`} disabled={!past.length&&!hasPendingGesture} onClick={undo}/>
        <IconButton name="redo" label={future.length?`Redo (${modKeyLabel}+Shift+Z)`:`Nothing to redo (${modKeyLabel}+Shift+Z)`} disabled={!future.length} onClick={redo}/>
      </div>
    </div>
    <div className="relative flex min-h-0 flex-1">
      {left&&<aside className="absolute inset-y-0 left-0 z-10 flex w-[min(90vw,350px)] flex-col border-r border-line bg-card shadow-xl lg:static lg:w-[27%] lg:max-w-[360px] lg:shadow-none">
        <SideHeading title="AI Creative Partner" subtitle={`${routedBot.assistantName} · confirm before applying`} close={()=>setLeft(false)}/>
        <div className="space-y-1.5 border-b border-line bg-bg/60 px-3 py-2">
          <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-violet/35 bg-soft px-2.5 py-0.5 text-[11px] font-bold text-ink">
            <span className="size-1.5 shrink-0 rounded-full bg-violet"/>
            <span className="truncate">Talking about: {talkingAboutLabel}</span>
          </div>
          <p className="truncate text-[11px] font-semibold text-muted" title={listeningLabel}>Artuvo is listening to: <span className="text-ink">{listeningLabel}</span></p>
        </div>
        <div ref={chat} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
          <div className="rounded-xl bg-soft p-3 text-sm">
            <strong>Arrangement objective</strong>
            <p className="mt-1 text-muted">{project.original.text||'Arrange and synchronise the uploaded audio.'}</p>
          </div>
          {audioWarning&&<div role="status" className="rounded-xl border border-gold/60 bg-gold/15 px-3 py-2 text-xs font-semibold text-ink">{audioWarning}</div>}
          {project.messages.map((rawEntry,i)=>{
            const entry=rawEntry as ChatMessageEntry
            const visibleSuggestions=(entry.suggestions||[]).filter(s=>s.status!=='rejected')
            const isUser=entry.role==='You'
            const distinctLimitation=!isUser?getDistinctLimitationsNote(entry.limitationsNote,entry.text):null
            const showFollowUp=!isUser&&Boolean(entry.followUpQuestion)&&!isRefusalLegalHealthOrSafetyReply(entry.text)&&!isQuestionAlreadyInReply(entry.followUpQuestion||'',entry.text)
            const visibleChoices=!isUser?filterDisplayChoices(entry.choices,entry.text):[]
            const indexedChoices=(entry.choices||[]).map((choice,idx)=>({choice,idx}))
            const visibleChoiceSet=new Set(visibleChoices)
            const optionChoices=indexedChoices.filter(({choice})=>visibleChoiceSet.has(choice)&&choice.type!=='quick-reply')
            const quickReplyChoices=indexedChoices.filter(({choice})=>visibleChoiceSet.has(choice)&&choice.type==='quick-reply')
            return <div key={entry.id||i} data-message-id={entry.id} className={`max-w-[60ch] space-y-2 rounded-xl p-3 text-[13.5px] leading-[1.55] ${isUser?'bg-soft':'border border-line bg-card'}`}>
              {(isUser||entry.listenedTracks!==undefined)&&<div className="flex flex-wrap items-center justify-between gap-1.5">
                {isUser?<span className={badge}>{entry.role}</span>:<span/>}
                {!isUser&&entry.listenedTracks!==undefined&&<span className="text-[10px] font-semibold text-muted">{entry.listenedTracks.length>0?`Heard: ${entry.listenedTracks.join(', ')}`:'No audio sent'}</span>}
              </div>}
              {isUser?<p className="whitespace-pre-wrap leading-[1.5]">{entry.text}</p>:<CollapsibleRemixReply text={entry.text}/>}
              {entry.attachedFiles&&entry.attachedFiles.length>0&&<div className="flex flex-wrap gap-1.5">{entry.attachedFiles.map((file,idx)=><span key={`${file.name}-${idx}`} className="inline-flex items-center gap-1 rounded-lg border border-line bg-card px-2 py-0.5 text-xs font-semibold text-ink"><Icon name="file" size={12}/><span className="max-w-36 truncate">{file.name}</span><span className="text-violet">Track {file.trackNumber}</span></span>)}</div>}
              {distinctLimitation&&<p className="text-[11px] leading-snug text-muted">{distinctLimitation}</p>}
              {showFollowUp&&<button type="button" disabled={sending} className="block text-left text-xs font-semibold text-violet hover:underline disabled:opacity-45" onClick={()=>setMessage(entry.followUpQuestion||'')}>{entry.followUpQuestion}</button>}
              {entry.consentRequest&&<ConsentPromptCard consent={entry.consentRequest} onAction={consentAction=>handleConsentAction(entry.id,consentAction)}/>}
              {optionChoices.length>0&&<div className="space-y-2 pt-1">
                {optionChoices.map(({choice,idx})=><div key={`${choice.title}-${idx}`} className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-xs font-extrabold">{choice.title}</strong>
                    <span className={aiTag}>{choice.status==='accepted'?'Added':choice.status==='rejected'?'Dismissed':'AI starting point'}</span>
                  </div>
                  {choice.status!=='rejected'&&<>
                    <p className="text-xs leading-relaxed text-muted">{choice.text}</p>
                    <div className="flex flex-wrap gap-1">
                      <button type="button" className={smallButton} disabled={choice.status==='accepted'} onClick={()=>applyRemixChoice(entry.id,idx,choice)}>{choice.status==='accepted'?'Added to notes':'Use as starting point'}</button>
                      <button type="button" className={smallButton} onClick={()=>mixRemixChoiceInChat(choice.title)}>Mix with my idea</button>
                      <button type="button" className={smallButton} onClick={()=>dismissRemixChoice(entry.id,idx,choice)}>Dismiss</button>
                    </div>
                  </>}
                </div>)}
              </div>}
              {quickReplyChoices.length>0&&<div className="flex flex-wrap gap-1.5 pt-1">
                {quickReplyChoices.map(({choice,idx})=><button key={`${choice.title}-${idx}`} type="button" disabled={sending||Boolean(entry.quickReplyUsed)} onClick={()=>handleRemixQuickReply(entry.id,choice.text)} className="inline-flex min-h-8 items-center rounded-full border border-line bg-soft px-3 py-1 text-xs font-bold text-violet transition-colors hover:border-violet disabled:opacity-45">{choice.text}</button>)}
              </div>}
              {visibleSuggestions.length>0&&<div className="space-y-2 pt-1">
                <p className="text-[10px] font-bold tracking-wide text-muted uppercase">confirm before applying</p>
                {visibleSuggestions.map(s=>{
                  const act=s.timelineAction
                  const targetClip=resolveSuggestedClip(music,act,selected)
                  const previewTime=act?.newStartSeconds??act?.timeSeconds??targetClip?.start
                  const summaryLine=(()=>{
                    if(!act)return null
                    if(act.actionType==='marker'&&act.timeSeconds!==undefined)return `Marker at ${formatTimestamp(act.timeSeconds)}`
                    if(act.actionType==='trim-clip')return `Trim ${act.targetClipName||targetClip?.name||'clip'}${act.newDurationSeconds!==undefined?` -> ${act.newDurationSeconds}s duration`:''}${act.trimStartSeconds!==undefined?` · start ${act.trimStartSeconds}s`:''}`
                    if(act.actionType==='move-clip'&&act.newStartSeconds!==undefined)return `Move ${act.targetClipName||targetClip?.name||'clip'} -> ${act.targetTrackNumber?`Track ${act.targetTrackNumber} · `:''}${formatTimestamp(act.newStartSeconds)}`
                    if(act.actionType==='rename-track'&&act.newTrackName)return `Track ${act.targetTrackNumber||1} -> '${act.newTrackName}'`
                    if(act.actionType==='change-bpm'&&act.newBpm!==undefined)return `Tempo -> ${act.newBpm} BPM (currently ${effectiveBpm} BPM)`
                    if(act.timeSeconds!==undefined)return `Suggested at ${formatTimestamp(act.timeSeconds)}`
                    return null
                  })()
                  return <article key={s.id} className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-xs font-extrabold">{s.title}</strong>
                      <span className={badge}>{getSuggestionBadgeLabel(s)}</span>
                    </div>
                    <p className="text-xs text-muted">{act?act.note:s.description}</p>
                    {summaryLine&&<p className="text-[11px] font-bold text-ink">{summaryLine}</p>}
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {previewTime!==undefined&&<button type="button" className={smallButton} onClick={()=>previewAt(previewTime)}>Preview point</button>}
                      <button type="button" className={smallButton} disabled={s.status==='accepted'} onClick={()=>applyRemixSuggestion(entry.id,s)}>{getSuggestionAcceptLabel(s)}</button>
                      <button type="button" className={smallButton} onClick={()=>rejectRemixSuggestion(entry.id,s)}>Reject</button>
                    </div>
                  </article>
                })}
              </div>}
            </div>
          })}
          {sending&&(!streamingReply||streamStatus==='retrying')&&<AiThinkingIndicator ref={thinkingRef} assistantName={routedBot.assistantName} elapsedSeconds={elapsedSeconds} statusText={streamStatus==='retrying'?'Temporary error — retrying once automatically…':'Artuvo is thinking…'}/>}
          {sending&&streamingReply&&<div ref={streamingRef} className="max-w-[60ch] space-y-2 rounded-xl border border-violet/45 bg-card p-3 text-[13.5px] leading-[1.55]">
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <span className="font-mono text-[11px] font-semibold text-muted tabular-nums">Streaming · {elapsedSeconds}s</span>
            </div>
            <ChatReplyMarkdown text={streamingReply} className="text-[13.5px] leading-[1.55]"/>
          </div>}
          {!sending&&aiError&&<AiErrorBanner message={aiError} onRetry={failedSend?()=>{void askRemixingBot(failedSend.text,false,[],{isInitialSeed:failedSend.isInitialSeed})}:undefined} onDismiss={()=>{setAiError('');setFailedSend(null)}}/>}
          {consentBridge.manageDataOpen&&<div ref={manageDataRef}><CreativeDataManagerPanel assistantName={routedBot.assistantName} project={project} persistedProjects={consentBridge.persistedProjects} assets={consentBridge.assets} onCancel={consentBridge.onCancelManageData} onCompleted={consentBridge.onCompleteManageData}/></div>}
          <div className="grid gap-1">
            {['What do you hear in this track?','Where should the transition go?','Suggest edits to trim or tighten this clip.','How can I synchronise this clip with the beat?'].map(prompt=><button key={prompt} type="button" disabled={sending} className={`${smallButton} justify-start text-left`} onClick={()=>setMessage(prompt)}>{prompt}</button>)}
          </div>
        </div>
        <form className={`border-t border-line p-3 transition-colors ${dragActive&&!sending?'bg-soft/60 ring-2 ring-inset ring-violet':''}`} onDragOver={e=>{if(!sending&&e.dataTransfer.types.includes('Files')){e.preventDefault();setDragActive(true)}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDragActive(false)}} onDrop={e=>{e.preventDefault();setDragActive(false);if(sending)return;const files=Array.from(e.dataTransfer.files||[]);if(files.length)handleSidePanelFiles(files)}} onSubmit={e=>{e.preventDefault();if(!sending)void askRemixingBot(message,true,attachedAudio)}}>
          {attachError&&<div role="alert" className="mb-2 flex items-start justify-between gap-2 rounded-lg bg-soft px-2.5 py-1.5 text-xs font-semibold text-violet"><span>{attachError}</span><button type="button" aria-label="Dismiss attachment error" className="shrink-0 underline" onClick={()=>setAttachError('')}>Dismiss</button></div>}
          {attachedAudio.length>0&&<div className="mb-2 space-y-1.5">
            <div className="flex flex-wrap gap-1.5" aria-label="Attached audio files">{attachedAudio.map(({id,file})=><div key={id} className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-soft py-1 pl-2.5 pr-1 text-xs"><Icon name="file" size={14}/><span className="max-w-[140px] truncate font-semibold text-ink" title={file.name}>{file.name}</span><span className="shrink-0 font-bold text-violet">{formatFileSize(file.size)}</span><button type="button" disabled={sending} aria-label={`Remove ${file.name}`} onClick={()=>{setAttachedAudio(old=>old.filter(item=>item.id!==id));setAttachError('')}} className="grid size-6 shrink-0 place-items-center rounded-full text-ink hover:bg-card disabled:opacity-45"><Icon name="close" size={13}/></button></div>)}</div>
            {!audioConsent&&<p className="text-[11px] font-semibold text-violet">Tick “I own this audio or have permission to use it.” below to send.</p>}
          </div>}
          <textarea ref={chatInputRef} aria-label="Ask about cuts, beats or transitions" disabled={sending} value={message} onChange={e=>setMessage(e.target.value)} onCompositionStart={()=>{chatComposingRef.current=true}} onCompositionEnd={()=>{chatComposingRef.current=false}} onKeyDown={handleChatKeyDown} className={`${input} min-h-16 resize-none disabled:cursor-not-allowed disabled:opacity-60`} placeholder={sending?"Waiting for Artuvo's reply…":attachedAudio.length>0?"Optional: ask about cuts, beats or transitions…":"Ask about cuts, beats or transitions…"}/>
          <p className="mt-1.5 text-[11px] text-muted">Selected audio is sent to Google's Gemini to give feedback.</p>
          <AudioCopyrightConsent checked={audioConsent} onChange={checked=>{setAudioConsent(checked);if(checked&&attachError.includes('permission'))setAttachError('')}} className="mt-1.5"/>
          <input ref={sideAttachInputRef} type="file" hidden multiple accept={REMIX_AUDIO_ACCEPT} onChange={e=>{const files=Array.from(e.currentTarget.files||[]);e.currentTarget.value='';handleSidePanelFiles(files)}}/>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <IconButton name="attach" label={attachedAudio.length>=MAX_REMIX_ATTACHMENTS?'Maximum of 3 audio files attached':'Attach audio (MP3, WAV or M4A, up to 20 MB)'} disabled={sending||attachedAudio.length>=MAX_REMIX_ATTACHMENTS} onClick={()=>sideAttachInputRef.current?.click()}/>
              <span className="text-[11px] text-muted">{attachedAudio.length}/{MAX_REMIX_ATTACHMENTS} · MP3, WAV, M4A · 20 MB max</span>
            </div>
            <Button gold type="submit" disabled={!canSendMessage}>{sending?'Thinking…':'Ask Artuvo'}</Button>
          </div>
        </form>
      </aside>}
      <main className="relative flex min-w-0 flex-1 flex-col">
        <div className="flex min-h-12 flex-wrap items-center gap-1.5 border-b border-line bg-bg px-2 py-1">
          {!left&&<IconButton name="panel" label="Open creative partner" onClick={()=>setLeft(true)}/>}
          <strong className="mr-1 text-sm">Audio arrangement</strong>
          {tools.map(([name,label])=><IconButton key={name} name={name} label={label} active={name===activeTool||(name==='magnet'&&snap)} onClick={()=>applyTool(name)}/>)}
          <div className="flex items-center gap-1 rounded-full border border-line bg-card px-1.5 py-0.5">
            <button type="button" aria-label="Zoom out" title="Zoom out" onClick={zoomOut} disabled={zoom<=MIN_REMIX_ZOOM} className="grid size-8 place-items-center rounded-full text-ink transition-colors hover:bg-soft disabled:opacity-40"><Icon name="minus" size={16}/></button>
            <span className="min-w-[3.2ch] text-center font-mono text-xs font-bold tabular-nums">{Math.max(1,Math.round(zoom*100))}%</span>
            <button type="button" aria-label="Zoom in" title="Zoom in" onClick={zoomIn} disabled={zoom>=MAX_REMIX_ZOOM} className="grid size-8 place-items-center rounded-full text-ink transition-colors hover:bg-soft disabled:opacity-40"><Icon name="plus" size={16}/></button>
            <button type="button" onClick={fitToProject} title="Fit entire project to timeline width" className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-bold text-violet transition-colors hover:bg-soft whitespace-nowrap"><Icon name="fit" size={14}/>Fit to project</button>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={addEmptyTrack} className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-card px-3 text-xs font-bold text-ink hover:bg-soft"><Icon name="plus" size={14}/>New Track</button>
            <FilePicker accept=".mp3,.wav,.m4a" onFiles={files=>{if(!files.length)return;if(hasAudioFiles(files)){setPendingTrackFiles(files)}else{addAudio(files)}}}>{open=><Button onClick={open}><Icon name="plus" size={15}/>Add Track</Button>}</FilePicker>
          </div>
          {!right&&<IconButton name="panel" label="Open track properties" className="-scale-x-100" onClick={()=>setRight(true)}/>}
        </div>
        <div ref={timelineScrollRef} className="min-h-0 flex-1 overflow-auto bg-[var(--bg)]">
          <div style={{width:128+timelineWidth}} className="relative flex min-h-full">
            <div className="sticky left-0 z-[30] flex w-32 shrink-0 flex-col border-r border-line bg-card">
              <div className="sticky top-0 z-[35] border-b border-line bg-card">
                <div className="flex h-8 items-center px-3 text-xs font-bold">Time</div>
                {countGrid&&<div className="flex h-6 items-center border-t border-line px-3 text-[10px] font-extrabold text-violet">8-count</div>}
              </div>
              {Array.from({length:tracks},(_,track)=>{
                const trackName=getTrackName(track)
                const isMuted=mutedTracks.includes(track)
                const isSolo=soloTracks.includes(track)
                const isTrackSelected=selectedTrack===track
                return <div key={track} onClick={()=>selectTrackOnly(track)} className={`flex h-24 shrink-0 cursor-pointer flex-col justify-between border-b border-line p-2 transition-colors ${isTrackSelected?'bg-soft ring-1 ring-inset ring-violet/60':'bg-card'}`}>
                  <InlineEditableName
                    value={trackName}
                    ariaLabel={`track ${track+1}`}
                    onSave={nextName=>renameTrack(track,nextName)}
                    className="text-xs font-extrabold text-ink"
                  />
                  <div className="mt-1 flex items-center gap-1" onClick={e=>e.stopPropagation()}>
                    <button
                      type="button"
                      title={isMuted?'Unmute track':'Mute track'}
                      aria-label={`${isMuted?'Unmute':'Mute'} ${trackName}`}
                      aria-pressed={isMuted}
                      onClick={()=>toggleMuteTrack(track)}
                      className={`grid size-7 place-items-center rounded border text-[10px] font-extrabold transition-all ${isMuted?'border-[#c78d00] bg-gold text-[#251706] shadow-xs ring-2 ring-gold/55':'border-line bg-bg text-muted hover:bg-soft hover:text-ink'}`}
                    >M</button>
                    <button
                      type="button"
                      title={isSolo?'Unsolo track':'Solo track'}
                      aria-label={`${isSolo?'Unsolo':'Solo'} ${trackName}`}
                      aria-pressed={isSolo}
                      onClick={()=>toggleSoloTrack(track)}
                      className={`grid size-7 place-items-center rounded border text-[10px] font-extrabold transition-all ${isSolo?'border-[#523075] bg-[#694291] text-white shadow-xs ring-2 ring-[#a978e6]/60':'border-line bg-bg text-muted hover:bg-soft hover:text-ink'}`}
                    >S</button>
                    <button type="button" title={tracks<=1?'At least one track is required':`Delete ${trackName}`} aria-label={`Delete ${trackName}`} disabled={tracks<=1} onClick={()=>deleteTrack(track)} className="ml-auto grid size-7 place-items-center rounded text-muted transition-colors hover:bg-soft hover:text-ink disabled:opacity-35"><Icon name="trash" size={13}/></button>
                  </div>
                </div>
              })}
            </div>

            <div ref={timelineAreaRef} className="relative min-w-0 flex-1">
              <div className="sticky top-0 z-[20] border-b border-line bg-card">
                <div
                  aria-label="Timeline ruler"
                  onPointerDown={startTimelineScrub}
                  className="relative h-8 cursor-pointer select-none"
                >
                  {Array.from({length:Math.ceil(projectDuration/tickStep)+1},(_,i)=>{
                    const tSec=i*tickStep
                    if(tSec>projectDuration+tickStep*0.25)return null
                    return <span key={i} style={{left:tSec*pxPerSecond}} className="pointer-events-none absolute top-0 h-full border-l border-line pl-1 pt-1.5 text-[10px] font-medium tabular-nums text-muted">{formatTimestamp(tSec)}</span>
                  })}
                </div>
                {countGrid&&<div
                  aria-label="8-count grid ruler"
                  onPointerDown={startTimelineScrub}
                  className="relative h-6 cursor-pointer overflow-hidden border-t border-line bg-card select-none"
                >
                  {Array.from({length:totalBeats},(_,beatIdx)=>{
                    const count=(beatIdx%8)+1
                    const isOne=count===1
                    if(!showAllCountNumbers&&!isOne&&!(beatPx>=8&&count===5))return null
                    return <span
                      key={beatIdx}
                      style={{left:beatIdx*beatPx,width:Math.max(14,beatPx)}}
                      className={`pointer-events-none absolute top-0 flex h-full items-center pl-1 text-[11px] leading-none tabular-nums select-none ${isOne?'border-l-2 border-[var(--remix-eight)] font-extrabold':'border-l border-[var(--remix-beat)]/65 font-bold text-ink'}`}
                    >
                      <span className={isOne?'inline-grid min-w-4 place-items-center rounded bg-gold px-1 py-0.5 text-[10px] font-extrabold text-[#251706]':'text-ink'}>{count}</span>
                    </span>
                  })}
                </div>}
              </div>

              <div ref={lanesRef} className="relative">
                {Array.from({length:tracks},(_,track)=>{
                  const trackName=getTrackName(track)
                  const trackSilenced=!isTrackAudible(track,mutedTracks,soloTracks)
                  return <div
                    key={track}
                    className="relative h-24 border-b border-line"
                    onClick={e=>{
                      if(didDragClipRef.current)return
                      setSelectedTrack(track)
                      setSelected(null)
                      seekTo(clientXToTime(e.clientX))
                    }}
                    style={countGrid?{
                      backgroundImage:[
                        'linear-gradient(to right, var(--remix-eight) 2px, transparent 2px)',
                        'linear-gradient(to right, var(--remix-beat) 1px, transparent 1px)',
                      ].join(', '),
                      backgroundSize:`${beatPx*8}px 100%, ${beatPx}px 100%`,
                      backgroundRepeat:'repeat-x',
                    }:undefined}
                  >
                    {music.clips.filter(clip=>clip.track===track).map((clip,index)=>{
                      const isEditingThisClip=editingClipId===clip.id
                      const isDraggingThisClip=draggingClipId===clip.id
                      const tone=CLIP_TONES[index%CLIP_TONES.length]
                      const clipLeftPx=clip.start*pxPerSecond
                      const clipWidthPx=Math.max(2,clip.duration*pxPerSecond)
                      const decoded=decodedAudio[clip.assetId]
                      const isDecoding=Boolean(decodingAssetIds[clip.assetId])
                      const isUnavailable=Boolean(unavailableAssetIds[clip.assetId])
                      const activeLabel=dragLabel&&dragLabel.clipId===clip.id?dragLabel.text:null
                      return <div
                        key={clip.id}
                        role="button"
                        tabIndex={0}
                        aria-pressed={selected===clip.id}
                        aria-label={`Clip ${clip.name} on ${trackName}`}
                        onPointerDown={e=>startClipMove(e,clip)}
                        onClick={e=>{
                          e.stopPropagation()
                          if(didDragClipRef.current)return
                          if(activeTool==='scissors'){
                            splitClipAt(clip,clientXToTime(e.clientX))
                            return
                          }
                          selectClipAndTrack(clip.id,clip.track)
                        }}
                        onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();selectClipAndTrack(clip.id,clip.track)}}}
                        style={{left:clipLeftPx,width:clipWidthPx}}
                        className={`group absolute top-3 h-16 overflow-visible rounded-lg border text-left text-xs transition-opacity select-none ${activeTool==='scissors'?'cursor-crosshair':'cursor-grab active:cursor-grabbing'} ${selected===clip.id||isDraggingThisClip?'z-[4] border-violet ring-2 ring-violet':'z-[1] border-line'} ${tone.bg} ${trackSilenced?'opacity-50':''} ${isDraggingThisClip?'shadow-lg':''}`}
                      >
                        <div className="relative h-full w-full overflow-hidden rounded-[7px]">
                          <ClipWaveform
                            peaks={decoded?.peaks}
                            widthPx={clipWidthPx}
                            trimStart={clip.trimStart}
                            duration={clip.duration}
                            speed={clip.speed}
                            fadeIn={clip.fadeIn}
                            fadeOut={clip.fadeOut}
                            isDecoding={isDecoding}
                            isUnavailable={isUnavailable}
                            toneIndex={index}
                          />
                          {activeTool!=='scissors'&&<div
                            data-trim-handle="left"
                            aria-label={`Trim start of ${clip.name}`}
                            title="Drag to trim clip start"
                            onPointerDown={e=>startEdgeTrim(e,clip,'left')}
                            onClick={e=>e.stopPropagation()}
                            className="absolute inset-y-0 left-0 z-[3] w-2 cursor-ew-resize bg-black/0 transition-colors group-hover:bg-black/20"
                          />}
                          {clipWidthPx>=36&&<div className={`absolute top-1 left-1.5 z-[2] max-w-[calc(100%-12px)] rounded px-1.5 py-0.5 shadow-2xs backdrop-blur-[1px] ${tone.badge}`}>
                            <InlineEditableName
                              value={clip.name}
                              ariaLabel="clip name"
                              stopPropagation
                              onEditingChange={ed=>setEditingClipId(ed?clip.id:null)}
                              onSave={nextName=>renameClip(clip.id,nextName)}
                              className="text-[11px] font-bold text-[#21103D]"
                              buttonClassName="hover:bg-black/10 text-[#21103D]"
                            />
                          </div>}
                          {clip.source!=='Original upload'&&clipWidthPx>=96&&<span className="pointer-events-none absolute right-2 bottom-1 z-[2] rounded bg-white/85 px-1 text-[9px] font-semibold text-[#21103D]">{normalizeOwnershipSource(clip.source)}</span>}
                          {activeTool!=='scissors'&&<div
                            data-trim-handle="right"
                            aria-label={`Trim end of ${clip.name}`}
                            title="Drag to trim clip end"
                            onPointerDown={e=>startEdgeTrim(e,clip,'right')}
                            onClick={e=>e.stopPropagation()}
                            className="absolute inset-y-0 right-0 z-[3] w-2 cursor-ew-resize bg-black/0 transition-colors group-hover:bg-black/20"
                          />}
                        </div>
                        {activeLabel&&<span role="status" className="pointer-events-none absolute -top-6 left-0 z-[10] rounded-md bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold whitespace-nowrap text-card shadow-md tabular-nums">
                          {activeLabel}
                        </span>}
                      </div>
                    })}
                  </div>
                })}
              </div>

              {music.markers.map(marker=><button key={marker.id} type="button" title={`${marker.label} · ${marker.source}`} onClick={()=>seekTo(marker.time)} style={{left:marker.time*pxPerSecond}} className="absolute top-0 z-[22] h-full w-px bg-gold"><span className="absolute top-1 left-1 rounded bg-gold px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap text-[#251706]">{marker.label}</span></button>)}

              <div className="pointer-events-none absolute inset-0 z-[25]">
                <div
                  style={{left:time*pxPerSecond}}
                  className="pointer-events-none absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-[#e54b4b]"
                >
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label="Playhead handle"
                    aria-valuemin={0}
                    aria-valuemax={projectDuration}
                    aria-valuenow={Number(time.toFixed(2))}
                    title="Drag to seek playhead"
                    onPointerDown={startTimelineScrub}
                    onClick={e=>e.stopPropagation()}
                    className="pointer-events-auto sticky top-0 z-[26] -ml-[6px] flex h-4 w-[14px] cursor-ew-resize items-start justify-center"
                  >
                    <svg viewBox="0 0 14 14" className="h-3.5 w-3.5 drop-shadow-xs" aria-hidden="true">
                      <path d="M1 1h12v7l-6 5-6-5V1z" fill="#e54b4b"/>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-card px-3 py-2 text-xs text-muted"><span>Timeline · waveforms are drawn from the real audio; Artuvo AI listens directly to the selected or mentioned audio track.</span><span>{activeTool==='scissors'?'Scissors tool active · click a clip or press S to split':snap?'Beat snapping on':'Free positioning'} · {effectiveBpm} BPM · {Math.max(1,Math.round(zoom*100))}%</span></div>
      </main>
      {right&&<aside className="absolute inset-y-0 right-0 z-10 flex w-[min(92vw,330px)] flex-col border-l border-line bg-card shadow-xl lg:static lg:w-[26%] lg:max-w-[330px] lg:shadow-none">
        <SideHeading title="Track Properties" close={()=>setRight(false)}/>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {selectedClip?(()=>{
            const sourceDur=selectedClip.sourceDuration??decodedAudio[selectedClip.assetId]?.duration
            const speed=Math.max(0.25,selectedClip.speed||1)
            const speedOptions=Array.from(new Set([0.5,0.75,1,1.25,1.5,2,selectedClip.speed])).sort((a,b)=>a-b)
            const handleNumericChange=(key:NumericPropKey,raw:string)=>{
              setPropDrafts(old=>({...old,[key]:raw}))
              if(!raw.trim()){
                setPropErrors(old=>({...old,[key]:'Enter a number (0 or more).'}))
                return
              }
              const parsed=Number(raw)
              if(!Number.isFinite(parsed)){
                setPropErrors(old=>({...old,[key]:'Enter a valid number.'}))
                return
              }
              if(parsed<0){
                setPropErrors(old=>({...old,[key]:'Must be 0 or more.'}))
                return
              }
              if(key==='start'){
                setPropErrors(old=>{const next={...old};delete next.start;return next})
                silentPatchClip(selectedClip.id,{start:Number(parsed.toFixed(2))})
                return
              }
              if(key==='trimStart'||key==='trimEnd'){
                const otherTrim=key==='trimStart'?selectedClip.trimEnd:selectedClip.trimStart
                if(sourceDur!==undefined&&parsed+otherTrim>=sourceDur-0.01){
                  setPropErrors(old=>({...old,[key]:`Trim start + Trim end must be shorter than the source (${sourceDur.toFixed(2)}s).`}))
                  return
                }
                setPropErrors(old=>{const next={...old};delete next.trimStart;delete next.trimEnd;return next})
                const nextTrimStart=key==='trimStart'?Number(parsed.toFixed(2)):selectedClip.trimStart
                const nextTrimEnd=key==='trimEnd'?Number(parsed.toFixed(2)):selectedClip.trimEnd
                const nextDuration=sourceDur!==undefined
                  ? Number(Math.max(0.01,(sourceDur-nextTrimStart-nextTrimEnd)/speed).toFixed(2))
                  : selectedClip.duration
                const maxFade=Number((nextDuration/2).toFixed(2))
                silentPatchClip(selectedClip.id,{
                  trimStart:nextTrimStart,
                  trimEnd:nextTrimEnd,
                  duration:nextDuration,
                  fadeIn:Math.min(selectedClip.fadeIn,maxFade),
                  fadeOut:Math.min(selectedClip.fadeOut,maxFade),
                })
                return
              }
              const halfClip=selectedClip.duration/2
              if(parsed>halfClip+0.0001){
                setPropErrors(old=>({...old,[key]:`${key==='fadeIn'?'Fade in':'Fade out'} cannot exceed half the clip (${halfClip.toFixed(2)}s).`}))
                return
              }
              setPropErrors(old=>{const next={...old};delete next[key];return next})
              silentPatchClip(selectedClip.id,{[key]:Number(parsed.toFixed(2))})
            }
            const fieldConfig:[string,NumericPropKey,string][]=[
              ['Start time','start','Updated start time'],
              ['Trim start','trimStart','Updated trim start'],
              ['Trim end','trimEnd','Updated trim end'],
              ['Fade in','fadeIn','Updated fade in'],
              ['Fade out','fadeOut','Updated fade out'],
            ]
            const renderNumericField=([label,key,gestureLabel]:[string,NumericPropKey,string])=>{
              const isFocused=focusedPropKeyRef.current===key
              const displayValue=(isFocused||propErrors[key])&&propDrafts[key]!==undefined?propDrafts[key]!:String(selectedClip[key])
              const errorMsg=propErrors[key]
              return <label key={key} className="grid content-start gap-1 text-xs font-bold">
                <span>{label}</span>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  aria-label={label}
                  aria-invalid={Boolean(errorMsg)}
                  value={displayValue}
                  onFocus={()=>{
                    focusedPropKeyRef.current=key
                    setPropDrafts(old=>({...old,[key]:old[key]!==undefined&&propErrors[key]?old[key]!:String(selectedClip[key])}))
                    beginGesture(gestureLabel)
                  }}
                  onChange={e=>handleNumericChange(key,e.target.value)}
                  onBlur={()=>{
                    focusedPropKeyRef.current=null
                    endGesture()
                    if(!propErrors[key]){
                      setPropDrafts(old=>{const next={...old};delete next[key];return next})
                    }
                  }}
                  onKeyDown={e=>{
                    if(e.key==='Enter'){
                      if(e.nativeEvent.isComposing||fieldComposingRef.current||e.keyCode===229)return
                      e.currentTarget.blur()
                    }else if(e.key==='Escape'){
                      e.preventDefault()
                      focusedPropKeyRef.current=null
                      setPropDrafts(old=>{const next={...old};delete next[key];return next})
                      setPropErrors(old=>{const next={...old};delete next[key];return next})
                      e.currentTarget.blur()
                    }
                  }}
                  className={`${input} ${errorMsg?'border-[#e54b4b] ring-1 ring-[#e54b4b]':''}`}
                />
                {errorMsg&&<span role="alert" className="text-[11px] font-semibold leading-snug text-[#d63636]">{errorMsg}</span>}
              </label>
            }
            return <div className="space-y-3">
              <span className={sourceBadgeClass(selectedClip.source)}>{normalizeOwnershipSource(selectedClip.source)}</span>
              <label className="grid gap-1 text-sm font-bold">Clip name
                <input ref={clipNameInputRef} key={`${selectedClip.id}:${selectedClip.name}`} defaultValue={selectedClip.name} maxLength={MAX_REMIX_NAME_LENGTH} onCompositionStart={()=>{fieldComposingRef.current=true}} onCompositionEnd={()=>{fieldComposingRef.current=false}} onKeyDown={e=>{if(e.key==='Enter'){if(e.nativeEvent.isComposing||fieldComposingRef.current||e.keyCode===229)return;e.currentTarget.blur()}else if(e.key==='Escape'){e.currentTarget.value=selectedClip.name;e.currentTarget.blur()}}} onBlur={e=>{const trimmed=e.currentTarget.value.trim().slice(0,MAX_REMIX_NAME_LENGTH);if(!trimmed){e.currentTarget.value=selectedClip.name;return}if(trimmed!==selectedClip.name)renameClip(selectedClip.id,trimmed)}} className={input}/>
              </label>
              <p className="text-xs text-muted">Original file: {selectedAsset?.name||'Local audio'}{sourceDur!==undefined?` · ${formatTimestamp(sourceDur)} (${sourceDur.toFixed(2)}s)`:''}</p>
              <div className="grid grid-cols-2 gap-2">
                {renderNumericField(fieldConfig[0])}
                <label className="grid content-start gap-1 text-xs font-bold">
                  <span>Duration (derived)</span>
                  <input
                    type="text"
                    readOnly
                    aria-readonly="true"
                    aria-label="Duration"
                    value={`${selectedClip.duration.toFixed(2)}s (${formatTimestamp(selectedClip.duration)})`}
                    className={`${input} cursor-default bg-soft/70 text-muted tabular-nums`}
                  />
                </label>
                {fieldConfig.slice(1).map(cfg=>renderNumericField(cfg))}
              </div>
              <label className="grid gap-1 text-sm font-bold">
                <span>Volume · {selectedClip.volume}%</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  aria-label="Volume"
                  value={selectedClip.volume}
                  onPointerDown={()=>beginGesture('Adjusted clip volume',true)}
                  onPointerUp={()=>endGesture()}
                  onPointerCancel={()=>endGesture()}
                  onChange={e=>{
                    const val=Number(e.target.value)
                    if(gestureSnapRef.current)silentPatchClip(selectedClip.id,{volume:val})
                    else patchClip(selectedClip.id,{volume:val},'Adjusted clip volume')
                  }}
                  className="accent-violet"
                />
              </label>
              <label className="grid gap-1 text-sm font-bold">
                <span>Playback speed (keeps pitch)</span>
                <select
                  aria-label="Playback speed (keeps pitch)"
                  value={selectedClip.speed}
                  onChange={e=>{
                    const nextSpeed=Number(e.target.value)
                    const prevSpeed=Math.max(0.25,selectedClip.speed||1)
                    const sourceSpan=sourceDur!==undefined
                      ? Math.max(0.05,sourceDur-selectedClip.trimStart-selectedClip.trimEnd)
                      : selectedClip.duration*prevSpeed
                    const nextDuration=Math.max(0.05,Number((sourceSpan/nextSpeed).toFixed(2)))
                    const maxFade=Number((nextDuration/2).toFixed(2))
                    setPropDrafts({});setPropErrors({})
                    patchClip(selectedClip.id,{
                      speed:nextSpeed,
                      duration:nextDuration,
                      fadeIn:Math.min(selectedClip.fadeIn,maxFade),
                      fadeOut:Math.min(selectedClip.fadeOut,maxFade),
                    },'Changed playback speed')
                  }}
                  className={input}
                >
                  {speedOptions.map(sp=><option key={sp} value={sp}>{sp}×</option>)}
                </select>
              </label>
              {urls[selectedClip.assetId]?<audio ref={inspectorAudioRef} src={urls[selectedClip.assetId]} controls className="w-full"/>:<p className="rounded-lg bg-soft p-3 text-xs">Audio preview will be available while the original local file remains stored in this browser.</p>}
            </div>
          })():<div className="rounded-xl border border-dashed border-line bg-soft/50 p-4 text-center">
            <p className="text-sm font-bold text-ink">No clip selected</p>
            <p className="mt-1 text-xs text-muted">Select a clip on the timeline to inspect and edit its start time, trim, fades, volume, and playback speed.</p>
          </div>}
          <details className="mt-5 border-t border-line pt-3"><summary className="text-sm font-extrabold">Performance Markers</summary><div className="mt-3 space-y-2"><p className="text-xs text-muted">Optional choreography and performance cues. Eight-count grid support is a demonstration.</p>{music.markers.map(marker=><div key={marker.id} className="flex items-center gap-2"><input key={`${marker.id}:${marker.label}`} defaultValue={marker.label} maxLength={MAX_REMIX_NAME_LENGTH} onCompositionStart={()=>{fieldComposingRef.current=true}} onCompositionEnd={()=>{fieldComposingRef.current=false}} onKeyDown={e=>{if(e.key==='Enter'){if(e.nativeEvent.isComposing||fieldComposingRef.current||e.keyCode===229)return;e.currentTarget.blur()}else if(e.key==='Escape'){e.currentTarget.value=marker.label;e.currentTarget.blur()}}} onBlur={e=>{const trimmed=e.currentTarget.value.trim().slice(0,MAX_REMIX_NAME_LENGTH);if(!trimmed){e.currentTarget.value=marker.label;return}if(trimmed!==marker.label)commit({markers:music.markers.map(m=>m.id===marker.id?{...m,label:trimmed}:m)},'Renamed a performance marker')}} className={`${input} min-w-0`}/><button className={smallButton} onClick={()=>commit({markers:music.markers.filter(m=>m.id!==marker.id)},'Removed a marker')}>Remove</button></div>)}</div></details>
          <div className="mt-5 rounded-xl bg-soft p-3 text-xs text-muted"><strong className="text-ink">Audio rights reminder</strong><p className="mt-1">You are responsible for ensuring you have the rights to use and distribute uploaded music. AI-assisted editing does not grant copyright ownership.</p></div>
        </div>
      </aside>}
    </div>{status&&<button role="status" onClick={()=>setStatus('')} className="fixed bottom-4 left-1/2 z-30 max-w-[90vw] -translate-x-1/2 rounded-full border border-line bg-card px-4 py-2 text-sm shadow-lg">{status}</button>}
    {pendingTrackFiles&&<AudioCopyrightModal files={pendingTrackFiles} onCancel={()=>setPendingTrackFiles(null)} onConfirm={()=>{const files=pendingTrackFiles;setPendingTrackFiles(null);addAudio(files)}}/>}
  </div>
}
