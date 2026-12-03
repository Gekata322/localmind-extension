import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'LocalMind',
    short_name: 'LocalMind',
    description:
      'Privacy-first AI assistant that runs entirely in your browser. Summarize and explain any page - no servers, no tracking.',
    permissions: ['sidePanel', 'activeTab', 'scripting', 'unlimitedStorage'],
    icons: {
      16: '/icon/16.png',
      32: '/icon/32.png',
      48: '/icon/48.png',
      128: '/icon/128.png',
    },
    action: {
      default_title: 'Открыть LocalMind',
      default_icon: {
        16: '/icon/16.png',
        32: '/icon/32.png',
      },
    },
    content_security_policy: {
      // WASM-компиляция нужна резервному WebGPU-движку (WebLLM).
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
