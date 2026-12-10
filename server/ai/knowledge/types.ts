import type { BotId, KnowledgeBaseId, ProjectAiContext } from '../../../src/ai/types.ts'

export interface RawPromptCompletionRecord {
  enhanced_prompt: string
  enhanced_completion: string
}

export interface KnowledgeEntry {
  readonly id: string
  readonly index: number
  readonly enhanced_prompt: string
  readonly enhanced_completion: string
}

export interface DatasetValidationStatus {
  readonly loaded: boolean
  readonly datasetPath: string
  readonly recordCount: number
  readonly validCount: number
  readonly errors: readonly string[]
  readonly loadedAt: string
}

export interface RoleRetrievalProfile {
  readonly roleId: BotId
  readonly priorityTerms: Readonly<Record<string, number>>
  readonly priorityPhrases?: Readonly<Record<string, number>>
  readonly technicalPenaltyTerms?: Readonly<Record<string, number>>
  readonly technicalOptInTerms?: readonly string[]
  readonly queryExpansions?: Readonly<Record<string, readonly string[]>>
  readonly minRelevanceScore: number
  readonly maxResults?: number
  readonly maxTotalChars?: number
}

export interface RetrievedKnowledgeItem {
  readonly id: string
  readonly index: number
  readonly score: number
  readonly matchedTerms: readonly string[]
  readonly enhanced_prompt: string
  readonly enhanced_completion: string
}

export interface KnowledgeRetrievalResult {
  readonly knowledgeBaseId: KnowledgeBaseId
  readonly assistantId?: BotId
  readonly totalRecordsSearched: number
  readonly retrievedCount: number
  readonly items: readonly RetrievedKnowledgeItem[]
  readonly fallbackUsed: boolean
}

export interface KnowledgeQuery {
  readonly userMessage: string
  readonly context: ProjectAiContext
  readonly botId?: BotId
}

export interface KnowledgeRetriever {
  readonly strategy: string
  retrieve(
    knowledgeBaseId: KnowledgeBaseId,
    query: KnowledgeQuery,
    entries: readonly KnowledgeEntry[],
    profile?: RoleRetrievalProfile,
  ): Promise<KnowledgeRetrievalResult>
}

export interface KnowledgeBase {
  readonly id: KnowledgeBaseId
  readonly name: string
  readonly category: 'music' | 'design'
  readonly description: string
  readonly entries: readonly KnowledgeEntry[]
  getStatus(): DatasetValidationStatus
  retrieve(query: KnowledgeQuery): Promise<KnowledgeRetrievalResult>
  formatSnippets(result: KnowledgeRetrievalResult): string[]
  retrieveContext(query: KnowledgeQuery): Promise<string[]>
}
