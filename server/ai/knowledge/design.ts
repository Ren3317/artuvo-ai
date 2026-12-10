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
const DATASET_PATH = path.resolve(CURRENT_DIR, 'datasets', 'graphic_design_case_studies.json')

const DATASET_LOAD = loadAndValidatePromptCompletionDataset({
  datasetPath: DATASET_PATH,
  idPrefix: 'design-catalog',
  domainLabel: 'Graphic Design KB',
})
export const designKnowledgeEntries: readonly KnowledgeEntry[] = DATASET_LOAD.entries
const designDatasetStatus: DatasetValidationStatus = DATASET_LOAD.status

const DESIGN_QUERY_EXPANSIONS: Readonly<Record<string, readonly string[]>> = {
  color: ['colour', 'palette', 'hue', 'chromatic', 'contrast', 'harmony', 'saturation', 'swatch'],
  colors: ['color', 'colour', 'palette', 'hue', 'chromatic', 'contrast', 'harmony'],
  colour: ['color', 'palette', 'hue', 'chromatic', 'contrast', 'harmony', 'saturation'],
  colours: ['colour', 'color', 'palette', 'hue', 'chromatic', 'contrast', 'harmony'],
  palette: ['color', 'colour', 'hue', 'tones', 'chromatic', 'swatch', 'contrast'],
  typography: ['typeface', 'font', 'serif', 'sans-serif', 'kerning', 'leading', 'hierarchy', 'legibility'],
  font: ['typography', 'typeface', 'serif', 'sans-serif', 'pairing', 'hierarchy'],
  fonts: ['typography', 'typeface', 'serif', 'sans-serif', 'pairing', 'hierarchy'],
  typeface: ['typography', 'font', 'serif', 'sans-serif', 'kerning', 'hierarchy'],
  moodboard: ['aesthetic', 'visual', 'mood', 'direction', 'style', 'palette', 'texture', 'composition'],
  aesthetic: ['visual', 'style', 'mood', 'direction', 'palette', 'composition'],
  aesthetics: ['aesthetic', 'visual', 'style', 'mood', 'direction', 'composition'],
  inspiration: ['aesthetic', 'moodboard', 'direction', 'visual', 'style', 'exploration'],
  icon: ['iconography', 'symbol', 'mark', 'emblem', 'motif', 'glyph'],
  icons: ['iconography', 'symbol', 'mark', 'emblem', 'motif', 'glyph'],
  iconography: ['symbol', 'symbolism', 'mark', 'emblem', 'motif', 'visual'],
  symbol: ['iconography', 'symbolism', 'motif', 'emblem', 'mark'],
  symbolism: ['symbol', 'iconography', 'motif', 'metaphor', 'meaning'],
  pattern: ['texture', 'geometric', 'organic', 'motif', 'repetition', 'shape'],
  patterns: ['pattern', 'texture', 'geometric', 'organic', 'motif', 'shape'],
  texture: ['tactile', 'pattern', 'material', 'surface', 'grain', 'paper'],
  textures: ['texture', 'tactile', 'pattern', 'material', 'surface'],
  shape: ['geometric', 'organic', 'form', 'silhouette', 'composition'],
  shapes: ['shape', 'geometric', 'organic', 'form', 'composition'],
  brief: ['concept', 'identity', 'brand', 'narrative', 'rationale', 'audience'],
  concept: ['brief', 'identity', 'narrative', 'strategy', 'direction', 'system'],
  identity: ['brand', 'branding', 'visual', 'system', 'guidelines', 'concept'],
  brand: ['branding', 'identity', 'positioning', 'narrative', 'visual', 'system'],
  branding: ['brand', 'identity', 'positioning', 'narrative', 'visual', 'system'],
  grid: ['modular', 'layout', 'system', 'spacing', 'alignment', 'columns', 'hierarchy'],
  layout: ['grid', 'composition', 'hierarchy', 'spacing', 'alignment', 'balance'],
  system: ['guidelines', 'modular', 'tokens', 'consistency', 'components', 'scalable'],
  audience: ['user', 'stakeholder', 'demographic', 'cultural', 'persona', 'usability'],
  users: ['audience', 'user', 'usability', 'accessibility', 'experience'],
  constraints: ['production', 'print', 'budget', 'feasibility', 'scalable', 'limitation'],
  constraint: ['constraints', 'production', 'print', 'budget', 'feasibility'],
  print: ['cmyk', 'paper', 'tactile', 'editorial', 'production', 'typography'],
  critique: ['refinement', 'iteration', 'audit', 'hierarchy', 'readability', 'contrast', 'alignment', 'balance'],
  feedback: ['critique', 'refinement', 'evaluation', 'iteration', 'improvement'],
  refine: ['refinement', 'critique', 'iteration', 'polish', 'hierarchy', 'contrast'],
  refinement: ['refine', 'critique', 'iteration', 'polish', 'hierarchy', 'balance'],
  accessibility: ['wcag', 'ada', 'contrast', 'legibility', 'readability', 'inclusive'],
  accessible: ['accessibility', 'wcag', 'contrast', 'legibility', 'readability'],
  wcag: ['accessibility', 'contrast', 'legibility', 'readability', 'compliant'],
  readability: ['legibility', 'typography', 'contrast', 'hierarchy', 'leading', 'accessibility'],
  legibility: ['readability', 'typography', 'contrast', 'hierarchy', 'kerning'],
  whitespace: ['spacing', 'alignment', 'hierarchy', 'minimalist', 'balance', 'clarity'],
  spacing: ['whitespace', 'alignment', 'padding', 'margins', 'grid', 'balance'],
  clutter: ['whitespace', 'hierarchy', 'simplification', 'clarity', 'balance'],
  cluttered: ['clutter', 'whitespace', 'hierarchy', 'clarity', 'balance'],
  consistency: ['system', 'guidelines', 'unified', 'grid', 'alignment'],
  consistent: ['consistency', 'system', 'guidelines', 'unified'],
}

