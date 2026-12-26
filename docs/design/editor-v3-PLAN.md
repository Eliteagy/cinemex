# Cinemex v3: new look (plan, 26/12/2026)

Status: phase 1 built (26/12/2026), approved by the Gui from the mock; phases 2 to 5 wait for the Gui's yes.

Goal: the app reads as a modern editor at first look: big video, few lines, large controls. No feature is removed.

References chosen by the Gui (Pinterest sheet, local only): 3 and 12 (Editar), 14 (guided "Fazer vídeo"), 29 (Legendas), 61 (Som).
Mocks (local only): docs/design/pinterest/mock-v3/{editar,guiado,legendas,som}.png

## Shared system
- Background #000, panels #0B0B0C, cards #141416, radius 12, almost no borders, no glow.
- One accent: yellow #FFD21F (selection, active page, main button). Replaces the current blue.
- Clip colours by role. Page bar at the bottom in plain words.

## Must stay although the mocks do not show it
- Source viewer with insert/overwrite, every Inspector tab, all timeline tools and the 4 timeline styles.
- Claude/GPT chat switch, undo/redo, open project, CapCut import, format select, shortcuts.
- Every tab of the Cut page (Fazer vídeo is one of them), and every sound effect and meter.
- Vertical 9:16 video: the viewer must work as well as with 16:9.

## Not to build from the mocks
- "4/4, 120 BPM, TAP" on Som: invented by the image generator.

## Phases (each: build, side by side with the mock, the Gui's yes, then the next)
1. Shared tokens + top bar + page bar + Editar.
2. Legendas.
3. Som.
4. Fazer vídeo (guided).
5. Média, Motion, Fusion, Cor, Entregar in the same system (own mock first).

## Acceptance
- Screenshot at mock size, side by side: same regions and proportions.
- Every control that exists today is still reachable.
- Works at 1366x768 and 1920x1080, with 16:9 and 9:16 projects.
- Existing tests and build pass. No client frames or reference images in the public repo.
