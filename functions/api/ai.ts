// Cloudflare Pages Function: POST /api/ai
// Mirrors the local Vite dev/preview middleware using the shared validator.
import { MAX_PROXY_BODY_BYTES, proxyAiRequest } from '../../src/domain/aiProxyShared';

interface PagesContext {
  request: Request;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let input: unknown;
  try {
    input = await context.request.json();
  } catch {
    return json(400, { error: { message: '请求体不是有效的 JSON。' } });
  }
  try {
    const result = await proxyAiRequest(input, context.request.headers.get('authorization') ?? undefined);
    return json(result.status, result.body);
  } catch {
    return json(500, { error: { message: '代理服务暂时不可用，请稍后再试。' } });
  }
}

export async function onRequest(context: PagesContext): Promise<Response> {
  if (context.request.method !== 'POST') return json(405, { error: { message: '只支持 POST 请求。' } });
  const declared = Number(context.request.headers.get('content-length') ?? 0);
  if (!Number.isFinite(declared) || declared > MAX_PROXY_BODY_BYTES * 1.1) return json(413, { error: { message: '请求内容过大。' } });
  return onRequestPost(context);
}