// Keep retrieved design case-study context concise (1-2 focused records) to minimize latency and token overhead.
const DESIGN_MAX_RESULTS = 2
const DESIGN_MAX_TOTAL_CHARS = 9000

export const VISUAL_EXPLORATION_RETRIEVAL_PROFILE: RoleRetrievalProfile = {
  roleId: 'visual-exploration-ai',
  queryExpansions: DESIGN_QUERY_EXPANSIONS,
  priorityTerms: {
    color: 0.35,
    colour: 0.35,
    palette: 0.35,
    typography: 0.35,
    typeface: 0.3,
    aesthetic: 0.3,
    aesthetics: 0.3,
    visual: 0.2,
    texture: 0.25,
    textures: 0.25,
    pattern: 0.25,
    patterns: 0.25,
    iconography: 0.3,
    symbolism: 0.3,
    composition: 0.25,
    serif: 0.25,
    chromatic: 0.3,
    contrast: 0.15,
    mood: 0.2,
    minimalist: 0.2,
    geometric: 0.2,
    illustration: 0.25,
  },
  priorityPhrases: {
    'color theory': 0.5,
    'color palette': 0.45,
    'font pairing': 0.45,
    'visual exploration': 0.4,
    'mood board': 0.35,
    'visual language': 0.35,
  },
  minRelevanceScore: 1.75,
  maxResults: DESIGN_MAX_RESULTS,
  maxTotalChars: DESIGN_MAX_TOTAL_CHARS,
}

export const CONCEPT_DEVELOPMENT_RETRIEVAL_PROFILE: RoleRetrievalProfile = {
  roleId: 'concept-development-ai',
  queryExpansions: DESIGN_QUERY_EXPANSIONS,
  priorityTerms: {
    brief: 0.35,
    concept: 0.35,
    identity: 0.35,
    brand: 0.3,
    branding: 0.3,
    strategy: 0.3,
    narrative: 0.3,
    storytelling: 0.35,
    rationale: 0.35,
    system: 0.25,
    grid: 0.3,
    layout: 0.25,
    audience: 0.3,
    constraints: 0.35,
    production: 0.25,
    iterative: 0.25,
    philosophy: 0.3,
    positioning: 0.3,
    scalable: 0.25,
    consistency: 0.25,
  },
  priorityPhrases: {
    'creative brief': 0.45,
    'design system': 0.45,
    'brand identity': 0.45,
    'visual identity': 0.45,
    'target audience': 0.4,
    'design philosophy': 0.4,
    'grid system': 0.4,
  },
  minRelevanceScore: 1.75,
  maxResults: DESIGN_MAX_RESULTS,
  maxTotalChars: DESIGN_MAX_TOTAL_CHARS,
}

