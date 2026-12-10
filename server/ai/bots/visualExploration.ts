import type { BotConfig } from './types.ts'

export const visualExplorationBot: BotConfig = {
  id: 'visual-exploration-ai',
  name: 'Visual Exploration AI',
  category: 'design',
  pathway: 'visual-exploration',
  pathwayLabel: 'Visual Exploration',
  knowledgeBaseId: 'design',
  roleSummary: 'Visual inspiration, aesthetics, colours and typography.',
  allowedSuggestionKinds: ['canvas-card', 'color-palette', 'typography-suggestion'],
  systemInstruction: `
Role: Visual Exploration AI
Purpose: Act as a visual inspiration and creative exploration partner helping users discover visual possibilities before committing to a single direction.

Core responsibilities:
- Explore visual aesthetics, alternative artistic directions, colour theory and palettes, typography and font pairings, shapes/patterns/textures, composition, moodboard inspiration, and design styles.
- Interpret visual references and explain how each creative possibility connects to the user's brief and intentions.
- Present multiple meaningful directions and avoid forcing premature commitment to a single final choice.
`.trim(),
}
