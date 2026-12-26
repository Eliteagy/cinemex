// Keyboard shortcuts: one list of actions, each with its keys. The keys are the user's to change
// (Atalhos, in the bottom bar) and are kept on this computer; an action with no saved keys uses its
// defaults. A combination is written "mod+shift+z": mod is Ctrl (Windows) or ⌘ (Mac).
import { create } from 'zustand';
import { useEditor } from './store';
import type { Page } from './store';
import { exportVideo, importDialog, openProject, saveProject } from './actions';
import { openNodePicker } from './components/Fusion';
import type { EditMode } from './lib/edit.js';
import { end } from './lib/project';
import { useTl } from './tlstyle';
import { nextEdit, prevEdit, stepKey, type TlStyle } from './lib/tlstyles.js';
import { propAt } from './lib/anim.js';
import type { KeyProp } from './types';

type S = ReturnType<typeof useEditor.getState>;
export interface KeyAction {
  id: string;
  label: string;
  group: 'Projeto' | 'Reprodução' | 'Timeline' | 'Edição' | 'Vista' | 'Fusion';
  keys: string[];
  /** Only on these pages (the same key can do something else on another page). */
  pages?: Page[];
  /** Only in these timeline styles (After Effects, DaVinci, Premiere, CapCut). */
  styles?: TlStyle[];
  /** Default keys of a timeline style when they differ from `keys` (DaVinci's). [] = no key in that style. */
  skeys?: Partial<Record<TlStyle, string[]>>;
  run(s: S): void;
}

// Shift+1..6 kept as before; the Cut and Sound pages came later (Shift+7, Shift+8).
const PAGE_IDS: Page[] = ['media', 'edit', 'fusion', 'color', 'captions', 'deliver', 'cut', 'sound', 'motion'];
const PAGE_NAMES: Record<Page, string> = { media: 'Média', edit: 'Editar', fusion: 'Fusion', color: 'Cor', captions: 'Legendas', deliver: 'Entregar', cut: 'Cut', sound: 'Som', motion: 'Motion', library: 'Biblioteca', openmontage: 'OpenMontage' };
const fps = (s: S) => s.project.canvas.fps || 30;
const findFlag = (s: S) => s.project.tracks.flatMap((t) => t.clips).find((c) => c.id === s.selected)?.flag;
/** Edits from the Média panel: the error (no source, locked track...) goes to the status line. */
function tryEdit(s: S, mode: EditMode) {
  try {
    s.editToTimeline(mode);
  } catch (e) {
    s.setStatus((e as Error).message);
  }
}
/** X: In and Out around the selected clip (or the clip under the playhead on the first video track). */
function markClip(s: S) {
  const all = s.project.tracks.flatMap((t) => (t.locked ? [] : t.clips.map((c) => ({ c, t }))));
  const f = all.find((x) => x.c.id === s.selected) ?? all.find((x) => x.t.kind === 'video' && s.playhead >= x.c.start && s.playhead < end(x.c));
  if (!f) return;
  s.setMark('in', f.c.start);
  s.setMark('out', end(f.c));
}

