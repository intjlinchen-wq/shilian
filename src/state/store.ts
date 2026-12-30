import { useSyncExternalStore } from 'react';
import { del, get, set } from 'idb-keyval';
import { ACTIVITY_MAP, makeLocalId, newSession } from '../domain/activities';
import { BUILTIN_FOODS } from '../domain/foods';
import { BUILTIN_RECIPES, buildFoodIndex } from '../domain/recipes';
import { STORAGE_KEY } from '../domain/constants';
import { toDateKey } from '../domain/dates';
import { buildDayPlan, makeExtraIntakeFromFood, makeExtraIntakeFromRecipe, toggleShoppingItem } from '../domain/planning';
import { createProfileFromDraft, defaultTrainingFor, validateProfileDraft, type ProfileDraft } from '../domain/profile';
import {
  applyReevaluation, makeBaselineMetric, markPromptShown as markReevalPromptShownPure, saveDailyMetric,
  type MetricInput, type ReevalInput, type ReevalOutcome, type ReevalPrompt,
} from '../domain/reeval';
import type {
  AiExplanation, AiSettings, AiTargetOverride, AppState, DayPlan, ExtraIntake, Food, MealSlot, MetricRecord,
  PlanBuildLog, Recipe, ReevaluationRecord, TrainingDay, UserProfile,
} from '../domain/types';
import { MEAL_SLOT_LABEL, MEAL_SLOTS } from '../domain/constants';
import { defaultSettings } from '../services/llm';

// ── pure state factories ────────────────────────────────────

export function createEmptyState(nowIso: string = new Date().toISOString()): AppState {
  return {
    schemaVersion: 1,
    profile: null,
    plans: {},
    metrics: [],
    reevaluation: { baseline: null, history: [] },
    settings: defaultSettings(),
    customFoods: [],
    customRecipes: [],
    meta: { createdAt: nowIso, updatedAt: nowIso },
  };
}

/** Merge persisted data with current defaults so older/partial backups keep working. */
export function normalizeState(raw: unknown, nowIso: string = new Date().toISOString()): AppState {
  const base = createEmptyState(nowIso);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<AppState> & { settings?: Partial<AppState['settings']> };
  if (r.schemaVersion !== 1) return base;
  const rawSettings = (r.settings ?? {}) as Partial<AppState['settings']>;
  const rawAi = (rawSettings.ai ?? {}) as Partial<AiSettings>;
  return {
    ...base,
    ...r,
    schemaVersion: 1,
    profile: r.profile ?? null,
    plans: r.plans && typeof r.plans === 'object' ? r.plans : {},
    metrics: Array.isArray(r.metrics) ? r.metrics : [],
    reevaluation: {
      baseline: r.reevaluation?.baseline ?? null,
      lastReevalAt: r.reevaluation?.lastReevalAt,
      lastPromptAt: r.reevaluation?.lastPromptAt,
      lastPromptSignature: r.reevaluation?.lastPromptSignature,
      history: Array.isArray(r.reevaluation?.history) ? r.reevaluation!.history : [],
    },
    settings: { ...base.settings, ...rawSettings, ai: { ...base.settings.ai, ...rawAi } },
    customFoods: Array.isArray(r.customFoods) ? r.customFoods : [],
    customRecipes: Array.isArray(r.customRecipes) ? r.customRecipes : [],
    meta: { ...base.meta, ...(r.meta ?? {}) },
  };
}

// ── store plumbing ──────────────────────────────────────────

let state: AppState = createEmptyState();
let hydrated = false;
const listeners = new Set<() => void>();
const persistListeners = new Set<() => void>();
export type PersistStatus = 'loading' | 'idle' | 'saving' | 'saved' | 'error' | 'memory';
export interface PersistInfo {
  status: PersistStatus;
  at?: string;
  message?: string;
}
let persistInfo: PersistInfo = { status: 'loading' };
let persistTimer: ReturnType<typeof setTimeout> | undefined;
let memoryOnly = false;

function emit(): void {
  for (const l of listeners) l();
}

