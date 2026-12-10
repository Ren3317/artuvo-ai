import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Icon } from '../art'
import type { Project, Asset } from '../studio'
import { badge, Button, Modal } from '../ui'
import {
  analyzeProjectDataCategories,
  deleteAndRetainProjectData,
  type CategoryDescriptor,
} from './creativeConsent'
import type { CreativeDataCategory } from './types'

export function ExitConsentModal({
  projectTitle,
  busy,
  error,
  onSaveSession,
  onManageData,
  onCancelExit,
}: {
  projectTitle: string
  busy: boolean
  error: string
  onSaveSession: () => void
  onManageData: () => void
  onCancelExit: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  const descId = useId()

  useEffect(() => {
    const dialog = ref.current
    const trigger = document.activeElement as HTMLElement | null
    dialog?.showModal()
    return () => {
      dialog?.close()
      trigger?.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      aria-describedby={descId}
      onCancel={(e) => {
        // Mandatory consent modal cannot be dismissed via Escape.
        e.preventDefault()
      }}
      onClick={(e) => {
        // Mandatory consent modal cannot be dismissed by clicking outside.
        if (e.target === e.currentTarget) {
          e.stopPropagation()
        }
      }}
      className="m-auto max-h-[88dvh] w-[min(92%,520px)] overflow-auto rounded-3xl border border-line bg-card p-6 text-ink shadow-2xl backdrop:bg-[#120b23b3] md:p-8"
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-soft text-violet"
          >
            <Icon name="shield" size={22} />
          </span>
          <div className="min-w-0">
            <span className={badge}>Creative Consent</span>
            <h2 id={headingId} className="mt-2 text-2xl font-extrabold tracking-tight">
              Your ideas stay yours.
            </h2>
          </div>
        </div>

        <p id={descId} className="text-sm leading-relaxed text-muted">
          Before you leave, decide what happens to your creative session.
        </p>

        <div className="rounded-2xl border border-line bg-bg p-4">
          <p className="text-xs font-bold text-muted">Active project</p>
          <p className="mt-0.5 truncate text-sm font-extrabold">{projectTitle}</p>
          <p className="mt-3 text-sm font-semibold text-ink">
            Would you like Artuvo to retain this project&apos;s data so you can continue where you
            left off?
          </p>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            Saving keeps your project only in this browser. It does not grant permission to train AI
            models, share your work, or reuse your ideas for unrelated purposes.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-violet/40 bg-soft p-3 text-xs font-semibold text-ink"
          >
            <p>{error}</p>
          </div>
        )}

        <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
          <Button
            gold
            disabled={busy}
            onClick={onSaveSession}
            className="w-full"
          >
            {busy ? 'Saving & verifying…' : error ? 'Retry save' : 'Yes, save my session'}
          </Button>
          <Button
            disabled={busy}
            onClick={onManageData}
            className="w-full"
          >
            No, manage my data
          </Button>
        </div>

        <div className="flex justify-center pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancelExit}
            className="inline-flex min-h-11 items-center rounded-full px-4 text-xs font-bold text-muted hover:bg-soft hover:text-ink disabled:opacity-50"
          >
            Cancel and return to workspace
          </button>
        </div>
      </div>
    </dialog>
  )
}

export function CreativeDataManagerPanel({
  assistantName,
  project,
  persistedProjects,
  assets,
  onCancel,
  onCompleted,
}: {
  assistantName: string
  project: Project
  persistedProjects: Project[]
  assets: Asset[]
  onCancel: () => void
  onCompleted: (result: {
    deletedEntireProject: boolean
    nextProject?: Project
    nextPersistedProjects: Project[]
    nextAssets: Asset[]
    statusMessage: string
  }) => void
}) {
  const categories = useMemo(() => analyzeProjectDataCategories(project), [project])
  const [selectedForDeletion, setSelectedForDeletion] = useState<CreativeDataCategory[]>(() =>
    categories.map((c) => c.id),
  )
  const [deleteEntireSession, setDeleteEntireSession] = useState(
    () => categories.length === 0,
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmRetain, setConfirmRetain] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const deleteConfirmId = useId()
  const retainConfirmId = useId()

  // Keep default selection synced if project changes
  useEffect(() => {
    const nextCats = analyzeProjectDataCategories(project).map((c) => c.id)
    setSelectedForDeletion(nextCats)
    setDeleteEntireSession(nextCats.length === 0)
    setConfirmDelete(false)
    setConfirmRetain(false)
    setError('')
  }, [project.id])

  const effectiveDeleteSet = useMemo(
    () =>
      new Set<CreativeDataCategory>(
        deleteEntireSession ? categories.map((c) => c.id) : selectedForDeletion,
      ),
    [categories, deleteEntireSession, selectedForDeletion],
  )

  const deletedItems: CategoryDescriptor[] = categories.filter((c) =>
    effectiveDeleteSet.has(c.id),
  )
  const retainedItems: CategoryDescriptor[] = deleteEntireSession
    ? []
    : categories.filter((c) => !effectiveDeleteSet.has(c.id))

  const hasRemainingToRetain = retainedItems.length > 0 && !deleteEntireSession
  const nothingSelected = !deleteEntireSession && deletedItems.length === 0
  const canSubmit =
    !busy &&
    confirmDelete &&
    (!hasRemainingToRetain || confirmRetain)

  function toggleCategory(id: CreativeDataCategory, checked: boolean) {
    setError('')
    if (checked) {
      setSelectedForDeletion((prev) => (prev.includes(id) ? prev : [...prev, id]))
    } else {
      setDeleteEntireSession(false)
      setSelectedForDeletion((prev) => prev.filter((item) => item !== id))
    }
  }

  function handleSelectDeleteEntireSession(checked: boolean) {
    setError('')
    setDeleteEntireSession(checked)
    if (checked) {
      setSelectedForDeletion(categories.map((c) => c.id))
      setConfirmRetain(false)
    }
  }

  async function runDeletion() {
    if (!canSubmit) return
    setBusy(true)
    setError('')
    try {
      const result = await deleteAndRetainProjectData({
        project,
        persistedProjects,
        assets,
        categoriesToDelete: [...effectiveDeleteSet],
        deleteEntireSession: deleteEntireSession || retainedItems.length === 0,
        confirmRetention: !hasRemainingToRetain || confirmRetain,
      })

      if (!result.ok) {
        setError(
          result.error || 'Deletion could not be verified across browser storage. Please retry.',
        )
        return
      }

      const summaryNote = result.deletedEntireProject
        ? `Verified deletion complete across ${result.verifiedLocations.join(', ')}.`
        : `Deleted selected data and retained ${retainedItems.map((i) => i.label).join(', ')} in this browser.`

      onCompleted({
        deletedEntireProject: result.deletedEntireProject,
        nextProject: result.nextProject,
        nextPersistedProjects: result.nextPersistedProjects,
        nextAssets: result.nextAssets,
        statusMessage: summaryNote,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      aria-label="Session data management"
      className="space-y-3 rounded-xl border border-violet bg-card p-3 text-sm shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <span className={badge}>{assistantName}</span>
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-violet">
          <Icon name="shield" size={13} /> Creative Consent
        </span>
      </div>

      <p className="text-sm leading-relaxed font-medium text-ink">
        Of course. Your creative work belongs to you. Which parts of this session would you like to
        remove before you leave?
      </p>

      <div className="space-y-2 rounded-xl border border-line bg-bg p-2.5">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-xs font-extrabold">Session data to remove</strong>
          <button
            type="button"
            onClick={() => handleSelectDeleteEntireSession(true)}
            className="text-xs font-bold text-violet hover:underline"
          >
            Select all
          </button>
        </div>

        {categories.map((cat) => {
          const checked = effectiveDeleteSet.has(cat.id)
          return (
            <label
              key={cat.id}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 hover:bg-soft"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => toggleCategory(cat.id, e.target.checked)}
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
              />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-ink">{cat.label}</span>
                <span className="block text-[11px] text-muted">{cat.detail}</span>
              </span>
            </label>
          )
        })}

        <label className="flex cursor-pointer items-start gap-2.5 border-t border-line pt-2 p-1.5 hover:bg-soft">
          <input
            type="checkbox"
            checked={deleteEntireSession}
            onChange={(e) => handleSelectDeleteEntireSession(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
          />
          <span className="min-w-0">
            <span className="block text-xs font-extrabold text-ink">
              Delete the entire session
            </span>
            <span className="block text-[11px] text-muted">
              Remove this project and all session data completely before leaving.
            </span>
          </span>
        </label>
      </div>

      <div className="space-y-2 rounded-xl bg-soft p-2.5 text-xs">
        <div>
          <strong className="font-extrabold text-ink">Will be permanently deleted:</strong>
          <p className="mt-0.5 text-muted">
            {deleteEntireSession || (deletedItems.length === categories.length && categories.length > 0)
              ? 'Entire creative session (all conversation history, files, Creative DNA, workspace elements, and AI suggestions).'
              : deletedItems.length > 0
                ? deletedItems.map((c) => c.label).join(', ')
                : 'Nothing selected for deletion.'}
          </p>
        </div>
        <div className="border-t border-line pt-1.5">
          <strong className="font-extrabold text-ink">Will be retained in this browser:</strong>
          <p className="mt-0.5 text-muted">
            {hasRemainingToRetain
              ? retainedItems.map((c) => c.label).join(', ')
              : 'Nothing — no data from this session will remain stored.'}
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <label
          htmlFor={deleteConfirmId}
          className="flex cursor-pointer items-start gap-2 text-xs leading-snug font-semibold text-ink"
        >
          <input
            id={deleteConfirmId}
            type="checkbox"
            checked={confirmDelete}
            onChange={(e) => setConfirmDelete(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
          />
          <span>
            {nothingSelected
              ? 'I confirm I want to leave without saving new deletions.'
              : 'I confirm permanent deletion of the selected session data from this browser.'}
          </span>
        </label>

        {hasRemainingToRetain && (
          <label
            htmlFor={retainConfirmId}
            className="flex cursor-pointer items-start gap-2 text-xs leading-snug font-semibold text-ink"
          >
            <input
              id={retainConfirmId}
              type="checkbox"
              checked={confirmRetain}
              onChange={(e) => setConfirmRetain(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
            />
            <span>
              I explicitly consent to Artuvo retaining the remaining unselected data in this browser
              so I can continue later.
            </span>
          </label>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-violet/40 bg-bg p-2.5 text-xs font-semibold text-violet"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button
          gold
          disabled={!canSubmit}
          onClick={() => void runDeletion()}
          className="flex-1 text-xs"
        >
          {busy
            ? 'Deleting & verifying…'
            : error
              ? 'Retry deletion'
              : hasRemainingToRetain
                ? 'Confirm deletion & retain remaining'
                : 'Confirm deletion & leave'}
        </Button>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold text-muted hover:bg-soft hover:text-ink"
        >
          Cancel
        </button>
      </div>
    </section>
  )
}

export function ProjectPrivacyModal({
  project,
  persistedProjects,
  assets,
  close,
  onUpdated,
}: {
  project: Project
  persistedProjects: Project[]
  assets: Asset[]
  close: () => void
  onUpdated: (result: {
    deletedEntireProject: boolean
    nextProject?: Project
    nextPersistedProjects: Project[]
    nextAssets: Asset[]
    statusMessage: string
  }) => void
}) {
  const categories = useMemo(() => analyzeProjectDataCategories(project), [project])
  const [selectedForDeletion, setSelectedForDeletion] = useState<CreativeDataCategory[]>([])
  const [withdrawAll, setWithdrawAll] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmRetain, setConfirmRetain] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [verifiedNote, setVerifiedNote] = useState('')

  const isPersisted = persistedProjects.some((p) => p.id === project.id)
  const effectiveDeleteSet = useMemo(
    () =>
      new Set<CreativeDataCategory>(
        withdrawAll ? categories.map((c) => c.id) : selectedForDeletion,
      ),
    [categories, selectedForDeletion, withdrawAll],
  )
  const deletedItems = categories.filter((c) => effectiveDeleteSet.has(c.id))
  const retainedItems = withdrawAll
    ? []
    : categories.filter((c) => !effectiveDeleteSet.has(c.id))

  const hasDeletions = withdrawAll || deletedItems.length > 0
  const hasRemaining = retainedItems.length > 0 && !withdrawAll
  const canApply =
    !busy &&
    hasDeletions &&
    confirmDelete &&
    (!hasRemaining || confirmRetain)

  async function applyChanges() {
    if (!canApply) return
    setBusy(true)
    setError('')
    try {
      const result = await deleteAndRetainProjectData({
        project,
        persistedProjects,
        assets,
        categoriesToDelete: [...effectiveDeleteSet],
        deleteEntireSession: withdrawAll || retainedItems.length === 0,
        confirmRetention: !hasRemaining || confirmRetain,
      })
      if (!result.ok) {
        setError(result.error || 'Could not verify deletion. Please retry.')
        return
      }
      const message = result.deletedEntireProject
        ? `Retention consent withdrawn for “${project.title}”. Verified removal from ${result.verifiedLocations.join(', ')}.`
        : `Updated retained data for “${project.title}”. Verified across ${result.verifiedLocations.join(', ')}.`
      setVerifiedNote(message)
      onUpdated({
        deletedEntireProject: result.deletedEntireProject,
        nextProject: result.nextProject,
        nextPersistedProjects: result.nextPersistedProjects,
        nextAssets: result.nextAssets,
        statusMessage: message,
      })
      close()
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="Privacy & creative consent" close={close}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl bg-soft p-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-card text-violet">
            <Icon name="shield" size={18} />
          </span>
          <div className="min-w-0 text-xs">
            <p className="font-extrabold text-sm text-ink">{project.title}</p>
            <p className="mt-1 text-muted">
              Status:{' '}
              <strong className="text-ink">
                {project.consent?.status === 'retained'
                  ? 'Retained with consent'
                  : project.consent?.status === 'partial'
                    ? 'Partially retained with consent'
                    : isPersisted
                      ? 'Saved in browser storage'
                      : 'Temporary / starter session'}
              </strong>
            </p>
          </div>
        </div>

        <div className="space-y-2 rounded-2xl border border-line p-3.5">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-sm font-extrabold">Manage retained data</strong>
            <button
              type="button"
              onClick={() => {
                setWithdrawAll(true)
                setSelectedForDeletion(categories.map((c) => c.id))
                setConfirmRetain(false)
                setError('')
              }}
              className="text-xs font-bold text-violet hover:underline"
            >
              Withdraw all consent
            </button>
          </div>

          {categories.map((cat) => {
            const checked = effectiveDeleteSet.has(cat.id)
            return (
              <label
                key={cat.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg p-1.5 hover:bg-soft"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    setError('')
                    if (e.target.checked) {
                      setSelectedForDeletion((prev) =>
                        prev.includes(cat.id) ? prev : [...prev, cat.id],
                      )
                    } else {
                      setWithdrawAll(false)
                      setSelectedForDeletion((prev) => prev.filter((id) => id !== cat.id))
                    }
                  }}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
                />
                <span>
                  <span className="block text-sm font-bold">{cat.label}</span>
                  <span className="block text-xs text-muted">{cat.detail}</span>
                </span>
              </label>
            )
          })}

          <label className="flex cursor-pointer items-start gap-2.5 border-t border-line pt-2.5 p-1.5 hover:bg-soft">
            <input
              type="checkbox"
              checked={withdrawAll}
              onChange={(e) => {
                setError('')
                setWithdrawAll(e.target.checked)
                if (e.target.checked) {
                  setSelectedForDeletion(categories.map((c) => c.id))
                  setConfirmRetain(false)
                }
              }}
              className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
            />
            <span>
              <span className="block text-sm font-extrabold">
                Withdraw retention consent &amp; remove project data
              </span>
              <span className="block text-xs text-muted">
                Delete all saved project data, conversation history, uploaded files, and caches from
                this browser.
              </span>
            </span>
          </label>
        </div>

        <div className="rounded-2xl bg-soft p-3.5 text-xs leading-relaxed text-muted">
          <strong className="block text-ink">Scope &amp; deletion limitations</strong>
          <p className="mt-1">
            Deleting here removes project data from Artuvo&apos;s in-memory state, browser{' '}
            <code>localStorage</code>, <code>sessionStorage</code>, browser <code>IndexedDB</code>,
            and attachment caches on this device without affecting unrelated projects.
          </p>
          <p className="mt-1.5">
            Prompts and attachments previously sent to the AI assistant during a session were
            processed via the external Gemini API; Artuvo cannot remotely delete or verify retention
            in third-party AI provider systems, and browser storage is not encrypted by Artuvo.
          </p>
        </div>

        {hasDeletions && (
          <div className="space-y-2">
            <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={confirmDelete}
                onChange={(e) => setConfirmDelete(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
              />
              <span>
                I confirm permanent removal of the selected data from this browser.
              </span>
            </label>
            {hasRemaining && (
              <label className="flex cursor-pointer items-start gap-2 text-xs font-semibold text-ink">
                <input
                  type="checkbox"
                  checked={confirmRetain}
                  onChange={(e) => setConfirmRetain(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer accent-gold"
                />
                <span>
                  I consent to keeping the remaining unselected data ({retainedItems.map((i) => i.label).join(', ')}) in this browser.
                </span>
              </label>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-soft p-3 text-xs font-semibold text-violet">
            {error}
          </p>
        )}
        {verifiedNote && (
          <p role="status" className="rounded-xl bg-soft p-3 text-xs font-semibold text-ink">
            {verifiedNote}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button onClick={close} disabled={busy}>
            Close
          </Button>
          <Button gold disabled={!canApply} onClick={() => void applyChanges()}>
            {busy
              ? 'Verifying removal…'
              : error
                ? 'Retry removal'
                : withdrawAll
                  ? 'Withdraw consent & delete'
                  : 'Delete selected'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
