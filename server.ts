import express from 'express'
import path from 'node:path'
import type { AiAssistantRequest, AiErrorResponse, AiStreamEvent } from './src/ai/types.ts'
import { VALID_PATHWAYS, listBotMetadata } from './server/ai/bots/index.ts'
import {
  GeminiServiceError,
  generateBotResponse,
  streamRemixingBotResponse,
} from './server/ai/geminiService.ts'
import { KNOWLEDGE_BASES } from './server/ai/knowledge/index.ts'

const PORT = Number(process.env.PORT) || 3000
const HOST = '0.0.0.0'
const isProd = process.env.NODE_ENV === 'production'

async function startServer() {
  const app = express()
  app.use(express.json({ limit: '15mb' }))
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    const e = err as { type?: string; status?: number; message?: string } | null
    if (e?.type === 'entity.too.large' || e?.status === 413) {
      const errorPayload: AiErrorResponse = {
        error: 'The audio payload is too large for a single AI request (15 MB limit). Try selecting a smaller clip or asking without attaching extra tracks.',
        code: 'INVALID_REQUEST',
        errorType: 'bad_request',
      }
      res.status(413).json(errorPayload)
      return
    }
    if (err instanceof SyntaxError && e?.status === 400) {
      const errorPayload: AiErrorResponse = {
        error: 'Malformed JSON request sent to the AI server.',
        code: 'INVALID_REQUEST',
        errorType: 'bad_request',
      }
      res.status(400).json(errorPayload)
      return
    }
    next(err)
  })

  app.get('/api/ai/bots', (_req, res) => {
    res.json({
      bots: listBotMetadata(),
      knowledgeBases: Object.values(KNOWLEDGE_BASES).map((kb) => {
        const status = kb.getStatus()
        return {
          id: kb.id,
          name: kb.name,
          category: kb.category,
          description: kb.description,
          entryCount: kb.entries.length,
          loaded: status.loaded,
          validCount: status.validCount,
          validationErrors: status.errors.length,
        }
      }),
    })
  })

  app.post('/api/ai/assist', async (req, res) => {
    const body = req.body as Partial<AiAssistantRequest> | undefined
    const pathway = body?.context?.pathway
    const userMessage = body?.userMessage?.trim()

    if (!body?.context || !pathway || !VALID_PATHWAYS.has(pathway) || !userMessage) {
      const errorPayload: AiErrorResponse = {
        error: 'A valid creative pathway, project context, and message are required.',
        code: 'INVALID_REQUEST',
        errorType: 'bad_request',
      }
      res.status(400).json(errorPayload)
      return
    }

    try {
      const result = await generateBotResponse({
        context: body.context,
        userMessage,
        attachments: body.attachments,
      })
      res.json(result)
    } catch (error) {
      if (error instanceof GeminiServiceError) {
        const errorPayload: AiErrorResponse = {
          error: error.message,
          code: error.code,
          errorType: error.errorType,
        }
        res.status(error.status).json(errorPayload)
        return
      }

      const errorPayload: AiErrorResponse = {
        error: error instanceof Error ? error.message : 'Unable to process AI request.',
        code: 'UPSTREAM_ERROR',
        errorType: 'server_5xx',
      }
      res.status(500).json(errorPayload)
    }
  })

  app.post('/api/ai/assist/stream', async (req, res) => {
    const body = req.body as Partial<AiAssistantRequest> | undefined
    const pathway = body?.context?.pathway
    const userMessage = body?.userMessage?.trim()

    if (!body?.context || !pathway || !VALID_PATHWAYS.has(pathway) || !userMessage) {
      const errorPayload: AiErrorResponse = {
        error: 'A valid creative pathway, project context, and message are required.',
        code: 'INVALID_REQUEST',
        errorType: 'bad_request',
      }
      res.status(400).json(errorPayload)
      return
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8')
    res.setHeader('Cache-Control', 'no-cache, no-transform')
    res.setHeader('Connection', 'keep-alive')
    res.setHeader('X-Accel-Buffering', 'no')
    res.flushHeaders?.()

    const writeEvent = (event: AiStreamEvent) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(event)}\n\n`)
      }
    }

    const disconnectController = new AbortController()
    res.on('close', () => {
      if (!res.writableEnded) {
        disconnectController.abort()
      }
    })

    try {
      await streamRemixingBotResponse(
        {
          context: body.context,
          userMessage,
          attachments: body.attachments,
        },
        writeEvent,
        disconnectController.signal,
      )
    } catch (error) {
      if (!res.writableEnded) {
        if (error instanceof GeminiServiceError) {
          writeEvent({
            type: 'error',
            error: error.message,
            code: error.code,
            status: error.status,
            errorType: error.errorType,
          })
        } else {
          writeEvent({
            type: 'error',
            error: error instanceof Error ? error.message : 'Unable to process AI request.',
            code: 'UPSTREAM_ERROR',
            status: 500,
            errorType: 'server_5xx',
          })
        }
      }
    } finally {
      if (!res.writableEnded) {
        res.end()
      }
    }
  })

  if (!isProd) {
    const { createServer } = await import('vite')
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else {
    const distDir = path.resolve(process.cwd(), 'dist')
    app.use(express.static(distDir))
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  }

  app.listen(PORT, HOST, () => {
    console.log(`Artuvo server listening on http://${HOST}:${PORT}`)
  })
}

startServer().catch((err) => {
  console.error('Failed to start Artuvo server:', err)
  process.exit(1)
})
