import { useRef, useState, type DragEvent } from 'react'
import { Icon } from './art'
import type { StoryboardToolId } from './ai/types'
import type {
  MusicProjectData,
  PhaseCurvePoint,
  RhymeSchemeOption,
  StoryboardToolState,
} from './studio'
import type { StoryboardToolCard } from './storyboardTools'

const SECTION_PRESETS = ['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Outro'] as const
const RHYME_SCHEMES: RhymeSchemeOption[] = ['AABB', 'ABAB', 'ABCABC', 'Sonnet']
const SENSORY_OPTIONS = ['Sight', 'Sound', 'Touch', 'Smell', 'Taste', 'Physical Sensation'] as const

const RHYME_LABELS: Record<RhymeSchemeOption, [string, string, string, string]> = {
  AABB: ['A', 'A', 'B', 'B'],
  ABAB: ['A', 'B', 'A', 'B'],
  ABCABC: ['A', 'B', 'C', 'A'],
  Sonnet: ['A', 'B', 'A', 'B'],
}

const DEFAULT_BLOCKS = ['Verse 1', 'Chorus', 'Verse 2']

const DEFAULT_PHASE_CURVE: PhaseCurvePoint[] = [
  { id: 'pc-1', section: 'Verse 1', intensity: 3 },
  { id: 'pc-2', section: 'Pre-Chorus', intensity: 6 },
  { id: 'pc-3', section: 'Chorus', intensity: 9 },
]

export function getBlockMapperBlocks(state?: StoryboardToolState): string[] {
  return state?.blockMapper ?? DEFAULT_BLOCKS
}

export function getPhaseCurvePoints(state?: StoryboardToolState): PhaseCurvePoint[] {
  return state?.phaseCurve ?? DEFAULT_PHASE_CURVE
}

export function getRhymeValidatorState(state?: StoryboardToolState): {
  scheme: RhymeSchemeOption
  lines: [string, string, string, string]
} {
  return state?.rhymeValidator ?? { scheme: 'ABAB', lines: ['', '', '', ''] }
}

export function getSensoryChecklistState(state?: StoryboardToolState): {
  checked: string[]
  detail: string
} {
  return state?.sensoryChecklist ?? { checked: [], detail: '' }
}

export function getHookHighlighterState(state?: StoryboardToolState): {
  lyrics: string
  hook: string
} {
  return state?.hookHighlighter ?? { lyrics: '', hook: '' }
}

export function formatToolOutput(toolId: StoryboardToolId, state?: StoryboardToolState): string {
  switch (toolId) {
    case 'block-mapper': {
      const blocks = getBlockMapperBlocks(state)
      return blocks.join(' -> ')
    }
    case 'phase-curve': {
      const points = getPhaseCurvePoints(state)
      return points.map((p) => `${p.section}: Intensity ${p.intensity}`).join(' -> ')
    }
    case 'rhyme-scheme-validator': {
      const { scheme, lines } = getRhymeValidatorState(state)
      const nonEmpty = lines.map((l) => l.trim()).filter(Boolean)
      if (nonEmpty.length === 0) return ''
      return `${scheme}: ${nonEmpty.join(', ')}`
    }
    case 'sensory-checklist': {
      const { checked, detail } = getSensoryChecklistState(state)
      const trimmedDetail = detail.trim()
      if (checked.length > 0 && trimmedDetail) {
        return `Checked ${checked.join(', ')}: ${trimmedDetail}`
      }
      if (checked.length > 0) {
        return `Checked ${checked.join(', ')}`
      }
      if (trimmedDetail) {
        return trimmedDetail
      }
      return ''
    }
    case 'hook-highlighter': {
      const { hook } = getHookHighlighterState(state)
      return hook.trim()
    }
  }
}

function nextSectionLabel(base: string, existing: string[]): string {
  if (base === 'Verse') {
    const verseNums = existing
      .map((item) => item.match(/^Verse\s+(\d+)$/i)?.[1])
      .filter(Boolean)
      .map(Number)
    const nextNum = verseNums.length > 0 ? Math.max(...verseNums) + 1 : 1
    return `Verse ${nextNum}`
  }
  const exactCount = existing.filter(
    (item) => item.toLowerCase() === base.toLowerCase() || item.toLowerCase().startsWith(`${base.toLowerCase()} `),
  ).length
  return exactCount === 0 ? base : `${base} ${exactCount + 1}`
}

