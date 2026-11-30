// Small line icons (own drawings, 24x24 grid, 1.75 stroke).
const P: Record<string, string> = {
  cursor: 'M5 3l14 7.5-6 1.7-2.6 6.3z',
  trimTool: 'M4 4v16M20 4v16M8 12h8M10 9l-3 3 3 3M14 9l3 3-3 3',
  blade: 'M4 20 15 9M15 9l3-3a2.1 2.1 0 0 0-3-3l-3 3zM4 20l3.5-1M4 20l1-3.5',
  insert: 'M4 6h5v12H4zM15 6h5v12h-5zM12 4v16M10 9l2 2 2-2',
  overwrite: 'M3 6h18v12H3zM8 6v12M16 6v12M12 9v6',
  replace: 'M4 6h16v12H4zM9 10l-2 2 2 2M15 10l2 2-2 2M7 12h10',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  unlock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 6.8-1.2',
  flag: 'M6 21V4M6 4h11l-2.5 4L17 12H6',
  marker: 'M12 21s-6-6.3-6-11a6 6 0 0 1 12 0c0 4.7-6 11-6 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  posLock: 'M3 12h4M17 12h4M12 3v4M12 17v4M9 12a3 3 0 1 0 6 0 3 3 0 0 0-6 0z',
  fullExtent: 'M3 9V5h4M21 9V5h-4M3 15v4h4M21 15v4h-4M7 12h10',
  play: 'M7 5.5v13l11-6.5z',
  pause: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z',
  start: 'M6 5v14M18 6l-9 6 9 6z',
  end: 'M18 5v14M6 6l9 6-9 6z',
  split: 'M12 3v18M7 8l-3 4 3 4M17 8l3 4-3 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  text: 'M5 6h14M12 6v13M9 19h6',
  magnet: 'M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z',
  zoomIn: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M11 8v6M8 11h6',
  zoomOut: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4M8 11h6',
  import: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  export: 'M12 16V4M7 9l5-5 5 5M5 14v6h14v-6',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  eyeOff: 'M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.7M6.3 7.6A17 17 0 0 0 2 12s4 7 10 7a9.4 9.4 0 0 0 4.4-1.1',
  sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6',
  captions: 'M3 6h18v12H3zM7 11h4M7 14h7M14 11h3',
  scissors: 'M6 7a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 22a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8 6l12 12M8 18 20 6',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  plus: 'M12 5v14M5 12h14',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  send: 'M12 19V5M6 11l6-6 6 6',
  stop: 'M7 7h10v10H7z',
  close: 'M6 6l12 12M18 6 6 18',
  nodes: 'M3 5h6v5H3zM15 14h6v5h-6zM9 7.5h2a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2',
  color: 'M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8zM7.5 12.5h.01M9.5 8h.01M14.5 8h.01M17 11.5h.01',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V11M11 10.5V4.5a1.5 1.5 0 0 1 3 0V11M14 10.5V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-.7a6 6 0 0 1-4.6-2.2L3.6 15a1.6 1.6 0 0 1 2.3-2.2L8 15',
  ripple: 'M3 6h6v12H3zM13 6h8v12h-8zM9 12h4M11 10l2 2-2 2',
  roll: 'M3 6h8v12H3zM13 6h8v12h-8zM12 3v18M9 12h6M10 10l-2 2 2 2M14 10l2 2-2 2',
  slip: 'M3 7h18v10H3zM8 12h8M10 10l-2 2 2 2M14 10l2 2-2 2',
  slide: 'M2 7h5v10H2zM17 7h5v10h-5zM9 7h6v10H9zM12 3v2M10 4h4',
  freeze: 'M12 2v20M4.9 6l14.2 12M4.9 18 19.1 6M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  graph: 'M3 20h18M3 20V4M5 17c3 0 4-10 7-10s4 7 7 7',
  sticker: 'M4 4h16v9l-7 7H4zM13 20v-7h7M9 9h.01M15 9h.01M9 13a3 3 0 0 0 4 0',
  fx: 'M4 18 18 4M14 4h4v4M6 6h.01M5 12h.01M12 19h.01M18 14h.01',
  delLeft: 'M12 4v16M8 9l-3 3 3 3M5 12h4M15 7l5 10M20 7l-5 10',
  delRight: 'M12 4v16M16 9l3 3-3 3M19 12h-4M4 7l5 10M9 7l-5 10',
};

export function Icon({ name, className = 'icon' }: { name: keyof typeof P | string; className?: string }) {
  const d = P[name] ?? '';
  const filled = name === 'play' || name === 'pause' || name === 'start' || name === 'end' || name === 'stop';
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'} stroke={filled ? 'none' : 'currentColor'} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