function setPersistInfo(next: PersistInfo): void {
  persistInfo = next;
  for (const l of persistListeners) l();
}

export function getState(): AppState {
  return state;
}

export function getHydrated(): boolean {
  return hydrated;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState, getState);
}

function subscribePersist(listener: () => void): () => void {
  persistListeners.add(listener);
  return () => persistListeners.delete(listener);
}

export function usePersistInfo(): PersistInfo {
  return useSyncExternalStore(subscribePersist, () => persistInfo, () => persistInfo);
}

function commit(updater: (prev: AppState) => AppState): void {
  const next = updater(state);
  next.meta = { ...next.meta, updatedAt: new Date().toISOString() };
  state = next;
  emit();
  schedulePersist();
}

function schedulePersist(): void {
  if (typeof window === 'undefined') return;
  if (memoryOnly) {
    setPersistInfo({ status: 'memory', message: '浏览器本地存储不可用：数据只保存在本次打开的页面里，关闭前请到「设置」导出备份。' });
    return;
  }
  setPersistInfo({ status: 'saving', at: persistInfo.at });
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = undefined;
    void flushPersist();
  }, 350);
}

export async function flushPersist(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = undefined;
  }
  if (memoryOnly) return;
  try {
    await set(STORAGE_KEY, state);
    setPersistInfo({ status: 'saved', at: new Date().toISOString() });
  } catch (err) {
    memoryOnly = true;
    setPersistInfo({
      status: 'memory',
      message: `浏览器本地存储写入失败（${err instanceof Error ? err.message : '未知错误'}）。数据只保留在当前页面，请及时在「设置」里导出备份。`,
    });
  }
}

/** Load saved data once at startup. Never throws: if storage is unavailable the app runs in memory-only mode. */
export async function initStore(): Promise<void> {
  if (typeof window === 'undefined') {
    hydrated = true;
    return;
  }
  let loaded: unknown = undefined;
  let failed = false;
  try {
    loaded = await get(STORAGE_KEY);
  } catch (err) {
    failed = true;
    memoryOnly = true;
    setPersistInfo({ status: 'memory', message: `无法读取浏览器本地存储（${err instanceof Error ? err.message : '未知错误'}），本次为临时模式，数据不会自动保存。` });
  }
  if (loaded !== undefined) state = normalizeState(loaded);
  hydrated = true;
  if (!failed) setPersistInfo({ status: 'idle' });
  emit();
}

// ── selectors ───────────────────────────────────────────────

export function todayKey(now: Date = new Date()): string {
  return toDateKey(now);
}

export function getTodayPlan(s: AppState = state, now: Date = new Date()): DayPlan | undefined {
  return s.plans[toDateKey(now)];
}

export function allFoods(s: AppState = state): Food[] {
  return [...BUILTIN_FOODS, ...s.customFoods];
}

export function allRecipes(s: AppState = state): Recipe[] {
  return [...BUILTIN_RECIPES, ...s.customRecipes];
}

export function foodIndexFor(s: AppState = state): Record<string, Food> {
  return buildFoodIndex(allFoods(s));
}

export function activityName(id: string): string {
  return ACTIVITY_MAP[id]?.name ?? id;
}

// ── generic result types ────────────────────────────────────

export interface ChangeResult {
  ok: boolean;
  error?: string;
  notices?: string[];
}

export interface PlanPatch {
  training?: TrainingDay;
  habitIds?: string[];
  extraIntakes?: ExtraIntake[];
  eatenSlots?: MealSlot[];
  /** undefined = inherit previous (unless training changed); null = clear; object = apply */
  aiAdjustment?: AiTargetOverride | null;
  variant?: number;
  log?: PlanBuildLog;
}

