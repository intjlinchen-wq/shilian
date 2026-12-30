import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle, CheckCircle2, Database, Download, ExternalLink, Eye, EyeOff, KeyRound, Leaf,
  LockKeyhole, PlugZap, Save, ShieldCheck, Sparkles, Trash2, Upload,
} from 'lucide-react';
import { Modal, Spinner, useToast } from '../components/common';
import {
  PROVIDER_PRESETS, testConnection,
} from '../services/llm';
import {
  clearAllData, exportStateJson, importStateJson, saveSettings, useAppState, usePersistInfo,
} from '../state/store';
import { toDateKey } from '../domain/dates';
import type { AiSettings } from '../domain/types';

export function SettingsPage() {
  const state = useAppState();
  const persist = usePersistInfo();
  const toast = useToast();

  const [ai, setAi] = useState<AiSettings>(state.settings.ai);
  const [usdaKey, setUsdaKey] = useState(state.settings.usdaKey);
  const [showKey, setShowKey] = useState(false);
  const [showUsda, setShowUsda] = useState(false);
  const [testState, setTestState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'error'; message: string }>({ kind: 'idle', message: '' });
  const [clearOpen, setClearOpen] = useState(false);
  const [clearBusy, setClearBusy] = useState(false);
  const [importError, setImportError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Keep the form in sync only when the persisted settings actually change
  // (save, backup import). Ordinary regenerations do not replace the settings object.
  useEffect(() => {
    setAi(state.settings.ai);
    setUsdaKey(state.settings.usdaKey);
  }, [state.settings.ai, state.settings.usdaKey]);

  const persisted = state.settings;
  const dirty = ai.provider !== persisted.ai.provider || ai.baseUrl !== persisted.ai.baseUrl || ai.model !== persisted.ai.model
    || ai.apiKey !== persisted.ai.apiKey || ai.useProxy !== persisted.ai.useProxy || usdaKey !== persisted.usdaKey;

  const preset = PROVIDER_PRESETS.find((p) => p.id === ai.provider) ?? PROVIDER_PRESETS[0];

  const patchAi = (patch: Partial<AiSettings>) => {
    setAi((prev) => ({ ...prev, ...patch }));
    setTestState({ kind: 'idle', message: '' });
  };

  const changeProvider = (id: string) => {
    const next = PROVIDER_PRESETS.find((p) => p.id === id);
    if (!next) return;
    setAi((prev) => ({ ...prev, provider: id, baseUrl: next.baseUrl, model: next.model }));
    setTestState({ kind: 'idle', message: '' });
  };

  const save = () => {
    const res = saveSettings(ai, usdaKey);
    if (!res.ok) {
      toast(res.error ?? '保存设置失败。', 'error');
      return;
    }
    toast('设置已保存在这台设备的浏览器里。', 'success');
  };

  const runTest = async () => {
    if (testState.kind === 'busy') return;
    setTestState({ kind: 'busy', message: '' });
    try {
      const result = await testConnection(ai);
      setTestState({ kind: 'ok', message: `连接成功，模型回复：「${result.content.slice(0, 60)}」。当前输入可正常调用；记得点「保存设置」。` });
    } catch (err) {
      setTestState({ kind: 'error', message: err instanceof Error ? err.message : '连接测试失败，请稍后再试。' });
    }
  };

  const exportBackup = () => {
    try {
      const json = exportStateJson();
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shilian-backup-${toDateKey(new Date())}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('备份文件已开始下载。请妥善保管，里面包含你的档案与 API Key，不要发给不信任的人。', 'success');
    } catch {
      toast('导出备份失败，请确认浏览器允许下载文件后重试。', 'error');
    }
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError('');
    try {
      const text = await file.text();
      const res = importStateJson(text);
      if (!res.ok) { setImportError(res.error ?? '导入备份失败，请确认文件来自本应用。'); return; }
      toast('备份已导入：档案、方案、记录和设置都已恢复。', 'success');
    } catch {
      setImportError('读取文件失败，请重试或换一个备份文件。');
    }
  };

  const confirmClear = async () => {
    setClearBusy(true);
    try {
      await clearAllData();
      setClearOpen(false);
      toast('本机数据已清除。', 'success');
    } catch {
      setClearOpen(false);
      toast('清除数据时遇到问题；已尽量清空当前页面状态，请检查浏览器隐私设置。', 'error');
    } finally {
      setClearBusy(false);
    }
  };

  const persistWarning = persist.status === 'memory' || persist.status === 'error';
  const persistText = persist.status === 'memory' ? (persist.message ?? '浏览器本地存储不可用，当前为临时模式，请及时导出备份。')
    : persist.status === 'error' ? (persist.message ?? '自动保存失败，请尽快导出备份。')
      : persist.status === 'saving' ? '正在自动保存到本机…' : persist.status === 'saved' ? '已自动保存到本机浏览器。' : persist.status === 'loading' ? '正在加载本地数据…' : '数据会自动保存在本机浏览器，不会上传到我们的服务器。';

  return (
    <div className="page settings-page">
      <header className="page-head">
        <div>
          <p className="eyebrow"><Sparkles size={14} aria-hidden="true" />设置</p>
          <h1>把规则放在本地，<br className="hide-desktop" />把选择权交给你</h1>
          <p className="page-lead">食练的核心计算、菜单搭配和安全检查都在你的浏览器里完成，AI 是完全可选的加分项。不配置任何 Key，也能使用完整的规则方案。</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-primary" onClick={save}><Save size={16} />保存设置</button>
        </div>
      </header>

      <div className="settings-layout">
        <div className="settings-main">
          <section className="panel settings-section" id="ai-settings">
            <div className="panel-head">
              <div>
                <p className="eyebrow"><Sparkles size={14} aria-hidden="true" />AI 助手 · 可选</p>
                <h2>让 AI 把理由讲得更像人话</h2>
              </div>
              <span className={`badge ${ai.apiKey.trim() ? 'badge-green' : 'badge-neutral'}`}>{ai.apiKey.trim() ? '已填写 Key' : '未配置 · 规则模式可用'}</span>
            </div>
            <p className="hint">配置后，AI 可以：用通俗的话解读今天的方案；在安全边界内提出小幅热量/蛋白质/脂肪微调建议；把一句自然语言调整（如「今天不练了」「多喝了一杯拿铁」）解析成结构化操作。所有 AI 输出都会再经过本地规则校验，最终是否应用由你确认。</p>

            <div className="settings-form-grid">
              <div className="field">
                <label htmlFor="ai-provider">服务商</label>
                <select id="ai-provider" className="select" value={ai.provider} onChange={(e) => changeProvider(e.target.value)}>
                  {PROVIDER_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
                <p className="field-hint">{preset.hint}</p>
              </div>
              <div className="field">
                <label htmlFor="ai-model">模型名</label>
                <input id="ai-model" className="input" value={ai.model} onChange={(e) => patchAi({ model: e.target.value })} placeholder="例如 deepseek-chat" spellCheck={false} autoComplete="off" />
                <p className="field-hint">以服务商控制台当前可用的模型名为准。</p>
              </div>
              <div className="field field-span-2">
                <label htmlFor="ai-baseurl">服务地址 Base URL</label>
                <input id="ai-baseurl" className="input" value={ai.baseUrl} onChange={(e) => patchAi({ baseUrl: e.target.value })} placeholder="https://api.example.com/v1" spellCheck={false} autoComplete="off" inputMode="url" />
                <p className="field-hint">需要是 OpenAI 兼容的 <code>/chat/completions</code> 接口，通常以 <code>/v1</code> 结尾。使用本站代理时只允许白名单内的主流服务商地址。</p>
              </div>
              <div className="field field-span-2">
                <label htmlFor="ai-key">API Key</label>
                <div className="key-input-wrap">
                  <KeyRound size={16} aria-hidden="true" />
                  <input id="ai-key" className="input key-input" type={showKey ? 'text' : 'password'} value={ai.apiKey} onChange={(e) => patchAi({ apiKey: e.target.value })} placeholder="sk-..." spellCheck={false} autoComplete="off" />
                  <button type="button" className="icon-btn key-eye" aria-label={showKey ? '隐藏 API Key' : '显示 API Key'} aria-pressed={showKey} onClick={() => setShowKey((v) => !v)}>{showKey ? <EyeOff size={17} /> : <Eye size={17} />}</button>
                </div>
                <p className="field-hint">Key 只保存在这台设备的浏览器本地存储里；调用 AI 时会由浏览器直接发往你选择的服务商（或经本站无日志转发，不落盘）。请不要在公用电脑上填写。{preset.keyUrl ? <> <a className="text-link" href={preset.keyUrl} target="_blank" rel="noreferrer">到服务商控制台获取 Key <ExternalLink size={12} aria-hidden="true" /></a></> : null}</p>
              </div>
            </div>

            <div className={`proxy-option ${ai.useProxy ? 'proxy-on' : ''}`}>
              <label className="check-row">
                <input type="checkbox" checked={ai.useProxy} onChange={(e) => patchAi({ useProxy: e.target.checked })} />
                <span><strong>经本站代理请求（推荐）</strong><br /><small>浏览器改叫本站的 <code>/api/ai</code>，由它转发到服务商，可避开大多数浏览器跨域（CORS）限制。本地开发、预览和 Cloudflare Pages 部署都自带该转发；纯静态托管需按 README 配置，或关闭此项改用直连。</small></span>
              </label>
            </div>

            <div className="settings-actions">
              <button type="button" className="btn btn-primary" onClick={save}><Save size={16} />保存设置</button>
              <button type="button" className="btn btn-secondary" onClick={() => void runTest()} disabled={testState.kind === 'busy'}>
                {testState.kind === 'busy' ? <Spinner label="正在连接…" /> : <><PlugZap size={16} />测试连接</>}
              </button>
              {dirty ? <span className="badge badge-amber">有未保存的修改</span> : <span className="badge badge-neutral">已与本地保存一致</span>}
            </div>
            {testState.kind === 'ok' ? <div className="callout callout-green" role="status"><CheckCircle2 size={18} aria-hidden="true" /><p>{testState.message}</p></div> : null}
            {testState.kind === 'error' ? <div className="callout callout-red" role="alert"><AlertTriangle size={18} aria-hidden="true" /><p>{testState.message}</p></div> : null}
            <p className="hint hint-small">不想配置 AI？完全没问题——今日方案、替换、外食/加餐记录、身体复评和本机数据保存都不依赖 AI。</p>
          </section>

          <section className="panel settings-section" id="usda-settings">
            <div className="panel-head">
              <div>
                <p className="eyebrow"><Database size={14} aria-hidden="true" />食物数据</p>
                <h2>USDA 食物成分数据库 · 选填</h2>
              </div>
              <span className="badge badge-neutral">内置食物库已可直接使用</span>
            </div>
            <p className="hint">在「食物与菜谱 → 从 USDA 查询」里可以搜索美国农业部 FoodData Central 的食物，把营养数据带入并核对后保存。没有 Key 时会使用公共演示 Key（DEMO_KEY），额度有限且可能不稳定；申请自己的免费 Key 后搜索更可靠。内置常见中式食物库不依赖网络，可离线使用。</p>
            <div className="field">
              <label htmlFor="usda-key">USDA API Key <span className="optional">选填</span></label>
              <div className="key-input-wrap">
                <KeyRound size={16} aria-hidden="true" />
                <input id="usda-key" className="input key-input" type={showUsda ? 'text' : 'password'} value={usdaKey} onChange={(e) => setUsdaKey(e.target.value)} placeholder="留空则使用 DEMO_KEY" spellCheck={false} autoComplete="off" />
                <button type="button" className="icon-btn key-eye" aria-label={showUsda ? '隐藏 USDA Key' : '显示 USDA Key'} aria-pressed={showUsda} onClick={() => setShowUsda((v) => !v)}>{showUsda ? <EyeOff size={17} /> : <Eye size={17} />}</button>
              </div>
              <p className="field-hint">免费申请：<a className="text-link" href="https://fdc.nal.usda.gov/api-key-signup.html" target="_blank" rel="noreferrer">FoodData Central API Key <ExternalLink size={12} aria-hidden="true" /></a>。与 AI Key 一样只保存在这台设备的浏览器里。</p>
            </div>
            <div className="settings-actions">
              <button type="button" className="btn btn-primary" onClick={save}><Save size={16} />保存设置</button>
            </div>
          </section>

          <section className="panel settings-section" id="data-settings">
            <div className="panel-head">
              <div>
                <p className="eyebrow"><ShieldCheck size={14} aria-hidden="true" />数据与备份</p>
                <h2>你的数据，随时可以带走</h2>
              </div>
              <span className={`badge ${persistWarning ? 'badge-red' : 'badge-green'}`}>{persistWarning ? '需要处理' : '本机自动保存'}</span>
            </div>
            <p className="hint">档案、每日方案、身体记录、自定义食物/菜谱和设置都保存在当前浏览器的 IndexedDB 里。清除浏览器数据、换设备或使用无痕窗口都可能导致数据丢失；建议在换设备或大改档案前导出一份备份。</p>
            {persistWarning ? <div className="callout callout-red" role="alert"><AlertTriangle size={18} aria-hidden="true" /><p>{persistText}</p></div> : <p className="settings-persist"><LockKeyhole size={14} aria-hidden="true" />{persistText}</p>}

            <div className="data-actions">
              <div className="data-action-card">
                <div><strong><Download size={16} aria-hidden="true" />导出完整备份</strong><p>下载一个 JSON 文件，包含档案、目标、方案、身体记录和设置（含 API Key，请妥善保管，不要发给他人）。</p></div>
                <button type="button" className="btn btn-secondary" onClick={exportBackup}><Download size={16} />导出备份</button>
              </div>
              <div className="data-action-card">
                <div><strong><Upload size={16} aria-hidden="true" />从备份恢复</strong><p>选择本应用导出的 JSON 备份，恢复后将替换当前全部数据。导入前建议先导出当前备份。</p></div>
                <div>
                  <input ref={fileRef} type="file" accept=".json,application/json" className="visually-hidden" onChange={(e) => void handleImportFile(e)} aria-label="选择要导入的备份文件" />
                  <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()}><Upload size={16} />导入备份</button>
                </div>
              </div>
              {importError ? <p className="form-error" role="alert">{importError}</p> : null}
            </div>

            <div className="danger-zone">
              <div>
                <strong><Trash2 size={16} aria-hidden="true" />清空本机全部数据</strong>
                <p>删除档案、所有方案、身体记录、自定义食物与菜谱、设置与 API Key。此操作不可恢复，除非你已导出备份。</p>
              </div>
              <button type="button" className="btn btn-danger" onClick={() => setClearOpen(true)}><Trash2 size={16} />清空全部数据</button>
            </div>
          </section>
        </div>

        <aside className="settings-aside">
          <section className="panel settings-principle">
            <span className="principle-mark" aria-hidden="true"><Leaf size={20} /></span>
            <p className="eyebrow">食练的三条底线</p>
            <h3>规则先守住安全，<br />AI 只是锦上添花</h3>
            <ul className="how-list how-list-plain">
              <li><span>1</span><div><strong>安全规则不交给 AI</strong><p>过敏原、饮食类型、宗教与文化禁忌、慢病提示由本地确定性规则检查；AI 不能修改这些边界，也不能生成新的菜谱或食材。</p></div></li>
              <li><span>2</span><div><strong>不靠 AI 才算得出热量</strong><p>热量、蛋白质、碳水、脂肪与微量营养素都来自本地食物成分表和换算公式；没有网络和 Key，方案照常生成。</p></div></li>
              <li><span>3</span><div><strong>你随时能改回来</strong><p>AI 微调必须由你点击应用；换菜、取消训练、补充加餐都可以用结构化按钮完成，不强迫你说「提示词」。</p></div></li>
            </ul>
          </section>

          <section className="panel settings-help">
            <p className="eyebrow">关于食练</p>
            <h3>给一般健康成年人的<br />每日饮食与训练搭配助手</h3>
            <p className="hint">不是医疗器械，也不能替代医生或注册营养师的个体化诊断与治疗。孕期、哺乳期、未成年人、进食障碍史以及需要特殊饮食管理的慢病人群，请先咨询专业人员。</p>
            <p className="hint hint-small">如果出现明显不适、体重过快变化或持续疲劳，请优先寻求专业帮助；本工具的建议可以做参考，但不应替代专业意见。</p>
            <p className="settings-version">版本 0.1.0 · 数据与逻辑均在本地运行</p>
          </section>
        </aside>
      </div>

      {clearOpen ? (
        <Modal
          title="确定清空全部本机数据？"
          subtitle="这个操作无法撤销"
          size="sm"
          onClose={() => { if (!clearBusy) setClearOpen(false); }}
          footer={<><button type="button" className="btn btn-secondary" onClick={() => setClearOpen(false)} disabled={clearBusy}>取消</button><button type="button" className="btn btn-danger" onClick={() => void confirmClear()} disabled={clearBusy}>{clearBusy ? <Spinner label="正在清空…" /> : <><Trash2 size={16} />确认清空</>}</button></>}
        >
          <div className="callout callout-red"><AlertTriangle size={18} aria-hidden="true" /><p>你的档案、所有天的饮食方案、身体记录、自定义食物与菜谱、设置和 API Key 都会被删除。如果还需要这些数据，请先关闭此窗口并导出备份。</p></div>
        </Modal>
      ) : null}
    </div>
  );
}
