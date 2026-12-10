import type {
  AiAssistantRequest,
  AiAssistantResponse,
  AiBotMetadata,
  AiDiagnosticErrorType,
  AiErrorCode,
  AiErrorResponse,
  AiStreamEvent,
} from './types'

const CLIENT_STREAM_TIMEOUT_MS = 100_000

export class AiClientError extends Error {
  readonly code: AiErrorCode
  readonly errorType?: AiDiagnosticErrorType

  constructor(
    message: string,
    code: AiErrorCode = 'UPSTREAM_ERROR',
    errorType?: AiDiagnosticErrorType,
  ) {
    super(message)
    this.code = code
    this.errorType = errorType
  }
}

export async function requestAiPartner(
  request: AiAssistantRequest,
): Promise<AiAssistantResponse> {
  const controller = new AbortController()
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 90_000)
  let response: Response
  try {
    response = await fetch('/api/ai/assist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiClientError(
        'The AI request timed out after 90 seconds. Please try a shorter prompt.',
        'TIMEOUT',
        'timeout',
      )
    }
    throw new AiClientError(
      error instanceof Error && error.message
        ? `Unable to connect to the AI server (${error.message}).`
        : 'Unable to connect to the AI server (/api/ai/assist).',
      'UPSTREAM_ERROR',
      'server_5xx',
    )
  } finally {
    globalThis.clearTimeout(timeoutId)
  }

  let payload: unknown = null
  try {
    payload = await response.json()
  } catch {
    // Non-JSON response
  }

  if (!response.ok) {
    const err = payload as Partial<AiErrorResponse> | null
    throw new AiClientError(
      err?.error || `AI request failed with status ${response.status}.`,
      err?.code || 'UPSTREAM_ERROR',
      err?.errorType,
    )
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof (payload as Partial<AiAssistantResponse>).reply !== 'string' ||
    typeof (payload as Partial<AiAssistantResponse>).assistantId !== 'string'
  ) {
    throw new AiClientError(
      'The AI endpoint (/api/ai/assist) did not return a valid AI response. Make sure the Artuvo server is running.',
      'UPSTREAM_ERROR',
    )
  }

  return payload as AiAssistantResponse
}

export async function requestAiPartnerStream(
  request: AiAssistantRequest,
  callbacks: {
    onStatus?: (phase: 'thinking' | 'retrying', attempt: number) => void
    onDelta?: (replyText: string) => void
  } = {},
): Promise<AiAssistantResponse> {
  const controller = new AbortController()
  const timeoutId = globalThis.setTimeout(() => controller.abort(), CLIENT_STREAM_TIMEOUT_MS)
  let response: Response

  try {
    response = await fetch('/api/ai/assist/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: controller.signal,
    })
  } catch (error) {
    globalThis.clearTimeout(timeoutId)
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiClientError(
        'Request timed out after 100 seconds. Please try a shorter question or a smaller audio clip.',
        'TIMEOUT',
        'timeout',
      )
    }
    throw new AiClientError(
      error instanceof Error && error.message
        ? `Unable to reach the Artuvo AI server (${error.message}). Check that the server is running and retry.`
        : 'Unable to reach the Artuvo AI server. Check your connection and retry.',
      'UPSTREAM_ERROR',
      'server_5xx',
    )
  }

  if (!response.ok) {
    globalThis.clearTimeout(timeoutId)
    let errPayload: Partial<AiErrorResponse> | null = null
    try {
      errPayload = (await response.json()) as Partial<AiErrorResponse>
    } catch {
      // Non-JSON error body
    }
    const status = response.status
    const fallbackMessage =
      status === 429
        ? 'Rate limit reached (429). Please wait a few seconds and click Retry.'
        : status === 413 || status === 400
          ? 'Invalid or oversized request (400). Try selecting a smaller clip.'
          : status >= 500
            ? `Server error (${status}). Please try again in a moment.`
            : `AI request failed with status ${status}.`
    throw new AiClientError(
      errPayload?.error || fallbackMessage,
      errPayload?.code || (status === 429 ? 'RESOURCE_EXHAUSTED' : status >= 500 ? 'UPSTREAM_ERROR' : 'INVALID_REQUEST'),
      errPayload?.errorType || (status === 429 ? 'rate_limit_429' : status >= 500 ? 'server_5xx' : 'bad_request'),
    )
  }

  const reader = response.body?.getReader()
  if (!reader) {
    globalThis.clearTimeout(timeoutId)
    throw new AiClientError(
      'Streaming response body was unavailable from the server.',
      'UPSTREAM_ERROR',
      'server_5xx',
    )
  }

  const decoder = new TextDecoder()
  let buffer = ''
  let finalResponse: AiAssistantResponse | null = null

  try {
    while (true) {
      const { value, done } = await reader.read()
      if (value) {
        buffer += decoder.decode(value, { stream: !done })
        const events = buffer.split('\n\n')
        buffer = events.pop() || ''

        for (const rawBlock of events) {
          const dataLines = rawBlock
            .split('\n')
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trimStart())
          if (!dataLines.length) continue
          const jsonStr = dataLines.join('\n')
          let event: AiStreamEvent | null = null
          try {
            event = JSON.parse(jsonStr) as AiStreamEvent
          } catch {
            continue
          }
          if (event.type === 'status') {
            callbacks.onStatus?.(event.phase, event.attempt)
          } else if (event.type === 'delta') {
            callbacks.onDelta?.(event.replyText)
          } else if (event.type === 'done') {
            finalResponse = event.response
          } else if (event.type === 'error') {
            throw new AiClientError(event.error, event.code, event.errorType)
          }
        }
      }
      if (done) break
    }
  } catch (error) {
    if (error instanceof AiClientError) throw error
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AiClientError(
        'Request timed out after 100 seconds. Please try a shorter question or a smaller audio clip.',
        'TIMEOUT',
        'timeout',
      )
    }
    throw new AiClientError(
      error instanceof Error && error.message
        ? `Stream interrupted (${error.message}). Click Retry to resend.`
        : 'Stream interrupted before completion. Click Retry to resend.',
      'UPSTREAM_ERROR',
      'server_5xx',
    )
  } finally {
    globalThis.clearTimeout(timeoutId)
    try {
      await reader.cancel()
    } catch {
      // Ignore stream cancel error
    }
  }

  if (!finalResponse) {
    throw new AiClientError(
      'The AI stream ended before a complete reply arrived. Click Retry to resend.',
      'UPSTREAM_ERROR',
      'server_5xx',
    )
  }

  return finalResponse
}

export async function fetchAiBots(): Promise<AiBotMetadata[]> {
  const response = await fetch('/api/ai/bots')
  if (!response.ok) {
    throw new AiClientError(`Failed to load AI bot configurations (${response.status}).`)
  }
  const data = (await response.json()) as { bots: AiBotMetadata[] }
  return data.bots
}
