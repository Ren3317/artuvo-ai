import {
  clearProcessedAttachmentCache,
} from './contextBuilder'
import type {
  CreativeConsentState,
  CreativeDataCategory,
} from './types'
import {
  deletePersistedAssetFile,
  hasSessionFile,
  isFilePersistedInIndexedDb,
  normalizeOwnershipSource,
  persistAssetFile,
  sampleProjects,
  type Asset,
  type DesignCanvas,
  type Project,
} from '../studio'

export const STORAGE_KEYS = {
  projects: 'artuvo:projects',
  assets: 'artuvo:assets',
  drafts: 'artuvo:drafts',
} as const

export interface CategoryDescriptor {
  id: CreativeDataCategory
  label: string
  detail: string
}

export interface RetainSessionResult {
  ok: boolean
  savedProject?: Project
  nextPersistedProjects?: Project[]
  verifiedLocations: string[]
  error?: string
}

export interface DeleteAndRetainOptions {
  project: Project
  persistedProjects: Project[]
  assets: Asset[]
  categoriesToDelete: CreativeDataCategory[]
  deleteEntireSession: boolean
  confirmRetention: boolean
}

export interface DeleteAndRetainResult {
  ok: boolean
  deletedEntireProject: boolean
  nextProject?: Project
  nextPersistedProjects: Project[]
  nextAssets: Asset[]
  verifiedLocations: string[]
  failedSteps: string[]
  error?: string
}

export interface WorkspaceConsentBridge {
  hasUnsavedChanges: boolean
  manageDataOpen: boolean
  persistedProjects: Project[]
  assets: Asset[]
  onRequestSave: () => void
  onCancelManageData: () => void
  onCompleteManageData: (result: {
    deletedEntireProject: boolean
    nextProject?: Project
    nextPersistedProjects: Project[]
    nextAssets: Asset[]
    statusMessage: string
  }) => void
}

const CATEGORY_ORDER: CreativeDataCategory[] = [
  'conversation',
  'uploads',
  'creativeDna',
  'workspaceElements',
  'aiSuggestions',
]

function stripVolatileAssetUrls(value: unknown): string {
  return JSON.stringify(value, (key, val) => (key === 'url' ? undefined : val))
}

export function getProjectContentSignature(project: Project): string {
  return stripVolatileAssetUrls({
    title: project.title,
    kind: project.kind,
    original: project.original,
    prefs: project.prefs,
    nodes: project.nodes,
    edges: project.edges,
    messages: project.messages,
    decisions: project.decisions,
    history: project.history,
    music: project.music,
    designCanvases: project.designCanvases,
    activeCanvasId: project.activeCanvasId,
    archived: project.archived,
  })
}

export function hasUnsavedSessionChanges(
  project: Project | undefined,
  persistedProjects: Project[],
  baselineSamples: Project[],
): boolean {
  if (!project) return false
  if (project.consent?.status === 'temporary' || project.consent?.status === 'withdrawn') {
    return true
  }
  const persisted = persistedProjects.find((p) => p.id === project.id)
  if (persisted) {
    return getProjectContentSignature(project) !== getProjectContentSignature(persisted)
  }
  if (project.id.startsWith('sample-')) {
    const sampleBaseline = baselineSamples.find((p) => p.id === project.id)
    if (!sampleBaseline) return true
    return getProjectContentSignature(project) !== getProjectContentSignature(sampleBaseline)
  }
  return true
}

export function collectProjectAssetIds(project: Project): string[] {
  const ids = new Set<string>()
  for (const file of project.original.files) {
    if (file.id) ids.add(file.id)
  }
  for (const node of project.nodes) {
    if (node.asset?.id) ids.add(node.asset.id)
  }
  for (const canvas of project.designCanvases || []) {
    for (const node of canvas.nodes) {
      if (node.asset?.id) ids.add(node.asset.id)
    }
  }
  for (const clip of project.music?.clips || []) {
    if (clip.assetId) ids.add(clip.assetId)
  }
  for (const msg of project.messages) {
    for (const id of msg.consentRequest?.affectedAssetIds || []) {
      if (id) ids.add(id)
    }
  }
  return [...ids]
}

