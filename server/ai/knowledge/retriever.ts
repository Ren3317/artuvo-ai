import fs from 'node:fs'
import type { KnowledgeBaseId } from '../../../src/ai/types.ts'
import type {
  DatasetValidationStatus,
  KnowledgeEntry,
  KnowledgeQuery,
  KnowledgeRetrievalResult,
  KnowledgeRetriever,
  RawPromptCompletionRecord,
  RetrievedKnowledgeItem,
  RoleRetrievalProfile,
} from './types.ts'

export function loadAndValidatePromptCompletionDataset(options: {
  datasetPath: string
  idPrefix: string
  domainLabel: string
}): {
  entries: readonly KnowledgeEntry[]
  status: DatasetValidationStatus
} {
  const { datasetPath, idPrefix, domainLabel } = options
  const errors: string[] = []
  const loadedAt = new Date().toISOString()

  if (!fs.existsSync(datasetPath)) {
    const err = `${domainLabel} dataset file not found at ${datasetPath}`
    console.error(`[Artuvo ${domainLabel}] ${err}`)
    return {
      entries: [],
      status: {
        loaded: false,
        datasetPath,
        recordCount: 0,
        validCount: 0,
        errors: [err],
        loadedAt,
      },
    }
  }

  let parsed: unknown
  try {
    const raw = fs.readFileSync(datasetPath, 'utf8')
    parsed = JSON.parse(raw)
  } catch (error) {
    const err = `Failed to parse ${domainLabel} dataset JSON: ${error instanceof Error ? error.message : String(error)}`
    console.error(`[Artuvo ${domainLabel}] ${err}`)
    return {
      entries: [],
      status: {
        loaded: false,
        datasetPath,
        recordCount: 0,
        validCount: 0,
        errors: [err],
        loadedAt,
      },
    }
  }

  if (!Array.isArray(parsed)) {
    const err = `${domainLabel} dataset root JSON value must be an array of prompt-completion records.`
    console.error(`[Artuvo ${domainLabel}] ${err}`)
    return {
      entries: [],
      status: {
        loaded: false,
        datasetPath,
        recordCount: 0,
        validCount: 0,
        errors: [err],
        loadedAt,
      },
    }
  }

  const entries: KnowledgeEntry[] = []
  parsed.forEach((item, index) => {
    const rec = item as Partial<RawPromptCompletionRecord> | null
    if (
      !rec ||
      typeof rec !== 'object' ||
      typeof rec.enhanced_prompt !== 'string' ||
      !rec.enhanced_prompt.trim() ||
      typeof rec.enhanced_completion !== 'string' ||
      !rec.enhanced_completion.trim()
    ) {
      errors.push(`Record at index ${index} is missing a valid enhanced_prompt or enhanced_completion.`)
      return
    }

    // Preserve original dataset record content verbatim.
    entries.push({
      id: `${idPrefix}-${String(index + 1).padStart(3, '0')}`,
      index,
      enhanced_prompt: rec.enhanced_prompt,
      enhanced_completion: rec.enhanced_completion,
    })
  })

  if (errors.length > 0) {
    console.warn(`[Artuvo ${domainLabel}] Loaded ${entries.length}/${parsed.length} records with ${errors.length} validation warnings.`)
  }

  return {
    entries,
    status: {
      loaded: entries.length > 0,
      datasetPath,
      recordCount: parsed.length,
      validCount: entries.length,
      errors,
      loadedAt,
    },
  }
}

const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'also', 'am', 'an', 'and',
  'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between',
  'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing', 'down', 'during',
  'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her',
  'here', 'hers', 'herself', 'him', 'himself', 'his', 'how', 'i', 'if', 'in', 'into',
  'is', 'it', 'its', 'itself', 'just', 'like', 'make', 'me', 'more', 'most', 'my',
  'myself', 'need', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or',
  'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should',
  'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves',
  'then', 'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under',
  'until', 'up', 'very', 'want', 'was', 'we', 'were', 'what', 'when', 'where', 'which',
  'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours',
  'yourself', 'yourselves', 'help', 'using', 'use', 'used', 'track', 'music', 'song',
  'audio', 'please', 'create', 'idea', 'ideas', 'project', 'section', 'sections',
  'hello', 'hi', 'hey', 'morning', 'afternoon', 'evening', 'bye', 'thanks', 'thank', 'okay', 'ok', 'sure', 'great', 'cool',
  'feel', 'feels', 'feeling', 'nice', 'good', 'bad', 'better', 'best',
  'something', 'anything', 'everything', 'nothing', 'thing', 'things', 'stuff',
  'way', 'give', 'get', 'got', 'wanted', 'look', 'looking', 'exact', 'exactly',
  'without', 'yet', 'really', 'actually', 'tell', 'know', 'work', 'working', 'try', 'trying',
])

