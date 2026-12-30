import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, HeartPulse, Leaf, ShieldCheck, Sparkles } from 'lucide-react';
import {
  BasicSection, DietSection, GoalSection, ReviewSummary, TasteSection,
} from '../components/ProfileFields';
import { useToast } from '../components/common';
import { defaultProfileDraft, validateProfileDraft, type ProfileDraft } from '../domain/profile';
import { BUILTIN_FOODS } from '../domain/foods';
import { onboardProfile } from '../state/store';
import { APP_NAME } from '../domain/constants';

const STEPS = ['身体基础', '目标与节奏', '饮食边界', '口味与习惯', '核对并生成'];

const HEALTH_POINTS = [
  '我是一般健康成年人，没有进食障碍史，目前没有怀孕或哺乳。',
  '我没有需要特殊饮食管理的疾病（如慢性肾病、糖尿病、严重肝病、痛风急性期等），也没有医生要求我限制某些营养素。',
  '我没有服用明显影响食欲、体重或代谢的药物；如果我不确定，我会先咨询医生或注册营养师。',
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [draft, setDraft] = useState<ProfileDraft>(() => defaultProfileDraft());
  const [step, setStep] = useState(0);
  const [screened, setScreened] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const contentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
    window.scrollTo({ top: 0 });
  }, [step]);

  const patch = (p: Partial<ProfileDraft>) => { setDraft((d) => ({ ...d, ...p })); setError(''); };

  const next = () => {
    const err = validateProfileDraft(draft);
    if (err) {
      if (step === 0 && (draft.age < 18 || draft.age > 90 || draft.heightCm < 120 || draft.heightCm > 230 || draft.weightKg < 35 || draft.weightKg > 250)) {
        setError('请检查年龄（18–90 岁）、身高（120–230 cm）和体重（35–250 kg）是否在支持范围内。');
      } else setError(err);
      return;
    }
    setError('');
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const back = () => { setError(''); setStep((s) => Math.max(0, s - 1)); };

  const submit = () => {
    if (!screened) { setError('请先阅读并逐项确认健康提示；如有任何一项不符合，请先咨询医生或注册营养师。'); return; }
    setBusy(true);
    const res = onboardProfile(draft);
    setBusy(false);
    if (!res.ok) { setError(res.error ?? '生成方案失败，请稍后再试。'); return; }
    const name = draft.nickname.trim();
    toast(name ? `${name}，今天的饮食清单已经准备好了。` : '今天的饮食清单已经准备好了。', 'success');
    onDone();
  };

  return (
    <div className="ob-page">
      <aside className="ob-aside">
        <div className="brand brand-light">
          <span className="brand-mark" aria-hidden="true"><Leaf size={22} /></span>
          <span className="brand-name">{APP_NAME}</span>
        </div>
        <div className="ob-aside-copy">
          <p className="eyebrow eyebrow-light">每日饮食 · 为训练而吃</p>
          <h1>吃饭这件事，<br />今天也有章法。</h1>
          <p className="ob-aside-lead">告诉我们你的身体、目标和今天做了什么。剩下的搭配、克数和采购，我们按规则一步一步算给你。</p>
        </div>
        <ul className="ob-feature-list">
          <li><span><ShieldCheck size={18} /></span><div><strong>安全边界永远排在前面</strong><p>过敏原、饮食类型和忌口先过滤，再到营养和口味。</p></div></li>
          <li><span><Sparkles size={18} /></span><div><strong>训练量变了，餐盘也跟着变</strong><p>不是一份放之四海而皆准的模板，今天练了什么就按今天算。</p></div></li>
          <li><span><HeartPulse size={18} /></span><div><strong>长期有依据，不靠猜</strong><p>体重、腰围和状态每三周复盘，必要时再调整目标。</p></div></li>
        </ul>
        <p className="ob-aside-foot">估算基于公开的营养学公式和食物成分参考值，不替代医生或注册营养师的个体化建议。</p>
      </aside>

      <main className="ob-main">
        <div className="ob-topline">
          <div className="brand brand-dark ob-mobile-brand">
            <span className="brand-mark" aria-hidden="true"><Leaf size={20} /></span>
            <span className="brand-name">{APP_NAME}</span>
          </div>
          <span className="ob-step-count">第 {step + 1} / {STEPS.length} 步</span>
        </div>

        <div className="ob-card">
          <ol className="ob-steps" aria-label="设置步骤">
            {STEPS.map((s, i) => (
              <li key={s} className={i === step ? 'active' : i < step ? 'done' : ''}>
                <button type="button" disabled={i > step} onClick={() => { if (i < step) setStep(i); }}
                  aria-current={i === step ? 'step' : undefined}>
                  <span className="ob-step-dot">{i < step ? <Check size={13} /> : i + 1}</span>
                  <span className="ob-step-label">{s}</span>
                </button>
              </li>
            ))}
          </ol>

          <div className="ob-card-head">
            <div>
              <p className="eyebrow">第 {step + 1} 步</p>
              <h2>{step === 0 ? '先认识一下你的身体' : step === 1 ? '你的目标，和你的日常节奏' : step === 2 ? '哪些东西一定不能出现在碗里？' : step === 3 ? '喜欢怎么吃，就怎么搭' : '核对一下，然后开饭'}</h2>
              <p className="muted">{step === 0 ? '这些数据用来估算基础代谢和每日消耗，只保存在这台设备的浏览器里。' : step === 1 ? '同样是训练，练什么、练多久、什么时候练，都会影响今天该吃多少。' : step === 2 ? '饮食边界比口味和热量都优先。下面选中的项目会被当作严格禁忌，不会出现在方案里。' : step === 3 ? '口味影响菜品排序，做饭时间影响出餐速度；它们都不会覆盖前两步的边界和目标。' : '确认信息无误，阅读健康提示，然后生成今天的一天饮食清单。'}</p>
            </div>
          </div>

          <div className="ob-body" ref={contentRef}>
            {step === 0 ? <BasicSection draft={draft} onChange={patch} /> : null}
            {step === 1 ? <GoalSection draft={draft} onChange={patch} /> : null}
            {step === 2 ? <DietSection draft={draft} onChange={patch} /> : null}
            {step === 3 ? <TasteSection draft={draft} onChange={patch} foods={BUILTIN_FOODS} /> : null}
            {step === 4 ? (
              <div className="form-stack">
                <ReviewSummary draft={draft} foods={BUILTIN_FOODS} />
                <section className="health-box">
                  <div className="health-head"><span className="health-icon"><HeartPulse size={20} /></span><div><h3>开始之前，确认健康状况</h3><p>本工具面向一般健康成年人，不能识别或管理疾病。若你有以下任一情况，或不确定自己是否适合，请先咨询医生或注册营养师，不要直接照此方案执行。</p></div></div>
                  <ul className="health-points">
                    {HEALTH_POINTS.map((t) => <li key={t}><span className="health-dot" aria-hidden="true"><Check size={12} /></span><span>符合：{t}</span></li>)}
                  </ul>
                  <label className="check-line">
                    <input type="checkbox" checked={screened} onChange={(e) => { setScreened(e.target.checked); setError(''); }} />
                    <span>我已阅读以上提示，确认三项都符合，并理解这是一份估算参考，不替代专业医疗或营养建议。</span>
                  </label>
                </section>
                <div className="callout callout-warm">
                  <strong>接下来会发生什么</strong>
                  <p>系统会先生成今天默认安排的饮食清单，之后你可以随时记录今天实际做了什么运动、吃过什么，或说一句话让 AI 帮你调整。第一天不需要一次把所有信息填得完美。</p>
                </div>
              </div>
            ) : null}
          </div>

          {error ? <p className="form-error" role="alert">{error}</p> : null}

          <div className="ob-foot">
            {step > 0 ? (
              <button type="button" className="btn btn-ghost" onClick={back} disabled={busy}><ArrowLeft size={17} />上一步</button>
            ) : <span className="ob-foot-note">大约需要 2 分钟</span>}
            <div className="ob-foot-actions">
              {step === 0 ? <span className="ob-foot-note">已有档案？完成首次设置后，数据会保存在当前浏览器。</span> : null}
              {step < STEPS.length - 1 ? (
                <button type="button" className="btn btn-primary" onClick={next}>继续 <ArrowRight size={17} /></button>
              ) : (
                <button type="button" className="btn btn-primary btn-lg" onClick={submit} disabled={busy}>
                  {busy ? '正在计算与搭配…' : '生成今天的饮食清单'} <ArrowRight size={18} />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="ob-legal">继续即表示你理解：营养与消耗数值均为基于人群公式的估算，实际需求因个体差异而不同。</p>
      </main>
    </div>
  );
}
