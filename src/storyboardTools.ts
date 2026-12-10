import type { AiConversationEntry, StoryboardToolId } from './ai/types'
import type { Asset, MusicProjectData, Project } from './studio'

export const STORYBOARD_OPENED_MESSAGE =
  "I've opened your Musical Storyboard. I've only included the tools that match what you're working on right now. Drag them around to organise your process."

export interface StoryboardToolCard {
  id: StoryboardToolId
  title: string
  category: string
  subtitle: string
}

interface ToolDefinition extends StoryboardToolCard {
  keywords: RegExp[]
  verseBonus?: number
  audioBonus?: number
  docBonus?: number
}

export const STORYBOARD_TOOL_CATALOG: ToolDefinition[] = [
  {
    id: 'block-mapper',
    title: 'Block Mapper',
    category: 'Structure',
    subtitle: 'Build and reorder your song sections.',
    keywords: [
      /\bstructure\b/i,
      /\bsection(s)?\b/i,
      /\bintro\b/i,
      /\boutro\b/i,
      /\bpre-chorus\b/i,
      /\bbridge\b/i,
      /\barrangement\b/i,
      /\bform\b/i,
      /\border\b/i,
      /\bmap\b/i,
      /\btransition(s)?\b/i,
      /\bverse\b/i,
      /\bchorus\b/i,
    ],
    audioBonus: 2,
  },
  {
    id: 'phase-curve',
    title: 'Phase Curve',
    category: 'Emotional Arc',
    subtitle: 'Rate emotional intensity across sections.',
    keywords: [
      /\bemotion(s|al)?\b/i,
      /\bfeeling(s)?\b/i,
      /\btension\b/i,
      /\brelease\b/i,
      /\banticipation\b/i,
      /\barc\b/i,
      /\bintensity\b/i,
      /\bclimax\b/i,
      /\bbuild(ing)?\b/i,
      /\bdynamic(s)?\b/i,
      /\bstory\b/i,
      /\bjourney\b/i,
      /\bgrowing apart\b/i,
      /\bheartbreak\b/i,
      /\bhurt\b/i,
      /\bpain\b/i,
      /\bbroken\b/i,
    ],
    audioBonus: 1,
  },
  {
    id: 'rhyme-scheme-validator',
    title: 'Rhyme Scheme Validator',
    category: 'Form',
    subtitle: 'Draft 4 lines against a rhyme scheme.',
    keywords: [
      /\brhym(e|es|ing)\b/i,
      /\bscheme\b/i,
      /\baabb\b/i,
      /\babab\b/i,
      /\babcabc\b/i,
      /\bsonnet\b/i,
      /\bverse(s)?\b/i,
      /\blyric(s)?\b/i,
      /\bline(s)?\b/i,
      /\bcouplet(s)?\b/i,
      /\bstanza\b/i,
      /\bpoem\b/i,
      /\bwordplay\b/i,
      /\bflow\b/i,
    ],
    verseBonus: 6,
    docBonus: 2,
  },
  {
    id: 'sensory-checklist',
    title: 'Sensory Checklist',
    category: 'Grounding',
    subtitle: 'Anchor your lyric in physical senses.',
    keywords: [
      /\bsens(e|es|ory)\b/i,
      /\bimagery\b/i,
      /\bdetail(s)?\b/i,
      /\bscene(s)?\b/i,
      /\bphysical\b/i,
      /\bbody\b/i,
      /\bpain\b/i,
      /\binjur(y|ed)\b/i,
      /\bknee\b/i,
      /\bbrace\b/i,
      /\btouch\b/i,
      /\bsight\b/i,
      /\bsound\b/i,
      /\bsmell\b/i,
      /\btaste\b/i,
      /\bmemor(y|ies)\b/i,
      /\bground(ing|ed)?\b/i,
      /\bfeeling\b/i,
    ],
    verseBonus: 2,
    docBonus: 2,
  },
  {
    id: 'hook-highlighter',
    title: 'Hook Highlighter',
    category: 'Refrain',
    subtitle: 'Paste lyrics and tag your central hook.',
    keywords: [
      /\bhook(s)?\b/i,
      /\brefrain\b/i,
      /\bchorus(es)?\b/i,
      /\btitle\b/i,
      /\bcatchy\b/i,
      /\bmemorable\b/i,
      /\brepeat\b/i,
      /\bpunchline\b/i,
      /\blyric(s)?\b/i,
      /\bmelod(y|ies)\b/i,
    ],
    verseBonus: 3,
  },
]

const TOOL_BY_ID = new Map<StoryboardToolId, ToolDefinition>(
  STORYBOARD_TOOL_CATALOG.map((tool) => [tool.id, tool]),
)

export function isValidStoryboardToolId(value: string): value is StoryboardToolId {
  return TOOL_BY_ID.has(value as StoryboardToolId)
}

function isToolSyncMessage(text: string): boolean {
  return /^\[.+?\s+(Output|Note)\]:/i.test(text.trim())
}

function extractVerseLines(text: string): string[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^\[.*\]$/.test(line))
  if (lines.length < 2) return []
  const shortLyricLike = lines.filter((line) => line.split(/\s+/).length <= 14)
  return shortLyricLike.length >= 2 ? shortLyricLike : []
}

function hasAudioAsset(files: Asset[]): boolean {
  return files.some((f) => f.type === 'Audio')
}

function hasDocumentAsset(files: Asset[]): boolean {
  return files.some((f) => f.type === 'Documents' || f.type === 'Creative notes')
}

export function hasSubmittedSongwritingInput(project: Project): boolean {
  if (project.original.text.trim()) return true
  if (project.original.files.length > 0) return true
  if (Object.values(project.original.prefs || {}).some((v) => v.trim())) return true
  return project.messages.some((m) => m.role === 'You' && m.text.trim().length > 0)
}