function errorMessage(err: unknown, fallback = '操作失败，请稍后重试。'): string {
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

// ── onboarding / profile ────────────────────────────────────

export function onboardProfile(draft: ProfileDraft): ChangeResult {
  const err = validateProfileDraft(draft);
  if (err) return { ok: false, error: err };
  const now = new Date();
  const nowIso = now.toISOString();
  const profile = createProfileFromDraft(draft, now);
  const baselineMetric = makeBaselineMetric(profile, nowIso);
  commit(() => ({
    ...createEmptyState(nowIso),
    settings: state.settings,
    profile,
    metrics: [baselineMetric],
    reevaluation: {
      baseline: { date: toDateKey(now), weightKg: profile.weightKg, waistCm: profile.waistCm ?? null, bodyFatPct: profile.bodyFatPct ?? null },
      history: [],
    },
  }));
  const res = ensureTodayPlan();
  if (!res.ok) return { ok: false, error: `档案已保存，但今日方案暂时生成失败：${res.error ?? ''}` };
  return { ok: true, notices: res.notices };
}

export function saveProfile(draft: ProfileDraft): ChangeResult {
  const existing = state.profile;
  if (!existing) return { ok: false, error: '还没有档案，请先完成初始设置。' };
  const err = validateProfileDraft(draft);
  if (err) return { ok: false, error: err };
  const now = new Date();
  const nowIso = now.toISOString();
  const today = toDateKey(now);
  const updated = createProfileFromDraft(draft, now, existing);
  updated.healthScreenedAt = existing.healthScreenedAt;
  const bodyChanged = updated.weightKg !== existing.weightKg || (updated.waistCm ?? null) !== (existing.waistCm ?? null) || (updated.bodyFatPct ?? null) !== (existing.bodyFatPct ?? null);
  commit((st) => {
    let metrics = st.metrics;
    let reevaluation = st.reevaluation;
    if (bodyChanged) {
      const oldBaseline = metrics.find((m) => m.baseline);
      const freshBaseline: MetricRecord = { ...makeBaselineMetric(updated, nowIso), id: oldBaseline?.id ?? makeBaselineMetric(updated, nowIso).id };
      metrics = oldBaseline ? metrics.map((m) => (m.id === oldBaseline.id ? freshBaseline : m)) : [...metrics, freshBaseline];
      reevaluation = {
        ...reevaluation,
        baseline: { date: today, weightKg: updated.weightKg, waistCm: updated.waistCm ?? null, bodyFatPct: updated.bodyFatPct ?? null },
      };
    }
    return { ...st, profile: updated, metrics, reevaluation };
  });
  const existsToday = !!state.plans[today];
  const log: PlanBuildLog = { title: '档案已更新', detail: bodyChanged ? '已按最新身体数据刷新目标，并重新搭配今日未吃的餐次。' : '已按最新偏好刷新今日未吃的餐次。' };
  const res = existsToday
    ? updateToday({ habitIds: updated.habits.map((h) => h.id), log })
    : ensureTodayPlan();
  if (!res.ok) return { ok: true, notices: [`档案已保存，但今日方案未能刷新：${res.error ?? ''}`] };
  return { ok: true, notices: res.notices };
}

// ── today's plan ────────────────────────────────────────────

/** Create today's plan from scratch if it does not exist yet. Existing plans are left untouched. */
export function ensureTodayPlan(now: Date = new Date()): ChangeResult & { created?: boolean } {
  const s = state;
  if (!s.profile) return { ok: false, error: '还没有个人档案，请先完成初始设置。' };
  const date = toDateKey(now);
  if (s.plans[date]) return { ok: true, created: false };
  try {
    const training = defaultTrainingFor(s.profile);
    const result = buildDayPlan({
      date,
      profile: s.profile,
      training,
      habitIds: s.profile.habits.map((h) => h.id),
      customFoods: s.customFoods,
      customRecipes: s.customRecipes,
      now: now.toISOString(),
    });
    commit((st) => ({ ...st, plans: { ...st.plans, [date]: result.plan } }));
    return { ok: true, created: true, notices: result.notices };
  } catch (err) {
    return { ok: false, error: errorMessage(err, '生成今日方案失败。') };
  }
}

/**
 * Rebuild today's plan with a patch, inheriting everything not mentioned. Eaten meals stay locked.
 * All invariants (safety audit, solver, targets) live in buildDayPlan; a failure leaves the old plan intact.
 */
export function updateToday(patch: PlanPatch = {}): ChangeResult {
  const s = state;
  if (!s.profile) return { ok: false, error: '还没有个人档案，请先完成初始设置。' };
  const now = new Date();
  const date = toDateKey(now);
  const prev = s.plans[date];
  if (!prev) return ensureTodayPlan(now);
  try {
    const hasAi = Object.prototype.hasOwnProperty.call(patch, 'aiAdjustment');
    const result = buildDayPlan({
      date,
      profile: s.profile,
      training: patch.training ?? prev.training,
      habitIds: patch.habitIds ?? prev.habitIds,
      customFoods: s.customFoods,
      customRecipes: s.customRecipes,
      previous: prev,
      extraIntakes: patch.extraIntakes ?? prev.extraIntakes,
      eatenSlots: patch.eatenSlots,
      aiAdjustment: hasAi ? patch.aiAdjustment : undefined,
      variant: patch.variant ?? prev.variant,
      now: now.toISOString(),
      log: patch.log,
    });
    commit((st) => ({ ...st, plans: { ...st.plans, [date]: result.plan } }));
    return { ok: true, notices: result.notices };
  } catch (err) {
    return { ok: false, error: errorMessage(err, '调整方案失败。') };
  }
}

/** "换一批": keep eaten meals, training, extra intakes and AI override, pick a different menu for uneaten meals. */
export function rerollToday(): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return ensureTodayPlan();
  const untouched = MEAL_SLOTS.every((slot) => prev.meals[slot].eaten);
  if (untouched) return { ok: true, notices: ['今天所有餐次都已标记为已吃，没有可以更换的餐次。'] };
  return updateToday({ variant: prev.variant + 1, log: { title: '换了一批菜品', detail: '已吃的餐次、训练和额外摄入保持不变，未吃的餐次重新搭配。' } });
}

