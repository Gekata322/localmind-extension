import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'LocalMind — Local AI Assistant',
    short_name: 'LocalMind',
    description:
      'Privacy-first local AI assistant that summarizes any page without sending data anywhere.',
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
        48: '/icon/48.png',
        128: '/icon/128.png',
      },
    },
    minimum_chrome_version: '116',
    content_security_policy: {
      // WASM-компиляция нужна резервному WebGPU-движку (WebLLM).
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'",
    },
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
