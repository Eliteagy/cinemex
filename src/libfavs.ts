// Favourites of the Efeitos and Música libraries (sound ids, music file paths), kept in the app's
// data folder (userData/biblioteca-favs.json) so they hold for every project.
import { create } from 'zustand';

interface Favs {
  sfx: string[];
  music: string[];
  loaded: boolean;
  load(): Promise<void>;
  toggle(kind: 'sfx' | 'music', id: string): void;
}

export const useFavs = create<Favs>((set, get) => ({
  sfx: [],
  music: [],
  loaded: false,
  async load() {
    if (get().loaded) return;
    const f = await window.ec.libFavs().catch(() => ({ sfx: [], music: [] }));
    set({ ...f, loaded: true });
  },
  toggle(kind, id) {
    const cur = get()[kind];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    set({ [kind]: next } as Pick<Favs, typeof kind>);
    const { sfx, music } = get();
    void window.ec.setLibFavs({ sfx, music }).catch(() => {});
  },
}));
