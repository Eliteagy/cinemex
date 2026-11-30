// Clip thumbnails drawn as tiles, upright even for footage shot sideways (Cut page, timeline).
/**
 * Thumbnails of a clip, upright: footage shot sideways (orient 90/270) has a sideways thumbnail, so each
 * tile shows it turned like the picture (the viewer and the export turn the real frames).
 */
export function Tiles({ thumb, orient, h, w }: { thumb?: string | null; orient?: number; h: number; w: number }) {
  if (!thumb || h <= 0) return null;
  const side = orient === 90 || orient === 270;
  const tileW = side ? h * (9 / 16) : h * (16 / 9);
  const n = Math.max(1, Math.ceil(w / tileW));
  const rot = orient === 90 ? -90 : orient === 270 ? 90 : orient === 180 ? 180 : 0;
  return (
    <span className="cut-tiles" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="cut-tile" style={{ width: tileW, height: h }}>
          <img src={thumb} alt="" style={side ? { width: h, height: tileW, transform: `translate(-50%, -50%) rotate(${rot}deg)` } : { width: '100%', height: '100%', transform: rot ? `translate(-50%, -50%) rotate(${rot}deg)` : 'translate(-50%, -50%)' }} />
        </span>
      ))}
    </span>
  );
}

