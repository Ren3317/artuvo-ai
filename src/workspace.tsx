import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { Artwork, Icon } from './art'
import { FilePicker } from './create'
import {
  accepts,
  assetNode,
  describeRoughPosition,
  directions,
  isBrandKitAsset,
  node,
  normalizeOwnershipSource,
  preferenceNames,
  resolveFile,
  uid,
  type Asset,
  type BoardItem,
  type CanvasGroup,
  type DesignCanvas,
  type Direction,
  type FixChecklistItem,
  type ImagePin,
  type Kind,
  type Project,
} from './studio'
import { aiTag, AssetMedia, badge, Button, Chips, IconButton, input, Link, Menu, menuItem, menuSurface, Modal, normalizeStickyColor, OwnershipLegend, sourceBadgeClass, STICKY_COLORS, StickyNote } from './ui'
import { TypographyExploration, TypographySpecimen, typographyPairing } from './typography'
import { MusicWorkspace } from './music-workspace'
import { requestAiPartner } from './ai/client'
import { AiErrorBanner, AiThinkingIndicator, scrollChatToMessageTop, scrollChatToRevealElement } from './ai/chatFeedback'
import { ConsentPromptCard, executeConsentAction, type ConsentAction } from './ai/consent'
import type { WorkspaceConsentBridge } from './ai/creativeConsent'
import { CreativeDataManagerPanel } from './ai/creativeConsentUi'
import { buildProjectAiContext, collectProjectAttachments } from './ai/contextBuilder'
import { routeAssistant } from './ai/router'
import type { AiConversationEntry, AiResponseChoice, AiStructuredSuggestion } from './ai/types'
import {
  CanvasTabBar,
  CanvasTabMenu,
  DeleteCanvasModal,
  escapeSvgText,
  getDuplicateCanvasName,
  getNextCanvasName,
  sanitizeExportFileBase,
  triggerFileDownload,
  type CanvasTabMenuState,
} from './canvasTabs'

const labelClass = 'block text-sm font-bold'
const action = 'inline-flex min-h-11 items-center text-left text-sm font-bold text-violet hover:underline'
const smallButton = 'inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-bold text-violet hover:bg-soft'

type StoredChoice = AiResponseChoice & { status?: 'accepted' | 'rejected' }
type ChatMessageEntry = AiConversationEntry & {
  choices?: StoredChoice[]
  quickReplyUsed?: boolean
}

const KNOWN_SECTION_HEADING_RE =
  /(?:\*\*|__)\s*(What I hear|What['’]s working|What['’]s unclear|Ideas to try|One thing to try|Next step)(:?)\s*(?:\*\*|__)(:?)/gi

function formatAiReplyMarkdown(rawText: string): string {
  if (!rawText) return ''
  let text = rawText.replace(/\r\n?/g, '\n')
  text = text.replace(KNOWN_SECTION_HEADING_RE, (_match, heading: string, colonIn: string, colonOut: string) => {
    const colon = colonIn || colonOut ? ':' : ''
    return `\n\n**${heading}${colon}**\n\n`
  })
  text = text.replace(/([^\n])\n[ \t]*(\*\*[^*\n]{2,45}\*\*)[ \t]*\n([^\n])/g, '$1\n\n$2\n\n$3')
  text = text.replace(/^[ \t]*(\*\*[^*\n]{2,45}\*\*)[ \t]*\n([^\n])/gm, '$1\n\n$2')
  text = text.replace(/([^\n])\n[ \t]*(\*\*[^*\n]{2,45}\*\*)[ \t]*$/gm, '$1\n\n$2')
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

function continueOrderedLists() {
  return (tree: { children?: unknown[] }) => {
    let nextIndex = 1
    const walk = (node: { type?: string; ordered?: boolean; start?: number; children?: unknown[] }) => {
      if (!node || !Array.isArray(node.children)) return
      for (const rawChild of node.children) {
        const child = rawChild as { type?: string; ordered?: boolean; start?: number; children?: unknown[] }
        if (child.type === 'list' && child.ordered) {
          const itemCount = Array.isArray(child.children) ? child.children.length : 0
          if (typeof child.start !== 'number' || child.start <= 1) {
            child.start = nextIndex
          } else {
            nextIndex = Math.max(nextIndex, child.start)
            child.start = nextIndex
          }
          nextIndex += itemCount
        } else {
          walk(child)
        }
      }
    }
    walk(tree)
  }
}

const chatMarkdownHeadingClass =
  'pt-1.5 first:pt-0 text-[13.5px] font-extrabold leading-snug tracking-tight text-ink'

const chatMarkdownComponents: Components = {
  h1: ({ children }) => <h3 className={chatMarkdownHeadingClass}>{children}</h3>,
  h2: ({ children }) => <h3 className={chatMarkdownHeadingClass}>{children}</h3>,
  h3: ({ children }) => <h3 className={chatMarkdownHeadingClass}>{children}</h3>,
  h4: ({ children }) => <h4 className={chatMarkdownHeadingClass}>{children}</h4>,
  h5: ({ children }) => <h5 className={chatMarkdownHeadingClass}>{children}</h5>,
  h6: ({ children }) => <h6 className={chatMarkdownHeadingClass}>{children}</h6>,
  p: ({ children }) => <p className="break-words leading-relaxed">{children}</p>,
  strong: ({ children }) => <strong className="font-extrabold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-5 text-ink">{children}</ul>,
  ol: ({ children, start }) => (
    <ol start={start} className="list-decimal space-y-1.5 pl-5 text-ink">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="space-y-1 break-words [&>ol]:mt-1.5 [&>ul]:mt-1.5">{children}</li>,
  a: ({ href, children }) => {
    const safeHref = href && /^(https?:|mailto:|\/)/i.test(href) ? href : undefined
    if (!safeHref) return <span className="underline">{children}</span>
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-violet underline underline-offset-2 hover:opacity-80"
      >
        {children}
      </a>
    )
  },
  code: ({ children, className }) => (
    <code className={`rounded bg-soft px-1 py-0.5 font-mono text-[12px] text-ink ${className || ''}`}>
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-xs text-ink [&_code]:bg-transparent [&_code]:p-0">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="space-y-1.5 border-l-2 border-violet pl-3 text-muted">{children}</blockquote>
  ),
  hr: () => <hr className="border-line" />,
}

function ChatReplyMarkdown({ text, className = 'text-sm leading-relaxed' }: { text: string; className?: string }) {
  const formatted = formatAiReplyMarkdown(text)
  if (!formatted) return null
  return (
    <div className={`space-y-3 text-ink ${className}`}>
      <Markdown remarkPlugins={[remarkBreaks, continueOrderedLists]} components={chatMarkdownComponents}>
        {formatted}
      </Markdown>
    </div>
  )
}

function normalizeForComparison(value: string): string {
  return value
    .toLowerCase()
    .replace(/[*_`#[\]()]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function getDistinctLimitationsNote(limitationsNote?: string, replyText?: string): string | null {
  const note = (limitationsNote || '').replace(/\s+/g, ' ').trim()
  if (!note) return null
  const reply = (replyText || '').trim()
  if (!reply) return note

  const normNote = normalizeForComparison(note)
  const normReply = normalizeForComparison(reply)
  if (!normNote) return null
  if (normReply.includes(normNote)) return null
  if (normNote.includes('metadata') && normReply.includes('metadata')) return null
  if (
    (normNote.includes('audio') || normNote.includes('hear') || normNote.includes('listen')) &&
    (normReply.includes('cannot hear') ||
      normReply.includes('cant hear') ||
      normReply.includes('cannot listen') ||
      normReply.includes('cant listen') ||
      normReply.includes('no audio'))
  ) {
    return null
  }

  const stopWords = new Set([
    'that', 'this', 'with', 'from', 'your', 'have', 'been', 'were', 'only', 'some',
    'could', 'would', 'cannot', 'cant', 'they', 'them', 'their', 'about', 'because',
    'which', 'when', 'where', 'there', 'here', 'will', 'into', 'more', 'than', 'also',
  ])
  const noteWords = normNote.split(' ').filter((w) => w.length >= 4 && !stopWords.has(w))
  if (noteWords.length === 0) return null
  const overlapCount = noteWords.filter((w) => normReply.includes(w)).length
  if (overlapCount / noteWords.length >= 0.65) return null
  return note
}

function isQuestionAlreadyInReply(candidate: string, replyText: string): boolean {
  const normCandidate = normalizeForComparison(candidate)
  if (!normCandidate) return false
  const normReply = normalizeForComparison(replyText)
  if (!normReply) return false
  if (normReply.includes(normCandidate)) return true
  const questions = replyText.match(/[^.!?\n]*\?/g) || []
  const lastQuestion = questions.at(-1)
  if (lastQuestion) {
    const normLast = normalizeForComparison(lastQuestion)
    if (normLast && (normLast.includes(normCandidate) || normCandidate.includes(normLast))) {
      return true
    }
  }
  return false
}

function isRefusalLegalHealthOrSafetyReply(text: string): boolean {
  if (!text) return false
  return (
    /\bfindahelpline\.com\b|\bcrisis\s+line\b|\bemergency\s+(?:number|services|help)\b|\bsafe\s+right\s+now\b|\bself[- ]harm\b|\bsuicide\b|\bhurt\s+(?:yourself|someone)\b/i.test(text) ||
    /\bnot\s+a\s+(?:therapist|doctor|medical|financial)\b|\b(?:doctor|counsellor|counselor|therapist|qualified\s+financial\s+adviser|financial\s+adviser)\b|\bmedical\s+(?:care|advice|emergency)\b|\bchest\s+pain\b|\bdifficulty\s+breathing\b/i.test(text) ||
    /\bnot\s+a\s+lawyer\b|\blegal\s+(?:advice|aid|notice|reply|replies)\b|\bcopyright\s+(?:dispute|reporting|infringement)\b|\bfreelancer\s+association\b|\bresponse\s+deadline\b|\bdisputed\s+work\b/i.test(text) ||
    /\boutside\s+(?:my|creative)\s+(?:focus|scope|support)\b|\bforbids?\s+ai\b|\bfalse\s+ai[- ]use\b|\bcontact\s+artuvo\b|\bwriting\s+is\s+not\s+available\b|\b(?:can't|cannot|won't|decline\s+to|unable\s+to)\s+(?:help\s+with|assist\s+with|fulfil|generate|draft\s+legal|reproduce|trace|copy|imitate|bypass|investigate|delete\s+data|process\s+refunds|give\s+(?:medical|legal|financial)\s+advice)\b/i.test(text)
  )
}

function filterDisplayChoices(choices: StoredChoice[] | undefined, replyText: string): StoredChoice[] {
  if (!Array.isArray(choices) || choices.length === 0) return []
  if (isRefusalLegalHealthOrSafetyReply(replyText)) return []
  return choices
    .filter((choice) => {
      const trimmedText = (choice.text || '').trim()
      if (!trimmedText || /[?？]$/.test(trimmedText)) return false
      if (isQuestionAlreadyInReply(trimmedText, replyText)) return false
      if (choice.title && isQuestionAlreadyInReply(choice.title, replyText)) return false
      return true
    })
    .slice(0, 3)
}

function Swatches({ colors, onColor, active }: { colors: string[]; onColor?: (s: string) => void; active?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Colour swatches">
      {colors.map((color, index) => {
        const hex = color.toUpperCase()
        const isActive = color === active
        return (
          <div key={`${hex}-${index}`} className="flex min-w-[48px] flex-1 flex-col items-center gap-1">
            {onColor ? (
              <button
                type="button"
                title={hex}
                aria-label={`Select ${hex}`}
                aria-pressed={isActive}
                onClick={() => onColor(color)}
                style={{ background: color }}
                className={`grid h-9 w-full place-items-center rounded-lg border text-[#1b1425] ${isActive ? 'border-ink ring-1 ring-ink' : 'border-line'}`}
              >
                {isActive && (
                  <span className="grid size-5 place-items-center rounded-full bg-white">
                    <Icon name="check" size={13} />
                  </span>
                )}
              </button>
            ) : (
              <span title={hex} style={{ background: color }} className="h-7 w-full rounded-md border border-line" />
            )}
            <span
              className={`select-all font-mono text-[10px] tracking-tight ${isActive ? 'font-extrabold opacity-100 underline' : 'font-semibold opacity-85'}`}
            >
              {hex}
            </span>
          </div>
        )
      })}
    </div>
  )
}

function Details({ title, children, open = false }: { title: string; children: ReactNode; open?: boolean }) {
  const [isOpen, setIsOpen] = useState(open)
  useEffect(() => {
    if (open) setIsOpen(true)
  }, [open])
  return (
    <details
      open={isOpen}
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
      className="border-b border-line"
    >
      <summary className="flex min-h-12 items-center justify-between gap-1 text-sm font-bold">
        {title}
        <Icon name="chevron" size={16} />
      </summary>
      <div className="space-y-3 pb-4">{children}</div>
    </details>
  )
}

function AnimatedSample() {
  const ctx = useRef<AudioContext | null>(null)
  const [playing, setPlaying] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  function stop() {
    window.clearTimeout(timer.current)
    void ctx.current?.close().catch(() => {})
    ctx.current = null
    setPlaying(false)
  }
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      void ctx.current?.close().catch(() => {})
    },
    [],
  )
  return (
    <div className="space-y-1">
      <div className="flex h-8 items-center gap-1" aria-hidden="true">
        {Array.from({ length: 24 }, (_, i) => (
          <span key={i} className="w-1 rounded-full bg-violet" style={{ height: `${18 + ((i * 39) % 78)}%` }} />
        ))}
      </div>
      <Button
        onClick={() => {
          if (playing) {
            stop()
            return
          }
          const ac = new AudioContext()
          ctx.current = ac
          setPlaying(true)
          ;[220, 261.63, 329.63, 293.66, 261.63, 196].forEach((f, i) => {
            const o = ac.createOscillator(),
              g = ac.createGain(),
              t = ac.currentTime + i * 0.32
            o.type = 'sine'
            o.frequency.value = f
            g.gain.setValueAtTime(0.0001, t)
            g.gain.exponentialRampToValueAtTime(0.12, t + 0.04)
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.46)
            o.connect(g).connect(ac.destination)
            o.start(t)
            o.stop(t + 0.47)
          })
          timer.current = window.setTimeout(stop, 2200)
        }}
      >
        <Icon name={playing ? 'shape' : 'play'} size={15} />
        {playing ? 'Pause' : 'Play sample'}
      </Button>
    </div>
  )
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  )
}

async function extractPaletteFromAsset(asset: Asset): Promise<string[]> {
  const url = asset.url || (await resolveFile(asset))
  if (!url) throw new Error('Image preview is unavailable in this browser session.')

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    if (!url.startsWith('blob:') && !url.startsWith('data:')) {
      el.crossOrigin = 'anonymous'
    }
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('Could not load image for colour extraction.'))
    el.src = url
  })

  const maxSide = 72
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(1, Math.round((img.naturalWidth || maxSide) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || maxSide) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context is unavailable.')
  ctx.drawImage(img, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data

  const buckets = new Map<string, { rSum: number; gSum: number; bSum: number; count: number; satSum: number }>()
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2]
    const qr = Math.round(r / 24) * 24
    const qg = Math.round(g / 24) * 24
    const qb = Math.round(b / 24) * 24
    const key = `${qr},${qg},${qb}`
    const maxC = Math.max(r, g, b)
    const minC = Math.min(r, g, b)
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC
    const prev = buckets.get(key)
    if (prev) {
      prev.rSum += r
      prev.gSum += g
      prev.bSum += b
      prev.count += 1
      prev.satSum += sat
    } else {
      buckets.set(key, { rSum: r, gSum: g, bSum: b, count: 1, satSum: sat })
    }
  }

  const candidates = [...buckets.values()]
    .map((b) => {
      const avgR = b.rSum / b.count
      const avgG = b.gSum / b.count
      const avgB = b.bSum / b.count
      const avgSat = b.satSum / b.count
      return {
        r: avgR,
        g: avgG,
        b: avgB,
        score: b.count * (1 + avgSat * 0.65),
      }
    })
    .sort((a, b) => b.score - a.score)

  if (!candidates.length) throw new Error('No opaque pixels found in this image.')

  const picked: typeof candidates = []
  const dist = (a: { r: number; g: number; b: number }, b: { r: number; g: number; b: number }) =>
    Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)

  for (const threshold of [48, 26, 12, 1]) {
    for (const c of candidates) {
      if (picked.length >= 5) break
      if (picked.every((p) => dist(p, c) >= threshold)) {
        picked.push(c)
      }
    }
    if (picked.length >= 4) break
  }

  return picked.slice(0, 5).map((c) => rgbToHex(c.r, c.g, c.b))
}

