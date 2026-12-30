import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { formatFoodAmount } from '../domain/nutrition';
import type { Food, MealSlot } from '../domain/types';
import type { ProfileDraft } from '../domain/profile';
import {
  ACTIVITY_LEVEL_DESC, ACTIVITY_LEVEL_LABEL, ALLERGEN_LABEL, ALLERGEN_LIST, COOK_TIME_LABEL, COOK_TIME_LIST,
  CULTURAL_LABEL, DIET_LABEL, DIET_OPTION_DESC, FLAVOR_LABEL, FLAVOR_LIST, GOAL_DESC, GOAL_LABEL,
  MEAL_SLOT_LABEL, MEAL_SLOTS, TIMING_DESC, TIMING_LABEL,
} from '../domain/constants';
import { ACTIVITIES } from '../domain/activities';
import type { ActivityLevel, Allergen, CookTime, CulturalRestriction, DietType, Experience, FlavorTag, Goal, Sex, TrainingTiming } from '../domain/types';

export interface SectionProps {
  draft: ProfileDraft;
  onChange: (patch: Partial<ProfileDraft>) => void;
}

const numText = (v: number | null | undefined): string => (v == null || v === 0 || !Number.isFinite(v) ? '' : String(v));
const toNum = (text: string): number => (text.trim() === '' ? 0 : Number(text));
const toOptNum = (text: string): number | null => (text.trim() === '' ? null : Number(text));

export function BasicSection({ draft, onChange }: SectionProps) {
  return (
    <div className="form-grid">
      <div className="field span-2">
        <label htmlFor="pf-nickname">怎么称呼你 <span className="optional">选填</span></label>
        <input id="pf-nickname" className="input" value={draft.nickname} maxLength={20} placeholder="比如：小林"
          onChange={(e) => onChange({ nickname: e.target.value })} />
      </div>
      <div className="field">
        <span className="label">性别</span>
        <div className="choice-row" role="group" aria-label="性别">
          {(['male', 'female'] as Sex[]).map((s) => (
            <button key={s} type="button" className={`chip chip-lg ${draft.sex === s ? 'active' : ''}`} aria-pressed={draft.sex === s}
              onClick={() => onChange({ sex: s })}>{s === 'male' ? '男' : '女'}</button>
          ))}
        </div>
        <p className="hint">用于估算基础代谢与微量元素需要量。</p>
      </div>
      <div className="field">
        <label htmlFor="pf-age">年龄</label>
        <div className="input-unit">
          <input id="pf-age" className="input" type="number" inputMode="numeric" min={18} max={90} value={numText(draft.age)}
            onChange={(e) => onChange({ age: toNum(e.target.value) })} />
          <span>岁</span>
        </div>
        <p className="hint">面向 18–90 岁成年人。</p>
      </div>
      <div className="field">
        <label htmlFor="pf-height">身高</label>
        <div className="input-unit">
          <input id="pf-height" className="input" type="number" inputMode="decimal" min={120} max={230} value={numText(draft.heightCm)}
            onChange={(e) => onChange({ heightCm: toNum(e.target.value) })} />
          <span>cm</span>
        </div>
      </div>
      <div className="field">
        <label htmlFor="pf-weight">体重</label>
        <div className="input-unit">
          <input id="pf-weight" className="input" type="number" inputMode="decimal" min={35} max={250} value={numText(draft.weightKg)}
            onChange={(e) => onChange({ weightKg: toNum(e.target.value) })} />
          <span>kg</span>
        </div>
      </div>
      <div className="field">
        <label htmlFor="pf-waist">腰围 <span className="optional">选填</span></label>
        <div className="input-unit">
          <input id="pf-waist" className="input" type="number" inputMode="decimal" min={40} max={200} value={numText(draft.waistCm)}
            onChange={(e) => onChange({ waistCm: toOptNum(e.target.value) })} />
          <span>cm</span>
        </div>
        <p className="hint">之后复盘时用来对照变化。</p>
      </div>
      <div className="field">
        <label htmlFor="pf-bodyfat">体脂率 <span className="optional">选填</span></label>
        <div className="input-unit">
          <input id="pf-bodyfat" className="input" type="number" inputMode="decimal" min={3} max={65} value={numText(draft.bodyFatPct)}
            onChange={(e) => onChange({ bodyFatPct: toOptNum(e.target.value) })} />
          <span>%</span>
        </div>
        <p className="hint">没有可靠测量就留空，不猜。</p>
      </div>
      <div className="callout callout-soft span-2">
        <strong>关于数据</strong>
        <p>身体数据只保存在当前浏览器里，用于计算基础代谢、每日消耗和蛋白质目标；不会上传到我们的服务器。</p>
      </div>
    </div>
  );
}