const tl = () => useTl.getState();
const allClips = (s: S) => s.project.tracks.flatMap((t) => t.clips);
const selClip = (s: S) => allClips(s).find((c) => c.id === s.selected);
/** The clip the key is about: the selected one, else the top video clip under the playhead. */
function targetClip(s: S) {
  const c = selClip(s);
  if (c) return c;
  const video = s.project.tracks.filter((t) => t.kind === 'video' && !t.locked).reverse();
  for (const t of video) {
    const u = t.clips.find((x) => s.playhead >= x.start && s.playhead < end(x));
    if (u) return u;
  }
  return null;
}
function safe(s: S, fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    s.setStatus((e as Error).message);
  }
}
/** CapCut: after an edit the main track closes its gaps (when the magnet is on). */
export function afterEdit() {
  if (tl().style === 'capcut' && tl().magnetic) useEditor.getState().magnetize();
}
/** After Effects Alt+P/S/R/T: keyframe of the property at the playhead with its current value. */
const AE_PROPS: Record<string, [KeyProp, number][]> = {
  position: [['px', 0], ['py', 0]],
  scale: [['scale', 1]],
  rotation: [['rotate', 0]],
  opacity: [['opacity', 1]],
};
function aeKey(s: S, which: keyof typeof AE_PROPS) {
  const c = targetClip(s);
  if (!c) return s.setStatus('Escolhe uma layer');
  const local = s.playhead - c.start;
  safe(s, () => {
    for (const [prop, def] of AE_PROPS[which]!) useEditor.getState().setKeyframe(c.id, prop, s.playhead, propAt(c, prop, local, def));
    tl().toggleAeOpen(c.id, true);
  });
}
/** F9 and friends: interpolation of the selected keyframes (else every keyframe of the layer at the playhead). */
function aeEase(s: S, ease: 'easy' | 'easy_in' | 'easy_out') {
  const sel = tl().kfSel;
  safe(s, () => {
    const st = useEditor.getState;
    if (sel.length) {
      for (const k of sel) {
        const c = allClips(st()).find((x) => x.id === k.clipId);
        if (c) st().setKeyframeEase(c.id, k.prop, c.start + k.t, ease);
      }
      return;
    }
    const c = targetClip(s);
    if (!c) return s.setStatus('Escolhe keyframes ou uma layer');
    s.setKeyframeEase(c.id, null, s.playhead, ease);
  });
}
/** After Effects Delete with keyframes chosen: those keyframes go (the layer stays). */
function deleteKeys(s: S) {
  const sel = tl().kfSel;
  safe(s, () => {
    for (const k of sel) {
      const c = allClips(useEditor.getState()).find((x) => x.id === k.clipId);
      if (c) useEditor.getState().removeKeyframe(c.id, k.prop, k.t);
    }
  });
  tl().setKfSel([]);
}
/** Premiere Ctrl+K with nothing chosen: cuts only the targeted tracks (the blue V1 / A1 buttons). */
function splitTargets(s: S) {
  const off = tl().untargeted;
  const ids = s.project.tracks.filter((t) => !t.locked && !off[t.id]).flatMap((t) => t.clips.filter((c) => s.playhead > c.start + 0.05 && s.playhead < end(c) - 0.05).map((c) => c.id));
  safe(s, () => {
    for (const id of ids) useEditor.getState().splitAt(s.playhead, id);
  });
}
function aeShow(which: 'position' | 'scale' | 'rotation' | 'opacity' | 'keyed', s: S) {
  const t = tl();
  t.setAeShow(t.aeShow === which ? 'all' : which);
  const c = selClip(s);
  if (c) t.toggleAeOpen(c.id, true);
}

