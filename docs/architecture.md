# Architecture

TODO: Update this as the build evolves. Keep it accurate; judges read it.

## Overview

```
User's browser (web app from AI Studio)
   |
   |-- Firebase Authentication ----- who is signed in
   |-- Firestore ------------------- projects, chats, consents, authorship ledger (only with consent)
   |-- Cloud Storage (optional) ---- uploaded files (only with consent)
   |
   '-- Gemini API (system prompt in prompts/system-instructions.md)
         ideally called from a Cloud Function or Firebase AI Logic so the key and prompt are not exposed
```

## Data model (planned)

| Collection | Fields | Notes |
| --- | --- | --- |
| `users/{uid}` | displayName, createdAt | Created on first sign-in |
| `users/{uid}/projects/{id}` | title, createdAt | Only the owner can read or write |
| `users/{uid}/consents/{id}` | scope, grantedAt, withdrawnAt | Written only when the user clicks Save |
| `users/{uid}/projects/{id}/entries/{id}` | text, author (`human` or `ai-starting-point`), createdAt | The Authorship Ledger |
| `users/{uid}/feedback/{id}` | messageId, helpful, comment, createdAt | Evidence of impact |

## Security rules (summary)

- A signed-in user can read and write only documents under their own `users/{uid}` path.
- Writes to entries require a matching consent record.
- No collection is publicly readable.

## Deployment

- Hosting: Firebase Hosting (TODO confirm)
- CI: GitHub Actions build check on every pull request