/** Replace today's plan with the default menu (variant 0) while keeping today's training and eaten meals. */
export function resetTodayMenu(): ChangeResult {
  return updateToday({ variant: 0, log: { title: '恢复默认搭配', detail: '未吃的餐次已恢复默认搭配；训练、额外摄入与已吃餐次保持不变。' } });
}

export function markEaten(slot: MealSlot, eaten: boolean): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有饮食方案。' };
  const current = MEAL_SLOTS.filter((s) => prev.meals[s].eaten);
  if (eaten && prev.meals[slot].eaten) return { ok: true };
  if (!eaten && !prev.meals[slot].eaten) return { ok: true };
  const next = eaten ? Array.from(new Set([...current, slot])) : current.filter((s) => s !== slot);
  return updateToday({
    eatenSlots: next,
    log: {
      title: eaten ? `标记「${MEAL_SLOT_LABEL[slot]}」已吃` : `取消「${MEAL_SLOT_LABEL[slot]}」已吃标记`,
      detail: eaten ? '按当前份量计入今日已摄入，并重新分配剩余餐次。' : '该餐会重新生成搭配，今日已摄入不再包含它。',
    },
  });
}

/** Tick or untick a shopping-list item without rebuilding meals or touching nutrition totals. */
export function toggleShoppingChecked(itemId: string): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有饮食方案。' };
  if (!prev.shoppingList.some((item) => item.id === itemId)) return { ok: false, error: '清单里没有这一项，可能已经换过菜单。' };
  commit((st) => ({ ...st, plans: { ...st.plans, [prev.date]: toggleShoppingItem(prev, itemId) } }));
  return { ok: true };
}

export function applyAiOverride(override: AiTargetOverride, logTitle = '应用 AI 目标微调'): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案，无法应用微调。' };
  const res = updateToday({ aiAdjustment: override, log: { title: logTitle, detail: override.reason } });
  return res;
}

export function clearAiOverride(): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  if (!prev.aiAdjustment) return { ok: true };
  return updateToday({ aiAdjustment: null, log: { title: '恢复规则目标', detail: '已清除 AI 目标微调，恢复按身体数据、训练与目标计算的热量和宏量目标。' } });
}

