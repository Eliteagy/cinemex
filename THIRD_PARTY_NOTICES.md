# Third-party notices

## Herk Edit Kit

Parts of `src/lib/mistakes.js` (speech-mistake finder, cut review, sync check) are ported from
Herk Edit Kit, https://github.com/nateherkai/herk-edit-kit, under the MIT License:

MIT License

Copyright (c) 2026 Nate Herk

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## GSAP 3.14.2 (motion/herk/gsap.min.js)

Copyright GreenSock / Webflow. https://gsap.com — distributed under the GSAP Standard
"No Charge" License (https://gsap.com/standard-license), which allows use in free and
commercial projects. Used unmodified, only to play the Herk motion cards.

## OpenMontage (ideas only)

The "Fazer vídeo" pipelines (stages with approval gates, decision log, post-render
review) and the AI cost control follow ideas described by OpenMontage
(https://github.com/OpenMontageInc/OpenMontage, AGPL-3.0). No OpenMontage code was
copied; Cinemex's implementation is its own (src/lib/pipelines.js,
src/pipelineActions.ts, electron/qc.cjs, electron/costs.cjs).
