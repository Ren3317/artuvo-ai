import { forwardRef } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { badge } from '../ui'

const markdownHeadingClass =
  'pt-1 first:pt-0 text-[13.5px] font-extrabold leading-snug tracking-tight text-ink'

const botMarkdownComponents: Components = {
  h1: ({ children }) => <h3 className={markdownHeadingClass}>{children}</h3>,
  h2: ({ children }) => <h3 className={markdownHeadingClass}>{children}</h3>,
  h3: ({ children }) => <h3 className={markdownHeadingClass}>{children}</h3>,
  h4: ({ children }) => <h4 className={markdownHeadingClass}>{children}</h4>,
  h5: ({ children }) => <h5 className={markdownHeadingClass}>{children}</h5>,
  h6: ({ children }) => <h6 className={markdownHeadingClass}>{children}</h6>,
  p: ({ children }) => <p className="break-words">{children}</p>,
  strong: ({ children }) => <strong className="font-extrabold text-ink">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="list-disc space-y-1.5 pl-5 text-ink">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal space-y-1.5 pl-5 text-ink">{children}</ol>,
  li: ({ children }) => (
    <li className="space-y-1 break-words [&>ol]:mt-1.5 [&>ul]:mt-1.5">{children}</li>
  ),
  a: ({ href, children }) => {
    const safeHref = href && /^(https?:|mailto:|\/)/i.test(href) ? href : undefined
    if (!safeHref) return <span className="underline">{children}</span>
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-violet underline underline-offset-2 hover:opacity-80"
      >
        {children}
      </a>
    )
  },
  code: ({ children, className }) => (
    <code
      className={`rounded bg-soft px-1 py-0.5 font-mono text-[12px] text-ink ${className || ''}`}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-xs text-ink [&_code]:bg-transparent [&_code]:p-0">
      {children}
    </pre>
  ),
  blockquote: ({ children }) => (
    <blockquote className="space-y-1.5 border-l-2 border-violet pl-3 text-muted">
      {children}
    </blockquote>
  ),
  hr: () => <hr className="border-line" />,
}

export function BotMarkdown({
  text,
  className = 'text-sm leading-relaxed',
}: {
  text: string
  className?: string
}) {
  if (!text.trim()) return null
  return (
    <div className={`space-y-2.5 text-ink ${className}`}>
      <Markdown remarkPlugins={[remarkBreaks]} components={botMarkdownComponents}>
        {text}
      </Markdown>
    </div>
  )
}

export const AiThinkingIndicator = forwardRef<
  HTMLDivElement,
  { assistantName: string; elapsedSeconds?: number; statusText?: string }
>(function AiThinkingIndicator({ assistantName, elapsedSeconds, statusText }, ref) {
  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      className="space-y-2 rounded-xl border border-violet/35 bg-soft/60 p-3 text-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={badge}>{assistantName}</span>
        <div className="flex items-center gap-2">
          {typeof elapsedSeconds === 'number' && (
            <span className="font-mono text-[11px] font-semibold text-muted tabular-nums">
              {elapsedSeconds}s
            </span>
          )}
          <span className="flex items-center gap-1" aria-hidden="true">
            <span className="size-1.5 rounded-full bg-violet motion-safe:animate-pulse" />
            <span
              className="size-1.5 rounded-full bg-violet motion-safe:animate-pulse"
              style={{ animationDelay: '180ms' }}
            />
            <span
              className="size-1.5 rounded-full bg-violet motion-safe:animate-pulse"
              style={{ animationDelay: '360ms' }}
            />
          </span>
        </div>
      </div>
      <p className="text-muted">
        {statusText || (typeof elapsedSeconds === 'number' ? 'Artuvo is thinking…' : 'Thinking through ideas…')}
      </p>
    </div>
  )
})

export function AiErrorBanner({
  message,
  onRetry,
  onDismiss,
  disabled = false,
}: {
  message: string
  onRetry?: () => void
  onDismiss?: () => void
  disabled?: boolean
}) {
  if (!message.trim()) return null
  return (
    <div
      role="alert"
      className="space-y-2 rounded-xl border border-line bg-soft p-3 text-sm text-ink"
    >
      <p className="text-xs leading-relaxed font-semibold text-ink">{message}</p>
      {(onRetry || onDismiss) && (
        <div className="flex flex-wrap items-center gap-2">
          {onRetry && (
            <button
              type="button"
              disabled={disabled}
              onClick={onRetry}
              className="inline-flex min-h-8 items-center rounded-lg bg-violet px-2.5 py-1 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              Retry
            </button>
          )}
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex min-h-8 items-center rounded-lg px-2 py-1 text-xs font-bold text-muted hover:bg-card hover:text-ink"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function scrollBehavior(): ScrollBehavior {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
}

export function scrollChatToRevealElement(
  container: HTMLElement | null,
  el: HTMLElement | null,
  padding = 12,
) {
  if (!container || !el) return
  const cRect = container.getBoundingClientRect()
  const elRect = el.getBoundingClientRect()
  if (elRect.bottom > cRect.bottom - padding) {
    container.scrollTo({
      top: Math.max(0, container.scrollTop + (elRect.bottom - cRect.bottom) + padding),
      behavior: scrollBehavior(),
    })
  } else if (elRect.top < cRect.top + padding) {
    container.scrollTo({
      top: Math.max(0, container.scrollTop + (elRect.top - cRect.top) - padding),
      behavior: scrollBehavior(),
    })
  }
}

export function scrollChatToMessageTop(
  container: HTMLElement | null,
  messageId: string,
  padding = 12,
) {
  if (!container || !messageId) return
  const target = Array.from(container.querySelectorAll<HTMLElement>('[data-message-id]')).find(
    node => node.dataset.messageId === messageId,
  )
  if (!target) return
  const cRect = container.getBoundingClientRect()
  const tRect = target.getBoundingClientRect()
  container.scrollTo({
    top: Math.max(0, container.scrollTop + (tRect.top - cRect.top) - padding),
    behavior: scrollBehavior(),
  })
}