export function setAiExplanation(explanation: Omit<AiExplanation, 'createdAt' | 'model'> & { model: string }): void {
  const prev = getTodayPlan();
  if (!prev) return;
  const full: AiExplanation = { ...explanation, createdAt: new Date().toISOString() };
  commit((st) => ({ ...st, plans: { ...st.plans, [prev.date]: { ...prev, aiExplanation: full, updatedAt: new Date().toISOString() } } }));
}

export function clearAiExplanation(): void {
  const prev = getTodayPlan();
  if (!prev || !prev.aiExplanation) return;
  commit((st) => {
    const nextPlan = { ...prev };
    delete nextPlan.aiExplanation;
    return { ...st, plans: { ...st.plans, [prev.date]: nextPlan } };
  });
}

// ── training / habits ───────────────────────────────────────

export function addTrainingSession(activityId: string, minutes = 45, intensity: 'easy' | 'moderate' | 'hard' = 'moderate'): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  if (!ACTIVITY_MAP[activityId]) return { ok: false, error: '请选择一项有效的运动。' };
  const m = Math.round(minutes);
  if (!Number.isFinite(m) || m < 5 || m > 600) return { ok: false, error: '运动时长请填写 5–600 分钟之间的数值。' };
  if (prev.training.sessions.length >= 8) return { ok: false, error: '一天内的运动项目太多了，请先精简一下。' };
  const session = newSession(activityId, m, intensity);
  const training: TrainingDay = { ...prev.training, sessions: [...prev.training.sessions, session] };
  const res = updateToday({ training, log: { title: '更新今日运动', detail: `新增 ${ACTIVITY_MAP[activityId].name} ${m} 分钟，已按新的训练消耗重新计算热量与餐次。` } });
  if (!res.ok && res.error) return res;
  // If the user had marked a meal as eaten before adding exercise, buildDayPlan keeps it locked. Fine.
  return res;
}

export function updateTrainingSession(id: string, patch: Partial<{ activityId: string; minutes: number; intensity: 'easy' | 'moderate' | 'hard' }>): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  const sessions = prev.training.sessions.map((s) => (s.id === id ? { ...s, ...patch } : s));
  for (const s of sessions) {
    if (!ACTIVITY_MAP[s.activityId]) return { ok: false, error: '请选择一项有效的运动。' };
    if (!Number.isFinite(s.minutes) || s.minutes < 5 || s.minutes > 600) return { ok: false, error: '运动时长请填写 5–600 分钟之间的数值。' };
  }
  return updateToday({ training: { ...prev.training, sessions }, log: { title: '更新今日运动', detail: '训练记录已修改，已重新计算热量与餐次。' } });
}

export function removeTrainingSession(id: string): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  const sessions = prev.training.sessions.filter((s) => s.id !== id);
  return updateToday({ training: { ...prev.training, sessions }, log: { title: '更新今日运动', detail: sessions.length === 0 ? '已清空今日运动，按休息日重新计算方案。' : '已删除一项运动，并重新计算方案。' } });
}

export function setTrainingTiming(timing: TrainingDay['timing']): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  return updateToday({ training: { ...prev.training, timing }, log: { title: '更新训练时段', detail: '训练时段已更新，餐次份量不变。' } });
}

export function toggleHabitToday(habitId: string): ChangeResult {
  const s = state;
  const prev = getTodayPlan();
  if (!prev || !s.profile) return { ok: false, error: '今天还没有方案。' };
  const habit = s.profile.habits.find((h) => h.id === habitId);
  if (!habit) return { ok: false, error: '没有找到这条固定习惯。' };
  if (prev.meals[habit.slot].eaten) return { ok: false, error: `「${MEAL_SLOT_LABEL[habit.slot]}」已标记为已吃，不能再增删其中的固定习惯；如需调整请先取消已吃标记。` };
  const active = prev.habitIds.includes(habitId);
  const nextIds = active ? prev.habitIds.filter((id) => id !== habitId) : [...prev.habitIds, habitId];
  const food = foodIndexFor(s)[habit.foodId];
  return updateToday({
    habitIds: nextIds,
    log: { title: active ? '关闭今日固定习惯' : '开启今日固定习惯', detail: `${food?.name ?? habit.foodId} ${habit.grams} g · ${MEAL_SLOT_LABEL[habit.slot]}` },
  });
}

