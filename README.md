# Artuvo AI

An AI creative assistant anchored in human authorship. Artuvo pushes back, asks questions and makes the human do the real creative thinking. Ideation for creation, and it saves nothing without consent.

Built for HackRift. Theme: making the world more sustainable, inclusive, safe and resilient with AI.

LIVE demo: [https\://artuvo.ai.studio](https://artuvo.ai.studio)  
Demo video: [https\://youtu.be/RchWjMyY44k](https://youtu.be/RchWjMyY44k)

## The problem

The Global Creative Economy, composed of designers, writers, marketers, architects, artists and anyone who needs to think creatively, is facing a crisis of authenticity.

Generative AI is designed to automate output, producing whole works with little human involvement. We have seen a decline in human agency over creative work. Entire brand identities reduced to a stock photo, a generic font, or recycled AI-generated templates.

Creatives are not harnessing Generative AI. They are being consumed by it.

## What Artuvo does

Artuvo is a multi-disciplinary creative suite (featuring Design Studio and Music Studio, with Writing Studio in development). It operates on three core pillars:

* **Consent:** It is an assistant, not an autopilot. It only generates when explicitly asked. When a user attempts to close a session, it triggers a mandatory "Creative Consent" protocol asking before storing any uploaded work. Saving does not grant permission to train AI models.  
* **Confidentiality:** The workspace is a secure sandbox. User data is not shared and IP remains strictly with the creator.  
* **Credit:** It attributes real-world references and categorises all AI output as "starting points," ensuring final authorship is unequivocally human.

When the user defines their project brief, Artuvo generates a dynamic, freeform gridboard with interactive tools relevant to the discipline. It provides structured options where the user can Accept, Adjust or Reject the prompt, keeping the human actively engaged.

## How the AI is used

The AI functions as a critical facilitator rather than a generator. Its behavior is governed by a strict, multi-layered system prompt engineered in Google AI Studio to override the model's default "helpful assistant" programming.

The system instructions are divided into key operational rules:

* **Interaction Rules (Opt-In & Pushback):** The AI is forbidden from generating content unless explicitly commanded. It is programmed to challenge vague prompts and provide structural feedback rather than executing the final work.  
* **Data & Consent Rules:** The AI operates with zero persistent memory unless granted explicit permission via the "Creative Consent" protocol. It is restricted from storing or training on user IP.  
* **Originality Rules:** The AI is restricted from reproducing copyrighted material or imitating living artists.

The human retains manual control over all execution tools. The full system instructions and safety boundaries are documented in [`prompts/system-instructions.md`](prompts/system-instructions.md).

## How it maps to the theme

| Pillar | How Artuvo contributes |
| :---- | :---- |
| **Sustainable** | Prevents the homogenisation of global culture by protecting the authenticity of art and design, ensuring a diverse cultural future. |
| **Inclusive** | Provides specialised workspaces for students, hobbyists, junior creatives and neurodivergent thinkers, democratising access to high-level creative feedback regardless of budget or background. |
| **Safe** | Provides a secure, consent-first data environment, allowing professionals to experiment with AI without fear of IP theft. |
| **Resilient** | Builds a scalable "Human-in-the-Loop" AI governance framework for the creative industry to adapt without losing its soul. |

## Evidence of impact

We took our Figma mockups and core philosophy to three working creatives. We ran a continuous feedback loop, resulting in 4 distinct prototype versions based on their feedback.

> *"i cannot state this enough i really love the design and your objective for this project\!\!\! even though im quite anti AI... this project got me excited because its a good middle ground for creatives\!\!"*

Details in `docs/research/`.

## Tech stack

* **Web app:** Built with Google AI Studio (Build mode)   
* **AI Engine:** Gemini API for the assistant  
* **Backend/Database:** Simulated via frontend state management (Supabase/Firebase integration planned next)  
* **GitHub:** Projects, Actions, pull request reviews

## Run it locally

Requirements: Node.js 20 or newer, and a Gemini API key from Google AI Studio.

```sh

git clone https://github.com/ren3317/artuvo-ai.git
cd artuvo-ai
npm install
cp .env.example .env.local
npm run dev
```

Open `.env.local` and paste your Gemini API key before running `npm run dev`. Never commit this file. On Windows Command Prompt, use `copy .env.example .env.local` instead of `cp`.

Live demo:  [https\://artuvo.ai.studio](https://artuvo.ai.studio) 

## Project structure

See [docs/architecture.md](docs/architecture.md) for how the pieces fit together.

## Documentation

- [Documentation](docs/documentation.md)  
- [Architecture](docs/architecture.md)  
- [AI use and data policy](docs/ai-use-and-data-policy.md)  
- [System instructions](prompts/system-instructions.md)  
- [Test cases](prompts/test-cases.md)  
- [Research](docs/research/README.md)
- [Firebase plan (planned)](docs/firebase-plan.md)

## Team

| Name | GitHub | Role |
| :---- | :---- | :---- |
| Renee Kwok | @Ren3317 | Repository Owner |
| Charlene Tan | @charleeneee | AI Studio / UI |
| Erin Chua | @erincyf | AI Studio / UI |
| Quinzel Salcedo | @quinzelsalcedo | Research |
| Koh Rong Yan | @ynoarng | Research |

## Licence

MIT  
