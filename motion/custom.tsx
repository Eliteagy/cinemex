// Motions written as code (by an AI in "Gerar com IA", by Claude over MCP, or by hand in the Code tab).
// The code defines `function Motion(p) { ... }` with JSX and no imports; it is compiled with sucrase
// and run with only Remotion's API and the kit in scope.
//
// Where it runs: in the app it is drawn only inside a sandboxed iframe (motion-frame.html, opaque
// origin, no preload, no window.ec); when rendering it runs in headless Chromium. It never runs in the
// editor's own window. The checks below are a first filter, not the security boundary.
import React, { Component, type ReactNode } from 'react';
import * as remotion from 'remotion';
import { transform } from 'sucrase';
import * as kit from './kit';

/** Names the code may use without importing them. */
export const SCOPE_NAMES = [
  'AbsoluteFill', 'Sequence', 'Series', 'Freeze', 'useCurrentFrame', 'useVideoConfig', 'interpolate', 'interpolateColors', 'spring', 'Easing', 'random', 'measureSpring',
  'Stage', 'withBase', 'useProgress', 'useUnit', 'glass', 'metal', 'rgba', 'shade', 'EASES',
] as const;

const BANNED = /\b(require|import|process|eval|Function|fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|navigator|postMessage|Worker|EventSource|__proto__|constructor|globalThis|window|document)\b/;

/** Checks the code before compiling it; returns the reason it is refused, or null. */
export function checkMotionCode(code: string): string | null {
  if (typeof code !== 'string' || !code.trim()) return 'Código vazio.';
  if (code.length > 40000) return 'Código demasiado grande (máx. 40 000 caracteres).';
  const m = code.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').match(BANNED);
  if (m) return `Não é permitido usar "${m[1]}" num motion.`;
  if (!/function\s+Motion\s*\(|const\s+Motion\s*=/.test(code)) return 'O código tem de definir function Motion(p) { ... }.';
  return null;
}

type MotionFn = (p: Record<string, unknown>) => ReactNode;
const cache = new Map<string, MotionFn | Error>();

/** Compiles the code to a component (cached by its text). */
export function compileMotion(code: string): MotionFn | Error {
  const hit = cache.get(code);
  if (hit) return hit;
  let out: MotionFn | Error;
  const bad = checkMotionCode(code);
  if (bad) out = new Error(bad);
  else {
    try {
      const js = transform(code, { transforms: ['jsx', 'typescript'], jsxRuntime: 'classic', production: true }).code;
      const R = remotion as unknown as Record<string, unknown>;
      const K = kit as unknown as Record<string, unknown>;
      const names = [...SCOPE_NAMES];
      const values = names.map((n) => (n in R ? R[n] : K[n]));
      // eslint-disable-next-line no-new-func
      const make = new Function('React', ...names, `"use strict";\n${js}\nreturn typeof Motion === 'function' ? Motion : null;`);
      const fn = make(React, ...values) as MotionFn | null;
      out = fn ?? new Error('O código não define Motion.');
    } catch (e) {
      out = e instanceof Error ? e : new Error(String(e));
    }
  }
  if (cache.size > 50) cache.clear();
  cache.set(code, out);
  return out;
}

class Catch extends Component<{ children: ReactNode; code: string }, { err: string | null }> {
  state = { err: null as string | null };
  static getDerivedStateFromError(e: Error) {
    return { err: e.message };
  }
  componentDidUpdate(prev: { code: string }) {
    if (prev.code !== this.props.code && this.state.err) this.setState({ err: null });
  }
  render() {
    return this.state.err ? <ErrorCard msg={this.state.err} /> : this.props.children;
  }
}

function ErrorCard({ msg }: { msg: string }) {
  return (
    <remotion.AbsoluteFill style={{ display: 'grid', placeItems: 'center' }}>
      <div style={{ maxWidth: '80%', padding: 24, borderRadius: 12, background: 'rgba(60,0,0,0.85)', color: '#ffb4b4', font: '600 28px/1.3 Segoe UI, sans-serif' }}>Erro no motion: {msg}</div>
    </remotion.AbsoluteFill>
  );
}

/** The "custom" template: draws the compiled code with the props. */
export function CustomMotion(props: Record<string, unknown>) {
  const code = String(props.code ?? '');
  const fn = compileMotion(code);
  if (fn instanceof Error) return <ErrorCard msg={fn.message} />;
  const C = fn as unknown as React.FC<Record<string, unknown>>;
  return (
    <Catch code={code}>
      <C {...props} />
    </Catch>
  );
}

export const CUSTOM_EXAMPLE = `// Motion em código: JSX, sem imports. p = propriedades (color, textColor, font, x, y, scale, bg...).
function Motion(p) {
  const P = withBase(p);
  const { u } = useUnit();
  const f = useCurrentFrame();
  const pulse = 1 + 0.05 * Math.sin(f / 6);
  return (
    <Stage p={P}>
      <div style={{ ...glass(u, P.color), padding: 3 * u, fontSize: 8 * u, fontWeight: 800, transform: \`scale(\${pulse})\` }}>
        <span style={metal(P.color)}>{p.text || 'Olá'}</span>
      </div>
    </Stage>
  );
}`;