export function GoalSection({ draft, onChange }: SectionProps) {
  const toggleType = (id: string) => {
    const has = draft.trainingTypes.includes(id);
    onChange({ trainingTypes: has ? draft.trainingTypes.filter((t) => t !== id) : [...draft.trainingTypes, id] });
  };
  return (
    <div className="form-stack">
      <div className="field">
        <span className="label">你现在最想达到什么？</span>
        <div className="choice-grid choice-grid-2" role="group" aria-label="目标">
          {(Object.keys(GOAL_LABEL) as Goal[]).map((g) => (
            <button key={g} type="button" className={`select-card ${draft.goal === g ? 'active' : ''}`} aria-pressed={draft.goal === g}
              onClick={() => onChange({ goal: g })}>
              <span className="select-card-title">{GOAL_LABEL[g]}</span>
              <span className="select-card-desc">{GOAL_DESC[g]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">日常活动量（不含专门训练）</span>
        <div className="choice-grid choice-grid-2" role="group" aria-label="日常活动量">
          {(Object.keys(ACTIVITY_LEVEL_LABEL) as ActivityLevel[]).map((a) => (
            <button key={a} type="button" className={`select-card select-card-sm ${draft.activityLevel === a ? 'active' : ''}`}
              aria-pressed={draft.activityLevel === a} onClick={() => onChange({ activityLevel: a })}>
              <span className="select-card-title">{ACTIVITY_LEVEL_LABEL[a]}</span>
              <span className="select-card-desc">{ACTIVITY_LEVEL_DESC[a]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="form-grid">
        <div className="field">
          <span className="label">训练经验</span>
          <div className="choice-row" role="group" aria-label="训练经验">
            {(['beginner', 'intermediate', 'advanced'] as Experience[]).map((e) => (
              <button key={e} type="button" className={`chip ${draft.experience === e ? 'active' : ''}`} aria-pressed={draft.experience === e}
                onClick={() => onChange({ experience: e })}>
                {e === 'beginner' ? '新手' : e === 'intermediate' ? '有经验' : '进阶'}
              </button>
            ))}
          </div>
          <p className="hint">新手：训练少于 6 个月；有经验：6 个月–3 年；进阶：3 年以上。</p>
        </div>
        <div className="field">
          <label htmlFor="pf-freq">每周通常训练几次？</label>
          <div className="input-unit">
            <input id="pf-freq" className="input" type="number" inputMode="numeric" min={0} max={7} value={numText(draft.weeklyFrequency)}
              onChange={(e) => onChange({ weeklyFrequency: toNum(e.target.value) })} />
            <span>次 / 周</span>
          </div>
          <p className="hint">用于估计你平时的活动水平，今天实际做了什么会另外记录。</p>
        </div>
      </div>

      <div className="field">
        <span className="label">常做的运动 <span className="optional">可多选</span></span>
        <div className="type-grid" role="group" aria-label="常做的运动">
          {ACTIVITIES.map((a) => {
            const active = draft.trainingTypes.includes(a.id);
            return (
              <button key={a.id} type="button" className={`type-chip ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => toggleType(a.id)}>
                <span aria-hidden="true">{a.emoji}</span><span>{a.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span className="label">通常什么时候训练？</span>
        <div className="choice-grid choice-grid-4" role="group" aria-label="通常训练时段">
          {(Object.keys(TIMING_LABEL) as TrainingTiming[]).map((t) => (
            <button key={t} type="button" className={`select-card select-card-sm ${draft.trainingTiming === t ? 'active' : ''}`}
              aria-pressed={draft.trainingTiming === t} onClick={() => onChange({ trainingTiming: t })}>
              <span className="select-card-title">{TIMING_LABEL[t]}</span>
              <span className="select-card-desc">{TIMING_DESC[t]}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DietSection({ draft, onChange }: SectionProps) {
  const toggle = <T,>(arr: T[], v: T): T[] => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  return (
    <div className="form-stack">
      <div className="field">
        <span className="label">你的饮食类型</span>
        <div className="choice-grid choice-grid-3" role="group" aria-label="饮食类型">
          {(Object.keys(DIET_LABEL) as DietType[]).map((d) => (
            <button key={d} type="button" className={`select-card ${draft.dietType === d ? 'active' : ''}`} aria-pressed={draft.dietType === d}
              onClick={() => onChange({ dietType: d })}>
              <span className="select-card-title">{DIET_LABEL[d]}</span>
              <span className="select-card-desc">{DIET_OPTION_DESC[d]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">需要严格避开的过敏原 <span className="optional">可多选，没有就跳过</span></span>
        <div className="chip-wrap" role="group" aria-label="过敏原">
          {ALLERGEN_LIST.map((a: Allergen) => {
            const active = draft.allergens.includes(a);
            return (
              <button key={a} type="button" className={`chip chip-danger ${active ? 'active' : ''}`} aria-pressed={active}
                onClick={() => onChange({ allergens: toggle(draft.allergens, a) })}>
                {active ? <Check size={14} aria-hidden="true" /> : null}{ALLERGEN_LABEL[a]}
              </button>
            );
          })}
        </div>
        <p className="hint">过敏原会被当作严格禁忌：含这些成分的菜和食材都不会进入方案。不确定是否过敏，请先咨询医生，不要靠猜。</p>
      </div>

      <div className="field">
        <span className="label">其他饮食边界 <span className="optional">可多选</span></span>
        <div className="chip-wrap" role="group" aria-label="其他饮食边界">
          <button type="button" className={`chip chip-lg ${draft.lactoseIntolerance ? 'active' : ''}`} aria-pressed={draft.lactoseIntolerance}
            onClick={() => onChange({ lactoseIntolerance: !draft.lactoseIntolerance })}>
            {draft.lactoseIntolerance ? <Check size={14} aria-hidden="true" /> : null}乳糖不耐（避开奶类）
          </button>
          {(['pork', 'beef'] as CulturalRestriction[]).map((c) => {
            const active = draft.cultural.includes(c);
            return (
              <button key={c} type="button" className={`chip chip-lg ${active ? 'active' : ''}`} aria-pressed={active}
                onClick={() => onChange({ cultural: toggle(draft.cultural, c) })}>
                {active ? <Check size={14} aria-hidden="true" /> : null}{CULTURAL_LABEL[c]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="callout callout-soft">
        <strong>边界优先于目标和口味</strong>
        <p>选择多个限制后，可搭配的菜品会变少，系统会优先保证不冲突；如果极端限制下某项目标无法完全达到，会在方案里如实告诉你是哪一项、差多少。</p>
      </div>
    </div>
  );
}

export function TasteSection({ draft, onChange, foods }: SectionProps & { foods: Food[] }) {
  const [dislikeText, setDislikeText] = useState('');
  const [slot, setSlot] = useState<MealSlot>('breakfast');
  const [foodId, setFoodId] = useState(foods[0]?.id ?? '');
  const [grams, setGrams] = useState('250');
  const [habitError, setHabitError] = useState('');

  const toggleTaste = (t: FlavorTag) => {
    const has = draft.tastes.includes(t);
    onChange({ tastes: has ? draft.tastes.filter((x) => x !== t) : [...draft.tastes, t] });
  };

  const commitDislikes = () => {
    const parts = dislikeText.split(/[,，、;；\n]+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) { setDislikeText(''); return; }
    onChange({ disliked: Array.from(new Set([...draft.disliked, ...parts])).slice(0, 30) });
    setDislikeText('');
  };

  const addHabit = () => {
    const g = Number(grams);
    const food = foods.find((f) => f.id === foodId);
    if (!food) { setHabitError('请选择一种固定吃的食物。'); return; }
    if (!Number.isFinite(g) || g < 1 || g > 3000) { setHabitError('克数请填写 1–3000 g 之间的数值。'); return; }
    const habit = {
      id: `habit-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      foodId, grams: Math.round(g), slot, createdAt: new Date().toISOString(),
    };
    onChange({ habits: [...draft.habits, habit] });
    setHabitError('');
  };

  return (
    <div className="form-stack">
      <div className="field">
        <span className="label">你平时喜欢什么口味？ <span className="optional">可多选</span></span>
        <div className="chip-wrap" role="group" aria-label="口味">
          {FLAVOR_LIST.map((f) => {
            const active = draft.tastes.includes(f);
            return (
              <button key={f} type="button" className={`chip chip-lg ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => toggleTaste(f)}>
                {active ? <Check size={14} aria-hidden="true" /> : null}{FLAVOR_LABEL[f]}
              </button>
            );
          })}
        </div>
        <p className="hint">口味只是偏好排序，不会盖过安全边界和营养目标。</p>
      </div>

      <div className="field">
        <span className="label">今天有多长时间做饭？</span>
        <div className="choice-row" role="group" aria-label="做饭时间">
          {COOK_TIME_LIST.map((c: CookTime) => (
            <button key={c} type="button" className={`chip chip-lg ${draft.cookTime === c ? 'active' : ''}`} aria-pressed={draft.cookTime === c}
              onClick={() => onChange({ cookTime: c })}>{COOK_TIME_LABEL[c]}</button>
          ))}
        </div>
        <p className="hint">时间紧时会优先安排更快的菜；如果某道菜实在超过时间，会放宽限制并在方案里注明。</p>
      </div>

      <div className="field">
        <span className="label">不想吃的东西 <span className="optional">选填</span></span>
        <div className="inline-add">
          <input id="pf-dislike" className="input" placeholder="比如：香菜、洋葱、肥肉（回车或逗号分隔）" value={dislikeText} maxLength={60}
            onChange={(e) => setDislikeText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',' || e.key === '，') { e.preventDefault(); commitDislikes(); } }}
            onBlur={commitDislikes} />
          <button type="button" className="btn btn-soft" onClick={commitDislikes}><Plus size={16} />添加</button>
        </div>
        {draft.disliked.length > 0 ? (
          <div className="chip-wrap chip-wrap-tight">
            {draft.disliked.map((d) => (
              <span key={d} className="tag tag-removable">
                {d}
                <button type="button" aria-label={`移除 ${d}`} onClick={() => onChange({ disliked: draft.disliked.filter((x) => x !== d) })}><X size={12} /></button>
              </span>
            ))}
          </div>
        ) : <p className="hint">不喜欢的词会尽量避开含这些词的菜；极端情况下会优先保证营养和安全。</p>}
      </div>

      <div className="field habit-editor">
        <span className="label">每天固定会吃的东西 <span className="optional">选填</span></span>
        <p className="hint">比如每天早上的牛奶、咖啡或蛋白粉。固定习惯每天会放进指定餐次并计入总目标，不需要每天重新输入。</p>
        {foods.length > 0 ? (
          <>
            <div className="habit-add-row">
              <select className="input" aria-label="固定习惯的餐次" value={slot} onChange={(e) => setSlot(e.target.value as MealSlot)}>
                {MEAL_SLOTS.map((s) => <option key={s} value={s}>{MEAL_SLOT_LABEL[s]}</option>)}
              </select>
              <select className="input habit-food-select" aria-label="固定习惯的食物" value={foodId} onChange={(e) => setFoodId(e.target.value)}>
                {foods.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <div className="input-unit habit-grams">
                <input className="input" type="number" inputMode="numeric" min={1} max={3000} aria-label="固定习惯克数" value={grams}
                  onChange={(e) => setGrams(e.target.value)} />
                <span>g</span>
              </div>
              <button type="button" className="btn btn-soft" onClick={addHabit}><Plus size={16} />添加</button>
            </div>
            {habitError ? <p className="field-error" role="alert">{habitError}</p> : null}
            {draft.habits.length > 0 ? (
              <ul className="habit-list">
                {draft.habits.map((h) => {
                  const f = foods.find((x) => x.id === h.foodId);
                  return (
                    <li key={h.id} className="habit-row">
                      <span>{MEAL_SLOT_LABEL[h.slot]} · {f?.name ?? '未知食物'} · {formatFoodAmount(f?.name ?? '', h.grams, f?.unit)}</span>
                      <button type="button" className="icon-btn icon-btn-sm" aria-label="移除固定习惯" onClick={() => onChange({ habits: draft.habits.filter((x) => x.id !== h.id) })}><X size={14} /></button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="hint">还没有添加固定习惯。</p>}
          </>
        ) : <p className="hint">食物库为空，暂时无法添加固定习惯。</p>}
      </div>
    </div>
  );
}

export function ReviewSummary({ draft, foods }: { draft: ProfileDraft; foods: Food[] }) {
  const foodName = (id: string) => foods.find((f) => f.id === id)?.name ?? id;
  return (
    <div className="review-grid">
      <section className="review-card">
        <h3>身体基础</h3>
        <dl>
          <div><dt>性别 / 年龄</dt><dd>{draft.sex === 'male' ? '男' : '女'} · {numText(draft.age) || '–'} 岁</dd></div>
          <div><dt>身高 / 体重</dt><dd>{numText(draft.heightCm) || '–'} cm · {numText(draft.weightKg) || '–'} kg</dd></div>
          <div><dt>腰围 / 体脂</dt><dd>{draft.waistCm ? `${draft.waistCm} cm` : '未填'} · {draft.bodyFatPct ? `${draft.bodyFatPct}%` : '未填'}</dd></div>
        </dl>
      </section>
      <section className="review-card">
        <h3>目标与活动</h3>
        <dl>
          <div><dt>目标</dt><dd>{GOAL_LABEL[draft.goal]}</dd></div>
          <div><dt>日常活动量</dt><dd>{ACTIVITY_LEVEL_LABEL[draft.activityLevel]}</dd></div>
          <div><dt>平时训练</dt><dd>{draft.weeklyFrequency > 0 ? `每周 ${draft.weeklyFrequency} 次` : '暂无固定训练'}{draft.trainingTypes.length > 0 ? ` · ${draft.trainingTypes.slice(0, 3).map((id) => ACTIVITIES.find((a) => a.id === id)?.name ?? id).join('、')}${draft.trainingTypes.length > 3 ? ' 等' : ''}` : ''}</dd></div>
          <div><dt>训练时段</dt><dd>{TIMING_LABEL[draft.trainingTiming]}</dd></div>
        </dl>
      </section>
      <section className="review-card">
        <h3>饮食边界</h3>
        <dl>
          <div><dt>饮食类型</dt><dd>{DIET_LABEL[draft.dietType]}</dd></div>
          <div><dt>过敏原</dt><dd>{draft.allergens.length > 0 ? draft.allergens.map((a) => ALLERGEN_LABEL[a]).join('、') : '无'}</dd></div>
          <div><dt>其他</dt><dd>{[draft.lactoseIntolerance ? '乳糖不耐' : '', ...draft.cultural.map((c) => CULTURAL_LABEL[c])].filter(Boolean).join('、') || '无'}</dd></div>
        </dl>
      </section>
      <section className="review-card">
        <h3>口味与习惯</h3>
        <dl>
          <div><dt>喜欢的口味</dt><dd>{draft.tastes.length > 0 ? draft.tastes.map((t) => FLAVOR_LABEL[t]).join('、') : '不限'}</dd></div>
          <div><dt>做饭时间</dt><dd>{COOK_TIME_LABEL[draft.cookTime]}</dd></div>
          <div><dt>不想吃</dt><dd>{draft.disliked.length > 0 ? draft.disliked.join('、') : '无'}</dd></div>
          <div><dt>固定习惯</dt><dd>{draft.habits.length > 0 ? draft.habits.map((h) => `${MEAL_SLOT_LABEL[h.slot]} ${foodName(h.foodId)} ${h.grams}g`).join('；') : '无'}</dd></div>
        </dl>
      </section>
    </div>
  );
}