function extractEndWord(line: string): string {
  const cleaned = line.trim().replace(/[^a-zA-Z0-9'\s-]/g, '').trim()
  if (!cleaned) return ''
  const parts = cleaned.split(/\s+/)
  return parts[parts.length - 1] || ''
}

function BlockMapperTool({
  blocks,
  onChange,
}: {
  blocks: string[]
  onChange: (nextBlocks: string[]) => void
}) {
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  const addBlock = (base: string) => {
    onChange([...blocks, nextSectionLabel(base, blocks)])
  }

  const moveBlock = (from: number, to: number) => {
    if (to < 0 || to >= blocks.length || from === to) return
    const next = [...blocks]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onChange(next)
  }

  const removeBlock = (idx: number) => {
    onChange(blocks.filter((_, i) => i !== idx))
  }

  const handleDragStart = (e: DragEvent, idx: number) => {
    e.stopPropagation()
    setDragIndex(idx)
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', String(idx))
  }

  const handleDrop = (e: DragEvent, idx: number) => {
    e.preventDefault()
    e.stopPropagation()
    if (dragIndex !== null && dragIndex !== idx) {
      moveBlock(dragIndex, idx)
    }
    setDragIndex(null)
    setOverIndex(null)
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1">
        {SECTION_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => addBlock(preset)}
            className="inline-flex min-h-6 items-center gap-0.5 rounded-md border border-line bg-bg px-2 py-0.5 text-[11px] font-semibold text-ink transition-colors hover:border-violet/55 hover:bg-soft hover:text-violet"
          >
            <span aria-hidden="true">+</span>
            {preset}
          </button>
        ))}
      </div>

      {blocks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-3 py-3 text-center text-[11px] text-muted">
          Click a section above to build your song order.
        </p>
      ) : (
        <ul className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
          {blocks.map((block, idx) => (
            <li
              key={`${block}-${idx}`}
              draggable
              onDragStart={(e) => handleDragStart(e, idx)}
              onDragOver={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (overIndex !== idx) setOverIndex(idx)
              }}
              onDragLeave={() => {
                if (overIndex === idx) setOverIndex(null)
              }}
              onDrop={(e) => handleDrop(e, idx)}
              onDragEnd={() => {
                setDragIndex(null)
                setOverIndex(null)
              }}
              className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                overIndex === idx && dragIndex !== idx
                  ? 'border-violet bg-soft'
                  : dragIndex === idx
                    ? 'border-violet/50 bg-ink/[0.04] opacity-60'
                    : 'border-line bg-ink/[0.03]'
              }`}
            >
              <span className="flex min-w-0 cursor-grab items-center gap-2">
                <span aria-hidden="true" className="text-[11px] text-muted select-none">
                  ⋮⋮
                </span>
                <span className="text-[10px] font-bold text-muted">{idx + 1}.</span>
                <span className="truncate font-semibold text-ink">{block}</span>
              </span>
              <span className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label={`Move ${block} up`}
                  disabled={idx === 0}
                  onClick={() => moveBlock(idx, idx - 1)}
                  className="grid size-5 place-items-center rounded text-[11px] text-muted hover:bg-soft hover:text-ink disabled:opacity-30"
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move ${block} down`}
                  disabled={idx === blocks.length - 1}
                  onClick={() => moveBlock(idx, idx + 1)}
                  className="grid size-5 place-items-center rounded text-[11px] text-muted hover:bg-soft hover:text-ink disabled:opacity-30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${block}`}
                  onClick={() => removeBlock(idx)}
                  className="grid size-5 place-items-center rounded text-[11px] text-muted hover:bg-soft hover:text-violet"
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function PhaseCurveTool({
  points,
  blockMapperBlocks,
  onChange,
}: {
  points: PhaseCurvePoint[]
  blockMapperBlocks?: string[]
  onChange: (nextPoints: PhaseCurvePoint[]) => void
}) {
  const [newSection, setNewSection] = useState('Bridge')

  const updateIntensity = (id: string, intensity: number) => {
    onChange(points.map((p) => (p.id === id ? { ...p, intensity } : p)))
  }

  const addPoint = () => {
    const label = nextSectionLabel(
      newSection,
      points.map((p) => p.section),
    )
    onChange([...points, { id: `pc-${Date.now()}`, section: label, intensity: 5 }])
  }

  const removePoint = (id: string) => {
    if (points.length <= 1) return
    onChange(points.filter((p) => p.id !== id))
  }

  const syncFromBlocks = () => {
    if (!blockMapperBlocks?.length) return
    const next = blockMapperBlocks.map((sec, idx) => {
      const existing = points.find((p) => p.section.toLowerCase() === sec.toLowerCase())
      return {
        id: existing?.id || `pc-${idx}-${sec}`,
        section: sec,
        intensity: existing?.intensity ?? (sec.toLowerCase().includes('chorus') ? 8 : 4),
      }
    })
    onChange(next)
  }

  const svgW = 280
  const svgH = 64
  const padX = 16
  const padY = 10
  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? svgW / 2
        : padX + (idx / (points.length - 1)) * (svgW - padX * 2)
    const y = padY + ((10 - p.intensity) / 9) * (svgH - padY * 2)
    return { x, y, point: p }
  })
  const linePath = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x} ${c.y}`).join(' ')
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${svgH - 4} L ${coords[0].x} ${svgH - 4} Z`
      : ''

  return (
    <div className="space-y-2.5">
      <div className="rounded-xl border border-line bg-ink/[0.03] px-2.5 py-2">
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-14 w-full overflow-visible" aria-hidden="true">
          {[1, 5, 10].map((level) => {
            const y = padY + ((10 - level) / 9) * (svgH - padY * 2)
            return (
              <line
                key={level}
                x1={padX}
                x2={svgW - padX}
                y1={y}
                y2={y}
                stroke="var(--line)"
                strokeDasharray="2 3"
                strokeWidth={1}
              />
            )
          })}
          {areaPath && <path d={areaPath} fill="var(--violet)" fillOpacity={0.12} />}
          {coords.length > 1 && (
            <path d={linePath} fill="none" stroke="var(--violet)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          )}
          {coords.map((c) => (
            <circle key={c.point.id} cx={c.x} cy={c.y} r={4} fill="var(--gold)" stroke="var(--card)" strokeWidth={1.5} />
          ))}
        </svg>
      </div>

      <div className="max-h-44 space-y-2 overflow-y-auto pr-0.5">
        {points.map((point) => (
          <div key={point.id} className="space-y-1 rounded-lg border border-line bg-ink/[0.025] px-2.5 py-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-semibold text-ink">{point.section}</span>
              <span className="flex items-center gap-1.5">
                <span className="rounded bg-soft px-1.5 py-0.5 text-[10px] font-bold text-violet">
                  Intensity {point.intensity}/10
                </span>
                {points.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove ${point.section}`}
                    onClick={() => removePoint(point.id)}
                    className="grid size-4 place-items-center rounded text-[11px] text-muted hover:text-violet"
                  >
                    ×
                  </button>
                )}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={point.intensity}
              aria-label={`${point.section} intensity`}
              onChange={(e) => updateIntensity(point.id, Number(e.target.value))}
              className="h-1.5 w-full cursor-pointer accent-violet"
            />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <select
            value={newSection}
            aria-label="Add section to phase curve"
            onChange={(e) => setNewSection(e.target.value)}
            className="rounded-md border border-line bg-bg px-1.5 py-1 text-[11px] font-medium text-ink outline-none focus:border-violet"
          >
            {SECTION_PRESETS.map((preset) => (
              <option key={preset} value={preset}>
                {preset}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={addPoint}
            className="rounded-md border border-line bg-bg px-2 py-1 text-[11px] font-semibold text-ink hover:border-violet/55 hover:text-violet"
          >
            + Section
          </button>
        </div>
        {blockMapperBlocks && blockMapperBlocks.length > 0 && (
          <button
            type="button"
            onClick={syncFromBlocks}
            className="text-[11px] font-semibold text-muted hover:text-violet"
          >
            Sync blocks
          </button>
        )}
      </div>
    </div>
  )
}

function RhymeSchemeValidatorTool({
  value,
  onChange,
}: {
  value: { scheme: RhymeSchemeOption; lines: [string, string, string, string] }
  onChange: (next: { scheme: RhymeSchemeOption; lines: [string, string, string, string] }) => void
}) {
  const pattern = RHYME_LABELS[value.scheme]

  const setLine = (idx: 0 | 1 | 2 | 3, text: string) => {
    const nextLines: [string, string, string, string] = [...value.lines] as [
      string,
      string,
      string,
      string,
    ]
    nextLines[idx] = text
    onChange({ ...value, lines: nextLines })
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-semibold text-muted" htmlFor="rhyme-scheme-select">
          Rhyme scheme
        </label>
        <select
          id="rhyme-scheme-select"
          value={value.scheme}
          onChange={(e) => onChange({ ...value, scheme: e.target.value as RhymeSchemeOption })}
          className="rounded-lg border border-line bg-bg px-2.5 py-1 text-xs font-bold text-ink outline-none focus:border-violet"
        >
          {RHYME_SCHEMES.map((scheme) => (
            <option key={scheme} value={scheme}>
              {scheme}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-1.5">
        {([0, 1, 2, 3] as const).map((idx) => {
          const tag = pattern[idx]
          const endWord = extractEndWord(value.lines[idx])
          return (
            <div
              key={idx}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-ink/[0.03] px-2 py-1 focus-within:border-violet/60"
            >
              <span
                className={`grid size-5 shrink-0 place-items-center rounded text-[10px] font-extrabold ${
                  tag === 'A'
                    ? 'bg-violet/15 text-violet'
                    : tag === 'B'
                      ? 'bg-gold/20 text-ink'
                      : 'bg-soft text-ink'
                }`}
              >
                {tag}
              </span>
              <input
                type="text"
                value={value.lines[idx]}
                aria-label={`Line ${idx + 1} (${tag})`}
                placeholder={`Line ${idx + 1}…`}
                onChange={(e) => setLine(idx, e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-muted/70"
              />
              {endWord && (
                <span className="shrink-0 rounded bg-soft px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  {endWord}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function SensoryChecklistTool({
  value,
  onChange,
}: {
  value: { checked: string[]; detail: string }
  onChange: (next: { checked: string[]; detail: string }) => void
}) {
  const toggleSense = (sense: string) => {
    const exists = value.checked.includes(sense)
    const nextChecked = exists
      ? value.checked.filter((item) => item !== sense)
      : [...value.checked, sense]
    onChange({ ...value, checked: nextChecked })
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-1.5">
        {SENSORY_OPTIONS.map((sense) => {
          const isChecked = value.checked.includes(sense)
          return (
            <label
              key={sense}
              className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                isChecked
                  ? 'border-violet/65 bg-soft text-violet'
                  : 'border-line bg-ink/[0.025] text-ink hover:border-violet/35'
              }`}
            >
              <input
                type="checkbox"
                checked={isChecked}
                onChange={() => toggleSense(sense)}
                className="size-3.5 shrink-0 accent-violet"
              />
              <span className="truncate">{sense}</span>
            </label>
          )
        })}
      </div>

      <input
        type="text"
        value={value.detail}
        aria-label="Specific sensory detail"
        placeholder="Specific sensory detail (e.g., cold brace on bone)…"
        onChange={(e) => onChange({ ...value, detail: e.target.value })}
        className="w-full rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-muted/70 focus:border-violet"
      />
    </div>
  )
}

