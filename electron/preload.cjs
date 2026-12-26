// The only bridge between the editor UI and the PC.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('ec', {
  importDialog: () => ipcRenderer.invoke('media:import-dialog'),
  pathForFile: (file) => webUtils.getPathForFile(file),
  importPaths: (paths) => ipcRenderer.invoke('media:import', paths),
  allowMedia: (paths) => ipcRenderer.invoke('media:allow', paths),
  transcribe: (file, opts) => ipcRenderer.invoke('captions:transcribe', file, opts),
  userFont: (name) => ipcRenderer.invoke('fonts:user', name),
  listFonts: () => ipcRenderer.invoke('fonts:list'),
  fontFile: (family) => ipcRenderer.invoke('fonts:file', family),
  listCaptionStyles: () => ipcRenderer.invoke('styles:list'),
  saveCaptionStyle: (id, style) => ipcRenderer.invoke('styles:save', id, style),
  deleteCaptionStyle: (id) => ipcRenderer.invoke('styles:delete', id),
  captionClips: (clip, words, opts) => ipcRenderer.invoke('captions:clips', clip, words, opts),
  matte: (req) => ipcRenderer.invoke('matte:run', req),
  renderMotion: (req) => ipcRenderer.invoke('motion:render', req),
  youtubeDownload: (url) => ipcRenderer.invoke('youtube:download', url),
  youtubeCancel: () => ipcRenderer.invoke('youtube:cancel'),
  youtubeVersion: () => ipcRenderer.invoke('youtube:version'),
  youtubeOutDir: (title) => ipcRenderer.invoke('youtube:outdir', title),
  onYoutubeProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('youtube:progress', f);
    return () => ipcRenderer.removeListener('youtube:progress', f);
  },
  cancelMotion: () => ipcRenderer.invoke('motion:cancel'),
  hasRaea: () => ipcRenderer.invoke('motion:raea'),
  trackMotion: (sub, x, y, quad) => ipcRenderer.invoke('motion:track', sub, x, y, quad),
  imageTool: (op, input, opts) => ipcRenderer.invoke('image:tool', op, input, opts),
  imageCancel: () => ipcRenderer.invoke('image:cancel'),
  saveFrame: (dataUrl) => ipcRenderer.invoke('image:save-frame', dataUrl),
  listBrands: () => ipcRenderer.invoke('brands:list'),
  saveBrand: (id, kit) => ipcRenderer.invoke('brands:save', id, kit),
  deleteBrand: (id) => ipcRenderer.invoke('brands:delete', id),
  pickBrandLogo: () => ipcRenderer.invoke('brands:pick-logo'),
  generateMotions: (request, opts) => ipcRenderer.invoke('motion:generate', request, opts),
  cancelGenerateMotions: () => ipcRenderer.invoke('motion:gencancel'),
  onMotionGenResult: (cb) => {
    const f = (_e, r) => cb(r);
    ipcRenderer.on('motion:genresult', f);
    return () => ipcRenderer.removeListener('motion:genresult', f);
  },
  onMotionProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('motion:progress', f);
    return () => ipcRenderer.removeListener('motion:progress', f);
  },
  detectFace: (req) => ipcRenderer.invoke('face:detect', req),
  musicLibrary: () => ipcRenderer.invoke('music:library'),
  scanFolder: (folder, opts) => ipcRenderer.invoke('batch:scan', folder, opts),
  buildFolder: (items, opts) => ipcRenderer.invoke('batch:build', items, opts),
  onBatchProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('batch:progress', f);
    return () => ipcRenderer.removeListener('batch:progress', f);
  },
  openUpload: (network) => ipcRenderer.invoke('publish:open', network),
  listEditPacks: () => ipcRenderer.invoke('packs:list'),
  saveEditPack: (id, pack, thumb) => ipcRenderer.invoke('packs:save', id, pack, thumb),
  deleteEditPack: (id) => ipcRenderer.invoke('packs:delete', id),
  brollStatus: () => ipcRenderer.invoke('broll:status'),
  openBrollFolder: () => ipcRenderer.invoke('broll:open'),
  planBroll: (words, from, to) => ipcRenderer.invoke('broll:plan', words, from, to),
  pickMusic: (mood, seed) => ipcRenderer.invoke('music:pick', mood, seed),
  openMusicFolder: () => ipcRenderer.invoke('music:open'),
  searchMusic: (q, opts) => ipcRenderer.invoke('music:search', q, opts),
  downloadMusic: (id, mood) => ipcRenderer.invoke('music:download', id, mood),
  musicStarter: () => ipcRenderer.invoke('music:starter'),
  libFavs: () => ipcRenderer.invoke('lib:favs:get'),
  setLibFavs: (favs) => ipcRenderer.invoke('lib:favs:set', favs),
  learned: () => ipcRenderer.invoke('learn:get'),
  learnWord: (from, to) => ipcRenderer.invoke('learn:word', from, to),
  learnKeyword: (block, word) => ipcRenderer.invoke('learn:keyword', block, word),
  forget: (kind, i) => ipcRenderer.invoke('learn:remove', kind, i),
  forgetAll: () => ipcRenderer.invoke('learn:clear'),
  generateEffects: (category, request, opts) => ipcRenderer.invoke('effects:generate', category, request, opts),
  cancelEffects: () => ipcRenderer.invoke('effects:cancel'),
  pickEffectImage: () => ipcRenderer.invoke('effects:pickImage'),
  onEffectResult: (cb) => {
    const f = (_e, r) => cb(r);
    ipcRenderer.on('effects:result', f);
    return () => ipcRenderer.removeListener('effects:result', f);
  },
  listEffects: () => ipcRenderer.invoke('effects:list'),
  saveEffect: (recipe, name, thumb) => ipcRenderer.invoke('effects:save', recipe, name, thumb),
  renameEffect: (id, name) => ipcRenderer.invoke('effects:rename', id, name),
  deleteEffect: (id) => ipcRenderer.invoke('effects:delete', id),
  listCaptionModels: () => ipcRenderer.invoke('capmodels:list'),
  saveCaptionModel: (id, model, thumb) => ipcRenderer.invoke('capmodels:save', id, model, thumb),
  deleteCaptionModel: (id) => ipcRenderer.invoke('capmodels:delete', id),
  onMatteProgress: (cb) => {
    const f = (_e, m) => cb(m);
    ipcRenderer.on('matte:progress', f);
    return () => ipcRenderer.removeListener('matte:progress', f);
  },
  exportVideo: (project, opts) => ipcRenderer.invoke('export:run', project, opts),
  cancelExport: () => ipcRenderer.invoke('export:cancel'),
  aiAsk: (prompt, opts) => ipcRenderer.invoke('ai:ask', prompt, opts),
  findHotclips: (words, opts) => ipcRenderer.invoke('ai:hotclips', words, opts),
  cancelAi: () => ipcRenderer.invoke('ai:cancel'),
  dubVoices: () => ipcRenderer.invoke('dub:voices'),
  ttsVoices: () => ipcRenderer.invoke('tts:voices'),
  ttsSpeak: (req) => ipcRenderer.invoke('tts:speak', req),
  dub: (cues, opts) => ipcRenderer.invoke('dub:run', cues, opts),
  onAiProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('ai:progress', f);
    return () => ipcRenderer.removeListener('ai:progress', f);
  },
  buildShorts: (media, clips, opts) => ipcRenderer.invoke('shorts:build', media, clips, opts),
  onShortsProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('shorts:progress', f);
    return () => ipcRenderer.removeListener('shorts:progress', f);
  },
  onExportProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('export:progress', f);
    return () => ipcRenderer.removeListener('export:progress', f);
  },
  saveProject: (project, file) => ipcRenderer.invoke('project:save', project, file),
  openProject: (file) => ipcRenderer.invoke('project:open', file ?? null),
  capcutList: () => ipcRenderer.invoke('capcut:list'),
  capcutImport: (file) => ipcRenderer.invoke('capcut:import', file),
  peaks: (file) => ipcRenderer.invoke('media:peaks', file),
  saveText: (name, content, ext) => ipcRenderer.invoke('text:save', name, content, ext),
  openText: (ext) => ipcRenderer.invoke('text:open', ext),
  pickLut: () => ipcRenderer.invoke('lut:pick'),
  writeSrt: (file, content) => ipcRenderer.invoke('srt:write', file, content),
  readSrt: (file) => ipcRenderer.invoke('srt:read', file),
  reveal: (file) => ipcRenderer.invoke('shell:reveal', file),
  proxyAuto: (list) => ipcRenderer.invoke('proxy:auto', list),
  proxyMake: (list) => ipcRenderer.invoke('proxy:make', list),
  proxyStatus: () => ipcRenderer.invoke('proxy:status'),
  proxyCancel: () => ipcRenderer.invoke('proxy:cancel'),
  proxyRemove: (paths) => ipcRenderer.invoke('proxy:remove', paths),
  onProxyProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('proxy:progress', f);
    return () => ipcRenderer.removeListener('proxy:progress', f);
  },
  aiVideoStatus: () => ipcRenderer.invoke('aivideo:status'),
  aiVideoEstimate: (plan, model) => ipcRenderer.invoke('aivideo:estimate', plan, model),
  costsSummary: () => ipcRenderer.invoke('costs:summary'),
  cardsList: () => ipcRenderer.invoke('cards:list'),
  qcReview: (file, ctx) => ipcRenderer.invoke('qc:review', file, ctx),
  cardsStill: (id, opts, at) => ipcRenderer.invoke('cards:still', id, opts, at),
  cardsRender: (id, opts) => ipcRenderer.invoke('cards:render', id, opts),
  cardsCancel: () => ipcRenderer.invoke('cards:cancel'),
  onCardsProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('cards:progress', f);
    return () => ipcRenderer.removeListener('cards:progress', f);
  },
  costsSetConfig: (c) => ipcRenderer.invoke('costs:set-config', c),
  costsSetPrices: (p) => ipcRenderer.invoke('costs:set-prices', p),
  costsSetProject: (name) => ipcRenderer.invoke('costs:set-project', name),
  costsClear: () => ipcRenderer.invoke('costs:clear'),
  costsEstimate: (kind, a) => ipcRenderer.invoke('costs:estimate', kind, a),
  aiVideoSetKey: (key) => ipcRenderer.invoke('aivideo:set-key', key),
  aiVideoPlan: (brief, opts) => ipcRenderer.invoke('aivideo:plan', brief, opts),
  aiVideoGenerate: (plan, opts) => ipcRenderer.invoke('aivideo:generate', plan, opts),
  aiVideoCancel: () => ipcRenderer.invoke('aivideo:cancel'),
  onAiVideoProgress: (cb) => {
    const f = (_e, p) => cb(p);
    ipcRenderer.on('aivideo:progress', f);
    return () => ipcRenderer.removeListener('aivideo:progress', f);
  },
  omStatus: () => ipcRenderer.invoke('om:status'),
  omInstall: () => ipcRenderer.invoke('om:install'),
  omList: () => ipcRenderer.invoke('om:list'),
  omState: (id) => ipcRenderer.invoke('om:state', id),
  omStart: (a) => ipcRenderer.invoke('om:start', a),
  omReply: (id, a) => ipcRenderer.invoke('om:reply', id, a),
  omCancel: () => ipcRenderer.invoke('om:cancel'),
  omImport: (id, mode) => ipcRenderer.invoke('om:import', id, mode),
  onOmEvent: (cb) => {
    const f = (_e, ev) => cb(ev);
    ipcRenderer.on('om:event', f);
    return () => ipcRenderer.removeListener('om:event', f);
  },
  libraryList: () => ipcRenderer.invoke('library:list'),
  libraryThumb: (file) => ipcRenderer.invoke('library:thumb', file),
  libraryProgress: (file, seconds, duration) => ipcRenderer.invoke('library:progress', file, seconds, duration),
  libraryForget: (file) => ipcRenderer.invoke('library:forget', file),
  mcpInfo: () => ipcRenderer.invoke('mcp:info'),
  sfxList: () => ipcRenderer.invoke('sfx:list'),
  freezeFrame: (file, time) => ipcRenderer.invoke('media:freeze', file, time),
  saveVoice: (bytes) => ipcRenderer.invoke('voice:save', bytes),
  soundPreview: (project, from, len) => ipcRenderer.invoke('sound:preview', project, from, len),
  soundMeasure: (project) => ipcRenderer.invoke('sound:measure', project),
  soundEarshot: (project, len) => ipcRenderer.invoke('sound:earshot', project, len),
  earshotOk: () => ipcRenderer.invoke('sound:earshot-ok'),
  soundRecord: (bytes) => ipcRenderer.invoke('sound:record', bytes),
  paths: () => ipcRenderer.invoke('app:paths'),
  // Ligação (live link with the other computer) and updates from GitHub.
  collabGet: () => ipcRenderer.invoke('collab:get'),
  collabSet: (patch) => ipcRenderer.invoke('collab:set', patch),
  collabPickFolder: () => ipcRenderer.invoke('collab:pick-folder'),
  collabMakeFolder: () => ipcRenderer.invoke('collab:make-folder'),
  collabNewCode: () => ipcRenderer.invoke('collab:new-code'),
  collabGetCode: () => ipcRenderer.invoke('collab:get-code'),
  collabInvite: () => ipcRenderer.invoke('collab:invite'),
  collabUseLink: (link) => ipcRenderer.invoke('collab:use-link', link),
  onCollabOpen: (cb) => {
    const f = () => cb();
    ipcRenderer.on('collab:open', f);
    return () => ipcRenderer.removeListener('collab:open', f);
  },
  collabSetCode: (code) => ipcRenderer.invoke('collab:set-code', code),
  collabConnect: () => ipcRenderer.invoke('collab:connect'),
  collabDisconnect: () => ipcRenderer.invoke('collab:disconnect'),
  collabSend: (msg) => ipcRenderer.invoke('collab:send', msg),
  onCollabStatus: (cb) => {
    const f = (_e, s) => cb(s);
    ipcRenderer.on('collab:status', f);
    return () => ipcRenderer.removeListener('collab:status', f);
  },
  onCollabMessage: (cb) => {
    const f = (_e, m) => cb(m);
    ipcRenderer.on('collab:message', f);
    return () => ipcRenderer.removeListener('collab:message', f);
  },
  updateInfo: (opts) => ipcRenderer.invoke('update:info', opts),
  updateApply: () => ipcRenderer.invoke('update:apply'),
  onUpdateStep: (cb) => {
    const f = (_e, s) => cb(s);
    ipcRenderer.on('update:step', f);
    return () => ipcRenderer.removeListener('update:step', f);
  },
  relaunch: () => ipcRenderer.invoke('app:relaunch'),
  g1Ear: (on) => ipcRenderer.invoke('g1:ear', Boolean(on)),
  g1Hear: (bytes, mode) => ipcRenderer.invoke('g1:hear', bytes, mode),
  claudeStatus: (who) => ipcRenderer.invoke('claude:status', who),
  claudeSend: (projectKey, text, who) => ipcRenderer.invoke('claude:send', projectKey, text, who),
  claudeCancel: (who) => ipcRenderer.invoke('claude:cancel', who),
  claudeReset: (projectKey, who) => ipcRenderer.invoke('claude:reset', projectKey, who),
  onClaudeEvent: (cb) => {
    const f = (_e, ev) => cb(ev);
    ipcRenderer.on('claude:event', f);
    return () => ipcRenderer.removeListener('claude:event', f);
  },
  teamRun: (id, task) => ipcRenderer.invoke('team:run', id, task),
  teamStop: () => ipcRenderer.invoke('team:stop'),
  onTeamEvent: (cb) => {
    const f = (_e, ev) => cb(ev);
    ipcRenderer.on('team:event', f);
    return () => ipcRenderer.removeListener('team:event', f);
  },
  onMcpCall: (handler) => {
    const f = async (_e, { id, name, args, agent }) => {
      try {
        ipcRenderer.send('mcp:result', { id, ok: true, result: await handler(name, args, agent) });
      } catch (err) {
        ipcRenderer.send('mcp:result', { id, ok: false, error: String(err && err.message ? err.message : err) });
      }
    };
    ipcRenderer.on('mcp:call', f);
    return () => ipcRenderer.removeListener('mcp:call', f);
  },
});
