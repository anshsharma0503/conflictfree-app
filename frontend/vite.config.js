import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['API_ORIGIN', 'WEB_PORT']);
  const target = env.API_ORIGIN ?? 'http://localhost:5000';
  const port = Number(env.WEB_PORT ?? 5173);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('WEB_PORT must be an integer between 1 and 65535.');
  }
  if (!URL.canParse(target) || !/^https?:\/\//.test(target) || new URL(target).origin !== target) {
    throw new Error('API_ORIGIN must be an HTTP(S) origin without a path or credentials.');
  }

  return {
    plugins: [react()],
    server: {
      host: 'localhost',
      port,
      strictPort: true,
      proxy: {
        '/api': {
          target,
          configure(proxy) {
            // Keep OAuth codes and state out of Vite's proxy error logs.
            proxy.on('error', (error, req, res) => {
              req.url = req.url.split('?')[0];
              if (req.url === '/api/auth/google' || req.url === '/api/auth/google/callback') {
                if (res.headersSent) return;
                res.writeHead(302, {
                  Location: '/auth/callback?error=unavailable',
                  'Cache-Control': 'no-store',
                  'Referrer-Policy': 'no-referrer',
                }).end();
              }
            });
          },
        },
        '/socket.io': { target, ws: true },
      },
    },
    test: { environment: 'jsdom' },
  };
});
