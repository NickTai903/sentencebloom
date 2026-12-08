import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import '@vp-tw/cjk-web-fonts-taipei-sans-tc/dist/Regular/Taipei-Sans-TC.css';
import '@vp-tw/cjk-web-fonts-taipei-sans-tc/dist/Bold/Taipei-Sans-TC.css';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(<App />);
