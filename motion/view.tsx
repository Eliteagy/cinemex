// Draws one motion: a template from the library with its props (shared by the Player and the renderer).
import { useEffect, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, getRemotionEnvironment, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { warpCss, type Quad, type WarpKey } from './warp';

// Fonts shipped with the motions (OFL): when rendering, headless Chromium does not see the user's
// installed fonts, so they are loaded from motion/public/fonts. The app's Player uses the system ones.
const FONTS: [string, string, FontFaceDescriptors?][] = [
  ['Montserrat', 'fonts/Montserrat.ttf', { weight: '100 900' }],
  ['Great Vibes', 'fonts/GreatVibes.ttf'],
  ['Neonderthaw', 'fonts/Neonderthaw-Regular.ttf'],
  ['Monoton', 'fonts/Monoton-Regular.ttf'],
  ['Kanit', 'fonts/Kanit-BlackItalic.ttf', { weight: '900', style: 'italic' }],
];
function useRenderFonts() {
  const rendering = getRemotionEnvironment().isRendering;
  const [handle] = useState(() => (rendering ? delayRender('fonts') : null));
  useEffect(() => {
    if (handle === null) return;
    Promise.all(FONTS.map(([fam, file, d]) => new FontFace(fam, `url(${staticFile(file)})`, d ?? {}).load().then((f) => document.fonts.add(f))))
      .catch(() => undefined)
      .finally(() => continueRender(handle));
  }, [handle]);
}
import { templateById } from './templates';

export interface MotionInput {
  tpl: string;
  props: Record<string, unknown>;
  w: number;
  h: number;
  fps: number;
  dur: number;
}

export function MotionView({ tpl, props }: { tpl: string; props: Record<string, unknown> }) {
  useRenderFonts();
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = templateById(tpl);
  if (!t) return <AbsoluteFill style={{ color: '#f55', fontSize: 40, display: 'grid', placeItems: 'center' }}>Modelo em falta: {tpl}</AbsoluteFill>;
  const C = t.component;
  // Glued to a surface: the whole motion in perspective (marked quad) and following the tracked plane.
  const warp = warpCss(width, height, (props.quad as Quad | undefined) ?? null, props.warp as WarpKey[] | undefined, frame / fps);
  if (!warp) return <C {...t.defaults} {...props} />;
  return (
    <AbsoluteFill style={{ transformOrigin: '0 0', transform: warp }}>
      <C {...t.defaults} {...props} />
    </AbsoluteFill>
  );
}
