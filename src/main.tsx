import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { App } from './App';
import { applyAccent, applyTlColors, savedAccent, savedGlass, setGlass } from './lib/accent';

applyAccent(savedAccent());
applyTlColors();
setGlass(savedGlass(), false);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
