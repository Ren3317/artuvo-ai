# Firebase and Firestore Plan

> **Status: PLANNED, NOT YET IMPLEMENTED.**
> This document describes how Artuvo AI would store data once Firebase is added. It is a design, not a description of the current build. What works today is listed in section 1. The overall system is described in [`architecture.md`](architecture.md).

## 1. What works today and what is planned

| Capability | Status |
| --- | --- |
| Consent dialog ("Your ideas stay yours") before saving a session | Built |
| Saving a project to the dashboard | Built, **in this browser only** (no account, no cloud) |
| Opt-in AI: the AI generates only when the user explicitly asks | Built (system instructions) |
| Audio is sent to Gemini only after the user confirms they own it or have permission | Built |
| Gemini calls made from the app's server code, so the API key is not in the browser | Built |
| Sign-in with an account (Firebase Authentication) | Planned |
| Projects saved to Firestore and available on any device | Planned |
| Stored consent records | Planned |
| Authorship Ledger (who did what) | Planned |
| Feedback stored per user | Planned |
| Delete-my-data button | Planned |

## 2. Why Firebase

Artuvo's promise is that the human stays the author. Firebase would make that promise checkable:

- **Authentication** ties a project to a person.
- **Firestore** keeps the project, the consent record and the authorship ledger.
- **Security Rules** enforce, on the server, that only the owner can read or change their data.

Prompts can ask the AI to behave. Rules and server code make it impossible to bypass.

## 3. Planned data model

| Collection | Fields | Notes |
| --- | --- | --- |
| `users/{uid}` | displayName, createdAt | Created on first sign-in |
| `users/{uid}/projects/{id}` | title, createdAt | Only the owner can read or write |
| `users/{uid}/consents/{id}` | scope, grantedAt, withdrawnAt | Written only when the user clicks Save |
| `users/{uid}/projects/{id}/entries/{id}` | text, author (`human` or `ai-starting-point`), createdAt | The Authorship Ledger |
| `users/{uid}/feedback/{id}` | messageId, helpful, comment, createdAt | Evidence of impact |

Design choices:

- **Audio files are not stored in Firestore.** A document is limited to about 1 MiB, and storing users' songs would raise copyright and privacy questions. Audio stays in the browser.
- **No message text or audio is written to logs.**

## 4. Consent

The existing consent dialog stays. With Firebase, "Yes, save my session" would write a record to `consents` with the scope and the time. The dialog text would change from "only in this browser" to "saved to your Artuvo account". If the user withdraws consent, `withdrawnAt` is set and the delete-my-data flow (section 6) is offered.

## 5. Authorship Ledger

Each meaningful step in a saved project becomes an entry with an author of `human` or `ai-starting-point`.

| Time | Author | Entry |
| --- | --- | --- |
| 14:02 | human | Uploaded audio and confirmed ownership |
| 14:05 | human | Asked for ideas on the intro |
| 14:05 | ai-starting-point | Suggested trimming the intro at 0:12 (user rejected it, so it is not kept as part of the work) |
| 14:09 | ai-starting-point | Suggested a transition marker at 0:48 (user accepted it) |
| 14:11 | human | Moved the clip to 0:50 by hand |

Purpose: show, for any saved work, which parts the human made and which began as an AI starting point.

## 6. Security rules (summary)

- A signed-in user can read and write only documents under their own `users/{uid}` path.
- Writes to `entries` require a matching consent record.
- No collection is publicly readable.

Rule sketch:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

The consent requirement for `entries` would be added to this sketch before launch.

## 7. Delete-my-data flow

1. The user opens "Manage my data" and chooses "Delete everything".
2. The app states what will be deleted and asks for confirmation.
3. A server function removes projects, entries, consents, feedback and the account.
4. The app confirms the deletion and returns to the start page.

## 8. Rollout order

1. Authentication and Firestore, with one document per project.
2. Consent records and the updated consent dialog.
3. Security Rules, tested.
4. Authorship Ledger panel.
5. Feedback storage.
6. Delete-my-data.

## 9. Related documents

- [`architecture.md`](architecture.md)
- [`ai-use-and-data-policy.md`](ai-use-and-data-policy.md)
- [`../prompts/system-instructions.md`](../prompts/system-instructions.md)