function getAllCanvasNodes(project: Project) {
  if (project.designCanvases?.length) {
    return project.designCanvases.flatMap((c) => c.nodes)
  }
  return project.nodes
}

export function analyzeProjectDataCategories(project: Project): CategoryDescriptor[] {
  const result: CategoryDescriptor[] = []
  const allNodes = getAllCanvasNodes(project)
  const canvases = project.designCanvases || []

  // 1. Conversation history
  if (project.messages.length > 0 || project.history.length > 1) {
    const msgCount = project.messages.length
    result.push({
      id: 'conversation',
      label: 'Conversation history',
      detail:
        msgCount > 0
          ? `${msgCount} AI chat message${msgCount === 1 ? '' : 's'} and activity log`
          : `${project.history.length} session history entries`,
    })
  }

  // 2. Uploaded files and references
  const assetIds = collectProjectAssetIds(project)
  const sectionRefs = (project.music?.sections || []).reduce(
    (sum, s) => sum + s.references.length,
    0,
  )
  const hasLink = Boolean(project.original.link?.trim())
  const hasLinkNodes = allNodes.some((n) => n.type === 'Link')
  if (assetIds.length > 0 || hasLink || hasLinkNodes || sectionRefs > 0) {
    const parts: string[] = []
    if (assetIds.length > 0) {
      parts.push(`${assetIds.length} uploaded file${assetIds.length === 1 ? '' : 's'}`)
    }
    if (hasLink || hasLinkNodes) parts.push('reference link')
    if (sectionRefs > 0) parts.push(`${sectionRefs} storyboard reference${sectionRefs === 1 ? '' : 's'}`)
    result.push({
      id: 'uploads',
      label: 'Uploaded files and references',
      detail: parts.join(', '),
    })
  }

  // 3. Creative DNA and preferences
  const prefEntries = new Set<string>()
  for (const [k, v] of Object.entries(project.original.prefs || {})) {
    if (v?.trim()) prefEntries.add(k)
  }
  for (const [k, v] of Object.entries(project.prefs || {})) {
    if (v?.trim()) prefEntries.add(k)
  }
  const hasPrompt = Boolean(project.original.text?.trim())
  const hasNotes =
    canvases.some((c) => Boolean(c.notes?.trim())) || Boolean(project.music?.notes?.trim())
  const hasCustomTiming = Boolean(
    project.music?.bpmCustomized || project.music?.durationCustomized,
  )
  if (hasPrompt || prefEntries.size > 0 || hasNotes || hasCustomTiming) {
    const parts: string[] = []
    if (hasPrompt) parts.push('original brief')
    if (prefEntries.size > 0) {
      parts.push(`${prefEntries.size} Creative DNA preference${prefEntries.size === 1 ? '' : 's'}`)
    }
    if (hasNotes) parts.push('creative notes')
    if (hasCustomTiming) parts.push('tempo/duration settings')
    result.push({
      id: 'creativeDna',
      label: 'Creative DNA and preferences',
      detail: parts.join(', '),
    })
  }

  // 4. Canvas elements or audio timeline
  if (project.kind === 'design') {
    const userNodes = allNodes.filter(
      (n) => n.source !== 'AI suggestion' || Boolean(n.activeColor),
    )
    const edgeCount = canvases.length
      ? canvases.reduce((sum, c) => sum + c.edges.length, 0)
      : project.edges.length
    const groupCount = canvases.reduce((sum, c) => sum + c.groups.length, 0)
    if (userNodes.length > 0 || edgeCount > 0 || groupCount > 0 || canvases.length > 1) {
      result.push({
        id: 'workspaceElements',
        label: 'Canvas elements',
        detail: `${Math.max(1, canvases.length)} canvas${canvases.length === 1 ? '' : 'es'}, ${userNodes.length} element${userNodes.length === 1 ? '' : 's'}`,
      })
    }
  } else {
    const clipsCount = project.music?.clips.length || 0
    const userMarkersCount =
      project.music?.markers.filter((m) => m.source !== 'AI suggestion').length || 0
    const storyboardTabs = project.music?.storyboardCanvases || []
    const allFreeformCards = storyboardTabs.length
      ? storyboardTabs.flatMap((c) => c.freeformCards)
      : project.music?.storyboardFreeformCards || []
    const userStoryboardCards = allFreeformCards.filter(
      (c) => normalizeOwnershipSource(c.source) !== 'AI suggestion',
    ).length
    const hasStoryboardEdits = Boolean(
      project.music?.emotionsCustomized ||
        project.music?.sectionsCustomized ||
        project.music?.sections.some((s) => Boolean(s.note?.trim())) ||
        userStoryboardCards > 0 ||
        storyboardTabs.length > 1,
    )
    if (clipsCount > 0 || userMarkersCount > 0 || hasStoryboardEdits) {
      const detailParts: string[] = []
      if (clipsCount > 0) detailParts.push(`${clipsCount} audio clip${clipsCount === 1 ? '' : 's'}`)
      if (userMarkersCount > 0) {
        detailParts.push(`${userMarkersCount} marker${userMarkersCount === 1 ? '' : 's'}`)
      }
      if (userStoryboardCards > 0) {
        detailParts.push(`${userStoryboardCards} storyboard card${userStoryboardCards === 1 ? '' : 's'}`)
      } else if (hasStoryboardEdits) {
        detailParts.push('storyboard & emotional journey')
      }
      result.push({
        id: 'workspaceElements',
        label: project.original.task === 0 ? 'Storyboard & workspace' : 'Audio timeline',
        detail: detailParts.join(', '),
      })
    }
  }

  // 5. AI-generated suggestions
  const suggestionMessageItems = project.messages.reduce(
    (sum, m) => sum + (m.suggestions?.length || 0),
    0,
  )
  const aiNodes = allNodes.filter((n) => n.source === 'AI suggestion')
  const storyboardTabsForAi = project.music?.storyboardCanvases || []
  const allFreeformCardsForAi = storyboardTabsForAi.length
    ? storyboardTabsForAi.flatMap((c) => c.freeformCards)
    : project.music?.storyboardFreeformCards || []
  const aiStoryboardCards = allFreeformCardsForAi.filter(
    (c) => normalizeOwnershipSource(c.source) === 'AI suggestion',
  ).length
  const aiMarkers =
    project.music?.markers.filter((m) => m.source === 'AI suggestion').length || 0
  const decisionKeys = Object.entries(project.decisions || {}).filter(
    ([k, v]) => k !== 'ai:initial-seeded' && Boolean(v),
  )
  const totalAiItems = suggestionMessageItems + aiNodes.length + aiStoryboardCards + aiMarkers
  if (
    suggestionMessageItems > 0 ||
    aiNodes.length > 0 ||
    aiStoryboardCards > 0 ||
    aiMarkers > 0 ||
    decisionKeys.length > 0
  ) {
    result.push({
      id: 'aiSuggestions',
      label: 'AI-generated suggestions',
      detail: `${totalAiItems} AI suggestion item${totalAiItems === 1 ? '' : 's'}`,
    })
  }

  return result
}

