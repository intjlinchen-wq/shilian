import { useState } from 'react';
import {
  Check, HeartPulse, Plus, RotateCcw, Save, Search, ShieldCheck, Trash2, UserRound, X,
} from 'lucide-react';
import { useToast } from '../components/common';
import { BasicSection, DietSection, GoalSection, TasteSection } from '../components/ProfileFields';
import { ACTIVITY_LEVEL_LABEL, GOAL_LABEL, MEAL_SLOTS, MEAL_SLOT_LABEL } from '../domain/constants';
import { formatFoodAmount } from '../domain/nutrition';
import { foodEmoji, searchFoods } from '../domain/planning';
import { defaultProfileDraft, validateProfileDraft, type ProfileDraft } from '../domain/profile';
import type { Food, Habit, MealSlot, UserProfile } from '../domain/types';
import { allFoods, getTodayPlan, foodIndexFor, saveProfile, useAppState } from '../state/store';

type ProfileTab = 'basic' | 'goal' | 'diet' | 'taste';
const TABS: { id: ProfileTab; label: string; hint: string }[] = [
  { id: 'basic', label: '身体基础', hint: '用于估算基础代谢与日常消耗' },
  { id: 'goal', label: '目标与节奏', hint: '决定热量方向和训练强度起点' },
  { id: 'diet', label: '饮食边界', hint: '过敏原、饮食类型与忌口' },
  { id: 'taste', label: '口味与习惯', hint: '让方案更像你平时会吃的东西' },
];

function toDraft(p: UserProfile): ProfileDraft {
  const { seed, onboardedAt, healthScreenedAt, updatedAt, ...rest } = p;
  void seed; void onboardedAt; void healthScreenedAt; void updatedAt;
  return rest;
}

