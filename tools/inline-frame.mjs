// Builds dist/motion-frame.html with the frame script inlined: the iframe is sandboxed (opaque origin)
// and Chromium refuses to load file:// scripts into it, so everything has to be inside the page.
import fs from 'node:fs';
const tpl = fs.readFileSync('src/motion-frame.html', 'utf8');
const js = fs.readFileSync('dist/frame/motion-frame.js', 'utf8').replace(/<\/script/gi, '<\/script');
const parts = tpl.split('/*MOTION_FRAME_JS*/');
if (parts.length !== 2) throw new Error('marker missing in src/motion-frame.html');
fs.writeFileSync('dist/motion-frame.html', parts[0] + js + parts[1]);
fs.rmSync('dist/frame', { recursive: true, force: true });
console.log('dist/motion-frame.html', Math.round((parts[0].length + js.length) / 1024), 'KB');
