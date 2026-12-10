import { content, describeRoughPosition, ext, getStoredFile, isBrandKitAsset, normalizeOwnershipSource, type Asset, type DesignCanvas, type MusicProjectData, type Project, type StorySection } from '../studio'
import { routeAssistant } from './router'
import type { AiAttachmentPayload, ProjectAiContext } from './types'

const MAX_INLINE_FILES = 3
const MAX_INLINE_BYTES = 2 * 1024 * 1024
const MAX_TOTAL_INLINE_BYTES = 6 * 1024 * 1024
const REMIX_FAST_PASSTHROUGH_BYTES = 1 * 1024 * 1024
const MAX_REMIX_RAW_FALLBACK_BYTES = Math.floor(2.5 * 1024 * 1024)
const MAX_REMIX_TOTAL_INLINE_BYTES = Math.floor(3.2 * 1024 * 1024)
const REMIX_COMPACT_SAMPLE_RATE = 12_000
const REMIX_COMPACT_MAX_SECONDS = 45
const MAX_DESIGN_ELEMENTS = 12
const MAX_HISTORY_MESSAGES = 10
const MAX_HISTORY_MESSAGE_CHARS = 1200
const MAX_ATTACHMENT_CACHE_ENTRIES = 30

const processedAttachmentCache = new Map<string, AiAttachmentPayload>()

function rememberAttachment(cacheKey: string, payload: AiAttachmentPayload): AiAttachmentPayload {
  if (processedAttachmentCache.size >= MAX_ATTACHMENT_CACHE_ENTRIES) {
    const oldestKey = processedAttachmentCache.keys().next().value
    if (oldestKey) processedAttachmentCache.delete(oldestKey)
  }
  processedAttachmentCache.set(cacheKey, payload)
  return payload
}

export function clearProcessedAttachmentCache(assetIds?: readonly string[]): boolean {
  if (!assetIds || assetIds.length === 0) {
    processedAttachmentCache.clear()
    return processedAttachmentCache.size === 0
  }
  const targets = new Set(assetIds)
  for (const key of [...processedAttachmentCache.keys()]) {
    const [assetId] = key.split(':')
    if (targets.has(assetId)) {
      processedAttachmentCache.delete(key)
    }
  }
  return [...processedAttachmentCache.keys()].every((key) => !targets.has(key.split(':')[0]))
}

const MIME_BY_EXT: Record<string, string> = {
  PNG: 'image/png',
  JPG: 'image/jpeg',
  JPEG: 'image/jpeg',
  PDF: 'application/pdf',
  MP3: 'audio/mpeg',
  WAV: 'audio/wav',
  M4A: 'audio/mp4',
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

function encodeMonoWav16(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const dataBytes = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)
  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i))
    }
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, dataBytes, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
    offset += 2
  }
  return buffer
}

function mixDownAndResampleLinear(
  decoded: AudioBuffer,
  startSeconds: number,
  durationSeconds: number,
  targetRate: number,
): Float32Array {
  const startSample = Math.max(0, Math.floor(startSeconds * decoded.sampleRate))
  const availableSamples = Math.max(1, decoded.length - startSample)
  const sourceLength = Math.min(
    availableSamples,
    Math.max(1, Math.floor(durationSeconds * decoded.sampleRate)),
  )
  const outLength = Math.max(1, Math.floor((sourceLength / decoded.sampleRate) * targetRate))
  const out = new Float32Array(outLength)
  const channelCount = Math.max(1, decoded.numberOfChannels)
  const channels = Array.from({ length: channelCount }, (_, c) => decoded.getChannelData(c))
  const ratio = sourceLength / outLength

  for (let i = 0; i < outLength; i++) {
    const srcPos = startSample + i * ratio
    const i0 = Math.min(decoded.length - 1, Math.floor(srcPos))
    const i1 = Math.min(decoded.length - 1, i0 + 1)
    const frac = srcPos - i0
    let sum = 0
    for (let c = 0; c < channelCount; c++) {
      const s0 = channels[c][i0]
      const s1 = channels[c][i1]
      sum += s0 + (s1 - s0) * frac
    }
    out[i] = sum / channelCount
  }
  return out
}

