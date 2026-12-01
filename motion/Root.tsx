// Remotion entry used by the renderer (electron/motion.cjs bundles this file). One composition,
// "Motion", draws any template; size, length and props come from the input props.
import { Composition, registerRoot } from 'remotion';
import { MotionView, type MotionInput } from './view';

const Root = () => (
  <Composition
    id="Motion"
    component={MotionView as never}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={90}
    defaultProps={{ tpl: 'contador', props: {}, w: 1080, h: 1920, fps: 30, dur: 3 } satisfies MotionInput}
    calculateMetadata={({ props }) => {
      const p = props as unknown as MotionInput;
      return { width: p.w, height: p.h, fps: p.fps, durationInFrames: Math.max(1, Math.round(p.dur * p.fps)) };
    }}
  />
);

registerRoot(Root);
