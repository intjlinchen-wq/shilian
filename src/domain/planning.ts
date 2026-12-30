import { ALLERGEN_LABEL, CULTURAL_LABEL, CULTURAL_TERMS, DIET_LABEL, MEAL_ROLE_EMOJI, MEAL_SHARE, MEAL_SLOTS, MEAL_SLOT_LABEL } from './constants';
import { BUILTIN_FOODS, foodAllowedForProfile, SHOPPING_GROUP_ORDER, shoppingGroupFor } from './foods';
import {
  addNutrients, analyzeMicros, computeBaseTargets, computeTargets, fmt, formatFoodAmount, formatMultiplier,
  nutrientsForGrams, roundGrams, roundNutrients, scaleNutrients, sumEntryNutrients,
  validateTargetOverride, zeroNutrients,
} from './nutrition';
import { BUILTIN_RECIPES, buildFoodIndex, computeRecipe, type RecipeComputation } from './recipes';
import type {
  AiTargetOverride, Allergen, DayPlan, ExtraIntake, Food, FoodCategory, MealPlan, MealSlot,
  Nutrients, PlanBuildLog, PlanEntry, PlanIngredient, Recipe, ShoppingItem, TargetSet,
  TrainingDay, UserProfile,
} from './types';

// ── Public types ────────────────────────────────────────────

export interface BuildPlanParams {
  date: string;
  profile: UserProfile;
  training: TrainingDay;
  habitIds: string[];
  customFoods: Food[];
  customRecipes: Recipe[];
  previous?: DayPlan | null;
  /** Explicit list replaces previous extra intakes. */
  extraIntakes?: ExtraIntake[];
  /** Explicit set of eaten slots. Omit to keep the previous plan's eaten state. */
  eatenSlots?: MealSlot[];
  /** undefined = inherit (unless training changed); null = clear; object = apply explicitly. */
  aiAdjustment?: AiTargetOverride | null;
  variant?: number;
  now?: string;
  log?: PlanBuildLog;
}

export interface PlanBuildResult {
  plan: DayPlan;
  notices: string[];
}

export class MenuUnavailableError extends Error {}

const FOOD_EMOJI: Record<FoodCategory, string> = {
  staple: '🍚', protein: '🍗', dairy: '🥛', legume: '🫘', vegetable: '🥬', fruit: '🍎',
  nut: '🥜', oil: '🫒', seasoning: '🧂', snack: '🍪', beverage: '🥤', other: '🥄',
};

