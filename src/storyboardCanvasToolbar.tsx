import { useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { Icon } from './art'
import {
  normalizeOwnershipSource,
  type StoryboardArrowEdge,
  type StoryboardCardKind,
  type StoryboardFreeformCard,
} from './studio'
import { sourceBadgeClass, StickyNote } from './ui'

export type CanvasToolMode = 'pointer' | 'hand' | 'arrow'

interface CreationItemDef {
  kind: StoryboardCardKind
  label: string
  defaultTitle: string
}

export const CREATION_TOOLS: CreationItemDef[] = [
  { kind: 'hook-title', label: 'Hook / Title', defaultTitle: 'Hook / Title' },
  { kind: 'lyrics', label: 'Lyrics', defaultTitle: 'Verse' },
  { kind: 'voice-memo', label: 'Voice memo', defaultTitle: 'Voice memo' },
  { kind: 'chords', label: 'Chords', defaultTitle: 'Chord progression' },
  { kind: 'feeling', label: 'Feeling', defaultTitle: 'Feeling' },
  { kind: 'reference', label: 'Reference', defaultTitle: 'Reference' },
  { kind: 'sticky-note', label: 'Sticky note', defaultTitle: 'Sticky note' },
  { kind: 'section-frame', label: 'Section frame', defaultTitle: 'Section Frame' },
]

export const CARD_LABEL_BY_KIND: Record<StoryboardCardKind, string> = {
  'hook-title': 'Hook / Title',
  lyrics: 'Lyrics',
  'voice-memo': 'Voice memo',
  chords: 'Chords',
  feeling: 'Feeling',
  reference: 'Reference',
  'sticky-note': 'Sticky note',
  'section-frame': 'Section frame',
}

const QUICK_CHORDS = ['Am', 'F', 'C', 'G', 'Dm', 'Em', 'G7', 'Cmaj7'] as const
const FEELING_TAGS = ['Bittersweet', 'Raw', 'Nostalgic', 'Tense', 'Hopeful', 'Tender', 'Restless'] as const

function ToolbarItemIcon({ kind }: { kind: StoryboardCardKind | CanvasToolMode }) {
  switch (kind) {
    case 'pointer':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="m5 3 14 9-7 1.5L9 20Z" />
        </svg>
      )
    case 'hand':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 11V6a2 2 0 0 0-4 0v4m0-5a2 2 0 0 0-4 0v5m0-4a2 2 0 0 0-4 0v8c0 4 2.5 7 6.5 7 3.5 0 5.5-2.2 5.5-6v-6a2 2 0 0 0-4 0" />
        </svg>
      )
    case 'arrow':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 17 17 7M9 7h8v8" />
        </svg>
      )
    case 'hook-title':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 5v14M18 5v14M6 12h12" />
        </svg>
      )
    case 'lyrics':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6h16M4 10h12M4 14h14M4 18h9" />
        </svg>
      )
    case 'voice-memo':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0M12 17v4m-4 0h8" />
        </svg>
      )
    case 'chords':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l11-2v13" />
          <circle cx="6" cy="18" r="3" />
          <circle cx="17" cy="16" r="3" />
        </svg>
      )
    case 'feeling':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20s-7-4.5-9-9a5.2 5.2 0 0 1 9-3.6A5.2 5.2 0 0 1 21 11c-2 4.5-9 9-9 9Z" />
        </svg>
      )
    case 'reference':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="m21 16-5-5-6 6-3-3-4 4" />
        </svg>
      )
    case 'sticky-note':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 4h14v11l-5 5H5Z" />
          <path d="M14 20v-5h5" />
        </svg>
      )
    case 'section-frame':
      return (
        <svg aria-hidden="true" width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 4H4v3m13-3h3v3M4 17v3h3m10 0h3v-3" />
          <rect x="7" y="7" width="10" height="10" rx="1" />
        </svg>
      )
  }
}