const QUERY_EXPANSIONS: Readonly<Record<string, readonly string[]>> = {
  story: ['narrative', 'storytelling', 'arc', 'emotional', 'scene'],
  storytelling: ['narrative', 'story', 'arc', 'emotional', 'visual'],
  narrative: ['story', 'storytelling', 'arc', 'scene', 'emotional'],
  emotion: ['emotional', 'mood', 'feeling', 'resonance', 'arc'],
  emotional: ['emotion', 'mood', 'resonance', 'arc', 'intimate', 'cathartic'],
  progression: ['arc', 'build', 'crescendo', 'evolution', 'pacing'],
  mood: ['atmosphere', 'emotional', 'tone', 'texture', 'ambience'],
  atmosphere: ['atmospheric', 'ambient', 'mood', 'texture', 'reverb'],
  sad: ['melancholic', 'somber', 'intimate', 'sparse', 'reflective'],
  lonely: ['loneliness', 'melancholic', 'somber', 'intimate', 'sparse', 'reflective'],
  loneliness: ['lonely', 'melancholic', 'somber', 'intimate', 'sparse', 'reflective'],
  melancholy: ['melancholic', 'somber', 'reflective', 'intimate'],
  happy: ['uplifting', 'euphoric', 'optimistic', 'bright'],
  hope: ['hopeful', 'uplifting', 'triumphant', 'warm', 'resolution'],
  hopeful: ['uplifting', 'triumphant', 'warm', 'resolution'],
  intense: ['tense', 'urgent', 'climax', 'driving', 'aggressive'],
  tension: ['tense', 'suspense', 'dread', 'anticipation', 'build'],
  build: ['crescendo', 'swell', 'accelerando', 'layering', 'pacing'],
  climax: ['crescendo', 'drop', 'release', 'peak', 'triumphant'],
  calm: ['serene', 'intimate', 'ambient', 'slow', 'sparse'],
  soft: ['quiet', 'intimate', 'pianissimo', 'gentle', 'sparse'],
  instrumental: ['orchestral', 'piano', 'cello', 'guitar', 'synth', 'strings'],
  strings: ['cello', 'violin', 'orchestral', 'legato'],
  transition: ['crossfade', 'swell', 'fade', 'bridge', 'cut'],
  transitions: ['crossfade', 'swell', 'fade', 'bridge', 'cut'],
  cut: ['trim', 'edit', 'slice', 'hit', 'transition'],
  trim: ['cut', 'edit', 'clip', 'fade'],
  sync: ['synchronization', 'synchronisation', 'visual', 'hit', 'alignment', 'frame'],
  synchronise: ['synchronization', 'synchronisation', 'visual', 'alignment', 'beat'],
  synchronize: ['synchronization', 'synchronisation', 'visual', 'alignment', 'beat'],
  dance: ['choreography', 'runway', 'pacing', 'rhythm', 'kinetic', 'tempo'],
  choreography: ['dance', 'runway', 'movement', 'pacing', 'hit'],
  muddy: ['mud', 'boxiness', '200hz', '400hz', 'masking', 'carve'],
  mud: ['muddy', 'boxiness', 'low-mid', 'masking', 'carving'],
  clash: ['masking', 'carving', 'frequency', 'separation', 'conflict'],
  voice: ['vocal', 'dialogue', 'speech', 'intelligibility', 'ducking'],
  vocals: ['vocal', 'dialogue', 'presence', 'clarity', 'reverb'],
  dialogue: ['speech', 'voiceover', 'narrator', 'intelligibility', 'ducking'],
  quiet: ['pianissimo', 'intimate', 'lufs', 'gating', 'upward'],
  loud: ['loudness', 'lufs', 'limiter', 'clipping', 'peak'],
  loudness: ['lufs', 'lkfs', 'dbtp', 'normalization', 'limiter'],
  space: ['spatial', 'depth', 'reverb', 'stereo', 'width'],
  width: ['stereo', 'mid-side', 'panning', 'mono'],
  layer: ['layering', 'stems', 'stacking', 'arrangement'],
  layers: ['layering', 'stems', 'stacking', 'arrangement'],
  mix: ['mixing', 'balance', 'eq', 'compression', 'stems'],
  remix: ['arrangement', 'stems', 'transitions', 'layering', 'tempo'],
}

