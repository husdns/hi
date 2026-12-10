import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';

// Block unintended pinch / double-tap zoom (iOS ignores user-scalable=no).
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
// Double-tap zoom is disabled by `touch-action: manipulation` (styles.css).
document.addEventListener('touchmove', (e) => { if ((e as TouchEvent).touches.length > 1) e.preventDefault(); }, { passive: false });

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
