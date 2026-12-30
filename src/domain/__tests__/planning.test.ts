import { describe, expect, it } from 'vitest';
import { ACTIVITIES, newSession } from '../activities';
import { ALLERGEN_LIST, MEAL_SHARE, MEAL_SLOTS } from '../constants';
import { toDateKey } from '../dates';
import { BUILTIN_FOODS } from '../foods';
import { addNutrients, computeBaseTargets, microTargets, validateTargetOverride, zeroNutrients } from '../nutrition';
import { buildDayPlan, entryConflicts, getEatenSlots, getMealTotals, getPlanMicros, getPlanTotals, markMealEaten, makeExtraIntakeFromFood, toggleShoppingItem } from '../planning';
import { createProfileFromDraft, defaultProfileDraft, type ProfileDraft } from '../profile';
import { BUILTIN_RECIPES, buildFoodIndex, computeRecipe } from '../recipes';
import type { Allergen, DayPlan, DietType, Goal, Intensity, UserProfile } from '../types';

const NOW = new Date('2026-12-30T05:00:00.000Z');

function makeProfile(overrides: Partial<ProfileDraft> = {}): UserProfile {
  return createProfileFromDraft({ ...defaultProfileDraft(), ...overrides }, NOW);
}

function build(profile: UserProfile, opts: Partial<Parameters<typeof buildDayPlan>[0]> = {}) {
  return buildDayPlan({
    date: '2026-12-30',
    profile,
    training: { sessions: [newSession('strength', 45, 'moderate')], timing: 'flexible' },
    habitIds: profile.habits.map((h) => h.id),
    customFoods: [],
    customRecipes: [],
    now: NOW.toISOString(),
    ...opts,
  });
}

function macroClose(plan: DayPlan, kTolerance = 0.08): void {
  const t = plan.targets;
  const total = getPlanTotals(plan);
  expect(Math.abs(total.kcal - t.targetKcal) / t.targetKcal, `kcal ${total.kcal} vs ${t.targetKcal}`).toBeLessThan(kTolerance);
  expect(Math.abs(total.protein - t.proteinG) / t.proteinG, `protein ${total.protein} vs ${t.proteinG}`).toBeLessThan(0.22);
}

