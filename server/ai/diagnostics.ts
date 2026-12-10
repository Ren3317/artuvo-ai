import type {
  AiDiagnosticErrorType,
  BotId,
  CreativePathway,
  KnowledgeBaseId,
} from '../../src/ai/types.ts'

export interface AiDiagnosticRecord {
  readonly requestId: string
  readonly timestamp: string
  readonly assistantId: BotId
  readonly pathway: CreativePathway
  readonly knowledgeBaseId: KnowledgeBaseId
  readonly model: string
  readonly thinkingLevel: string
  readonly inputSizeBytes: number
  readonly retrievedCount: number
  readonly retrievedRecords: ReadonlyArray<{
    readonly id: string
    readonly index: number
    readonly score: number
  }>
  readonly fallbackUsed: boolean
  readonly estimatedContextChars: number
  readonly estimatedInputTokens: number
  readonly actualUsage?: {
    readonly promptTokenCount?: number
    readonly candidatesTokenCount?: number
    readonly totalTokenCount?: number
  }
  readonly outputTokens?: number
  readonly attachmentStats: {
    readonly total: number
    readonly inlineCount: number
    readonly metadataOnlyCount: number
  }
  readonly historyTurnsIncluded: number
  readonly ttfbMs: number | null
  readonly durationMs: number
  readonly attempts?: number
  readonly status: 'success' | 'error'
  readonly errorCode?: string
  readonly errorType?: AiDiagnosticErrorType
  readonly httpStatus?: number
}

export function isDevelopmentDiagnosticsEnabled(): boolean {
  return process.env.NODE_ENV !== 'production'
}

export function logAiRequestDiagnostics(record: AiDiagnosticRecord): void {
  if (!isDevelopmentDiagnosticsEnabled()) {
    return
  }

  // Never log API keys, user prompts, uploaded file contents, project titles, or system instructions.
  console.info('[Artuvo AI Diagnostics]', JSON.stringify(record))
}