export function readPersistedProjectsFromStorage(): Project[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.projects)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Project[]) : []
  } catch {
    return []
  }
}

export function writePersistedProjectsWithVerification(
  projectsToPersist: Project[],
  expectedProject?: { id: string; mustExist: boolean; updatedAt?: number },
): { ok: boolean; error?: string } {
  try {
    const serialized = stripVolatileAssetUrls(projectsToPersist)
    localStorage.setItem(STORAGE_KEYS.projects, serialized)
    const verifyRaw = localStorage.getItem(STORAGE_KEYS.projects)
    if (verifyRaw === null) {
      return { ok: false, error: 'Browser localStorage did not retain the saved project data.' }
    }
    const parsed = JSON.parse(verifyRaw)
    if (!Array.isArray(parsed)) {
      return { ok: false, error: 'Saved project verification failed due to invalid storage format.' }
    }
    if (expectedProject) {
      const found = (parsed as Project[]).find((p) => p.id === expectedProject.id)
      if (expectedProject.mustExist && !found) {
        return { ok: false, error: 'Saved project could not be verified in browser storage.' }
      }
      if (!expectedProject.mustExist && found) {
        return { ok: false, error: 'Deleted project was still present in browser storage.' }
      }
      if (
        expectedProject.mustExist &&
        expectedProject.updatedAt !== undefined &&
        found &&
        found.updated !== expectedProject.updatedAt
      ) {
        return { ok: false, error: 'Saved project timestamp mismatch during verification.' }
      }
    }
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.message
          ? `Unable to update browser localStorage: ${err.message}`
          : 'Unable to access or verify browser localStorage.',
    }
  }
}

