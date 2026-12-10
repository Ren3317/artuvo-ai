import { useState } from 'react'
import { deletePersistedAssetFile, persistAssetFile, type Asset } from '../studio'
import { badge } from '../ui'
import { clearProcessedAttachmentCache } from './contextBuilder'
import type { AiConsentRequest } from './types'

export type ConsentAction = 'confirm' | 'decline' | 'delete'

export interface ExecuteConsentOptions {
  assets: Asset[]
  consentRequest: AiConsentRequest
  action: ConsentAction
  saveAsset: (asset: Asset, persist?: boolean) => void
  removeAsset?: (id: string) => void
}

export interface ExecuteConsentResult {
  nextConsentRequest: AiConsentRequest
  statusMessage: string
  historyEvent: string
}

function uniqueAssets(assets: Asset[]): Asset[] {
  const seen = new Map<string, Asset>()
  for (const asset of assets) {
    if (!seen.has(asset.id)) {
      seen.set(asset.id, asset)
    }
  }
  return [...seen.values()]
}

export async function executeConsentAction({
  assets,
  consentRequest,
  action,
  saveAsset,
  removeAsset,
}: ExecuteConsentOptions): Promise<ExecuteConsentResult> {
  if (action === 'decline') {
    const nextConsentRequest: AiConsentRequest = {
      ...consentRequest,
      status: 'declined',
      affectedAssetIds: [],
      resolutionNote:
        'Declined by user. Nothing was saved to Saved Assets or IndexedDB beyond this conversation.',
      resolvedAt: Date.now(),
    }
    return {
      nextConsentRequest,
      statusMessage: 'Declined. Nothing extra was saved.',
      historyEvent: 'Declined save consent request',
    }
  }

  if (action === 'confirm') {
    const unique = uniqueAssets(assets)
    if (unique.length === 0) {
      const nextConsentRequest: AiConsentRequest = {
        ...consentRequest,
        status: 'confirmed',
        affectedAssetIds: [],
        resolutionNote:
          'Confirmed by user, though this project has no uploaded files to persist in Saved Assets.',
        resolvedAt: Date.now(),
      }
      return {
        nextConsentRequest,
        statusMessage: 'Confirmed. No uploaded files were attached to save.',
        historyEvent: 'Confirmed save consent request (no files attached)',
      }
    }

    const savedIds: string[] = []
    const savedNames: string[] = []
    const failedNames: string[] = []

    for (const asset of unique) {
      const persisted = await persistAssetFile(asset)
      if (persisted) {
        saveAsset(asset, true)
        savedIds.push(asset.id)
        savedNames.push(asset.name)
      } else {
        failedNames.push(asset.name)
      }
    }

    if (savedIds.length === 0) {
      const nextConsentRequest: AiConsentRequest = {
        ...consentRequest,
        status: 'pending',
        resolutionNote: `Save could not be completed in this browser (${failedNames.join(', ')} unavailable in session storage).`,
      }
      return {
        nextConsentRequest,
        statusMessage: 'Unable to save files to browser storage.',
        historyEvent: 'File save failed in browser storage',
      }
    }

    const partialNote =
      failedNames.length > 0 ? ` Could not persist: ${failedNames.join(', ')}.` : ''
    const nextConsentRequest: AiConsentRequest = {
      ...consentRequest,
      status: 'confirmed',
      affectedAssetIds: savedIds,
      resolutionNote: `Confirmed by user. Saved ${savedIds.length} file${savedIds.length === 1 ? '' : 's'} (${savedNames.join(', ')}) to this browser's Saved Assets library (IndexedDB).${partialNote}`,
      resolvedAt: Date.now(),
    }
    return {
      nextConsentRequest,
      statusMessage: `Saved ${savedIds.length} file${savedIds.length === 1 ? '' : 's'} to Saved Assets in this browser.`,
      historyEvent: `Confirmed consent and saved ${savedIds.length} file${savedIds.length === 1 ? '' : 's'}`,
    }
  }

  const targetIds = consentRequest.affectedAssetIds || []
  const deletedIds: string[] = []
  const failedIds: string[] = []

  for (const id of targetIds) {
    const removed = await deletePersistedAssetFile(id)
    if (removed) {
      removeAsset?.(id)
      deletedIds.push(id)
    } else {
      failedIds.push(id)
    }
  }
  if (deletedIds.length > 0) {
    clearProcessedAttachmentCache(deletedIds)
  }

  if (failedIds.length > 0) {
    const remainingIds = targetIds.filter((id) => !deletedIds.includes(id))
    const nextConsentRequest: AiConsentRequest = {
      ...consentRequest,
      affectedAssetIds: remainingIds,
      resolutionNote: `Deleted ${deletedIds.length} saved file${deletedIds.length === 1 ? '' : 's'}, but ${failedIds.length} could not be removed from browser storage.`,
    }
    return {
      nextConsentRequest,
      statusMessage: 'Some saved files could not be deleted from browser storage.',
      historyEvent: 'Partial failure deleting saved files',
    }
  }

  const nextConsentRequest: AiConsentRequest = {
    ...consentRequest,
    status: 'deleted',
    affectedAssetIds: [],
    resolutionNote:
      'Deleted saved files from browser storage (IndexedDB) and Saved Assets library.',
    resolvedAt: Date.now(),
  }
  return {
    nextConsentRequest,
    statusMessage: 'Saved copy deleted from browser storage.',
    historyEvent: 'Deleted previously consented saved files',
  }
}