/** Actions are tried in this order: a page-specific one comes before a general one with the same keys. */
export const ACTIONS: KeyAction[] = [
  // ---- DaVinci and Premiere: edit points
  { id: 'prevEdit', label: 'Ir para o corte anterior', group: 'Reprodução', keys: ['arrowup'], styles: ['davinci', 'premiere'], run: (s) => s.seek(prevEdit(s.project, s.playhead)) },
  { id: 'nextEdit', label: 'Ir para o corte seguinte', group: 'Reprodução', keys: ['arrowdown'], styles: ['davinci', 'premiere'], run: (s) => { const t = nextEdit(s.project, s.playhead); if (t !== null) s.seek(t); } },
  // ---- Premiere
  { id: 'pr.ripple', label: 'Ferramenta Ripple Edit', group: 'Edição', keys: ['b'], styles: ['premiere'], run: (s) => (s.setTool('trim'), tl().setTrimMode('ripple')) },
  { id: 'pr.roll', label: 'Ferramenta Rolling Edit', group: 'Edição', keys: ['n'], styles: ['premiere'], run: (s) => (s.setTool('trim'), tl().setTrimMode('roll')) },
  { id: 'pr.slip', label: 'Ferramenta Slip', group: 'Edição', keys: ['y'], styles: ['premiere'], run: (s) => (s.setTool('trim'), tl().setTrimMode('slip')) },
  { id: 'pr.slide', label: 'Ferramenta Slide', group: 'Edição', keys: ['u'], styles: ['premiere'], run: (s) => (s.setTool('trim'), tl().setTrimMode('slide')) },
  { id: 'pr.hand', label: 'Ferramenta Mão (deslizar a timeline)', group: 'Edição', keys: ['h'], styles: ['premiere'], run: (s) => (s.setTool('select'), tl().setExtraTool('hand')) },
  { id: 'pr.type', label: 'Ferramenta Texto (clica na timeline)', group: 'Edição', keys: ['t'], styles: ['premiere'], run: (s) => (s.setTool('select'), tl().setExtraTool('type')) },
  { id: 'pr.rippleTrimPrev', label: 'Ripple trim do corte anterior até à cabeça de leitura', group: 'Edição', keys: ['q'], styles: ['premiere'], run: (s) => safe(s, () => s.rippleToPlayhead('prev')) },
  { id: 'pr.rippleTrimNext', label: 'Ripple trim da cabeça de leitura até ao corte seguinte', group: 'Edição', keys: ['w'], styles: ['premiere'], run: (s) => safe(s, () => s.rippleToPlayhead('next')) },
  { id: 'pr.transition', label: 'Transição por defeito (dissolve) no corte', group: 'Edição', keys: ['mod+d'], styles: ['premiere', 'davinci'], skeys: { davinci: ['mod+t'] }, run: (s) => { const c = targetClip(s); if (c) safe(s, () => s.dissolveWithPrevious(c.id)); } },
  // ---- CapCut
  { id: 'cc.delete', label: 'Apagar (a faixa principal fecha o espaço)', group: 'Timeline', keys: ['delete', 'backspace'], styles: ['capcut'], run: (s) => { if (s.selected) safe(s, () => (s.deleteClip(s.selected!, false), afterEdit())); } },
  { id: 'cc.deleteLeft', label: 'Apagar à esquerda da cabeça de leitura', group: 'Timeline', keys: ['q'], styles: ['capcut'], run: (s) => { const c = targetClip(s); if (c) safe(s, () => (s.trimSide(c.id, 'left', s.playhead), afterEdit())); } },
  { id: 'cc.deleteRight', label: 'Apagar à direita da cabeça de leitura', group: 'Timeline', keys: ['w'], styles: ['capcut'], run: (s) => { const c = targetClip(s); if (c) safe(s, () => (s.trimSide(c.id, 'right', s.playhead), afterEdit())); } },
  { id: 'cc.magnetic', label: 'Faixa principal magnética (sem buracos)', group: 'Timeline', keys: ['n'], styles: ['capcut'], run: (s) => { const on = !tl().magnetic; tl().setMagnetic(on); s.setStatus(on ? 'Magnético: a faixa principal fecha os buracos' : 'Magnético desligado'); if (on) afterEdit(); } },
  { id: 'cc.fit', label: 'Ver a timeline toda', group: 'Vista', keys: ['shift+z'], styles: ['capcut', 'ae'], skeys: { ae: ['shift+/'] }, run: () => window.dispatchEvent(new CustomEvent('cinemex:zoomfit')) },
  { id: 'cc.duplicate', label: 'Duplicar', group: 'Timeline', keys: ['mod+d'], styles: ['capcut', 'ae'], run: (s) => { if (s.selected) safe(s, () => (s.duplicateLayer(s.selected!), afterEdit())); } },
  // ---- After Effects
  { id: 'ae.showP', label: 'Mostrar só Posição', group: 'Vista', keys: ['p'], styles: ['ae'], run: (s) => aeShow('position', s) },
  { id: 'ae.showS', label: 'Mostrar só Escala', group: 'Vista', keys: ['s'], styles: ['ae'], run: (s) => aeShow('scale', s) },
  { id: 'ae.showR', label: 'Mostrar só Rotação', group: 'Vista', keys: ['r'], styles: ['ae'], run: (s) => aeShow('rotation', s) },
  { id: 'ae.showT', label: 'Mostrar só Opacidade', group: 'Vista', keys: ['t'], styles: ['ae'], run: (s) => aeShow('opacity', s) },
  { id: 'ae.showU', label: 'Mostrar só o que tem keyframes', group: 'Vista', keys: ['u'], styles: ['ae'], run: (s) => aeShow('keyed', s) },
  { id: 'ae.keyP', label: 'Keyframe de Posição', group: 'Edição', keys: ['alt+p'], styles: ['ae'], run: (s) => aeKey(s, 'position') },
  { id: 'ae.keyS', label: 'Keyframe de Escala', group: 'Edição', keys: ['alt+s'], styles: ['ae'], run: (s) => aeKey(s, 'scale') },
  { id: 'ae.keyR', label: 'Keyframe de Rotação', group: 'Edição', keys: ['alt+r'], styles: ['ae'], run: (s) => aeKey(s, 'rotation') },
  { id: 'ae.keyT', label: 'Keyframe de Opacidade', group: 'Edição', keys: ['alt+t'], styles: ['ae'], run: (s) => aeKey(s, 'opacity') },
  { id: 'ae.easyEase', label: 'Easy Ease', group: 'Edição', keys: ['f9'], styles: ['ae'], run: (s) => aeEase(s, 'easy') },
  { id: 'ae.easeIn', label: 'Easy Ease In', group: 'Edição', keys: ['shift+f9'], styles: ['ae'], run: (s) => aeEase(s, 'easy_in') },
  { id: 'ae.easeOut', label: 'Easy Ease Out', group: 'Edição', keys: ['mod+shift+f9'], styles: ['ae'], run: (s) => aeEase(s, 'easy_out') },
  { id: 'ae.trimIn', label: 'Aparar o início da layer na cabeça de leitura', group: 'Edição', keys: ['alt+['], styles: ['ae'], run: (s) => { const c = selClip(s); if (c) safe(s, () => s.trimSide(c.id, 'left', s.playhead)); } },
  { id: 'ae.trimOut', label: 'Aparar o fim da layer na cabeça de leitura', group: 'Edição', keys: ['alt+]'], styles: ['ae'], run: (s) => { const c = selClip(s); if (c) safe(s, () => s.trimSide(c.id, 'right', s.playhead)); } },
  { id: 'ae.moveIn', label: 'Mover o início da layer para a cabeça de leitura', group: 'Edição', keys: ['['], styles: ['ae'], run: (s) => { const c = selClip(s); if (c) safe(s, () => s.moveClip(c.id, s.playhead)); } },
  { id: 'ae.moveOut', label: 'Mover o fim da layer para a cabeça de leitura', group: 'Edição', keys: [']'], styles: ['ae'], run: (s) => { const c = selClip(s); if (c) safe(s, () => s.moveClip(c.id, Math.max(0, s.playhead - (end(c) - c.start)))); } },
  { id: 'ae.forward', label: 'Layer para a frente', group: 'Edição', keys: ['mod+]'], styles: ['ae'], run: (s) => { if (s.selected) safe(s, () => s.moveLayer(s.selected!, 'up')); } },
  { id: 'ae.backward', label: 'Layer para trás', group: 'Edição', keys: ['mod+['], styles: ['ae'], run: (s) => { if (s.selected) safe(s, () => s.moveLayer(s.selected!, 'down')); } },
  { id: 'ae.prevKey', label: 'Keyframe anterior', group: 'Reprodução', keys: ['j'], styles: ['ae'], run: (s) => { const c = selClip(s); const t = stepKey(c ? [c] : allClips(s), s.playhead, -1); if (t !== null) s.seek(t); } },
  { id: 'ae.nextKey', label: 'Keyframe seguinte', group: 'Reprodução', keys: ['k'], styles: ['ae'], run: (s) => { const c = selClip(s); const t = stepKey(c ? [c] : allClips(s), s.playhead, 1); if (t !== null) s.seek(t); } },
  { id: 'ae.layerIn', label: 'Ir para o início da layer', group: 'Reprodução', keys: ['i'], styles: ['ae'], run: (s) => { const c = selClip(s); if (c) s.seek(c.start); } },
  { id: 'ae.layerOut', label: 'Ir para o fim da layer', group: 'Reprodução', keys: ['o'], styles: ['ae'], run: (s) => { const c = selClip(s); if (c) s.seek(end(c) - 1 / fps(s)); } },
  { id: 'ae.graph', label: 'Editor de gráficos', group: 'Vista', keys: ['shift+f3'], styles: ['ae'], run: () => tl().setGraph(!tl().graph) },
  { id: 'ae.newText', label: 'Nova layer de texto', group: 'Timeline', keys: ['mod+alt+shift+t'], styles: ['ae'], run: (s) => void s.addText('Texto', s.playhead, 3, 'title') },
  { id: 'fusion.picker', label: 'Procurar nó', group: 'Fusion', keys: ['shift+space'], pages: ['fusion'], run: () => openNodePicker() },
  { id: 'settings', label: 'Abrir as Definições', group: 'Vista', keys: ['mod+,'], run: () => window.dispatchEvent(new CustomEvent('cinemex:settings')) },
  { id: 'layoutLeft', label: 'Editar: visor grande à esquerda', group: 'Vista', keys: ['alt+1'], pages: ['edit'], run: () => window.dispatchEvent(new CustomEvent('cinemex:layout', { detail: 'esquerda' })) },
  { id: 'layoutRight', label: 'Editar: visor grande à direita', group: 'Vista', keys: ['alt+2'], pages: ['edit'], run: () => window.dispatchEvent(new CustomEvent('cinemex:layout', { detail: 'direita' })) },
  { id: 'layoutTop', label: 'Editar: visor em cima', group: 'Vista', keys: ['alt+3'], pages: ['edit'], run: () => window.dispatchEvent(new CustomEvent('cinemex:layout', { detail: 'cima' })) },
  { id: 'layoutStudio', label: 'Editar: Estúdio (média, visor e ajustes)', group: 'Vista', keys: ['alt+4'], pages: ['edit'], run: () => window.dispatchEvent(new CustomEvent('cinemex:layout', { detail: 'estudio' })) },
  { id: 'addVideoTrack', label: 'Nova pista de vídeo', group: 'Timeline', keys: ['mod+shift+v'], run: (s) => void s.addTrack('video') },
  { id: 'addAudioTrack', label: 'Nova pista de áudio', group: 'Timeline', keys: ['mod+shift+a'], run: (s) => void s.addTrack('audio') },
  { id: 'undo', label: 'Desfazer', group: 'Projeto', keys: ['mod+z'], run: (s) => s.undo() },
  { id: 'redo', label: 'Refazer', group: 'Projeto', keys: ['mod+shift+z', 'mod+y'], run: (s) => s.redo() },
  { id: 'save', label: 'Guardar projeto', group: 'Projeto', keys: ['mod+s'], run: () => void saveProject() },
  { id: 'open', label: 'Abrir projeto', group: 'Projeto', keys: ['mod+o'], run: () => void openProject() },
  { id: 'import', label: 'Importar ficheiros', group: 'Projeto', keys: ['mod+i'], run: () => void importDialog() },
  { id: 'export', label: 'Exportar vídeo', group: 'Projeto', keys: ['mod+e'], run: () => void exportVideo().catch(() => {}) },
  { id: 'play', label: 'Reproduzir / parar', group: 'Reprodução', keys: ['space', 'shift+space'], run: (s) => s.setPlaying(!s.playing) },
  { id: 'start', label: 'Ir para o início', group: 'Reprodução', keys: ['home'], run: (s) => s.seek(0) },
  { id: 'end', label: 'Ir para o fim', group: 'Reprodução', keys: ['end'], run: (s) => s.seek(1e9) },
  { id: 'prevFrame', label: 'Frame anterior', group: 'Reprodução', keys: ['arrowleft'], skeys: { ae: ['pageup', 'mod+arrowleft'] }, run: (s) => s.seek(s.playhead - 1 / fps(s)) },
  { id: 'nextFrame', label: 'Frame seguinte', group: 'Reprodução', keys: ['arrowright'], skeys: { ae: ['pagedown', 'mod+arrowright'] }, run: (s) => s.seek(s.playhead + 1 / fps(s)) },
  { id: 'prevSecond', label: 'Recuar 1 segundo', group: 'Reprodução', keys: ['shift+arrowleft'], run: (s) => s.seek(s.playhead - 1) },
  { id: 'nextSecond', label: 'Avançar 1 segundo', group: 'Reprodução', keys: ['shift+arrowright'], run: (s) => s.seek(s.playhead + 1) },
  { id: 'split', label: 'Cortar na cabeça de leitura', group: 'Timeline', keys: ['s', 'c'], skeys: { premiere: ['mod+k'], ae: ['mod+shift+d'], capcut: ['mod+b'] }, run: (s) => (tl().style === 'premiere' && !s.selected ? splitTargets(s) : void s.splitAt(s.playhead, s.selected)) },
  { id: 'delete', label: 'Apagar o clip', group: 'Timeline', keys: ['delete', 'backspace'], skeys: { capcut: [] }, run: (s) => (tl().style === 'ae' && tl().kfSel.length ? deleteKeys(s) : s.selected && s.deleteClip(s.selected, false)) },
  { id: 'rippleDelete', label: 'Apagar e fechar o espaço (com In e Out: apaga esse troço)', group: 'Timeline', keys: ['shift+delete', 'shift+backspace'], skeys: { ae: [] }, run: (s) => (s.markIn !== null && s.markOut !== null ? void s.rippleDeleteMarked() : s.selected && s.deleteClip(s.selected, true)) },
  { id: 'addText', label: 'Acrescentar texto', group: 'Timeline', keys: ['mod+t'], run: (s) => void s.addText('Texto', s.playhead, 3, 'title') },
  { id: 'tool.select', label: 'Ferramenta Seleção', group: 'Edição', keys: ['a'], skeys: { premiere: ['v'], ae: ['v'] }, run: (s) => s.setTool('select') },
  { id: 'tool.trim', label: 'Ferramenta Trim (ripple, roll, slip, slide)', group: 'Edição', keys: ['t'], skeys: { premiere: [], ae: [], capcut: [] }, run: (s) => s.setTool('trim') },
  { id: 'tool.blade', label: 'Ferramenta Blade (cortar com clique)', group: 'Edição', keys: ['b'], skeys: { premiere: ['c'], ae: [] }, run: (s) => s.setTool('blade') },
  { id: 'bladePlayhead', label: 'Cortar todas as pistas na cabeça de leitura', group: 'Edição', keys: ['mod+b'], skeys: { premiere: ['mod+shift+k'], ae: [], capcut: [] }, run: (s) => void s.splitAt(s.playhead, null) },
  { id: 'markIn', label: 'Marcar In', group: 'Edição', keys: ['i'], skeys: { ae: ['b'], capcut: [] }, run: (s) => s.setMark('in', s.playhead) },
  { id: 'markOut', label: 'Marcar Out', group: 'Edição', keys: ['o'], skeys: { ae: ['n'], capcut: [] }, run: (s) => s.setMark('out', s.playhead) },
  { id: 'clearIn', label: 'Limpar In', group: 'Edição', keys: ['alt+i'], run: (s) => s.setMark('in', null) },
  { id: 'clearOut', label: 'Limpar Out', group: 'Edição', keys: ['alt+o'], run: (s) => s.setMark('out', null) },
  { id: 'clearMarks', label: 'Limpar In e Out', group: 'Edição', keys: ['alt+x'], run: (s) => (s.setMark('in', null), s.setMark('out', null)) },
  { id: 'markClip', label: 'Marcar In e Out à volta do clip', group: 'Edição', keys: ['x'], skeys: { ae: [], capcut: [] }, run: (s) => markClip(s) },
  { id: 'edit.insert', label: 'Insert (empurra o resto)', group: 'Edição', keys: ['f9'], skeys: { premiere: [','], ae: [], capcut: [] }, run: (s) => tryEdit(s, 'insert') },
  { id: 'edit.overwrite', label: 'Overwrite (por cima)', group: 'Edição', keys: ['f10'], skeys: { premiere: ['.'], ae: [], capcut: [] }, run: (s) => tryEdit(s, 'overwrite') },
  { id: 'edit.replace', label: 'Replace (troca o clip)', group: 'Edição', keys: ['f11'], skeys: { premiere: [], ae: [], capcut: [] }, run: (s) => tryEdit(s, 'replace') },
  { id: 'edit.fit', label: 'Fit to fill (encaixa entre In e Out)', group: 'Edição', keys: ['shift+f11'], skeys: { premiere: [], ae: [], capcut: [] }, run: (s) => tryEdit(s, 'fit') },
  { id: 'edit.top', label: 'Place on top (pista de cima)', group: 'Edição', keys: ['f12'], skeys: { premiere: [], ae: [], capcut: [] }, run: (s) => tryEdit(s, 'top') },
  { id: 'edit.append', label: 'Append (no fim)', group: 'Edição', keys: ['shift+f12'], skeys: { premiere: [], ae: [], capcut: [] }, run: (s) => tryEdit(s, 'append') },
  { id: 'flag', label: 'Pôr / tirar flag no clip', group: 'Edição', keys: ['g'], skeys: { premiere: [], ae: [], capcut: [] }, run: (s) => s.selected && s.setFlag(s.selected, findFlag(s) ? null : '#f2c14e') },
  { id: 'shuttle.back', label: 'J: para trás (mais vezes = mais rápido)', group: 'Reprodução', keys: ['j'], skeys: { ae: [], capcut: [] }, run: (s) => s.setShuttle(s.shuttle >= 0 ? -1 : s.shuttle * 2) },
  { id: 'shuttle.stop', label: 'K: parar', group: 'Reprodução', keys: ['k'], skeys: { ae: [], capcut: [] }, run: (s) => s.setShuttle(0) },
  { id: 'shuttle.fwd', label: 'L: para a frente (mais vezes = mais rápido)', group: 'Reprodução', keys: ['l'], skeys: { ae: [], capcut: [] }, run: (s) => s.setShuttle(s.shuttle <= 0 ? 1 : s.shuttle * 2) },
  { id: 'marker', label: 'Acrescentar marcador', group: 'Timeline', keys: ['m'], skeys: { ae: ['*', 'shift+8'] }, run: (s) => void s.addMarker(s.playhead) },
  { id: 'deselect', label: 'Tirar a seleção', group: 'Timeline', keys: ['escape'], skeys: { ae: ['escape', 'f2'] }, run: (s) => s.select(null) },
  { id: 'snap', label: 'Ligar / desligar o íman', group: 'Timeline', keys: ['n'], skeys: { premiere: ['s'], ae: ['mod+shift+;'], capcut: ['s'] }, run: (s) => s.setSnap(!s.snap) },
  { id: 'linked', label: 'Ligar / desligar imagem e som', group: 'Timeline', keys: ['mod+shift+l'], skeys: { premiere: ['mod+l'] }, run: (s) => s.setLinked(!s.linked) },
  { id: 'zoomIn', label: 'Aproximar a timeline', group: 'Vista', keys: ['+', 'shift++', '=', 'shift+='], skeys: { capcut: ['mod+=', 'mod+shift+=', 'mod++'] }, run: (s) => s.setZoom(s.zoom * 1.4) },
  { id: 'zoomOut', label: 'Afastar a timeline', group: 'Vista', keys: ['-'], skeys: { capcut: ['mod+-'] }, run: (s) => s.setZoom(s.zoom / 1.4) },
  ...PAGE_IDS.map((p, i): KeyAction => ({ id: `page.${p}`, label: `Página ${PAGE_NAMES[p]}`, group: 'Vista', keys: [`shift+${i + 1}`], run: (s) => s.setPage(p) })),
  { id: 'shortcuts', label: 'Abrir os atalhos de teclado', group: 'Vista', keys: ['mod+alt+k'], run: () => useKeys.getState().setOpen(true) },
];