export function writePersistedAssetsWithVerification(
  nextAssets: Asset[],
  removedIds: readonly string[],
): { ok: boolean; error?: string } {
  try {
    const serialized = stripVolatileAssetUrls(nextAssets)
    localStorage.setItem(STORAGE_KEYS.assets, serialized)
    const verifyRaw = localStorage.getItem(STORAGE_KEYS.assets)
    if (verifyRaw === null) {
      return { ok: false, error: 'Saved Assets storage verification failed.' }
    }
    const parsed = JSON.parse(verifyRaw) as Asset[]
    const removedSet = new Set(removedIds)
    if (parsed.some((a) => removedSet.has(a.id))) {
      return { ok: false, error: 'Deleted asset entries remained in Saved Assets storage.' }
    }
    return { ok: true }
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.message
          ? `Unable to update Saved Assets in localStorage: ${err.message}`
          : 'Unable to update Saved Assets in localStorage.',
    }
  }
}

function clearProjectSessionStorage(projectId: string): { ok: boolean; count: number; error?: string } {
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i)
      if (key && key.includes(projectId)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      sessionStorage.removeItem(key)
      if (sessionStorage.getItem(key) !== null) {
        return {
          ok: false,
          count: keysToRemove.length,
          error: `Could not verify removal of sessionStorage key "${key}".`,
        }
      }
    }
    return { ok: true, count: keysToRemove.length }
  } catch (err) {
    return {
      ok: false,
      count: 0,
      error:
        err instanceof Error && err.message
          ? `Session storage check failed: ${err.message}`
          : 'Session storage check failed.',
    }
  }
}

function cleanDesignCanvas(
  canvas: DesignCanvas,
  toDelete: Set<CreativeDataCategory>,
): DesignCanvas {
  let nodes = [...canvas.nodes]
  let edges = [...canvas.edges]
  let groups = [...canvas.groups]
  let notes = canvas.notes
  let decisions = { ...canvas.decisions }

  if (toDelete.has('uploads')) {
    nodes = nodes.filter((n) => !n.asset && n.type !== 'Link')
  }
  if (toDelete.has('aiSuggestions')) {
    nodes = nodes.filter((n) => n.source !== 'AI suggestion')
    decisions = {}
  }
  if (toDelete.has('workspaceElements')) {
    nodes = nodes.filter((n) => n.source === 'AI suggestion' && !toDelete.has('aiSuggestions'))
    edges = []
    groups = []
  }
  if (toDelete.has('creativeDna')) {
    notes = ''
    nodes = nodes.filter((n) => n.type !== 'Brief')
  }

  const remainingIds = new Set(nodes.map((n) => n.id))
  edges = edges.filter(([a, b]) => remainingIds.has(a) && remainingIds.has(b))
  groups = groups
    .map((g) => ({ ...g, nodeIds: g.nodeIds.filter((id) => remainingIds.has(id)) }))
    .filter((g) => g.nodeIds.length > 0)

  return { ...canvas, nodes, edges, groups, notes, decisions }
}

