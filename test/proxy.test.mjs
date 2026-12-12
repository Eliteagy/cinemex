// Proxies (electron/proxy.cjs): ffmpeg arguments, when footage needs one, cache by key, queue, cancel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createProxies, proxyArgs, proxyKey, needsProxy } = require('../electron/proxy.cjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-px-'));

test('ffmpeg arguments: 1080 max, keyframe every 15, no B-frames, NVENC or x264', () => {
  const x = proxyArgs('in.mp4', 'out.mp4').join(' ');
  assert.match(x, /-g 15 -bf 0/);
  assert.match(x, /libx264 -preset veryfast/);
  assert.match(x, /min\(1080,ih\)/);
  assert.match(x, /-map 0:a:0\?/);
  assert.match(proxyArgs('in.mp4', 'out.mp4', { nvenc: true }).join(' '), /h264_nvenc/);
});

test('needsProxy: 4K or heavy bitrate only', () => {
  const d = tmp();
  const f = path.join(d, 'a.mp4');
  fs.writeFileSync(f, Buffer.alloc(1000));
  assert.equal(needsProxy({ kind: 'video', path: f, width: 3840, height: 2160, duration: 10 }), true);
  assert.equal(needsProxy({ kind: 'video', path: f, width: 1920, height: 1080, duration: 10 }), false);
  const heavy = path.join(d, 'h.mp4');
  fs.writeFileSync(heavy, Buffer.alloc(6_000_000));
  assert.equal(needsProxy({ kind: 'video', path: heavy, width: 1080, height: 1920, duration: 1 }), true); // 48 Mb/s
  assert.equal(needsProxy({ kind: 'audio', path: f }), false);
});

/** Fake ffmpeg: writes the output file and reports progress, exits with `code`. */
const fakeSpawn = (calls, code = 0) => (cmd, args) => {
  calls.push(args);
  const p = new EventEmitter();
  p.stderr = new EventEmitter();
  p.kill = () => {
    p.killed = true;
    setImmediate(() => p.emit('close', 255));
  };
  setImmediate(() => {
    if (p.killed) return;
    p.stderr.emit('data', 'frame=1 time=00:00:05.00 bitrate=1');
    if (code === 0) fs.writeFileSync(args[args.length - 1], Buffer.alloc(4096));
    p.emit('close', code);
  });
  return p;
};
const until = async (f) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 5));
};

test('makes a proxy once, reuses it after a restart, key follows the file', async () => {
  const d = tmp();
  const src = path.join(d, 'clip.mp4');
  fs.writeFileSync(src, Buffer.alloc(10));
  const calls = [];
  const events = [];
  const px = createProxies({ dir: path.join(d, 'px'), ffmpeg: 'ffmpeg', spawnFn: fakeSpawn(calls), hasNvenc: async () => false, onProgress: (p) => events.push(p) });
  px.make([{ path: src, kind: 'video', duration: 10 }]);
  await until(() => px.status()[src]?.status === 'ready');
  const st = px.status()[src];
  assert.equal(st.status, 'ready');
  assert.ok(fs.existsSync(st.proxy));
  assert.ok(events.some((e) => e.status === 'making' && e.progress > 0.4));
  assert.equal(calls.length, 1);
  const again = createProxies({ dir: path.join(d, 'px'), ffmpeg: 'ffmpeg', spawnFn: fakeSpawn(calls), hasNvenc: async () => false });
  again.make([{ path: src, kind: 'video', duration: 10 }]);
  assert.equal(again.status()[src].status, 'ready');
  assert.equal(calls.length, 1);
  const k = proxyKey(src);
  fs.appendFileSync(src, 'changed');
  assert.notEqual(proxyKey(src), k);
  assert.ok(again.size() > 0);
  assert.ok(again.remove(null) > 0);
  assert.equal(again.existing(src), null);
});

test('NVENC failure falls back to the CPU; cancel stops the queue', async () => {
  const d = tmp();
  const a = path.join(d, 'a.mp4');
  const b = path.join(d, 'b.mp4');
  fs.writeFileSync(a, 'a');
  fs.writeFileSync(b, 'b');
  const calls = [];
  let first = true;
  const spawnFn = (cmd, args) => {
    const code = first ? 1 : 0;
    first = false;
    return fakeSpawn(calls, code)(cmd, args);
  };
  const px = createProxies({ dir: path.join(d, 'px'), ffmpeg: 'ffmpeg', spawnFn, hasNvenc: async () => true });
  px.make([{ path: a, kind: 'video', duration: 5 }]);
  await until(() => px.status()[a]?.status === 'ready');
  assert.match(calls[0].join(' '), /h264_nvenc/);
  assert.match(calls[1].join(' '), /libx264/);
  const slow = createProxies({ dir: path.join(d, 'px2'), ffmpeg: 'ffmpeg', spawnFn: fakeSpawn([], 0), hasNvenc: async () => false });
  slow.make([{ path: a, kind: 'video', duration: 5 }, { path: b, kind: 'video', duration: 5 }]);
  slow.cancel();
  await until(() => !slow.busy());
  assert.equal(slow.status()[b].status, 'cancelled');
});
