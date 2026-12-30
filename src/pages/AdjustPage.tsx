import { useState } from 'react';
import {
  Bot, Check, ChevronRight, Dumbbell, Flame, Plus, RefreshCw, RotateCcw, Search, Sparkles, Trash2, Undo2, Utensils, X,
} from 'lucide-react';
import { useToast } from '../components/common';
import type { AppTab } from '../appTabs';
import { ACTIVITIES, ACTIVITY_MAP } from '../domain/activities';
import { aiExplainPlan, aiParseAdjustment, aiSuggestMicroAdjustment, AI_HAS_KEY, type MicroSuggestionResult } from '../services/llm';
import {
  FLAVOR_LABEL, GOAL_LABEL, INTENSITY_DESC, INTENSITY_LABEL, MEAL_SLOTS, MEAL_SLOT_LABEL,
  MEAL_ROLE_EMOJI, TIMING_DESC, TIMING_LABEL, TIMING_LIST,
} from '../domain/constants';
import { formatDateCn, formatTime } from '../domain/dates';
import { fmt, formatFoodAmount, formatKcal } from '../domain/nutrition';
import { foodEmoji, getEatenSlots, searchFoods, searchRecipes } from '../domain/planning';
import {
  addExtraFromFood, addExtraFromRecipe, addTrainingSession, applyAiOverride, clearAiOverride, foodIndexFor, getTodayPlan,
  removeExtraIntake, removeTrainingSession, resetTodayMenu, rerollToday, setAiExplanation, setTrainingTiming, toggleHabitToday,
  updateToday, updateTrainingSession, useAppState, allFoods, allRecipes, todayKey,
} from '../state/store';
import type { ChangeResult } from '../state/store';
import type { AiAdjustPayload } from '../domain/aiGuard';
import { describeAdjustmentPreview, trainingDayFromAdjust } from '../domain/aiGuard';
import type { Food, Intensity, MealSlot, Recipe, TrainingSession, TrainingTiming } from '../domain/types';

const INTENSITY_OPTIONS: Intensity[] = ['easy', 'moderate', 'hard'];