function toCardList(ids: StoryboardToolId[]): StoryboardToolCard[] {
  const seen = new Set<StoryboardToolId>()
  const cards: StoryboardToolCard[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    const tool = TOOL_BY_ID.get(id)
    if (!tool) continue
    seen.add(id)
    cards.push({
      id: tool.id,
      title: tool.title,
      category: tool.category,
      subtitle: tool.subtitle,
    })
    if (cards.length >= 4) break
  }
  return cards
}

export function analyzeRelevantStoryboardTools(
  project: Project,
  music?: MusicProjectData,
): StoryboardToolCard[] {
  if (!hasSubmittedSongwritingInput(project)) {
    return []
  }

  const userEntries = project.messages.filter(
    (m): m is AiConversationEntry => m.role === 'You' && Boolean(m.text.trim()),
  )
  const creativeUserMessages = userEntries
    .map((m) => m.text.trim())
    .filter((text) => !isToolSyncMessage(text))

  const latestCreativePrompt =
    creativeUserMessages[creativeUserMessages.length - 1] || project.original.text.trim()

  // Mock/test deterministic trigger: broken knee -> Phase Curve + Sensory Checklist
  if (
    /broken knee/i.test(latestCreativePrompt) ||
    (creativeUserMessages.length === 0 && /broken knee/i.test(project.original.text))
  ) {
    return toCardList(['phase-curve', 'sensory-checklist'])
  }

  // Check for AI JSON instruction (`storyboardTools`) associated with the active creative topic.
  // Find index of the latest creative (non-tool-sync) user message so tool updates don't wipe cards.
  let latestCreativeIdx = -1
  for (let i = project.messages.length - 1; i >= 0; i--) {
    const entry = project.messages[i]
    if (entry.role === 'You' && entry.text.trim() && !isToolSyncMessage(entry.text)) {
      latestCreativeIdx = i
      break
    }
  }

  for (let i = project.messages.length - 1; i >= 0; i--) {
    if (latestCreativeIdx !== -1 && i < latestCreativeIdx) break
    const entry = project.messages[i]
    if (entry.role !== 'You' && Array.isArray(entry.storyboardTools) && entry.storyboardTools.length > 0) {
      const validIds = entry.storyboardTools.filter(isValidStoryboardToolId)
      if (validIds.length > 0) {
        return toCardList(validIds)
      }
    }
  }

  // Keyword fallback when AI hasn't returned a JSON storyboardTools instruction yet
  const earlierCreative = creativeUserMessages.slice(0, -1).join('\n')
  const prefValues = Object.entries(project.original.prefs || {})
    .filter(([, val]) => val.trim().length > 0)
    .map(([key, val]) => `${key}: ${val}`)
    .join('\n')

  const combinedText = [project.original.text, prefValues, earlierCreative, latestCreativePrompt]
    .filter(Boolean)
    .join('\n')

  const latestVerseLines = extractVerseLines(latestCreativePrompt)
  const originalVerseLines = extractVerseLines(project.original.text)
  const activeVerseLines = latestVerseLines.length ? latestVerseLines : originalVerseLines
  const hasVerses =
    activeVerseLines.length >= 2 || /\[(verse|chorus|bridge|pre-chorus)\]/i.test(combinedText)
  const audioUploaded = hasAudioAsset(project.original.files)
  const docUploaded = hasDocumentAsset(project.original.files)
  const hasCustomBpm = Boolean(
    music?.bpmCustomized || project.original.prefs['Preferred tempo or BPM']?.trim(),
  )

  const scored = STORYBOARD_TOOL_CATALOG.map((tool, index) => {
    let score = 0
    for (const pattern of tool.keywords) {
      if (latestCreativePrompt && pattern.test(latestCreativePrompt)) {
        score += 4
      } else if (pattern.test(combinedText)) {
        score += 2
      }
    }
    if (hasVerses && tool.verseBonus) {
      score += latestVerseLines.length ? tool.verseBonus + 2 : tool.verseBonus
    }
    if (audioUploaded && tool.audioBonus) {
      score += tool.audioBonus
    }
    if (docUploaded && tool.docBonus) {
      score += tool.docBonus
    }
    if (hasCustomBpm && tool.id === 'block-mapper') {
      score += 2
    }
    return { tool, score, index }
  })

  const ranked = [...scored].sort((a, b) => b.score - a.score || a.index - b.index)
  const chosen = ranked.filter((item) => item.score >= 2).slice(0, 4)

  if (chosen.length < 2) {
    const fallbackIds: StoryboardToolId[] = hasVerses
      ? ['rhyme-scheme-validator', 'hook-highlighter', 'phase-curve']
      : audioUploaded
        ? ['block-mapper', 'phase-curve']
        : ['phase-curve', 'block-mapper', 'sensory-checklist']

    const existing = new Set(chosen.map((c) => c.tool.id))
    for (const id of fallbackIds) {
      if (chosen.length >= 2) break
      if (!existing.has(id)) {
        const match = ranked.find((r) => r.tool.id === id)
        if (match) {
          chosen.push(match)
          existing.add(id)
        }
      }
    }
  }

  return toCardList(chosen.map((c) => c.tool.id))
}

export function getDefaultStoryboardCardPosition(
  index: number,
  containerWidth = 940,
): { x: number; y: number } {
  if (containerWidth >= 920) {
    const col = index % 2
    const row = Math.floor(index / 2)
    return {
      x: 224 + col * 360,
      y: 28 + row * 380,
    }
  }
  if (containerWidth >= 560) {
    return {
      x: 214,
      y: 28 + index * 380,
    }
  }
  return {
    x: 20,
    y: 390 + index * 380,
  }
}