export function ConsentPromptCard({
  consent,
  onAction,
}: {
  consent: AiConsentRequest
  onAction: (action: ConsentAction) => Promise<void> | void
}) {
  const [busy, setBusy] = useState(false)

  async function trigger(action: ConsentAction) {
    if (busy) return
    setBusy(true)
    try {
      await onAction(action)
    } finally {
      setBusy(false)
    }
  }

  const smallButton =
    'inline-flex min-h-9 items-center rounded-lg px-2 text-xs font-bold text-violet hover:bg-soft disabled:opacity-45'

  const statusLabel =
    consent.status === 'confirmed'
      ? 'Saved in browser'
      : consent.status === 'declined'
        ? 'Declined'
        : consent.status === 'deleted'
          ? 'Deleted'
          : 'Consent required'

  return (
    <div
      className="space-y-1.5 rounded-lg border border-violet/40 bg-bg p-2.5"
      data-consent-status={consent.status}
    >
      <div className="flex items-center justify-between gap-2">
        <strong className="text-xs font-extrabold">Save permission</strong>
        <span className={badge}>{statusLabel}</span>
      </div>

      {consent.status === 'pending' && (
        <>
          <p className="text-xs text-muted">
            {consent.resolutionNote ||
              "Nothing extra is saved unless you confirm. Confirming stores this project's uploaded files in your browser's Saved Assets library (IndexedDB); declining keeps them out of Saved Assets."}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={smallButton}
              disabled={busy}
              onClick={() => void trigger('confirm')}
            >
              {busy ? 'Saving…' : 'Confirm & save'}
            </button>
            <button
              type="button"
              className={smallButton}
              disabled={busy}
              onClick={() => void trigger('decline')}
            >
              Decline
            </button>
          </div>
        </>
      )}

      {consent.status === 'confirmed' && (
        <>
          <p className="text-xs text-muted">{consent.resolutionNote}</p>
          {(consent.affectedAssetIds?.length || 0) > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={smallButton}
                disabled={busy}
                onClick={() => void trigger('delete')}
              >
                {busy ? 'Deleting…' : 'Delete saved copy'}
              </button>
            </div>
          )}
        </>
      )}

      {(consent.status === 'declined' || consent.status === 'deleted') && (
        <p className="text-xs text-muted">{consent.resolutionNote}</p>
      )}
    </div>
  )
}
