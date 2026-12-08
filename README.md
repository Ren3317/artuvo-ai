# Artuvo AI

An AI creative assistant anchored in human authorship. Artuvo pushes back, asks questions and makes the human do the hard, honest creative thinking. It generates only when explicitly asked, and it saves nothing without consent.

> Built for HackRift. Theme: making the world more sustainable, inclusive, safe and resilient with AI.

**Live demo:** TODO add URL
**Demo video:** TODO add link

## The problem

TODO: Who is affected, and why it matters. Use findings from `docs/research/`.

Creatives are worried about AI's effect on artistic authenticity, originality and ownership, especially when AI produces whole works with little human involvement. Junior creatives, freelancers and neurodivergent thinkers face a further barrier: blank-page anxiety and little access to mentorship.

## What Artuvo does

- **Mentor, not ghostwriter.** Asks questions, critiques and challenges vague or derivative ideas.
- **The Opt-In Rule.** Generates only when the user explicitly asks, and keeps outputs short so the human stays the author.
- **The Consent Rule.** Asks before storing any uploaded work, and the user can delete it at any time.
- **Authorship Ledger.** Records which parts of a saved work are human and which are AI starting points. (TODO: confirm built)

## How the AI is used

TODO: Explain exactly what the AI does and why the product would not work without it. The full instructions are in [`prompts/system-instructions.md`](prompts/system-instructions.md).

## How it maps to the theme

| Pillar | How Artuvo contributes |
| --- | --- |
| Sustainable | Protects the authenticity of human art and sustains the creative economy |
| Inclusive | Gives junior and neurodivergent creatives a mentor, not a replacement |
| Safe | Consent-first data handling; users keep control of their IP |
| Resilient | A reusable Human-in-the-Loop AI governance pattern for any creative discipline |

## Evidence of impact

TODO: Summarise interview findings and in-app feedback. Details in [`docs/research/`](docs/research/).

## Tech stack

- Web app built with Google AI Studio (Build mode)
- Gemini API for the assistant
- Firebase: Authentication, Firestore, Security Rules, Hosting (TODO confirm)
- GitHub: Projects, Actions, pull request reviews

## Run it locally

```bash
git clone https://github.com/OWNER/artuvo-ai.git
cd artuvo-ai
cp .env.example .env     # then fill in your own values
npm install
npm run dev
```

TODO: Adjust commands to match the app's actual setup.

## Project structure

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for how the team works, and [`docs/architecture.md`](docs/architecture.md) for how the pieces fit together.

## Team

| Name | GitHub | Role |
| --- | --- | --- |
| TODO | @username | Repo owner |
| TODO | @username | AI Studio / UI |
| TODO | @username | AI Studio / UI |
| TODO | @username | Research |
| TODO | @username | Research |

## Licence

MIT