function SessionRow({ session, onRun }: { session: TrainingSession; onRun: (res: ChangeResult, okMsg?: string) => boolean }) {
  const [minutes, setMinutes] = useState(String(session.minutes));
  const activity = ACTIVITY_MAP[session.activityId] ?? ACTIVITY_MAP.other;
  const commitMinutes = () => {
    const m = Math.round(Number(minutes));
    if (m === session.minutes) return;
    if (!Number.isFinite(m) || m < 5 || m > 600) { onRun({ ok: false, error: '运动时长请填写 5–600 分钟之间。' }); setMinutes(String(session.minutes)); return; }
    const ok = onRun(updateTrainingSession(session.id, { minutes: m }), '训练时长已更新，餐盘已重新计算。');
    if (!ok) setMinutes(String(session.minutes));
  };
  return (
    <li className="session-row">
      <span className="session-emoji" aria-hidden="true">{activity.emoji}</span>
      <div className="session-edit">
        <select className="input input-sm" aria-label="运动项目" value={session.activityId}
          onChange={(e) => onRun(updateTrainingSession(session.id, { activityId: e.target.value }), '运动项目已更新，餐盘已重新计算。')}>
          {ACTIVITIES.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <div className="session-row-controls">
          <div className="input-unit session-minutes">
            <input className="input input-sm" type="number" inputMode="numeric" min={5} max={600} aria-label="运动时长（分钟）" value={minutes}
              onChange={(e) => setMinutes(e.target.value)} onBlur={commitMinutes} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            <span>分钟</span>
          </div>
          <div className="choice-row" role="group" aria-label="运动强度">
            {INTENSITY_OPTIONS.map((i) => (
              <button key={i} type="button" title={INTENSITY_DESC[i]} className={`chip chip-sm ${session.intensity === i ? 'active' : ''}`} aria-pressed={session.intensity === i}
                onClick={() => { if (session.intensity !== i) onRun(updateTrainingSession(session.id, { intensity: i }), '运动强度已更新，餐盘已重新计算。'); }}>{INTENSITY_LABEL[i]}</button>
            ))}
          </div>
          <button type="button" className="icon-btn" aria-label={`删除运动 ${activity.name}`} onClick={() => onRun(removeTrainingSession(session.id), '已删除这项运动并重新计算。')}><Trash2 size={15} /></button>
        </div>
      </div>
    </li>
  );
}

export function AdjustPage({ onNavigate }: { onNavigate: (tab: AppTab) => void }) {
  const state = useAppState();
  const toast = useToast();
  const plan = getTodayPlan(state);
  const profile = state.profile;

  const [actId, setActId] = useState('strength');
  const [mins, setMins] = useState('30');
  const [intensity, setIntensity] = useState<Intensity>('moderate');

  const [extraMode, setExtraMode] = useState<'food' | 'recipe'>('food');
  const [extraQuery, setExtraQuery] = useState('');
  const [pickedFood, setPickedFood] = useState<Food | null>(null);
  const [pickedRecipe, setPickedRecipe] = useState<Recipe | null>(null);
  const [extraAmount, setExtraAmount] = useState('100');

  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState<'' | 'parse' | 'micro' | 'explain'>('');
  const [aiError, setAiError] = useState('');
  const [pending, setPending] = useState<{ payload: AiAdjustPayload; preview: string } | null>(null);
  const [pendingMicro, setPendingMicro] = useState<MicroSuggestionResult | null>(null);

  const run = (res: ChangeResult, okMsg?: string): boolean => {
    if (res.ok) {
      if (res.notices && res.notices.length > 0) toast(res.notices.join(' '), 'info');
      else if (okMsg) toast(okMsg, 'success');
    } else toast(res.error ?? '操作没有成功，请稍后再试。', 'error');
    return res.ok;
  };

  if (!profile || !plan) {
    return <div className="page"><div className="empty-state"><h2>今天还没有可调整的方案</h2><p>请先在「今日方案」里生成今天的清单。</p><button type="button" className="btn btn-primary" onClick={() => onNavigate('today')}>去今日方案</button></div></div>;
  }

  const foods = allFoods(state);
  const recipes = allRecipes(state);
  const index = foodIndexFor(state);
  const hasAi = AI_HAS_KEY(state.settings.ai) && !!state.settings.ai.baseUrl.trim() && !!state.settings.ai.model.trim();
  const extraFoodResults = extraMode === 'food' ? (extraQuery.trim() ? searchFoods(foods, extraQuery, 8) : foods.slice(0, 8)) : [];
  const extraRecipeResults = extraMode === 'recipe' ? (extraQuery.trim() ? searchRecipes(recipes, foods, extraQuery, 6) : recipes.slice(0, 6)) : [];
  const eatenCount = getEatenSlots(plan).length;
  const trainingTotals = plan.training.sessions.reduce((n, s) => n + s.minutes, 0);

  const switchExtraMode = (m: 'food' | 'recipe') => { setExtraMode(m); setExtraQuery(''); setPickedFood(null); setPickedRecipe(null); };

  const pickFood = (f: Food) => { setPickedFood(f); setPickedRecipe(null); setExtraAmount(String(Math.round(f.unit?.grams ?? 100))); };
  const pickRecipe = (r: Recipe) => { setPickedRecipe(r); setPickedFood(null); setExtraAmount('1'); };

  const addExtra = () => {
    if (pickedFood) {
      if (run(addExtraFromFood(pickedFood, Number(extraAmount)))) {
        toast(`已记录额外摄入：${pickedFood.name}。未吃餐次已温和回调。`, 'success');
        setPickedFood(null); setExtraQuery('');
      }
    } else if (pickedRecipe) {
      if (run(addExtraFromRecipe(pickedRecipe, Number(extraAmount)))) {
        toast(`已记录额外摄入：${pickedRecipe.name}。未吃餐次已温和回调。`, 'success');
        setPickedRecipe(null); setExtraQuery('');
      }
    } else toast('先从搜索结果里选一种食物或一道菜。', 'info');
  };

  const askAi = async () => {
    setAiError('');
    if (!aiText.trim()) { setAiError('先用一句话告诉 AI 想怎么调整，比如“今天太累，把训练改轻松一点”。'); return; }
    setAiBusy('parse');
    try {
      const payload = await aiParseAdjustment(state.settings.ai, aiText, plan, foods, todayKey());
      setPending({ payload, preview: describeAdjustmentPreview(payload, plan.profileSnapshot) });
      setPendingMicro(null);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 请求失败，请稍后再试，或使用上方的结构化选项。');
    } finally { setAiBusy(''); }
  };

  const applyPending = () => {
    if (!pending) return;
    const { payload, preview } = pending;
    if (payload.intent === 'update_training' && payload.training) {
      const training = trainingDayFromAdjust(payload.training, plan.training);
      if (run(updateToday({ training, log: { title: 'AI 调整训练', detail: preview } }), '已按你的确认更新今天的训练。')) setPending(null);
    } else if (payload.intent === 'add_food' && payload.food) {
      const found = searchFoods(foods, payload.food.query, 1)[0];
      if (!found) { setAiError(`食物库里没有找到“${payload.food.query}”。请用上面的搜索手动记录，或换一种说法。`); setPending(null); return; }
      if (run(addExtraFromFood(found, payload.food.grams))) { toast(`已按确认记录：${found.name}。`, 'success'); setPending(null); }
    } else if (payload.intent === 'mark_meals' && payload.markEaten && payload.markEaten.length > 0) {
      const merged = Array.from(new Set<MealSlot>([...getEatenSlots(plan), ...payload.markEaten]));
      if (run(updateToday({ eatenSlots: merged, log: { title: 'AI 标记已吃', detail: preview } }), '已按你的确认标记餐次。')) setPending(null);
    } else {
      setPending(null);
      toast(payload.reply || '这句话里没有可以执行的调整，AI 只做了回复。', 'info');
    }
  };

  const askMicro = async () => {
    setAiError(''); setAiBusy('micro'); setPending(null);
    try {
      const res = await aiSuggestMicroAdjustment(state.settings.ai, plan);
      setPendingMicro(res);
    } catch (err) { setAiError(err instanceof Error ? err.message : 'AI 请求失败。'); } finally { setAiBusy(''); }
  };

  const askExplain = async () => {
    setAiError(''); setAiBusy('explain');
    try {
      const res = await aiExplainPlan(state.settings.ai, plan);
      setAiExplanation({ ...res.payload, model: res.model });
      toast('AI 的解读已生成，可在「今日方案」里查看。', 'success');
    } catch (err) { setAiError(err instanceof Error ? err.message : 'AI 请求失败。'); } finally { setAiBusy(''); }
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow"><RefreshCw size={14} aria-hidden="true" />调整今天 · {formatDateCn(plan.date, true)}</p>
          <h1>今天的安排，<br className="hide-desktop" />还可以再准一点</h1>
          <p className="page-lead">改了运动、加了餐或想换口味，都在这里。已标记「已吃」的餐次会保持锁定，不会被重配。</p>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-soft" onClick={() => run(rerollToday(), '已换一批菜品，已吃的餐次保持不变。')}><RefreshCw size={16} />换一批</button>
          <button type="button" className="btn btn-soft" onClick={() => run(resetTodayMenu(), '已恢复默认搭配。')}><RotateCcw size={16} />恢复默认</button>
          <button type="button" className="btn btn-primary" onClick={() => onNavigate('today')}><Utensils size={16} />查看今日清单</button>
        </div>
      </header>

      <div className="adjust-grid">
        <div className="adjust-main">
          <section className="panel">
            <div className="panel-head">
              <div><p className="eyebrow">第 1 步</p><h2><Dumbbell size={20} aria-hidden="true" />今天实际做了什么运动</h2></div>
              <span className="badge badge-neutral">{plan.training.sessions.length} 项 · 共 {trainingTotals} 分钟</span>
            </div>
            {plan.training.sessions.length > 0 ? (
              <ul className="session-edit-list">
                {plan.training.sessions.map((s) => <SessionRow key={s.id} session={s} onRun={run} />)}
              </ul>
            ) : (
              <div className="soft-empty"><span aria-hidden="true">🛋️</span><p>现在按休息日安排。如果今天其实练了，在下面记一项，热量和餐次会重新算。</p></div>
            )}

            <div className="training-add">
              <h4><Plus size={16} aria-hidden="true" />记一项今天的运动</h4>
              <div className="training-add-row">
                <select className="input" aria-label="运动项目" value={actId} onChange={(e) => setActId(e.target.value)}>
                  {ACTIVITIES.map((a) => <option key={a.id} value={a.id}>{a.emoji} {a.name}</option>)}
                </select>
                <div className="input-unit training-mins">
                  <input className="input" type="number" inputMode="numeric" min={5} max={600} aria-label="运动时长（分钟）" value={mins} onChange={(e) => setMins(e.target.value)} />
                  <span>分钟</span>
                </div>
                <button type="button" className="btn btn-primary" onClick={() => { if (run(addTrainingSession(actId, Number(mins), intensity), '已记录这项运动，并按今天的新消耗重新计算。')) setMins('30'); }}><Plus size={16} />记录运动</button>
              </div>
              <div className="intensity-row">
                <span className="label-inline">自觉强度</span>
                <div className="choice-row" role="group" aria-label="自觉强度">
                  {INTENSITY_OPTIONS.map((i) => (
                    <button key={i} type="button" className={`chip ${intensity === i ? 'active' : ''}`} aria-pressed={intensity === i} title={INTENSITY_DESC[i]} onClick={() => setIntensity(i)}>{INTENSITY_LABEL[i]}</button>
                  ))}
                </div>
                <span className="hint inline-hint">{INTENSITY_DESC[intensity]}。</span>
              </div>
              <p className="hint">消耗按运动 MET 公式估算净训练消耗；时长 5–600 分钟，一天最多 8 项。</p>
            </div>

            <div className="field timing-field">
              <span className="label">今天什么时候训练？</span>
              <div className="choice-grid choice-grid-4" role="group" aria-label="今天训练时段">
                {TIMING_LIST.map((t: TrainingTiming) => (
                  <button key={t} type="button" className={`select-card select-card-sm ${plan.training.timing === t ? 'active' : ''}`} aria-pressed={plan.training.timing === t}
                    onClick={() => { if (plan.training.timing !== t) run(setTrainingTiming(t), '训练时段已更新，餐次份量不变。'); }}>
                    <span className="select-card-title">{TIMING_LABEL[t]}</span>
                    <span className="select-card-desc">{TIMING_DESC[t]}</span>
                  </button>
                ))}
              </div>
              <p className="hint">时段影响训练前后的餐次建议，不改变热量与营养素目标。</p>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <div><p className="eyebrow">第 2 步</p><h2><Check size={20} aria-hidden="true" />按你的实际进度来</h2></div>
            </div>
            <div className="adjust-two-col">
              <div>
                <h4>固定习惯今天吃了吗？</h4>
                {profile.habits.length === 0 ? <p className="hint">档案里还没有固定习惯。每天都会吃的东西（比如早晨的牛奶或咖啡）可以在「我的档案」里添加，之后不用每天重复记录。</p> : (
                  <ul className="habit-toggle-list">
                    {profile.habits.map((h) => {
                      const active = plan.habitIds.includes(h.id);
                      const food = index[h.foodId];
                      return (
                        <li key={h.id}>
                          <button type="button" className={`habit-toggle ${active ? 'on' : ''}`} aria-pressed={active} onClick={() => run(toggleHabitToday(h.id), active ? '今天这项固定习惯已关闭。' : '今天这项固定习惯已加入餐单。')}>
                            <span className="toggle-dot" aria-hidden="true">{active ? <Check size={13} /> : null}</span>
                            <span><strong>{food?.name ?? '未知食物'}</strong><small>{MEAL_SLOT_LABEL[h.slot]} · {formatFoodAmount(food?.name ?? '', h.grams, food?.unit)}</small></span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button type="button" className="text-btn" onClick={() => onNavigate('profile')}>管理固定习惯 <ChevronRight size={14} /></button>
              </div>
              <div>
                <h4>今天已经吃了哪些餐？</h4>
                <p className="hint">在「今日方案」每张餐卡右上角点「标记已吃」。已吃的餐次会被锁定，换菜或调整训练时不会改动它们。</p>
                <div className="eaten-slots">
                  {MEAL_SLOTS.map((s) => (
                    <span key={s} className={`slot-pill ${plan.meals[s].eaten ? 'done' : ''}`}>{plan.meals[s].eaten ? <Check size={12} aria-hidden="true" /> : null}{MEAL_SLOT_LABEL[s]}</span>
                  ))}
                </div>
                <p className="hint">当前已标记 {eatenCount} / {MEAL_SLOTS.length} 个餐次。也可以在「今日方案」里标记；AI 对话同样可以帮你标记。</p>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head">
              <div><p className="eyebrow">第 3 步</p><h2><Plus size={20} aria-hidden="true" />计划之外，还吃了什么？</h2></div>
              <span className="badge badge-neutral">已记录 {plan.extraIntakes.length} 项</span>
            </div>
            <p className="hint">奶茶、同事投喂的零食、临时加的一碗饭都可以记在这里。系统会把额外摄入计入今日总量，只温和回调未吃餐次——不会让你跳餐，也不需要自责。</p>
            <div className="seg-tabs" role="tablist" aria-label="额外摄入的类型">
              <button type="button" role="tab" aria-selected={extraMode === 'food'} className={extraMode === 'food' ? 'active' : ''} onClick={() => switchExtraMode('food')}><Search size={15} aria-hidden="true" />按食物记录</button>
              <button type="button" role="tab" aria-selected={extraMode === 'recipe'} className={extraMode === 'recipe' ? 'active' : ''} onClick={() => switchExtraMode('recipe')}><Utensils size={15} aria-hidden="true" />按菜谱记录</button>
            </div>
            <div className="extra-search-row">
              <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" aria-label="搜索食物或菜谱" placeholder={extraMode === 'food' ? '搜索食物，例如：米饭、鸡蛋、酸奶…' : '搜索菜谱，例如：番茄、鸡胸、燕麦…'} value={extraQuery} onChange={(e) => setExtraQuery(e.target.value)} /></div>
              {extraQuery ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setExtraQuery('')}>清空</button> : null}
            </div>
            <p className="hint">{extraQuery.trim() ? '以下是匹配结果，点一项再填份量。' : extraMode === 'food' ? '还没有输入？先列出几样常见食物，也可以直接搜索食物库。' : '还没有输入？先列出几道菜谱，也可以直接搜索。'}</p>
            {extraMode === 'food' ? (
              extraFoodResults.length > 0 ? (
                <ul className="pick-list">
                  {extraFoodResults.map((f) => (
                    <li key={f.id}>
                      <button type="button" className={`pick-row ${pickedFood?.id === f.id ? 'active' : ''}`} aria-pressed={pickedFood?.id === f.id} onClick={() => pickFood(f)}>
                        <span className="pick-emoji" aria-hidden="true">{foodEmoji(f)}</span>
                        <span className="pick-main"><strong>{f.name}</strong><small>{f.per100.kcal} kcal / 100 g · 蛋白质 {fmt(f.per100.protein, 1)} g</small></span>
                        <span className="pick-side">{pickedFood?.id === f.id ? <Check size={16} aria-label="已选" /> : null}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="soft-empty">食物库里没有匹配「{extraQuery}」的结果。换个关键词，或去「食物与菜谱」里自己添加一种。</p>
            ) : extraRecipeResults.length > 0 ? (
              <ul className="pick-list">
                {extraRecipeResults.map((r) => (
                  <li key={r.id}>
                    <button type="button" className={`pick-row ${pickedRecipe?.id === r.id ? 'active' : ''}`} aria-pressed={pickedRecipe?.id === r.id} onClick={() => pickRecipe(r)}>
                      <span className="pick-emoji" aria-hidden="true">{MEAL_ROLE_EMOJI[r.role] ?? '🍽️'}</span>
                      <span className="pick-main"><strong>{r.name}</strong><small>{r.cookMinutes} 分钟 · {r.steps.length} 步 · {r.flavors.map((t) => FLAVOR_LABEL[t]).join(' / ') || '家常'}</small></span>
                      <span className="pick-side">{pickedRecipe?.id === r.id ? <Check size={16} aria-label="已选" /> : null}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="soft-empty">菜谱里没有匹配「{extraQuery}」的结果，换个关键词试试。</p>}

            {pickedFood || pickedRecipe ? (
              <div className="extra-confirm">
                <div>
                  <span className="label-inline">已选：{pickedFood?.name ?? pickedRecipe?.name}</span>
                  <p className="hint">{pickedFood ? `按克数记录；这份食物的常用单位是「${pickedFood.unit?.name ?? '100 g'}」。` : '按份数记录；1 份即菜谱原始搭配。'}</p>
                </div>
                <div className="extra-confirm-controls">
                  <div className="input-unit">
                    <input className="input" type="number" inputMode="decimal" min={pickedFood ? 1 : 0.1} max={pickedFood ? 5000 : 5} step={pickedFood ? 10 : 0.25} aria-label={pickedFood ? '额外摄入克数' : '额外摄入份数'} value={extraAmount} onChange={(e) => setExtraAmount(e.target.value)} />
                    <span>{pickedFood ? 'g' : '份'}</span>
                  </div>
                  <button type="button" className="btn btn-primary" onClick={addExtra}><Plus size={16} />记录摄入</button>
                  <button type="button" className="icon-btn" aria-label="取消选择" onClick={() => { setPickedFood(null); setPickedRecipe(null); }}><X size={16} /></button>
                </div>
              </div>
            ) : null}

            {plan.extraIntakes.length > 0 ? (
              <div className="extra-existing">
                <h4>今天已记录的额外摄入</h4>
                <ul className="extra-list">
                  {plan.extraIntakes.map((ex) => (
                    <li key={ex.id}>
                      <div><strong>{ex.name}</strong><span>{ex.amountLabel} · {formatKcal(ex.nutrition.kcal)} kcal · 记录于 {formatTime(ex.addedAt)}</span></div>
                      <button type="button" className="icon-btn" aria-label={`删除额外摄入 ${ex.name}`} onClick={() => run(removeExtraIntake(ex.id), '已删除这条额外摄入。')}><Trash2 size={15} /></button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="panel ai-panel">
            <div className="panel-head">
              <div><p className="eyebrow">选填 · 更省事的说法</p><h2><Bot size={20} aria-hidden="true" />用一句话描述，AI 帮你翻译成调整</h2></div>
              <span className={`badge ${hasAi ? 'badge-green' : 'badge-neutral'}`}>{hasAi ? '已连接' : '未配置'}</span>
            </div>
            {!hasAi ? (
              <div className="ai-locked">
                <p>AI 功能是可选的，核心的方案生成、运动调整、加餐记录和复盘不需要它也能完整使用。配置你自己的模型 API Key 后，可以让 AI 帮你理解口语描述、补充解释方案。</p>
                <button type="button" className="btn btn-soft" onClick={() => onNavigate('settings')}><Sparkles size={16} />去设置里配置 AI</button>
              </div>
            ) : (
              <>
                <p className="hint">AI 只负责“听懂”。任何调整都会先翻译成结构化预览，只有你点了确认才会真正应用；不会绕过过敏原和营养安全规则。</p>
                <div className="ai-quick">
                  {['把今天的训练改成跑步 30 分钟', '今天太累，改成休息日', '我午饭吃了一碗米饭', '我已经吃了早餐和上午加餐'].map((t) => (
                    <button key={t} type="button" className="chip chip-sm" onClick={() => { setAiText(t); setAiError(''); }}>{t}</button>
                  ))}
                </div>
                <textarea className="input textarea" rows={3} maxLength={500} aria-label="用一句话描述今天想怎么调整" placeholder="比如：刚才同事请喝了一杯全糖奶茶 / 晚上想去游泳 40 分钟 / 早上练完了，改成早上训练…" value={aiText} onChange={(e) => setAiText(e.target.value)} />
                <div className="ai-actions">
                  <button type="button" className="btn btn-primary" onClick={askAi} disabled={aiBusy !== ''}><Sparkles size={16} />{aiBusy === 'parse' ? 'AI 正在理解…' : '让 AI 理解'}</button>
                  <button type="button" className="btn btn-soft" onClick={askMicro} disabled={aiBusy !== ''}><Flame size={16} />{aiBusy === 'micro' ? '正在请求建议…' : '给一个温和的目标微调建议'}</button>
                  <button type="button" className="btn btn-soft" onClick={askExplain} disabled={aiBusy !== ''}><Bot size={16} />{aiBusy === 'explain' ? '正在写解释…' : '让 AI 解读今天的方案'}</button>
                </div>

                {aiError ? <p className="form-error" role="alert">{aiError}</p> : null}

                {pending ? (
                  <div className="ai-pending" role="group" aria-label="AI 调整确认">
                    <div className="ai-pending-head"><span className="ai-avatar"><Sparkles size={15} aria-hidden="true" /></span><div><strong>AI 想这样调整，等你确认</strong><p>{pending.payload.reply}</p></div></div>
                    <div className="ai-preview"><span className="label-inline">将要执行</span><p>{pending.preview}</p></div>
                    <div className="ai-pending-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={applyPending}><Check size={15} />确认应用</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPending(null)}><X size={15} />不，先不改</button>
                    </div>
                  </div>
                ) : null}

                {pendingMicro ? (
                  <div className="ai-pending" role="group" aria-label="AI 目标微调建议确认">
                    <div className="ai-pending-head"><span className="ai-avatar"><Flame size={15} aria-hidden="true" /></span><div><strong>AI 的目标微调建议，等你确认</strong><p>{pendingMicro.override.reason}</p></div></div>
                    <div className="ai-preview">
                      <span className="label-inline">如果采纳</span>
                      <p>热量 {pendingMicro.override.calorieDelta >= 0 ? '+' : '−'}{Math.abs(pendingMicro.override.calorieDelta)} kcal · 蛋白质 {pendingMicro.override.proteinPerKg} g/kg 体重 · 脂肪供能比 {Math.round(pendingMicro.override.fatRatio * 100)}%。系统会先做范围校验，未通过就不会应用。</p>
                    </div>
                    <div className="ai-pending-actions">
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => { const r = applyAiOverride(pendingMicro.override, '应用 AI 目标微调'); if (run(r)) { toast('已应用 AI 微调，并通过了安全范围校验。', 'success'); setPendingMicro(null); } }}><Check size={15} />应用这个建议</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPendingMicro(null)}><X size={15} />保持规则目标</button>
                    </div>
                  </div>
                ) : null}

                {plan.aiAdjustment ? (
                  <div className="ai-applied"><span className="badge badge-green">AI 微调已生效</span><p>{plan.aiAdjustment.reason}</p><button type="button" className="text-btn" onClick={() => run(clearAiOverride(), '已恢复按规则计算的目标。')}><Undo2 size={14} />恢复规则目标</button></div>
                ) : null}
                <p className="hint">模型：{state.settings.ai.model} · API Key 只保存在这台浏览器里。AI 可能出错，所有变更都需要你确认；如模型不可用，请使用上方无需 AI 的结构化选项。</p>
              </>
            )}
          </section>
        </div>

        <aside className="adjust-aside">
          <section className="panel summary-panel">
            <p className="eyebrow">当前方案速览</p>
            <h3>{GOAL_LABEL[profile.goal]} · {plan.profileSnapshot.nickname || '我的今日方案'}</h3>
            <dl className="facts-list">
              <div><dt>今日目标热量</dt><dd>{formatKcal(plan.targets.targetKcal)} kcal</dd></div>
              <div><dt>蛋白质 / 碳水 / 脂肪</dt><dd>{fmt(plan.targets.proteinG)} / {fmt(plan.targets.carbsG)} / {fmt(plan.targets.fatG)} g</dd></div>
              <div><dt>训练消耗估算</dt><dd>{formatKcal(plan.targets.exerciseKcal)} kcal</dd></div>
              <div><dt>已吃餐次</dt><dd>{eatenCount} / {MEAL_SLOTS.length}</dd></div>
              <div><dt>额外摄入</dt><dd>{plan.extraIntakes.length} 项</dd></div>
              {plan.aiAdjustment ? <div><dt>AI 微调</dt><dd>已应用</dd></div> : null}
            </dl>
            <p className="hint">每次调整都会重新校验安全边界并保留你的已吃餐次。若方案无法同时满足所有目标，会在今日方案里如实说明差在哪里。</p>
          </section>

          <section className="panel tips-panel">
            <p className="eyebrow">怎么用这一页</p>
            <ol className="how-list">
              <li><span>1</span><div><strong>运动变了，先记运动</strong><p>练了或加练了，记下项目、时长和自觉强度；消耗已经计入今天的总消耗，不需要再额外“补吃”。</p></div></li>
              <li><span>2</span><div><strong>吃了计划外的东西，如实记</strong><p>额外摄入只温和回调未吃餐次，不罚你跳餐。蛋白质照常保留。</p></div></li>
              <li><span>3</span><div><strong>只想换个口味，用「换一批」</strong><p>已吃的餐次、训练和额外摄入都会保持不动，只换未吃的菜。</p></div></li>
              <li><span>4</span><div><strong>不用一次做到完美</strong><p>今天的数据只是估算起点；真实吃了什么、感觉如何，比表格上完美的数字更重要。</p></div></li>
            </ol>
          </section>

          <div className="disclaimer-mini"><Flame size={15} aria-hidden="true" /><p>目标热量不低于安全下限；如出现头晕、心慌、持续乏力或饮食行为失控，请停止并咨询医生或注册营养师。</p></div>
        </aside>
      </div>
    </div>
  );
}
