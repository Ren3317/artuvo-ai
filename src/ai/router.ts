import type { Kind, Project } from '../studio'
import type {
  AiBotMetadata,
  BotId,
  CreativePathway,
  KnowledgeBaseId,
  MusicPathway,
} from './types'

export interface RoutedAssistant {
  assistantId: BotId
  assistantName: string
  category: Kind
  pathway: CreativePathway
  pathwayLabel: string
  knowledgeBaseId: KnowledgeBaseId
  summary: string
}

const DESIGN_AI_METADATA: AiBotMetadata = {
  id: 'design-ai',
  name: 'Design AI',
  category: 'design',
  pathway: 'design-studio',
  pathwayLabel: 'Design Studio',
  knowledgeBaseId: 'design',
  roleSummary: 'Unified design partner for visual exploration, concept shaping, and critique.',
}

export const AI_BOT_REGISTRY: Record<BotId, AiBotMetadata> = {
  'songwriting-ai': {
    id: 'songwriting-ai',
    name: 'Songwriting AI',
    category: 'music',
    pathway: 'songwriting',
    pathwayLabel: 'Songwriting',
    knowledgeBaseId: 'music',
    roleSummary: 'Musical storytelling, emotional expression and musical development.',
  },
  'remixing-ai': {
    id: 'remixing-ai',
    name: 'Remixing AI',
    category: 'music',
    pathway: 'remixing',
    pathwayLabel: 'Remixing',
    knowledgeBaseId: 'music',
    roleSummary: 'Audio arrangement, editing, transitions and synchronisation assistance.',
  },
  'design-ai': DESIGN_AI_METADATA,
  'visual-exploration-ai': DESIGN_AI_METADATA,
  'concept-development-ai': DESIGN_AI_METADATA,
  'design-refinement-ai': DESIGN_AI_METADATA,
}

const PATHWAY_TO_BOT_ID: Record<CreativePathway, BotId> = {
  songwriting: 'songwriting-ai',
  remixing: 'remixing-ai',
  'design-studio': 'design-ai',
  'visual-exploration': 'design-ai',
  'concept-development': 'design-ai',
  'design-refinement': 'design-ai',
}

export function getBotById(botId: BotId): AiBotMetadata {
  return AI_BOT_REGISTRY[botId]
}

export function getBotByPathway(pathway: CreativePathway): AiBotMetadata {
  return AI_BOT_REGISTRY[PATHWAY_TO_BOT_ID[pathway]]
}

export function resolvePathway(kind: Kind, taskIndex: number): CreativePathway {
  if (kind === 'music') {
    const pathway: MusicPathway = taskIndex === 1 ? 'remixing' : 'songwriting'
    return pathway
  }

  return 'design-studio'
}

export function routeAssistantByKind(kind: Kind, taskIndex: number): RoutedAssistant {
  const pathway = resolvePathway(kind, taskIndex)
  const bot = getBotByPathway(pathway)
  return {
    assistantId: bot.id,
    assistantName: bot.name,
    category: bot.category,
    pathway: bot.pathway,
    pathwayLabel: bot.pathwayLabel,
    knowledgeBaseId: bot.knowledgeBaseId,
    summary: bot.roleSummary,
  }
}

export function routeAssistant(project: Project): RoutedAssistant {
  return routeAssistantByKind(project.kind, project.original.task)
}
