import { useEffect, useRef } from 'react'
import { Icon } from './art'
import { Button, Modal, menuItem, menuItemDanger, menuSurface } from './ui'

export interface CanvasTabItem {
  id: string
  name: string
}

export interface CanvasTabMenuState {
  canvasId: string
  top: number
  left: number
}

export function getNextCanvasName(canvases: readonly CanvasTabItem[]): string {
  let n = canvases.length + 1
  while (canvases.some((canvas) => canvas.name.trim().toLowerCase() === `canvas ${n}`)) {
    n += 1
  }
  return `Canvas ${n}`
}

export function getDuplicateCanvasName(canvases: readonly CanvasTabItem[], sourceName: string): string {
  let copyName = `${sourceName} copy`
  let copyNum = 2
  while (canvases.some((canvas) => canvas.name.trim().toLowerCase() === copyName.toLowerCase())) {
    copyName = `${sourceName} copy ${copyNum}`
    copyNum += 1
  }
  return copyName
}

export function sanitizeExportFileBase(name: string): string {
  return name.trim().replace(/[<>:"/\\|?*\u0000-\u001F]+/g, '-').replace(/^\.+/, '') || 'Canvas'
}

export function triggerFileDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function escapeSvgText(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]!))
}

export function CanvasTabBar({
  canvases,
  activeCanvasId,
  renamingTabId,
  renameTabDraft,
  onRenameDraftChange,
  onStartRename,
  onCommitRename,
  onCancelRename,
  onSwitchCanvas,
  onAddCanvas,
  tabMenu,
  onToggleTabMenu,
  onCloseTabMenu,
  ariaLabel = 'Canvases',
}: {
  canvases: readonly CanvasTabItem[]
  activeCanvasId: string
  renamingTabId: string | null
  renameTabDraft: string
  onRenameDraftChange: (value: string) => void
  onStartRename: (canvas: CanvasTabItem) => void
  onCommitRename: (canvasId: string, rawName: string) => void
  onCancelRename: () => void
  onSwitchCanvas: (canvasId: string) => void
  onAddCanvas: () => void
  tabMenu: CanvasTabMenuState | null
  onToggleTabMenu: (canvasId: string, rect: DOMRect) => void
  onCloseTabMenu: () => void
  ariaLabel?: string
}) {
  return (
    <>
      <div
        role="tablist"
        aria-label={ariaLabel}
        onScroll={onCloseTabMenu}
        className="flex min-w-0 items-center gap-1 overflow-x-auto py-1 [scrollbar-width:thin]"
      >
        {canvases.map((canvas) => {
          const isActive = canvas.id === activeCanvasId
          const isRenamingThis = renamingTabId === canvas.id
          return (
            <div
              key={canvas.id}
              className={`group flex h-8 shrink-0 items-center gap-0.5 rounded-lg border pl-2.5 pr-1 text-xs font-bold transition-colors ${
                isActive
                  ? 'border-violet/45 bg-soft text-violet shadow-2xs'
                  : 'border-transparent bg-transparent text-muted hover:border-line hover:bg-card hover:text-ink'
              }`}
            >
              {isRenamingThis ? (
                <input
                  autoFocus
                  aria-label={`Rename ${canvas.name} canvas`}
                  value={renameTabDraft}
                  onChange={(e) => onRenameDraftChange(e.target.value)}
                  onBlur={() => onCommitRename(canvas.id, renameTabDraft)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      onCommitRename(canvas.id, renameTabDraft)
                    } else if (e.key === 'Escape') {
                      e.preventDefault()
                      onCancelRename()
                    }
                  }}
                  className="h-6 w-28 rounded border border-violet bg-bg px-1.5 text-xs font-bold text-ink outline-none"
                />
              ) : (
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  title="Click to switch; double-click to rename"
                  onClick={() => onSwitchCanvas(canvas.id)}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    onStartRename(canvas)
                  }}
                  className="max-w-36 truncate py-1 text-left"
                >
                  {canvas.name}
                </button>
              )}
              <button
                type="button"
                data-tab-menu-trigger="true"
                aria-label={`${canvas.name} options`}
                aria-haspopup="menu"
                aria-expanded={tabMenu?.canvasId === canvas.id}
                title={`${canvas.name} options`}
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleTabMenu(canvas.id, e.currentTarget.getBoundingClientRect())
                }}
                className={`grid size-6 shrink-0 place-items-center rounded-md transition-colors hover:bg-card/80 hover:text-ink ${
                  isActive ? 'text-violet' : 'text-muted opacity-75 group-hover:opacity-100'
                }`}
              >
                <Icon name="more" size={14} />
              </button>
            </div>
          )
        })}
      </div>
      <button
        type="button"
        aria-label="New canvas"
        title="New canvas"
        onClick={onAddCanvas}
        className="grid size-8 shrink-0 place-items-center rounded-lg border border-transparent text-muted transition-colors hover:border-line hover:bg-card hover:text-violet"
      >
        <Icon name="plus" size={16} />
      </button>
    </>
  )
}