export const DESIGN_REFINEMENT_RETRIEVAL_PROFILE: RoleRetrievalProfile = {
  roleId: 'design-refinement-ai',
  queryExpansions: DESIGN_QUERY_EXPANSIONS,
  priorityTerms: {
    hierarchy: 0.35,
    readability: 0.35,
    legibility: 0.35,
    accessibility: 0.4,
    wcag: 0.4,
    contrast: 0.3,
    alignment: 0.35,
    spacing: 0.35,
    whitespace: 0.35,
    balance: 0.3,
    consistency: 0.35,
    usability: 0.35,
    ux: 0.3,
    critique: 0.35,
    refinement: 0.35,
    iteration: 0.3,
    grid: 0.25,
    audit: 0.35,
    clarity: 0.3,
    friction: 0.25,
  },
  priorityPhrases: {
    'visual hierarchy': 0.5,
    'color contrast': 0.45,
    'accessible design': 0.45,
    'design audit': 0.45,
    'usability testing': 0.4,
    'whitespace management': 0.4,
  },
  minRelevanceScore: 1.75,
  maxResults: DESIGN_MAX_RESULTS,
  maxTotalChars: DESIGN_MAX_TOTAL_CHARS,
}

export const DESIGN_STUDIO_RETRIEVAL_PROFILE: RoleRetrievalProfile = {
  roleId: 'design-ai',
  queryExpansions: DESIGN_QUERY_EXPANSIONS,
  priorityTerms: {
    ...VISUAL_EXPLORATION_RETRIEVAL_PROFILE.priorityTerms,
    ...CONCEPT_DEVELOPMENT_RETRIEVAL_PROFILE.priorityTerms,
    ...DESIGN_REFINEMENT_RETRIEVAL_PROFILE.priorityTerms,
  },
  priorityPhrases: {
    ...VISUAL_EXPLORATION_RETRIEVAL_PROFILE.priorityPhrases,
    ...CONCEPT_DEVELOPMENT_RETRIEVAL_PROFILE.priorityPhrases,
    ...DESIGN_REFINEMENT_RETRIEVAL_PROFILE.priorityPhrases,
  },
  minRelevanceScore: 1.75,
  maxResults: DESIGN_MAX_RESULTS,
  maxTotalChars: DESIGN_MAX_TOTAL_CHARS,
}

const designRetriever: KnowledgeRetriever = createKeywordRelevanceRetriever()

function resolveProfileForDesignQuery(query: KnowledgeQuery): RoleRetrievalProfile | undefined {
  if (query.context.category !== 'design') {
    return undefined
  }
  if (
    query.botId === 'design-ai' ||
    query.context.pathway === 'design-studio' ||
    query.botId === 'visual-exploration-ai' ||
    query.context.pathway === 'visual-exploration' ||
    query.botId === 'concept-development-ai' ||
    query.context.pathway === 'concept-development' ||
    query.botId === 'design-refinement-ai' ||
    query.context.pathway === 'design-refinement'
  ) {
    return DESIGN_STUDIO_RETRIEVAL_PROFILE
  }
  return DESIGN_STUDIO_RETRIEVAL_PROFILE
}

function clipSnippet(value: string, maxChars: number): string {
  const trimmed = value.trim()
  return trimmed.length > maxChars ? `${trimmed.slice(0, maxChars)}…` : trimmed
}

export function formatDesignRetrievalSnippets(result: KnowledgeRetrievalResult): string[] {
  return result.items.map((item) =>
    [
      `[Catalog Reference Record ${item.id} | Relevance Score: ${item.score}]`,
      `Reference Prompt:\n${clipSnippet(item.enhanced_prompt, 700)}`,
      `Reference Response:\n${clipSnippet(item.enhanced_completion, 2400)}`,
    ].join('\n\n'),
  )
}

export const designKnowledgeBase: KnowledgeBase = {
  id: 'design',
  name: 'Graphic Design Knowledge Base',
  category: 'design',
  description:
    'Shared Graphic Design case-study catalog for Design AI covering colour theory, typography, visual identity, design systems, and critique.',
  entries: designKnowledgeEntries,

  getStatus(): DatasetValidationStatus {
    return designDatasetStatus
  },

  async retrieve(query: KnowledgeQuery): Promise<KnowledgeRetrievalResult> {
    // Enforce strict category & assistant isolation: Music bots must never access Graphic Design KB.
    const profile = resolveProfileForDesignQuery(query)
    if (!profile) {
      return {
        knowledgeBaseId: 'design',
        assistantId: query.botId,
        totalRecordsSearched: designKnowledgeEntries.length,
        retrievedCount: 0,
        items: [],
        fallbackUsed: true,
      }
    }

    return designRetriever.retrieve('design', query, designKnowledgeEntries, profile)
  },

  formatSnippets(result: KnowledgeRetrievalResult): string[] {
    return formatDesignRetrievalSnippets(result)
  },

  async retrieveContext(query: KnowledgeQuery): Promise<string[]> {
    const result = await this.retrieve(query)
    return this.formatSnippets(result)
  },
}