export function stripCategoriesFromProject(
  project: Project,
  categoriesToDelete: CreativeDataCategory[],
  retainedCategories: CreativeDataCategory[],
): Project {
  const toDelete = new Set(categoriesToDelete)
  const now = Date.now()

  const nextOriginal = {
    ...project.original,
    files: toDelete.has('uploads') ? [] : [...project.original.files],
    link: toDelete.has('uploads') ? '' : project.original.link,
    text: toDelete.has('creativeDna') ? '' : project.original.text,
    prefs: toDelete.has('creativeDna') ? {} : { ...project.original.prefs },
  }

  const nextPrefs = toDelete.has('creativeDna') ? {} : { ...project.prefs }

  let nextMessages = [...project.messages]
  if (toDelete.has('conversation')) {
    nextMessages = []
  } else {
    if (toDelete.has('aiSuggestions')) {
      nextMessages = nextMessages.map((m) => ({ ...m, suggestions: [] }))
    }
    if (toDelete.has('uploads')) {
      nextMessages = nextMessages.map((m) =>
        m.consentRequest
          ? {
              ...m,
              consentRequest: {
                ...m.consentRequest,
                status: 'deleted',
                affectedAssetIds: [],
                resolutionNote: 'Uploaded files deleted by user during session data management.',
                resolvedAt: now,
              },
            }
          : m,
      )
    }
  }

  let nextDecisions = { ...project.decisions }
  if (toDelete.has('aiSuggestions')) {
    const keepSeed = nextDecisions['ai:initial-seeded']
    nextDecisions = !toDelete.has('conversation') && keepSeed ? { 'ai:initial-seeded': keepSeed } : {}
  } else if (toDelete.has('conversation')) {
    delete nextDecisions['ai:initial-seeded']
  }

  let nextDesignCanvases = project.designCanvases
  let nextActiveCanvasId = project.activeCanvasId
  let nextNodes = [...project.nodes]
  let nextEdges = [...project.edges]

  if (project.designCanvases?.length) {
    if (toDelete.has('workspaceElements')) {
      const active =
        project.designCanvases.find((c) => c.id === project.activeCanvasId) ||
        project.designCanvases[0]
      const cleaned = cleanDesignCanvas(active, toDelete)
      nextDesignCanvases = [cleaned]
      nextActiveCanvasId = cleaned.id
      nextNodes = cleaned.nodes
      nextEdges = cleaned.edges
    } else {
      nextDesignCanvases = project.designCanvases.map((c) => cleanDesignCanvas(c, toDelete))
      const active =
        nextDesignCanvases.find((c) => c.id === nextActiveCanvasId) || nextDesignCanvases[0]
      nextActiveCanvasId = active.id
      nextNodes = active.nodes
      nextEdges = active.edges
    }
  } else {
    const synthetic = cleanDesignCanvas(
      {
        id: 'overview',
        name: 'Overview',
        nodes: nextNodes,
        edges: nextEdges,
        groups: [],
        zoom: 1,
        panX: 0,
        panY: 0,
        notes: '',
        decisions: nextDecisions,
      },
      toDelete,
    )
    nextNodes = synthetic.nodes
    nextEdges = synthetic.edges
  }

  let nextMusic = project.music ? { ...project.music } : undefined
  if (nextMusic) {
    const deletedFileIds = new Set(
      toDelete.has('uploads') ? project.original.files.map((f) => f.id) : [],
    )
    if (toDelete.has('uploads')) {
      nextMusic.sections = nextMusic.sections.map((s) => ({ ...s, references: [] }))
      nextMusic.clips = nextMusic.clips.filter((c) => !deletedFileIds.has(c.assetId))
    }
    if (toDelete.has('creativeDna')) {
      nextMusic.notes = ''
      nextMusic.bpmCustomized = false
      nextMusic.durationCustomized = false
    }
    if (toDelete.has('aiSuggestions')) {
      nextMusic.markers = nextMusic.markers.filter((m) => m.source !== 'AI suggestion')
      nextMusic.clips = nextMusic.clips.filter((c) => c.source !== 'AI-suggested edit')
      if (nextMusic.storyboardFreeformCards) {
        nextMusic.storyboardFreeformCards = nextMusic.storyboardFreeformCards.filter(
          (c) => normalizeOwnershipSource(c.source) !== 'AI suggestion',
        )
      }
      if (nextMusic.storyboardCanvases) {
        nextMusic.storyboardCanvases = nextMusic.storyboardCanvases.map((canvas) => {
          const keptCards = canvas.freeformCards.filter(
            (c) => normalizeOwnershipSource(c.source) !== 'AI suggestion',
          )
          const keptIds = new Set(keptCards.map((c) => c.id))
          return {
            ...canvas,
            freeformCards: keptCards,
            arrows: canvas.arrows.filter(
              (edge) =>
                (keptIds.has(edge.fromId) || !canvas.freeformCards.some((c) => c.id === edge.fromId)) &&
                (keptIds.has(edge.toId) || !canvas.freeformCards.some((c) => c.id === edge.toId)),
            ),
          }
        })
      }
    }
    if (toDelete.has('workspaceElements')) {
      nextMusic.clips = []
      nextMusic.markers = nextMusic.markers.filter(
        (m) => m.source === 'AI suggestion' && !toDelete.has('aiSuggestions'),
      )
      nextMusic.emotions = ['Anticipation', 'Tension', 'Release']
      nextMusic.emotionsCustomized = false
      nextMusic.sections = nextMusic.sections.map((s) => ({
        ...s,
        note: '',
        references: toDelete.has('uploads') ? [] : s.references,
      }))
      nextMusic.sectionsCustomized = false
      nextMusic.storyboardFreeformCards = toDelete.has('aiSuggestions')
        ? []
        : (nextMusic.storyboardFreeformCards || []).filter(
            (c) => normalizeOwnershipSource(c.source) === 'AI suggestion',
          )
      nextMusic.storyboardArrows = []
      nextMusic.storyboardCardPositions = {}
      nextMusic.storyboardToolState = {}
      if (nextMusic.storyboardCanvases) {
        nextMusic.storyboardCanvases = nextMusic.storyboardCanvases.map((canvas) => ({
          ...canvas,
          freeformCards: toDelete.has('aiSuggestions')
            ? []
            : canvas.freeformCards.filter(
                (c) => normalizeOwnershipSource(c.source) === 'AI suggestion',
              ),
          arrows: [],
          cardPositions: {},
          toolState: {},
        }))
      }
    }
  }

  const nextHistory = toDelete.has('conversation')
    ? ['Retained selected session data (explicit consent)']
    : [
        ...project.history,
        `Deleted selected categories (${categoriesToDelete.join(', ')}) and retained remaining data with consent`,
      ]

  const consent: CreativeConsentState = {
    status: 'partial',
    updatedAt: now,
    retainedCategories,
    deletedCategories: categoriesToDelete,
    scopeNote: `User deleted ${categoriesToDelete.length} categor${categoriesToDelete.length === 1 ? 'y' : 'ies'} and explicitly consented to retain ${retainedCategories.join(', ')} in browser storage only.`,
  }

  return {
    ...project,
    updated: now,
    original: nextOriginal,
    prefs: nextPrefs,
    messages: nextMessages,
    decisions: nextDecisions,
    nodes: nextNodes,
    edges: nextEdges,
    designCanvases: nextDesignCanvases,
    activeCanvasId: nextActiveCanvasId,
    music: nextMusic,
    history: nextHistory,
    consent,
  }
}