describe('day plan solver across goals and diets', () => {
  it('builds five meals with totals near targets for all goals', () => {
    for (const goal of ['muscleGain', 'fatLoss', 'recomp', 'maintain'] as Goal[]) {
      for (const sex of ['male', 'female'] as const) {
        const profile = makeProfile({ goal, sex, weightKg: sex === 'male' ? 72 : 58, heightCm: sex === 'male' ? 175 : 163, age: 30 });
        const { plan } = build(profile);
        for (const slot of MEAL_SLOTS) expect(plan.meals[slot].entries.length, `${goal}/${sex}/${slot}`).toBeGreaterThan(0);
        macroClose(plan);
        expect(plan.shoppingList.length).toBeGreaterThan(8);
        expect(Math.abs(Object.values(MEAL_SHARE).reduce((a, b) => a + b, 0) - 1)).toBeLessThan(1e-9);
        const totals = getPlanTotals(plan);
        expect(totals.kcal).toBeGreaterThan(0);
      }
    }
  });

  it('builds a grouped shopping list that keeps ticks across rebuilds and ignores extras', () => {
    const profile = makeProfile({ goal: 'maintain' });
    const { plan } = build(profile);
    const list = plan.shoppingList;
    expect(list.length).toBeGreaterThan(8);
    expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
    for (const item of list) {
      expect(item.grams).toBeGreaterThan(0);
      expect(item.amountText.trim().length).toBeGreaterThan(0);
    }

    const target = list[0];
    const toggled = toggleShoppingItem(plan, target.id);
    expect(toggled.shoppingList.find((item) => item.id === target.id)?.checked).toBe(true);
    expect(toggled.shoppingList.filter((item) => item.checked)).toHaveLength(1);
    // Ticking groceries is just a checklist action: meals and totals stay untouched.
    expect(getPlanTotals(toggled)).toEqual(getPlanTotals(plan));

    // Rebuilding the menu should carry over ticked items by name.
    const rebuilt = build(profile, { previous: toggled, variant: plan.variant }).plan;
    expect(rebuilt.shoppingList.find((item) => item.name === target.name)?.checked).toBe(true);

    // Snacks logged outside the plan are not groceries to buy.
    const extraFood = BUILTIN_FOODS.find((food) => !list.some((item) => item.name === food.name));
    expect(extraFood).toBeDefined();
    if (extraFood) {
      const extra = makeExtraIntakeFromFood(extraFood, 100, NOW.toISOString());
      const withExtra = build(profile, { extraIntakes: [extra] }).plan;
      expect(withExtra.extraIntakes).toHaveLength(1);
      expect(withExtra.shoppingList.some((item) => item.name === extraFood.name)).toBe(false);
    }
  });

  it('respects diet types in every planned entry', () => {
    for (const dietType of ['omnivore', 'lactoOvo', 'vegan'] as DietType[]) {
      for (const goal of ['muscleGain', 'fatLoss', 'maintain'] as Goal[]) {
        const profile = makeProfile({ dietType, goal });
        const { plan } = build(profile);
        for (const slot of MEAL_SLOTS) {
          for (const e of plan.meals[slot].entries) {
            expect(entryConflicts(profile, e), `${dietType}/${goal}/${slot}/${e.name}`).toEqual([]);
          }
        }
        macroClose(plan);
      }
    }
  });

  it('never puts declared allergens into meals', () => {
    for (const allergen of ALLERGEN_LIST) {
      for (const dietType of ['omnivore', 'lactoOvo', 'vegan'] as DietType[]) {
        const profile = makeProfile({ allergens: [allergen], dietType });
        try {
          const { plan } = build(profile);
          for (const slot of MEAL_SLOTS) {
            for (const e of plan.meals[slot].entries) {
              expect(e.allergens, `${allergen}/${dietType}/${e.name}`).not.toContain(allergen);
              expect(entryConflicts(profile, e), `${allergen}/${dietType}/${slot}/${e.name}`).toEqual([]);
            }
          }
          macroClose(plan);
        } catch (err) {
          // Only an explicit "no menu" error is acceptable; report which combination failed for review.
          throw new Error(`allergen=${allergen} diet=${dietType} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
  });

  it('handles lactose intolerance and cultural exclusions', () => {
    for (const cultural of [[], ['pork'], ['beef'], ['pork', 'beef']] as ('pork' | 'beef')[][]) {
      for (const dietType of ['omnivore', 'lactoOvo', 'vegan'] as DietType[]) {
        const profile = makeProfile({ cultural, dietType, lactoseIntolerance: true, goal: 'fatLoss' });
        const { plan } = build(profile);
        for (const slot of MEAL_SLOTS) for (const e of plan.meals[slot].entries) {
          expect(e.allergens).not.toContain('dairy');
          expect(entryConflicts(profile, e), `${cultural}/${dietType}/${e.name}`).toEqual([]);
        }
        macroClose(plan);
      }
    }
  });

  it('is deterministic for identical inputs', () => {
    const profile = makeProfile({ goal: 'muscleGain' });
    const a = build(profile).plan;
    const b = build(profile).plan;
    const flat = (p: DayPlan) => MEAL_SLOTS.map((s) => p.meals[s].entries.map((e) => `${e.name}:${e.amountLabel}:${Math.round(e.nutrition.kcal)}`));
    expect(flat(a)).toEqual(flat(b));
    expect(a.targets).toEqual(b.targets);
  });

  it('produces varied menus when rerolling while staying on target', () => {
    for (const goal of ['fatLoss', 'muscleGain'] as Goal[]) {
      const profile = makeProfile({ goal });
      let prev: DayPlan | undefined;
      const seen = new Set<string>();
      for (let variant = 0; variant < 8; variant++) {
        const { plan } = build(profile, { previous: prev, variant, log: { title: '换一批', detail: '' } });
        const names = MEAL_SLOTS.map((s) => plan.meals[s].entries.map((e) => e.name).join('+')).join('|');
        seen.add(names);
        macroClose(plan);
        prev = plan;
      }
      expect(seen.size).toBeGreaterThan(2);
    }
  });

  it('locks eaten meals and rebalances only the remaining ones', () => {
    const profile = makeProfile({ goal: 'fatLoss' });
    const first = build(profile).plan;
    const lunchBefore = first.meals.lunch.entries.map((e) => `${e.name}:${e.amountLabel}:${Math.round(e.nutrition.kcal)}`);
    const marked = markMealEaten(first, 'lunch', true, NOW.toISOString());
    expect(getEatenSlots(marked)).toEqual(['lunch']);
    const { plan } = build(profile, { previous: marked, variant: 1, log: { title: '换一批', detail: '' } });
    expect(plan.meals.lunch.eaten).toBe(true);
    expect(plan.meals.lunch.entries.map((e) => `${e.name}:${e.amountLabel}:${Math.round(e.nutrition.kcal)}`)).toEqual(lunchBefore);
    expect(plan.adjustments.some((a) => a.title === '换一批')).toBe(true);
    macroClose(plan);
  });

  it('responds to extra intake with a gentle, bounded calorie pull-back', () => {
    const profile = makeProfile({ goal: 'maintain' });
    const first = build(profile).plan;
    const extra = makeExtraIntakeFromFood(BUILTIN_FOODS.find((f) => f.id === 'chipsPotato') ?? BUILTIN_FOODS[0], 60, NOW.toISOString());
    const { plan } = build(profile, { previous: first, extraIntakes: [extra], log: { title: '记录额外摄入', detail: '' } });
    const total = getPlanTotals(plan);
    expect(total.kcal).toBeGreaterThan(plan.targets.targetKcal * 0.95);
    expect(total.kcal).toBeLessThan(plan.targets.targetKcal + extra.nutrition.kcal);
    macroClose(plan);
    expect(plan.adjustments.some((a) => a.title === '记录额外摄入')).toBe(true);
  });

  it('extra intake on top of eaten meals still respects locked entries', () => {
    const profile = makeProfile({ goal: 'muscleGain' });
    const first = build(profile).plan;
    const marked = markMealEaten(markMealEaten(first, 'breakfast', true, NOW.toISOString()), 'lunch', true, NOW.toISOString());
    const extra = makeExtraIntakeFromFood(BUILTIN_FOODS.find((f) => f.id === 'riceCooked')!, 200, NOW.toISOString());
    const { plan } = build(profile, { previous: marked, extraIntakes: [...marked.extraIntakes, extra] });
    expect(plan.meals.breakfast.entries).toEqual(marked.meals.breakfast.entries);
    expect(plan.meals.lunch.entries).toEqual(marked.meals.lunch.entries);
    macroClose(plan);
  });

  it('increases targets for training days and drops them for rest days', () => {
    const profile = makeProfile({ goal: 'maintain' });
    const rest = buildDayPlan({ date: '2026-12-30', profile, training: { sessions: [], timing: 'flexible' }, habitIds: [], customFoods: [], customRecipes: [], now: NOW.toISOString() });
    const trained = build(profile);
    expect(trained.plan.targets.tdeeKcal).toBeGreaterThan(rest.plan.targets.tdeeKcal);
    expect(trained.plan.targets.targetKcal).toBeGreaterThan(rest.plan.targets.targetKcal);
    macroClose(rest.plan);
    macroClose(trained.plan);
  });

  it('applies common habits and keeps them in the right meal', () => {
    const profile = makeProfile({ goal: 'maintain' });
    const egg = BUILTIN_FOODS.find((f) => f.id === 'egg')!;
    profile.habits = [{ id: 'habit-egg', foodId: 'egg', grams: 50, slot: 'breakfast', createdAt: NOW.toISOString() }];
    const { plan } = build(profile);
    const habitEntry = plan.meals.breakfast.entries.find((e) => e.fixedHabitId === 'habit-egg');
    expect(habitEntry).toBeDefined();
    expect(habitEntry?.name).toBe(egg.name);
    expect(plan.habitIds).toEqual(['habit-egg']);
    macroClose(plan);
  });

  it('skips unsafe habits with a notice instead of silently serving them', () => {
    const profile = makeProfile();
    profile.habits = [{ id: 'h-bad', foodId: 'egg', grams: 50, slot: 'breakfast', createdAt: NOW.toISOString() }];
    profile.allergens = ['egg'];
    const { plan, notices } = build(profile);
    expect(plan.meals.breakfast.entries.some((e) => e.fixedHabitId === 'h-bad')).toBe(false);
    expect(notices.some((n) => n.includes('固定习惯'))).toBe(true);
    for (const slot of MEAL_SLOTS) for (const e of plan.meals[slot].entries) expect(e.allergens).not.toContain('egg');
  });
});

describe('nutrition formulas and guards', () => {
  it('uses Mifflin-St Jeor and reasonable macros', () => {
    const m = makeProfile({ sex: 'male', age: 30, heightCm: 175, weightKg: 70, goal: 'maintain', activityLevel: 'light' });
    const t = computeBaseTargets(m, []);
    const bmr = 10 * 70 + 6.25 * 175 - 5 * 30 + 5;
    expect(t.bmr).toBeCloseTo(bmr, 0);
    expect(t.proteinG).toBeGreaterThan(80);
    expect(t.targetKcal).toBeGreaterThan(t.bmr);
  });

  it('enforces the deficit floor for fat loss', () => {
    const f = makeProfile({ sex: 'female', age: 35, heightCm: 155, weightKg: 50, goal: 'fatLoss', activityLevel: 'sedentary' });
    const t = computeBaseTargets(f, []);
    expect(t.targetKcal).toBeGreaterThanOrEqual(t.floorKcal - 1);
    expect(t.targetKcal).toBeLessThanOrEqual(t.tdeeKcal);
  });

  it('validates AI micro adjustments strictly', () => {
    const p = makeProfile({ goal: 'muscleGain' });
    const base = computeBaseTargets(p, []);
    expect(validateTargetOverride(base, { calorieDelta: 50, proteinPerKg: 2.0, fatRatio: 0.3 }, p).ok).toBe(true);
    expect(validateTargetOverride(base, { calorieDelta: 500, proteinPerKg: 2.0, fatRatio: 0.3 }, p).ok).toBe(false);
    expect(validateTargetOverride(base, { calorieDelta: 50, proteinPerKg: 3.0, fatRatio: 0.3 }, p).ok).toBe(false);
    expect(validateTargetOverride(base, { calorieDelta: 50, proteinPerKg: 2.0, fatRatio: 0.6 }, p).ok).toBe(false);
  });

  it('micro targets differ for sex/age and fiber is always 25', () => {
    const male = microTargets(makeProfile({ sex: 'male', age: 30 }));
    const female = microTargets(makeProfile({ sex: 'female', age: 30 }));
    expect(male.fiber).toBe(25);
    expect(female.iron).toBeGreaterThan(male.iron);
    expect(microTargets(makeProfile({ sex: 'female', age: 55 })).iron).toBe(10);
  });

  it('computes recipe nutrition from ingredients consistently', () => {
    const idx = buildFoodIndex(BUILTIN_FOODS);
    for (const recipe of BUILTIN_RECIPES) {
      const comp = computeRecipe(recipe, idx);
      expect(comp, recipe.name).not.toBeNull();
      if (!comp) continue;
      const sum = zeroNutrients();
      for (const ing of recipe.ingredients) {
        const f = idx[ing.foodId];
        expect(f, `${recipe.name} → ${ing.foodId}`).toBeDefined();
        const n = addNutrients(sum, {
          kcal: (f.per100.kcal * ing.grams) / 100, protein: (f.per100.protein * ing.grams) / 100, carbs: (f.per100.carbs * ing.grams) / 100,
          fat: (f.per100.fat * ing.grams) / 100, fiber: (f.per100.fiber * ing.grams) / 100, calcium: (f.per100.calcium * ing.grams) / 100,
          iron: (f.per100.iron * ing.grams) / 100, zinc: (f.per100.zinc * ing.grams) / 100, vitC: (f.per100.vitC * ing.grams) / 100, vitD: (f.per100.vitD * ing.grams) / 100,
        });
        Object.assign(sum, n);
      }
      expect(comp.perServing.kcal).toBeCloseTo(sum.kcal, 0);
    }
  });
});

describe('stress: random realistic profiles', () => {
  it('plans 120 random combinations without violating safety or landing far off target', () => {
    const goals: Goal[] = ['muscleGain', 'fatLoss', 'recomp', 'maintain'];
    const diets: DietType[] = ['omnivore', 'lactoOvo', 'vegan'];
    const intents: Intensity[] = ['easy', 'moderate', 'hard'];
    const rng = (() => { let s = 123456789; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    const failures: string[] = [];
    for (let i = 0; i < 120; i++) {
      const sex = rng() < 0.5 ? 'male' : 'female';
      const dietType = diets[Math.floor(rng() * diets.length)];
      const allergenPool = ALLERGEN_LIST.filter((a) => dietType !== 'vegan' || !['dairy', 'egg', 'fish', 'shellfish'].includes(a));
      const allergens = allergenPool.filter(() => rng() < 0.17) as Allergen[];
      const profile = makeProfile({
        sex, dietType, allergens, goal: goals[Math.floor(rng() * 4)],
        age: 20 + Math.floor(rng() * 45), heightCm: Math.round((sex === 'male' ? 168 : 155) + rng() * 18),
        weightKg: Math.round((sex === 'male' ? 60 : 47) + rng() * 32), activityLevel: (['sedentary', 'light', 'moderate', 'high'] as const)[Math.floor(rng() * 4)],
        experience: (['beginner', 'intermediate', 'advanced'] as const)[Math.floor(rng() * 3)],
      });
      const activity = ACTIVITIES[Math.floor(rng() * ACTIVITIES.length)];
      const minutes = 20 + Math.floor(rng() * 70);
      const intensity = intents[Math.floor(rng() * 3)];
      try {
        const training = rng() < 0.25 ? { sessions: [], timing: 'flexible' as const } : { sessions: [newSession(activity.id, minutes, intensity)], timing: 'evening' as const };
        const { plan } = build(profile, { training });
        const t = plan.targets;
        const total = getPlanTotals(plan);
        if (Math.abs(total.kcal - t.targetKcal) / t.targetKcal > 0.1) throw new Error(`kcal mismatch ${Math.round(total.kcal)} vs ${Math.round(t.targetKcal)} ${JSON.stringify({ target: { k: t.targetKcal, p: t.proteinG, c: t.carbsG, f: t.fatG }, total: { k: total.kcal, p: total.protein, c: total.carbs, f: total.fat }, meals: MEAL_SLOTS.map((s) => [s, plan.meals[s].entries.map((e) => [e.name, Math.round(e.nutrition.kcal), Math.round(e.nutrition.protein), e.amountLabel])]) })}`);
        // Severely restricted menus (vegan + allergies) can cap protein even when every role is filled.
        // Accept a shortfall only when the planner explicitly tells the user and still gets close to 1.2 g/kg;
        // otherwise every normal menu must stay within 25% of the protein target.
        const proteinExplained = plan.notices.some((n) => n.includes('蛋白质约') && n.includes('低于目标'));
        const proteinDeviation = Math.abs(total.protein - t.proteinG) / t.proteinG;
        if (proteinDeviation > 0.25 && !proteinExplained) throw new Error(`unexplained protein mismatch ${Math.round(total.protein)} vs ${Math.round(t.proteinG)}`);
        if (proteinExplained && total.protein < Math.min(t.proteinG * 0.55, profile.weightKg * 1.2)) throw new Error(`explained protein shortfall too large ${Math.round(total.protein)} vs ${Math.round(t.proteinG)}`);
        for (const slot of MEAL_SLOTS) for (const e of plan.meals[slot].entries) {
          const conflicts = entryConflicts(profile, e);
          if (conflicts.length > 0) throw new Error(`conflict ${conflicts.map((c) => c.label).join(',')} at ${slot} ${e.name}`);
        }
      } catch (err) {
        failures.push(`#${i} sex=${sex} diet=${dietType} allergens=${allergens.join('/')} goal=${profile.goal}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (failures.length > 0) console.warn(`${failures.length}/120 stress cases failed:\n${failures.slice(0, 15).join('\n')}`);
    expect(failures.length, failures.slice(0, 8).join('\n')).toBe(0);
  });
});

// Keep helper imports referenced for future tests.
void getMealTotals; void getPlanMicros; void toDateKey;
