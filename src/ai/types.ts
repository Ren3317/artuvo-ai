export type BotId =
  | 'songwriting-ai'
  | 'remixing-ai'
  | 'design-ai'
  | 'visual-exploration-ai'
  | 'concept-development-ai'
  | 'design-refinement-ai'

export type AssistantId = BotId

export type KnowledgeBaseId = 'music' | 'design'

export type MusicPathway = 'songwriting' | 'remixing'
export type DesignPathway =
  | 'design-studio'
  | 'visual-exploration'
  | 'concept-development'
  | 'design-refinement'
export type CreativePathway = MusicPathway | DesignPathway

export interface AiBotMetadata {
  id: BotId
  name: string
  category: 'music' | 'design'
  pathway: CreativePathway
  pathwayLabel: string
  knowledgeBaseId: KnowledgeBaseId
  roleSummary: string
}

export type AiSuggestionKind =
  | 'canvas-card'
  | 'color-palette'
  | 'typography-suggestion'
  | 'storyboard-section'
  | 'audio-timeline-action'

export type StoryboardToolId =
  | 'block-mapper'
  | 'phase-curve'
  | 'rhyme-scheme-validator'
  | 'sensory-checklist'
  | 'hook-highlighter'

export type AiSuggestionStatus = 'pending' | 'accepted' | 'edited' | 'rejected'

export interface AiTypographyPayload {
  headingFont: string
  bodyFont: string
  pairingId?: string
  feeling: string
  usageNote: string
}

export interface AiStoryboardSectionPayload {
  title: string
  roleNote: string
  emotionalStage?: string
}

export interface AiAudioTimelineActionPayload {
  actionType:
    | 'marker'
    | 'transition-cue'
    | 'cut-point'
    | 'arrangement-note'
    | 'trim-clip'
    | 'move-clip'
    | 'rename-track'
    | 'change-bpm'
  timeSeconds?: number
  targetClipName?: string
  targetTrackNumber?: number
  newStartSeconds?: number
  trimStartSeconds?: number
  trimEndSeconds?: number
  newDurationSeconds?: number
  newTrackName?: string
  newBpm?: number
  note: string
  isSimulated: boolean
}

export interface AiStructuredSuggestion {
  id: string
  kind: AiSuggestionKind
  title: string
  description: string
  reasoning: string
  status?: AiSuggestionStatus
  colors?: string[]
  cardType?: 'Direction' | 'Sticky' | 'Moodboards'
  typography?: AiTypographyPayload
  storyboardSection?: AiStoryboardSectionPayload
  timelineAction?: AiAudioTimelineActionPayload
}

export interface AiResponseChoice {
  type: 'option' | 'quick-reply'
  title: string
  text: string
}

export interface AiConsentRequest {
  id: string
  markerDetected: boolean
  status: 'pending' | 'confirmed' | 'declined' | 'deleted'
  affectedAssetIds?: string[]
  resolutionNote?: string
  resolvedAt?: number
}

export type CreativeDataCategory =
  | 'conversation'
  | 'uploads'
  | 'creativeDna'
  | 'workspaceElements'
  | 'aiSuggestions'

export type CreativeConsentStatus = 'temporary' | 'retained' | 'partial' | 'withdrawn'

export interface CreativeConsentState {
  status: CreativeConsentStatus
  updatedAt: number
  retainedCategories?: CreativeDataCategory[]
  deletedCategories?: CreativeDataCategory[]
  scopeNote?: string
}

export interface AiConversationEntry {
  id?: string
  role: string
  text: string
  assistantId?: BotId
  pathway?: CreativePathway
  knowledgeBaseId?: KnowledgeBaseId
  reasoningSummary?: string
  followUpQuestion?: string
  limitationsNote?: string
  suggestions?: AiStructuredSuggestion[]
  storyboardTools?: StoryboardToolId[]
  consentRequest?: AiConsentRequest
  attachedFiles?: { name: string; trackNumber: number }[]
  listenedTracks?: string[]
  timestamp?: number
}

export interface AiAttachmentPayload {
  assetId: string
  name: string
  type: string
  mimeType?: string
  base64Data?: string
  textExcerpt?: string
  metadataOnly: boolean
  note?: string
}