// ── extra intakes ───────────────────────────────────────────

export function addExtraFromFood(food: Food, grams: number): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  const g = Math.round(grams);
  if (!Number.isFinite(g) || g < 1 || g > 5000) return { ok: false, error: '份量请输入 1–5000 g 之间的数值。' };
  const extra = makeExtraIntakeFromFood(food, g);
  return updateToday({
    extraIntakes: [...prev.extraIntakes, extra],
    log: { title: '记录额外摄入', detail: `${extra.name} ${extra.amountLabel} · ${Math.round(extra.nutrition.kcal)} kcal` },
  });
}

export function addExtraFromRecipe(recipe: Recipe, multiplier: number): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  if (!Number.isFinite(multiplier) || multiplier <= 0 || multiplier > 5) return { ok: false, error: '份数请输入 0.1–5 之间的数值。' };
  const rounded = Math.round(multiplier * 20) / 20;
  const extra = makeExtraIntakeFromRecipe(recipe, rounded, foodIndexFor(state));
  if (!extra) return { ok: false, error: '这道菜的食材数据不完整，暂时无法记录。' };
  return updateToday({
    extraIntakes: [...prev.extraIntakes, extra],
    log: { title: '记录额外摄入', detail: `${extra.name} ${extra.amountLabel} · ${Math.round(extra.nutrition.kcal)} kcal` },
  });
}

export function removeExtraIntake(id: string): ChangeResult {
  const prev = getTodayPlan();
  if (!prev) return { ok: false, error: '今天还没有方案。' };
  const target = prev.extraIntakes.find((e) => e.id === id);
  if (!target) return { ok: false, error: '没有找到这条额外摄入。' };
  return updateToday({
    extraIntakes: prev.extraIntakes.filter((e) => e.id !== id),
    log: { title: '删除额外摄入', detail: `${target.name} ${target.amountLabel} · ${Math.round(target.nutrition.kcal)} kcal` },
  });
}

// ── metrics / re-evaluation ─────────────────────────────────

export function recordDailyMetric(input: Omit<MetricInput, 'date'>): ChangeResult {
  try {
    const now = new Date();
    const nowIso = now.toISOString();
    const date = toDateKey(now);
    const metrics = saveDailyMetric(state.metrics, { ...input, date }, nowIso);
    commit((st) => ({ ...st, metrics }));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err, '保存数据失败。') };
  }
}

export function dismissReevalPrompt(prompt: ReevalPrompt): void {
  commit((st) => ({ ...st, reevaluation: markReevalPromptShownPure(st.reevaluation, prompt, new Date().toISOString()) }));
}

export interface ReevalSubmitResult extends ChangeResult {
  record?: ReevaluationRecord;
  warnings?: string[];
}

export function submitReevaluation(input: ReevalInput): ReevalSubmitResult {
  if (!state.profile) return { ok: false, error: '还没有个人档案。' };
  let outcome: ReevalOutcome;
  try {
    outcome = applyReevaluation(state, input, new Date());
  } catch (err) {
    return { ok: false, error: errorMessage(err, '复评失败。') };
  }
  commit(() => outcome.state);
  const log: PlanBuildLog = {
    title: '完成身体复评',
    detail: `体重 ${input.weightKg} kg${input.waistCm != null ? ` · 腰围 ${input.waistCm} cm` : ''}${input.bodyFatPct != null ? ` · 体脂 ${input.bodyFatPct}%` : ''}。已更新基础数据并重新计算今日方案。`,
  };
  const res = getTodayPlan() ? updateToday({ log }) : ensureTodayPlan();
  return {
    ok: true,
    record: outcome.record,
    warnings: outcome.warnings,
    notices: res.ok ? res.notices : [`复评已保存，但今日方案未能刷新：${res.error ?? ''}`],
  };
}

