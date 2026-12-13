import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Guard against known benign internal assertion / popup race condition in @firebase/auth
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    const msg = event?.message || event?.error?.message || '';
    if (typeof msg === 'string' && (msg.includes('Pending promise was never set') || msg.includes('INTERNAL ASSERTION FAILED'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      console.warn('[Firebase Auth] Handled popup assertion race condition cleanly.');
      return true;
    }
  }, true);

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    const msg = typeof reason === 'string' ? reason : reason?.message || '';
    if (typeof msg === 'string' && (msg.includes('Pending promise was never set') || msg.includes('INTERNAL ASSERTION FAILED'))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      console.warn('[Firebase Auth] Handled unhandled rejection assertion race condition cleanly.');
    }
  }, true);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