/** The user's keys are kept per timeline style (DaVinci's under the old name). */
const storeOf = (st: TlStyle) => (st === 'davinci' ? 'cinemex.keys.v1' : `cinemex.keys.v1.${st}`);
const style = () => useTl.getState().style;
/** The action works in the current timeline style. */
export const isActive = (a: KeyAction, st: TlStyle = style()) => !a.styles || a.styles.includes(st);
/** The style's default keys of an action. */
export const defaultKeys = (a: KeyAction, st: TlStyle = style()) => a.skeys?.[st] ?? a.keys;
function load(st: TlStyle = style()): Record<string, string[]> {
  try {
    const v = JSON.parse(localStorage.getItem(storeOf(st)) ?? '{}');
    return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, x]) => ACTIONS.some((a) => a.id === k) && Array.isArray(x) && x.every((y) => typeof y === 'string'))) as Record<string, string[]> : {};
  } catch {
    return {};
  }
}
function save(custom: Record<string, string[]>) {
  try {
    localStorage.setItem(storeOf(style()), JSON.stringify(custom));
  } catch {
    /* storage not available: the keys last until the app closes */
  }
}

export const useKeys = create<{
  /** Only what the user changed: action id -> its keys (an empty list = no key). */
  custom: Record<string, string[]>;
  open: boolean;
  setOpen(v: boolean): void;
  /** Gives the combination to this action only: any other action that had it loses it. */
  assign(id: string, combo: string): void;
  clear(id: string): void;
  reset(id?: string): void;
}>((set, get) => ({
  custom: load(),
  open: false,
  setOpen: (open) => set({ open }),
  assign(id, combo) {
    const custom = { ...get().custom };
    const mine = ACTIONS.find((a) => a.id === id);
    for (const a of ACTIONS) {
      if (a.id === id || !isActive(a)) continue;
      // The same keys may stay on an action of another page (Shift+Espaço: nós no Fusion, reproduzir no resto).
      const apart = a.pages && mine?.pages ? !a.pages.some((p) => mine.pages!.includes(p)) : Boolean(a.pages) !== Boolean(mine?.pages);
      if (!apart && keysOf(a, custom).includes(combo)) custom[a.id] = keysOf(a, custom).filter((k) => k !== combo);
    }
    custom[id] = [combo];
    save(custom);
    set({ custom });
  },
  clear(id) {
    const custom = { ...get().custom, [id]: [] };
    save(custom);
    set({ custom });
  },
  reset(id) {
    const custom = id ? { ...get().custom } : {};
    if (id) delete custom[id];
    save(custom);
    set({ custom });
  },
}));