interface IndexedRecord {
  readonly entry: KnowledgeEntry
  readonly promptTokens: Map<string, number>
  readonly completionTokens: Map<string, number>
  readonly combinedText: string
  readonly promptLength: number
  readonly completionLength: number
}

interface CorpusIndex {
  readonly records: readonly IndexedRecord[]
  readonly df: Map<string, number>
  readonly avgPromptLen: number
  readonly avgCompletionLen: number
}

const DEFAULT_MIN_SCORE = 1.6
const DEFAULT_MAX_RESULTS = 4
const DEFAULT_MAX_TOTAL_CHARS = 16500

function normalizeText(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9\-+/.\s]/g, ' ')
}

export function tokenize(text: string): string[] {
  const normalized = normalizeText(text)
  const rawTokens = normalized.split(/[\s/]+/).filter(Boolean)
  const tokens: string[] = []

  for (const raw of rawTokens) {
    const cleaned = raw.replace(/^[-+.]+|[-+.]+$/g, '')
    if (!cleaned || cleaned.length < 2) continue
    if (!STOPWORDS.has(cleaned)) {
      tokens.push(cleaned)
    }
    if (cleaned.includes('-')) {
      for (const part of cleaned.split('-')) {
        if (part.length >= 2 && !STOPWORDS.has(part)) {
          tokens.push(part)
        }
      }
    }
  }

  return tokens
}

function buildTokenCounts(tokens: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1)
  }
  return counts
}

function buildCorpusIndex(entries: readonly KnowledgeEntry[]): CorpusIndex {
  const df = new Map<string, number>()
  const records: IndexedRecord[] = []
  let totalPromptLen = 0
  let totalCompletionLen = 0

  for (const entry of entries) {
    const pTokens = tokenize(entry.enhanced_prompt)
    const cTokens = tokenize(entry.enhanced_completion)
    const promptTokens = buildTokenCounts(pTokens)
    const completionTokens = buildTokenCounts(cTokens)
    const uniqueDocTokens = new Set([...promptTokens.keys(), ...completionTokens.keys()])

    for (const token of uniqueDocTokens) {
      df.set(token, (df.get(token) || 0) + 1)
    }

    totalPromptLen += pTokens.length || 1
    totalCompletionLen += cTokens.length || 1

    records.push({
      entry,
      promptTokens,
      completionTokens,
      combinedText: normalizeText(`${entry.enhanced_prompt}\n${entry.enhanced_completion}`),
      promptLength: pTokens.length || 1,
      completionLength: cTokens.length || 1,
    })
  }

  const count = records.length || 1
  return {
    records,
    df,
    avgPromptLen: totalPromptLen / count,
    avgCompletionLen: totalCompletionLen / count,
  }
}