function HookHighlighterTool({
  value,
  onChange,
}: {
  value: { lyrics: string; hook: string }
  onChange: (next: { lyrics: string; hook: string }) => void
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const tagSelectedAsHook = () => {
    const el = textareaRef.current
    const lyrics = value.lyrics
    if (!lyrics.trim()) return

    if (el) {
      const start = el.selectionStart ?? 0
      const end = el.selectionEnd ?? 0
      if (end > start) {
        const selected = lyrics.slice(start, end).trim()
        if (selected) {
          onChange({ ...value, hook: selected })
          return
        }
      }
      // Fall back to the line where the cursor sits
      const beforeCursor = lyrics.slice(0, start)
      const lineStart = beforeCursor.lastIndexOf('\n') + 1
      const nextNewline = lyrics.indexOf('\n', start)
      const lineEnd = nextNewline === -1 ? lyrics.length : nextNewline
      const cursorLine = lyrics.slice(lineStart, lineEnd).trim()
      if (cursorLine) {
        onChange({ ...value, hook: cursorLine })
        return
      }
    }

    const firstNonEmpty = lyrics
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean)
    if (firstNonEmpty) {
      onChange({ ...value, hook: firstNonEmpty })
    }
  }

  return (
    <div className="space-y-2">
      <textarea
        ref={textareaRef}
        rows={3}
        value={value.lyrics}
        aria-label="Lyrics for hook highlighter"
        placeholder="Paste lyrics, highlight a phrase or line, then click Tag as Hook…"
        onChange={(e) => onChange({ ...value, lyrics: e.target.value })}
        className="block w-full resize-none rounded-lg border border-line bg-ink/[0.03] px-2.5 py-1.5 text-xs leading-relaxed text-ink outline-none placeholder:text-muted/70 focus:border-violet"
      />

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          disabled={!value.lyrics.trim()}
          onClick={tagSelectedAsHook}
          className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-violet/45 bg-soft px-2.5 py-1 text-[11px] font-bold text-violet transition-colors hover:bg-violet/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="sparkle" size={11} />
          Tag as Hook
        </button>
        {value.hook && (
          <button
            type="button"
            onClick={() => onChange({ ...value, hook: '' })}
            className="text-[11px] font-semibold text-muted hover:text-ink"
          >
            Clear tag
          </button>
        )}
      </div>

      {value.hook ? (
        <div className="rounded-lg border border-violet/40 bg-soft/70 px-2.5 py-1.5 text-xs">
          <span className="mr-1.5 text-[10px] font-extrabold uppercase tracking-wide text-violet">
            Hook
          </span>
          <mark className="rounded bg-violet/20 px-1 py-0.5 font-semibold text-ink">
            {value.hook}
          </mark>
        </div>
      ) : (
        <p className="text-[11px] text-muted">
          Select a phrase or line above, then click Tag as Hook.
        </p>
      )}
    </div>
  )
}