export const keysOf = (a: KeyAction, custom = useKeys.getState().custom) => custom[a.id] ?? defaultKeys(a);

// Another timeline style: its own keys (the ones the user changed for that style).
useTl.subscribe((st, prev) => {
  if (st.style !== prev.style) useKeys.setState({ custom: load(st.style) });
});

/** The combination of a key press ("mod+shift+z"), or '' for a modifier on its own. */
export function comboOf(e: KeyboardEvent): string {
  let k = /^Digit\d$/.test(e.code) ? e.code.slice(5) : /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : e.key === ' ' ? 'space' : e.key.toLowerCase();
  if (k === 'control' || k === 'meta' || k === 'shift' || k === 'alt' || k === 'dead' || k === 'capslock') return '';
  if (k === 'spacebar') k = 'space';
  return [e.ctrlKey || e.metaKey ? 'mod' : '', e.altKey ? 'alt' : '', e.shiftKey ? 'shift' : '', k].filter(Boolean).join('+');
}

const MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
const NAMES: Record<string, string> = { mod: MAC ? '⌘' : 'Ctrl', alt: MAC ? '⌥' : 'Alt', shift: MAC ? '⇧' : 'Shift', space: 'Espaço', arrowleft: '←', arrowright: '→', arrowup: '↑', arrowdown: '↓', escape: 'Esc', delete: 'Delete', backspace: '⌫', enter: 'Enter', home: 'Home', end: 'End', tab: 'Tab' };
/** A combination as shown to the user: "⌘ ⇧ Z", "Ctrl + Shift + Z". */
export function comboLabel(combo: string) {
  // The key itself can be "+": split on the + between parts only.
  const parts = combo.endsWith('++') ? [...combo.slice(0, -2).split('+'), '+'] : combo === '+' ? ['+'] : combo.split('+');
  return parts.map((p) => NAMES[p] ?? (p.length === 1 ? p.toUpperCase() : p[0]!.toUpperCase() + p.slice(1))).join(MAC ? ' ' : ' + ');
}

/** Runs the action of a key press. Returns true when one ran. */
export function handleKey(e: KeyboardEvent): boolean {
  const combo = comboOf(e);
  if (!combo) return false;
  const s = useEditor.getState();
  const custom = useKeys.getState().custom;
  const a = ACTIONS.find((x) => isActive(x) && (!x.pages || x.pages.includes(s.page)) && keysOf(x, custom).includes(combo));
  if (!a) return false;
  a.run(s);
  return true;
}