async function compactRemixAudioFile(
  file: File,
  focusOffsetSeconds = 0,
): Promise<{
  base64Data: string
  mimeType: string
  byteLength: number
  excerptLabel?: string
  note: string
} | null> {
  const AudioCtx =
    typeof globalThis !== 'undefined'
      ? (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext ||
        (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined
  if (!AudioCtx) return null

  const ctx = new AudioCtx()
  try {
    const rawBuffer = await file.arrayBuffer()
    const decoded = await ctx.decodeAudioData(rawBuffer.slice(0))
    const totalDuration = decoded.duration
    if (!Number.isFinite(totalDuration) || totalDuration <= 0) return null

    const windowDuration = Math.min(totalDuration, REMIX_COMPACT_MAX_SECONDS)
    const maxStart = Math.max(0, totalDuration - windowDuration)
    const desiredStart =
      totalDuration <= REMIX_COMPACT_MAX_SECONDS
        ? 0
        : Math.max(0, Math.min(maxStart, focusOffsetSeconds - windowDuration * 0.35))
    const windowEnd = Math.min(totalDuration, desiredStart + windowDuration)
    const isExcerpt = totalDuration > REMIX_COMPACT_MAX_SECONDS + 0.5

    let monoSamples: Float32Array
    const OfflineCtx =
      typeof globalThis !== 'undefined'
        ? (globalThis as { OfflineAudioContext?: typeof OfflineAudioContext }).OfflineAudioContext
        : undefined
    const targetLength = Math.max(1, Math.round(windowDuration * REMIX_COMPACT_SAMPLE_RATE))

    if (OfflineCtx) {
      try {
        const offline = new OfflineCtx(1, targetLength, REMIX_COMPACT_SAMPLE_RATE)
        const source = offline.createBufferSource()
        source.buffer = decoded
        source.connect(offline.destination)
        source.start(0, desiredStart, windowDuration)
        const rendered = await offline.startRendering()
        monoSamples = rendered.getChannelData(0)
      } catch {
        monoSamples = mixDownAndResampleLinear(
          decoded,
          desiredStart,
          windowDuration,
          REMIX_COMPACT_SAMPLE_RATE,
        )
      }
    } else {
      monoSamples = mixDownAndResampleLinear(
        decoded,
        desiredStart,
        windowDuration,
        REMIX_COMPACT_SAMPLE_RATE,
      )
    }

    const wavBuffer = encodeMonoWav16(monoSamples, REMIX_COMPACT_SAMPLE_RATE)
    const excerptLabel = isExcerpt
      ? `${formatClock(desiredStart)}–${formatClock(windowEnd)} excerpt`
      : undefined
    const note = isExcerpt
      ? `Sent ${excerptLabel} of “${file.name}” (12 kHz mono) so Artuvo can listen quickly.`
      : `Compacted “${file.name}” to 12 kHz mono WAV so Artuvo can listen quickly.`

    return {
      base64Data: arrayBufferToBase64(wavBuffer),
      mimeType: 'audio/wav',
      byteLength: wavBuffer.byteLength,
      excerptLabel,
      note,
    }
  } catch {
    return null
  } finally {
    try {
      await ctx.close()
    } catch {
      // Ignore AudioContext close errors
    }
  }
}

function collectProjectAssets(project: Project, activeCanvas?: DesignCanvas): Asset[] {
  const seen = new Map<string, Asset>()
  for (const file of project.original.files) {
    seen.set(file.id, file)
  }
  const canvasNodes = activeCanvas ? activeCanvas.nodes : project.nodes
  for (const node of canvasNodes) {
    if (node.asset) {
      seen.set(node.asset.id, node.asset)
    }
  }
  return [...seen.values()]
}

export async function collectProjectAttachments(
  project: Project,
  activeCanvas?: DesignCanvas,
): Promise<AiAttachmentPayload[]> {
  const assets = collectProjectAssets(project, activeCanvas)
  const attachments: AiAttachmentPayload[] = []
  let inlineCount = 0
  let totalBytes = 0

  for (const asset of assets) {
    const suffix = ext(asset.name)
    const cacheKey = `${asset.id}:${asset.name}:${asset.type}`
    const cached = processedAttachmentCache.get(cacheKey)
    if (cached) {
      if (!cached.metadataOnly && cached.base64Data) {
        const approxBytes = Math.ceil((cached.base64Data.length * 3) / 4)
        if (inlineCount < MAX_INLINE_FILES && totalBytes + approxBytes <= MAX_TOTAL_INLINE_BYTES) {
          inlineCount += 1
          totalBytes += approxBytes
          attachments.push(cached)
        } else {
          attachments.push({
            assetId: asset.id,
            name: asset.name,
            type: asset.type,
            mimeType: cached.mimeType,
            metadataOnly: true,
            note: 'Inline attachment quota reached for this request.',
          })
        }
      } else {
        attachments.push(cached)
      }
      continue
    }

    const file = await getStoredFile(asset.id)
    if (!file) {
      attachments.push({
        assetId: asset.id,
        name: asset.name,
        type: asset.type,
        metadataOnly: true,
        note: 'File binary is not cached in this browser session.',
      })
      continue
    }

    if (suffix === 'TXT' || suffix === 'SVG') {
      try {
        const text = await file.text()
        attachments.push(
          rememberAttachment(cacheKey, {
            assetId: asset.id,
            name: asset.name,
            type: asset.type,
            mimeType: suffix === 'SVG' ? 'image/svg+xml' : 'text/plain',
            textExcerpt: text.slice(0, 4000),
            metadataOnly: false,
          }),
        )
        continue
      } catch {
        // Fall through to metadata-only
      }
    }

    const mimeType = MIME_BY_EXT[suffix] || (file.type || undefined)
    const isAudioAsset = asset.type === 'Audio' || Boolean(mimeType?.startsWith('audio/'))
    if (isAudioAsset) {
      attachments.push(
        rememberAttachment(cacheKey, {
          assetId: asset.id,
          name: asset.name,
          type: asset.type,
          mimeType,
          metadataOnly: true,
          note: 'Audio file skipped in text-first songwriting chat; respond to the text prompt.',
        }),
      )
      continue
    }

    const canAttachInline =
      Boolean(mimeType) &&
      inlineCount < MAX_INLINE_FILES &&
      file.size > 0 &&
      file.size <= MAX_INLINE_BYTES &&
      totalBytes + file.size <= MAX_TOTAL_INLINE_BYTES

    if (canAttachInline && mimeType) {
      try {
        const buffer = await file.arrayBuffer()
        inlineCount += 1
        totalBytes += file.size
        attachments.push(
          rememberAttachment(cacheKey, {
            assetId: asset.id,
            name: asset.name,
            type: asset.type,
            mimeType,
            base64Data: arrayBufferToBase64(buffer),
            metadataOnly: false,
          }),
        )
        continue
      } catch {
        // Fall through to metadata-only
      }
    }

    attachments.push(
      rememberAttachment(cacheKey, {
        assetId: asset.id,
        name: asset.name,
        type: asset.type,
        mimeType,
        metadataOnly: true,
        note:
          file.size > MAX_INLINE_BYTES
            ? 'File exceeds inline attachment size limit.'
            : 'Format is referenced by metadata only.',
      }),
    )
  }

  return attachments
}

export function isRemixingEditRequest(userMessage: string): boolean {
  const text = userMessage.trim()
  if (!text) return false
  if (
    /\b(trim|cut|split|slice|shorten|crop|move|shift|reposition|rename)\b/i.test(text) ||
    /\b(change|set|adjust|update|raise|lower|increase|decrease|match|suggest|propose|recommend)\s+(?:the\s+|my\s+|its\s+)?(?:tempo|bpm)\b/i.test(text) ||
    /\b(?:tempo|bpm)\s+(?:to|at)\s+\d+/i.test(text) ||
    /\b(add|place|put|create|suggest|propose|recommend|give\s+me)\s+(?:a\s+|an\s+|some\s+)?(?:marker|markers|cue|cues|edit|edits|suggestion|suggestions|transition|transitions|option|options)\b/i.test(text) ||
    /\bsuggest\s+(?:where|when|how\s+to\s+(?:trim|cut|move|rename|change|set|mark))/i.test(text) ||
    /\bwhere\s+(?:should|can|could|would|do\s+i)\s+(?:the\s+|a\s+)?(?:transition|cut|trim|split|marker|cue)\b/i.test(text) ||
    /\bwhere\s+should\s+(?:i|we)\s+(?:transition|cut|trim|split|move|place|mark)\b/i.test(text) ||
    /\b(transition\s+point|cut\s+point)\b/i.test(text)
  ) {
    return true
  }
  return false
}

export interface RemixTargetedTrack {
  trackIndex: number
  label: string
  assetIds: string[]
  reason: 'attached' | 'mentioned' | 'selected'
}

export function selectRemixAudioTargets({
  project,
  musicData,
  userMessage,
  selectedClipId,
  selectedTrack,
  newlyAttachedAssetIds = [],
}: {
  project: Project
  musicData: MusicProjectData
  userMessage?: string
  selectedClipId?: string | null
  selectedTrack?: number | null
  newlyAttachedAssetIds?: readonly string[]
}): RemixTargetedTrack[] {
  const trackCount = Math.max(
    musicData.trackCount ?? 2,
    ...musicData.clips.map((c) => c.track + 1),
  )
  const getTrackLabel = (trackIdx: number) => {
    const custom = musicData.trackNames?.[trackIdx]?.trim()
    return custom ? `Track ${trackIdx + 1} '${custom}'` : `Track ${trackIdx + 1}`
  }

  const targetedMap = new Map<number, RemixTargetedTrack>()
  const addTargetTrack = (
    trackIdx: number,
    reason: 'attached' | 'mentioned' | 'selected',
    preferredAssetId?: string,
  ) => {
    if (trackIdx < 0 || trackIdx >= trackCount) return
    const clipsOnTrack = musicData.clips.filter((c) => c.track === trackIdx)
    const assetIds: string[] = []
    if (preferredAssetId) assetIds.push(preferredAssetId)
    for (const clip of clipsOnTrack) {
      if (!assetIds.includes(clip.assetId)) assetIds.push(clip.assetId)
    }
    const existing = targetedMap.get(trackIdx)
    if (!existing) {
      targetedMap.set(trackIdx, {
        trackIndex: trackIdx,
        label: getTrackLabel(trackIdx),
        assetIds,
        reason,
      })
    } else if (preferredAssetId && !existing.assetIds.includes(preferredAssetId)) {
      existing.assetIds.unshift(preferredAssetId)
    }
  }

  // 1. Newly attached files on this message always target their assigned tracks
  if (newlyAttachedAssetIds.length > 0) {
    const attachedSet = new Set(newlyAttachedAssetIds)
    for (const clip of musicData.clips) {
      if (attachedSet.has(clip.assetId)) {
        addTargetTrack(clip.track, 'attached', clip.assetId)
      }
    }
  }

  // 2. Tracks or clips explicitly named in the user message
  const msg = (userMessage || '').trim()
  const lowerMsg = msg.toLowerCase()
  if (lowerMsg) {
    for (const match of lowerMsg.matchAll(/\btrack\s*#?\s*(\d+)\b/g)) {
      const idx = Number(match[1]) - 1
      if (Number.isInteger(idx) && idx >= 0 && idx < trackCount) {
        addTargetTrack(idx, 'mentioned')
      }
    }
    for (let idx = 0; idx < trackCount; idx++) {
      const custom = musicData.trackNames?.[idx]?.trim()
      if (custom && custom.length >= 2 && lowerMsg.includes(custom.toLowerCase())) {
        addTargetTrack(idx, 'mentioned')
      }
    }
    for (const clip of musicData.clips) {
      const clipName = clip.name.trim().toLowerCase()
      const asset = project.original.files.find((f) => f.id === clip.assetId)
      const fileName = asset?.name.trim().toLowerCase() || ''
      const fileStem = fileName.replace(/\.[^.]+$/, '')
      const clipStem = clipName.replace(/\.[^.]+$/, '')
      const matchesClip =
        (clipName.length >= 3 && lowerMsg.includes(clipName)) ||
        (clipStem.length >= 3 && lowerMsg.includes(clipStem)) ||
        (fileName.length >= 3 && lowerMsg.includes(fileName)) ||
        (fileStem.length >= 3 && lowerMsg.includes(fileStem))
      if (matchesClip) {
        addTargetTrack(clip.track, 'mentioned', clip.assetId)
      }
    }
  }

  // 3. Selected clip / selected track (included when nothing else overrides or alongside explicitly attached/named)
  const selectedClip = selectedClipId
    ? musicData.clips.find((c) => c.id === selectedClipId)
    : undefined
  const activeTrackIdx =
    selectedClip !== undefined
      ? selectedClip.track
      : selectedTrack !== undefined && selectedTrack !== null
        ? selectedTrack
        : null

  if (activeTrackIdx !== null) {
    addTargetTrack(activeTrackIdx, 'selected', selectedClip?.assetId)
  }

  return [...targetedMap.values()]
}

export interface RemixAttachmentResult {
  attachments: AiAttachmentPayload[]
  sentTracks: string[]
  skippedTracks: { label: string; reason: string }[]
  hasInlineAudio: boolean
}

export async function collectRemixAttachments({
  project,
  musicData,
  userMessage,
  selectedClipId,
  selectedTrack,
  playheadTime,
  newlyAttachedAssetIds = [],
}: {
  project: Project
  musicData: MusicProjectData
  userMessage?: string
  selectedClipId?: string | null
  selectedTrack?: number | null
  playheadTime?: number
  newlyAttachedAssetIds?: readonly string[]
}): Promise<RemixAttachmentResult> {
  const targets = selectRemixAudioTargets({
    project,
    musicData,
    userMessage,
    selectedClipId,
    selectedTrack,
    newlyAttachedAssetIds,
  })

  const attachments: AiAttachmentPayload[] = []
  const sentTracks: string[] = []
  const skippedTracks: { label: string; reason: string }[] = []
  const seenAssets = new Set<string>()
  let inlineCount = 0
  let totalBytes = 0

  for (const target of targets) {
    if (target.assetIds.length === 0) {
      skippedTracks.push({
        label: target.label,
        reason: `${target.label} does not have an audio clip yet.`,
      })
      continue
    }

    for (const assetId of target.assetIds) {
      if (seenAssets.has(assetId)) continue
      seenAssets.add(assetId)

      const asset = project.original.files.find((f) => f.id === assetId)
      if (!asset) {
        skippedTracks.push({
          label: target.label,
          reason: `Audio file for ${target.label} could not be found in this session.`,
        })
        continue
      }

      const targetClip =
        musicData.clips.find((c) => c.id === selectedClipId && c.assetId === assetId) ||
        musicData.clips.find((c) => c.track === target.trackIndex && c.assetId === assetId)
      const rawFocusOffset =
        targetClip && typeof playheadTime === 'number' && playheadTime >= targetClip.start
          ? playheadTime - targetClip.start + targetClip.trimStart
          : targetClip?.trimStart || 0
      const focusBucket = Math.max(0, Math.round(rawFocusOffset / 10) * 10)

      const suffix = ext(asset.name)
      const file = await getStoredFile(asset.id)
      const needsCompaction = Boolean(file && file.size > REMIX_FAST_PASSTHROUGH_BYTES)
      const cacheKey = needsCompaction
        ? `${asset.id}:${asset.name}:${asset.type}:remix:w${focusBucket}`
        : `${asset.id}:${asset.name}:${asset.type}:remix`

      const cached = processedAttachmentCache.get(cacheKey)
      if (cached) {
        if (!cached.metadataOnly && cached.base64Data) {
          const approxBytes = Math.ceil((cached.base64Data.length * 3) / 4)
          if (
            inlineCount < MAX_INLINE_FILES &&
            totalBytes + approxBytes <= MAX_REMIX_TOTAL_INLINE_BYTES
          ) {
            inlineCount += 1
            totalBytes += approxBytes
            attachments.push(cached)
            const excerptMatch = cached.note?.match(/^Sent (\d+:\d+–\d+:\d+ excerpt) of /)
            const sentLabel = excerptMatch
              ? `${target.label} (${excerptMatch[1]})`
              : target.label
            if (!sentTracks.includes(sentLabel)) sentTracks.push(sentLabel)
          } else {
            const reason = 'Inline audio request limit reached (max 3 tracks / 3.2 MB compacted per request).'
            skippedTracks.push({ label: target.label, reason })
            attachments.push({
              assetId: asset.id,
              name: asset.name,
              type: asset.type,
              mimeType: cached.mimeType,
              metadataOnly: true,
              note: reason,
            })
          }
        } else {
          skippedTracks.push({
            label: target.label,
            reason: cached.note || 'Audio file could not be attached inline.',
          })
          attachments.push(cached)
        }
        continue
      }

      if (!file) {
        const reason = `Audio for ${target.label} (“${asset.name}”) is not in session memory. Re-upload it to let Artuvo listen.`
        skippedTracks.push({ label: target.label, reason })
        attachments.push({
          assetId: asset.id,
          name: asset.name,
          type: asset.type,
          metadataOnly: true,
          note: reason,
        })
        continue
      }

      const mimeType = MIME_BY_EXT[suffix] || (file.type || undefined)
      if (!mimeType || !mimeType.startsWith('audio/')) {
        const reason = `“${asset.name}” is not a supported inline audio format for listening.`
        skippedTracks.push({ label: target.label, reason })
        attachments.push(
          rememberAttachment(cacheKey, {
            assetId: asset.id,
            name: asset.name,
            type: asset.type,
            mimeType,
            metadataOnly: true,
            note: reason,
          }),
        )
        continue
      }

      if (file.size === 0) {
        const reason = `“${asset.name}” on ${target.label} is empty and cannot be heard.`
        skippedTracks.push({ label: target.label, reason })
        attachments.push(
          rememberAttachment(cacheKey, {
            assetId: asset.id,
            name: asset.name,
            type: asset.type,
            mimeType,
            metadataOnly: true,
            note: reason,
          }),
        )
        continue
      }

      let preparedBase64 = ''
      let preparedMime = mimeType
      let preparedBytes = file.size
      let preparedNote: string | undefined
      let preparedLabel = target.label

      if (file.size > REMIX_FAST_PASSTHROUGH_BYTES) {
        const compacted = await compactRemixAudioFile(file, rawFocusOffset)
        if (compacted) {
          preparedBase64 = compacted.base64Data
          preparedMime = compacted.mimeType
          preparedBytes = compacted.byteLength
          preparedNote = compacted.note
          if (compacted.excerptLabel) {
            preparedLabel = `${target.label} (${compacted.excerptLabel})`
          }
        } else if (file.size > MAX_REMIX_RAW_FALLBACK_BYTES) {
          const mb = (file.size / (1024 * 1024)).toFixed(1)
          const reason = `“${asset.name}” on ${target.label} is ${mb} MB and could not be compacted in this browser; upload a clip under 2.5 MB or a standard MP3/WAV for listening.`
          skippedTracks.push({ label: target.label, reason })
          attachments.push(
            rememberAttachment(cacheKey, {
              assetId: asset.id,
              name: asset.name,
              type: asset.type,
              mimeType,
              metadataOnly: true,
              note: reason,
            }),
          )
          continue
        }
      }

      if (
        inlineCount >= MAX_INLINE_FILES ||
        totalBytes + preparedBytes > MAX_REMIX_TOTAL_INLINE_BYTES
      ) {
        const reason = `“${asset.name}” on ${target.label} could not be included because the 3.2 MB / 3-track audio request limit was reached.`
        skippedTracks.push({ label: target.label, reason })
        attachments.push({
          assetId: asset.id,
          name: asset.name,
          type: asset.type,
          mimeType: preparedMime,
          metadataOnly: true,
          note: reason,
        })
        continue
      }

      try {
        if (!preparedBase64) {
          const buffer = await file.arrayBuffer()
          preparedBase64 = arrayBufferToBase64(buffer)
          preparedBytes = file.size
        }
        inlineCount += 1
        totalBytes += preparedBytes
        attachments.push(
          rememberAttachment(cacheKey, {
            assetId: asset.id,
            name: asset.name,
            type: asset.type,
            mimeType: preparedMime,
            base64Data: preparedBase64,
            metadataOnly: false,
            ...(preparedNote ? { note: preparedNote } : {}),
          }),
        )
        if (!sentTracks.includes(preparedLabel)) sentTracks.push(preparedLabel)
      } catch {
        const reason = `Failed to read “${asset.name}” on ${target.label} from browser memory.`
        skippedTracks.push({ label: target.label, reason })
        attachments.push({
          assetId: asset.id,
          name: asset.name,
          type: asset.type,
          mimeType: preparedMime,
          metadataOnly: true,
          note: reason,
        })
      }
    }
  }

  return {
    attachments,
    sentTracks,
    skippedTracks,
    hasInlineAudio: attachments.some((a) => !a.metadataOnly && Boolean(a.base64Data)),
  }
}

export interface BuildContextOptions {
  activeCanvas?: DesignCanvas
  allCanvases?: DesignCanvas[]
  selectedElementIds?: string[]
  musicData?: MusicProjectData
  selectedClipId?: string | null
  selectedTrack?: number | null
  metronomeOn?: boolean
  playheadTime?: number
  attachments?: AiAttachmentPayload[]
  audioListeningReport?: {
    sentTracks: string[]
    skippedTracks: { label: string; reason: string }[]
  }
  editProposalsRequested?: boolean
  newlyAddedTracks?: { name: string; trackNumber: number; start: number }[]
}

function getApproximateUserRegion(): string | undefined {
  const parts: string[] = []
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone?.trim()
    if (tz) parts.push(tz)
  } catch {
    // Ignore Intl errors
  }
  try {
    const lang = typeof navigator !== 'undefined' ? navigator.language?.trim() : ''
    if (lang) parts.push(lang)
  } catch {
    // Ignore navigator errors
  }
  return parts.length > 0 ? parts.join(', ') : undefined
}

export function buildProjectAiContext(
  project: Project,
  options: BuildContextOptions = {},
): ProjectAiContext {
  const routed = routeAssistant(project)
  const taskRow =
    project.kind === 'music'
      ? content[project.kind].tasks[project.original.task] || content[project.kind].tasks[0]
      : undefined
  const taskLabel = project.kind === 'design' ? 'Design Studio' : taskRow?.[0] || routed.pathwayLabel

  const creativeDna: Record<string, string> = {}
  for (const [k, v] of Object.entries(project.original.prefs)) {
    if (v?.trim()) creativeDna[k] = v.trim()
  }
  for (const [k, v] of Object.entries(project.prefs)) {
    if (v?.trim()) creativeDna[k] = v.trim()
  }

  const allDecisions = {
    ...project.decisions,
    ...(options.activeCanvas?.decisions || {}),
  }

  const acceptedSet = new Set<string>()
  const rejectedSet = new Set<string>()
  for (const [key, val] of Object.entries(allDecisions)) {
    if (key.startsWith('ai:')) continue
    if (val === 'saved' || val === 'accepted' || key.startsWith('type:saved:')) {
      acceptedSet.add(key.replace(/^type:saved:/, 'Typography: '))
    } else if (val === 'dismissed' || val === 'rejected' || key.startsWith('type:dismissed:')) {
      rejectedSet.add(key.replace(/^type:dismissed:/, 'Typography: '))
    }
  }
  const acceptedSuggestions = [...acceptedSet].slice(0, 12)
  const rejectedSuggestions = [...rejectedSet].slice(0, 12)

  const inlineSet = new Set(
    (options.attachments || []).filter((a) => !a.metadataOnly).map((a) => a.assetId),
  )
  const assets = collectProjectAssets(project, options.activeCanvas)

  const conversationHistory = project.messages
    .filter(
      (entry) =>
        Boolean(entry.text?.trim()) &&
        (project.kind === 'design' || !entry.pathway || entry.pathway === routed.pathway),
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((entry) => ({
      role: (entry.role === 'You' ? 'user' : 'assistant') as 'user' | 'assistant',
      text: entry.text.slice(0, MAX_HISTORY_MESSAGE_CHARS),
    }))

  const consentEvents = [
    ...(project.consent?.scopeNote ? [project.consent.scopeNote] : []),
    ...project.messages
      .map((entry) => entry.consentRequest?.resolutionNote)
      .filter((note): note is string => Boolean(note?.trim())),
  ].slice(-6)

  const approximateRegion = getApproximateUserRegion()

  const baseContext: ProjectAiContext = {
    projectId: project.id,
    projectTitle: project.title,
    category: project.kind,
    taskIndex: project.kind === 'design' ? 0 : project.original.task,
    taskLabel,
    pathway: routed.pathway,
    botId: routed.assistantId,
    knowledgeBaseId: routed.knowledgeBaseId,
    ...(approximateRegion ? { approximateRegion } : {}),
    originalPrompt: project.original.text || '',
    referenceLink: project.original.link || undefined,
    uploadedFiles: assets.map((asset) => ({
      id: asset.id,
      name: asset.name,
      type: asset.type,
      source: asset.source,
      inlineAttached: inlineSet.has(asset.id),
    })),
    creativeDna,
    acceptedSuggestions,
    rejectedSuggestions,
    consentEvents,
    conversationHistory,
  }

  if (project.kind === 'design') {
    const activeCanvas =
      options.activeCanvas ||
      project.designCanvases?.find((c) => c.id === project.activeCanvasId) ||
      project.designCanvases?.[0]
    const nodes = activeCanvas ? activeCanvas.nodes : project.nodes
    const selectedIds = options.selectedElementIds || []
    const groups = activeCanvas?.groups || []
    const isUntouchedStarterNode = (item: Project['nodes'][number]) => {
      if (selectedIds.includes(item.id)) return false
      if (
        item.title === 'Starting colour palette' &&
        item.text === 'Warm neutrals, a soft earthy accent and a grounded dark.' &&
        item.source === 'AI suggestion' &&
        !item.activeColor
      ) {
        return true
      }
      if (
        item.title === 'Moodboard notes' &&
        item.text === 'Collect textures, shapes and things you want to preserve.'
      ) {
        return true
      }
      if (
        item.title === 'Typography exploration' &&
        !item.text.trim() &&
        !item.typographyPreview &&
        item.source === 'AI suggestion'
      ) {
        return true
      }
      return false
    }
    const meaningfulNodes = nodes.filter((item) => !isUntouchedStarterNode(item))

    // Prioritize selected elements and cap total elements to avoid bloated payloads
    const prioritizedNodes = [
      ...meaningfulNodes.filter((item) => selectedIds.includes(item.id)),
      ...meaningfulNodes.filter((item) => !selectedIds.includes(item.id)),
    ].slice(0, MAX_DESIGN_ELEMENTS)

    const brandKitFiles = assets.filter(isBrandKitAsset).map((a) => a.name)

    baseContext.designContext = {
      activeCanvasId: activeCanvas?.id || 'overview',
      activeCanvasName: activeCanvas?.name || 'Overview',
      activeCanvasNotes: activeCanvas?.notes || '',
      ...(activeCanvas?.myDirection?.trim() ? { myDirection: activeCanvas.myDirection.trim() } : {}),
      ...(activeCanvas?.fixChecklist?.length
        ? {
            fixChecklist: activeCanvas.fixChecklist.map((item) => ({
              text: item.text,
              done: item.done,
            })),
          }
        : {}),
      ...(brandKitFiles.length ? { brandKitFiles } : {}),
      allCanvasNames: (options.allCanvases || project.designCanvases || []).map((c) => c.name),
      selectedElementIds: selectedIds,
      elements: prioritizedNodes.map((item) => ({
        id: item.id,
        title: item.title,
        type: item.type,
        source: item.source,
        text: item.text.slice(0, 220),
        colors: item.colors,
        activeColor: item.activeColor,
        typographyPreview: item.typographyPreview,
        ...(item.pins?.length
          ? {
              pins: item.pins.map((pin) => ({
                number: pin.number,
                position: describeRoughPosition(pin.xPct, pin.yPct),
                note: pin.note,
              })),
            }
          : {}),
        isSelected: selectedIds.includes(item.id),
      })),
      groups: groups.map((group) => ({
        id: group.id,
        name: group.name,
        elementTitles: group.nodeIds
          .map((id) => meaningfulNodes.find((n) => n.id === id)?.title)
          .filter((t): t is string => Boolean(t)),
        includesSelected: group.nodeIds.some((id) => selectedIds.includes(id)),
      })),
    }
  } else {
    const music = options.musicData || project.music
    if (music) {
      const hasUntouchedEmotions =
        !music.emotionsCustomized &&
        music.emotions.join('|') === 'Anticipation|Tension|Release' &&
        !project.history.some((h) => h.toLowerCase().includes('emotional'))
      const hasUntouchedSections =
        !music.sectionsCustomized &&
        music.sections.map((s) => s.title).join('|') ===
          'Opening|Development|Turning Point|Climax|Resolution' &&
        music.sections.every((s) => !s.note.trim() && s.references.length === 0) &&
        !project.history.some((h) => h.toLowerCase().includes('storyboard'))
      const hasCustomBpm = Boolean(
        music.bpmCustomized ||
          project.original.prefs['Preferred tempo or BPM']?.trim() ||
          project.history.includes('Changed project BPM'),
      )
      const hasCustomDuration = Boolean(
        music.durationCustomized || project.original.prefs['Target duration']?.trim(),
      )

      if (routed.pathway === 'remixing' && options.newlyAddedTracks?.length) {
        baseContext.creativeDna['New track added to timeline'] = options.newlyAddedTracks
          .map(
            (t) =>
              `"${t.name}" placed on Track ${t.trackNumber} at ${Math.floor(t.start / 60)}:${String(Math.floor(t.start % 60)).padStart(2, '0')}`,
          )
          .join('; ')
      }

      const trackCount =
        routed.pathway === 'remixing'
          ? Math.max(music.trackCount ?? 2, ...music.clips.map((c) => c.track + 1))
          : 0
      const selectedClip = options.selectedClipId
        ? music.clips.find((c) => c.id === options.selectedClipId)
        : undefined
      const selectedTrackIdx =
        selectedClip !== undefined
          ? selectedClip.track
          : options.selectedTrack !== undefined && options.selectedTrack !== null
            ? options.selectedTrack
            : undefined

      const tracks =
        routed.pathway === 'remixing'
          ? Array.from({ length: trackCount }, (_, idx) => {
              const clipsOnTrack = music.clips.filter((c) => c.track === idx)
              const trackEnd = clipsOnTrack.reduce(
                (maxEnd, clip) => Math.max(maxEnd, clip.start + clip.duration),
                0,
              )
              return {
                trackNumber: idx + 1,
                name: music.trackNames?.[idx]?.trim() || `Track ${idx + 1}`,
                lengthSeconds: Number(trackEnd.toFixed(1)),
                clipCount: clipsOnTrack.length,
                muted: Boolean(music.mutedTracks?.includes(idx)),
                solo: music.soloTrack === idx,
                isSelected: selectedTrackIdx === idx,
              }
            })
          : undefined

      const activeStoryboard =
        music.storyboardCanvases?.find((c) => c.id === music.activeStoryboardCanvasId) ||
        music.storyboardCanvases?.[0]
      const activeCards = activeStoryboard
        ? activeStoryboard.freeformCards
        : music.storyboardFreeformCards || []
      const activeArrows = activeStoryboard
        ? activeStoryboard.arrows
        : music.storyboardArrows || []
      const activeToolState = activeStoryboard
        ? activeStoryboard.toolState
        : music.storyboardToolState
      const activeTabName = activeStoryboard?.name || 'Overview'
      const cardLabelById = new Map(
        activeCards.map((c) => [c.id, c.title.trim() || c.kind]),
      )

      const activeCardSections: StorySection[] = activeCards.map((card) => {
        const title = card.title.trim() ? `${card.title.trim()} (${card.kind})` : card.kind
        const outgoingRefs = activeArrows
          .filter((edge) => edge.fromId === card.id)
          .map((edge) => cardLabelById.get(edge.toId) || edge.toId)
        const noteParts = [
          card.text.trim(),
          card.tags?.length ? `Feelings: ${card.tags.join(', ')}` : '',
          card.audioName ? `Audio: ${card.audioName}` : '',
          card.imageName ? `Image: ${card.imageName}` : '',
          card.source ? `[${normalizeOwnershipSource(card.source)}]` : '',
        ].filter(Boolean)
        return {
          id: card.id,
          title,
          note: noteParts.join(' · '),
          references: outgoingRefs,
        }
      })

      const activeToolSections: StorySection[] = []
      if (activeStoryboard?.includeAutoTools !== false && activeToolState) {
        if (activeToolState.blockMapper?.length) {
          activeToolSections.push({
            id: 'tool-block-mapper',
            title: 'Song Structure (Block Mapper)',
            note: activeToolState.blockMapper.join(' → '),
            references: [],
          })
        }
        if (activeToolState.phaseCurve?.length) {
          activeToolSections.push({
            id: 'tool-phase-curve',
            title: 'Energy Arc (Phase Curve)',
            note: activeToolState.phaseCurve.map((p) => `${p.section}: ${p.intensity}/10`).join(' · '),
            references: [],
          })
        }
        if (activeToolState.rhymeValidator?.lines?.some((l) => l.trim())) {
          activeToolSections.push({
            id: 'tool-rhyme-validator',
            title: `Rhyme Draft (${activeToolState.rhymeValidator.scheme})`,
            note: activeToolState.rhymeValidator.lines.filter((l) => l.trim()).join(' / '),
            references: [],
          })
        }
        if (activeToolState.sensoryChecklist && (activeToolState.sensoryChecklist.checked.length || activeToolState.sensoryChecklist.detail.trim())) {
          activeToolSections.push({
            id: 'tool-sensory-checklist',
            title: 'Sensory Palette',
            note: [
              activeToolState.sensoryChecklist.checked.join(', '),
              activeToolState.sensoryChecklist.detail.trim(),
            ]
              .filter(Boolean)
              .join(' — '),
            references: [],
          })
        }
        if (activeToolState.hookHighlighter && (activeToolState.hookHighlighter.hook.trim() || activeToolState.hookHighlighter.lyrics.trim())) {
          activeToolSections.push({
            id: 'tool-hook-highlighter',
            title: 'Hook Highlighter',
            note: [
              activeToolState.hookHighlighter.hook.trim() ? `Hook: ${activeToolState.hookHighlighter.hook.trim()}` : '',
              activeToolState.hookHighlighter.lyrics.trim(),
            ]
              .filter(Boolean)
              .join(' — '),
            references: [],
          })
        }
      }

      const legacySections = !hasUntouchedSections ? music.sections : []
      const songwritingSections =
        routed.pathway === 'songwriting'
          ? [...activeCardSections, ...activeToolSections, ...legacySections]
          : []
      const songwritingNotes =
        routed.pathway === 'songwriting' && (music.storyboardCanvases?.length || activeCards.length > 0)
          ? [`Active tab: ${activeTabName}`, music.notes].filter((v) => v?.trim()).join('\n')
          : music.notes

      baseContext.musicContext = {
        emotions:
          routed.pathway === 'songwriting' && !hasUntouchedEmotions ? music.emotions : [],
        sections: songwritingSections,
        creativeNotes: songwritingNotes,
        bpm: routed.pathway === 'remixing' ? music.bpm : hasCustomBpm ? music.bpm : undefined,
        duration:
          routed.pathway === 'remixing'
            ? music.duration
            : hasCustomDuration
              ? music.duration
              : undefined,
        metronomeOn: routed.pathway === 'remixing' ? Boolean(options.metronomeOn) : undefined,
        selectedTrack: routed.pathway === 'remixing' ? selectedTrackIdx : undefined,
        playheadTime: routed.pathway === 'remixing' ? options.playheadTime : undefined,
        tracks,
        audioListeningReport:
          routed.pathway === 'remixing' ? options.audioListeningReport : undefined,
        editProposalsRequested:
          routed.pathway === 'remixing' ? options.editProposalsRequested : undefined,
        clips:
          routed.pathway === 'remixing'
            ? music.clips.map((clip) => ({
                id: clip.id,
                name: clip.name,
                track: clip.track,
                start: clip.start,
                duration: clip.duration,
                trimStart: clip.trimStart,
                trimEnd: clip.trimEnd,
                volume: clip.volume,
                fadeIn: clip.fadeIn,
                fadeOut: clip.fadeOut,
                speed: clip.speed,
                source: clip.source,
                isSelected: options.selectedClipId === clip.id,
              }))
            : [],
        markers: routed.pathway === 'remixing' ? music.markers : [],
      }
    }
  }

  return baseContext
}
