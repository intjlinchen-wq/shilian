import { useState } from 'react';
import {
  AlertTriangle, CalendarDays, Check, ChevronDown, Clock, Dumbbell, Flame, Info, Leaf, RefreshCw, ShoppingBasket, Sparkles, Trash2, Utensils,
} from 'lucide-react';
import { Meter, useToast } from '../components/common';
import { ReevaluationModal } from '../components/ReevaluationModal';
import type { AppTab } from '../appTabs';
import { ACTIVITY_MAP } from '../domain/activities';
import {
  GOAL_LABEL, INTENSITY_LABEL, MEAL_SLOTS, MEAL_SLOT_EMOJI, MEAL_SLOT_LABEL, TIMING_LABEL,
} from '../domain/constants';
import { formatDateCn, greetingForHour, toDateKey } from '../domain/dates';
import { SHOPPING_GROUP_ORDER, shoppingGroupFor } from '../domain/foods';
import { buildGuidance } from '../domain/guidance';
import { fmt, formatKcal, supplementNotes } from '../domain/nutrition';
import { getPlanMicros, getPlanTotals, getMealTotals } from '../domain/planning';
import { evaluateReevalPrompt } from '../domain/reeval';
import {
  dismissReevalPrompt, ensureTodayPlan, markEaten, removeExtraIntake, rerollToday, toggleShoppingChecked, useAppState,
} from '../state/store';
import type { ChangeResult } from '../state/store';
import type { DayPlan, MealPlan, PlanEntry } from '../domain/types';

