import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/* 빌드 결과는 dist/index.html 한 개다.
   - 서버가 그 파일 하나만 정적 서빙한다 (server/server.js)
   - Capacitor 의 webDir 도 dist/ 를 그대로 쓴다 (앱은 file:// 로 뜨므로 base: './') */
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
  },
  plugins: [viteSingleFile()],
  server: { host: true, port: 5173 },
});