export function StoryboardFloatingToolbar({
  mode,
  onChangeMode,
  onAddCard,
  arrowStartActive,
}: {
  mode: CanvasToolMode
  onChangeMode: (next: CanvasToolMode) => void
  onAddCard: (kind: StoryboardCardKind) => void
  arrowStartActive?: boolean
}) {
  const modeButtons: { id: CanvasToolMode; label: string }[] = [
    { id: 'pointer', label: 'Pointer' },
    { id: 'hand', label: 'Hand' },
    { id: 'arrow', label: 'Arrow' },
  ]

  return (
    <nav
      aria-label="Storyboard canvas toolbar"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto w-[178px] rounded-2xl border border-line bg-card/95 p-2 shadow-xl backdrop-blur-md"
    >
      <div className="grid grid-cols-3 gap-1 border-b border-line pb-2">
        {modeButtons.map((btn) => {
          const isActive = mode === btn.id
          return (
            <button
              key={btn.id}
              type="button"
              title={btn.label}
              aria-label={btn.label}
              aria-pressed={isActive}
              onClick={() => onChangeMode(btn.id)}
              className={`grid h-10 place-items-center rounded-xl border transition-colors ${
                isActive
                  ? 'border-violet/45 bg-violet/20 text-violet'
                  : 'border-transparent text-ink/85 hover:bg-soft hover:text-ink'
              }`}
            >
              <ToolbarItemIcon kind={btn.id} />
            </button>
          )
        })}
      </div>

      {mode === 'arrow' && (
        <p className="mt-1.5 rounded-lg bg-soft px-2 py-1 text-[10px] font-semibold text-violet">
          {arrowStartActive ? 'Click target card to connect' : 'Click a card to start arrow'}
        </p>
      )}

      <div className="mt-1.5 flex flex-col gap-0.5">
        {CREATION_TOOLS.map((item) => (
          <button
            key={item.kind}
            type="button"
            onClick={() => onAddCard(item.kind)}
            className="flex min-h-9 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[13px] font-semibold text-ink/90 transition-colors hover:bg-soft hover:text-ink"
          >
            <span className="shrink-0 text-muted">
              <ToolbarItemIcon kind={item.kind} />
            </span>
            <span className="truncate">{item.label}</span>
          </button>
        ))}
      </div>
    </nav>
  )
}

export function formatFreeformCardOutput(card: StoryboardFreeformCard): string {
  const title = card.title.trim()
  const text = card.text.trim()
  switch (card.kind) {
    case 'hook-title':
      return [title, text].filter(Boolean).join(' — ')
    case 'lyrics':
      return title && text ? `[${title}] ${text}` : text || title
    case 'voice-memo': {
      const prefix = card.audioName ? `Audio clip "${card.audioName}"` : ''
      return [prefix, text || title].filter(Boolean).join(': ')
    }
    case 'chords':
      return [title, text].filter(Boolean).join(' — ')
    case 'feeling': {
      const tags = card.tags?.length ? card.tags.join(', ') : ''
      if (tags && text) return `${tags}: ${text}`
      return tags || text || title
    }
    case 'reference': {
      const parts = [card.imageName ? `Image: ${card.imageName}` : '', title, text].filter(Boolean)
      return parts.join(' — ')
    }
    case 'sticky-note':
      return text || title
    case 'section-frame':
      return [title, text].filter(Boolean).join(' — ')
  }
}