// ── settings ────────────────────────────────────────────────

export function saveSettings(ai: AiSettings, usdaKey: string): ChangeResult {
  const clean: AiSettings = {
    provider: ai.provider || 'custom',
    baseUrl: ai.baseUrl.trim().replace(/\/+$/, ''),
    model: ai.model.trim(),
    apiKey: ai.apiKey.trim(),
    useProxy: !!ai.useProxy,
  };
  commit((st) => ({ ...st, settings: { ai: clean, usdaKey: usdaKey.trim() } }));
  return { ok: true };
}

// ── custom foods & recipes ──────────────────────────────────

function nonNegative(n: number): boolean {
  return Number.isFinite(n) && n >= 0;
}

export interface UpsertResult extends ChangeResult {
  id?: string;
}

export function upsertCustomFood(input: Food): UpsertResult {
  const name = input.name.trim();
  if (!name) return { ok: false, error: '请填写食物名称。' };
  if (name.length > 80) return { ok: false, error: '食物名称请控制在 80 个字以内。' };
  const keys = Object.keys(input.per100) as (keyof Food['per100'])[];
  for (const k of keys) {
    const v = input.per100[k];
    if (!nonNegative(v) || v > 100000) return { ok: false, error: '每 100 g 的营养素数值必须是不小于 0 的数字。' };
  }
  if (input.per100.protein + input.per100.carbs + input.per100.fat > 100) return { ok: false, error: '每 100 g 中蛋白质 + 碳水 + 脂肪合计不能超过 100 g，请检查是否填错了单位。' };
  const s = state;
  const isEdit = !!input.id && s.customFoods.some((f) => f.id === input.id);
  const duplicate = allFoods(s).find((f) => f.name.trim().toLowerCase() === name.toLowerCase() && !(isEdit && f.id === input.id));
  if (duplicate) return { ok: false, error: `已经有名为「${duplicate.name}」的食物了，换个名字避免混淆。` };
  let id = input.id.trim();
  if (!isEdit) {
    if (!id || allFoods(s).some((f) => f.id === id)) id = `cf-${makeLocalId('f')}`;
  }
  const food: Food = {
    ...input,
    id,
    name,
    source: isEdit ? input.source : input.source === 'builtin' ? 'custom' : input.source,
    unit: input.unit && input.unit.name.trim() && input.unit.grams > 0 ? { name: input.unit.name.trim(), grams: input.unit.grams } : undefined,
    prep: input.prep?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    allergens: Array.from(new Set(input.allergens)),
    tags: input.tags?.filter(Boolean),
  };
  commit((st) => ({
    ...st,
    customFoods: isEdit ? st.customFoods.map((f) => (f.id === id ? food : f)) : [...st.customFoods, food],
  }));
  return { ok: true, id };
}

export function deleteCustomFood(id: string): ChangeResult {
  const s = state;
  const food = s.customFoods.find((f) => f.id === id);
  if (!food) return { ok: false, error: '只能删除自定义食物。' };
  const usedByRecipe = s.customRecipes.find((r) => r.ingredients.some((i) => i.foodId === id));
  if (usedByRecipe) return { ok: false, error: `「${usedByRecipe.name}」这道自定义菜谱用到了它，请先修改或删除那道菜谱。` };
  const usedByHabit = s.profile?.habits.find((h) => h.foodId === id);
  if (usedByHabit) return { ok: false, error: '档案里的固定习惯用到了它，请先在「档案 → 固定习惯」中移除。' };
  commit((st) => ({ ...st, customFoods: st.customFoods.filter((f) => f.id !== id) }));
  return { ok: true };
}

export const CUSTOM_RECIPE_ROLES: Recipe['role'][] = ['breakfast', 'protein', 'veg', 'staple', 'snack'];

