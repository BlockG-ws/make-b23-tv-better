import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'Make B23 TV Better',
        namespace: 'make-b23-tv-better',
        version: '0.1.0',
        description: 'B 站体验优化',
        match: ['https://*.bilibili.com/*'],
        'run-at': 'document-start',
        grant: [
          'unsafeWindow',
          'GM_addStyle',
          'GM_notification',
          'GM_getValue',
          'GM_setValue',
          'GM_registerMenuCommand',
        ],
      },
    }),
  ],
});
