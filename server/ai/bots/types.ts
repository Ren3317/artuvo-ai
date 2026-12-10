import type {
  AiSuggestionKind,
  BotId,
  CreativePathway,
  KnowledgeBaseId,
} from '../../../src/ai/types.ts'

export interface BotConfig {
  readonly id: BotId
  readonly name: string
  readonly category: 'music' | 'design'
  readonly pathway: CreativePathway
  readonly pathwayLabel: string
  readonly knowledgeBaseId: KnowledgeBaseId
  readonly roleSummary: string
  readonly allowedSuggestionKinds: readonly AiSuggestionKind[]
  readonly systemInstruction: string
}
