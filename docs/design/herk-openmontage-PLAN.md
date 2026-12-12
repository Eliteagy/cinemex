# Plan: Herk Edit Kit + OpenMontage in Cinemex (12/12/2026)

Request: bring into Cinemex what is useful from three repos.

| Repo | Decision | Licence |
|---|---|---|
| nateherkai/herk-edit-kit | Port code and cards | MIT: copy allowed, keep the notice |
| OpenMontageInc/OpenMontage | Ideas only, own code | AGPL-3.0: copying code would force Cinemex (public, no licence) to become AGPL |
| Szymdows/OpenFile | Not used | GPL-3.0, a terminal file manager (ls/cd/mkdir) with nothing for editing |

Chosen by the Gui: Herk cuts and review, Herk motion cards, OpenMontage pipelines, OpenMontage cost control.

## Phase 0: before starting

- The working copy has uncommitted work that is not part of this plan (proxy: `electron/main.cjs`, `mcp.cjs`, `preload.cjs`, `package.json` test/proxy.test.mjs, `MediaBin.tsx`, `Settings.tsx`, `audiomix.ts`, `mcpHandler.ts`, `styles.css`, `types.ts`). Commit it or put it aside first, with the Gui's OK.
- `git pull --ff-only origin main`.
- Add `THIRD_PARTY_NOTICES.md` with the Herk MIT notice.

## Phase 1: speech mistakes and cut review (Herk, MIT)

1. `src/lib/mistakes.js`: port of `find-cut-candidates.mjs`. Finds stutters ("o o", "e- e-"), retakes (a repeated sentence: keep the last clean take, by Jaccard similarity) and false starts. Fix for Portuguese: the Herk `cleanToken` uses `[a-z0-9]` and drops accents ("não" becomes "n") → use `\p{L}\p{N}` with the `u` flag. Input: the words Whisper already gives (`timelineWords`).
2. Panel **"Erros na fala"** on the Cut page: a list of candidates with type, context, what is cut and what stays. Buttons: listen, approve, reject. Nothing is cut without approval (the Herk review gate). Emphasis ("nunca, nunca") is a known false positive, so it is never approved by default.
3. **Apply**: ripple cuts on the timeline, one undo step, captions moved along (same path as `cut_silences`).
4. **Cut review (EDL)**: a list of every cut on the timeline with 1 s before and after, jump-to-cut, and export to `.md` (port of `build-edl-review.mjs`).
5. **Sync check** (port of `validate-beat-sync.mjs`): every motion or graphic with an anchor word must start between 0.2 s after and 1.8 s before that word. Cuts are checked against the music beats from `polish.js`. Report plus a "Corrigir" button (target: 0.5 s lead).
6. MCP: `find_mistakes`, `apply_mistake_cuts`, `review_cuts`, `check_sync`.
7. Tests: `test/mistakes.test.mjs` (stutter, retake, false start, emphasis kept, Portuguese accents).

## Phase 2: Herk motion cards (MIT)

1. Copy `style-library` (2 styles, Vox Explainer and Kallaway, 406 HTML+GSAP cards in overview/section/stat, plus `tokens.css`, `_preview`) to `motion/herk/`, together with the 2 templates (dark graph paper, left glass popout).
2. GSAP is loaded from a CDN in the cards → serve it locally (the app is offline-first, and the sandboxed iframe cannot load the CDN).
3. A **"Cartões Herk"** gallery on the Motion page: preview thumbnails, filter by style and type, and editable fields from each card's `data-slot` (kicker, stat, label, source…) plus knobs (for example `data-pct`).
4. Render: headless Brave seeks the GSAP timeline frame by frame → WebM VP9 with alpha (same output as the Motion track today, cached by hash).
5. **Limitation:** all cards are 1920×1080. In 9:16 reels they fit as a 16:9 panel inside the frame (top or middle). Adapting the layouts to vertical is a later job, card by card.
6. MCP: `list_cards`, `add_card`.

## Phase 3: cost control (OpenMontage idea, own code)

Built before the pipelines, because they use it.

1. `electron/costs.cjs`: price table per model (Replicate video, ElevenLabs, Gemini, Claude API) in `userData/precos.json`, editable.
2. Flow: **estimate → reserve → reconcile**. Before every paid call, show the estimated cost. Above the per-action limit (default 0.50 $), ask. Total budget per project (default 10 $).
3. Modes: `observar` (record only), `avisar` (warn on overrun), `limite` (block).
4. Spending ledger in `userData/custos.json`, with a "Custos" panel in Settings (per project, per month, per model).
5. Connect `aivideo-gen.cjs`, `tts.cjs`/`dub.cjs` (ElevenLabs), `imagetools.cjs` and `llm.cjs`.
6. MCP: `estimate_cost`, `get_spend`.

## Phase 4: "Fazer vídeo" pipelines (OpenMontage idea, own code)

Decided 12/12: own-footage pipelines AND AI-generated ones. AI pipelines (Trailer/cinematic, Animated explainer) use `aivideo-gen.cjs` (Replicate) and always go through Phase 3 cost control; nothing paid runs without the estimate and the Gui's OK.

Own-footage pipelines:

| Pipeline | What it does | Already in Cinemex |
|---|---|---|
| Talking head | Raw footage → silences → speech mistakes → captions → B-roll → music → export | Almost everything, as separate steps |
| Clip factory | Long video → ranked shorts | `find_hotclips` + Shorts |
| Dobragem | Translate + dub + captions in another language | `dub.cjs` |
| Documentário com stock | Script → Pexels clips → montage | Pexels without a key yet |

AI pipelines:

| Pipeline | What it does | Already in Cinemex |
|---|---|---|
| Trailer / cinemático | Concept → beat sheet → shot list → AI clips → music + titles → grade | Vídeo IA (Replicate, no key yet), Motion, music library |
| Explainer animado | Script → narration (TTS) → AI images/clips + Herk cards → captions | TTS, imagetools, Herk cards (Phase 2) |

How it works (the OpenMontage model):
1. Stages with **approval gates**: brief → script/edit plan → assets → montage → review. Each stage stops for the Gui's OK and is saved in the project (`project.pipeline`), so it resumes where it stopped.
2. **Post-render review** (useful for every export, not only pipelines): ffprobe, frames at 4 points (black frames, broken overlays), audio (silence, clipping, LUFS), captions present. If it fails, the video is not shown as done.
3. A decision log: which music, voice and model were chosen, and why.
4. MCP: `start_pipeline`, `pipeline_status`, `approve_stage`.

## Order and verification

Phase 1 → 3 → 2 → 4 (the cuts give value soonest; costs before pipelines).
At the end of each phase: `pnpm test` (winget ffmpeg first on PATH), `node --check electron/*.cjs`, `pnpm build`, a real test on a clip of the Gui's, grep for client names and personal paths, commit and push to `main`.
