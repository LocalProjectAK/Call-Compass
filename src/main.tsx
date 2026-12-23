import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker for full offline precaching & seamless updates
registerSW({
  immediate: true,
  onRegisteredSW() {
    // Service worker active for offline app shell caching
  },
  onRegisterError() {
    // Graceful no-op in restricted browsing contexts
  },
});

createRoot(document.getElementById('root')!).render(<App />);