export async function retainProjectSession({
  project,
  persistedProjects,
}: {
  project: Project
  persistedProjects: Project[]
}): Promise<RetainSessionResult> {
  const now = Date.now()
  const applicable = analyzeProjectDataCategories(project).map((c) => c.id)
  const historyEvent = 'Granted session retention consent (browser storage only)'
  const nextHistory =
    project.history.at(-1) === historyEvent
      ? project.history
      : [...project.history, historyEvent]

  const savedProject: Project = {
    ...project,
    updated: now,
    history: nextHistory,
    consent: {
      status: 'retained',
      updatedAt: now,
      retainedCategories: applicable.length ? applicable : CATEGORY_ORDER,
      deletedCategories: [],
      scopeNote:
        'User consented to retain this session in browser storage (localStorage and IndexedDB) only. Does not authorise AI model training, sharing, or unrelated reuse.',
    },
  }

  const verifiedLocations: string[] = []

  // Persist any in-session uploaded files belonging to this project to IndexedDB
  const assetIds = collectProjectAssetIds(savedProject)
  const allAssets = [
    ...savedProject.original.files,
    ...getAllCanvasNodes(savedProject)
      .map((n) => n.asset)
      .filter((a): a is Asset => Boolean(a)),
  ]
  const assetMap = new Map<string, Asset>()
  for (const a of allAssets) {
    if (!assetMap.has(a.id)) assetMap.set(a.id, a)
  }

  for (const id of assetIds) {
    const asset = assetMap.get(id)
    if (!asset) continue
    const inMem = await hasSessionFile(id)
    const alreadyInIdb = await isFilePersistedInIndexedDb(id)
    if (inMem || !alreadyInIdb) {
      if (inMem) {
        const persisted = await persistAssetFile(asset)
        if (!persisted) {
          return {
            ok: false,
            verifiedLocations,
            error: `Could not verify saving uploaded file "${asset.name}" to browser IndexedDB.`,
          }
        }
      }
    }
  }
  if (assetIds.length > 0) {
    verifiedLocations.push('IndexedDB (artuvo-local-files)')
  }

  // Merge ONLY this project into persistedProjects so unrelated temporary/other projects are unaffected
  const exists = persistedProjects.some((p) => p.id === savedProject.id)
  const nextPersistedProjects = exists
    ? persistedProjects.map((p) => (p.id === savedProject.id ? savedProject : p))
    : [savedProject, ...persistedProjects]

  const writeRes = writePersistedProjectsWithVerification(nextPersistedProjects, {
    id: savedProject.id,
    mustExist: true,
    updatedAt: savedProject.updated,
  })
  if (!writeRes.ok) {
    return {
      ok: false,
      verifiedLocations,
      error: writeRes.error || 'Could not verify saving project data to browser localStorage.',
    }
  }
  verifiedLocations.push('localStorage (artuvo:projects)')

  return {
    ok: true,
    savedProject,
    nextPersistedProjects,
    verifiedLocations,
  }
}

