import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { APP_NAME } from '@auction/shared';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    { name: 'app-name', transformIndexHtml: (html) => html.replace('%APP_NAME%', APP_NAME) },
  ],
  server: {
    port: 3000,
    strictPort: true,
    proxy: { '/api': { target: 'http://127.0.0.1:4000', ws: true } },
  },
});