export function ProfilePage() {
  const state = useAppState();
  const toast = useToast();
  const profile = state.profile;
  const foods = allFoods(state);
  const foodIndex = foodIndexFor(state);
  const plan = getTodayPlan(state);

  const [draft, setDraft] = useState<ProfileDraft>(() => (profile ? toDraft(profile) : defaultProfileDraft()));
  const [tab, setTab] = useState<ProfileTab>('basic');

  const [habitQuery, setHabitQuery] = useState('');
  const [habitFood, setHabitFood] = useState<Food | null>(null);
  const [habitGrams, setHabitGrams] = useState('200');
  const [habitSlot, setHabitSlot] = useState<MealSlot>('breakfast');

  if (!profile) return null;

  const onChange = (patch: Partial<ProfileDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const habitResults = habitQuery.trim() ? searchFoods(foods, habitQuery, 8) : foods.slice(0, 8);

  const pickHabitFood = (f: Food) => {
    setHabitFood(f);
    setHabitGrams(String(Math.round(f.unit?.grams ?? 200)));
  };

  const addHabit = () => {
    if (!habitFood) { toast('先搜索并选择一种每天都会吃的食物。', 'info'); return; }
    const grams = Number(habitGrams);
    if (!Number.isFinite(grams) || grams < 1 || grams > 2000) { toast('固定习惯的份量请填写 1–2000 g 之间的数字。', 'error'); return; }
    if (draft.habits.some((h) => h.foodId === habitFood.id && h.slot === habitSlot)) { toast('这个餐次里已经有同样的固定习惯了。', 'info'); return; }
    const habit: Habit = {
      id: `habit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      foodId: habitFood.id, grams: Math.round(grams), slot: habitSlot, createdAt: new Date().toISOString(),
    };
    onChange({ habits: [...draft.habits, habit] });
    setHabitFood(null); setHabitQuery('');
    toast('已加入固定习惯草稿，记得点右上角「保存档案」，才会应用到今日方案。', 'success');
  };

  const updateHabit = (id: string, patch: Partial<Habit>) => onChange({ habits: draft.habits.map((h) => (h.id === id ? { ...h, ...patch } : h)) });
  const removeHabit = (id: string) => onChange({ habits: draft.habits.filter((h) => h.id !== id) });

  const reset = () => {
    setDraft(toDraft(profile));
    toast('已恢复到上次保存的档案内容。', 'info');
  };

  const save = () => {
    const error = validateProfileDraft(draft);
    if (error) { toast(error, 'error'); return; }
    const res = saveProfile(draft);
    if (!res.ok) { toast(res.error ?? '保存失败。', 'error'); return; }
    if (res.notices && res.notices.length > 0) toast(res.notices.join(' '), 'info');
    else toast('档案已保存，今日未吃的餐次已按新信息刷新；已吃餐次保持不变。', 'success');
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow"><UserRound size={14} aria-hidden="true" />我的档案</p>
          <h1>让方案更懂你的<br className="hide-desktop" />身体与习惯</h1>
          <p className="page-lead">身体数据、目标和口味都会影响今天的清单。改完并保存后，今日未吃的餐次会自动重新搭配；已经标记「已吃」的餐次不会被动。</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-soft" onClick={reset}><RotateCcw size={16} />放弃未保存的修改</button>
          <button type="button" className="btn btn-primary" onClick={save}><Save size={16} />保存档案</button>
        </div>
      </header>

      <div className="profile-layout">
        <aside className="profile-side">
          <section className="panel profile-id-card">
            <div className="id-avatar" aria-hidden="true">{profile.nickname ? profile.nickname.slice(0, 1) : '食'}</div>
            <div>
              <h3>{profile.nickname || '我的档案'}</h3>
              <p>{GOAL_LABEL[profile.goal]} · {ACTIVITY_LEVEL_LABEL[profile.activityLevel]}</p>
            </div>
            <dl className="facts-list">
              <div><dt>年龄 / 身高</dt><dd>{profile.age} 岁 · {profile.heightCm} cm</dd></div>
              <div><dt>最近评估体重</dt><dd>{profile.weightKg} kg</dd></div>
              <div><dt>每周训练</dt><dd>{profile.weeklyFrequency} 次 · {profile.trainingTiming === 'morning' ? '早上' : profile.trainingTiming === 'evening' ? '晚上' : profile.trainingTiming === 'afternoon' ? '下午' : '时间不固定'}</dd></div>
              <div><dt>固定习惯</dt><dd>{profile.habits.length} 项</dd></div>
            </dl>
            <p className="hint">这里显示的是上次保存的状态。编辑中的内容需要点击「保存档案」才会生效。</p>
          </section>

          <nav className="profile-tabs" aria-label="档案分区">
            {TABS.map((t) => (
              <button key={t.id} type="button" className={`profile-tab ${tab === t.id ? 'active' : ''}`} aria-current={tab === t.id ? 'step' : undefined} onClick={() => setTab(t.id)}>
                <span className="profile-tab-main">{t.label}</span>
                <small>{t.hint}</small>
              </button>
            ))}
          </nav>

          <div className="disclaimer-mini"><ShieldCheck size={15} aria-hidden="true" /><p>这是基于常见营养学公式的估算工具，不是医学诊断或个体化处方。孕期、哺乳期、未成年人或有进食障碍、慢性病、明显不适者，请先咨询医生或注册营养师。</p></div>
        </aside>

        <div className="profile-main">
          <section className="panel profile-form-panel">
            {tab === 'basic' ? <BasicSection draft={draft} onChange={onChange} /> : null}
            {tab === 'goal' ? <GoalSection draft={draft} onChange={onChange} /> : null}
            {tab === 'diet' ? <DietSection draft={draft} onChange={onChange} /> : null}
            {tab === 'taste' ? (
              <>
                <TasteSection draft={draft} onChange={onChange} foods={foods} />
                <div className="habit-editor">
                  <div className="divider-head"><span className="eyebrow">每天都会吃的东西</span><h3>固定习惯</h3></div>
                  <p className="hint">把每天几乎都会吃的东西（比如早晨一杯牛奶、一个水煮蛋）设成固定习惯。它们会自动出现在每天的清单里，不需要每天重新选择；如果某天没吃，可以在「调整今天」里关掉。</p>

                  {draft.habits.length > 0 ? (
                    <ul className="habit-edit-list">
                      {draft.habits.map((h) => {
                        const f = foodIndex[h.foodId];
                        return (
                          <li key={h.id} className="habit-edit-row">
                            <span className="pick-emoji" aria-hidden="true">{f ? foodEmoji(f) : '🍽️'}</span>
                            <div className="habit-edit-name"><strong>{f?.name ?? '未知食物'}</strong><small>折合约 {formatFoodAmount(f?.name ?? '', h.grams, f?.unit).replace(/^约\s*/, '')}</small></div>
                            <select className="input input-sm" aria-label="固定习惯餐次" value={h.slot} onChange={(e) => updateHabit(h.id, { slot: e.target.value as MealSlot })}>
                              {MEAL_SLOTS.map((s) => <option key={s} value={s}>{MEAL_SLOT_LABEL[s]}</option>)}
                            </select>
                            <div className="input-unit habit-grams"><input className="input input-sm" type="number" inputMode="numeric" min={1} max={2000} aria-label={`${f?.name ?? '固定习惯'}的克数`} value={h.grams} onChange={(e) => updateHabit(h.id, { grams: Number(e.target.value) || 0 })} /><span>g</span></div>
                            <button type="button" className="icon-btn" aria-label={`移除固定习惯 ${f?.name ?? ''}`} onClick={() => removeHabit(h.id)}><Trash2 size={15} /></button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="soft-empty">还没有固定习惯。没有也没关系——不是每个人都必须每天吃同样的东西。</p>}

                  <div className="habit-add-box">
                    <h4><Plus size={16} aria-hidden="true" />添加一项固定习惯</h4>
                    <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" aria-label="搜索常吃的食物" placeholder="搜索食物：牛奶、鸡蛋、豆浆、咖啡…" value={habitQuery} onChange={(e) => setHabitQuery(e.target.value)} /></div>
                    <p className="hint">{habitQuery.trim() ? '下面是匹配的食物，点一项来选中。' : '还没输入关键词？先从几样常见食物里选，或者直接搜索。'}</p>
                    <ul className="pick-list pick-list-compact">
                      {habitResults.map((f) => (
                        <li key={f.id}>
                          <button type="button" className={`pick-row ${habitFood?.id === f.id ? 'active' : ''}`} aria-pressed={habitFood?.id === f.id} onClick={() => pickHabitFood(f)}>
                            <span className="pick-emoji" aria-hidden="true">{foodEmoji(f)}</span>
                            <span className="pick-main"><strong>{f.name}</strong><small>{f.per100.kcal} kcal / 100 g · 蛋白质 {f.per100.protein} g</small></span>
                            <span className="pick-side">{habitFood?.id === f.id ? <Check size={16} aria-label="已选中" /> : null}</span>
                          </button>
                        </li>
                      ))}
                      {habitResults.length === 0 ? <li><p className="soft-empty">没有匹配的食物，换个关键词试试。</p></li> : null}
                    </ul>
                    {habitFood ? (
                      <div className="habit-confirm-row">
                        <span className="habit-picked"><strong>{habitFood.name}</strong> 已选中</span>
                        <select className="input input-sm" aria-label="放进哪个餐次" value={habitSlot} onChange={(e) => setHabitSlot(e.target.value as MealSlot)}>
                          {MEAL_SLOTS.map((s) => <option key={s} value={s}>{MEAL_SLOT_LABEL[s]}</option>)}
                        </select>
                        <div className="input-unit"><input className="input input-sm" type="number" min={1} max={2000} aria-label="每次吃多少克" value={habitGrams} onChange={(e) => setHabitGrams(e.target.value)} /><span>g</span></div>
                        <button type="button" className="btn btn-primary btn-sm" onClick={addHabit}><Plus size={15} />加入草稿</button>
                        <button type="button" className="icon-btn" aria-label="取消选中食物" onClick={() => setHabitFood(null)}><X size={15} /></button>
                      </div>
                    ) : null}
                  </div>
                  {profile.habits.length !== draft.habits.length ? <p className="callout callout-warm"><HeartPulse size={16} aria-hidden="true" /> 固定习惯有改动。保存后，今日清单会自动加入新增的习惯、移除已删除的习惯（已吃餐次内的食物会保留为记录）。</p> : null}
                </div>
              </>
            ) : null}
          </section>

          <div className="profile-foot-actions">
            {plan ? <span className="hint">保存后，今天未吃的餐次会按新档案重新搭配。</span> : <span className="hint">保存后会生成今日方案。</span>}
            <div className="profile-foot-btns">
              <button type="button" className="btn btn-soft" onClick={reset}><RotateCcw size={16} />放弃修改</button>
              <button type="button" className="btn btn-primary" onClick={save}><Save size={16} />保存档案</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
