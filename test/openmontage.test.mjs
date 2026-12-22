// Bridge to the separate OpenMontage engine (electron/openmontage.cjs), with a fake engine folder and CLI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const OM = require('../electron/openmontage.cjs');
const SID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cmx-om-'));
const write = (f, v) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, typeof v === 'string' ? v : JSON.stringify(v));
};
const YAML = 'name: x\nstages:\n  - name: script\n    human_approval_default: true\n    sub:\n      - name: sample\n        human_approval_default: false\n  - name: compose\n    human_approval_default: false\nother:\n  - name: nope\n';

function engine() {
  const root = tmp();
  const dir = path.join(root, 'engine');
  write(path.join(dir, '.cinemex-ready'), 'x');
  write(path.join(dir, 'pipeline_defs', 'animated-explainer.yaml'), YAML);
  return { root, dir };
}
function manager(e, extra = {}) {
  const events = [];
  const calls = [];
  const spawnFn = (bin, args, opts) => {
    const p = new EventEmitter();
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.stdin = Object.assign(new EventEmitter(), { end: (t) => (p.prompt = t) });
    p.kill = () => p.emit('close', null);
    p.finish = (o = {}) => {
      p.stdout.emit('data', JSON.stringify({ type: 'system', subtype: 'init', session_id: SID }) + '\n');
      p.stdout.emit('data', JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'Proposta pronta', permission_denials: [], ...o }) + '\n');
      p.emit('close', 0);
    };
    calls.push({ bin, args, opts, p });
    return p;
  };
  const om = OM.createOpenMontage({ dir: e.dir, userData: path.join(e.root, 'data'), outDir: path.join(e.root, 'out'), installer: 'x.ps1', send: (ev) => events.push(ev), env: { PATH: '/bin' }, spawnFn, claudeBin: '/x/claude', ...extra });
  return { om, events, calls };
}

test('args: auto permissions, never bypass, no MCP, no user text', () => {
  const file = path.resolve('prompt.txt');
  const a = OM.engineArgs({ sessionId: SID, resume: false, systemPromptPath: file });
  assert.equal(a[a.indexOf('--permission-mode') + 1], 'auto');
  assert.equal(a[a.indexOf('--setting-sources') + 1], 'project');
  assert.ok(a.includes('--strict-mcp-config') && !a.includes('--mcp-config'));
  assert.ok(!a.join(' ').match(/bypass|dangerously/i));
  assert.equal(a[a.indexOf('--session-id') + 1], SID);
  assert.ok(OM.engineArgs({ sessionId: SID, resume: true, systemPromptPath: file }).includes('--resume'));
  assert.throws(() => OM.engineArgs({ sessionId: 'x', systemPromptPath: file }));
  assert.throws(() => OM.engineArgs({ sessionId: SID, model: 'x; rm', systemPromptPath: file }));
});

test('env: no credentials go in; Replicate only when given; wrapper ffmpeg off the PATH', () => {
  const src = { PATH: ['/a', '/home/x/.raea/bin'].join(path.delimiter), ELEVENLABS_API_KEY: 'a', FAL_KEY: 'b', GH_TOKEN: 'c', AWS_SECRET_ACCESS_KEY: 'd', GOOGLE_APPLICATION_CREDENTIALS: 'e', REPLICATE_API_TOKEN: 'f', CLAUDE_CODE_OAUTH_TOKEN: 'g', HOME: '/h' };
  const e = OM.engineEnv(src, { dir: '/om', ffmpegDir: '/ff' });
  for (const k of ['ELEVENLABS_API_KEY', 'FAL_KEY', 'GH_TOKEN', 'AWS_SECRET_ACCESS_KEY', 'GOOGLE_APPLICATION_CREDENTIALS', 'REPLICATE_API_TOKEN']) assert.ok(!(k in e), k);
  assert.equal(e.CLAUDE_CODE_OAUTH_TOKEN, 'g');
  assert.equal(e.HOME, '/h');
  assert.ok(!e.PATH.includes('.raea'));
  assert.equal(e.PATH.split(path.delimiter)[1], '/ff');
  assert.equal(OM.engineEnv(src, { replicate: 'r' }).REPLICATE_API_TOKEN, 'r');
});

