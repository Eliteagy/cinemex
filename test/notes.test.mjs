// Notes panel (src/lib/notes.js): source -> timeline time, search, the model's notes and the exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { sourceToTimeline, timelineTime, noteLines, parseNotes, transcriptExport, notesPrompt } = await import('../src/lib/notes.js');

const words = [
  { w: 'Olá', s: 0, e: 0.4 },
  { w: 'a', s: 0.5, e: 0.6 },
  { w: 'todos.', s: 0.6, e: 1 },
  { w: 'Esta', s: 5, e: 5.3 },
  { w: 'casa', s: 5.3, e: 5.6 },
  { w: 'é', s: 5.6, e: 5.7 },
  { w: 'única.', s: 5.7, e: 6.2 },
];

test('source time maps to timeline time through the clips (cut moments are null)', () => {
  const clip = { start: 10, in: 4, out: 8, speed: 2 };
  assert.equal(sourceToTimeline(clip, 6), 11);
  assert.equal(sourceToTimeline(clip, 1), null);
  assert.equal(timelineTime([clip, { start: 0, in: 0, out: 2 }], 0.5), 0.5);
  const lines = noteLines(words, { clips: [clip] });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].at, null);
  assert.equal(lines[1].at, 10.5);
});

test('search ignores accents and case', () => {
  const lines = noteLines(words, { query: 'UNICA' });
  assert.deepEqual(lines.map((l) => l.hit), [false, true]);
  assert.equal(lines[1].at, 5); // no clips: source time
});

test('parseNotes keeps 5 summary points and valid chapters', () => {
  const n = parseNotes({ summary: ['a', 'b', 'c', 'd', 'e', 'f'], keyPoints: ['x', '', 3], chapters: [{ start: '00:00:05', title: 'Início', summary: 's' }, { start: 'nope', title: 'x' }] }, 100);
  assert.equal(n.summary.length, 5);
  assert.deepEqual(n.keyPoints, ['x', '3']);
  assert.equal(n.chapters.length, 1);
  assert.equal(n.chapters[0].start, 0);
  assert.match(notesPrompt('[00:00:00] Olá'), /"keyPoints"/);
});

test('exports: SRT, TXT, MD and JSON', () => {
  const notes = parseNotes({ summary: ['Casa única'], keyPoints: [], chapters: [{ start: '00:00:00', title: 'Tudo', summary: 'Resumo' }] });
  const srt = transcriptExport(words, notes, 'srt');
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:01,000\nOlá a todos\.\n/);
  assert.match(srt, /2\n00:00:05,000 --> 00:00:06,200\nEsta casa é única\./);
  assert.match(transcriptExport(words, null, 'txt'), /\[00:00:05\] Esta casa é única\./);
  const md = transcriptExport(words, notes, 'md', { title: 'Moradia', source: 'C:/x.mp4' });
  assert.match(md, /^# Moradia/);
  assert.match(md, /## Resumo\n\n- Casa única/);
  assert.match(md, /### 00:00:00 Tudo/);
  const j = JSON.parse(transcriptExport(words, notes, 'json', { title: 'Moradia' }));
  assert.equal(j.sentences.length, 2);
  assert.equal(j.words.length, 7);
  assert.throws(() => transcriptExport(words, null, 'pdf'), /Formato/);
});

test('a sentence cut only at its start keeps a timeline time', () => {
  const ws = [{ w: 'Tem', s: 10.1, e: 10.6 }, { w: 'casa.', s: 10.6, e: 11 }, { w: 'Ok.', s: 12, e: 12.4 }];
  const lines = noteLines(ws, { clips: [{ start: 3, in: 10.45, out: 11.2 }] });
  assert.deepEqual(lines.map((l) => l.at), [3, null]);
});
