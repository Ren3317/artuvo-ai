import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createKeywordRelevanceRetriever, loadAndValidatePromptCompletionDataset } from './retriever.ts'
import type {
  DatasetValidationStatus,
  KnowledgeBase,
  KnowledgeEntry,
  KnowledgeQuery,
  KnowledgeRetrievalResult,
  KnowledgeRetriever,
  RoleRetrievalProfile,
} from './types.ts'

const CURRENT_DIR = path.dirname(fileURLToPath(import.meta.url))
const DATASET_PATH = path.resolve(CURRENT_DIR, 'datasets', 'music_mixing_av_sync_catalog.json')

const DATASET_LOAD = loadAndValidatePromptCompletionDataset({
  datasetPath: DATASET_PATH,
  idPrefix: 'music-catalog',
  domainLabel: 'Music KB',
})
export const musicKnowledgeEntries: readonly KnowledgeEntry[] = DATASET_LOAD.entries
const musicDatasetStatus: DatasetValidationStatus = DATASET_LOAD.status

export const SONGWRITING_RETRIEVAL_PROFILE: RoleRetrievalProfile = {
  roleId: 'songwriting-ai',
  priorityTerms: {
    narrative: 0.3,
    storytelling: 0.35,
    emotional: 0.35,
    arc: 0.3,
    mood: 0.2,
    atmosphere: 0.3,
    atmospheric: 0.25,
    pacing: 0.25,
    instrumentation: 0.35,
    arrangement: 0.25,
    crescendo: 0.3,
    swell: 0.25,
    intimate: 0.25,
    contrast: 0.25,
    textures: 0.25,
    melodic: 0.25,
    melancholic: 0.2,
    hopeful: 0.2,
    triumphant: 0.2,
    tense: 0.2,
    orchestral: 0.2,
    piano: 0.2,
    cello: 0.2,
    acoustic: 0.2,
  },
  priorityPhrases: {
    'emotional arc': 0.5,
    'narrative intent': 0.3,
    'dynamic progression': 0.4,
    'visual storytelling': 0.45,
    'slow build': 0.35,
  },
  technicalPenaltyTerms: {
    dialnorm: 0.9,
    oversampling: 0.9,
    'atsc a/85': 0.6,
    'ebu tech': 0.7,
    'gain compensation': 0.8,
    'loud mode': 0.7,
    'qc department': 0.8,
  },
  technicalOptInTerms: ['lufs', 'lkfs', 'loudness', 'true peak', 'dbtp', 'codec', 'broadcast', 'master', 'spotify', 'apple'],
  minRelevanceScore: 1.75,
  maxResults: 2,
  maxTotalChars: 4500,
}

export const REMIXING_RETRIEVAL_PROFILE: RoleRetrievalProfile = {
  roleId: 'remixing-ai',
  priorityTerms: {
    mixing: 0.3,
    arrangement: 0.3,
    synchronization: 0.35,
    synchronisation: 0.35,
    sync: 0.25,
    transitions: 0.35,
    transition: 0.3,
    tempo: 0.3,
    rhythm: 0.25,
    rhythmic: 0.25,
    layering: 0.35,
    stems: 0.35,
    stem: 0.3,
    tonal: 0.25,
    spatial: 0.25,
    eq: 0.35,
    compression: 0.35,
    sidechain: 0.35,
    ducking: 0.35,
    playback: 0.25,
    translation: 0.25,
    mono: 0.25,
    phase: 0.3,
    reverb: 0.25,
    choreography: 0.35,
    dance: 0.3,
    runway: 0.3,
    cuts: 0.3,
    loopability: 0.3,
  },
  priorityPhrases: {
    'hit point': 0.5,
    'hit points': 0.5,
    'frequency carving': 0.45,
    'mid-side': 0.45,
    'playback translation': 0.4,
    'mono compatibility': 0.4,
    'audio-visual': 0.45,
    'tempo ramping': 0.5,
  },
  minRelevanceScore: 1.75,
  maxResults: 4,
  maxTotalChars: 16500,
}

const musicRetriever: KnowledgeRetriever = createKeywordRelevanceRetriever()

function resolveProfileForMusicQuery(query: KnowledgeQuery): RoleRetrievalProfile | undefined {
  if (query.context.category !== 'music') {
    return undefined
  }
  if (query.botId === 'songwriting-ai' || query.context.pathway === 'songwriting') {
    return SONGWRITING_RETRIEVAL_PROFILE
  }
  if (query.botId === 'remixing-ai' || query.context.pathway === 'remixing') {
    return REMIXING_RETRIEVAL_PROFILE
  }
  return undefined
}

export function formatMusicRetrievalSnippets(result: KnowledgeRetrievalResult): string[] {
  const isSongwriting = result.assistantId === 'songwriting-ai'
  const clip = (text: string, max: number) =>
    isSongwriting && text.length > max ? `${text.slice(0, max).trim()}…` : text

  return result.items.map((item) =>
    [
      `[Catalog Reference Record ${item.id} | Relevance Score: ${item.score}]`,
      `Reference Prompt:\n${clip(item.enhanced_prompt, 500)}`,
      `Reference Response:\n${clip(item.enhanced_completion, 1200)}`,
    ].join('\n\n'),
  )
}

export const musicKnowledgeBase: KnowledgeBase = {
  id: 'music',
  name: 'Music Knowledge Base',
  category: 'music',
  description:
    'Shared Music reference catalog for Songwriting AI and Remixing AI covering musical storytelling, emotional progression, mixing, arrangement, and audio-visual synchronisation.',
  entries: musicKnowledgeEntries,

  getStatus(): DatasetValidationStatus {
    return musicDatasetStatus
  },

  async retrieve(query: KnowledgeQuery): Promise<KnowledgeRetrievalResult> {
    // Enforce strict category & assistant isolation: Design bots must never access Music KB.
    const profile = resolveProfileForMusicQuery(query)
    if (!profile) {
      return {
        knowledgeBaseId: 'music',
        assistantId: query.botId,
        totalRecordsSearched: musicKnowledgeEntries.length,
        retrievedCount: 0,
        items: [],
        fallbackUsed: true,
      }
    }

    return musicRetriever.retrieve('music', query, musicKnowledgeEntries, profile)
  },

  formatSnippets(result: KnowledgeRetrievalResult): string[] {
    return formatMusicRetrievalSnippets(result)
  },

  async retrieveContext(query: KnowledgeQuery): Promise<string[]> {
    const result = await this.retrieve(query)
    return this.formatSnippets(result)
  },
}
