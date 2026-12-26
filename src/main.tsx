import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './v3.css';
import { App } from './App';
import { applyAccent, applyTlColors, savedAccent, savedGlass, setGlass, startV3Look } from './lib/accent';

startV3Look();
applyAccent(savedAccent());
applyTlColors();
setGlass(savedGlass(), false);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
