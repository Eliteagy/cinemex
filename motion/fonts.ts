// Fonts shipped with the motions (OFL, motion/public/fonts), loaded in the app's windows (library
// thumbnails, the sandboxed preview frame) as FontFace from Vite asset URLs. Remotion renders load the
// same files with staticFile (motion/view.tsx).
import montserrat from './public/fonts/Montserrat.ttf?url';
import greatVibes from './public/fonts/GreatVibes.ttf?url';
import neonderthaw from './public/fonts/Neonderthaw-Regular.ttf?url';
import monoton from './public/fonts/Monoton-Regular.ttf?url';
import kanit from './public/fonts/Kanit-BlackItalic.ttf?url';

export const MOTION_FONTS: { family: string; url: string; weight?: string; style?: string }[] = [
  { family: 'Montserrat', url: montserrat, weight: '100 900' },
  { family: 'Great Vibes', url: greatVibes },
  { family: 'Neonderthaw', url: neonderthaw },
  { family: 'Monoton', url: monoton },
  { family: 'Kanit', url: kanit, weight: '900', style: 'italic' },
];

let loading: Promise<void> | null = null;
export function loadMotionFonts(): Promise<void> {
  loading ??= Promise.all(
    MOTION_FONTS.map(({ family, url, weight, style }) =>
      new FontFace(family, `url(${url})`, { weight: weight ?? '400', style: style ?? 'normal' })
        .load()
        .then((f) => void document.fonts.add(f))
        .catch(() => undefined),
    ),
  ).then(() => undefined);
  return loading;
}
