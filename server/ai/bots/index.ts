import type { BotId, CreativePathway } from '../../../src/ai/types.ts'
import { designBot } from './design.ts'
import { remixingBot } from './remixing.ts'
import { songwritingBot } from './songwriting.ts'
import type { BotConfig } from './types.ts'

export const BOT_CONFIGS: Record<BotId, BotConfig> = {
  'songwriting-ai': songwritingBot,
  'remixing-ai': remixingBot,
  'design-ai': designBot,
  'visual-exploration-ai': designBot,
  'concept-development-ai': designBot,
  'design-refinement-ai': designBot,
}

const PATHWAY_BOT_MAP: Record<CreativePathway, BotConfig> = {
  songwriting: songwritingBot,
  remixing: remixingBot,
  'design-studio': designBot,
  'visual-exploration': designBot,
  'concept-development': designBot,
  'design-refinement': designBot,
}

export const VALID_PATHWAYS = new Set<CreativePathway>(
  Object.keys(PATHWAY_BOT_MAP) as CreativePathway[],
)

export function resolveBotForPathway(pathway: CreativePathway, requestedBotId?: BotId): BotConfig {
  if (
    pathway === 'design-studio' ||
    pathway === 'visual-exploration' ||
    pathway === 'concept-development' ||
    pathway === 'design-refinement'
  ) {
    return designBot
  }
  if (requestedBotId && BOT_CONFIGS[requestedBotId]?.pathway === pathway) {
    return BOT_CONFIGS[requestedBotId]
  }
  return PATHWAY_BOT_MAP[pathway]
}

export function listBotMetadata() {
  const uniqueBots = new Map<string, BotConfig>()
  for (const bot of Object.values(BOT_CONFIGS)) {
    if (!uniqueBots.has(bot.id)) {
      uniqueBots.set(bot.id, bot)
    }
  }
  return [...uniqueBots.values()].map(
    ({ id, name, category, pathway, pathwayLabel, knowledgeBaseId, roleSummary }) => ({
      id,
      name,
      category,
      pathway,
      pathwayLabel,
      knowledgeBaseId,
      roleSummary,
    }),
  )
}
