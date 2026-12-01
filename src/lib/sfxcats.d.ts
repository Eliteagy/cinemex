export const SFX_CATS: Record<string, string>;
export const EARSHOT_CATS: Record<string, string>;
export function sfxCategory(x: { id?: string; category?: string; tags?: string[] }): string;
export function sfxPack(x: { id?: string }): 'earshot' | 'SFX Kit' | 'Cinemex';