function CanvasImageCard({
  nodeItem,
  isPinning,
  activePinId,
  onTogglePinMode,
  onPlacePin,
  onSelectPin,
  onUpdatePinNote,
  onRemovePin,
  onAskPin,
  onPickColors,
  pickingColors,
}: {
  nodeItem: BoardItem
  isPinning: boolean
  activePinId: string | null
  onTogglePinMode: () => void
  onPlacePin: (xPct: number, yPct: number) => void
  onSelectPin: (pinId: string | null) => void
  onUpdatePinNote: (pinId: string, note: string) => void
  onRemovePin: (pinId: string) => void
  onAskPin: (pin: ImagePin) => void
  onPickColors: () => void
  pickingColors: boolean
}) {
  const asset = nodeItem.asset!
  const [url, setUrl] = useState<string | undefined>(asset.url)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setUrl(asset.url)
    setFailed(false)
    let ignore = false
    if (!asset.url) {
      void resolveFile(asset).then((result) => {
        if (!ignore) setUrl(result)
      })
    }
    return () => {
      ignore = true
    }
  }, [asset.id, asset.url])

  const pins = nodeItem.pins || []
  const activePin = pins.find((pin) => pin.id === activePinId) || null

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={pickingColors}
          onClick={onPickColors}
          className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-bg px-2 text-xs font-bold text-ink transition-colors hover:bg-soft hover:text-violet"
        >
          <Icon name="palette" size={13} />
          {pickingColors ? 'Picking…' : 'Pick colours'}
        </button>
        <button
          type="button"
          aria-pressed={isPinning}
          onClick={onTogglePinMode}
          className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2 text-xs font-bold transition-colors ${
            isPinning
              ? 'border-violet bg-soft text-violet'
              : 'border-line bg-bg text-ink hover:bg-soft hover:text-violet'
          }`}
        >
          <Icon name="pin" size={13} />
          {isPinning ? 'Cancel pin' : 'Pin comment'}
        </button>
      </div>

      {isPinning && (
        <p className="rounded-lg bg-soft px-2 py-1 text-xs font-semibold text-violet">
          Click anywhere on the image to place a numbered pin.
        </p>
      )}

      {url && !failed ? (
        <div
          className={`relative overflow-hidden rounded-xl border border-line bg-bg ${isPinning ? 'cursor-crosshair ring-2 ring-violet' : ''}`}
          onClick={(e) => {
            if (!isPinning) return
            e.stopPropagation()
            const rect = e.currentTarget.getBoundingClientRect()
            const xPct = Math.max(4, Math.min(96, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100))
            const yPct = Math.max(4, Math.min(96, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100))
            onPlacePin(xPct, yPct)
          }}
        >
          <img
            src={url}
            alt={asset.name}
            onError={() => setFailed(true)}
            className="block max-h-52 w-full select-none object-contain"
            draggable={false}
          />
          {pins.map((pin) => {
            const selected = activePinId === pin.id
            return (
              <button
                key={pin.id}
                type="button"
                aria-label={`Pin ${pin.number} (${describeRoughPosition(pin.xPct, pin.yPct)})${pin.note ? `: ${pin.note}` : ''}`}
                title={pin.note || `Pin #${pin.number}`}
                onClick={(e) => {
                  e.stopPropagation()
                  if (isPinning) return
                  onSelectPin(selected ? null : pin.id)
                }}
                style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
                className={`absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md transition-transform ${
                  selected ? 'scale-110 bg-gold text-[#251706]' : 'bg-violet text-white hover:scale-105'
                }`}
              >
                {pin.number}
              </button>
            )
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center gap-1 rounded-xl bg-soft p-4">
          <Artwork kind={asset.category} className="mx-auto h-20" />
          {(failed || asset.source === 'Original upload') && <span className="text-xs text-muted">Preview unavailable</span>}
        </div>
      )}

      {pins.length > 0 && !activePin && (
        <div className="flex flex-wrap items-center gap-1">
          {pins.map((pin) => (
            <button
              key={pin.id}
              type="button"
              onClick={() => onSelectPin(pin.id)}
              className="inline-flex min-h-7 items-center gap-1 rounded-full border border-line bg-soft px-2 py-0.5 text-[11px] font-bold text-violet hover:border-violet"
            >
              #{pin.number} {pin.note ? pin.note.slice(0, 18) + (pin.note.length > 18 ? '…' : '') : describeRoughPosition(pin.xPct, pin.yPct)}
            </button>
          ))}
        </div>
      )}

      {activePin && (
        <div className="space-y-2 rounded-xl border border-violet/40 bg-soft p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-violet">
              Pin #{activePin.number} · {describeRoughPosition(activePin.xPct, activePin.yPct)}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onRemovePin(activePin.id)}
                className="text-xs font-bold text-muted hover:text-ink hover:underline"
              >
                Remove
              </button>
              <button
                type="button"
                onClick={() => onSelectPin(null)}
                className="text-xs font-bold text-violet hover:underline"
              >
                Done
              </button>
            </div>
          </div>
          <textarea
            aria-label={`Pin ${activePin.number} note`}
            value={activePin.note}
            onChange={(e) => onUpdatePinNote(activePin.id, e.target.value)}
            placeholder="Write a note about this spot…"
            className="block min-h-14 w-full resize-none rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted focus:border-violet"
          />
          <div className="flex justify-end">
            <Button gold className="min-h-9 px-3 py-1 text-xs" onClick={() => onAskPin(activePin)}>
              Ask Artuvo
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function DesignExportDialog({
  project,
  canvases,
  activeId,
  selectedIds,
  initialScope,
  targetCanvasId,
  close,
}: {
  project: Project
  canvases: DesignCanvas[]
  activeId: string
  selectedIds: string[]
  initialScope?: 'selected' | 'current' | 'canvases' | 'project'
  targetCanvasId?: string | null
  close: () => void
}) {
  const active = canvases.find((canvas) => canvas.id === (targetCanvasId || activeId)) || canvases[0]
  const [scope, setScope] = useState<string>(initialScope || (selectedIds.length && active.id === activeId ? 'selected' : 'current'))
  const [elementIds, setElementIds] = useState<string[]>(
    selectedIds.length && active.id === activeId ? selectedIds : active.nodes.map((item) => item.id),
  )
  const [canvasIds, setCanvasIds] = useState<string[]>([active.id])
  const [format, setFormat] = useState('png')
  const included =
    scope === 'selected'
      ? [{ canvas: active, nodes: active.nodes.filter((item) => elementIds.includes(item.id)) }]
      : scope === 'current'
        ? [{ canvas: active, nodes: active.nodes }]
        : scope === 'canvases'
          ? canvases.filter((canvas) => canvasIds.includes(canvas.id)).map((canvas) => ({ canvas, nodes: canvas.nodes }))
          : canvases.map((canvas) => ({ canvas, nodes: canvas.nodes }))
  const count = included.reduce((sum, item) => sum + item.nodes.length, 0)
  const toggle = (list: string[], id: string, set: (next: string[]) => void) =>
    set(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])
  const escape = escapeSvgText
  const sanitizeFileBase = sanitizeExportFileBase
  const triggerDownload = triggerFileDownload
  function exportData() {
    const groupsToExport =
      scope === 'selected' || scope === 'current'
        ? [{ canvas: active, nodes: included[0]?.nodes || [] }]
        : included
    groupsToExport.forEach(({ canvas, nodes }, index) => {
      const payload = {
        project: project.title,
        canvas: canvas.name,
        scope,
        exportedAt: new Date().toISOString(),
        notes: canvas.notes,
        myDirection: canvas.myDirection,
        fixChecklist: canvas.fixChecklist,
        nodes,
        groups: canvas.groups.filter((group) => group.nodeIds.some((id) => nodes.some((node) => node.id === id))),
      }
      const blob = new Blob([JSON.stringify(payload, (key, value) => (key === 'url' ? undefined : value), 2)], {
        type: 'application/json',
      })
      const filename = `${sanitizeFileBase(canvas.name)}.json`
      if (index === 0) triggerDownload(blob, filename)
      else window.setTimeout(() => triggerDownload(blob, filename), index * 180)
    })
  }
  function renderCanvasImage(canvasName: string, nodes: BoardItem[], kind: 'png' | 'jpeg', delayMs = 0) {
    if (!nodes.length) return
    const minY = Math.min(0, ...nodes.map((item) => item.y))
    const maxY = Math.max(220, ...nodes.map((item) => item.y + item.h))
    const minX = Math.min(...nodes.map((item) => item.x))
    const maxX = Math.max(...nodes.map((item) => item.x + item.w))
    const width = Math.max(320, maxX - minX + 48)
    const height = Math.max(240, maxY - minY + 48)
    const cards = nodes
      .map((item) => {
        const colors = item.colors?.slice(0, 6) || []
        const step = colors.length ? Math.min(50, Math.floor((item.w - 32) / colors.length)) : 0
        const swatchW = Math.max(24, step - 6)
        const swatchSvg = colors
          .map(
            (color, i) =>
              `<rect x="${16 + i * step}" y="66" width="${swatchW}" height="24" rx="5" fill="${color}" stroke="#e9dfe9"/><text x="${16 + i * step}" y="102" font-family="monospace" font-size="8" fill="#534d62">${escape(color.toUpperCase())}</text>`,
          )
          .join('')
        const stickyFill = STICKY_COLORS[normalizeStickyColor(item.color)].lightBg
        return `<g transform="translate(${item.x - minX + 24} ${item.y - minY + 24})"><rect width="${item.w}" height="${item.h}" rx="16" fill="${item.type === 'Sticky' ? stickyFill : '#fffdfb'}" stroke="#7651A8" stroke-width="2"/><text x="16" y="28" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="#21103D">${escape(item.title)}</text><text x="16" y="50" font-family="Arial,sans-serif" font-size="10" fill="#694291">${escape(canvasName)} · ${escape(normalizeOwnershipSource(item.source))}</text>${swatchSvg}<text x="16" y="${colors.length ? 120 : 76}" font-family="Arial,sans-serif" font-size="11" fill="#534d62">${escape(item.text.slice(0, 90))}</text></g>`
      })
      .join('')
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#FAF7F4"/>${cards}</svg>`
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
          const filename = `${sanitizeFileBase(canvasName)}.${kind === 'jpeg' ? 'jpg' : 'png'}`
          if (delayMs === 0) triggerDownload(blob, filename)
          else window.setTimeout(() => triggerDownload(blob, filename), delayMs)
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
    const tabsToExport = included.filter((item) => item.nodes.length > 0)
    tabsToExport.forEach(({ canvas, nodes }, index) => {
      renderCanvasImage(canvas.name, nodes, kind, index * 180)
    })
  }
  const copyHex = () =>
    navigator.clipboard.writeText([...new Set(included.flatMap((item) => item.nodes.flatMap((node) => node.colors || [])))].join(', '))
  const copyText = () =>
    navigator.clipboard.writeText(
      included
        .flatMap(({ canvas, nodes }) =>
          nodes.map((node) => `${canvas.name} — ${node.title}\n${node.text}\nSource: ${normalizeOwnershipSource(node.source)}`),
        )
        .join('\n\n'),
    )
  return (
    <Modal title="Export your work" close={close}>
      <p className="mb-5 text-sm text-muted">Choose exactly what you want to take with you.</p>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-extrabold">Export scope</legend>
        {[
          ['selected', 'Selected elements'],
          ['current', 'Current tab'],
          ['canvases', 'Selected tabs'],
          ['project', 'All tabs'],
        ].map(([value, label]) => (
          <label
            key={value}
            className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 text-sm font-bold ${scope === value ? 'border-violet bg-soft' : 'border-line'}`}
          >
            <input type="radio" name="scope" value={value} checked={scope === value} onChange={() => setScope(value)} className="size-4 accent-violet" />
            {label}
          </label>
        ))}
      </fieldset>
      {scope === 'selected' && (
        <div className="mt-4 rounded-xl border border-line p-3">
          <div className="flex items-center justify-between">
            <strong className="text-sm">Elements</strong>
            <div>
              <button className={smallButton} onClick={() => setElementIds(active.nodes.map((item) => item.id))}>
                Select all
              </button>
              <button className={smallButton} onClick={() => setElementIds([])}>
                Clear
              </button>
            </div>
          </div>
          {active.groups.map((group) => (
            <label key={group.id} className="mt-2 flex items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                checked={group.nodeIds.every((id) => elementIds.includes(id))}
                onChange={() => {
                  const all = group.nodeIds.every((id) => elementIds.includes(id))
                  setElementIds(
                    all ? elementIds.filter((id) => !group.nodeIds.includes(id)) : [...new Set([...elementIds, ...group.nodeIds])],
                  )
                }}
              />
              Group: {group.name}
            </label>
          ))}
          <div className="mt-2 max-h-36 overflow-y-auto">
            {active.nodes.map((item) => (
              <label key={item.id} className="flex min-h-9 items-center gap-2 text-sm">
                <input type="checkbox" checked={elementIds.includes(item.id)} onChange={() => toggle(elementIds, item.id, setElementIds)} />
                <span className={badge}>{item.type}</span>
                <span className="truncate">{item.title}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {scope === 'canvases' && (
        <div className="mt-4 grid gap-1 rounded-xl border border-line p-3">
          {canvases.map((canvas) => (
            <label key={canvas.id} className="flex min-h-10 items-center gap-2 text-sm font-bold">
              <input type="checkbox" checked={canvasIds.includes(canvas.id)} onChange={() => toggle(canvasIds, canvas.id, setCanvasIds)} />
              {canvas.name}
              <span className="ml-auto text-xs font-normal text-muted">{canvas.nodes.length} elements</span>
            </label>
          ))}
        </div>
      )}
      <div className="mt-5">
        <h3 className="text-sm font-extrabold">Format</h3>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {[
            ['png', 'PNG'],
            ['jpeg', 'JPG'],
            ['json', 'Project data'],
            ['pdf', 'PDF · unavailable'],
            ['zip', 'ZIP · unavailable'],
          ].map(([value, label]) => (
            <button
              key={value}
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
          {scope === 'canvases' || scope === 'project'
            ? `${included.length} canvas${included.length === 1 ? '' : 'es'}`
            : `${count} element${count === 1 ? '' : 's'}`}{' '}
          · {format === 'jpeg' ? 'JPG' : format.toUpperCase()}
        </p>
        <p className="mt-1 line-clamp-2 text-xs text-muted">
          {included.flatMap((item) => item.nodes.map((node) => node.title)).join(' · ') || 'Nothing selected yet'}
        </p>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={copyText}>Copy text</Button>
        {included.some((item) => item.nodes.some((node) => node.colors?.length)) && (
          <Button onClick={copyHex}>Copy HEX codes</Button>
        )}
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

type WProps = {
  project: Project
  update: (project: Project) => void
  navigation: ReactNode
  upload: (files: File[], kind: Kind) => Asset[]
  saveAsset: (asset: Asset, persist?: boolean) => void
  removeAsset?: (id: string) => void
  consentBridge: WorkspaceConsentBridge
}

export function Workspace({ project, update, navigation, upload, saveAsset, removeAsset, consentBridge }: WProps) {
  if (project.kind === 'music') {
    return (
      <MusicWorkspace
        project={project}
        update={update}
        navigation={navigation}
        upload={upload}
        saveAsset={saveAsset}
        removeAsset={removeAsset}
        consentBridge={consentBridge}
      />
    )
  }
  return (
    <CanvasWorkspace
      project={project}
      update={update}
      navigation={navigation}
      upload={upload}
      saveAsset={saveAsset}
      removeAsset={removeAsset}
      consentBridge={consentBridge}
    />
  )
}

function CanvasWorkspace({ project, update: updateProject, navigation, upload, saveAsset, removeAsset, consentBridge }: WProps) {
  const migrated: DesignCanvas = {
    id: 'overview',
    name: 'Overview',
    nodes: project.nodes,
    edges: project.edges,
    groups: [],
    zoom: 1,
    panX: 0,
    panY: 0,
    notes: '',
    decisions: {},
  }
  const canvases = project.designCanvases?.length ? project.designCanvases : [migrated]
  const activeCanvas = canvases.find((canvas) => canvas.id === project.activeCanvasId) || canvases[0]
  const p = {
    ...project,
    nodes: activeCanvas.nodes.map((n) =>
      n.type === 'Type' && n.source === 'AI suggestion' && n.w === 238 && n.h === 178 ? { ...n, w: 340, h: 415 } : n,
    ),
    edges: activeCanvas.edges,
    decisions: Object.keys(activeCanvas.decisions).length ? activeCanvas.decisions : project.decisions,
  }

  const allProjectAssetsMap = new Map<string, Asset>()
  for (const f of p.original.files) allProjectAssetsMap.set(f.id, f)
  for (const n of p.nodes) if (n.asset) allProjectAssetsMap.set(n.asset.id, n.asset)
  const allProjectAssets = [...allProjectAssetsMap.values()]
  const brandKitAssets = allProjectAssets.filter(isBrandKitAsset)

  const hasNotes = Boolean(activeCanvas.notes.trim())
  const hasDirection = Boolean(activeCanvas.myDirection?.trim())
  const hasBrief = Boolean(p.original.text.trim() || Object.values(p.prefs).some((v) => v?.trim()))
  const hasChecklist = Boolean(activeCanvas.fixChecklist?.length)
  const hasBrandKit = brandKitAssets.length > 0
  const hasAnyRightContent = hasNotes || hasDirection || hasBrief || hasChecklist || hasBrandKit

  const [left, setLeft] = useState(() => innerWidth >= 1024)
  const [right, setRight] = useState(() => innerWidth >= 1200 && hasAnyRightContent)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [tool, setTool] = useState<'pointer' | 'hand'>('pointer')
  const [zoom, setZoom] = useState(activeCanvas.zoom || 1)
  const [follow, setFollow] = useState('')
  const [sending, setSending] = useState(false)
  const [aiError, setAiError] = useState('')
  const [failedSend, setFailedSend] = useState<{ text: string; selectedIds?: string[]; nodes?: BoardItem[] } | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [status, setStatus] = useState('')
  const [canUndoStatus, setCanUndoStatus] = useState(false)
  const [renamingNodeId, setRenamingNodeId] = useState<string | null>(null)
  const [renameNodeDraft, setRenameNodeDraft] = useState('')
  const [transfer, setTransfer] = useState<'move' | 'copy' | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [linkComposerOpen, setLinkComposerOpen] = useState(false)
  const [linkUrlInput, setLinkUrlInput] = useState('')
  const [linkLabelInput, setLinkLabelInput] = useState('')
  const [newChecklistText, setNewChecklistText] = useState('')
  const [pinningNodeId, setPinningNodeId] = useState<string | null>(null)
  const [activePin, setActivePin] = useState<{ nodeId: string; pinId: string } | null>(null)
  const [pickingColorsId, setPickingColorsId] = useState<string | null>(null)
  const [optionsMenuOpen, setOptionsMenuOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [exportInitialScope, setExportInitialScope] = useState<'selected' | 'current' | 'canvases' | 'project' | undefined>(undefined)
  const [exportTargetCanvasId, setExportTargetCanvasId] = useState<string | null>(null)
  const [tabMenu, setTabMenu] = useState<CanvasTabMenuState | null>(null)
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null)
  const [renameTabDraft, setRenameTabDraft] = useState('')
  const [confirmDeleteCanvasId, setConfirmDeleteCanvasId] = useState<string | null>(null)
  const [askingStickyId, setAskingStickyId] = useState<string | null>(null)
  const [askedStickyIds, setAskedStickyIds] = useState<Record<string, boolean>>({})
  const [selectionBarPos, setSelectionBarPos] = useState<{ top: number; left: number } | null>(null)
  const [past, setPast] = useState<Project[]>([])
  const [future, setFuture] = useState<Project[]>([])
  const [moving, setMoving] = useState<{ id: string; x: number; y: number; w: number; h: number } | null>(null)
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const motion = useRef<{
    id: string
    mode: 'move' | 'resize' | 'pan'
    type?: string
    x: number
    y: number
    nx: number
    ny: number
    nw: number
    nh: number
    last?: typeof moving
  } | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const canvasStageRef = useRef<HTMLDivElement>(null)
  const selectionBarRef = useRef<HTMLDivElement>(null)
  const chat = useRef<HTMLDivElement>(null)
  const thinkingRef = useRef<HTMLDivElement>(null)
  const manageDataRef = useRef<HTMLDivElement>(null)
  const directionCardsRef = useRef<HTMLDivElement>(null)
  const optionsMenuRef = useRef<HTMLDivElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const followInputRef = useRef<HTMLTextAreaElement>(null)
  const pendingBotScrollId = useRef<string | null>(null)
  const seededInitial = useRef<string | null>(null)
  const inFlight = useRef(false)
  const activeProjectRef = useRef(project.id)
  const latestProjectRef = useRef(p)
  latestProjectRef.current = p

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(target)) setOptionsMenuOpen(false)
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) setMoreMenuOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOptionsMenuOpen(false)
        setMoreMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  useEffect(() => {
    activeProjectRef.current = project.id
    pendingBotScrollId.current = null
    setAiError('')
    setFailedSend(null)
    setAskingStickyId(null)
    setAskedStickyIds({})
    return () => {
      activeProjectRef.current = ''
      pendingBotScrollId.current = null
    }
  }, [project.id])
  useEffect(() => {
    if (!sending || !left) return
    const frame = requestAnimationFrame(() => scrollChatToRevealElement(chat.current, thinkingRef.current))
    return () => cancelAnimationFrame(frame)
  }, [sending, left])
  useEffect(() => {
    if (!consentBridge.manageDataOpen) return
    setLeft(true)
    if (innerWidth < 1024) setRight(false)
    const frame = requestAnimationFrame(() => scrollChatToRevealElement(chat.current, manageDataRef.current))
    return () => cancelAnimationFrame(frame)
  }, [consentBridge.manageDataOpen])
  useEffect(() => {
    const id = pendingBotScrollId.current
    if (!id) return
    pendingBotScrollId.current = null
    const frame = requestAnimationFrame(() => scrollChatToMessageTop(chat.current, id))
    return () => cancelAnimationFrame(frame)
  }, [p.messages])

  useLayoutEffect(() => {
    if (selectedIds.length === 0) {
      setSelectionBarPos(null)
      return
    }
    const updatePosition = () => {
      const stage = canvasStageRef.current
      const vp = viewport.current
      const bar = selectionBarRef.current
      if (!stage || !vp || !bar) return
      const stageRect = stage.getBoundingClientRect()
      const barRect = bar.getBoundingClientRect()
      const barW = barRect.width || 240
      const barH = barRect.height || 44

      let minX = Infinity
      let minY = Infinity
      let maxX = -Infinity
      let maxY = -Infinity
      let found = 0

      for (const id of selectedIds) {
        const el = vp.querySelector(`[data-node-id="${id.replace(/"/g, '\\"')}"]`) as HTMLElement | null
        if (!el) continue
        const r = el.getBoundingClientRect()
        minX = Math.min(minX, r.left - stageRect.left)
        minY = Math.min(minY, r.top - stageRect.top)
        maxX = Math.max(maxX, r.right - stageRect.left)
        maxY = Math.max(maxY, r.bottom - stageRect.top)
        found++
      }

      if (!found) {
        setSelectionBarPos(null)
        return
      }

      const gap = 8
      const hasRoomAbove = minY >= barH + gap
      const rawTop = hasRoomAbove ? minY - barH - gap : maxY + gap
      const clampedTop = Math.max(8, Math.min(Math.max(8, stageRect.height - barH - 8), rawTop))
      const centerX = (minX + maxX) / 2
      const clampedLeft = Math.max(8, Math.min(Math.max(8, stageRect.width - barW - 8), centerX - barW / 2))

      setSelectionBarPos((prev) =>
        prev && Math.abs(prev.top - clampedTop) < 0.5 && Math.abs(prev.left - clampedLeft) < 0.5
          ? prev
          : { top: clampedTop, left: clampedLeft },
      )
    }

    updatePosition()
    const vp = viewport.current
    vp?.addEventListener('scroll', updatePosition, { passive: true })
    window.addEventListener('resize', updatePosition)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePosition) : null
    if (ro && canvasStageRef.current) ro.observe(canvasStageRef.current)
    if (ro && selectionBarRef.current) ro.observe(selectionBarRef.current)
    return () => {
      vp?.removeEventListener('scroll', updatePosition)
      window.removeEventListener('resize', updatePosition)
      ro?.disconnect()
    }
  }, [selectedIds, p.nodes, moving, zoom, left, right, activeCanvas.id])

  const routedBot = routeAssistant(p)
  const selected = selectedIds.at(-1) || null
  const setSelected = (id: string | null) => setSelectedIds(id ? [id] : [])
  const typeSuggestion = p.nodes.find((n) => n.type === 'Type')
  const showDirectionIdeas = p.decisions['options:directions'] === 'shown'
  const visibleDirectionIdeas = showDirectionIdeas
    ? directions.design.filter((d) => p.decisions[`dir:dismissed:${d.title}`] !== 'yes')
    : []
  const savedDirections = directions.design
    .filter((d) => p.decisions[d.title] === 'saved' || p.nodes.some((n) => n.title === d.title))
    .map((d) => d.title)
  const boardW = Math.max(590, ...p.nodes.map((n) => n.x + n.w + 45), moving ? moving.x + moving.w + 45 : 0)
  const boardH = Math.max(540, ...p.nodes.map((n) => n.y + n.h + 65), moving ? moving.y + moving.h + 60 : 0)

  const syncCanvas = (next: Project, canvasPatch: Partial<DesignCanvas> = {}): DesignCanvas => ({
    ...activeCanvas,
    ...canvasPatch,
    nodes: next.nodes,
    edges: next.edges,
    groups: activeCanvas.groups
      .filter((group) => group.nodeIds.some((id) => next.nodes.some((node) => node.id === id)))
      .map((group) => ({ ...group, nodeIds: group.nodeIds.filter((id) => next.nodes.some((node) => node.id === id)) })),
    zoom,
    panX: viewport.current?.scrollLeft || activeCanvas.panX,
    panY: viewport.current?.scrollTop || activeCanvas.panY,
    decisions: next.decisions,
  })

  const update = (next: Project, canvasPatch: Partial<DesignCanvas> = {}) =>
    updateProject({
      ...next,
      designCanvases: canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(next, canvasPatch) : canvas)),
      activeCanvasId: activeCanvas.id,
    })

  const updateCanvasMeta = (canvasPatch: Partial<DesignCanvas>, event?: string) => {
    const current = syncCanvas(p, canvasPatch)
    updateProject({
      ...p,
      designCanvases: canvases.map((canvas) => (canvas.id === activeCanvas.id ? current : canvas)),
      activeCanvasId: activeCanvas.id,
      updated: Date.now(),
      history: event ? [...p.history, event] : p.history,
    })
  }

  const commit = (next: Partial<Project>, event?: string) => {
    setPast((old) => [...old.slice(-39), p])
    setFuture([])
    update({ ...p, ...next, updated: Date.now(), history: event ? [...p.history, event] : p.history })
  }

  useEffect(() => {
    if (activeCanvas.zoom === zoom) return
    const timer = window.setTimeout(() => {
      const current = { ...syncCanvas(p), zoom }
      updateProject({
        ...project,
        designCanvases: canvases.map((canvas) => (canvas.id === activeCanvas.id ? current : canvas)),
        activeCanvasId: activeCanvas.id,
        updated: Date.now(),
      })
    }, 250)
    return () => clearTimeout(timer)
  }, [zoom, activeCanvas.id])

  function saveCanvases(nextCanvases: DesignCanvas[], activeId: string, event: string) {
    const nextActive = nextCanvases.find((canvas) => canvas.id === activeId) || nextCanvases[0]
    updateProject({
      ...project,
      designCanvases: nextCanvases,
      activeCanvasId: nextActive.id,
      nodes: nextActive.nodes,
      edges: nextActive.edges,
      updated: Date.now(),
      history: [...project.history, event],
    })
  }

  function switchCanvas(id: string) {
    setTabMenu(null)
    if (id === activeCanvas.id) return
    const saved = canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(p) : canvas))
    const target = saved.find((canvas) => canvas.id === id)
    if (!target) return
    saveCanvases(saved, id, `Opened canvas: ${target.name}`)
    setSelected(null)
    setPinningNodeId(null)
    setActivePin(null)
    setRenamingNodeId(null)
    setNewChecklistText('')
    setZoom(target.zoom || 1)
    requestAnimationFrame(() => viewport.current?.scrollTo(target.panX, target.panY))
  }

  function nextCanvasName() {
    return getNextCanvasName(canvases)
  }

  function addCanvas() {
    setTabMenu(null)
    const saved = canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(p) : canvas))
    const created: DesignCanvas = {
      id: uid(),
      name: nextCanvasName(),
      nodes: [],
      edges: [],
      groups: [],
      zoom: 1,
      panX: 0,
      panY: 0,
      notes: '',
      decisions: {},
    }
    saveCanvases([...saved, created], created.id, `Created canvas: ${created.name}`)
    setSelected(null)
    setPinningNodeId(null)
    setActivePin(null)
    setRenamingNodeId(null)
    setNewChecklistText('')
    setZoom(1)
    requestAnimationFrame(() => viewport.current?.scrollTo(0, 0))
  }

  function commitTabRename(canvasId: string, rawName: string) {
    setRenamingTabId(null)
    const trimmed = rawName.trim()
    const saved = canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(p) : canvas))
    const target = saved.find((canvas) => canvas.id === canvasId)
    if (!target || !trimmed || trimmed === target.name) return
    const nextCanvases = saved.map((canvas) => (canvas.id === canvasId ? { ...canvas, name: trimmed } : canvas))
    saveCanvases(nextCanvases, activeCanvas.id, `Renamed canvas “${target.name}” to “${trimmed}”`)
  }

  function duplicateCanvas(canvasId: string) {
    const saved = canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(p) : canvas))
    const sourceIndex = saved.findIndex((canvas) => canvas.id === canvasId)
    if (sourceIndex === -1) return
    const source = saved[sourceIndex]
    const idMap = new Map(source.nodes.map((item) => [item.id, uid()]))
    const clonedNodes = source.nodes.map((item) => ({
      ...item,
      id: idMap.get(item.id)!,
      pins: item.pins?.map((pin) => ({ ...pin, id: uid() })),
    }))
    const clonedEdges = source.edges
      .map(([a, b]) => [idMap.get(a), idMap.get(b)] as [string | undefined, string | undefined])
      .filter((edge): edge is [string, string] => Boolean(edge[0] && edge[1]))
    const clonedGroups = source.groups.map((group) => ({
      ...group,
      id: uid(),
      nodeIds: group.nodeIds.map((id) => idMap.get(id)!).filter(Boolean),
    }))
    const copyName = getDuplicateCanvasName(saved, source.name)
    const duplicated: DesignCanvas = {
      ...source,
      id: uid(),
      name: copyName,
      nodes: clonedNodes,
      edges: clonedEdges,
      groups: clonedGroups,
      fixChecklist: source.fixChecklist?.map((item) => ({ ...item, id: uid() })),
      decisions: { ...source.decisions },
    }
    const nextCanvases = [...saved.slice(0, sourceIndex + 1), duplicated, ...saved.slice(sourceIndex + 1)]
    saveCanvases(nextCanvases, duplicated.id, `Duplicated canvas: ${source.name}`)
    setSelected(null)
    setPinningNodeId(null)
    setActivePin(null)
    setRenamingNodeId(null)
    setNewChecklistText('')
    setZoom(duplicated.zoom || 1)
    requestAnimationFrame(() => viewport.current?.scrollTo(duplicated.panX, duplicated.panY))
  }

  function deleteCanvas(canvasId: string) {
    if (canvases.length <= 1) return
    const saved = canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(p) : canvas))
    const targetIndex = saved.findIndex((canvas) => canvas.id === canvasId)
    if (targetIndex === -1) return
    const target = saved[targetIndex]
    const remaining = saved.filter((canvas) => canvas.id !== canvasId)
    const nextActive =
      activeCanvas.id === canvasId
        ? remaining[Math.max(0, targetIndex - 1)] || remaining[0]
        : remaining.find((canvas) => canvas.id === activeCanvas.id) || remaining[0]
    saveCanvases(remaining, nextActive.id, `Deleted canvas: ${target.name}`)
    if (activeCanvas.id === canvasId) {
      setSelected(null)
      setPinningNodeId(null)
      setActivePin(null)
      setRenamingNodeId(null)
      setNewChecklistText('')
      setZoom(nextActive.zoom || 1)
      requestAnimationFrame(() => viewport.current?.scrollTo(nextActive.panX, nextActive.panY))
    }
    setCanUndoStatus(false)
    setStatus(`Deleted “${target.name}”.`)
  }

  function openExportDialog(presetScope?: 'selected' | 'current' | 'canvases' | 'project', targetCanvasId?: string) {
    setExportInitialScope(presetScope)
    setExportTargetCanvasId(targetCanvasId || null)
    setExportOpen(true)
  }

  function commitGroups(groups: CanvasGroup[], event: string) {
    setPast((old) => [...old.slice(-39), p])
    setFuture([])
    const current = { ...syncCanvas(p), groups }
    updateProject({
      ...p,
      designCanvases: canvases.map((canvas) => (canvas.id === activeCanvas.id ? current : canvas)),
      activeCanvasId: activeCanvas.id,
      updated: Date.now(),
      history: [...p.history, event],
    })
  }

  function groupSelection() {
    if (selectedIds.length < 2) return
    const name = window.prompt('Name this group', 'New group')?.trim()
    if (!name) return
    const groups = activeCanvas.groups.map((group) => ({
      ...group,
      nodeIds: group.nodeIds.filter((id) => !selectedIds.includes(id)),
    }))
    commitGroups([...groups, { id: uid(), name, nodeIds: [...selectedIds] }], `Grouped ${selectedIds.length} elements as ${name}`)
  }

  function duplicateSelection() {
    if (!selectedIds.length) return
    const ids = new Map(selectedIds.map((id) => [id, uid()])),
      copies = p.nodes
        .filter((item) => selectedIds.includes(item.id))
        .map((item) => ({
          ...item,
          id: ids.get(item.id)!,
          x: item.x + 28,
          y: item.y + 28,
          title: item.title.trim() ? `${item.title.trim()} copy` : item.type === 'Sticky' ? '' : 'Copy',
        }))
    commit({ nodes: [...p.nodes, ...copies] }, `Duplicated ${copies.length} element${copies.length === 1 ? '' : 's'}`)
    setSelectedIds(copies.map((item) => item.id))
  }

  function transferSelection(targetId: string, mode: 'move' | 'copy') {
    const target = canvases.find((canvas) => canvas.id === targetId)
    if (!target || !selectedIds.length) return
    const ids = new Map(selectedIds.map((id) => [id, mode === 'copy' ? uid() : id])),
      items = p.nodes
        .filter((item) => selectedIds.includes(item.id))
        .map((item) => ({ ...item, id: ids.get(item.id)!, x: item.x + 24, y: item.y + 24 }))
    const transferredEdges = p.edges
      .filter(([a, b]) => selectedIds.includes(a) && selectedIds.includes(b))
      .map(([a, b]) => [ids.get(a)!, ids.get(b)!] as [string, string])
    const relatedGroups = activeCanvas.groups
      .filter((group) => group.nodeIds.every((id) => selectedIds.includes(id)))
      .map((group) => ({ ...group, id: uid(), nodeIds: group.nodeIds.map((id) => ids.get(id)!).filter(Boolean) }))
    const current = {
      ...syncCanvas(p),
      nodes: mode === 'move' ? p.nodes.filter((item) => !selectedIds.includes(item.id)) : p.nodes,
      edges: mode === 'move' ? p.edges.filter((edge) => !edge.some((id) => selectedIds.includes(id))) : p.edges,
      groups:
        mode === 'move'
          ? activeCanvas.groups.filter((group) => !group.nodeIds.every((id) => selectedIds.includes(id)))
          : activeCanvas.groups,
    }
    const next = canvases.map((canvas) =>
      canvas.id === activeCanvas.id
        ? current
        : canvas.id === targetId
          ? {
              ...canvas,
              nodes: [...canvas.nodes, ...items],
              edges: [...canvas.edges, ...transferredEdges],
              groups: [...canvas.groups, ...relatedGroups],
            }
          : canvas,
    )
    saveCanvases(
      next,
      activeCanvas.id,
      `${mode === 'copy' ? 'Copied' : 'Moved'} ${items.length} element${items.length === 1 ? '' : 's'} to ${target.name}`,
    )
    if (mode === 'move') setSelected(null)
    setTransfer(null)
  }

  function revealNode(item: BoardItem) {
    setSelected(item.id)
    setTool('pointer')
    if (innerWidth < 1024) {
      setLeft(false)
      setRight(false)
    }
    requestAnimationFrame(() => {
      viewport.current?.scrollTo({ left: Math.max(0, item.x * zoom - 12), top: Math.max(0, item.y * zoom - 12) })
      document.getElementById(`board-title-${item.id}`)?.focus({ preventScroll: true })
    })
  }

  const revealType = revealNode

  function openDirectionIdeas() {
    setOptionsMenuOpen(false)
    const nextDecisions: Record<string, string> = { ...p.decisions, 'options:directions': 'shown' }
    for (const d of directions.design) {
      delete nextDecisions[`dir:dismissed:${d.title}`]
    }
    commit({ decisions: nextDecisions }, 'Opened direction ideas')
    setLeft(true)
    requestAnimationFrame(() => scrollChatToRevealElement(chat.current, directionCardsRef.current))
  }

  function addDirectionToCanvas(d: Direction) {
    const existing = p.nodes.find((item) => item.type === 'Direction' && item.title === d.title)
    if (existing) {
      revealNode(existing)
      setStatus(`${d.title} is already on your canvas.`)
      return
    }
    const newNode = node(d.title, d.text, 'Direction', 'AI suggestion', p.nodes.length, {
      w: 288,
      h: 312,
      colors: d.colors,
    })
    commit(
      {
        nodes: [...p.nodes, newNode],
        decisions: { ...p.decisions, [d.title]: 'saved' },
      },
      `Added direction idea: ${d.title}`,
    )
    setSelected(newNode.id)
    setStatus(`${d.title} added to canvas.`)
  }

  function refineDirection(d: Direction) {
    setLeft(true)
    setFollow(`How could I mix "${d.title}" with my idea? `)
    requestAnimationFrame(() => followInputRef.current?.focus())
  }

  function mixSuggestionIdea(title: string) {
    setLeft(true)
    setFollow(`How could I mix "${title}" with my idea? `)
    requestAnimationFrame(() => followInputRef.current?.focus())
  }

  function dismissDirectionIdea(d: Direction) {
    const nextDecisions: Record<string, string> = { ...p.decisions, [`dir:dismissed:${d.title}`]: 'yes' }
    const remaining = directions.design.filter((item) => nextDecisions[`dir:dismissed:${item.title}`] !== 'yes')
    if (remaining.length === 0) {
      delete nextDecisions['options:directions']
    }
    commit({ decisions: nextDecisions }, `Dismissed direction idea: ${d.title}`)
  }

  function addColourPaletteIdeasCard() {
    setOptionsMenuOpen(false)
    const existing = p.nodes.find((item) => item.title === 'Colour palette ideas')
    if (existing) {
      revealNode(existing)
      setStatus('Colour palette ideas is already on your canvas.')
      return
    }
    const palettes = directions.design
      .filter((d) => d.colors && d.colors.length > 0)
      .map((d) => ({ title: d.title, colors: d.colors! }))
    const newNode = node('Colour palette ideas', '', 'Moodboards', 'AI suggestion', p.nodes.length, {
      w: 320,
      h: 452,
      colors: palettes.flatMap((pal) => pal.colors),
      palettes,
    })
    commit({ nodes: [...p.nodes, newNode] }, 'Added Colour palette ideas to canvas')
    revealNode(newNode)
    setCanUndoStatus(false)
    setStatus('Colour palette ideas added to canvas.')
  }

  function addTypographyIdeasCard() {
    setOptionsMenuOpen(false)
    if (typeSuggestion) {
      revealType(typeSuggestion)
      setStatus('Typography exploration is already on your canvas.')
      return
    }
    const newNode = node('Typography exploration', '', 'Type', 'AI suggestion', p.nodes.length, {
      w: 340,
      h: 415,
    })
    commit({ nodes: [...p.nodes, newNode] }, 'Added Typography exploration to canvas')
    revealType(newNode)
    setCanUndoStatus(false)
    setStatus('Typography exploration added to canvas.')
  }

  function keepAiCard(n: BoardItem) {
    const nextDecisions = directions.design.some((d) => d.title === n.title)
      ? { ...p.decisions, [n.title]: 'saved' }
      : p.decisions
    commit(
      {
        nodes: p.nodes.map((item) => (item.id === n.id ? { ...item, source: 'Your work' } : item)),
        decisions: nextDecisions,
      },
      `Kept ${n.title} as your work`,
    )
    setCanUndoStatus(false)
    setStatus(`${n.title} kept as your work.`)
  }

  function dismissAiCard(n: BoardItem) {
    const nextDecisions = { ...p.decisions }
    if (directions.design.some((d) => d.title === n.title)) {
      nextDecisions[n.title] = 'dismissed'
    }
    commit(
      {
        nodes: p.nodes.filter((item) => item.id !== n.id),
        edges: p.edges.filter((edge) => !edge.includes(n.id)),
        decisions: nextDecisions,
      },
      `Dismissed ${n.title}`,
    )
    setSelectedIds((old) => old.filter((id) => id !== n.id))
    setCanUndoStatus(true)
    setStatus(`Dismissed ${n.title}.`)
  }

  const undo = () => {
    const a = past.at(-1)
    if (a) {
      setPast(past.slice(0, -1))
      setFuture([p, ...future])
      updateProject(a)
      setCanUndoStatus(false)
      setStatus('Undid last change.')
    }
  }
  const redo = () => {
    const a = future[0]
    if (a) {
      setFuture(future.slice(1))
      setPast([...past, p])
      updateProject(a)
      setCanUndoStatus(false)
    }
  }
  const patchNode = (id: string, patch: Partial<BoardItem>, event?: string) =>
    commit({ nodes: p.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }, event)

  function commitNodeTitle(n: BoardItem, rawTitle: string) {
    setRenamingNodeId(null)
    const trimmed = rawTitle.trim()
    if (!trimmed || trimmed === n.title) return
    const wasAi = normalizeOwnershipSource(n.source) === 'AI suggestion'
    const nextSource = wasAi ? 'Your work' : normalizeOwnershipSource(n.source)
    patchNode(
      n.id,
      { title: trimmed, source: nextSource },
      wasAi ? `Made AI suggestion your own: ${trimmed}` : `Renamed ${n.title} to ${trimmed}`,
    )
    if (wasAi) {
      setCanUndoStatus(false)
      setStatus(`Made “${trimmed}” your own.`)
    }
  }

  const remove = () => {
    if (selectedIds.length) {
      commit(
        {
          nodes: p.nodes.filter((n) => !selectedIds.includes(n.id)),
          edges: p.edges.filter((e) => !e.some((id) => selectedIds.includes(id))),
        },
        `Removed ${selectedIds.length} canvas element${selectedIds.length === 1 ? '' : 's'}`,
      )
      setSelected(null)
    }
  }

  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable],dialog')) return
      if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
        e.preventDefault()
        if (e.shiftKey || e.key.toLowerCase() === 'y') redo()
        else undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSelectedIds(p.nodes.map((item) => item.id))
      }
      if (e.key === 'Delete' && selectedIds.length) remove()
      if (e.key === 'Escape') {
        setPinningNodeId(null)
        setLinkComposerOpen(false)
        setTool('pointer')
        setSelected(null)
      }
    }
    window.addEventListener('keydown', listener)
    return () => window.removeEventListener('keydown', listener)
  })

  function fit() {
    const el = viewport.current
    if (el) {
      setZoom(Math.min(1, Math.max(0.35, Math.min((el.clientWidth - 20) / boardW, (el.clientHeight - 55) / boardH))))
      el.scrollTo(0, 0)
    }
  }

  function choose(id: string, additive = false) {
    if (additive) setSelectedIds((old) => (old.includes(id) ? old.filter((item) => item !== id) : [...old, id]))
    else if (!selectedIds.includes(id) || selectedIds.length === 1) setSelected(id)
  }

  function begin(e: ReactPointerEvent, mode: 'move' | 'resize' | 'pan', item?: BoardItem) {
    if (e.button !== 0) return
    if (mode === 'pan' && (!viewport.current || tool !== 'hand')) return
    if (item) {
      choose(item.id, e.shiftKey)
      if (tool === 'hand') return
    }
    e.stopPropagation()
    e.currentTarget.setPointerCapture(e.pointerId)
    motion.current = {
      id: item?.id || '',
      mode,
      type: item?.type,
      x: e.clientX,
      y: e.clientY,
      nx: item?.x || viewport.current?.scrollLeft || 0,
      ny: item?.y || viewport.current?.scrollTop || 0,
      nw: item?.w || 0,
      nh: item?.h || 0,
    }
  }

  function move(e: ReactPointerEvent) {
    if (marquee && viewport.current) {
      const box = viewport.current.getBoundingClientRect()
      setMarquee({
        ...marquee,
        x1: (e.clientX - box.left + viewport.current.scrollLeft) / zoom,
        y1: (e.clientY - box.top + viewport.current.scrollTop) / zoom,
      })
      return
    }
    const m = motion.current
    if (!m) return
    if (m.mode === 'pan') {
      viewport.current?.scrollTo(m.nx - (e.clientX - m.x), m.ny - (e.clientY - m.y))
      return
    }
    const x = (e.clientX - m.x) / zoom,
      y = (e.clientY - m.y) / zoom
    if (!m.last && Math.abs(x) + Math.abs(y) < 3) return
    const minW = m.type === 'Sticky' ? 220 : 170
    const minH = m.type === 'Sticky' ? 220 : 136
    const next = {
      id: m.id,
      x: m.mode === 'move' ? Math.max(4, m.nx + x) : m.nx,
      y: m.mode === 'move' ? Math.max(4, m.ny + y) : m.ny,
      w: m.mode === 'resize' ? Math.max(minW, m.nw + x) : m.nw,
      h: m.mode === 'resize' ? Math.max(minH, m.nh + y) : m.nh,
    }
    m.last = next
    setMoving(next)
  }

  function finish(cancel = false) {
    if (marquee) {
      if (!cancel) {
        const left = Math.min(marquee.x0, marquee.x1),
          top = Math.min(marquee.y0, marquee.y1),
          right = Math.max(marquee.x0, marquee.x1),
          bottom = Math.max(marquee.y0, marquee.y1)
        setSelectedIds(
          p.nodes
            .filter((item) => item.x < right && item.x + item.w > left && item.y < bottom && item.y + item.h > top)
            .map((item) => item.id),
        )
      }
      setMarquee(null)
      return
    }
    const m = motion.current
    motion.current = null
    setMoving(null)
    if (!cancel && m?.last) {
      const { id, ...patch } = m.last
      if (m.mode === 'move' && selectedIds.length > 1 && selectedIds.includes(id)) {
        const dx = patch.x - m.nx,
          dy = patch.y - m.ny
        commit(
          {
            nodes: p.nodes.map((item) =>
              selectedIds.includes(item.id) ? { ...item, x: Math.max(4, item.x + dx), y: Math.max(4, item.y + dy) } : item,
            ),
          },
          'Moved selected elements together',
        )
      } else {
        patchNode(id, patch, m.mode === 'move' ? 'Repositioned an idea' : 'Resized a canvas element')
      }
    }
  }

  function startMarquee(e: ReactPointerEvent) {
    if (tool !== 'pointer' || !viewport.current) return
    const box = viewport.current.getBoundingClientRect(),
      x = (e.clientX - box.left + viewport.current.scrollLeft) / zoom,
      y = (e.clientY - box.top + viewport.current.scrollTop) / zoom
    e.currentTarget.setPointerCapture(e.pointerId)
    setSelected(null)
    setMarquee({ x0: x, y0: y, x1: x, y1: y })
  }

  function add(type: string) {
    const newNode = node(
      type === 'Sticky' ? '' : type === 'Shape' ? 'New shape' : 'New text',
      '',
      type,
      'Your work',
      p.nodes.length,
      type === 'Sticky' ? { w: 296, h: 224, color: 'gold' } : {},
    )
    const el = viewport.current
    if (el) {
      newNode.x = el.scrollLeft / zoom + 24
      newNode.y = el.scrollTop / zoom + 55
    }
    commit(
      { nodes: [...p.nodes, newNode] },
      type === 'Sticky' ? 'Added sticky note' : `Added ${newNode.title.toLowerCase()}`,
    )
    setSelected(newNode.id)
    setTool('pointer')
  }

  function addLinkCard() {
    const url = linkUrlInput.trim()
    if (!url) return
    const title = linkLabelInput.trim() || 'Reference link'
    const newNode = node(title, url, 'Link', 'External reference', p.nodes.length)
    const el = viewport.current
    if (el) {
      newNode.x = el.scrollLeft / zoom + 24
      newNode.y = el.scrollTop / zoom + 55
    }
    commit({ nodes: [...p.nodes, newNode] }, `Added reference link: ${title}`)
    setSelected(newNode.id)
    setTool('pointer')
    setLinkUrlInput('')
    setLinkLabelInput('')
    setLinkComposerOpen(false)
  }

  function addFiles(files: File[]) {
    if (!files.length) return
    const assets = upload(files, p.kind)
    if (!assets.length) return
    const madeNodes = assets.map((a, i) => {
      const n = assetNode(a, p.nodes.length + i)
      if (['Images', 'Sketches'].includes(a.type)) {
        n.w = 272
        n.h = 264
      }
      return n
    })
    commit({ nodes: [...p.nodes, ...madeNodes] }, 'Added original reference files')
    if (assets.some(isBrandKitAsset)) {
      setRight(true)
    }
    setStatus(`${assets.length} reference${assets.length === 1 ? '' : 's'} added to canvas.`)
  }

  async function handlePickColors(n: BoardItem) {
    if (!n.asset || pickingColorsId) return
    setPickingColorsId(n.id)
    try {
      const colors = await extractPaletteFromAsset(n.asset)
      const paletteNode = node(`Palette: ${n.title}`, '', 'Moodboards', 'Your work', p.nodes.length, {
        x: n.x + n.w + 24,
        y: n.y,
        w: 304,
        h: 218,
        colors,
      })
      commit({ nodes: [...p.nodes, paletteNode] }, `Picked colours from ${n.title}`)
      setSelected(paletteNode.id)
      setStatus(`Extracted ${colors.length} colours from ${n.title}.`)
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to pick colours from this image.')
    } finally {
      setPickingColorsId(null)
    }
  }

  function handlePlacePin(n: BoardItem, xPct: number, yPct: number) {
    const existing = n.pins || []
    const nextNumber = existing.length ? Math.max(...existing.map((pin) => pin.number)) + 1 : 1
    const newPin: ImagePin = { id: uid(), number: nextNumber, xPct, yPct, note: '' }
    patchNode(
      n.id,
      { pins: [...existing, newPin], h: Math.max(n.h, 356) },
      `Pinned comment #${nextNumber} on ${n.title}`,
    )
    setPinningNodeId(null)
    setActivePin({ nodeId: n.id, pinId: newPin.id })
  }

  function handleUpdatePinNote(nodeId: string, pinId: string, note: string) {
    const nextNodes = p.nodes.map((item) =>
      item.id === nodeId
        ? { ...item, pins: (item.pins || []).map((pin) => (pin.id === pinId ? { ...pin, note } : pin)) }
        : item,
    )
    update({ ...p, nodes: nextNodes, updated: Date.now() })
  }

  function handleRemovePin(nodeId: string, pinId: string) {
    const target = p.nodes.find((item) => item.id === nodeId)
    if (!target) return
    const nextPins = (target.pins || []).filter((pin) => pin.id !== pinId)
    patchNode(nodeId, { pins: nextPins }, `Removed pin on ${target.title}`)
    if (activePin?.pinId === pinId) setActivePin(null)
  }

  function handleAskPin(n: BoardItem, pin: ImagePin) {
    const position = describeRoughPosition(pin.xPct, pin.yPct)
    const noteText = pin.note.trim() || 'What do you notice in this area?'
    const message = `Pin #${pin.number} on "${n.title}" (${position}): ${noteText}`
    setLeft(true)
    if (innerWidth < 1024) setRight(false)
    setSelected(n.id)
    void send(message, [n.id])
  }

  function toggleBrandKit(n: BoardItem) {
    if (!n.asset) return
    const nextMark = !isBrandKitAsset(n.asset)
    const updatedAsset: Asset = { ...n.asset, isBrandKit: nextMark }
    patchNode(n.id, { asset: updatedAsset }, `${nextMark ? 'Marked' : 'Unmarked'} ${n.title} as brand kit`)
    saveAsset(updatedAsset, false)
    if (nextMark) setRight(true)
    setStatus(nextMark ? `${n.title} added to Brand kit.` : `${n.title} removed from Brand kit.`)
  }

  function addChecklistItem() {
    const text = newChecklistText.trim()
    if (!text) return
    const current = activeCanvas.fixChecklist || []
    const next: FixChecklistItem[] = [...current, { id: uid(), text, done: false }]
    updateCanvasMeta({ fixChecklist: next }, `Added checklist item: ${text}`)
    setNewChecklistText('')
  }

  function toggleChecklistItem(id: string) {
    const current = activeCanvas.fixChecklist || []
    updateCanvasMeta({
      fixChecklist: current.map((item) => (item.id === id ? { ...item, done: !item.done } : item)),
    })
  }

  function removeChecklistItem(id: string) {
    const current = activeCanvas.fixChecklist || []
    updateCanvasMeta({ fixChecklist: current.filter((item) => item.id !== id) }, 'Removed checklist item')
  }

  async function send(
    text: string,
    overrideSelectedIds?: string[],
    appendUser = true,
    overrideNodes?: BoardItem[],
    overrideMessages?: AiConversationEntry[],
  ) {
    const trimmed = text.trim()
    if (!trimmed || sending || inFlight.current) return
    inFlight.current = true
    const requestProjectId = p.id
    const baseMessages = overrideMessages ?? p.messages
    const baseProject: Project = {
      ...(overrideNodes ? { ...p, nodes: overrideNodes } : p),
      messages: baseMessages,
    }
    const baseCanvas: DesignCanvas = overrideNodes ? { ...activeCanvas, nodes: overrideNodes } : activeCanvas
    const outbound = trimmed
    const withUserMessages = appendUser
      ? [
          ...baseMessages,
          {
            id: uid(),
            role: 'You',
            text: trimmed,
            assistantId: routedBot.assistantId,
            pathway: routedBot.pathway,
            knowledgeBaseId: routedBot.knowledgeBaseId,
            timestamp: Date.now(),
          },
        ]
      : baseMessages
    setSending(true)
    setAiError('')
    setFailedSend(null)
    if (appendUser) setFollow('')
    if (appendUser) {
      commit(
        { ...(overrideNodes ? { nodes: overrideNodes } : {}), messages: withUserMessages },
        `Asked ${routedBot.assistantName}`,
      )
    }
    try {
      const attachments = await collectProjectAttachments(baseProject, baseCanvas)
      const context = buildProjectAiContext(baseProject, {
        activeCanvas: baseCanvas,
        allCanvases: canvases,
        selectedElementIds: overrideSelectedIds ?? selectedIds,
        attachments,
      })
      const reply = await requestAiPartner({ context, userMessage: outbound, attachments })
      if (activeProjectRef.current !== requestProjectId) return
      const botId = uid()
      pendingBotScrollId.current = botId
      const botEntry = {
        id: botId,
        role: reply.assistantName,
        text: reply.reply,
        assistantId: reply.assistantId,
        pathway: reply.pathway,
        knowledgeBaseId: reply.knowledgeBaseId,
        reasoningSummary: reply.reasoningSummary,
        followUpQuestion: reply.followUpQuestion,
        limitationsNote: reply.limitationsNote,
        ...(reply.choices?.length ? { choices: reply.choices } : {}),
        suggestions: reply.suggestions,
        consentRequest: reply.consentRequest,
        timestamp: Date.now(),
      } as ChatMessageEntry
      const latest = latestProjectRef.current
      const latestCanvases = latest.designCanvases?.length ? latest.designCanvases : canvases
      const latestActive = latestCanvases.find((canvas) => canvas.id === latest.activeCanvasId) || latestCanvases[0]
      updateProject({
        ...latest,
        messages: [...withUserMessages, botEntry],
        decisions: { ...latest.decisions, 'ai:initial-seeded': 'yes' },
        designCanvases: latestCanvases.map((canvas) =>
          canvas.id === latestActive.id ? { ...latestActive, nodes: latest.nodes, edges: latest.edges, decisions: latest.decisions } : canvas,
        ),
        activeCanvasId: latestActive.id,
        updated: Date.now(),
        history: [...latest.history, `Received response from ${reply.assistantName}`],
      })
    } catch (error) {
      if (activeProjectRef.current === requestProjectId) {
        const msg =
          error instanceof Error && error.message
            ? error.message
            : 'Unable to reach Design AI right now. Please try again.'
        setAiError(msg)
        setFailedSend({ text: outbound, selectedIds: overrideSelectedIds, nodes: overrideNodes })
      }
    } finally {
      inFlight.current = false
      if (activeProjectRef.current === requestProjectId) {
        setSending(false)
        setAskingStickyId(null)
      }
    }
  }

  useEffect(() => {
    if (p.id.startsWith('sample-') || p.messages.length > 0 || p.decisions['ai:initial-seeded']) return
    const initialPrompt =
      p.original.text.trim() ||
      (p.original.files.length ? `I uploaded ${p.original.files.map((f) => f.name).join(', ')} to explore for this project.` : '')
    if (!initialPrompt || seededInitial.current === p.id) return
    seededInitial.current = p.id
    void send(initialPrompt)
  }, [p.id])

  function patchSuggestionStatus(entryId: string | undefined, suggestionId: string, statusValue: 'accepted' | 'rejected') {
    return p.messages.map((msg) =>
      entryId && msg.id === entryId
        ? { ...msg, suggestions: msg.suggestions?.map((s) => (s.id === suggestionId ? { ...s, status: statusValue } : s)) }
        : msg,
    )
  }

  function applyDesignSuggestion(entryId: string | undefined, suggestion: AiStructuredSuggestion) {
    const nextMessages = patchSuggestionStatus(entryId, suggestion.id, 'accepted')
    if (suggestion.kind === 'typography-suggestion' && suggestion.typography) {
      const pairing = suggestion.typography.pairingId ? typographyPairing(suggestion.typography.pairingId) : undefined
      if (pairing) {
        const newNode = node(suggestion.title, suggestion.typography.usageNote, 'Type preview', 'AI suggestion', p.nodes.length, {
          w: 310,
          h: 218,
          typographyPreview: pairing.id,
        })
        commit(
          { nodes: [...p.nodes, newNode], messages: nextMessages, decisions: { ...p.decisions, [suggestion.title]: 'saved' } },
          `Added ${suggestion.title} to canvas`,
        )
        setSelected(newNode.id)
        setStatus(`${suggestion.title} added to canvas.`)
        return
      }
      const text = `${suggestion.typography.headingFont} + ${suggestion.typography.bodyFont}\n${suggestion.typography.feeling}\n${suggestion.typography.usageNote}`
      const newNode = node(suggestion.title, text, 'Direction', 'AI suggestion', p.nodes.length)
      commit(
        { nodes: [...p.nodes, newNode], messages: nextMessages, decisions: { ...p.decisions, [suggestion.title]: 'saved' } },
        `Added ${suggestion.title} to canvas`,
      )
      setSelected(newNode.id)
      setStatus(`${suggestion.title} added to canvas.`)
      return
    }
    const cardType =
      suggestion.cardType === 'Sticky'
        ? 'Sticky'
        : suggestion.cardType === 'Moodboards' || suggestion.kind === 'color-palette'
          ? 'Moodboards'
          : 'Direction'
    const newNode = node(suggestion.title, suggestion.description, cardType, 'AI suggestion', p.nodes.length, {
      colors: suggestion.colors,
      ...(suggestion.colors?.length
        ? { w: 296, h: 252 }
        : cardType === 'Sticky'
          ? { w: 296, h: 224, color: 'gold' }
          : { h: 178 }),
    })
    commit(
      { nodes: [...p.nodes, newNode], messages: nextMessages, decisions: { ...p.decisions, [suggestion.title]: 'saved' } },
      `Added ${suggestion.title} to canvas`,
    )
    setSelected(newNode.id)
    setStatus(`${suggestion.title} added to canvas.`)
  }

  function dismissDesignSuggestion(entryId: string | undefined, suggestion: AiStructuredSuggestion) {
    commit(
      {
        messages: patchSuggestionStatus(entryId, suggestion.id, 'rejected'),
        decisions: { ...p.decisions, [suggestion.title]: 'dismissed' },
      },
      `Dismissed ${suggestion.title}`,
    )
  }

  function patchChoiceStatus(entryId: string | undefined, choiceIndex: number, statusValue: 'accepted' | 'rejected') {
    return p.messages.map((msg) => {
      if (!entryId || msg.id !== entryId) return msg
      const entry = msg as ChatMessageEntry
      if (!entry.choices) return msg
      return {
        ...entry,
        choices: entry.choices.map((c, idx) => (idx === choiceIndex ? { ...c, status: statusValue } : c)),
      }
    })
  }

  function applyDesignChoice(entryId: string | undefined, choiceIndex: number, choice: StoredChoice) {
    const nextMessages = patchChoiceStatus(entryId, choiceIndex, 'accepted')
    const newNode = node(choice.title, choice.text, 'Direction', 'AI suggestion', p.nodes.length, { h: 178 })
    commit(
      {
        nodes: [...p.nodes, newNode],
        messages: nextMessages,
        decisions: { ...p.decisions, [choice.title]: 'saved' },
      },
      `Added ${choice.title} to canvas`,
    )
    setSelected(newNode.id)
    setStatus(`${choice.title} added to canvas.`)
  }

  function dismissDesignChoice(entryId: string | undefined, choiceIndex: number, choice: StoredChoice) {
    commit(
      {
        messages: patchChoiceStatus(entryId, choiceIndex, 'rejected'),
        decisions: { ...p.decisions, [choice.title]: 'dismissed' },
      },
      `Dismissed ${choice.title}`,
    )
  }

  function handleDesignQuickReply(entryId: string | undefined, text: string) {
    const patchedMessages = p.messages.map((msg) =>
      entryId && msg.id === entryId ? ({ ...msg, quickReplyUsed: true } as ChatMessageEntry) : msg,
    )
    void send(text, undefined, true, undefined, patchedMessages)
  }

  async function handleConsentAction(entryId: string | undefined, actionType: ConsentAction) {
    const entry = p.messages.find((msg) => (entryId ? msg.id === entryId : Boolean(msg.consentRequest)))
    if (!entry?.consentRequest) return
    const assets = [...p.original.files, ...p.nodes.map((n) => n.asset).filter((a): a is Asset => Boolean(a))]
    const result = await executeConsentAction({ assets, consentRequest: entry.consentRequest, action: actionType, saveAsset, removeAsset })
    const nextMessages = p.messages.map((msg) => (msg === entry ? { ...msg, consentRequest: result.nextConsentRequest } : msg))
    update({ ...p, messages: nextMessages, updated: Date.now(), history: [...p.history, result.historyEvent] })
    setStatus(result.statusMessage)
  }

  return (
    <div className="flex h-dvh min-h-[360px] flex-col bg-bg">
      <header className="z-20 flex shrink-0 flex-wrap items-center gap-1 border-b border-line bg-card px-2 py-1.5 sm:gap-2 sm:px-4">
        {navigation}
        <Link to="/dashboard" className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-extrabold">
          <Icon name="back" size={17} />
          <span className="hidden md:inline">Dashboard</span>
          <span className="md:hidden">Back</span>
        </Link>
        <input
          aria-label="Project title"
          key={p.title}
          defaultValue={p.title}
          onBlur={(e) => {
            const title = e.target.value.trim()
            if (title && title !== p.title) commit({ title }, 'Renamed project')
            else e.target.value = p.title
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
          className="min-h-11 min-w-[105px] flex-1 rounded-lg px-2 text-sm font-extrabold lg:text-base"
        />
        <span className="hidden text-sm text-muted xl:inline">
          {consentBridge.hasUnsavedChanges
            ? p.consent?.status === 'temporary'
              ? 'Temporary session'
              : 'Unsaved changes'
            : 'Saved on this browser'}
        </span>
        <IconButton name="undo" label="Undo" disabled={!past.length} onClick={undo} />
        <IconButton name="redo" label="Redo" disabled={!future.length} onClick={redo} />
        <div className="hidden sm:block">
          <Button onClick={() => openExportDialog()}>
            <Icon name="download" size={17} />
            Export
          </Button>
        </div>
        <Menu label="Workspace options">
          <button className={menuItem} onClick={consentBridge.onRequestSave}>
            Save session
          </button>
          <button className={menuItem} onClick={() => setHistoryOpen(true)}>
            Project history
          </button>
          <button className={menuItem} onClick={() => openExportDialog()}>
            Export project
          </button>
        </Menu>
      </header>

      <div className="relative flex min-h-0 flex-1">
        {left && (
          <aside
            aria-label="Creative partner"
            className="absolute inset-y-0 left-0 z-10 flex w-[min(88vw,355px)] shrink-0 flex-col border-r border-line bg-card shadow-xl lg:static lg:w-[26%] lg:min-w-[260px] lg:max-w-[375px] lg:shadow-none"
          >
            <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
              <h2 className="text-sm font-extrabold">AI Creative Partner · Design AI</h2>
              <IconButton name="panel" label="Collapse creative partner" onClick={() => setLeft(false)} />
            </div>
            <div ref={chat} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3.5">
              <div className="rounded-xl bg-soft p-3">
                <span className={sourceBadgeClass('Your original work')}>Your original work</span>
                <p className="mt-1 text-sm break-words">{p.original.text || 'Started with creative references.'}</p>
                {p.original.files.length > 0 && (
                  <div className="mt-2">
                    <Chips files={p.original.files} />
                  </div>
                )}
              </div>

              {p.messages.map((rawMessage, i) => {
                const m = rawMessage as ChatMessageEntry
                const isUser = m.role === 'You'
                const distinctLimitation = !isUser ? getDistinctLimitationsNote(m.limitationsNote, m.text) : null
                const showFollowUp =
                  !isUser &&
                  Boolean(m.followUpQuestion) &&
                  !isRefusalLegalHealthOrSafetyReply(m.text) &&
                  !isQuestionAlreadyInReply(m.followUpQuestion || '', m.text)
                const visibleChoices = !isUser ? filterDisplayChoices(m.choices, m.text) : []
                const indexedChoices = (m.choices || []).map((choice, idx) => ({ choice, idx }))
                const visibleChoiceSet = new Set(visibleChoices)
                const optionChoices = indexedChoices.filter(
                  ({ choice }) => visibleChoiceSet.has(choice) && choice.type !== 'quick-reply',
                )
                const quickReplyChoices = indexedChoices.filter(
                  ({ choice }) => visibleChoiceSet.has(choice) && choice.type === 'quick-reply',
                )

                return (
                  <div key={m.id || i} data-message-id={m.id} className={`space-y-2 rounded-xl p-3 ${isUser ? 'bg-soft' : 'border border-line'}`}>
                    {isUser && <span className={badge}>{m.role}</span>}
                    {isUser ? (
                      <p className="text-sm break-words whitespace-pre-wrap">{m.text}</p>
                    ) : (
                      <ChatReplyMarkdown text={m.text} />
                    )}
                    {distinctLimitation && <p className="text-[11px] leading-snug text-muted">{distinctLimitation}</p>}
                    {showFollowUp && (
                      <button
                        type="button"
                        className="block text-left text-xs font-semibold text-violet hover:underline"
                        onClick={() => setFollow(m.followUpQuestion || '')}
                      >
                        {m.followUpQuestion}
                      </button>
                    )}
                    {m.consentRequest && (
                      <ConsentPromptCard consent={m.consentRequest} onAction={(consentAction) => handleConsentAction(m.id, consentAction)} />
                    )}
                    {optionChoices.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {optionChoices.map(({ choice, idx }) => (
                          <div key={`${choice.title}-${idx}`} className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-xs font-extrabold">{choice.title}</strong>
                              <span className={aiTag}>
                                {choice.status === 'accepted' ? 'Added' : choice.status === 'rejected' ? 'Dismissed' : 'AI starting point'}
                              </span>
                            </div>
                            {choice.status !== 'rejected' && (
                              <>
                                <p className="text-xs leading-relaxed text-muted">{choice.text}</p>
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    className={smallButton}
                                    disabled={choice.status === 'accepted'}
                                    onClick={() => applyDesignChoice(m.id, idx, choice)}
                                  >
                                    {choice.status === 'accepted' ? 'Added to canvas' : 'Use as starting point'}
                                  </button>
                                  <button type="button" className={smallButton} onClick={() => mixSuggestionIdea(choice.title)}>
                                    Mix with my idea
                                  </button>
                                  <button type="button" className={smallButton} onClick={() => dismissDesignChoice(m.id, idx, choice)}>
                                    Dismiss
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {quickReplyChoices.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {quickReplyChoices.map(({ choice, idx }) => (
                          <button
                            key={`${choice.title}-${idx}`}
                            type="button"
                            disabled={sending || Boolean(m.quickReplyUsed)}
                            onClick={() => handleDesignQuickReply(m.id, choice.text)}
                            className="inline-flex min-h-8 items-center rounded-full border border-line bg-soft px-3 py-1 text-xs font-bold text-violet transition-colors hover:border-violet disabled:opacity-45"
                          >
                            {choice.text}
                          </button>
                        ))}
                      </div>
                    )}
                    {m.suggestions && m.suggestions.length > 0 && (
                      <div className="space-y-2 pt-1">
                        {m.suggestions.map((s) => (
                          <div key={s.id} className="space-y-1.5 rounded-lg border border-line bg-bg p-2.5">
                            <div className="flex items-center justify-between gap-1">
                              <strong className="text-xs font-extrabold">{s.title}</strong>
                              <span className={aiTag}>
                                {s.status === 'accepted' ? 'Added' : s.status === 'rejected' ? 'Dismissed' : 'AI starting point'}
                              </span>
                            </div>
                            {s.status !== 'rejected' && (
                              <>
                                <p className="text-xs text-muted">{s.description}</p>
                                {s.colors && s.colors.length > 0 && <Swatches colors={s.colors} />}
                                {s.typography && (
                                  <p className="text-xs font-semibold">
                                    {s.typography.headingFont} + {s.typography.bodyFont}
                                  </p>
                                )}
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    className={smallButton}
                                    disabled={s.status === 'accepted'}
                                    onClick={() => applyDesignSuggestion(m.id, s)}
                                  >
                                    {s.status === 'accepted' ? 'Added to canvas' : 'Use as starting point'}
                                  </button>
                                  <button type="button" className={smallButton} onClick={() => mixSuggestionIdea(s.title)}>
                                    Mix with my idea
                                  </button>
                                  <button type="button" className={smallButton} onClick={() => dismissDesignSuggestion(m.id, s)}>
                                    Dismiss
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    {!isUser &&
                      !m.consentRequest &&
                      optionChoices.length === 0 &&
                      quickReplyChoices.length === 0 &&
                      (!m.suggestions || m.suggestions.length === 0) &&
                      !isRefusalLegalHealthOrSafetyReply(m.text) && (
                        <button
                          className={action}
                          onClick={() => {
                            const n = node('Follow-up idea', m.text, 'Direction', 'AI suggestion', p.nodes.length)
                            commit({ nodes: [...p.nodes, n] }, 'Saved a follow-up idea')
                            setSelected(n.id)
                            setStatus('Follow-up idea added to canvas.')
                          }}
                        >
                          Use as starting point
                        </button>
                      )}
                  </div>
                )
              })}

              {visibleDirectionIdeas.length > 0 && (
                <div ref={directionCardsRef} className="space-y-2.5 pt-1">
                  {visibleDirectionIdeas.map((d) => {
                    const alreadyOnCanvas = p.nodes.some((item) => item.type === 'Direction' && item.title === d.title)
                    return (
                      <article key={d.title} className="space-y-2 rounded-xl border border-dashed border-[var(--tag-ai-ink)]/70 bg-bg p-3">
                        <span className={aiTag}>AI starting point</span>
                        <h3 className="text-sm font-extrabold text-ink">{d.title}</h3>
                        <p className="text-xs leading-relaxed text-muted">{d.text}</p>
                        {d.colors && <Swatches colors={d.colors} />}
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <button
                            type="button"
                            className={smallButton}
                            onClick={() => addDirectionToCanvas(d)}
                          >
                            {alreadyOnCanvas ? 'Added to canvas' : 'Use as starting point'}
                          </button>
                          <button type="button" className={smallButton} onClick={() => refineDirection(d)}>
                            Mix with my idea
                          </button>
                          <button type="button" className={smallButton} onClick={() => dismissDirectionIdea(d)}>
                            Dismiss
                          </button>
                        </div>
                      </article>
                    )
                  })}
                </div>
              )}

              {sending && <AiThinkingIndicator ref={thinkingRef} assistantName="Design AI" />}
              {!sending && aiError && (
                <AiErrorBanner
                  message={aiError}
                  onRetry={
                    failedSend
                      ? () => {
                          void send(failedSend.text, failedSend.selectedIds, false, failedSend.nodes)
                        }
                      : undefined
                  }
                  onDismiss={() => {
                    setAiError('')
                    setFailedSend(null)
                  }}
                />
              )}
              {consentBridge.manageDataOpen && (
                <div ref={manageDataRef}>
                  <CreativeDataManagerPanel
                    assistantName="Design AI"
                    project={p}
                    persistedProjects={consentBridge.persistedProjects}
                    assets={consentBridge.assets}
                    onCancel={consentBridge.onCancelManageData}
                    onCompleted={consentBridge.onCompleteManageData}
                  />
                </div>
              )}
            </div>

            <div className="border-t border-line p-3">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div ref={optionsMenuRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={optionsMenuOpen}
                    onClick={() => {
                      setOptionsMenuOpen((open) => !open)
                      setMoreMenuOpen(false)
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-soft px-3 py-1 text-xs font-bold text-violet transition-colors hover:border-violet"
                  >
                    <Icon name="sparkle" size={14} />
                    Give me options
                    <Icon name="chevron" size={13} />
                  </button>
                  {optionsMenuOpen && (
                    <div
                      role="menu"
                      aria-label="Give me options"
                      className={`absolute bottom-full left-0 z-30 mb-1.5 grid min-w-48 ${menuSurface}`}
                    >
                      <button type="button" role="menuitem" className={menuItem} onClick={openDirectionIdeas}>
                        Direction ideas
                      </button>
                      <button type="button" role="menuitem" className={menuItem} onClick={addColourPaletteIdeasCard}>
                        Colour palettes
                      </button>
                      <button type="button" role="menuitem" className={menuItem} onClick={addTypographyIdeasCard}>
                        Typography ideas
                      </button>
                    </div>
                  )}
                </div>

                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    aria-label="More options"
                    aria-haspopup="menu"
                    aria-expanded={moreMenuOpen}
                    onClick={() => {
                      setMoreMenuOpen((open) => !open)
                      setOptionsMenuOpen(false)
                    }}
                    className="inline-flex min-h-9 items-center gap-1 rounded-full border border-line bg-bg px-2.5 py-1 text-xs font-bold text-muted transition-colors hover:bg-soft hover:text-ink"
                  >
                    <Icon name="more" size={14} />
                    More options
                  </button>
                  {moreMenuOpen && (
                    <div
                      role="menu"
                      aria-label="More options"
                      className={`absolute right-0 bottom-full z-30 mb-1.5 grid min-w-48 ${menuSurface}`}
                    >
                      <button
                        type="button"
                        role="menuitem"
                        className={menuItem}
                        onClick={() => {
                          setMoreMenuOpen(false)
                          setCompareOpen(true)
                        }}
                      >
                        Compare alternatives
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void send(follow)
                }}
              >
                <textarea
                  ref={followInputRef}
                  aria-label="Follow-up message"
                  value={follow}
                  onChange={(e) => setFollow(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      void send(follow)
                    }
                  }}
                  placeholder="Ask Design AI…"
                  className={`${input} min-h-16 resize-none`}
                />
                <div className="flex items-center justify-between gap-2">
                  <FilePicker accept={accepts[p.kind]} onFiles={addFiles}>
                    {(open) => <IconButton name="attach" label="Attach a reference" onClick={open} />}
                  </FilePicker>
                  {sending && (
                    <span role="status" className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet">
                      <span className="size-1.5 rounded-full bg-violet motion-safe:animate-pulse" aria-hidden="true" />
                      Thinking…
                    </span>
                  )}
                  <IconButton
                    type="submit"
                    name="up"
                    label={sending ? 'Thinking…' : 'Send message'}
                    className="bg-gold text-[#251706] hover:bg-[#ffd25d]"
                    disabled={!follow.trim() || sending}
                  />
                </div>
              </form>
            </div>
          </aside>
        )}

        <main className="relative flex min-w-0 flex-1 flex-col">
          <div className="z-[2] flex min-h-12 items-center justify-between gap-2 border-b border-line bg-bg px-2 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              {!left && (
                <IconButton
                  name="panel"
                  label="Open creative partner"
                  onClick={() => {
                    setLeft(true)
                    if (innerWidth < 1024) setRight(false)
                  }}
                />
              )}
              <CanvasTabBar
                ariaLabel="Design canvases"
                canvases={canvases}
                activeCanvasId={activeCanvas.id}
                renamingTabId={renamingTabId}
                renameTabDraft={renameTabDraft}
                onRenameDraftChange={setRenameTabDraft}
                onStartRename={(canvas) => {
                  setTabMenu(null)
                  setRenamingTabId(canvas.id)
                  setRenameTabDraft(canvas.name)
                }}
                onCommitRename={commitTabRename}
                onCancelRename={() => setRenamingTabId(null)}
                onSwitchCanvas={switchCanvas}
                onAddCanvas={addCanvas}
                tabMenu={tabMenu}
                onToggleTabMenu={(canvasId, rect) =>
                  setTabMenu((prev) =>
                    prev?.canvasId === canvasId ? null : { canvasId, top: rect.bottom + 4, left: rect.left },
                  )
                }
                onCloseTabMenu={() => setTabMenu(null)}
              />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden text-sm font-extrabold whitespace-nowrap sm:inline">Design Studio</span>
              <span className="hidden text-sm text-muted lg:inline">· {Math.round(zoom * 100)}%</span>
              <OwnershipLegend />
              {typeSuggestion && (
                <button
                  type="button"
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-bold text-violet hover:bg-soft sm:text-sm"
                  onClick={() => revealType(typeSuggestion)}
                >
                  <Icon name="text" size={15} />
                  <span className="hidden sm:inline">Typography exploration</span>
                </button>
              )}
              {!right && (
                <IconButton
                  name="panel"
                  label="Open studio panel"
                  className="-scale-x-100"
                  onClick={() => {
                    setRight(true)
                    if (innerWidth < 1024) setLeft(false)
                  }}
                />
              )}
            </div>
          </div>

          <div ref={canvasStageRef} className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={viewport}
            className={`min-h-0 min-w-0 flex-1 overflow-auto [background-image:radial-gradient(var(--line)_1px,transparent_1px)] [background-size:18px_18px] ${
              tool === 'hand' ? 'cursor-grab touch-none active:cursor-grabbing' : 'cursor-default'
            }`}
            onPointerDown={(e) => {
              if (tool === 'hand') begin(e, 'pan')
              else if (!(e.target as HTMLElement).closest('[data-board-node],[data-canvas-group]')) startMarquee(e)
            }}
            onPointerMove={move}
            onPointerUp={() => finish()}
            onPointerCancel={() => finish(true)}
          >
            <div style={{ width: boardW * zoom, height: boardH * zoom + 80 }} className="relative overflow-hidden">
              <div className="absolute top-0 left-0 origin-top-left" style={{ width: boardW, height: boardH, transform: `scale(${zoom})` }}>
                <svg width={boardW} height={boardH} className="pointer-events-none absolute inset-0 text-violet" aria-hidden="true">
                  {p.edges.map(([a, b]) => {
                    const na = moving?.id === a ? moving : p.nodes.find((n) => n.id === a),
                      nb = moving?.id === b ? moving : p.nodes.find((n) => n.id === b)
                    return na && nb ? (
                      <line
                        key={`${a}:${b}`}
                        x1={na.x + na.w / 2}
                        y1={na.y + 32}
                        x2={nb.x + nb.w / 2}
                        y2={nb.y + 32}
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeDasharray="6 4"
                      />
                    ) : null
                  })}
                </svg>

                {activeCanvas.groups.map((group) => {
                  const members = p.nodes.filter((item) => group.nodeIds.includes(item.id))
                  if (!members.length) return null
                  const x = Math.min(...members.map((item) => item.x)) - 14,
                    y = Math.min(...members.map((item) => item.y)) - 34,
                    rightX = Math.max(...members.map((item) => item.x + item.w)) + 14,
                    bottomY = Math.max(...members.map((item) => item.y + item.h)) + 14
                  return (
                    <button
                      data-canvas-group
                      key={group.id}
                      type="button"
                      onClick={() => setSelectedIds(group.nodeIds)}
                      style={{ left: x, top: y, width: rightX - x, height: bottomY - y }}
                      className="absolute rounded-2xl border-2 border-dashed border-violet/50 bg-violet/5 text-left"
                    >
                      <span className="absolute -top-7 left-2 rounded-full bg-soft px-2 py-1 text-xs font-bold text-violet">
                        {group.name}
                      </span>
                    </button>
                  )
                })}

                {marquee && (
                  <div
                    style={{
                      left: Math.min(marquee.x0, marquee.x1),
                      top: Math.min(marquee.y0, marquee.y1),
                      width: Math.abs(marquee.x1 - marquee.x0),
                      height: Math.abs(marquee.y1 - marquee.y0),
                    }}
                    className="pointer-events-none absolute z-10 border border-violet bg-violet/10"
                  />
                )}

                {p.nodes.map((n) => {
                  const box = moving?.id === n.id ? moving : n
                  const displaySource = normalizeOwnershipSource(n.source)
                  const isAiSuggestion = displaySource === 'AI suggestion'

                  if (n.type === 'Sticky') {
                    return (
                      <StickyNote
                        key={n.id}
                        nodeId={n.id}
                        isBoardNode
                        titleId={`board-title-${n.id}`}
                        title={n.title}
                        text={n.text}
                        color={n.color}
                        source={n.source}
                        bodyPlaceholder="Add your thoughts…"
                        selected={selectedIds.includes(n.id)}
                        dragging={moving?.id === n.id}
                        cursorClass="cursor-default"
                        style={{
                          left: box.x,
                          top: box.y,
                          width: Math.max(220, box.w),
                          minHeight: Math.max(220, box.h),
                        }}
                        className="absolute"
                        onCardPointerDown={(e) => {
                          if ((e.target as HTMLElement)?.closest('input,textarea,button,a,[data-no-drag]')) return
                          begin(e, 'move', n)
                        }}
                        onHeaderPointerDown={(e) => begin(e, 'move', n)}
                        onHeaderKeyDown={(e) => {
                          if ((e.target as HTMLElement)?.closest('input,textarea,button')) return
                          const offsets: Record<string, number[]> = {
                            ArrowLeft: [-12, 0],
                            ArrowRight: [12, 0],
                            ArrowUp: [0, -12],
                            ArrowDown: [0, 12],
                          }
                          const d = offsets[e.key]
                          if (d) {
                            e.preventDefault()
                            setSelected(n.id)
                            patchNode(n.id, { x: Math.max(4, n.x + d[0]), y: Math.max(4, n.y + d[1]) }, 'Repositioned an idea')
                          }
                        }}
                        onCardClick={(e) => {
                          if ((e.target as Element).closest('[data-drag-handle],input,textarea,button,a,[data-no-drag]')) return
                          choose(n.id, e.shiftKey)
                        }}
                        onTitleBlur={(nextTitle) => {
                          if (nextTitle !== n.title) {
                            const trimmed = nextTitle.trim()
                            const nextSource = displaySource === 'Your original work' ? 'Your original work' : 'Your work'
                            patchNode(
                              n.id,
                              { title: nextTitle, source: nextSource },
                              isAiSuggestion
                                ? `Made AI suggestion your own: ${trimmed || 'Sticky note'}`
                                : trimmed
                                  ? `Renamed sticky note to ${trimmed}`
                                  : 'Updated sticky note title',
                            )
                            if (isAiSuggestion) {
                              setCanUndoStatus(false)
                              setStatus(`Made “${trimmed || 'Sticky note'}” your own.`)
                            }
                          }
                        }}
                        onTextChange={() => {
                          if (askedStickyIds[n.id]) {
                            setAskedStickyIds((prev) => ({ ...prev, [n.id]: false }))
                          }
                        }}
                        onTextBlur={(nextText) => {
                          if (nextText !== n.text) {
                            const nextSource = displaySource === 'Your original work' ? 'Your original work' : 'Your work'
                            patchNode(
                              n.id,
                              { text: nextText, source: nextSource },
                              isAiSuggestion
                                ? `Made AI suggestion your own: ${n.title.trim() || 'Sticky note'}`
                                : `Edited ${n.title.trim() || 'sticky note'}`,
                            )
                          }
                        }}
                        onColorChange={(nextColor) => {
                          patchNode(
                            n.id,
                            {
                              color: nextColor,
                              ...(isAiSuggestion ? { source: 'Your work' } : {}),
                            },
                            isAiSuggestion
                              ? `Made AI suggestion your own: ${n.title.trim() || 'Sticky note'}`
                              : `Changed sticky colour to ${STICKY_COLORS[nextColor].label}`,
                          )
                        }}
                        onDuplicate={() => {
                          const copy = {
                            ...n,
                            id: uid(),
                            x: n.x + 28,
                            y: n.y + 28,
                            title: n.title.trim() ? `${n.title.trim()} copy` : '',
                          }
                          commit({ nodes: [...p.nodes, copy] }, `Duplicated ${n.title.trim() || 'sticky note'}`)
                          setSelected(copy.id)
                        }}
                        onExport={() => {
                          setSelected(n.id)
                          openExportDialog('selected')
                        }}
                        onDelete={() => {
                          setSelected(n.id)
                          setConfirmDeleteOpen(true)
                        }}
                        extraMenuItems={
                          canvases.length > 1 ? (
                            <>
                              <button
                                type="button"
                                role="menuitem"
                                className={menuItem}
                                onClick={() => {
                                  setSelected(n.id)
                                  setTransfer('move')
                                }}
                              >
                                Move to another canvas
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                className={menuItem}
                                onClick={() => {
                                  setSelected(n.id)
                                  setTransfer('copy')
                                }}
                              >
                                Copy to another canvas
                              </button>
                            </>
                          ) : undefined
                        }
                        onKeep={() => keepAiCard(n)}
                        onDismiss={() => dismissAiCard(n)}
                        onAskArtuvo={(draft) => {
                          const titleText = draft.title.trim()
                          const bodyText = draft.text.trim()
                          if (!bodyText || sending || inFlight.current) return
                          const payload = titleText ? `[Sticky Note: ${titleText}]\n${bodyText}` : `[Sticky Note]: ${bodyText}`
                          setLeft(true)
                          if (innerWidth < 1024) setRight(false)
                          setSelected(n.id)
                          setAskingStickyId(n.id)
                          setAskedStickyIds((prev) => ({ ...prev, [n.id]: true }))
                          const currentNode = latestProjectRef.current.nodes.find((item) => item.id === n.id) || n
                          const hasPendingDraft = draft.title !== currentNode.title || draft.text !== currentNode.text
                          if (hasPendingDraft) {
                            const nextSource = displaySource === 'Your original work' ? 'Your original work' : 'Your work'
                            const nextNodes = latestProjectRef.current.nodes.map((item) =>
                              item.id === n.id ? { ...item, title: draft.title, text: draft.text, source: nextSource } : item,
                            )
                            void send(payload, [n.id], true, nextNodes)
                          } else {
                            void send(payload, [n.id])
                          }
                        }}
                        askDisabled={sending}
                        isSyncing={sending && askingStickyId === n.id}
                        isSynced={Boolean(askedStickyIds[n.id]) && !(sending && askingStickyId === n.id)}
                        resizeHandle={
                          <button
                            type="button"
                            aria-label={`Resize ${n.title || 'sticky note'}`}
                            title="Drag to resize"
                            onPointerDown={(e) => begin(e, 'resize', n)}
                            onKeyDown={(e) => {
                              if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                                e.preventDefault()
                                patchNode(
                                  n.id,
                                  {
                                    w: Math.max(220, n.w + (e.key === 'ArrowLeft' ? -12 : e.key === 'ArrowRight' ? 12 : 0)),
                                    h: Math.max(220, n.h + (e.key === 'ArrowUp' ? -12 : e.key === 'ArrowDown' ? 12 : 0)),
                                  },
                                  'Resized a canvas element',
                                )
                              }
                            }}
                            className="absolute right-0 bottom-0 grid size-11 touch-none cursor-nwse-resize place-items-end rounded-br-2xl p-1.5 text-[var(--sticky-ink)]/70 hover:text-[var(--sticky-ink)]"
                          >
                            <Icon name="fit" size={13} />
                          </button>
                        }
                      />
                    )
                  }

                  const specimen = n.typographyPreview ? typographyPairing(n.typographyPreview) : undefined
                  const isTypeSuggestion = n.type === 'Type'
                  const isImageNode = Boolean(n.asset && ['Images', 'Sketches'].includes(n.asset.type))
                  const isBrandKit = Boolean(n.asset && isBrandKitAsset(n.asset))
                  const isRenaming = renamingNodeId === n.id
                  return (
                    <article
                      data-board-node
                      data-node-id={n.id}
                      key={n.id}
                      onClick={(e) => {
                        if ((e.target as Element).closest('[data-drag-handle]')) return
                        if (!(isTypeSuggestion && (e.target as Element).closest('button,a,summary'))) choose(n.id, e.shiftKey)
                      }}
                      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
                      className={`absolute flex flex-col rounded-2xl bg-card shadow-sm ${
                        isAiSuggestion ? 'border-[1.5px] border-dashed' : 'border'
                      } ${
                        selectedIds.includes(n.id)
                          ? 'z-[1] border-violet ring-2 ring-violet'
                          : isAiSuggestion
                            ? 'border-[var(--tag-ai-ink)]'
                            : 'border-line'
                      }`}
                    >
                      <div
                        className={`flex min-h-11 items-center rounded-t-2xl border-b border-line pl-3 text-sm font-extrabold ${
                          isTypeSuggestion || specimen ? 'bg-soft text-violet' : ''
                        }`}
                      >
                        {isRenaming ? (
                          <input
                            autoFocus
                            aria-label={`Rename ${n.title}`}
                            value={renameNodeDraft}
                            onChange={(e) => setRenameNodeDraft(e.target.value)}
                            onBlur={() => commitNodeTitle(n, renameNodeDraft)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                commitNodeTitle(n, renameNodeDraft)
                              } else if (e.key === 'Escape') {
                                e.preventDefault()
                                setRenamingNodeId(null)
                              }
                            }}
                            className="mr-1 min-h-8 min-w-0 flex-1 rounded-lg border border-violet bg-bg px-2 text-sm font-extrabold text-ink outline-none"
                          />
                        ) : (
                          <button
                            data-drag-handle
                            id={`board-title-${n.id}`}
                            type="button"
                            aria-label={`${n.title}, move or select element`}
                            title="Drag to move; double-click to rename; use arrow keys when focused"
                            onPointerDown={(e) => begin(e, 'move', n)}
                            onDoubleClick={(e) => {
                              e.stopPropagation()
                              setRenamingNodeId(n.id)
                              setRenameNodeDraft(n.title)
                            }}
                            onClick={(e) => {
                              if (e.detail === 0) choose(n.id)
                            }}
                            onKeyDown={(e) => {
                              const offsets: Record<string, number[]> = {
                                ArrowLeft: [-12, 0],
                                ArrowRight: [12, 0],
                                ArrowUp: [0, -12],
                                ArrowDown: [0, 12],
                              }
                              const d = offsets[e.key]
                              if (d) {
                                e.preventDefault()
                                setSelected(n.id)
                                patchNode(n.id, { x: Math.max(4, n.x + d[0]), y: Math.max(4, n.y + d[1]) }, 'Repositioned an idea')
                              }
                            }}
                            className="min-h-11 min-w-0 flex-1 touch-none cursor-move truncate text-left"
                          >
                            {n.title}
                          </button>
                        )}
                        <Menu label={`${n.title} actions`}>
                          <button
                            className={menuItem}
                            onClick={() => {
                              setRenamingNodeId(n.id)
                              setRenameNodeDraft(n.title)
                            }}
                          >
                            Rename
                          </button>
                          {n.asset && (
                            <button className={menuItem} onClick={() => toggleBrandKit(n)}>
                              {isBrandKit ? 'Unmark brand kit' : 'Mark as brand kit'}
                            </button>
                          )}
                          <button
                            className={menuItem}
                            onClick={() => {
                              setSelected(n.id)
                              openExportDialog('selected')
                            }}
                          >
                            Export element
                          </button>
                          {canvases.length > 1 && (
                            <>
                              <button
                                className={menuItem}
                                onClick={() => {
                                  setSelected(n.id)
                                  setTransfer('move')
                                }}
                              >
                                Move to another canvas
                              </button>
                              <button
                                className={menuItem}
                                onClick={() => {
                                  setSelected(n.id)
                                  setTransfer('copy')
                                }}
                              >
                                Copy to another canvas
                              </button>
                            </>
                          )}
                          <button
                            className={menuItem}
                            onClick={() => {
                              const copy = { ...n, id: uid(), x: n.x + 28, y: n.y + 28, title: `${n.title} copy` }
                              commit({ nodes: [...p.nodes, copy] }, `Duplicated ${n.title}`)
                              setSelected(copy.id)
                            }}
                          >
                            Duplicate
                          </button>
                        </Menu>
                      </div>

                      <div className={`min-h-0 flex-1 space-y-1.5 overflow-auto px-3 py-2 ${isTypeSuggestion && !isAiSuggestion ? 'overscroll-contain pb-11' : ''}`}>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={sourceBadgeClass(displaySource)}>{displaySource}</span>
                          {isBrandKit && <span className={badge}>Brand kit</span>}
                        </div>

                        {isTypeSuggestion ? (
                          <TypographyExploration
                            project={p}
                            savedDirections={savedDirections}
                            onAction={(pair, actionType) => {
                              const name = [...new Set(pair.fonts.map((font) => font.name))].join(' + ')
                              if (actionType === 'preview') {
                                const existing = p.nodes.find((item) => item.typographyPreview === pair.id)
                                if (existing) {
                                  revealType(existing)
                                  return
                                }
                                const preview = node(`${name} preview`, '', 'Type preview', 'AI suggestion', p.nodes.length, {
                                  x: 30,
                                  y: Math.max(...p.nodes.map((item) => item.y + item.h)) + 28,
                                  w: 310,
                                  h: 218,
                                  typographyPreview: pair.id,
                                })
                                commit({ nodes: [...p.nodes, preview] }, `Previewed ${name} on the canvas`)
                                setStatus('Font preview added. Your work has not changed.')
                                revealType(preview)
                                return
                              }
                              const decisions = { ...p.decisions }
                              const key = `type:${actionType === 'save' || actionType === 'unsave' ? 'saved' : 'dismissed'}:${pair.id}`
                              if (actionType === 'save' || actionType === 'dismiss') decisions[key] = 'yes'
                              else delete decisions[key]
                              const verb = {
                                save: 'Saved to my options',
                                dismiss: 'Dismissed',
                                restore: 'Restored',
                                unsave: 'Removed from my options',
                              }[actionType]
                              commit({ decisions }, `${verb}: ${name}`)
                              setStatus(`${verb}: ${name}`)
                              document.getElementById(`board-title-${n.id}`)?.focus({ preventScroll: true })
                            }}
                          />
                        ) : specimen ? (
                          <TypographySpecimen pair={specimen} title={p.title} />
                        ) : isImageNode ? (
                          <CanvasImageCard
                            nodeItem={n}
                            isPinning={pinningNodeId === n.id}
                            activePinId={activePin?.nodeId === n.id ? activePin.pinId : null}
                            onTogglePinMode={() => setPinningNodeId((old) => (old === n.id ? null : n.id))}
                            onPlacePin={(xPct, yPct) => handlePlacePin(n, xPct, yPct)}
                            onSelectPin={(pinId) => setActivePin(pinId ? { nodeId: n.id, pinId } : null)}
                            onUpdatePinNote={(pinId, note) => handleUpdatePinNote(n.id, pinId, note)}
                            onRemovePin={(pinId) => handleRemovePin(n.id, pinId)}
                            onAskPin={(pin) => handleAskPin(n, pin)}
                            onPickColors={() => void handlePickColors(n)}
                            pickingColors={pickingColorsId === n.id}
                          />
                        ) : n.asset ? (
                          <AssetMedia asset={n.asset} />
                        ) : n.type === 'Sample audio' ? (
                          <AnimatedSample />
                        ) : (
                          <>
                            {n.type === 'Shape' && <div className="mx-auto h-12 w-20 rotate-[-8deg] rounded-2xl bg-gold" />}
                            {n.palettes && n.palettes.length > 0 ? (
                              <div className="space-y-2.5">
                                {n.palettes.map((pal) => (
                                  <div key={pal.title} className="space-y-1">
                                    <p className="text-xs font-extrabold text-ink">{pal.title}</p>
                                    <Swatches
                                      colors={pal.colors}
                                      active={n.activeColor}
                                      onColor={(color) =>
                                        patchNode(
                                          n.id,
                                          {
                                            activeColor: color,
                                            ...(isAiSuggestion ? { source: 'Your work' } : {}),
                                          },
                                          isAiSuggestion ? `Made AI suggestion your own: ${n.title}` : `Selected colour ${color}`,
                                        )
                                      }
                                    />
                                  </div>
                                ))}
                              </div>
                            ) : (
                              n.colors && (
                                <Swatches
                                  colors={n.colors}
                                  active={n.activeColor}
                                  onColor={(color) =>
                                    patchNode(
                                      n.id,
                                      {
                                        activeColor: color,
                                        ...(isAiSuggestion ? { source: 'Your work' } : {}),
                                      },
                                      isAiSuggestion ? `Made AI suggestion your own: ${n.title}` : `Selected colour ${color}`,
                                    )
                                  }
                                />
                              )
                            )}
                            {n.type === 'Link' && /^https?:\/\//i.test(n.text.trim()) && (
                              <a
                                href={n.text.trim()}
                                target="_blank"
                                rel="noreferrer"
                                className="block truncate text-xs font-bold text-violet underline"
                              >
                                {n.text.trim()}
                              </a>
                            )}
                            <textarea
                              aria-label={`Edit ${n.title}`}
                              key={n.text}
                              defaultValue={n.text}
                              placeholder={n.palettes?.length ? 'Notes on these palettes…' : 'Add your thoughts…'}
                              onBlur={(e) => {
                                if (e.target.value !== n.text) {
                                  const nextSource = displaySource === 'Your original work' ? 'Your original work' : 'Your work'
                                  patchNode(
                                    n.id,
                                    { text: e.target.value, source: nextSource },
                                    isAiSuggestion ? `Made AI suggestion your own: ${n.title}` : `Edited ${n.title}`,
                                  )
                                }
                              }}
                              className="block min-h-16 w-full resize-none rounded text-sm"
                            />
                          </>
                        )}
                      </div>
                      {isAiSuggestion && (
                        <div className="flex shrink-0 items-center gap-2 border-t border-line px-3 py-1.5 pr-10">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              keepAiCard(n)
                            }}
                            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-[var(--tag-ai-bg)] px-2.5 text-xs font-bold text-[var(--tag-ai-ink)] transition-colors hover:bg-[#7651A8] hover:text-white"
                          >
                            <Icon name="check" size={13} />
                            Keep
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              dismissAiCard(n)
                            }}
                            className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-bold text-muted transition-colors hover:bg-soft hover:text-ink"
                          >
                            Dismiss
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        aria-label={`Resize ${n.title}`}
                        title="Drag to resize"
                        onPointerDown={(e) => begin(e, 'resize', n)}
                        onKeyDown={(e) => {
                          if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
                            e.preventDefault()
                            patchNode(
                              n.id,
                              {
                                w: Math.max(170, n.w + (e.key === 'ArrowLeft' ? -12 : e.key === 'ArrowRight' ? 12 : 0)),
                                h: Math.max(136, n.h + (e.key === 'ArrowUp' ? -12 : e.key === 'ArrowDown' ? 12 : 0)),
                              },
                              'Resized a canvas element',
                            )
                          }
                        }}
                        className="absolute right-0 bottom-0 grid size-11 touch-none cursor-nwse-resize place-items-end rounded-br-2xl p-1.5 text-violet"
                      >
                        <Icon name="fit" size={13} />
                      </button>
                    </article>
                  )
                })}
              </div>
            </div>
          </div>

          {selectedIds.length > 0 && (
            <div
              ref={selectionBarRef}
              style={{
                top: selectionBarPos?.top ?? 8,
                left: selectionBarPos?.left ?? 8,
                visibility: selectionBarPos ? 'visible' : 'hidden',
              }}
              className="absolute z-[4] flex max-w-[95%] flex-wrap items-center justify-center gap-1 rounded-xl border border-line bg-card p-1 shadow-lg"
            >
              <span className="px-2 text-xs font-bold text-muted">{selectedIds.length} selected</span>
              {selectedIds.length > 1 && (
                <button className={smallButton} onClick={groupSelection}>
                  Group
                </button>
              )}
              <button className={smallButton} onClick={duplicateSelection}>
                Duplicate
              </button>
              {canvases.length > 1 && (
                <>
                  <button className={smallButton} onClick={() => setTransfer('move')}>
                    Move to canvas
                  </button>
                  <button className={smallButton} onClick={() => setTransfer('copy')}>
                    Copy to canvas
                  </button>
                </>
              )}
              <button className={smallButton} onClick={() => openExportDialog('selected')}>
                Export selected
              </button>
              <button
                type="button"
                className="inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-bold text-[#E5484D] transition-colors hover:bg-[#E5484D]/12"
                onClick={() => setConfirmDeleteOpen(true)}
              >
                Delete
              </button>
            </div>
          )}
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-[3] flex flex-col items-center gap-2 px-2">
            {status && (
              <div role="status" className="pointer-events-auto flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-sm text-muted shadow-sm">
                <span>{status}</span>
                {canUndoStatus && past.length > 0 && (
                  <button
                    type="button"
                    onClick={undo}
                    className="font-bold text-violet underline hover:opacity-80"
                  >
                    Undo
                  </button>
                )}
              </div>
            )}

            {linkComposerOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  addLinkCard()
                }}
                className="pointer-events-auto flex w-[min(92vw,440px)] flex-wrap items-center gap-2 rounded-2xl border border-line bg-card p-2.5 shadow-xl"
              >
                <input
                  autoFocus
                  type="url"
                  required
                  aria-label="Reference URL"
                  placeholder="https://example.com/reference"
                  value={linkUrlInput}
                  onChange={(e) => setLinkUrlInput(e.target.value)}
                  className={`${input} min-h-9 flex-[2_1_180px]`}
                />
                <input
                  type="text"
                  aria-label="Optional link label"
                  placeholder="Label (optional)"
                  value={linkLabelInput}
                  onChange={(e) => setLinkLabelInput(e.target.value)}
                  className={`${input} min-h-9 flex-[1_1_120px]`}
                />
                <div className="flex gap-1.5">
                  <Button type="submit" gold className="min-h-9 px-3 py-1 text-xs">
                    Add
                  </Button>
                  <Button
                    className="min-h-9 px-3 py-1 text-xs"
                    onClick={() => {
                      setLinkComposerOpen(false)
                      setLinkUrlInput('')
                      setLinkLabelInput('')
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            <div
              role="toolbar"
              aria-label="Design canvas tools"
              className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center rounded-2xl border border-line bg-card p-1 shadow-lg"
            >
              <IconButton name="pointer" label="Select" active={tool === 'pointer'} aria-pressed={tool === 'pointer'} onClick={() => setTool('pointer')} />
              <IconButton name="hand" label="Hand" active={tool === 'hand'} aria-pressed={tool === 'hand'} onClick={() => setTool('hand')} />
              <span aria-hidden="true" className="mx-1 h-6 w-px bg-line" />
              <FilePicker accept={accepts[p.kind]} onFiles={addFiles}>
                {(open) => <IconButton name="image" label="Add image" onClick={open} />}
              </FilePicker>
              <IconButton
                name="link"
                label="Add link"
                active={linkComposerOpen}
                aria-pressed={linkComposerOpen}
                onClick={() => setLinkComposerOpen((open) => !open)}
              />
              <IconButton name="note" label="Sticky note" onClick={() => add('Sticky')} />
              <IconButton name="text" label="Text" onClick={() => add('Text')} />
              <span aria-hidden="true" className="mx-1 h-6 w-px bg-line" />
              <IconButton
                name="minus"
                label="Zoom out"
                onClick={() => setZoom((z) => Math.max(0.35, Math.round((z - 0.15) * 100) / 100))}
              />
              <button
                type="button"
                title="Fit canvas"
                aria-label={`Zoom ${Math.round(zoom * 100)}%, fit canvas`}
                onClick={fit}
                className="min-h-11 rounded-full px-2.5 text-xs font-bold text-ink transition-colors hover:bg-soft hover:text-violet"
              >
                {Math.round(zoom * 100)}%
              </button>
              <IconButton
                name="plus"
                label="Zoom in"
                onClick={() => setZoom((z) => Math.min(1.8, Math.round((z + 0.15) * 100) / 100))}
              />
            </div>
          </div>
        </main>

        {right && (
          <aside
            aria-label="Design studio panel"
            className="absolute inset-y-0 right-0 z-10 flex w-[min(88vw,320px)] shrink-0 flex-col border-l border-line bg-card shadow-xl lg:w-[24%] xl:static xl:w-[21%] xl:min-w-[240px] xl:max-w-[320px] xl:shadow-none"
          >
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <h2 className="text-sm font-extrabold">Studio notes &amp; brief</h2>
              <IconButton name="panel" label="Collapse studio panel" className="-scale-x-100" onClick={() => setRight(false)} />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4">
              <Details key={`notes:${activeCanvas.id}`} title="Creative notes" open={hasNotes}>
                <textarea
                  aria-label="Creative notes"
                  value={activeCanvas.notes}
                  onChange={(e) => updateCanvasMeta({ notes: e.target.value })}
                  className={`${input} min-h-24 resize-y`}
                  placeholder="Jot down visual observations, reminders, or open questions…"
                />
              </Details>

              <Details key={`direction:${activeCanvas.id}`} title="My direction" open={hasDirection}>
                <textarea
                  aria-label="My direction"
                  value={activeCanvas.myDirection || ''}
                  onChange={(e) => updateCanvasMeta({ myDirection: e.target.value })}
                  className={`${input} min-h-24 resize-y`}
                  placeholder="Name your emerging visual direction in your own words…"
                />
              </Details>

              <Details title="Brief" open={hasBrief}>
                <label className={labelClass}>
                  Project brief
                  <textarea
                    key={p.original.text}
                    defaultValue={p.original.text}
                    placeholder="What are you making, for whom, and why?"
                    className={`${input} mt-1 min-h-20 resize-y`}
                    onBlur={(e) => {
                      if (e.target.value !== p.original.text) {
                        commit({ original: { ...p.original, text: e.target.value } }, 'Updated brief')
                      }
                    }}
                  />
                </label>
                {preferenceNames.map((field) => (
                  <label className={labelClass} key={field}>
                    {field}
                    <input
                      key={p.prefs[field] || ''}
                      defaultValue={p.prefs[field] || ''}
                      placeholder="Add your own"
                      className={`${input} mt-1`}
                      onBlur={(e) => {
                        if (e.target.value !== (p.prefs[field] || '')) {
                          commit({ prefs: { ...p.prefs, [field]: e.target.value } }, `Updated ${field.toLowerCase()}`)
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                    />
                  </label>
                ))}
              </Details>

              <Details key={`checklist:${activeCanvas.id}`} title="Fix checklist" open={hasChecklist}>
                <div className="space-y-2">
                  {(activeCanvas.fixChecklist || []).map((item) => (
                    <div key={item.id} className="flex items-start gap-2 rounded-lg bg-soft px-2.5 py-2">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => toggleChecklistItem(item.id)}
                        aria-label={`Mark "${item.text}" as ${item.done ? 'incomplete' : 'done'}`}
                        className="mt-0.5 size-4 shrink-0 accent-violet"
                      />
                      <span className={`min-w-0 flex-1 text-xs leading-snug ${item.done ? 'text-muted line-through' : 'text-ink'}`}>
                        {item.text}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove "${item.text}"`}
                        onClick={() => removeChecklistItem(item.id)}
                        className="text-xs font-bold text-muted hover:text-ink"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <form
                    className="flex gap-1.5"
                    onSubmit={(e) => {
                      e.preventDefault()
                      addChecklistItem()
                    }}
                  >
                    <input
                      type="text"
                      aria-label="New fix checklist item"
                      placeholder="Add something to fix…"
                      value={newChecklistText}
                      onChange={(e) => setNewChecklistText(e.target.value)}
                      className={`${input} min-h-9 flex-1 text-xs`}
                    />
                    <Button type="submit" className="min-h-9 px-3 py-1 text-xs" disabled={!newChecklistText.trim()}>
                      Add
                    </Button>
                  </form>
                </div>
              </Details>

              {hasBrandKit && (
                <Details title="Brand kit" open>
                  <p className="text-xs text-muted">Design AI checks your work against these brand kit files.</p>
                  <div className="space-y-2">
                    {brandKitAssets.map((asset) => (
                      <div key={asset.id} className="space-y-2 rounded-xl border border-line bg-bg p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-extrabold">{asset.name}</span>
                          <span className={badge}>{asset.type}</span>
                        </div>
                        <AssetMedia asset={asset} />
                      </div>
                    ))}
                  </div>
                </Details>
              )}

              <p className="py-4 text-sm font-semibold text-violet">Your vision. Your decisions. Your creation.</p>
            </div>
          </aside>
        )}
      </div>

      {historyOpen && (
        <Modal title="Project history" close={() => setHistoryOpen(false)}>
          <p className="mb-3 text-sm text-muted">A record of how this idea developed on this browser.</p>
          <ol className="grid gap-2">
            {p.history.map((h, i) => (
              <li key={i} className="rounded-lg bg-soft p-3 text-sm">
                {h}
              </li>
            ))}
          </ol>
        </Modal>
      )}
      {transfer && (
        <Modal title={`${transfer === 'copy' ? 'Copy' : 'Move'} to canvas`} close={() => setTransfer(null)}>
          <p className="mb-4 text-sm text-muted">
            Choose a destination for {selectedIds.length} selected element{selectedIds.length === 1 ? '' : 's'}. Relative positions will be
            preserved.
          </p>
          <div className="grid gap-2">
            {canvases
              .filter((canvas) => canvas.id !== activeCanvas.id)
              .map((canvas) => (
                <button
                  key={canvas.id}
                  className="flex min-h-12 items-center justify-between rounded-xl border border-line px-4 text-left text-sm font-bold hover:bg-soft"
                  onClick={() => transferSelection(canvas.id, transfer)}
                >
                  {canvas.name}
                  <span className="text-xs font-normal text-muted">{canvas.nodes.length} elements</span>
                </button>
              ))}
          </div>
        </Modal>
      )}
      {exportOpen && (
        <DesignExportDialog
          project={p}
          canvases={canvases.map((canvas) => (canvas.id === activeCanvas.id ? syncCanvas(p) : canvas))}
          activeId={activeCanvas.id}
          selectedIds={selectedIds}
          initialScope={exportInitialScope}
          targetCanvasId={exportTargetCanvasId}
          close={() => setExportOpen(false)}
        />
      )}
      {compareOpen && (
        <Modal title="Compare alternatives" wide close={() => setCompareOpen(false)}>
          <p className="mb-4 text-sm text-muted">
            Compare visual directions side by side. Adding one places an AI starting point on your canvas that you can rework or keep.
          </p>
          <div className="grid gap-4 md:grid-cols-3">
            {directions.design.map((d) => {
              const onCanvas = p.nodes.some((item) => item.type === 'Direction' && item.title === d.title)
              return (
                <article key={d.title} className="flex flex-col gap-3 rounded-2xl border border-line bg-bg p-4">
                  <span className={aiTag}>AI starting point</span>
                  <h3 className="text-base font-extrabold">{d.title}</h3>
                  <p className="flex-1 text-sm leading-relaxed text-muted">{d.text}</p>
                  {d.colors && <Swatches colors={d.colors} />}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      gold={!onCanvas}
                      className="min-h-9 px-3 py-1 text-xs"
                      onClick={() => {
                        addDirectionToCanvas(d)
                        setCompareOpen(false)
                      }}
                    >
                      {onCanvas ? 'Show on canvas' : 'Use as starting point'}
                    </Button>
                    <Button
                      className="min-h-9 px-3 py-1 text-xs"
                      onClick={() => {
                        setCompareOpen(false)
                        refineDirection(d)
                      }}
                    >
                      Mix with my idea
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        </Modal>
      )}
      {confirmDeleteOpen && selectedIds.length > 0 && (
        <Modal
          title={selectedIds.length === 1 ? 'Delete selected element?' : `Delete ${selectedIds.length} elements?`}
          close={() => setConfirmDeleteOpen(false)}
        >
          <p className="mb-5 text-sm text-muted">
            {selectedIds.length === 1
              ? `“${p.nodes.find((item) => item.id === selectedIds[0])?.title || 'This element'}” will be removed from this canvas. You can still undo this action.`
              : `${selectedIds.length} selected elements will be removed from this canvas. You can still undo this action.`}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button onClick={() => setConfirmDeleteOpen(false)}>Cancel</Button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteOpen(false)
                remove()
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#E5484D] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#cf393e]"
            >
              Delete
            </button>
          </div>
        </Modal>
      )}
      <CanvasTabMenu
        tabMenu={tabMenu}
        canvases={canvases}
        onClose={() => setTabMenu(null)}
        onRename={(canvas) => {
          setRenamingTabId(canvas.id)
          setRenameTabDraft(canvas.name)
        }}
        onDuplicate={duplicateCanvas}
        onExport={(canvasId) => openExportDialog('current', canvasId)}
        onRequestDelete={(canvasId) => setConfirmDeleteCanvasId(canvasId)}
      />
      {(() => {
        const targetCanvas = confirmDeleteCanvasId
          ? canvases.find((canvas) => canvas.id === confirmDeleteCanvasId) || null
          : null
        return (
          <DeleteCanvasModal
            targetCanvas={targetCanvas}
            description={
              targetCanvas
                ? `${targetCanvas.nodes.length} element${targetCanvas.nodes.length === 1 ? '' : 's'} on this tab will be removed from the project.`
                : ''
            }
            onCancel={() => setConfirmDeleteCanvasId(null)}
            onConfirmDelete={(id) => {
              setConfirmDeleteCanvasId(null)
              deleteCanvas(id)
            }}
          />
        )
      })()}
    </div>
  )
}
