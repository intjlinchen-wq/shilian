import {
  buildAdjustMessages, buildExplanationMessages, buildMicroMessages, microPayloadToOverride, parseJsonLoose,
  validateAdjustment, validateExplanation, validateMicroSuggestion, type AiAdjustPayload, type AiExplanationPayload,
  type ChatMessage, type RecentFeedback,
} from '../domain/aiGuard';
import { buildPlanDigest } from '../domain/guidance';
import { computeBaseTargets } from '../domain/nutrition';
import type { AiSettings, AppSettings, DayPlan, Food } from '../domain/types';

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmError';
  }
}

export interface ProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  keyUrl?: string;
  hint: string;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  { id: 'deepseek', name: 'DeepSeek（默认）', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys', hint: 'OpenAI 兼容接口；国内可直连。' },
  { id: 'qwen', name: '通义千问（DashScope 兼容模式）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus', keyUrl: 'https://bailian.console.aliyun.com/', hint: '使用阿里云百炼 API Key，模型名可改。' },
  { id: 'moonshot', name: '月之暗面 Kimi', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k', keyUrl: 'https://platform.moonshot.cn/console/api-keys', hint: '模型名可按账号可用列表修改。' },
  { id: 'zhipu', name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash', keyUrl: 'https://open.bigmodel.cn/usercenter/apikeys', hint: '使用智谱开放平台 API Key。' },
  { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', keyUrl: 'https://platform.openai.com/api-keys', hint: '需要能访问 api.openai.com 的网络。' },
  { id: 'custom', name: '自定义（OpenAI 兼容）', baseUrl: '', model: '', hint: '填写任何兼容 /chat/completions 的服务地址和模型名；本地模型如 Ollama 可用 http://127.0.0.1:11434/v1。' },
];

export function defaultAiSettings(): AiSettings {
  const deepseek = PROVIDER_PRESETS[0];
  return { provider: 'deepseek', baseUrl: deepseek.baseUrl, model: deepseek.model, apiKey: '', useProxy: true };
}

export function defaultSettings(): AppSettings {
  return { ai: defaultAiSettings(), usdaKey: '' };
}

export interface ChatResult {
  content: string;
  model: string;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

function friendlyHttpError(status: number, serverMessage: string): string {
  const extra = serverMessage ? `（${serverMessage.slice(0, 180)}）` : '';
  if (status === 401) return `API Key 无效或已过期，请检查设置${extra}`;
  if (status === 402) return `AI 服务商提示账户余额或额度不足，请检查服务商控制台${extra}`;
  if (status === 403) return `当前 API Key 没有访问该模型的权限，请检查模型名与账户权限${extra}`;
  if (status === 404) return `服务地址或模型名不正确（404），请检查 Base URL 与模型名${extra}`;
  if (status === 429) return `AI 服务商提示请求过于频繁或额度受限（429），请稍后再试${extra}`;
  if (status >= 500) return `AI 服务商暂时不可用（${status}），请稍后再试${extra}`;
  return `AI 请求失败（HTTP ${status}）${extra}`;
}

function extractContent(data: unknown): { content: string; model: string } | null {
  if (!data || typeof data !== 'object') return null;
  const d = data as { choices?: { message?: { content?: unknown } }[]; model?: unknown };
  const contentRaw = d.choices?.[0]?.message?.content;
  let content = '';
  if (typeof contentRaw === 'string') content = contentRaw;
  else if (Array.isArray(contentRaw)) {
    content = contentRaw.map((p) => (p && typeof p === 'object' && typeof (p as { text?: unknown }).text === 'string' ? (p as { text: string }).text : '')).join('');
  }
  if (!content.trim()) return null;
  return { content: content.trim(), model: typeof d.model === 'string' ? d.model : '' };
}

/**
 * Send a chat completion request. With useProxy=true the browser calls our same-origin
 * /api/ai forwarder (Vite dev middleware or Cloudflare Pages Function). Otherwise it calls
 * the provider directly. The API key is only ever stored in this browser's local IndexedDB.
 */
export async function callChat(settings: AiSettings, messages: ChatMessage[], opts: ChatOptions = {}): Promise<ChatResult> {
  const apiKey = settings.apiKey?.trim() ?? '';
  const baseUrl = settings.baseUrl?.trim() ?? '';
  const model = settings.model?.trim() ?? '';
  if (!apiKey) throw new LlmError('还没有填写 API Key。请到「设置 → AI 助手」配置；不配置也能使用全部规则方案。');
  if (!baseUrl || !model) throw new LlmError('请先填写 AI 服务地址和模型名。');
  if (!/^https?:\/\//i.test(baseUrl)) throw new LlmError('服务地址需要以 http:// 或 https:// 开头。');

  const payload = {
    model,
    messages,
    temperature: opts.temperature ?? 0.4,
    max_tokens: opts.maxTokens ?? 800,
    stream: false,
  };
  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 60000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let res: Response;
    if (settings.useProxy) {
      res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ baseUrl, ...payload }),
        signal: controller.signal,
      });
    } else {
      const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    }

    const rawText = await res.text();
    let json: unknown = null;
    try {
      json = rawText ? JSON.parse(rawText) : null;
    } catch {
      json = null;
    }
    if (!res.ok) {
      const serverMessage = json && typeof json === 'object'
        ? String(((json as { error?: { message?: unknown } }).error?.message) ?? (json as { message?: unknown }).message ?? '')
        : rawText.slice(0, 180);
      if (res.status === 404 && !settings.useProxy) return Promise.reject(new LlmError(`${friendlyHttpError(res.status, serverMessage)}；如果是跨域或代理部署问题，也可以切回“经本站代理”。`));
      throw new LlmError(friendlyHttpError(res.status, serverMessage));
    }
    const extracted = extractContent(json);
    if (!extracted) throw new LlmError('AI 返回了空内容（可能被服务商的内容策略拦截，或模型名不支持对话）。请换一个模型或稍后再试。');
    return { content: extracted.content, model: extracted.model || model };
  } catch (err) {
    if (err instanceof LlmError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') throw new LlmError('AI 请求超时了，请检查网络或到设置里点击“测试连接”。');
    const detail = err instanceof Error ? err.message : String(err);
    if (settings.useProxy) {
      throw new LlmError(`无法连接 AI 服务：${detail}。请确认本站部署包含 /api/ai 转发（本地 pnpm dev / pnpm preview 自带；静态托管需按 README 配置 Pages Functions），或在设置里关闭“经本站代理”改用直连。`);
    }
    throw new LlmError(`无法直连 AI 服务：${detail}。可能是网络不可达或服务商不允许浏览器跨域，请在设置里开启“经本站代理”。`);
  } finally {
    clearTimeout(timer);
  }
}

export async function testConnection(settings: AiSettings): Promise<ChatResult> {
  return callChat(settings, [
    { role: 'system', content: '你是一个连接测试助手。只回复“连接成功”。' },
    { role: 'user', content: '请只回复：连接成功' },
  ], { temperature: 0, maxTokens: 24, timeoutMs: 30000 });
}

export async function aiExplainPlan(settings: AiSettings, plan: DayPlan): Promise<{ payload: AiExplanationPayload; model: string }> {
  const digest = buildPlanDigest(plan);
  const res = await callChat(settings, buildExplanationMessages(digest), { temperature: 0.4, maxTokens: 800, timeoutMs: 60000 });
  const parsed = parseJsonLoose(res.content);
  const checked = validateExplanation(parsed, plan.profileSnapshot);
  if (!checked.ok) throw new LlmError(`AI 解读未通过校验：${checked.error}。规则生成的「为什么这么吃」仍然有效。`);
  return { payload: checked.value, model: res.model };
}

export interface MicroSuggestionResult {
  payload: { calorieDelta: number; proteinPerKg: number; fatRatio: number; reason: string };
  override: import('../domain/types').AiTargetOverride;
  model: string;
}

export async function aiSuggestMicroAdjustment(settings: AiSettings, plan: DayPlan, feedback?: RecentFeedback): Promise<MicroSuggestionResult> {
  const profile = plan.profileSnapshot;
  const base = computeBaseTargets(profile, plan.training.sessions);
  const digest = buildPlanDigest(plan);
  const res = await callChat(settings, buildMicroMessages(digest, base, profile, feedback), { temperature: 0.2, maxTokens: 450, timeoutMs: 60000 });
  const parsed = parseJsonLoose(res.content);
  const checked = validateMicroSuggestion(parsed, base, profile, res.model);
  if (!checked.ok) throw new LlmError(`AI 微调未通过安全校验：${checked.error}。目标没有改变。`);
  return { payload: checked.value, override: microPayloadToOverride(checked.value, new Date().toISOString(), res.model), model: res.model };
}

export async function aiParseAdjustment(settings: AiSettings, text: string, plan: DayPlan, foods: Food[], todayKey: string): Promise<AiAdjustPayload> {
  if (!text.trim()) throw new LlmError('先用一句话告诉我想怎么调整，比如“今天太累，把训练取消了”或者“刚才多吃了 60 克薯片”。');
  const res = await callChat(settings, buildAdjustMessages(text.trim(), { plan, foods, todayKey }), { temperature: 0.2, maxTokens: 600, timeoutMs: 60000 });
  const parsed = parseJsonLoose(res.content);
  const checked = validateAdjustment(parsed, plan.profileSnapshot);
  if (!checked.ok) throw new LlmError(`AI 解析未通过校验：${checked.error}。也可以直接使用上方的结构化选项，同样能完成调整。`);
  return checked.value;
}

export const AI_HAS_KEY = (settings: AiSettings): boolean => !!settings.apiKey.trim();