export function InteractiveStoryboardToolBody({
  tool,
  music,
  onPatchToolState,
  onUpdateAi,
  isSyncing,
  isSynced,
  disableSend,
}: {
  tool: StoryboardToolCard
  music: MusicProjectData
  onPatchToolState: (patch: Partial<StoryboardToolState>) => void
  onUpdateAi: (tool: StoryboardToolCard, formattedOutput: string) => void
  isSyncing: boolean
  isSynced: boolean
  disableSend: boolean
}) {
  const state = music.storyboardToolState
  const formattedOutput = formatToolOutput(tool.id, state)

  return (
    <div
      data-no-drag="true"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="mt-2.5 space-y-2.5 border-t border-line pt-2.5"
    >
      {tool.id === 'block-mapper' && (
        <BlockMapperTool
          blocks={getBlockMapperBlocks(state)}
          onChange={(blockMapper) => onPatchToolState({ blockMapper })}
        />
      )}
      {tool.id === 'phase-curve' && (
        <PhaseCurveTool
          points={getPhaseCurvePoints(state)}
          blockMapperBlocks={state?.blockMapper}
          onChange={(phaseCurve) => onPatchToolState({ phaseCurve })}
        />
      )}
      {tool.id === 'rhyme-scheme-validator' && (
        <RhymeSchemeValidatorTool
          value={getRhymeValidatorState(state)}
          onChange={(rhymeValidator) => onPatchToolState({ rhymeValidator })}
        />
      )}
      {tool.id === 'sensory-checklist' && (
        <SensoryChecklistTool
          value={getSensoryChecklistState(state)}
          onChange={(sensoryChecklist) => onPatchToolState({ sensoryChecklist })}
        />
      )}
      {tool.id === 'hook-highlighter' && (
        <HookHighlighterTool
          value={getHookHighlighterState(state)}
          onChange={(hookHighlighter) => onPatchToolState({ hookHighlighter })}
        />
      )}

      <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2">
        <span aria-live="polite" className="text-[11px] font-semibold text-muted">
          {isSyncing ? 'Updating…' : isSynced ? 'Sent to AI' : tool.category}
        </span>
        <button
          type="button"
          disabled={!formattedOutput.trim() || disableSend}
          onClick={() => onUpdateAi(tool, formattedOutput)}
          className="inline-flex min-h-7 items-center gap-1 rounded-lg bg-soft px-2.5 py-1 text-[11px] font-bold text-violet transition-colors hover:bg-violet/15 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Icon name="up" size={11} />
          {isSyncing ? 'Updating…' : 'Update AI'}
        </button>
      </div>
    </div>
  )
}
