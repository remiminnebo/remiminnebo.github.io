# minnebo.ai

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Visitors who arrive from Remi Minnebo's portfolio (remi.minnebo.ai), from LinkedIn, or from an answer someone shared with them. They come once, out of curiosity, on a laptop or a phone. They ask one question, read the answer, and may share it. (Confirmed by Remi, 2026-11-08: a craft showcase, not a daily tool.)

## Product Purpose

minnebo.ai is an oracle. You ask one question and it answers in the voice you choose: zen, guide, stoic, sufi or plain, at the length you choose: auto, short or long. It is Remi's craft showcase. Success: a visitor asks, gets an answer worth keeping, and leaves remembering the place it came from; some share it.

## Positioning

An oracle in five voices, not a chat assistant: one question, one answer, in a voice you picked. The place leads and the tool stays simple.

## Operating Context

- One question at a time. The answer streams in, then settles with a text-scramble decode (Remi restored this effect on purpose, commit 366fe2f).
- After an answer: copy, agree or disagree (feedback), share, ask again.
- A shared answer opens from `?share=<uuid>`; social networks show a preview image rendered by the API.
- Past questions live in the visitor's browser (localStorage), never on a server account.
- Typing `snake` opens a hidden snake game.
- Heavy use triggers a server-side toll: a small sum to solve before the next question.

## Capabilities and Constraints

- Front end: Vite 5, React 18, TypeScript (`src/`). Static build (`npm run build:react`, output `dist/`) published to GitHub Pages at minnebo.ai via `gh-pages` (`CNAME`).
- API on Vercel at minnebo-ai.vercel.app (`api/`): `chat.ts` streams Gemini answers per voice and length; `secure-store.js` stores shares; `feedback.js`; `og-image.js` and `og-image-png.js` render the preview card from `og-template.js` with fonts in `api/_fonts`; `redirect.js` serves share links to crawlers.
- The page's Content-Security-Policy (`index.html`) allows only self and minnebo-ai.vercel.app: fonts and assets are self-hosted, no third-party requests.
- Features to keep (Remi, 2026-11-08): the five voices and the three lengths; share link and preview image; history panel with search, pin, copy and delete; the snake easter egg. The toll (challenge) stays because the API depends on it.
- No sound. No accounts. No analytics.

## Brand Commitments

- The name is minnebo.ai, on Remi's own domain.
- Brief from Remi (2026-11-08), binding: Wes Anderson colours, an imaginary world, and strong minimalist design inspired by Remi's own design language.
- It must not feel like (Remi, 2026-11-08): theme-park Anderson (film quotes, bellboys, moustaches, cute instead of chic); a copy of his portfolio remi.minnebo.ai (its Futura-style caps, navy and peach, its "film in sets" version) or of lucy-ui, both of which Remi designed; a form or a chatbot that loses the mystery of sending a question to a place.
- Standing preferences from Remi's other work: no sound; contact is an email link (remi@minnebo.ai), never a form.

## Evidence on Hand

- Current copy: "ask, and the flow answers"; "Cast your question into the flow…"; the toll "A toll at the gate."; confirmation lines such as "The wisdom flows into your vessel." (`src/App.tsx`, `src/components/`).
- Voice instructions for each of the five voices in `api/chat.ts`.
- No usage numbers, testimonials, press or awards. Do not invent them.

## Product Principles

1. One question, one answer. Asking is the whole product; nothing competes with it.
2. The place leads. A first-time visitor should feel they are sending a question somewhere, not filling in a box.
3. Each voice is a real choice. Switching voice must visibly change where the answer comes from.
4. Craft is the proof. The site is evidence of how Remi designs, down to the share card and the hidden game.

## Accessibility & Inclusion

Keyboard reachable throughout, visible focus, readable contrast on every colour field, and reduced motion honoured (no ambient animation, the scramble shows the final text at once).
