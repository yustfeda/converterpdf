import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for full offline capability
registerSW({
  immediate: true,
  onOfflineReady() {
    // App assets are cached for offline use
  },
});

createRoot(document.getElementById('root')!).render(<App />);
