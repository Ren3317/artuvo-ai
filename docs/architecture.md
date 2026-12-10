# Architecture

> **Status key:** Built \= working in the current prototype. Planned \= designed but not yet implemented (see the Firebase section).

## Overview

Artuvo AI is a web app built in Google AI Studio. The browser talks to the app's own server code, which calls the Gemini API. The system instructions and the Gemini API key stay on the server and are never sent to the browser.

```
User's browser (web app from AI Studio)
   |
   |-- App server (server/ai/geminiService.ts) ---- Gemini API
   |       builds each request: system instructions
   |       (prompts/system-instructions.md) + chat history
   |       + up to 3 matching reference records
   |       + audio, only if the user attached it and confirmed ownership
   |
   |-- Browser storage ------------------------- saved projects (only with consent)   [Built]
   |
   |-- Firebase Authentication ----------------- who is signed in                      [Planned]
   |-- Firestore ------------------------------- projects, consents, authorship ledger [Planned]
   '-- Cloud Storage (optional) ---------------- uploaded files (only with consent)    [Planned]
```

## Components

| Component | What it does | Status |
| :---- | :---- | :---- |
| Web app (AI Studio) | Prompt page, Music studio (track editor), Design studio (moodboard), dashboard, dark mode | Built |
| AI pathways | Five assistants (for example Remixing, Songwriting and Design), each with its own system instructions and reference data | Built |
| System instructions | Written with the CRAFT framework. They enforce the Opt-In Rule (generates only when explicitly asked), the Consent Rule (asks before saving) and the Pushback Rule. Kept in `prompts/system-instructions.md` | Built |
| Server-side Gemini calls | `server/ai/geminiService.ts` calls Gemini (default model: Gemini 4 Hydrogen). History is capped (10 turns, 5,000 characters) | Built |
| Reference data | Datasets searched on each request. The top 3 matching records are added to the AI's context | Built |
| Consent dialog | "Your ideas stay yours". The user chooses whether to save a session. Nothing is saved without a "Yes" | Built |
| Local save | A saved project stays only in this browser and appears in the dashboard | Built |
| Diagnostics | The server logs request size, timing, model, error type and retrieved record IDs. It does not log audio or message text | Built |
| Firebase Authentication | Sign-in, so projects belong to a person | Planned |
| Firestore | Cloud storage for projects, consents, the authorship ledger and feedback | Planned |
| Authorship Ledger | A record of which entries came from the human and which AI starting points the user accepted | Planned |

## Data flow for one AI request

1. The user types a question (and optionally attaches audio).  
2. Audio is sent only if the user ticks "I own this audio or have permission to use it". The interface states that selected audio is sent to Google's Gemini.  
3. The server combines the system instructions, recent chat history and the best-matching reference records.  
4. The server calls Gemini and streams the reply back to the browser.  
5. The AI answers only what the user asked. It does not generate finished work unless the user explicitly asks.  
6. The conversation is saved only if the user agreed in the consent dialog.

## Data model (planned)

| Collection | Fields | Notes |
| :---- | :---- | :---- |
| `users/{uid}` | displayName, createdAt | Created on first sign-in |
| `users/{uid}/projects/{id}` | title, createdAt | Only the owner can read or write |
| `users/{uid}/consents/{id}` | scope, grantedAt, withdrawnAt | Written only when the user clicks Save |
| `users/{uid}/projects/{id}/entries/{id}` | text, author (`human` or `ai-starting-point`), createdAt | The Authorship Ledger |
| `users/{uid}/feedback/{id}` | messageId, helpful, comment, createdAt | Evidence of impact |

Design choices:

- The project body is stored as one JSON field, so the editor can change without breaking the database.  
- Audio files are not stored in Firestore (documents are limited to about 1 MiB).

## Security rules (summary, planned)

- A signed-in user can read and write only documents under their own `users/{uid}` path.  
- Writes to entries require a matching consent record.  
- No collection is publicly readable.  
- A delete-my-data action removes projects, entries, consents and feedback for that user.

## Privacy by design

- **Consent:** nothing is saved without an explicit "Yes, save my session".  
- **Confidentiality:** user work is not used to train AI models by Artuvo, and is not shared.  
- **Credit:** the authorship ledger separates human work from AI starting points.  
- **Secrets:** the Gemini API key is held server-side and `.env` files are excluded from the repo (see `.gitignore` and `.env.example`).  
- **Audio:** audio files are never committed to the repo (`.gitignore` excludes `*.mp3`, `*.wav` and `*.m4a`).

See `docs/ai-use-and-data-policy.md` for the full data policy.

## Deployment

- **Hosting:** the AI Studio app will be deployed from AI Studio.   
- **CI:** GitHub Actions runs a check on every pull request (`.github/workflows/ci.yml`).  
- **Repository:** the repository holds the code and documentation only. The live app is served from the hosting platform, not from GitHub. 

## Related documents

- `prompts/system-instructions.md`  
- `prompts/test-cases.md`  
- `docs/ai-use-and-data-policy.md`  
- `docs/research/README.md`