function EntryBlock({ entry }: { entry: PlanEntry }) {
  const hasMore = (entry.ingredients && entry.ingredients.length > 0) || (entry.steps && entry.steps.length > 0) || entry.prep;
  return (
    <li className="menu-entry">
      <span className="entry-emoji" aria-hidden="true">{entry.emoji}</span>
      <div className="entry-main">
        <div className="entry-head">
          <strong>{entry.name}</strong>
          {entry.fixedHabitId ? <span className="badge badge-green">固定习惯</span> : null}
          {entry.kind === 'recipe' ? <span className="badge badge-neutral">菜谱</span> : null}
        </div>
        <p className="entry-amount">{entry.amountLabel}</p>
        <p className="entry-macros">
          <span><b>{formatKcal(entry.nutrition.kcal)}</b> kcal</span>
          <span>蛋白质 {fmt(entry.nutrition.protein, 1)} g</span>
          <span>碳水 {fmt(entry.nutrition.carbs, 1)} g</span>
          <span>脂肪 {fmt(entry.nutrition.fat, 1)} g</span>
        </p>
        {hasMore ? (
          <details className="entry-details">
            <summary>食材与做法 <ChevronDown size={15} aria-hidden="true" /></summary>
            {entry.ingredients && entry.ingredients.length > 0 ? (
              <div className="ingredient-list">
                {entry.ingredients.map((ig) => <span key={ig.name} className="ingredient-pill">{ig.name} <b>{fmt(ig.grams)} g</b></span>)}
              </div>
            ) : null}
            {entry.steps && entry.steps.length > 0 ? (
              <ol className="step-list">{entry.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            ) : null}
            {entry.prep ? <p className="entry-prep">{entry.prep}</p> : null}
          </details>
        ) : null}
      </div>
    </li>
  );
}

function MealCard({ plan, slot, onRun }: { plan: DayPlan; slot: DayPlan['meals'][keyof DayPlan['meals']]['slot']; onRun: (res: ChangeResult, okMsg?: string) => void }) {
  const meal: MealPlan = plan.meals[slot];
  const totals = getMealTotals(meal);
  return (
    <section className={`meal-card ${meal.eaten ? 'meal-eaten' : ''}`} aria-label={MEAL_SLOT_LABEL[slot]}>
      <header className="meal-head">
        <div className="meal-title">
          <span className="meal-emoji" aria-hidden="true">{MEAL_SLOT_EMOJI[slot]}</span>
          <div>
            <h3>{MEAL_SLOT_LABEL[slot]}</h3>
            <p>{formatKcal(totals.kcal)} kcal · 蛋白质 {fmt(totals.protein, 1)} g · 碳水 {fmt(totals.carbs, 1)} g</p>
          </div>
        </div>
        {meal.entries.length > 0 ? (
          <button type="button" className={`meal-check ${meal.eaten ? 'checked' : ''}`} aria-pressed={meal.eaten}
            onClick={() => onRun(markEaten(slot, !meal.eaten), meal.eaten ? `已取消「${MEAL_SLOT_LABEL[slot]}」的已吃标记。` : `已标记「${MEAL_SLOT_LABEL[slot]}」已吃。`)}>
            {meal.eaten ? <Check size={15} aria-hidden="true" /> : null}{meal.eaten ? '已吃' : '标记已吃'}
          </button>
        ) : null}
      </header>
      {meal.entries.length > 0 ? (
        <ul className="menu-list">{meal.entries.map((e) => <EntryBlock key={e.id} entry={e} />)}</ul>
      ) : (
        <p className="meal-empty">这一餐没有安排菜品。如果临时加餐或改了计划，可以到「调整今天」记录，系统会温和地重新分配剩余餐次。</p>
      )}
    </section>
  );
}

export function TodayPage({ onNavigate }: { onNavigate: (tab: AppTab) => void }) {
  const state = useAppState();
  const toast = useToast();
  const [reevalOpen, setReevalOpen] = useState(false);
  const [shoppingOpen, setShoppingOpen] = useState(false);
  const now = new Date();
  const today = toDateKey(now);
  const plan = state.plans[today];
  const profile = state.profile;

  const run = (res: ChangeResult, okMsg?: string) => {
    if (res.ok) {
      if (res.notices && res.notices.length > 0) toast(res.notices.join(' '), 'info');
      else if (okMsg) toast(okMsg, 'success');
    } else toast(res.error ?? '操作没有成功，请稍后再试。', 'error');
  };

  if (!profile) {
    return <div className="page"><div className="empty-state"><h2>还没有个人档案</h2><p>请先完成初始设置。</p></div></div>;
  }

  const promo = evaluateReevalPrompt(state, now);
  const header = (
    <header className="page-head">
      <div>
        <p className="eyebrow"><CalendarDays size={14} aria-hidden="true" />{formatDateCn(today, true)}</p>
        <h1>{greetingForHour(now.getHours())}{profile.nickname ? `，${profile.nickname}` : ''}</h1>
        <p className="page-lead">今天也按自己的身体和节奏来吃。{profile.goal ? `当前目标：${GOAL_LABEL[profile.goal]}。` : ''}</p>
      </div>
      <div className="page-actions">
        <button type="button" className="btn btn-soft" onClick={() => run(rerollToday(), '已换一批菜品，已吃的餐次保持不变。')}><RefreshCw size={16} />换一批</button>
        <button type="button" className="btn btn-primary" onClick={() => onNavigate('adjust')}><Utensils size={16} />调整今天</button>
      </div>
    </header>
  );

  if (!plan) {
    return (
      <div className="page">
        {header}
        <div className="empty-state">
          <div className="empty-emoji" aria-hidden="true">🍱</div>
          <h2>今天的饮食清单还没生成</h2>
          <p>点击下面的按钮，系统会结合你的档案和今天默认的休息日安排，生成一份完整的一天清单。</p>
          <button type="button" className="btn btn-primary btn-lg" onClick={() => run(ensureTodayPlan(), '今天的饮食清单已生成。')}>生成今天的清单</button>
        </div>
      </div>
    );
  }

  const totals = getPlanTotals(plan);
  const targets = plan.targets;
  const guidance = buildGuidance(plan);
  const micros = getPlanMicros(plan);
  const suppNotes = supplementNotes(micros, plan.profileSnapshot);
  const pct = targets.targetKcal > 0 ? Math.min(130, Math.round((totals.kcal / targets.targetKcal) * 100)) : 0;
  const balance = targets.energyBalanceKcal;
  const sessions = plan.training.sessions;
  const shopping = plan.shoppingList ?? [];
  const shoppingChecked = shopping.filter((item) => item.checked).length;
  const shoppingGroups = SHOPPING_GROUP_ORDER
    .map((group) => ({ group, items: shopping.filter((item) => shoppingGroupFor(item.category) === group) }))
    .filter((g) => g.items.length > 0);

  const macros = [
    { label: '蛋白质', actual: totals.protein, target: targets.proteinG, unit: 'g' },
    { label: '碳水', actual: totals.carbs, target: targets.carbsG, unit: 'g' },
    { label: '脂肪', actual: totals.fat, target: targets.fatG, unit: 'g' },
  ];

  return (
    <div className="page">
      {header}

      {promo.due ? (
        <div className="reeval-banner" role="status">
          <span className="reeval-icon"><RefreshCw size={18} aria-hidden="true" /></span>
          <div><strong>{promo.title}</strong><p>{promo.message}</p></div>
          <div className="reeval-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setReevalOpen(true)}>现在复盘</button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { dismissReevalPrompt(promo); toast('好的，下次再提醒你。', 'info'); }}>稍后</button>
          </div>
        </div>
      ) : null}

      <section className="hero-card" aria-label="今日目标与进度">
        <div className="hero-main">
          <div className="hero-copy">
            <p className="eyebrow eyebrow-light"><Sparkles size={14} aria-hidden="true" />今天的餐盘目标</p>
            <div className="hero-kcal">
              <span className="hero-number">{formatKcal(targets.targetKcal)}</span>
              <span className="hero-unit">kcal</span>
            </div>
            <p className="hero-sub">
              计划已安排 <b>{formatKcal(totals.kcal)} kcal</b> · {balance >= 0 ? '比总消耗多' : '比总消耗少'} {formatKcal(Math.abs(balance))} kcal
            </p>
            <p className="hero-note">{guidance.goalLabel} · 基础代谢 {formatKcal(targets.bmr)} + 日常活动 {formatKcal(targets.neatKcal)} + 训练 {formatKcal(targets.exerciseKcal)} kcal</p>
          </div>
          <div className="hero-ring" style={{ background: `conic-gradient(var(--lime) ${Math.min(100, Math.max(0, pct))}%, rgba(255,255,255,.16) 0)` }} role="img" aria-label={`计划热量是目标的 ${pct}%`}>
            <div className="hero-ring-inner">
              <span className="ring-pct">{pct}%</span>
              <span className="ring-cap">目标完成</span>
            </div>
          </div>
        </div>
        <div className="hero-macros">
          {macros.map((m) => {
            const ratio = m.target > 0 ? m.actual / m.target : 0;
            return (
              <div key={m.label} className="hero-macro">
                <div className="hero-macro-head">
                  <span>{m.label}</span>
                  <span><b>{fmt(m.actual, 0)}</b> / {fmt(m.target, 0)} {m.unit}</span>
                </div>
                <div className="hero-bar"><span style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} /></div>
                <p>达成 {Math.round(ratio * 100)}%</p>
              </div>
            );
          })}
        </div>
        {plan.aiAdjustment ? (
          <div className="hero-ai"><Sparkles size={14} aria-hidden="true" />AI 微调已应用并通过规则校验：{plan.aiAdjustment.reason}</div>
        ) : null}
      </section>

      {plan.notices.length > 0 ? (
        <div className="notice-box" role="note">
          <Info size={18} aria-hidden="true" />
          <div><strong>这份方案里的说明</strong><ul>{plan.notices.map((n) => <li key={n}>{n}</li>)}</ul></div>
        </div>
      ) : null}

      <div className="today-grid">
        <div className="today-timeline">
          <div className="section-head">
            <div><p className="eyebrow">今日餐单</p><h2>一天怎么吃，都排好了</h2></div>
            <span className="section-meta"><Utensils size={14} aria-hidden="true" />{MEAL_SLOTS.length} 个餐次 · 食材可展开看做法</span>
          </div>
          {MEAL_SLOTS.map((slot) => <MealCard key={slot} plan={plan} slot={slot} onRun={run} />)}

          {plan.extraIntakes.length > 0 ? (
            <section className="panel extra-panel">
              <div className="panel-head"><div><p className="eyebrow">计划之外</p><h3>额外记录的摄入</h3></div><span className="badge badge-amber">已计入今日总量</span></div>
              <ul className="extra-list">
                {plan.extraIntakes.map((ex) => (
                  <li key={ex.id}>
                    <div><strong>{ex.name}</strong><span>{ex.amountLabel} · {formatKcal(ex.nutrition.kcal)} kcal · 蛋白质 {fmt(ex.nutrition.protein, 1)} g</span></div>
                    <button type="button" className="icon-btn" aria-label={`删除额外摄入 ${ex.name}`} onClick={() => run(removeExtraIntake(ex.id), `已删除额外摄入：${ex.name}。`)}><Trash2 size={15} /></button>
                  </li>
                ))}
              </ul>
              <p className="hint">额外摄入已计入今日总营养；系统只会温和回调未吃餐次，不会让你跳餐。</p>
            </section>
          ) : null}

          <section className="panel shopping-panel" aria-label="今日买菜清单">
            <div className="panel-head shopping-head">
              <div>
                <p className="eyebrow">今天要买什么</p>
                <h3><ShoppingBasket size={18} aria-hidden="true" />买菜清单 <span className="badge badge-neutral">{shopping.length} 样</span></h3>
              </div>
              {shopping.length > 0 ? (
                <button
                  type="button"
                  className="btn btn-soft btn-sm shopping-toggle"
                  aria-expanded={shoppingOpen}
                  aria-controls="today-shopping-list"
                  onClick={() => setShoppingOpen((open) => !open)}
                >
                  {shoppingOpen ? '收起清单' : '展开清单'}
                  <ChevronDown size={15} aria-hidden="true" className={shoppingOpen ? 'rot' : ''} />
                </button>
              ) : null}
            </div>
            {shopping.length === 0 ? (
              <p className="aside-empty">今天的餐单里还没有需要采购的食材。</p>
            ) : (
              <>
                <p className="hint shopping-hint">按今天全部餐次的食材用量汇总；菜谱已拆成原料，不含额外加餐。勾选状态会自动保存在本机。</p>
                <div className="shopping-progress">
                  <div className="shopping-progress-text">
                    <span>已买 <b>{shoppingChecked}</b> / {shopping.length} 样</span>
                    <span>{shoppingChecked === shopping.length ? '都买齐了' : `还差 ${shopping.length - shoppingChecked} 样`}</span>
                  </div>
                  <Meter value={shopping.length > 0 ? shoppingChecked / shopping.length : 0} tone={shoppingChecked === shopping.length ? 'green' : 'cream'} />
                </div>
                {shoppingOpen ? (
                  <div className="shopping-body" id="today-shopping-list">
                    {shoppingGroups.map((g) => (
                      <section key={g.group} className="shopping-group" aria-label={g.group}>
                        <h4>{g.group}<span>{g.items.length}</span></h4>
                        <ul className="shopping-list">
                          {g.items.map((item) => (
                            <li key={item.id}>
                              <label className={`shopping-item ${item.checked ? 'checked' : ''}`}>
                                <input type="checkbox" checked={item.checked} onChange={() => run(toggleShoppingChecked(item.id))} />
                                <span className="shopping-text"><strong>{item.name}</strong><small>{item.amountText}</small></span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                    <p className="shopping-footnote"><Info size={13} aria-hidden="true" /><span>克数是可食部生重的估算，蔬菜水果按份量取整；出发前可以按家里已有存货自行扣减。</span></p>
                  </div>
                ) : (
                  <div className="shopping-preview" aria-hidden="true">
                    {shoppingGroups.map((g) => <span key={g.group} className="shopping-preview-chip">{g.group}<b>{g.items.length}</b></span>)}
                  </div>
                )}
              </>
            )}
          </section>
        </div>

        <aside className="today-aside">
          <section className="panel training-panel">
            <div className="panel-head">
              <div><p className="eyebrow">今天的活动</p><h3><Dumbbell size={18} aria-hidden="true" />今天做了什么</h3></div>
              <button type="button" className="text-btn" onClick={() => onNavigate('adjust')}>去调整</button>
            </div>
            {sessions.length > 0 ? (
              <ul className="session-list">
                {sessions.map((s) => {
                  const a = ACTIVITY_MAP[s.activityId] ?? ACTIVITY_MAP.other;
                  return (
                    <li key={s.id}><span className="session-emoji" aria-hidden="true">{a.emoji}</span><div><strong>{a.name}</strong><p>{s.minutes} 分钟 · {INTENSITY_LABEL[s.intensity]}</p></div></li>
                  );
                })}
              </ul>
            ) : <p className="aside-empty">今天暂时按休息日安排。如果你实际训练了，去「调整今天」记一笔，餐盘会跟着更新。</p>}
            {sessions.length > 0 ? <p className="aside-foot"><Clock size={14} aria-hidden="true" />训练时段：{TIMING_LABEL[plan.training.timing]} · 训练消耗约 {formatKcal(targets.exerciseKcal)} kcal</p> : null}
          </section>

          <section className="panel">
            <div className="panel-head"><div><p className="eyebrow">来自食物</p><h3><Leaf size={18} aria-hidden="true" />微量元素估算</h3></div></div>
            <p className="hint">考虑了烹调流失的保守估算，仅供参考。缺口优先靠食物补，不自行吃补剂。</p>
            <ul className="micro-list">
              {micros.map((m) => (
                <li key={m.key}>
                  <div className="micro-head"><span>{m.label}</span><span>{fmt(m.actual, m.decimals)} / {fmt(m.target, m.decimals)} {m.unit}</span></div>
                  <Meter value={Math.min(1, m.pct)} tone={m.status === 'good' ? 'green' : m.status === 'near' ? 'amber' : 'red'} />
                  {m.status !== 'good' ? <p className="micro-tip">{m.status === 'near' ? '接近目标。' : '偏低。'}{m.tip}</p> : null}
                </li>
              ))}
            </ul>
            {suppNotes.length > 0 ? (
              <div className="callout callout-soft micro-notes"><strong>补剂只做提醒</strong>{suppNotes.map((n) => <p key={n}>{n}</p>)}</div>
            ) : null}
          </section>

          <section className="panel guidance-panel">
            <div className="panel-head"><div><p className="eyebrow">today's why</p><h3><Flame size={18} aria-hidden="true" />为什么今天这样吃</h3></div></div>
            {guidance.energyBody.map((t) => <p key={t} className="guide-p">{t}</p>)}
            {guidance.difference.map((t) => <p key={t} className="guide-diff">{t}</p>)}
            <details className="guide-details">
              <summary>营养素怎么分配 <ChevronDown size={15} aria-hidden="true" /></summary>
              {guidance.macroBody.map((t) => <p key={t}>{t}</p>)}
            </details>
            <details className="guide-details">
              <summary>训练前后怎么吃 <ChevronDown size={15} aria-hidden="true" /></summary>
              {guidance.trainingTips.map((t) => <p key={t}>{t}</p>)}
            </details>
            <div className="guide-hydration"><strong>喝水</strong><p>{guidance.hydration}</p></div>
            {plan.aiExplanation ? (
              <div className="ai-note"><strong><Sparkles size={14} aria-hidden="true" />{plan.aiExplanation.title}</strong><p>{plan.aiExplanation.summary}</p>{plan.aiExplanation.points.map((p) => <p key={p.heading}><b>{p.heading}：</b>{p.text}</p>)}<small>由 {plan.aiExplanation.model} 生成，已经过安全校验。</small></div>
            ) : null}
          </section>

          <section className="panel adjustments-panel">
            <div className="panel-head"><div><p className="eyebrow">变化记录</p><h3>今天调整过什么</h3></div><span className="badge badge-neutral">{plan.adjustments.length} 条</span></div>
            {plan.adjustments.length === 0 ? <p className="aside-empty">还没有调整。之后每次改运动、加餐或换菜，都会按时间记在这里。</p> : (
              <ul className="adjust-log">
                {plan.adjustments.map((a) => <li key={a.id}><strong>{a.title}</strong><p>{a.detail}</p><time dateTime={a.at}>{new Date(a.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</time></li>)}
              </ul>
            )}
          </section>

          <div className="disclaimer-mini"><AlertTriangle size={15} aria-hidden="true" /><p>热量与营养数值均为估算；如有疾病、妊娠哺乳或进食障碍史，请先咨询专业人士。</p></div>
        </aside>
      </div>

      {reevalOpen ? <ReevaluationModal prompt={promo} onClose={() => setReevalOpen(false)} /> : null}
    </div>
  );
}