export function FreeformCanvasCardView({
  card,
  pos,
  isDragging,
  isActive,
  isArrowSource,
  mode,
  onPointerDown,
  onClickCard,
  onPatch,
  onKeep,
  onDelete,
  onRequestDelete,
  onDuplicate,
  onExport,
  onUpdateAi,
  isSyncing,
  isSynced,
  disableSend,
}: {
  card: StoryboardFreeformCard
  pos: { x: number; y: number }
  isDragging: boolean
  isActive: boolean
  isArrowSource: boolean
  mode: CanvasToolMode
  onPointerDown: (e: ReactPointerEvent) => void
  onClickCard: () => void
  onPatch: (patch: Partial<StoryboardFreeformCard>) => void
  onKeep?: () => void
  onDelete: () => void
  onRequestDelete: () => void
  onDuplicate: () => void
  onExport: () => void
  onUpdateAi: (card: StoryboardFreeformCard, formattedOutput: string) => void
  isSyncing: boolean
  isSynced: boolean
  disableSend: boolean
}) {
  const imageInputRef = useRef<HTMLInputElement>(null)
  const audioInputRef = useRef<HTMLInputElement>(null)
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string>('')
  const formattedOutput = formatFreeformCardOutput(card)
  const label = CARD_LABEL_BY_KIND[card.kind]

  if (card.kind === 'sticky-note') {
    return (
      <StickyNote
        title={card.title}
        text={card.text}
        color={card.color}
        source={card.source}
        bodyPlaceholder="Jot down a raw thought or lyric fragment…"
        selected={isActive}
        dragging={isDragging}
        isArrowSource={isArrowSource}
        cursorClass={mode === 'arrow' ? 'cursor-crosshair' : 'cursor-grab'}
        style={{ left: pos.x, top: pos.y }}
        className="absolute w-[min(296px,calc(100vw-48px))] min-h-[220px] touch-none select-none"
        onCardPointerDown={onPointerDown}
        onCardClick={onClickCard}
        onTitleChange={(title) => onPatch({ title })}
        onTextChange={(text) => onPatch({ text })}
        onColorChange={(color) => onPatch({ color })}
        onDuplicate={onDuplicate}
        onExport={onExport}
        onDelete={onRequestDelete}
        onKeep={onKeep}
        onDismiss={onDelete}
        onAskArtuvo={(draft) =>
          onUpdateAi(
            { ...card, title: draft.title, text: draft.text },
            formatFreeformCardOutput({ ...card, title: draft.title, text: draft.text }),
          )
        }
        askDisabled={disableSend}
        isSyncing={isSyncing}
        isSynced={isSynced}
      />
    )
  }

  const isSectionFrame = card.kind === 'section-frame'
  const displaySource = normalizeOwnershipSource(card.source)
  const isAiSuggestion = displaySource === 'AI suggestion'

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onPatch({
          imageDataUrl: reader.result,
          imageName: file.name,
        })
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleAudioUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl)
    const nextUrl = URL.createObjectURL(file)
    setAudioPreviewUrl(nextUrl)
    onPatch({ audioName: file.name })
    e.target.value = ''
  }

  const toggleFeelingTag = (tag: string) => {
    const current = card.tags || []
    const exists = current.includes(tag)
    onPatch({
      tags: exists ? current.filter((t) => t !== tag) : [...current, tag],
    })
  }

  const appendChord = (chord: string) => {
    const current = card.title.trim()
    onPatch({ title: current ? `${current} - ${chord}` : chord })
  }

  const cardWidthClass = isSectionFrame
    ? 'w-[min(360px,calc(100vw-48px))] min-h-[260px]'
    : 'w-[min(296px,calc(100vw-48px))]'

  const surfaceClass = isAiSuggestion
    ? isSectionFrame
      ? 'border-[1.5px] border-dashed border-[var(--tag-ai-ink)] bg-card/50 backdrop-blur-[2px]'
      : 'border-[1.5px] border-dashed border-[var(--tag-ai-ink)] bg-card'
    : isSectionFrame
      ? 'border-2 border-dashed border-violet/45 bg-card/50 backdrop-blur-[2px]'
      : 'border border-line bg-card'

  const interactionRing = isArrowSource
    ? 'ring-2 ring-violet border-violet shadow-xl'
    : isDragging
      ? 'z-30 cursor-grabbing border-violet shadow-xl'
      : isActive
        ? `${isSectionFrame ? 'z-[2]' : 'z-20'} ${isAiSuggestion ? 'ring-1 ring-[var(--tag-ai-ink)]' : 'border-violet/70'} shadow-lg`
        : `${isSectionFrame ? 'z-[1]' : 'z-10'} shadow-[0_3px_10px_rgba(33,16,61,0.06)] hover:border-violet/55 hover:shadow-md`

  return (
    <article
      onPointerDown={onPointerDown}
      onClick={onClickCard}
      style={{ left: pos.x, top: pos.y }}
      className={`absolute flex flex-col justify-between touch-none select-none rounded-2xl p-3.5 transition-shadow ${cardWidthClass} ${surfaceClass} ${interactionRing} ${
        mode === 'arrow' ? 'cursor-crosshair' : mode === 'hand' ? 'cursor-grab' : 'cursor-grab'
      }`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 text-violet">
              <ToolbarItemIcon kind={card.kind} />
            </span>
            <span className="truncate text-[11px] font-extrabold uppercase tracking-wide text-muted">
              {label}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1" data-no-drag="true" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label={`Remove ${label} card`}
              onClick={(e) => {
                e.stopPropagation()
                onDelete()
              }}
              className="grid size-6 place-items-center rounded-md text-xs text-muted hover:bg-soft hover:text-violet"
            >
              ×
            </button>
          </div>
        </div>

        <div className="mt-2">
          <span className={sourceBadgeClass(displaySource)}>{displaySource}</span>
        </div>

        <div
          data-no-drag="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            if (mode !== 'arrow') e.stopPropagation()
          }}
          className="mt-2 space-y-2"
        >
          {card.kind === 'hook-title' && (
            <>
              <input
                type="text"
                value={card.title}
                aria-label="Hook or song title"
                placeholder="Song title or central hook…"
                onChange={(e) => onPatch({ title: e.target.value })}
                className="w-full rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-sm font-extrabold text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
              <textarea
                rows={2}
                value={card.text}
                aria-label="Hook angle or notes"
                placeholder="Why this hook matters or where it lands…"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="block w-full resize-none rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}

          {card.kind === 'lyrics' && (
            <>
              <input
                type="text"
                value={card.title}
                aria-label="Lyric section label"
                placeholder="Section (e.g. Verse 1, Chorus)…"
                onChange={(e) => onPatch({ title: e.target.value })}
                className="w-full rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1 text-xs font-bold text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
              <textarea
                rows={4}
                value={card.text}
                aria-label="Lyrics draft"
                placeholder="Write or paste lyric lines…"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="block w-full resize-y rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs leading-relaxed text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}

          {card.kind === 'voice-memo' && (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleAudioUpload}
                />
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="inline-flex min-h-7 items-center gap-1.5 rounded-lg border border-line bg-bg px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-violet/60 hover:text-violet"
                >
                  <Icon name="attach" size={12} />
                  {card.audioName ? 'Replace audio' : 'Attach voice memo'}
                </button>
                {card.audioName && (
                  <span className="max-w-[140px] truncate rounded bg-soft px-1.5 py-0.5 text-[10px] font-semibold text-violet">
                    {card.audioName}
                  </span>
                )}
              </div>
              {audioPreviewUrl && (
                <audio controls src={audioPreviewUrl} className="h-8 w-full" />
              )}
              <textarea
                rows={2}
                value={card.text}
                aria-label="Voice memo notes"
                placeholder="Describe the melody hum, rhythm, or vibe…"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="block w-full resize-none rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}

          {card.kind === 'chords' && (
            <>
              <div className="flex flex-wrap gap-1">
                {QUICK_CHORDS.map((chord) => (
                  <button
                    key={chord}
                    type="button"
                    onClick={() => appendChord(chord)}
                    className="rounded-md border border-line bg-bg px-1.5 py-0.5 text-[11px] font-bold text-ink hover:border-violet/60 hover:text-violet"
                  >
                    {chord}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={card.title}
                aria-label="Chord progression"
                placeholder="e.g. Am - F - C - G"
                onChange={(e) => onPatch({ title: e.target.value })}
                className="w-full rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs font-bold text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
              <input
                type="text"
                value={card.text}
                aria-label="Voicing or groove note"
                placeholder="Feel / strum / voicing note…"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="w-full rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1 text-xs text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}

          {card.kind === 'feeling' && (
            <>
              <div className="flex flex-wrap gap-1">
                {FEELING_TAGS.map((tag) => {
                  const selected = Boolean(card.tags?.includes(tag))
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleFeelingTag(tag)}
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors ${
                        selected
                          ? 'border-violet/60 bg-soft text-violet'
                          : 'border-line bg-bg text-muted hover:text-ink'
                      }`}
                    >
                      {tag}
                    </button>
                  )
                })}
              </div>
              <textarea
                rows={2}
                value={card.text}
                aria-label="Feeling description"
                placeholder="What emotional shift are you chasing here?"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="block w-full resize-none rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}

          {card.kind === 'reference' && (
            <>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageUpload}
              />
              {card.imageDataUrl ? (
                <div className="relative overflow-hidden rounded-lg border border-line">
                  <img
                    src={card.imageDataUrl}
                    alt={card.imageName || 'Uploaded reference'}
                    className="max-h-36 w-full object-cover"
                  />
                  <div className="flex items-center justify-between gap-2 bg-card/90 px-2 py-1 text-[10px]">
                    <span className="truncate text-muted">{card.imageName}</span>
                    <button
                      type="button"
                      onClick={() => onPatch({ imageDataUrl: undefined, imageName: undefined })}
                      className="font-semibold text-violet hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-ink/[0.025] px-2.5 py-2.5 text-[11px] font-semibold text-muted hover:border-violet/60 hover:text-violet"
                >
                  <ToolbarItemIcon kind="reference" />
                  Upload reference image
                </button>
              )}
              <input
                type="text"
                value={card.title}
                aria-label="Reference title or link"
                placeholder="Track, film, or visual link…"
                onChange={(e) => onPatch({ title: e.target.value })}
                className="w-full rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1 text-xs font-semibold text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
              <textarea
                rows={2}
                value={card.text}
                aria-label="Reference notes"
                placeholder="What texture or mood to borrow…"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="block w-full resize-none rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}

          {card.kind === 'section-frame' && (
            <>
              <input
                type="text"
                value={card.title}
                aria-label="Section frame title"
                placeholder="Frame name (e.g. Bridge, Chorus)…"
                onChange={(e) => onPatch({ title: e.target.value })}
                className="w-full rounded-lg border border-line bg-bg/70 px-2.5 py-1 text-sm font-extrabold text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
              <textarea
                rows={5}
                value={card.text}
                aria-label="Section frame notes"
                placeholder="Group ideas or sketch what happens in this section…"
                onChange={(e) => onPatch({ text: e.target.value })}
                className="block w-full resize-y rounded-lg border border-line/70 bg-bg/40 px-2.5 py-1.5 text-xs leading-relaxed text-ink outline-none placeholder:text-muted/70 focus:border-violet"
              />
            </>
          )}
        </div>
      </div>

      {isAiSuggestion && (
        <div
          data-no-drag="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="mt-2.5 flex items-center gap-2 border-t border-line/70 pt-2"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onKeep?.()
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
              onDelete()
            }}
            className="inline-flex min-h-8 items-center rounded-lg px-2 text-xs font-bold text-muted transition-colors hover:bg-soft hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      )}

      <div
        data-no-drag="true"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        className="mt-2.5 flex items-center justify-between gap-2 border-t border-line/70 pt-2"
      >
        <span aria-live="polite" className="text-[11px] font-semibold text-muted">
          {isSyncing ? 'Updating…' : isSynced ? 'Sent to AI' : ''}
        </span>
        <button
          type="button"
          disabled={!formattedOutput.trim() || disableSend}
          onClick={() => onUpdateAi(card, formattedOutput)}
          className="inline-flex min-h-7 items-center gap-1 rounded-lg bg-soft px-2.5 py-1 text-[11px] font-bold text-violet transition-colors hover:bg-violet/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="up" size={11} />
          {isSyncing ? 'Updating…' : 'Update AI'}
        </button>
      </div>
    </article>
  )
}

export function StoryboardArrowsLayer({
  arrows,
  nodeCenters,
  onDeleteArrow,
}: {
  arrows: StoryboardArrowEdge[]
  nodeCenters: Map<string, { x: number; y: number }>
  onDeleteArrow: (arrowId: string) => void
}) {
  if (arrows.length === 0) return null

  return (
    <svg
      aria-label="Storyboard card connectors"
      className="pointer-events-none absolute inset-0 z-[5] h-full w-full overflow-visible"
    >
      <defs>
        <marker
          id="storyboard-arrowhead"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--violet)" />
        </marker>
      </defs>
      {arrows.map((arrow) => {
        const from = nodeCenters.get(arrow.fromId)
        const to = nodeCenters.get(arrow.toId)
        if (!from || !to) return null
        const dx = to.x - from.x
        const dy = to.y - from.y
        const dist = Math.hypot(dx, dy) || 1
        // Shorten endpoints slightly so arrowheads sit cleanly outside center
        const trim = Math.min(36, dist * 0.25)
        const x1 = from.x + (dx / dist) * trim
        const y1 = from.y + (dy / dist) * trim
        const x2 = to.x - (dx / dist) * trim
        const y2 = to.y - (dy / dist) * trim
        const mx = (x1 + x2) / 2
        const my = (y1 + y2) / 2

        return (
          <g key={arrow.id}>
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="var(--violet)"
              strokeOpacity={0.75}
              strokeWidth={2}
              markerEnd="url(#storyboard-arrowhead)"
            />
            <g
              className="pointer-events-auto cursor-pointer opacity-80 hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation()
                onDeleteArrow(arrow.id)
              }}
            >
              <circle cx={mx} cy={my} r={9} fill="var(--card)" stroke="var(--line)" strokeWidth={1.25} />
              <text
                x={mx}
                y={my + 3.5}
                textAnchor="middle"
                fontSize={11}
                fontWeight="bold"
                fill="var(--muted)"
              >
                ×
              </text>
            </g>
          </g>
        )
      })}
    </svg>
  )
}