test('stages: only the top-level ones, with their own gate', () => {
  assert.deepEqual(OM.parseStages(YAML), [{ id: 'script', gate: true }, { id: 'compose', gate: false }]);
});

test('fileIn: only real files inside the project', () => {
  const e = engine();
  const p = path.join(e.dir, 'projects', 'a');
  write(path.join(p, 'assets', 'x.png'), 'x');
  write(path.join(e.dir, 'secret.png'), 'x');
  const ok = fs.realpathSync(path.join(p, 'assets', 'x.png'));
  assert.equal(OM.fileIn(p, e.dir, 'assets/x.png'), ok);
  assert.equal(OM.fileIn(p, e.dir, 'projects/a/assets/x.png'), ok);
  assert.equal(OM.fileIn(p, e.dir, '../../secret.png'), null);
  assert.equal(OM.fileIn(p, e.dir, path.join(e.dir, 'secret.png')), null);
  assert.equal(OM.fileIn(p, e.dir, 'https://x.pt/a.png'), null);
  assert.throws(() => OM.readProject(e.dir, '../a'));
});

test('replies: approval names the stage; changes never approve and need text', () => {
  assert.match(OM.replyPrompt({ approve: true, stage: 'script' }), /aprovou a etapa "script"/);
  assert.match(OM.replyPrompt({ approve: false, text: 'mais curto', stage: 'script' }), /NÃO aprovou[\s\S]*mais curto[\s\S]*awaiting_human/);
  assert.throws(() => OM.replyPrompt({ approve: false, text: ' ', stage: 'script' }));
});

test('a production: start, wait for approval, approve in the same session, import the video', () => {
  const e = engine();
  const costs = [];
  const { om, events, calls } = manager(e, { recordCost: (c) => costs.push(c) });
  assert.throws(() => om.start({ brief: '', pipeline: 'animated-explainer' }), /Escreve/);
  assert.throws(() => om.start({ brief: 'x', pipeline: 'talking-head' }), /Média/);
  const { id } = om.start({ brief: '3 erros ao vender casa. Curto.', pipeline: 'animated-explainer', seconds: 20 });
  assert.match(id, /^3-erros-ao-vender-casa-[0-9a-f]{4}$/);
  assert.match(calls[0].p.prompt, new RegExp(`"${id}"`));
  assert.match(calls[0].p.prompt, /pagas desligadas/);
  assert.ok(!calls[0].args.join(' ').includes('vender'), 'the request goes through stdin');
  assert.throws(() => om.start({ brief: 'outro', pipeline: 'animated-explainer' }), /já está/);

  const p = path.join(e.dir, 'projects', id);
  write(path.join(p, 'project.json'), { title: 'T', pipeline_type: 'animated-explainer' });
  write(path.join(p, 'assets', 's1.png'), 'x');
  write(path.join(p, 'checkpoint_script.json'), {
    status: 'awaiting_human', cost_snapshot: { total_spent_usd: 0.4 },
    artifacts: { script: { sections: [{ id: 'a', text: 'Olá', start_seconds: 0, end_seconds: 3 }] }, scene_plan: { scenes: [{ id: 's1', description: 'casa', start_seconds: 0, end_seconds: 3, script_section_id: 'a' }] }, asset_manifest: { assets: [{ id: 'i1', type: 'image', path: 'assets/s1.png', scene_id: 's1', cost_usd: 0.4 }] } },
  });
  calls[0].p.finish({ permission_denials: [{ tool_name: 'Bash', tool_input: { description: 'Instalar X' } }] });
  const st = om.state(id);
  assert.equal(st.waiting, 'script');
  assert.equal(st.running, false);
  assert.equal(st.scenes[0].text, 'Olá');
  assert.ok(st.scenes[0].thumb.endsWith('s1.png'));
  assert.deepEqual(st.denials, ['Bash: Instalar X']);
  assert.equal(costs[0].usd, 0.4);
  assert.equal(events.at(-1).type, 'done');
  assert.throws(() => om.importProject(id), /vídeo final/);

  om.reply(id, { approve: true });
  const a = calls[0].args;
  assert.ok(calls[1].args.includes('--resume'));
  assert.equal(calls[1].args.at(-1), a.at(-1), 'same session');
  write(path.join(p, 'renders', 'final.mp4'), 'v');
  calls[1].p.finish();
  assert.equal(costs.length, 1, 'the same cost is not recorded twice');
  const imp = om.importProject(id);
  assert.ok(imp.pieces[0].path.startsWith(path.join(e.root, 'out', id)));
  assert.equal(fs.readFileSync(imp.pieces[0].path, 'utf8'), 'v');
  assert.equal(om.list()[0].ready, true);
});

