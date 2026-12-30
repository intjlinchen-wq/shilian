import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { MAX_PROXY_BODY_BYTES, proxyAiRequest } from './src/domain/aiProxyShared';

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_PROXY_BODY_BYTES) {
        reject(new Error('BODY_TOO_LARGE'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || 'null'));
      } catch {
        reject(new Error('BAD_JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function handleProxy(req: IncomingMessage, res: ServerResponse): Promise<void> {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: { message: '只支持 POST 请求。' } }));
    return;
  }
  let body: unknown;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    res.statusCode = err instanceof Error && err.message === 'BODY_TOO_LARGE' ? 413 : 400;
    res.end(JSON.stringify({ error: { message: res.statusCode === 413 ? '请求内容过大。' : '请求体不是有效的 JSON。' } }));
    return;
  }
  try {
    const result = await proxyAiRequest(body, req.headers.authorization);
    res.statusCode = result.status;
    res.end(JSON.stringify(result.body));
  } catch {
    res.statusCode = 500;
    res.end(JSON.stringify({ error: { message: '代理服务暂时不可用，请稍后再试。' } }));
  }
}

/** Adds the same-origin `/api/ai` forwarder to both the dev server and `vite preview`. */
function aiProxyPlugin(): Plugin {
  return {
    name: 'shilian-ai-proxy',
    configureServer(server) {
      server.middlewares.use('/api/ai', (req, res) => { void handleProxy(req, res); });
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/ai', (req, res) => { void handleProxy(req, res); });
    },
  };
}

export default defineConfig({
  plugins: [react(), aiProxyPlugin()],
  server: { host: '127.0.0.1', port: 5178, strictPort: true },
  preview: { host: '127.0.0.1', port: 4178, strictPort: true },
  build: { target: 'es2022', sourcemap: false },
});