export function upsertCustomRecipe(input: Recipe): UpsertResult {
  const name = input.name.trim();
  if (!name) return { ok: false, error: '请填写菜名。' };
  if (name.length > 60) return { ok: false, error: '菜名请控制在 60 个字以内。' };
  if (!CUSTOM_RECIPE_ROLES.includes(input.role)) return { ok: false, error: '请选择这道菜在餐盘里的类型（早餐 / 蛋白 / 蔬菜 / 主食 / 加餐）。' };
  const s = state;
  const foods = foodIndexFor(s);
  if (!Array.isArray(input.ingredients) || input.ingredients.length === 0) return { ok: false, error: '至少添加一种食材。' };
  for (const i of input.ingredients) {
    if (!foods[i.foodId]) return { ok: false, error: '食材列表里有不存在的食材，请重新选择。' };
    if (!Number.isFinite(i.grams) || i.grams < 1 || i.grams > 3000) return { ok: false, error: '食材克数请填写 1–3000 g 之间的数值。' };
  }
  if (!Number.isFinite(input.cookMinutes) || input.cookMinutes < 0 || input.cookMinutes > 300) return { ok: false, error: '烹饪时间请填写 0–300 分钟之间的数值。' };
  const steps = input.steps.map((t) => t.trim()).filter(Boolean);
  if (steps.length === 0) return { ok: false, error: '请至少写一步做法。' };
  const isEdit = !!input.id && s.customRecipes.some((r) => r.id === input.id);
  const duplicate = allRecipes(s).find((r) => r.name.trim().toLowerCase() === name.toLowerCase() && !(isEdit && r.id === input.id));
  if (duplicate) return { ok: false, error: `已经有名为「${duplicate.name}」的菜谱了，换个名字避免混淆。` };
  let id = input.id.trim();
  if (!isEdit) {
    if (!id || allRecipes(s).some((r) => r.id === id)) id = `cr-${makeLocalId('r')}`;
  }
  const recipe: Recipe = {
    ...input,
    id,
    name,
    role: input.role,
    ingredients: input.ingredients.map((i) => ({ foodId: i.foodId, grams: Math.round(i.grams) })),
    steps,
    cookMinutes: Math.round(input.cookMinutes),
    flavors: Array.from(new Set(input.flavors)),
    source: 'custom',
    description: input.description?.trim() || undefined,
  };
  commit((st) => ({
    ...st,
    customRecipes: isEdit ? st.customRecipes.map((r) => (r.id === id ? recipe : r)) : [...st.customRecipes, recipe],
  }));
  return { ok: true, id };
}

export function deleteCustomRecipe(id: string): ChangeResult {
  if (!state.customRecipes.some((r) => r.id === id)) return { ok: false, error: '只能删除自定义菜谱。' };
  commit((st) => ({ ...st, customRecipes: st.customRecipes.filter((r) => r.id !== id) }));
  return { ok: true };
}

// ── backup / reset ──────────────────────────────────────────

export function exportStateJson(): string {
  return JSON.stringify(state, null, 2);
}

export function importStateJson(text: string): ChangeResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: '这不是有效的 JSON 文件，请选择本应用导出的备份。' };
  }
  if (!raw || typeof raw !== 'object') return { ok: false, error: '备份内容格式不正确。' };
  const r = raw as Partial<AppState>;
  if (r.schemaVersion !== 1) return { ok: false, error: '备份版本不受支持（需要 schemaVersion: 1）。' };
  if (r.plans && typeof r.plans !== 'object') return { ok: false, error: '备份里的方案数据格式不正确。' };
  if (r.profile != null && (typeof r.profile !== 'object' || typeof (r.profile as UserProfile).weightKg !== 'number')) return { ok: false, error: '备份里的个人档案格式不正确。' };
  state = normalizeState(raw);
  state.meta = { ...state.meta, updatedAt: new Date().toISOString() };
  emit();
  schedulePersist();
  return { ok: true };
}

export async function clearAllData(): Promise<void> {
  memoryOnly = false;
  state = createEmptyState();
  emit();
  try {
    await del(STORAGE_KEY);
    setPersistInfo({ status: 'idle' });
  } catch (err) {
    memoryOnly = true;
    setPersistInfo({ status: 'memory', message: `清除本地数据失败：${errorMessage(err)}` });
  }
}