test('paid: refused without the key, and the key only goes in after the yes to spending', () => {
  const e = engine();
  write(path.join(e.dir, 'config.yaml'), 'llm:\n  mode: a\nbudget:\n  mode: warn # x\n  total_usd: 10.00\npaths:\n  mode: b\n');
  const none = manager(e, { getReplicateKey: () => null });
  assert.throws(() => none.om.start({ brief: 'x', pipeline: 'cinematic', paid: true }), /Replicate/);
  assert.equal(none.om.list().length, 0);
  const { om, calls } = manager(e, { getReplicateKey: () => 'r8' });
  om.start({ brief: 'x', pipeline: 'cinematic' });
  assert.ok(!('REPLICATE_API_TOKEN' in calls[0].opts.env));
  calls[0].p.finish();
  om.start({ brief: 'y', pipeline: 'cinematic', paid: true, budget: 3 });
  assert.ok(!('REPLICATE_API_TOKEN' in calls[1].opts.env), 'planning runs without the key');
  assert.match(calls[1].p.prompt, /3\.00 USD/);
  assert.match(fs.readFileSync(path.join(e.dir, 'config.yaml'), 'utf8'), /budget:\n  mode: cap # x\n  total_usd: 3\.00\n/);
  const id = om.list().find((x) => x.running).id;
  write(path.join(e.dir, 'pipeline_defs', 'cinematic.yaml'), 'stages:\n  - name: scene_plan\n    human_approval_default: true\n  - name: assets\n    human_approval_default: true\n');
  write(path.join(e.dir, 'projects', id, 'project.json'), { pipeline_type: 'cinematic' });
  write(path.join(e.dir, 'projects', id, 'checkpoint_scene_plan.json'), { status: 'awaiting_human' });
  calls[1].p.finish();
  assert.equal(om.state(id).needsSpend, true);
  assert.throws(() => om.reply(id, { approve: true }), /confirma primeiro o gasto/);
  om.reply(id, { text: 'menos planos' });
  assert.ok(!('REPLICATE_API_TOKEN' in calls[2].opts.env), 'a change request is not a yes');
  calls[2].p.finish();
  om.reply(id, { approve: true, spend: true });
  assert.equal(calls[3].opts.env.REPLICATE_API_TOKEN, 'r8');
  assert.equal(om.state(id).needsSpend, false);
});

test('timeline pieces: source times in sequence, or timeline times in the Explainer family', () => {
  const assets = [{ id: 'v', path: '/v.mp4' }, { id: 'n', path: '/n.wav' }, { id: 'm', path: '/m.mp3' }];
  const cuts = [{ id: 'c1', source: 'v', in_seconds: 2, out_seconds: 5 }, { id: 'c2', source: 'v', in_seconds: 10, out_seconds: 12, transition_in: 'fade' }, { id: 'c3', source: 'cartao', in_seconds: 12, out_seconds: 14 }];
  const audio = { narration: { segments: [{ asset_id: 'n', start_seconds: 1, end_seconds: 4 }] }, music: { asset_id: 'm', volume: 0.2 } };
  const seq = OM.timelinePieces({ assets, edit: { render_runtime: 'ffmpeg', cuts, audio } }, () => null);
  assert.deepEqual(seq.pieces.slice(0, 2).map((p) => [p.start, p.in, p.out]), [[0, 2, 5], [3, 10, 12]]);
  assert.deepEqual(seq.pieces.slice(2).map((p) => [p.track, p.start, p.out]), [['OM Voz', 1, 3], ['OM Música', 0, null]]);
  assert.equal(seq.warnings.length, 2);
  const tl = OM.timelinePieces({ assets, edit: { render_runtime: 'remotion', renderer_family: 'explainer-data', cuts } }, () => null);
  assert.deepEqual(tl.pieces.map((p) => [p.start, p.in, p.out]), [[2, 0, 3], [10, 0, 2]]);
});
