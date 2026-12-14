import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // 작은 글꼴 조각이 CSS 안에 base64로 들어가면 첫 화면을 막는 CSS가 커진다. 글꼴은 따로 받는다
    assetsInlineLimit: (filePath) => (/\.woff2?$/.test(filePath) ? false : undefined),
  },
  server: {
    port: 5173,
  },
});
