// Second build: the sandboxed motion preview (public/motion-frame.html + this classic script). A classic
// IIFE script, because the iframe has an opaque origin and module scripts from file:// would need CORS.
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  publicDir: false,
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  build: {
    target: 'es2022',
    outDir: 'dist/frame',
    emptyOutDir: true,
    lib: { entry: 'src/motionFrame.tsx', formats: ['iife'], name: 'CinemexMotionFrame', fileName: () => 'motion-frame.js' },
  },
});
