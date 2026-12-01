// Brand kit of the client on the Motion page (idea from open-design's design systems): pick a saved
// kit (colours, font, logo) for this project; new motions start in those colours and the AI uses them.
import { useEffect, useState } from 'react';
import { useEditor } from '../store';
import { mediaUrl } from '../lib/project';
import type { BrandKit } from '../types';

const st = useEditor.getState;
const EMPTY: BrandKit = { name: '', primary: '#D4AF37', secondary: '#0B0B0D', text: '#FFFFFF', font: 'Montserrat', logo: '' };

export function BrandBar({ onApply }: { onApply: (k: BrandKit) => void }) {
  const brand = useEditor((s) => s.project.brand);
  const [kits, setKits] = useState<Record<string, BrandKit>>({});
  const [edit, setEdit] = useState<{ id: string | null; kit: BrandKit } | null>(null);
  const load = () => void window.ec.listBrands().then(setKits);
  useEffect(load, []);
  const use = (k: BrandKit | undefined) => {
    st().commit((p) => {
      if (k) p.brand = { ...k };
      else delete p.brand;
    });
    if (k) onApply(k);
  };
  const currentId = Object.entries(kits).find(([, k]) => brand && k.name === brand.name)?.[0] ?? '';
  return (
    <div className="mo-brand">
      <label className="mo-field">
        <span>Kit de marca</span>
        <select value={currentId} onChange={(e) => use(kits[e.target.value])}>
          <option value="">— sem kit —</option>
          {Object.entries(kits).map(([id, k]) => (
            <option key={id} value={id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      {brand && (
        <div className="mo-swatches" title={`${brand.font}`}>
          {[brand.primary, brand.secondary, brand.text].map((c, i) => (
            <i key={i} style={{ background: c }} />
          ))}
          <span>{brand.font}</span>
          {brand.logo && <img src={mediaUrl(brand.logo)} alt="" />}
        </div>
      )}
      <div className="mo-row2">
        <button className="btn ghost small" onClick={() => setEdit({ id: null, kit: { ...EMPTY } })}>
          Novo kit
        </button>
        {currentId && (
          <button className="btn ghost small" onClick={() => setEdit({ id: currentId, kit: { ...kits[currentId]! } })}>
            Editar
          </button>
        )}
      </div>
      {edit && (
        <div className="mo-brand-edit">
          {(
            [
              ['name', 'Nome (cliente)', 'text'],
              ['primary', 'Cor principal', 'color'],
              ['secondary', 'Cor de fundo', 'color'],
              ['text', 'Cor do texto', 'color'],
              ['font', 'Fonte', 'text'],
            ] as const
          ).map(([k, label, type]) => (
            <label key={k} className="mo-field">
              <span>{label}</span>
              <input type={type} value={edit.kit[k] ?? ''} onChange={(e) => setEdit({ ...edit, kit: { ...edit.kit, [k]: type === 'color' ? e.target.value.toUpperCase() : e.target.value } })} />
            </label>
          ))}
          <label className="mo-field">
            <span>Logótipo</span>
            <button className="btn ghost small" onClick={() => void window.ec.pickBrandLogo().then((f) => f && setEdit({ ...edit, kit: { ...edit.kit, logo: f } }))}>
              {edit.kit.logo ? edit.kit.logo.split(/[\/]/).pop() : 'Escolher…'}
            </button>
          </label>
          <div className="mo-row2">
            <button
              className="btn primary small"
              disabled={!edit.kit.name.trim()}
              onClick={async () => {
                try {
                  const r = await window.ec.saveBrand(edit.id, edit.kit);
                  setEdit(null);
                  load();
                  use(r.kit);
                } catch (e) {
                  st().setStatus((e as Error).message);
                }
              }}
            >
              Guardar
            </button>
            {edit.id && (
              <button className="btn ghost small" onClick={() => void window.ec.deleteBrand(edit.id!).then(() => (setEdit(null), load(), use(undefined)))}>
                Apagar
              </button>
            )}
            <button className="btn ghost small" onClick={() => setEdit(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
