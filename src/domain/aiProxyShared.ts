/**
 * Shared, dependency-free logic for the same-origin AI forwarder used by
 * `vite dev`, `vite preview` and the Cloudflare Pages Function in `functions/api/ai.ts`.
 * The browser never sends anything but a user-chosen provider URL and their own key.
 */

/** Public OpenAI-compatible hosts this proxy is willing to forward to (prevents an open SSRF relay). */
export const PROXY_ALLOWED_HOSTS = [
  'api.deepseek.com',
  'dashscope.aliyuncs.com',
  'api.moonshot.cn',
  'open.bigmodel.cn',
  'api.openai.com',
];

export const MAX_PROXY_BODY_BYTES = 160 * 1024;

export interface AiProxyResult {
  status: number;
  body: Record<string, unknown>;
}

const fail = (status: number, message: string): AiProxyResult => ({ status, body: { error: { message } } });

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function validateUpstreamBaseUrl(raw: unknown): URL | string {
  if (typeof raw !== 'string' || !raw.trim()) return '缺少 AI 服务地址。';
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return 'AI 服务地址不是有效的 URL。';
  }
  if (!/^https?:$/.test(url.protocol)) return 'AI 服务地址需要以 http:// 或 https:// 开头。';
  if (url.username || url.password) return 'AI 服务地址里不要包含用户名或密码。';
  if (!PROXY_ALLOWED_HOSTS.includes(url.hostname)) {
    return `本站转发只支持预设的 AI 服务商（防止被滥用）。要连接自定义服务，请在设置里关闭“经本站代理”后直连，或自行部署时在 aiProxyShared.ts 里添加允许的主机名。`;
  }
  if (url.search || url.hash) return 'AI 服务地址请不要带查询参数或锚点。';
  return url;
}

/**
 * Validate a browser payload and call the upstream `/chat/completions`.
 * Returns a plain object so each runtime can turn it into its own response type.
 */
export async function proxyAiRequest(input: unknown, authorization: string | undefined, fetchImpl: typeof fetch = fetch): Promise<AiProxyResult> {
  if (!isPlainObject(input)) return fail(400, '请求体需要是 JSON 对象。');
  const rawAuth = typeof authorization === 'string' ? authorization.trim() : '';
  if (!/^Bearer\s+\S+$/i.test(rawAuth) || rawAuth.length > 4096) return fail(401, '缺少 AI API Key。');

  const base = validateUpstreamBaseUrl(input.baseUrl);
  if (typeof base === 'string') return fail(400, base);

  const model = typeof input.model === 'string' ? input.model.trim() : '';
  if (!model || model.length > 120) return fail(400, '模型名不能为空，且不超过 120 个字符。');

  if (!Array.isArray(input.messages) || input.messages.length === 0 || input.messages.length > 30) {
    return fail(400, 'messages 必须是 1–30 条消息。');
  }
  let totalChars = 0;
  const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] = [];
  for (const raw of input.messages) {
    if (!isPlainObject(raw)) return fail(400, '每条消息都必须是对象。');
    const role = raw.role;
    const content = raw.content;
    if (role !== 'system' && role !== 'user' && role !== 'assistant') return fail(400, '消息 role 不受支持。');
    if (typeof content !== 'string' || !content.trim()) return fail(400, '消息内容不能为空。');
    totalChars += content.length;
    if (totalChars > 80000) return fail(413, '消息内容过长。');
    messages.push({ role, content });
  }

  const temperature = input.temperature === undefined ? 0.4 : input.temperature;
  if (typeof temperature !== 'number' || !Number.isFinite(temperature) || temperature < 0 || temperature > 2) {
    return fail(400, 'temperature 必须在 0–2 之间。');
  }
  const maxTokens = input.max_tokens === undefined ? 800 : input.max_tokens;
  if (typeof maxTokens !== 'number' || !Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 4000) {
    return fail(400, 'max_tokens 必须是 1–4000 的整数。');
  }
  if (input.stream === true) return fail(400, '本站转发暂不支持流式响应。');

  const upstreamUrl = `${base.toString().replace(/\/+$/, '')}/chat/completions`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 65000);
  try {
    const res = await fetchImpl(upstreamUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: rawAuth },
      body: JSON.stringify({ model, messages, temperature, max_tokens: maxTokens, stream: false }),
      signal: controller.signal,
    });
    const text = await res.text();
    if (text.length > 300000) return fail(502, 'AI 服务商返回的内容过大。');
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return fail(502, `AI 服务商返回了非 JSON 响应（HTTP ${res.status}）。`);
    }
    if (!isPlainObject(parsed)) return fail(502, 'AI 服务商返回的数据格式异常。');
    if (!res.ok) {
      const err = isPlainObject(parsed.error) ? parsed.error : null;
      const message = typeof err?.message === 'string' ? err.message.slice(0, 300) : typeof parsed.message === 'string' ? parsed.message.slice(0, 300) : '';
      return { status: res.status, body: { error: { message } } };
    }
    // Only relay the fields the app uses; never echo arbitrary upstream data.
    const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
    return { status: 200, body: { choices, model: typeof parsed.model === 'string' ? parsed.model : model } };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return fail(504, 'AI 服务响应超时，请稍后再试。');
    return fail(502, `无法连接 AI 服务：${err instanceof Error ? err.message.slice(0, 120) : '网络错误'}`);
  } finally {
    clearTimeout(timer);
  }
}
