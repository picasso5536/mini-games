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
  /* host:true → 모든 인터페이스에 바인딩(폰에서 LAN 주소로 접속).
     strictPort → 포트가 점유돼 있으면 조용히 다른 포트로 옮기지 않고 실패한다.
     폰에 주소를 칠 때 포트가 매번 바뀌면 접속 실패로만 보인다. */
  server: { host: true, port: 5173, strictPort: true },
});