export function foodEmoji(f: Food): string {
  if (f.id === 'egg') return '🥚';
  if (f.id === 'salmonRaw') return '🐟';
  if (f.id === 'shrimpRaw') return '🍤';
  return FOOD_EMOJI[f.category] ?? '🥄';
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function dedupePush(arr: string[], text: string): void {
  if (text && !arr.includes(text)) arr.push(text);
}

function makeId(prefix: string): string {
  const rnd = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rnd}`;
}

// ── Small helpers ───────────────────────────────────────────

export function trainingSignature(t: TrainingDay): string {
  const sessions = [...t.sessions]
    .map((s) => `${s.activityId}:${Math.round(s.minutes)}:${s.intensity}`)
    .sort()
    .join(';');
  return `${t.timing}|${sessions}`;
}

export function sameTraining(a: TrainingDay, b: TrainingDay): boolean {
  return trainingSignature(a) === trainingSignature(b);
}

function culturalConflict(name: string, cultural: string[]): string | null {
  for (const c of cultural) {
    if (c === 'pork' || c === 'beef') {
      if (CULTURAL_TERMS[c].test(name)) return c;
    }
  }
  return null;
}

export interface EntryConflict {
  type: 'allergen' | 'lactose' | 'diet' | 'cultural';
  label: string;
}

/** Check a single entry's audit metadata against the profile. */
export function entryConflicts(profile: Pick<UserProfile, 'allergens' | 'dietType' | 'lactoseIntolerance' | 'cultural'>, entry: PlanEntry): EntryConflict[] {
  const out: EntryConflict[] = [];
  for (const a of entry.allergens) {
    if (profile.allergens.includes(a)) out.push({ type: 'allergen', label: ALLERGEN_LABEL[a] });
  }
  if (profile.lactoseIntolerance && entry.allergens.includes('dairy')) out.push({ type: 'lactose', label: '乳糖' });
  if (profile.dietType === 'vegan' && entry.diet !== 'vegan') out.push({ type: 'diet', label: `${DIET_LABEL[entry.diet]}，纯素不可食` });
  if (profile.dietType === 'lactoOvo' && entry.diet === 'omnivore') out.push({ type: 'diet', label: '含肉/鱼，蛋奶素不可食' });
  const names = [entry.name, ...(entry.ingredients?.map((i) => i.name) ?? [])];
  for (const c of profile.cultural) {
    if (names.some((n) => culturalConflict(n, [c]))) out.push({ type: 'cultural', label: CULTURAL_LABEL[c as 'pork' | 'beef'] ?? c });
  }
  return out;
}

export function getPlanTotals(plan: Pick<DayPlan, 'meals' | 'extraIntakes'>): Nutrients {
  let total = zeroNutrients();
  for (const slot of MEAL_SLOTS) {
    for (const entry of plan.meals[slot].entries) total = addNutrients(total, entry.nutrition);
  }
  for (const extra of plan.extraIntakes) total = addNutrients(total, extra.nutrition);
  return total;
}

export function getMealTotals(meal: MealPlan): Nutrients {
  return sumEntryNutrients(meal.entries);
}

export function getPlanMicros(plan: DayPlan) {
  return analyzeMicros(getPlanTotals(plan), plan.profileSnapshot);
}

export function getEatenSlots(plan: Pick<DayPlan, 'meals'>): MealSlot[] {
  return MEAL_SLOTS.filter((s) => plan.meals[s].eaten);
}

export function countPlannedExtras(plan: Pick<DayPlan, 'meals'>): number {
  return MEAL_SLOTS.reduce((n, s) => n + plan.meals[s].entries.length, 0);
}

/** Allergen / cultural keywords present in text (used by the AI guard). */
export function foodNameConflicts(profile: Pick<UserProfile, 'allergens' | 'lactoseIntolerance' | 'cultural'>, text: string): string[] {
  const out: string[] = [];
  for (const a of profile.allergens) {
    const terms = ALLERGEN_TERMS_FOR_GUARD[a] ?? [];
    const hit = terms.find((t) => text.includes(t));
    if (hit) out.push(hit);
  }
  if (profile.lactoseIntolerance) {
    const hit = ['牛奶', '酸奶', '奶酪', '芝士', '奶油', '乳清'].find((t) => text.includes(t));
    if (hit) out.push(hit);
  }
  for (const c of profile.cultural) {
    if (c === 'pork' || c === 'beef') {
      const m = text.match(CULTURAL_TERMS[c]);
      if (m) out.push(m[0]);
    }
  }
  return [...new Set(out)];
}

const ALLERGEN_TERMS_FOR_GUARD: Record<Allergen, string[]> = {
  dairy: ['牛奶', '酸奶', '奶酪', '芝士', '奶油', '乳清', '乳制品'],
  egg: ['鸡蛋', '蛋清', '蛋黄', '鸭蛋', '鹅蛋', '鹌鹑蛋', '蛋类'],
  peanut: ['花生', '花生酱', '花生油'],
  treeNut: ['杏仁', '核桃', '腰果', '开心果', '榛子', '碧根果', '夏威夷果', '松子', '巴旦木', '坚果'],
  soy: ['大豆', '黄豆', '黑豆', '豆浆', '豆腐', '豆干', '豆皮', '腐竹', '毛豆', '豆奶', '天贝', '纳豆', '味噌', '酱油', '豆豉'],
  wheat: ['小麦', '面粉', '面包', '吐司', '馒头', '面条', '意面', '意大利面', '饺子', '包子', '面筋', '麸质', '燕麦', '大麦'],
  fish: ['三文鱼', '鳕鱼', '金枪鱼', '鲈鱼', '带鱼', '沙丁鱼', '鱼油', '鱼露', '鱼'],
  shellfish: ['虾', '蟹', '螃蟹', '龙虾', '贝类', '扇贝', '蛤蜊', '生蚝', '牡蛎', '鱿鱼', '章鱼', '墨鱼'],
  sesame: ['芝麻', '香油', '麻油', '芝麻酱', '芝麻油'],
};

// ── Recipe pool selection ───────────────────────────────────

type UsedRole = 'breakfast' | 'protein' | 'veg' | 'staple' | 'snack';
const ROLE_NAMES: Record<UsedRole, string> = { breakfast: '早餐', protein: '蛋白质主菜', veg: '蔬菜配菜', staple: '主食', snack: '加餐' };

interface RecipeInfo {
  recipe: Recipe;
  comp: RecipeComputation;
  hardAllowed: boolean;
  disliked: boolean;
  withinTime: boolean;
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededUnit(key: string): number {
  return hashString(key) / 4294967295;
}

function recipeHardAllowed(recipe: Recipe, comp: RecipeComputation, foodIndex: Record<string, Food>, profile: UserProfile): boolean {
  if (profile.allergens.some((a) => comp.allergens.includes(a))) return false;
  if (profile.lactoseIntolerance && comp.allergens.includes('dairy')) return false;
  if (profile.dietType === 'vegan' && comp.diet !== 'vegan') return false;
  if (profile.dietType === 'lactoOvo' && comp.diet === 'omnivore') return false;
  if (profile.cultural.length > 0) {
    const names = [recipe.name, ...recipe.ingredients.map((i) => foodIndex[i.foodId]?.name ?? '')];
    for (const c of profile.cultural) {
      if (names.some((n) => culturalConflict(n, [c]))) return false;
    }
  }
  return recipe.ingredients.every((i) => foodIndex[i.foodId] && foodAllowedForProfile(foodIndex[i.foodId], profile));
}

// ── Component model + solver ────────────────────────────────

interface ComponentSpec {
  slot: MealSlot;
  role: UsedRole | 'fruit';
  kind: 'recipe' | 'food';
  refId: string;
  name: string;
  emoji: string;
  base: Nutrients;
  min: number;
  max: number;
  step: number;
  x: number;
  comp?: RecipeComputation;
  recipe?: Recipe;
  food?: Food;
  /** grams × 1 unit of x; used for display/labels (recipes: multiplier; fruit: 100 g) */
}

const DIMS = ['kcal', 'protein', 'carbs', 'fat'] as const;
type SolverDim = (typeof DIMS)[number];
const SOLVER_WEIGHTS: Record<SolverDim, number> = { kcal: 5.0, protein: 3.2, carbs: 0.45, fat: 0.45 };
const MEAL_WEIGHT = 0.45;

const RECIPE_BOUNDS: Record<UsedRole, [number, number, number]> = {
  breakfast: [0.65, 2.0, 0.05],
  protein: [0.55, 2.4, 0.05],
  veg: [0.6, 2.2, 0.05],
  staple: [0.4, 4.0, 0.05],
  snack: [0.5, 3.0, 0.05],
};

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/**
 * Bounded coordinate descent on a convex quadratic. Minimises weighted relative error
 * for energy / protein / carbs / fat and for each unlocked meal's energy target.
 * The objective is scaled so all dims are comparable.
 */
function solveComponents(
  components: ComponentSpec[],
  target: Record<SolverDim, number>,
  slotTargets: Record<MealSlot, number>,
  habitKcalBySlot: Record<MealSlot, number>,
): void {
  if (components.length === 0) return;

  // Initial guess: scale each slot's chosen components to its variable budget.
  for (const slot of MEAL_SLOTS) {
    const group = components.filter((c) => c.slot === slot);
    if (group.length === 0) continue;
    const budget = Math.max(0, (slotTargets[slot] ?? 0) - (habitKcalBySlot[slot] ?? 0));
    const sumBase = group.reduce((s, c) => s + c.base.kcal, 0);
    for (const c of group) {
      const x = sumBase > 0 ? budget / sumBase : 1;
      c.x = clamp(Number.isFinite(x) && x > 0 ? x : 1, c.min, c.max);
    }
  }

  const totals: Record<SolverDim, number> = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const slotTotals: Record<MealSlot, number> = { breakfast: 0, morningSnack: 0, lunch: 0, afternoonSnack: 0, dinner: 0 };
  const recompute = () => {
    totals.kcal = totals.protein = totals.carbs = totals.fat = 0;
    for (const s of MEAL_SLOTS) slotTotals[s] = 0;
    for (const c of components) {
      for (const d of DIMS) totals[d] += c.base[d] * c.x;
      slotTotals[c.slot] += c.base.kcal * c.x;
    }
  };
  recompute();

  const safeTarget = (d: SolverDim) => Math.max(target[d], 1);
  const mealTarget = (slot: MealSlot) => Math.max(0, (slotTargets[slot] ?? 0) - (habitKcalBySlot[slot] ?? 0));

  for (let iter = 0; iter < 500; iter++) {
    let maxDelta = 0;
    for (const c of components) {
      const old = c.x;
      let H = 0;
      let g = 0;
      for (const d of DIMS) {
        const a = c.base[d];
        if (a === 0) continue;
        const T = safeTarget(d);
        const sWithout = totals[d] - a * old;
        const w = SOLVER_WEIGHTS[d];
        H += w * (a / T) * (a / T);
        g += (w * a * (sWithout - T)) / (T * T);
      }
      const mT = mealTarget(c.slot);
      if (mT > 20) {
        const aK = c.base.kcal;
        const sSlotWithout = slotTotals[c.slot] - aK * old;
        H += (MEAL_WEIGHT * aK * aK) / (mT * mT);
        g += (MEAL_WEIGHT * aK * (sSlotWithout - mT)) / (mT * mT);
      }
      if (H > 1e-12) {
        const nx = clamp(-g / H, c.min, c.max);
        if (Math.abs(nx - old) > 1e-9) {
          totals.kcal += (nx - old) * c.base.kcal;
          totals.protein += (nx - old) * c.base.protein;
          totals.carbs += (nx - old) * c.base.carbs;
          totals.fat += (nx - old) * c.base.fat;
          slotTotals[c.slot] += (nx - old) * c.base.kcal;
          c.x = nx;
          maxDelta = Math.max(maxDelta, Math.abs(nx - old));
        }
      }
    }
    if (maxDelta < 1e-7) break;
  }

  // Snap to the declared grid (0.05) within bounds.
  for (const c of components) {
    const lo = Math.ceil((c.min - 1e-9) / c.step) * c.step;
    const hi = Math.floor((c.max + 1e-9) / c.step) * c.step;
    c.x = clamp(Math.round(c.x / c.step) * c.step, lo, hi);
    c.x = Math.round(c.x * 1000) / 1000;
  }

  const objective = (): number => {
    const t: Record<SolverDim, number> = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    const slots: Record<MealSlot, number> = { breakfast: 0, morningSnack: 0, lunch: 0, afternoonSnack: 0, dinner: 0 };
    for (const c of components) {
      for (const d of DIMS) t[d] += c.base[d] * c.x;
      slots[c.slot] += c.base.kcal * c.x;
    }
    let err = 0;
    for (const d of DIMS) {
      const T = safeTarget(d);
      err += SOLVER_WEIGHTS[d] * ((t[d] - T) / T) ** 2;
    }
    for (const s of MEAL_SLOTS) {
      const mT = mealTarget(s);
      if (mT > 20) err += MEAL_WEIGHT * ((slots[s] - mT) / mT) ** 2;
    }
    return err;
  };

  let best = objective();
  for (let pass = 0; pass < 60; pass++) {
    let improved = false;
    for (const c of components) {
      const old = c.x;
      let bestX = old;
      for (const candidate of [old - c.step, old + c.step]) {
        const nx = Math.round(clamp(candidate, c.min, c.max) * 1000) / 1000;
        if (Math.abs(nx - old) < 1e-9) continue;
        c.x = nx;
        const val = objective();
        if (val < best - 1e-12) {
          best = val;
          bestX = nx;
          improved = true;
        }
      }
      c.x = bestX;
    }
    if (!improved) break;
  }
}

// ── Build plan ──────────────────────────────────────────────

export function buildDayPlan(params: BuildPlanParams): PlanBuildResult {
  const { date, profile, training, customFoods, customRecipes } = params;
  const now = params.now ?? new Date().toISOString();
  const previous = params.previous ?? null;
  const notices: string[] = [];
  const variant = params.variant ?? previous?.variant ?? 0;

  const allFoods = [...BUILTIN_FOODS, ...customFoods];
  const foodIndex = buildFoodIndex(allFoods);
  const allRecipes = [...BUILTIN_RECIPES, ...customRecipes];

  // ── targets + AI override inheritance ──
  const trainingChanged = previous ? !sameTraining(previous.training, training) : false;
  const baseTargets = computeBaseTargets(profile, training.sessions);
  let override: AiTargetOverride | null = null;
  if (params.aiAdjustment !== undefined) {
    override = params.aiAdjustment;
  } else if (previous?.aiAdjustment) {
    if (trainingChanged) {
      dedupePush(notices, '训练安排已变化，之前的 AI 目标微调已重置，改按新的训练消耗计算。');
    } else {
      override = previous.aiAdjustment;
    }
  }
  let targets: TargetSet;
  if (override) {
    const check = validateTargetOverride(baseTargets, override, profile);
    if (!check.ok) {
      if (params.aiAdjustment !== undefined) throw new Error(check.message ?? 'AI 微调超出安全范围');
      dedupePush(notices, '之前的 AI 微调在最新身体数据下已不再安全，已恢复规则计算的目标。');
      override = null;
      targets = baseTargets;
    } else {
      targets = computeTargets(profile, training.sessions, override);
    }
  } else {
    targets = baseTargets;
  }

  // ── which slots are locked as eaten ──
  const lockedEntries: Partial<Record<MealSlot, PlanEntry[]>> = {};
  for (const slot of MEAL_SLOTS) {
    const prevMeal = previous?.meals[slot];
    const shouldBeEaten = params.eatenSlots !== undefined ? params.eatenSlots.includes(slot) : prevMeal?.eaten === true;
    if (shouldBeEaten && prevMeal && prevMeal.entries.length > 0) {
      lockedEntries[slot] = clone(prevMeal.entries);
    }
  }
  const lockedSlots = new Set<MealSlot>(Object.keys(lockedEntries) as MealSlot[]);
  const unlockedSlots = MEAL_SLOTS.filter((s) => !lockedSlots.has(s));

  // ── extra intakes ──
  const extraIntakes: ExtraIntake[] = clone(params.extraIntakes ?? previous?.extraIntakes ?? []);
  const extraTotals = sumEntryNutrients(extraIntakes);

  // ── fixed habit entries for unlocked slots ──
  const requestedHabitIds = new Set(params.habitIds);
  const habitEntriesBySlot: Record<MealSlot, PlanEntry[]> = {
    breakfast: [], morningSnack: [], lunch: [], afternoonSnack: [], dinner: [],
  };
  const effectiveHabitIds = new Set<string>();

  // habits already inside locked (eaten) meals stay there
  for (const slot of lockedSlots) {
    for (const e of lockedEntries[slot] ?? []) {
      if (e.fixedHabitId) effectiveHabitIds.add(e.fixedHabitId);
    }
    const prevHabitIds = previous?.habitIds ?? [];
    for (const id of prevHabitIds) {
      // only keep ids that were actually in the eaten meal for this slot; harmless otherwise
      if ((profile.habits.find((h) => h.id === id)?.slot) === slot) effectiveHabitIds.add(id);
    }
  }

  for (const habit of profile.habits) {
    if (lockedSlots.has(habit.slot)) continue;
    if (!requestedHabitIds.has(habit.id)) continue;
    const food = foodIndex[habit.foodId];
    if (!food) {
      dedupePush(notices, `固定习惯「${habit.foodId}」对应的食物已不存在，今日已跳过。`);
      continue;
    }
    if (!foodAllowedForProfile(food, profile)) {
      dedupePush(notices, `固定习惯「${food.name}」与当前的过敏、饮食或文化限制冲突，今日已自动跳过。`);
      continue;
    }
    const grams = Math.max(1, Math.round(habit.grams));
    habitEntriesBySlot[habit.slot].push({
      id: makeId('e'),
      kind: 'food',
      refId: food.id,
      name: food.name,
      emoji: foodEmoji(food),
      amountLabel: formatFoodAmount(food.name, grams, food.unit),
      grams,
      nutrition: roundNutrients(nutrientsForGrams(food.per100, grams)),
      prep: food.prep,
      fixedHabitId: habit.id,
      allergens: [...food.allergens],
      diet: food.diet,
    });
    effectiveHabitIds.add(habit.id);
  }

  // ── selection pools ──
  const disliked = profile.disliked.map((t) => t.trim()).filter(Boolean);
  const limit = profile.cookTime === 'any' ? Infinity : Number(profile.cookTime);
  const recipeInfos: RecipeInfo[] = [];
  for (const recipe of allRecipes) {
    if (!['breakfast', 'protein', 'veg', 'staple', 'snack'].includes(recipe.role)) continue;
    const comp = computeRecipe(recipe, foodIndex);
    if (!comp) continue;
    const hardAllowed = recipeHardAllowed(recipe, comp, foodIndex, profile);
    if (!hardAllowed) continue;
    const names = [recipe.name, ...recipe.ingredients.map((i) => foodIndex[i.foodId]?.name ?? '')];
    recipeInfos.push({
      recipe,
      comp,
      hardAllowed,
      disliked: disliked.length > 0 && names.some((n) => disliked.some((t) => n.includes(t))),
      withinTime: recipe.cookMinutes <= limit,
    });
  }

  const relaxedNotices = new Set<string>();
  const poolFor = (role: UsedRole): RecipeInfo[] => {
    const base = recipeInfos.filter((r) => r.recipe.role === role);
    if (base.length === 0) {
      throw new MenuUnavailableError(`在当前过敏原和饮食限制下，没有可用的${ROLE_NAMES[role]}菜谱。请到「菜品」页添加一道安全菜谱，或在「档案」里调整限制。`);
    }
    let pool = base.filter((r) => r.withinTime && !r.disliked);
    if (pool.length > 0) return pool;
    const noDislike = base.filter((r) => r.withinTime);
    if (noDislike.length > 0) {
      relaxedNotices.add('不喜欢的食材让可选项变少，已适当放宽“不喜欢”的筛选（过敏原、素食与禁忌仍严格避开）。');
      return noDislike;
    }
    const noTime = base.filter((r) => !r.disliked);
    if (noTime.length > 0) {
      relaxedNotices.add('按你选择的做饭时间可选项不足，已放宽时长限制（过敏原、素食与禁忌仍严格避开）。');
      return noTime;
    }
    relaxedNotices.add('做饭时间和不喜欢的食材同时让选项变少，已适当放宽这两项（安全限制仍严格避开）。');
    return base;
  };

  const pools: Record<UsedRole, RecipeInfo[]> = {
    breakfast: poolFor('breakfast'),
    protein: poolFor('protein'),
    veg: poolFor('veg'),
    staple: poolFor('staple'),
    snack: poolFor('snack'),
  };

  const fruitBase = allFoods.filter((f) => f.category === 'fruit' && !f.isTreat && foodAllowedForProfile(f, profile));
  let fruits = fruitBase.filter((f) => !disliked.some((t) => f.name.includes(t)));
  if (fruits.length === 0) {
    fruits = fruitBase;
    if (fruitBase.length > 0) relaxedNotices.add('水果选项里大多是你标注不喜欢的，已适当放宽“不喜欢”的筛选。');
  }
  if (fruits.length === 0) {
    throw new MenuUnavailableError('在当前过敏原和饮食限制下，没有可用的水果。请到「食材」页添加一种安全的水果，或在「档案」里调整限制。');
  }

  const tasteScore = (r: RecipeInfo) => r.recipe.flavors.filter((f) => profile.tastes.includes(f)).length;
  /**
   * Taste and randomness alone can pick low-protein dishes, after which no portion size
   * can close the protein gap (especially for vegan / allergy-constrained pools). Give
   * the selector a role-aware nutrition nudge: protein-dense mains and breakfasts,
   * energy-capable staples, and protein-bearing snacks. Taste and reroll variety still
   * carry most of the weight.
   */
  const nutritionScore = (r: RecipeInfo): number => {
    const p = r.comp.perServing;
    switch (r.recipe.role) {
      case 'protein':
        return p.protein * 0.14;
      case 'breakfast':
        return p.protein * 0.10 + p.kcal * 0.0012;
      case 'snack':
        return p.protein * 0.10;
      case 'staple':
        return p.kcal * 0.006 + p.protein * 0.03;
      case 'veg':
        return p.fiber * 0.015;
      default:
        return 0;
    }
  };

  const selectRecipe = (role: UsedRole, seedSlot: string, excluded?: Set<string>): RecipeInfo => {
    const pool = pools[role];
    const baseKey = `${profile.seed}|${date}|${variant}|${seedSlot}|${role}`;
    const ranked = [...pool].sort((a, b) => {
      const sa = tasteScore(a) * 2.2 + seededUnit(`${baseKey}|${a.recipe.id}`) * 2.0 + nutritionScore(a);
      const sb = tasteScore(b) * 2.2 + seededUnit(`${baseKey}|${b.recipe.id}`) * 2.0 + nutritionScore(b);
      return sb - sa || a.recipe.id.localeCompare(b.recipe.id);
    });
    if (excluded) {
      const avail = ranked.filter((r) => !excluded.has(r.recipe.id));
      if (avail.length > 0) return avail[0];
    }
    return ranked[0];
  };

  const selectFruit = (seedSlot: string, excluded?: Set<string>): Food => {
    const baseKey = `${profile.seed}|${date}|${variant}|${seedSlot}`;
    const ranked = [...fruits].sort((a, b) => seededUnit(`${baseKey}|${b.id}`) - seededUnit(`${baseKey}|${a.id}`) || a.id.localeCompare(b.id));
    if (excluded) {
      const avail = ranked.filter((f) => !excluded.has(f.id));
      if (avail.length > 0) return avail[0];
    }
    return ranked[0];
  };

  // Recipes already used in locked meals should not be repeated in the fresh part.
  const usedRecipeIds = new Set<string>();
  for (const slot of lockedSlots) {
    for (const e of lockedEntries[slot] ?? []) {
      if (e.kind === 'recipe') usedRecipeIds.add(e.refId);
    }
  }
  const usedFruitIds = new Set<string>();

  const components: ComponentSpec[] = [];

  const addRecipeComponent = (slot: MealSlot, role: UsedRole, info: RecipeInfo) => {
    const [lo, hi, step] = RECIPE_BOUNDS[role];
    components.push({
      slot, role, kind: 'recipe', refId: info.recipe.id, name: info.recipe.name,
      emoji: MEAL_ROLE_EMOJI[role] ?? '🍽️',
      base: { ...info.comp.perServing }, min: lo, max: hi, step, x: 1,
      comp: info.comp, recipe: info.recipe,
    });
    usedRecipeIds.add(info.recipe.id);
  };

  const addFruitComponent = (slot: MealSlot, food: Food) => {
    components.push({
      slot, role: 'fruit', kind: 'food', refId: food.id, name: food.name,
      emoji: foodEmoji(food), base: { ...food.per100 },
      min: 0.6, max: 3.0, step: 0.05, x: 1, food,
    });
    usedFruitIds.add(food.id);
  };

  for (const slot of unlockedSlots) {
    if (slot === 'breakfast') {
      addRecipeComponent(slot, 'breakfast', selectRecipe('breakfast', slot, usedRecipeIds));
      addFruitComponent(slot, selectFruit('breakfast-fruit', usedFruitIds));
    } else if (slot === 'morningSnack') {
      addFruitComponent(slot, selectFruit('morning-fruit', usedFruitIds));
    } else if (slot === 'lunch' || slot === 'dinner') {
      addRecipeComponent(slot, 'protein', selectRecipe('protein', slot, usedRecipeIds));
      addRecipeComponent(slot, 'veg', selectRecipe('veg', slot, usedRecipeIds));
      addRecipeComponent(slot, 'staple', selectRecipe('staple', slot, usedRecipeIds));
    } else if (slot === 'afternoonSnack') {
      addRecipeComponent(slot, 'snack', selectRecipe('snack', slot, usedRecipeIds));
    }
  }

  // ── solver targets ──
  const fixedNonExtra = zeroNutrients();
  for (const slot of lockedSlots) {
    for (const e of lockedEntries[slot] ?? []) {
      const n = e.nutrition;
      fixedNonExtra.kcal += n.kcal;
      fixedNonExtra.protein += n.protein;
      fixedNonExtra.carbs += n.carbs;
      fixedNonExtra.fat += n.fat;
      fixedNonExtra.fiber += n.fiber;
      fixedNonExtra.calcium += n.calcium;
      fixedNonExtra.iron += n.iron;
      fixedNonExtra.zinc += n.zinc;
      fixedNonExtra.vitC += n.vitC;
      fixedNonExtra.vitD += n.vitD;
    }
  }
  const habitKcalBySlot: Record<MealSlot, number> = { breakfast: 0, morningSnack: 0, lunch: 0, afternoonSnack: 0, dinner: 0 };
  for (const slot of MEAL_SLOTS) {
    for (const e of habitEntriesBySlot[slot]) {
      const n = e.nutrition;
      fixedNonExtra.kcal += n.kcal;
      fixedNonExtra.protein += n.protein;
      fixedNonExtra.carbs += n.carbs;
      fixedNonExtra.fat += n.fat;
      habitKcalBySlot[slot] += n.kcal;
    }
  }

  // Gentle rebalancing for extra intake: offset 25% of it, capped at 8% of daily target.
  const offset = extraTotals.kcal > 0 ? Math.min(extraTotals.kcal * 0.25, targets.targetKcal * 0.08) : 0;
  let varK = Math.max(0, targets.targetKcal - offset - fixedNonExtra.kcal);
  let varP = Math.max(0, targets.proteinG - fixedNonExtra.protein);
  let varF = Math.max(0, targets.fatG - fixedNonExtra.fat - (0.6 * offset) / 9);
  if (varK <= 0) {
    varP = 0;
    varF = 0;
    dedupePush(notices, '已吃餐次、固定习惯和额外摄入已经接近或超过今日目标；剩下的餐次会按最小份量安排，不跳过正餐。');
  } else {
    varP = Math.min(varP, (varK * 0.45) / 4);
    varF = Math.min(varF, Math.max(0, (varK - 4 * varP - 4 * 60) / 9));
  }
  const varC = Math.max(0, (varK - 4 * varP - 9 * varF) / 4);
  const varTargets: Record<SolverDim, number> = { kcal: varK, protein: varP, carbs: varC, fat: varF };

  const unlockedShare = unlockedSlots.reduce((s, slot) => s + MEAL_SHARE[slot], 0);
  const slotTargets: Record<MealSlot, number> = { breakfast: 0, morningSnack: 0, lunch: 0, afternoonSnack: 0, dinner: 0 };
  for (const slot of unlockedSlots) {
    slotTargets[slot] = unlockedShare > 0 ? (varK * MEAL_SHARE[slot]) / unlockedShare : 0;
  }

  solveComponents(components, varTargets, slotTargets, habitKcalBySlot);

  // ── assemble meals ──
  const meals = {} as Record<MealSlot, MealPlan>;
  for (const slot of MEAL_SLOTS) {
    if (lockedSlots.has(slot)) {
      meals[slot] = { slot, entries: lockedEntries[slot] ?? [], eaten: true };
      continue;
    }
    const entries: PlanEntry[] = [...habitEntriesBySlot[slot]];
    for (const c of components.filter((comp) => comp.slot === slot)) {
      if (c.kind === 'recipe' && c.recipe && c.comp) {
        const x = c.x;
        const ingredients: PlanIngredient[] = c.recipe.ingredients.map((ing) => ({
          name: foodIndex[ing.foodId]?.name ?? '食材',
          grams: roundGrams(ing.grams * x, 5),
        }));
        entries.push({
          id: makeId('e'),
          kind: 'recipe',
          refId: c.recipe.id,
          name: c.recipe.name,
          emoji: c.emoji,
          amountLabel: `约 ${formatMultiplier(x)} 份`,
          multiplier: x,
          nutrition: roundNutrients(scaleNutrients(c.comp.perServing, x)),
          ingredients,
          steps: [...c.recipe.steps],
          allergens: [...c.comp.allergens],
          diet: c.comp.diet,
        });
      } else if (c.kind === 'food' && c.food) {
        const grams = Math.round(c.x * 100);
        const food = c.food;
        entries.push({
          id: makeId('e'),
          kind: 'food',
          refId: food.id,
          name: food.name,
          emoji: foodEmoji(food),
          grams,
          amountLabel: formatFoodAmount(food.name, grams, food.unit),
          nutrition: roundNutrients(nutrientsForGrams(food.per100, grams)),
          prep: food.prep,
          allergens: [...food.allergens],
          diet: food.diet,
        });
      }
    }
    meals[slot] = { slot, entries, eaten: false };
  }

  // ── safety audit for newly generated entries ──
  for (const slot of MEAL_SLOTS) {
    if (lockedSlots.has(slot)) continue;
    for (const e of meals[slot].entries) {
      const conflicts = entryConflicts(profile, e);
      if (conflicts.length > 0) {
        throw new MenuUnavailableError(`生成的餐次「${MEAL_SLOT_LABEL[slot]} · ${e.name}」与当前限制冲突（${conflicts.map((c) => c.label).join('、')}），已中止生成，请检查菜谱与食材数据。`);
      }
    }
  }
  // Locked entries were already eaten; keep them but surface any newly conflicting items.
  for (const slot of lockedSlots) {
    for (const e of meals[slot].entries) {
      if (entryConflicts(profile, e).length > 0) {
        dedupePush(notices, `已吃过的${MEAL_SLOT_LABEL[slot]}中包含与最新档案冲突的食物（${e.name}），已保留进食记录；其余未吃餐次仍严格避开。`);
      }
    }
  }

  // ── shopping list ──
  const shoppingPrev = new Map<string, boolean>();
  for (const item of previous?.shoppingList ?? []) if (item.checked) shoppingPrev.set(item.name, true);
  const rawGrams = new Map<string, { food: Food; grams: number }>();
  const pushFood = (food: Food, grams: number) => {
    if (!Number.isFinite(grams) || grams <= 0) return;
    const prev = rawGrams.get(food.id);
    if (prev) prev.grams += grams;
    else rawGrams.set(food.id, { food, grams });
  };
  for (const slot of MEAL_SLOTS) {
    for (const e of meals[slot].entries) {
      if (e.kind === 'recipe' && e.multiplier) {
        const recipe = allRecipes.find((r) => r.id === e.refId);
        if (recipe) {
          for (const ing of recipe.ingredients) {
            const food = foodIndex[ing.foodId];
            if (food) pushFood(food, ing.grams * (e.multiplier ?? 1));
          }
        }
      } else if (e.kind === 'food') {
        const food = foodIndex[e.refId];
        if (food) pushFood(food, e.grams ?? 0);
      }
    }
  }
  const shoppingList: ShoppingItem[] = [...rawGrams.values()]
    .map(({ food, grams }) => {
      const g = roundGrams(grams, 5);
      return {
        id: `shop-${food.id}`,
        name: food.name,
        grams: g,
        amountText: formatFoodAmount(food.name, g, food.unit),
        category: food.category,
        checked: shoppingPrev.get(food.name) ?? false,
      };
    })
    .sort((a, b) => {
      const ga = SHOPPING_GROUP_ORDER.indexOf(shoppingGroupFor(a.category));
      const gb = SHOPPING_GROUP_ORDER.indexOf(shoppingGroupFor(b.category));
      return ga - gb || a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'zh-CN');
    });

  // ── notices, logs ──
  for (const n of relaxedNotices) dedupePush(notices, n);

  const totalsForNotice = getPlanTotals({ meals, extraIntakes });
  if (unlockedSlots.length > 0 && varK > 0 && totalsForNotice.kcal < targets.targetKcal * 0.82) {
    dedupePush(notices, '部分餐次食材的份量下限限制了总热量，本次实际计划略低于目标。可查看各餐份量，或在档案里调整口味与时长限制。');
  }
  if (unlockedSlots.length > 0 && varK > 0 && totalsForNotice.protein < targets.proteinG * 0.9) {
    dedupePush(
      notices,
      `按当前的饮食限制、口味与热量目标，今日蛋白质约 ${Math.round(totalsForNotice.protein)} g，低于目标 ${Math.round(targets.proteinG)} g。已优先安排蛋白质更丰富的安全食材；如果你长期无法达标，建议咨询注册营养师，评估是否需要调整限制或使用适合你的蛋白补充。`,
    );
  }

  const initialLog: PlanBuildLog = { title: '生成今日方案', detail: '按今天的训练安排、固定习惯、口味和忌口生成。' };
  const adjustments = previous ? [...previous.adjustments] : [];
  if (!previous) {
    adjustments.push({ id: makeId('log'), at: now, ...(params.log ?? initialLog) });
  } else {
    const log = params.log ?? { title: '更新今日方案', detail: '已按最新安排重新计算未锁定的餐次。' };
    adjustments.push({ id: makeId('log'), at: now, ...log });
  }

  const plan: DayPlan = {
    id: previous?.id ?? `plan-${date}`,
    date,
    variant,
    generatedAt: previous?.generatedAt ?? now,
    updatedAt: now,
    profileSnapshot: clone(profile),
    targets,
    training: clone(training),
    meals,
    habitIds: [...effectiveHabitIds],
    extraIntakes,
    shoppingList,
    adjustments: adjustments.slice(-80),
    aiAdjustment: override,
    notices,
  };

  return { plan, notices: [...dedupe(notices)] };
}

function dedupe(list: string[]): string[] {
  return [...new Set(list)];
}

// ── Toggle eaten without rebuilding ─────────────────────────

export function markMealEaten(plan: DayPlan, slot: MealSlot, eaten: boolean, now = new Date().toISOString()): DayPlan {
  const next = clone(plan);
  const meal = next.meals[slot];
  if (!meal || meal.entries.length === 0) return next;
  if (meal.eaten === eaten) return next;
  meal.eaten = eaten;
  next.updatedAt = now;
  next.adjustments.push({
    id: makeId('log'), at: now,
    title: eaten ? `标记${MEAL_SLOT_LABEL[slot]}已吃` : `取消${MEAL_SLOT_LABEL[slot]}的已吃标记`,
    detail: eaten ? '这餐的内容已锁定，后续调整时保留。' : '这餐会重新参与后续的份量调整。',
  });
  next.adjustments = next.adjustments.slice(-80);
  return next;
}

export function toggleShoppingItem(plan: DayPlan, itemId: string): DayPlan {
  const next = clone(plan);
  const item = next.shoppingList.find((i) => i.id === itemId);
  if (item) item.checked = !item.checked;
  return next;
}

// ── Extra intake factories ──────────────────────────────────

export function makeExtraIntakeFromFood(food: Food, grams: number, now = new Date().toISOString()): ExtraIntake {
  const g = Math.max(1, Math.round(grams));
  return {
    id: makeId('extra'),
    name: food.name,
    kind: 'food',
    refId: food.id,
    grams: g,
    amountLabel: formatFoodAmount(food.name, g, food.unit),
    nutrition: roundNutrients(nutrientsForGrams(food.per100, g)),
    addedAt: now,
  };
}

export function makeExtraIntakeFromRecipe(recipe: Recipe, multiplier: number, foodIndex: Record<string, Food>, now = new Date().toISOString()): ExtraIntake | null {
  const comp = computeRecipe(recipe, foodIndex);
  if (!comp || !Number.isFinite(multiplier) || multiplier <= 0) return null;
  return {
    id: makeId('extra'),
    name: recipe.name,
    kind: 'recipe',
    refId: recipe.id,
    amountLabel: `约 ${formatMultiplier(multiplier)} 份`,
    nutrition: roundNutrients(scaleNutrients(comp.perServing, multiplier)),
    addedAt: now,
  };
}

// ── Search ──────────────────────────────────────────────────

function normalize(s: string): string {
  return s.toLowerCase().replace(/[\s（）()·・\-—_/]/g, '');
}

/** Simple deterministic fuzzy search over food names. Returns best matches first. */
export function searchFoods(foods: Food[], query: string, limit = 20): Food[] {
  const q = normalize(query);
  if (!q) return [];
  const scored: { food: Food; score: number }[] = [];
  for (const food of foods) {
    const name = normalize(food.name);
    const base = normalize(food.name.replace(/（.*?）|\(.*?\)/g, ''));
    let score = 0;
    if (name === q || base === q) score = 100;
    else if (base.startsWith(q)) score = 85;
    else if (name.startsWith(q)) score = 80;
    else if (name.includes(q)) score = 70;
    else if (base.includes(q)) score = 65;
    else if (q.includes(base) && base.length >= 2) score = 55;
    if (score === 0) {
      const tokens = query.toLowerCase().split(/[\s,，]+/).map(normalize).filter(Boolean);
      if (tokens.length > 1 && tokens.every((t) => name.includes(t))) score = 45;
    }
    if (score > 0) scored.push({ food, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || Number(!!a.food.isTreat) - Number(!!b.food.isTreat) || a.food.name.length - b.food.name.length)
    .slice(0, limit)
    .map((s) => s.food);
}

export function searchRecipes(recipes: Recipe[], foods: Food[], query: string, limit = 12): Recipe[] {
  const q = normalize(query);
  if (!q) return [];
  const foodIndex = buildFoodIndex(foods);
  const scored = recipes.map((r) => {
    const name = normalize(r.name);
    const ingredientNames = r.ingredients.map((i) => normalize(foodIndex[i.foodId]?.name ?? '')).join('|');
    let score = 0;
    if (name === q) score = 100;
    else if (name.includes(q)) score = 70;
    else if (ingredientNames.includes(q)) score = 40;
    return { r, score };
  }).filter((s) => s.score > 0);
  return scored.sort((a, b) => b.score - a.score || a.r.name.length - b.r.name.length).slice(0, limit).map((s) => s.r);
}

// ── Misc exports ────────────────────────────────────────────

export function listHabitConflicts(profile: UserProfile, foods: Food[]): { habitId: string; name: string }[] {
  const index = buildFoodIndex(foods);
  return profile.habits
    .filter((h) => {
      const f = index[h.foodId];
      return f ? !foodAllowedForProfile(f, profile) : true;
    })
    .map((h) => ({ habitId: h.id, name: index[h.foodId]?.name ?? '已删除的食物' }));
}

export function planMacroSummary(plan: DayPlan): string {
  const t = getPlanTotals(plan);
  return `${fmt(t.kcal)} 千卡 · 蛋白质 ${fmt(t.protein)} g · 碳水 ${fmt(t.carbs)} g · 脂肪 ${fmt(t.fat)} g`;
}

export function describeExtra(extra: ExtraIntake): string {
  return `${extra.name} ${extra.amountLabel}`;
}

export function describePlanBrief(plan: DayPlan): string {
  const names = MEAL_SLOTS.flatMap((s) => plan.meals[s].entries.map((e) => e.kind === 'recipe' ? e.name : e.kind === 'food' && !e.fixedHabitId ? e.name : null)).filter(Boolean);
  return `${plan.date} ${names.join('、')}`;
}
