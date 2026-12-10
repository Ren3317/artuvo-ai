import type { KnowledgeBaseId } from '../../../src/ai/types.ts'
import type { BotConfig } from '../bots/types.ts'
import { designKnowledgeBase } from './design.ts'
import { musicKnowledgeBase } from './music.ts'
import type { KnowledgeBase } from './types.ts'

export const KNOWLEDGE_BASES: Record<KnowledgeBaseId, KnowledgeBase> = {
  music: musicKnowledgeBase,
  design: designKnowledgeBase,
}

export function getKnowledgeBase(id: KnowledgeBaseId): KnowledgeBase {
  return KNOWLEDGE_BASES[id]
}

export function resolveKnowledgeBaseForBot(bot: BotConfig): KnowledgeBase {
  const kb = KNOWLEDGE_BASES[bot.knowledgeBaseId]
  if (kb.category !== bot.category) {
    throw new Error(
      `Knowledge base "${kb.id}" (${kb.category}) cannot be assigned to bot "${bot.id}" (${bot.category}).`,
    )
  }
  return kb
}