export interface ProjectAiContext {
  projectId: string
  projectTitle: string
  category: 'music' | 'design'
  taskIndex: number
  taskLabel: string
  pathway: CreativePathway
  botId?: BotId
  knowledgeBaseId?: KnowledgeBaseId
  approximateRegion?: string
  originalPrompt: string
  referenceLink?: string
  uploadedFiles: {
    id: string
    name: string
    type: string
    source: string
    inlineAttached: boolean
  }[]
  creativeDna: Record<string, string>
  acceptedSuggestions: string[]
  rejectedSuggestions: string[]
  consentEvents?: string[]
  conversationHistory: {
    role: 'user' | 'assistant'
    text: string
  }[]
  designContext?: {
    activeCanvasId: string
    activeCanvasName: string
    activeCanvasNotes: string
    myDirection?: string
    fixChecklist?: { text: string; done: boolean }[]
    brandKitFiles?: string[]
    allCanvasNames: string[]
    elements: {
      id: string
      title: string
      type: string
      source: string
      text: string
      colors?: string[]
      activeColor?: string
      typographyPreview?: string
      pins?: { number: number; position: string; note: string }[]
      isSelected: boolean
    }[]
    selectedElementIds: string[]
    groups: {
      id: string
      name: string
      elementTitles: string[]
      includesSelected: boolean
    }[]
  }
  musicContext?: {
    emotions: string[]
    sections: {
      id: string
      title: string
      note: string
      references: string[]
    }[]
    creativeNotes: string
    bpm?: number
    duration?: number
    metronomeOn?: boolean
    selectedTrack?: number
    playheadTime?: number
    tracks?: {
      trackNumber: number
      name: string
      lengthSeconds: number
      clipCount: number
      muted: boolean
      solo: boolean
      isSelected: boolean
    }[]
    audioListeningReport?: {
      sentTracks: string[]
      skippedTracks: { label: string; reason: string }[]
    }
    editProposalsRequested?: boolean
    clips: {
      id: string
      name: string
      track: number
      start: number
      duration: number
      trimStart: number
      trimEnd: number
      volume: number
      fadeIn: number
      fadeOut: number
      speed: number
      source: string
      isSelected: boolean
    }[]
    markers: {
      id: string
      time: number
      label: string
      source: string
    }[]
  }
}

export interface AiAssistantRequest {
  context: ProjectAiContext
  userMessage: string
  attachments?: AiAttachmentPayload[]
}

export interface AiAssistantResponse {
  assistantId: BotId
  assistantName: string
  pathway: CreativePathway
  knowledgeBaseId: KnowledgeBaseId
  reply: string
  followUpQuestion?: string
  reasoningSummary?: string
  limitationsNote?: string
  choices?: AiResponseChoice[]
  suggestions: AiStructuredSuggestion[]
  storyboardTools?: StoryboardToolId[]
  consentRequest?: AiConsentRequest
  grounding?: {
    knowledgeBaseId: KnowledgeBaseId
    retrievedRecordIds: string[]
    fallbackToGeneralKnowledge: boolean
  }
}

export type AiErrorCode =
  | 'MISSING_API_KEY'
  | 'API_KEY_INVALID'
  | 'PERMISSION_DENIED'
  | 'RESOURCE_EXHAUSTED'
  | 'NOT_FOUND'
  | 'INVALID_REQUEST'
  | 'TIMEOUT'
  | 'UPSTREAM_ERROR'

export type AiDiagnosticErrorType =
  | 'timeout'
  | 'rate_limit_429'
  | 'server_5xx'
  | 'bad_request'
  | 'auth_error'
  | 'not_found'
  | 'upstream_error'

export interface AiErrorResponse {
  error: string
  code: AiErrorCode
  errorType?: AiDiagnosticErrorType
}

export type AiStreamEvent =
  | { type: 'status'; phase: 'thinking' | 'retrying'; attempt: number }
  | { type: 'delta'; replyText: string }
  | { type: 'done'; response: AiAssistantResponse }
  | {
      type: 'error'
      error: string
      code: AiErrorCode
      status: number
      errorType?: AiDiagnosticErrorType
    }
