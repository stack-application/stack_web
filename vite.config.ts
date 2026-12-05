import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { copyFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * GitHub Pages 는 응답 헤더를 설정할 수 없으므로, 배포 빌드에만 CSP 를 <meta> 로 주입한다.
 * (개발 서버는 HMR 이 인라인 스크립트/스타일을 쓰므로 제외)
 */
function securityMeta(supabaseUrl: string): Plugin {
  const api = new URL(supabaseUrl);
  const https = api.origin;
  const wss = `wss://${api.host}`;
  const csp = [
    `default-src 'self'`,
    `script-src 'self'`,
    // React/motion 의 style 속성과 일부 라이브러리의 <style> 주입 허용 (스크립트 실행은 불가)
    `style-src 'self' 'unsafe-inline'`,
    `img-src 'self' data: blob: ${https} https://*.googleusercontent.com`,
    `media-src 'self' blob: ${https}`,
    `font-src 'self'`,
    `connect-src 'self' ${https} ${wss}`,
    `worker-src 'self' blob:`,
    `frame-src 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `upgrade-insecure-requests`,
  ].join('; ');

  return {
    name: 'stack:security-meta',
    apply: 'build',
    // charset 바로 뒤, 어떤 스크립트보다도 앞에 위치시킨다
    transformIndexHtml: (html) => html.replace('<!--csp-->', `<meta http-equiv="Content-Security-Policy" content="${csp.replaceAll('"', '&quot;')}" />`),
  };
}

/** GitHub Pages SPA: 모르는 경로로 들어와도 앱이 뜨도록 index.html 을 404.html 로 복사 */
function spaFallback(): Plugin {
  let outDir = 'dist';
  return {
    name: 'stack:spa-fallback',
    apply: 'build',
    configResolved: (c) => void (outDir = c.build.outDir),
    closeBundle: () => copyFileSync(resolve(outDir, 'index.html'), resolve(outDir, '404.html')),
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (!env.VITE_SUPABASE_URL) throw new Error('VITE_SUPABASE_URL 이 설정되지 않았습니다 (.env)');

  return {
    // GitHub Pages 프로젝트 사이트는 /<repo>/ 아래에서 서비스됨 → 배포 워크플로가 BASE_PATH 로 넘겨줌
    base: process.env.BASE_PATH ?? '/',
    plugins: [react(), tailwindcss(), securityMeta(env.VITE_SUPABASE_URL), spaFallback()],
    resolve: { alias: { '@': resolve(import.meta.dirname, 'src') } },
    server: { port: 5173, strictPort: true },
    build: {
      target: 'es2022',
      sourcemap: false,
      // 자주 바뀌지 않는 라이브러리를 별도 청크로 → 앱 코드만 바뀌어도 브라우저 캐시 재사용
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'react', test: /node_modules[\/](react|react-dom|scheduler|react-router)[\/]/ },
              { name: 'supabase', test: /node_modules[\/]@supabase[\/]/ },
              { name: 'motion', test: /node_modules[\/](motion|motion-dom|motion-utils|framer-motion)[\/]/ },
              // 글 에디터 (글쓰기 · 글 보기 · 홈에서만 불러옴 → 첫 접속에는 안 받음)
              { name: 'editor', test: /node_modules[\/](@tiptap|prosemirror-[^\/]+|@floating-ui|linkifyjs|orderedmap|rope-sequence|w3c-keyname)[\/]/ },
              { name: 'vendor', test: /node_modules[\/]/ },
            ],
          },
        },
      },
    },
  };
});
