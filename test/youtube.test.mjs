// YouTube tab (electron/youtube.cjs): only links of known video sites reach yt-dlp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { cleanUrl, safeName } = require('../electron/youtube.cjs');

test('YouTube, youtu.be, Twitch and TikTok links pass; others do not', () => {
  assert.equal(cleanUrl(' https://www.youtube.com/watch?v=abc '), 'https://www.youtube.com/watch?v=abc');
  assert.equal(cleanUrl('http://youtu.be/abc'), 'https://youtu.be/abc');
  assert.ok(cleanUrl('https://www.twitch.tv/videos/1'));
  assert.ok(cleanUrl('https://www.tiktok.com/@a/video/1'));
  assert.throws(() => cleanUrl('https://evil.example.com/x'));
  assert.throws(() => cleanUrl('file:///C:/Windows/win.ini'));
  assert.throws(() => cleanUrl('--exec calc'));
  assert.throws(() => cleanUrl('https://youtube.com.evil.io/x'));
});

test('folder names lose characters Windows refuses', () => {
  assert.equal(safeName('a/b:c*?'), 'a b c');
  assert.equal(safeName(''), 'video');
});