function extractScopedQueryTerms(
  query: KnowledgeQuery,
  profile?: RoleRetrievalProfile,
): Map<string, number> {
  const weightedTerms = new Map<string, number>()
  const activeExpansions = profile?.queryExpansions ?? QUERY_EXPANSIONS

  const addTokens = (text: string, weight: number, expandSynonyms: boolean) => {
    for (const token of tokenize(text)) {
      weightedTerms.set(token, Math.max(weightedTerms.get(token) || 0, weight))
      if (expandSynonyms) {
        const synonyms = activeExpansions[token]
        if (synonyms) {
          for (const syn of synonyms) {
            weightedTerms.set(syn, Math.max(weightedTerms.get(syn) || 0, weight * 0.55))
          }
        }
      }
    }
  }

  addTokens(query.userMessage || '', 1.0, true)

  const ctx = query.context
  if (ctx?.originalPrompt?.trim()) {
    addTokens(ctx.originalPrompt, 0.45, true)
  }

  for (const value of Object.values(ctx?.creativeDna || {})) {
    if (typeof value === 'string' && value.trim()) {
      addTokens(value, 0.35, false)
    }
  }

  for (const file of ctx?.uploadedFiles || []) {
    addTokens(`${file.name || ''} ${file.type || ''}`, 0.3, false)
  }

  if (ctx?.musicContext) {
    const mc = ctx.musicContext
    if (mc.creativeNotes?.trim()) {
      addTokens(mc.creativeNotes, 0.4, false)
    }
    if (ctx.pathway === 'songwriting') {
      for (const emotion of mc.emotions || []) {
        addTokens(emotion, 0.45, true)
      }
      for (const section of mc.sections || []) {
        addTokens(`${section.title || ''} ${section.note || ''}`, 0.35, false)
      }
    } else if (ctx.pathway === 'remixing') {
      for (const clip of mc.clips || []) {
        addTokens(clip.name || '', clip.isSelected ? 0.55 : 0.3, false)
      }
      for (const marker of mc.markers || []) {
        addTokens(marker.label || '', 0.35, false)
      }
    }
  }

  if (ctx?.designContext) {
    const dc = ctx.designContext
    if (dc.activeCanvasNotes?.trim()) {
      addTokens(dc.activeCanvasNotes, 0.4, false)
    }
    for (const group of dc.groups || []) {
      addTokens(group?.name || '', group?.includesSelected ? 0.35 : 0.2, false)
    }
    for (const element of dc.elements || []) {
      addTokens(
        `${element?.title || ''} ${element?.text || ''} ${element?.typographyPreview || ''}`,
        element?.isSelected ? 0.5 : 0.25,
        false,
      )
    }
  }

  return weightedTerms
}

function bm25TermScore(tf: number, docLen: number, avgLen: number, idf: number): number {
  if (tf <= 0) return 0
  const k1 = 1.2
  const b = 0.6
  const denom = tf + k1 * (1 - b + b * (docLen / (avgLen || 1)))
  return idf * ((tf * (k1 + 1)) / denom)
}