export function CanvasTabMenu({
  tabMenu,
  canvases,
  onClose,
  onRename,
  onDuplicate,
  onExport,
  onRequestDelete,
}: {
  tabMenu: CanvasTabMenuState | null
  canvases: readonly CanvasTabItem[]
  onClose: () => void
  onRename: (canvas: CanvasTabItem) => void
  onDuplicate: (canvasId: string) => void
  onExport: (canvasId: string) => void
  onRequestDelete: (canvasId: string) => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!tabMenu) return
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null
      if (target?.closest('[data-tab-menu-trigger]')) return
      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose()
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [tabMenu, onClose])

  if (!tabMenu) return null
  const tabMenuCanvas = canvases.find((canvas) => canvas.id === tabMenu.canvasId)
  if (!tabMenuCanvas) return null

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`${tabMenuCanvas.name} options`}
      style={{
        top: Math.min(tabMenu.top, window.innerHeight - 200),
        left: Math.max(8, Math.min(tabMenu.left, window.innerWidth - 176)),
      }}
      className={`fixed z-50 grid min-w-40 ${menuSurface}`}
    >
      <button
        type="button"
        role="menuitem"
        className={menuItem}
        onClick={() => {
          onClose()
          onRename(tabMenuCanvas)
        }}
      >
        Rename
      </button>
      <button
        type="button"
        role="menuitem"
        className={menuItem}
        onClick={() => {
          onClose()
          onDuplicate(tabMenuCanvas.id)
        }}
      >
        Duplicate
      </button>
      <button
        type="button"
        role="menuitem"
        className={menuItem}
        onClick={() => {
          onClose()
          onExport(tabMenuCanvas.id)
        }}
      >
        Export
      </button>
      <div role="separator" className="my-1 h-px bg-[var(--menu-border)]" />
      <button
        type="button"
        role="menuitem"
        disabled={canvases.length <= 1}
        onClick={() => {
          onClose()
          onRequestDelete(tabMenuCanvas.id)
        }}
        className={menuItemDanger}
      >
        Delete
      </button>
    </div>
  )
}

export function DeleteCanvasModal({
  targetCanvas,
  description,
  onCancel,
  onConfirmDelete,
}: {
  targetCanvas: CanvasTabItem | null
  description: string
  onCancel: () => void
  onConfirmDelete: (canvasId: string) => void
}) {
  if (!targetCanvas) return null
  return (
    <Modal title={`Delete “${targetCanvas.name}”?`} close={onCancel}>
      <p className="mb-5 text-sm text-muted">{description}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <button
          type="button"
          onClick={() => onConfirmDelete(targetCanvas.id)}
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#c82828] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#a81e1e]"
        >
          Delete
        </button>
      </div>
    </Modal>
  )
}