export async function deleteAndRetainProjectData({
  project,
  persistedProjects,
  assets,
  categoriesToDelete,
  deleteEntireSession,
  confirmRetention,
}: DeleteAndRetainOptions): Promise<DeleteAndRetainResult> {
  const applicable = analyzeProjectDataCategories(project).map((c) => c.id)
  const deleteSet = new Set(
    deleteEntireSession ? applicable : categoriesToDelete,
  )
  const retainedCategories = deleteEntireSession
    ? []
    : applicable.filter((cat) => !deleteSet.has(cat))
  const deletedEntireProject =
    deleteEntireSession || retainedCategories.length === 0

  if (!deletedEntireProject && !confirmRetention) {
    return {
      ok: false,
      deletedEntireProject: false,
      nextPersistedProjects: persistedProjects,
      nextAssets: assets,
      verifiedLocations: [],
      failedSteps: ['Explicit retention confirmation is required for remaining data.'],
      error: 'Please confirm retention of the remaining unselected data before continuing.',
    }
  }

  const verifiedLocations: string[] = []
  const failedSteps: string[] = []

  // Determine asset IDs referenced by OTHER unrelated projects so we never break another project
  const otherProjectAssetIds = new Set<string>()
  for (const other of persistedProjects) {
    if (other.id === project.id) continue
    for (const id of collectProjectAssetIds(other)) {
      otherProjectAssetIds.add(id)
    }
  }

  const projectAssetIds = collectProjectAssetIds(project)
  const assetIdsToDelete =
    deletedEntireProject || deleteSet.has('uploads')
      ? projectAssetIds.filter((id) => !otherProjectAssetIds.has(id))
      : []

  // 1. Delete uploaded file binaries & in-memory file/URL/attachment caches
  for (const id of assetIdsToDelete) {
    const fileDeleted = await deletePersistedAssetFile(id)
    if (!fileDeleted) {
      failedSteps.push(`IndexedDB / file memory cleanup failed for asset ${id}`)
    }
  }
  if (assetIdsToDelete.length > 0) {
    const cacheCleared = clearProcessedAttachmentCache(assetIdsToDelete)
    if (!cacheCleared) {
      failedSteps.push('Attachment cache cleanup could not be verified.')
    } else if (!failedSteps.some((s) => s.includes('IndexedDB'))) {
      verifiedLocations.push('IndexedDB (artuvo-local-files)', 'In-memory file & attachment caches')
    }
  }

  // 2. Clean Saved Assets library entries exclusive to deleted project files or AI suggestions
  const deleteAssetIdSet = new Set(assetIdsToDelete)
  const shouldCleanProjectDirectionAssets =
    deletedEntireProject || deleteSet.has('aiSuggestions')
  const removedAssetIds = assets
    .filter(
      (a) =>
        deleteAssetIdSet.has(a.id) ||
        (shouldCleanProjectDirectionAssets && a.id.startsWith(`${project.id}-`)),
    )
    .map((a) => a.id)
  const removedAssetIdSet = new Set(removedAssetIds)
  const nextAssets = assets.filter((a) => !removedAssetIdSet.has(a.id))
  if (assets.length !== nextAssets.length) {
    const assetWrite = writePersistedAssetsWithVerification(nextAssets, removedAssetIds)
    if (!assetWrite.ok) {
      failedSteps.push(assetWrite.error || 'Saved Assets localStorage update failed.')
    } else {
      verifiedLocations.push('localStorage (artuvo:assets)')
    }
  }

  // 3. Clean sessionStorage keys for this project
  const sessionCheck = clearProjectSessionStorage(project.id)
  if (!sessionCheck.ok) {
    failedSteps.push(sessionCheck.error || 'Session storage cleanup failed.')
  } else {
    verifiedLocations.push('sessionStorage')
  }

  if (failedSteps.length > 0) {
    return {
      ok: false,
      deletedEntireProject,
      nextPersistedProjects: persistedProjects,
      nextAssets: assets,
      verifiedLocations,
      failedSteps,
      error: failedSteps.join(' '),
    }
  }

  // 4. Update or delete project in localStorage (artuvo:projects)
  if (deletedEntireProject) {
    const nextPersistedProjects = persistedProjects.filter((p) => p.id !== project.id)
    const writeRes = writePersistedProjectsWithVerification(nextPersistedProjects, {
      id: project.id,
      mustExist: false,
    })
    if (!writeRes.ok) {
      failedSteps.push(writeRes.error || 'Failed to remove project from localStorage.')
      return {
        ok: false,
        deletedEntireProject: true,
        nextPersistedProjects: persistedProjects,
        nextAssets,
        verifiedLocations,
        failedSteps,
        error: writeRes.error,
      }
    }
    verifiedLocations.push('localStorage (artuvo:projects)', 'In-memory project state')
    return {
      ok: true,
      deletedEntireProject: true,
      nextPersistedProjects,
      nextAssets,
      verifiedLocations,
      failedSteps: [],
    }
  }

  // Partial retention path: strip deleted categories, persist remaining with explicit consent
  const updatedProject = stripCategoriesFromProject(
    project,
    [...deleteSet],
    retainedCategories,
  )

  // Ensure any retained file binaries in sessionFiles are persisted to IndexedDB
  if (!deleteSet.has('uploads')) {
    const remainingFiles = [
      ...updatedProject.original.files,
      ...getAllCanvasNodes(updatedProject)
        .map((n) => n.asset)
        .filter((a): a is Asset => Boolean(a)),
    ]
    for (const asset of remainingFiles) {
      if (await hasSessionFile(asset.id)) {
        const persisted = await persistAssetFile(asset)
        if (!persisted) {
          failedSteps.push(`Could not persist retained file "${asset.name}" to IndexedDB.`)
        }
      }
    }
  }

  if (failedSteps.length > 0) {
    return {
      ok: false,
      deletedEntireProject: false,
      nextPersistedProjects: persistedProjects,
      nextAssets,
      verifiedLocations,
      failedSteps,
      error: failedSteps.join(' '),
    }
  }

  const exists = persistedProjects.some((p) => p.id === updatedProject.id)
  const nextPersistedProjects = exists
    ? persistedProjects.map((p) => (p.id === updatedProject.id ? updatedProject : p))
    : [updatedProject, ...persistedProjects]

  const writeRes = writePersistedProjectsWithVerification(nextPersistedProjects, {
    id: updatedProject.id,
    mustExist: true,
    updatedAt: updatedProject.updated,
  })
  if (!writeRes.ok) {
    failedSteps.push(writeRes.error || 'Could not persist retained project categories.')
    return {
      ok: false,
      deletedEntireProject: false,
      nextPersistedProjects: persistedProjects,
      nextAssets,
      verifiedLocations,
      failedSteps,
      error: writeRes.error,
    }
  }

  verifiedLocations.push('localStorage (artuvo:projects)', 'In-memory project state')
  return {
    ok: true,
    deletedEntireProject: false,
    nextProject: updatedProject,
    nextPersistedProjects,
    nextAssets,
    verifiedLocations,
    failedSteps: [],
  }
}

export function resetSampleProjectIfApplicable(projectId: string): Project | undefined {
  if (!projectId.startsWith('sample-')) return undefined
  return sampleProjects().find((p) => p.id === projectId)
}