export function createKeywordRelevanceRetriever(): KnowledgeRetriever {
  let cachedEntriesRef: readonly KnowledgeEntry[] | null = null
  let cachedIndex: CorpusIndex | null = null

  function getIndex(entries: readonly KnowledgeEntry[]): CorpusIndex {
    if (cachedEntriesRef !== entries || !cachedIndex) {
      cachedEntriesRef = entries
      cachedIndex = buildCorpusIndex(entries)
    }
    return cachedIndex
  }

  return {
    strategy: 'bm25-keyword-and-role-relevance-v1',

    async retrieve(
      knowledgeBaseId: KnowledgeBaseId,
      query: KnowledgeQuery,
      entries: readonly KnowledgeEntry[],
      profile?: RoleRetrievalProfile,
    ): Promise<KnowledgeRetrievalResult> {
      if (entries.length === 0) {
        return {
          knowledgeBaseId,
          assistantId: profile?.roleId || query.botId,
          totalRecordsSearched: 0,
          retrievedCount: 0,
          items: [],
          fallbackUsed: true,
        }
      }

      const index = getIndex(entries)
      const totalDocs = index.records.length
      const queryTerms = extractScopedQueryTerms(query, profile)
      const userPrimaryTokens = new Set(tokenize(query.userMessage || ''))

      // If the user message has no meaningful non-stopword tokens and no project brief tokens, fall back cleanly.
      if (queryTerms.size === 0) {
        return {
          knowledgeBaseId,
          assistantId: profile?.roleId || query.botId,
          totalRecordsSearched: totalDocs,
          retrievedCount: 0,
          items: [],
          fallbackUsed: true,
        }
      }

      const normalizedUserText = normalizeText(`${query.userMessage || ''} ${query.context?.originalPrompt || ''}`)
      const technicalOptIn = Boolean(
        profile?.technicalOptInTerms?.some((term) => normalizedUserText.includes(term)),
      )

      const scored: RetrievedKnowledgeItem[] = []

      for (const rec of index.records) {
        let queryScore = 0
        let primaryMatches = 0
        const matchedTerms: string[] = []

        for (const [term, weight] of queryTerms.entries()) {
          const docFreq = index.df.get(term) || 0
          if (docFreq === 0) continue

          const idf = Math.log(1 + (totalDocs - docFreq + 0.5) / (docFreq + 0.5))
          const pTf = rec.promptTokens.get(term) || 0
          const cTf = rec.completionTokens.get(term) || 0

          if (pTf === 0 && cTf === 0) continue

          const pScore = bm25TermScore(pTf, rec.promptLength, index.avgPromptLen, idf) * 1.4
          const cScore = bm25TermScore(cTf, rec.completionLength, index.avgCompletionLen, idf)
          queryScore += (pScore + cScore) * weight

          if (userPrimaryTokens.has(term)) {
            primaryMatches += 1
          }
          if (matchedTerms.length < 10) {
            matchedTerms.push(term)
          }
        }

        // Require sufficient primary user-query overlap and coverage before applying role affinity.
        if (queryScore <= 0) {
          continue
        }

        if (userPrimaryTokens.size === 1) {
          if (primaryMatches < 1 || queryScore < 3.2) {
            continue
          }
        } else if (userPrimaryTokens.size >= 2) {
          const coverage = primaryMatches / userPrimaryTokens.size
          const hasEnoughOverlap = primaryMatches >= 2 || queryScore >= 4.5
          const hasEnoughCoverage = coverage >= 0.25 || primaryMatches >= 3
          if (!hasEnoughOverlap || !hasEnoughCoverage) {
            continue
          }
        } else if (queryScore < 2.5) {
          continue
        }

        // Role alignment score (bounded proportionally so role keywords amplify relevant matches rather than forcing unrelated docs)
        let rawRoleScore = 0
        if (profile) {
          for (const [term, boost] of Object.entries(profile.priorityTerms)) {
            if ((rec.promptTokens.get(term) || 0) > 0 || (rec.completionTokens.get(term) || 0) > 0) {
              rawRoleScore += boost
            }
          }
          if (profile.priorityPhrases) {
            for (const [phrase, boost] of Object.entries(profile.priorityPhrases)) {
              if (rec.combinedText.includes(phrase)) {
                rawRoleScore += boost
              }
            }
          }
          if (!technicalOptIn && profile.technicalPenaltyTerms) {
            for (const [term, penalty] of Object.entries(profile.technicalPenaltyTerms)) {
              if (rec.combinedText.includes(term)) {
                rawRoleScore -= penalty
              }
            }
          }
        }

        const boundedRoleScore = Math.min(rawRoleScore, queryScore * 0.45, 3.2)
        const totalScore = Math.round((queryScore + boundedRoleScore) * 100) / 100
        const minThreshold = profile?.minRelevanceScore ?? DEFAULT_MIN_SCORE

        if (totalScore >= minThreshold) {
          scored.push({
            id: rec.entry.id,
            index: rec.entry.index,
            score: totalScore,
            matchedTerms,
            enhanced_prompt: rec.entry.enhanced_prompt,
            enhanced_completion: rec.entry.enhanced_completion,
          })
        }
      }

      scored.sort((a, b) => b.score - a.score || a.index - b.index)

      const maxResults = Math.min(5, Math.max(1, profile?.maxResults ?? DEFAULT_MAX_RESULTS))
      const maxTotalChars = profile?.maxTotalChars ?? DEFAULT_MAX_TOTAL_CHARS

      const selected: RetrievedKnowledgeItem[] = []
      let usedChars = 0

      for (const candidate of scored) {
        if (selected.length >= maxResults) break
        const recordChars = candidate.enhanced_prompt.length + candidate.enhanced_completion.length
        // Always allow at least the top 1 match even if unusually large; otherwise respect token/char budget cleanly
        if (selected.length >= 1 && usedChars + recordChars > maxTotalChars) {
          continue
        }
        selected.push(candidate)
        usedChars += recordChars
      }

      return {
        knowledgeBaseId,
        assistantId: profile?.roleId || query.botId,
        totalRecordsSearched: totalDocs,
        retrievedCount: selected.length,
        items: selected,
        fallbackUsed: selected.length === 0,
      }
    },
  }
}
