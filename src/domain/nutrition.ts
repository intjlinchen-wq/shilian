import { ACTIVITY_MAP, exerciseCalories } from './activities';
import { ACTIVITY_LEVEL_FACTOR, APP_NAME, MICRO_META, MICRO_TIPS, type MicroKey } from './constants';
import type {
  AiTargetOverride,
  Goal,
  Nutrients,
  TargetSet,
  TrainingSession,
  UserProfile,
} from './types';

export const zeroNutrients = (): Nutrients => ({
  kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, calcium: 0, iron: 0, zinc: 0, vitC: 0, vitD: 0,
});

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
    fiber: a.fiber + b.fiber,
    calcium: a.calcium + b.calcium,
    iron: a.iron + b.iron,
    zinc: a.zinc + b.zinc,
    vitC: a.vitC + b.vitC,
    vitD: a.vitD + b.vitD,
  };
}

export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  return {
    kcal: n.kcal * factor,
    protein: n.protein * factor,
    carbs: n.carbs * factor,
    fat: n.fat * factor,
    fiber: n.fiber * factor,
    calcium: n.calcium * factor,
    iron: n.iron * factor,
    zinc: n.zinc * factor,
    vitC: n.vitC * factor,
    vitD: n.vitD * factor,
  };
}

export function nutrientsForGrams(per100: Nutrients, grams: number): Nutrients {
  return scaleNutrients(per100, grams / 100);
}

export function sumEntryNutrients(entries: { nutrition: Nutrients }[]): Nutrients {
  return entries.reduce((acc, e) => addNutrients(acc, e.nutrition), zeroNutrients());
}

export function roundNutrients(n: Nutrients): Nutrients {
  return {
    kcal: Math.round(n.kcal),
    protein: Math.round(n.protein * 10) / 10,
    carbs: Math.round(n.carbs * 10) / 10,
    fat: Math.round(n.fat * 10) / 10,
    fiber: Math.round(n.fiber * 10) / 10,
    calcium: Math.round(n.calcium),
    iron: Math.round(n.iron * 10) / 10,
    zinc: Math.round(n.zinc * 10) / 10,
    vitC: Math.round(n.vitC),
    vitD: Math.round(n.vitD * 10) / 10,
  };
}

/** Mifflin–St Jeor basal metabolic rate (kcal/day). */
export function computeBmr(p: Pick<UserProfile, 'sex' | 'age' | 'heightCm' | 'weightKg'>): number {
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}

export function computeFloorKcal(p: Pick<UserProfile, 'sex' | 'age' | 'heightCm' | 'weightKg' | 'activityLevel'>): number {
  const bmr = computeBmr(p);
  const neat = bmr * ACTIVITY_LEVEL_FACTOR[p.activityLevel];
  return Math.min(neat, Math.max(bmr, p.sex === 'female' ? 1200 : 1500));
}

interface BaseTargetCalc {
  bmr: number;
  neatKcal: number;
  exerciseKcal: number;
  tdeeKcal: number;
  targetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  floorKcal: number;
  energyBalanceKcal: number;
}

function calcBase(p: UserProfile, sessions: TrainingSession[]): BaseTargetCalc {
  const bmr = computeBmr(p);
  const neatKcal = bmr * ACTIVITY_LEVEL_FACTOR[p.activityLevel];
  const exerciseKcal = sessions.reduce((sum, s) => sum + exerciseCalories(s, p.weightKg), 0);
  const tdeeKcal = neatKcal + exerciseKcal;
  const floorKcal = Math.min(tdeeKcal, Math.max(bmr, p.sex === 'female' ? 1200 : 1500));

  let rawTarget: number;
  if (p.goal === 'muscleGain') rawTarget = tdeeKcal + 250;
  else if (p.goal === 'fatLoss') rawTarget = Math.max(tdeeKcal * 0.85, floorKcal);
  else rawTarget = tdeeKcal;

  let targetKcal = Math.round(rawTarget / 10) * 10;
  // Never let rounding move a fat-loss target outside its safe range.
  if (p.goal === 'fatLoss') {
    targetKcal = Math.min(Math.max(targetKcal, Math.ceil(floorKcal / 10) * 10), Math.floor(tdeeKcal / 10) * 10);
  }
  if (!Number.isFinite(targetKcal) || targetKcal <= 0) targetKcal = Math.round(tdeeKcal);

  const perKg: Record<Goal, number> = { muscleGain: 1.8, fatLoss: 2.0, recomp: 1.8, maintain: 1.6 };
  let proteinG = Math.round(perKg[p.goal] * p.weightKg);
  let fatG = Math.round(Math.max((targetKcal * 0.25) / 9, 0.8 * p.weightKg));
  let carbsG = Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4);

  // Extreme combinations: protect a minimum of carbohydrate and never let fat go below 0.6 g/kg.
  if (carbsG < 80) {
    const fatFloor = Math.max(0.6 * p.weightKg, 20);
    fatG = Math.max(Math.round(fatFloor), Math.floor((targetKcal - proteinG * 4 - 80 * 4) / 9));
    fatG = Math.min(fatG, Math.round(fatFloor));
    carbsG = Math.max(0, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4));
    if (carbsG < 60) {
      proteinG = Math.max(0, Math.round((targetKcal - fatG * 9 - 60 * 4) / 4));
      carbsG = Math.max(0, Math.round((targetKcal - proteinG * 4 - fatG * 9) / 4));
    }
  }

  return {
    bmr, neatKcal, exerciseKcal, tdeeKcal, targetKcal, proteinG, carbsG, fatG, floorKcal,
    energyBalanceKcal: targetKcal - tdeeKcal,
  };
}

export function computeBaseTargets(p: UserProfile, sessions: TrainingSession[]): TargetSet {
  const base = calcBase(p, sessions);
  const rest = calcBase(p, []);
  return {
    bmr: base.bmr,
    neatKcal: base.neatKcal,
    exerciseKcal: base.exerciseKcal,
    tdeeKcal: base.tdeeKcal,
    baseTargetKcal: base.targetKcal,
    baseProteinG: base.proteinG,
    baseCarbsG: base.carbsG,
    baseFatG: base.fatG,
    targetKcal: base.targetKcal,
    proteinG: base.proteinG,
    carbsG: base.carbsG,
    fatG: base.fatG,
    floorKcal: base.floorKcal,
    energyBalanceKcal: base.energyBalanceKcal,
    restTargetKcal: rest.targetKcal,
    restProteinG: rest.proteinG,
    restCarbsG: rest.carbsG,
    restFatG: rest.fatG,
  };
}

export interface TargetOverrideValidation {
  ok: boolean;
  message?: string;
}

export const PROTEIN_PER_KG_RANGE: Record<Goal, [number, number]> = {
  muscleGain: [1.6, 2.2],
  fatLoss: [1.6, 2.2],
  recomp: [1.6, 2.2],
  maintain: [1.2, 2.0],
};

export function validateTargetOverride(
  base: TargetSet,
  override: Pick<AiTargetOverride, 'calorieDelta' | 'proteinPerKg' | 'fatRatio'>,
  p: Pick<UserProfile, 'goal' | 'weightKg' | 'sex' | 'age' | 'heightCm' | 'activityLevel'>,
): TargetOverrideValidation {
  const { calorieDelta, proteinPerKg, fatRatio } = override;
  if (![calorieDelta, proteinPerKg, fatRatio].every(Number.isFinite)) return { ok: false, message: '微调数值无效' };
  const fivePct = Math.min(120, Math.round(base.baseTargetKcal * 0.05));
  let lo: number;
  let hi: number;
  if (p.goal === 'fatLoss') [lo, hi] = [-fivePct, 0];
  else if (p.goal === 'muscleGain') [lo, hi] = [0, fivePct];
  else {
    const small = Math.min(60, Math.round(base.baseTargetKcal * 0.03));
    [lo, hi] = [-small, small];
  }
  const delta = Math.round(calorieDelta);
  if (!Number.isInteger(calorieDelta) || delta < lo || delta > hi) {
    return { ok: false, message: `热量调整需在 ${lo} 至 ${hi} 千卡之间` };
  }
  const kcal = base.baseTargetKcal + delta;
  if (kcal < base.floorKcal) return { ok: false, message: '调整后低于安全热量下限' };
  const [pLo, pHi] = PROTEIN_PER_KG_RANGE[p.goal];
  if (proteinPerKg < pLo - 1e-9 || proteinPerKg > pHi + 1e-9) return { ok: false, message: `蛋白质建议需在 ${pLo}–${pHi} g/kg 之间` };
  if (fatRatio < 0.2 - 1e-9 || fatRatio > 0.35 + 1e-9) return { ok: false, message: '脂肪供能比需在 20%–35% 之间' };
  const proteinG = Math.round(proteinPerKg * p.weightKg);
  const fatG = Math.round((fatRatio * kcal) / 9);
  if (fatG < 0.7 * p.weightKg) return { ok: false, message: '脂肪摄入不能低于 0.7 g/kg' };
  const carbsG = Math.round((kcal - 4 * proteinG - 9 * fatG) / 4);
  if (carbsG < 60) return { ok: false, message: '留给碳水的热量过少，建议不可用' };
  return { ok: true };
}

export function computeTargets(p: UserProfile, sessions: TrainingSession[], override?: AiTargetOverride | null): TargetSet {
  const base = computeBaseTargets(p, sessions);
  if (!override) return base;
  const check = validateTargetOverride(base, override, p);
  if (!check.ok) throw new Error(check.message ?? 'AI 微调超出安全范围');
  const targetKcal = base.baseTargetKcal + Math.round(override.calorieDelta);
  const proteinG = Math.round(override.proteinPerKg * p.weightKg);
  const fatG = Math.round((override.fatRatio * targetKcal) / 9);
  const carbsG = Math.round((targetKcal - 4 * proteinG - 9 * fatG) / 4);
  return {
    ...base,
    targetKcal,
    proteinG,
    carbsG,
    fatG,
    energyBalanceKcal: targetKcal - base.tdeeKcal,
  };
}

// ── Micronutrient estimates ─────────────────────────────────

export interface MicroTargets {
  fiber: number;
  calcium: number;
  iron: number;
  zinc: number;
  vitC: number;
  vitD: number;
}

export function microTargets(p: Pick<UserProfile, 'sex' | 'age'>): MicroTargets {
  return {
    fiber: 25,
    calcium: p.age >= 50 ? 1000 : 800,
    iron: p.sex === 'male' ? 12 : p.age >= 50 ? 10 : 18,
    zinc: p.sex === 'male' ? 12 : 8.5,
    vitC: 100,
    vitD: 10,
  };
}

export type MicroStatus = 'good' | 'near' | 'low';
export interface MicroAnalysis {
  key: MicroKey;
  label: string;
  unit: string;
  decimals: number;
  actual: number;
  raw: number;
  target: number;
  pct: number;
  status: MicroStatus;
  tip: string;
}

export const MICRO_LABEL: Record<MicroKey, string> = {
  fiber: '膳食纤维', calcium: '钙', iron: '铁', zinc: '锌', vitC: '维生素 C', vitD: '维生素 D',
};

/** Conservative estimate: applied factors discount for cooking loss / absorption. */
export function analyzeMicros(rawTotals: Nutrients, p: Pick<UserProfile, 'sex' | 'age'>): MicroAnalysis[] {
  const targets = microTargets(p);
  return MICRO_META.map((m) => {
    const raw = rawTotals[m.key];
    const actual = raw * m.factor;
    const target = targets[m.key];
    const pct = target > 0 ? actual / target : 0;
    const status: MicroStatus = pct >= 1 ? 'good' : pct >= 0.7 ? 'near' : 'low';
    return {
      key: m.key, label: MICRO_LABEL[m.key], unit: m.unit, decimals: m.decimals,
      actual, raw, target, pct, status, tip: MICRO_TIPS[m.key],
    };
  });
}

export function supplementNotes(micros: MicroAnalysis[], p: Pick<UserProfile, 'dietType' | 'age'>): string[] {
  const notes: string[] = [];
  const byKey = Object.fromEntries(micros.map((m) => [m.key, m])) as Record<MicroKey, MicroAnalysis>;
  if (byKey.vitD.status !== 'good') {
    notes.push('维生素 D：食物来源有限，估算偏低时可考虑每天补充 400–800 IU（10–20 μg）维生素 D3，不超过可耐受最高摄入量（成人 50 μg/天，即 2000 IU）。长期大剂量或正在服药请先咨询医生。');
  }
  if (p.dietType === 'vegan') {
    notes.push('维生素 B12：纯素饮食几乎无法从食物中获得足够的活性 B12，建议通过强化食品或补剂每天补充约 2.4 μg（孕期、哺乳期及 50 岁以上需求更高）。这是饮食限制带来的必要提醒，不是治疗建议。');
  }
  if (byKey.iron.status === 'low') {
    notes.push('铁：先通过饮食增加富含铁的食物；如果同时容易疲劳、脸色苍白，或属于经量较多的女性 / 素食者，建议就医查血常规和铁蛋白。是否服用铁剂、用多少，应由医生根据检查结果决定——不要自行补铁。');
  }
  if (byKey.calcium.status === 'low') {
    notes.push('钙：优先用食物补足（奶类、无糖酸奶、北豆腐、小白菜、芝麻）。饮食确实吃不够时，可在医生或药师指导下考虑小剂量钙补充剂（单次不超过 500 mg 元素钙更利于吸收）；有肾结石病史请先咨询医生。');
  }
  return notes;
}

// ── Display helpers ─────────────────────────────────────────

export function fmt(n: number, decimals = 0): string {
  if (!Number.isFinite(n)) return '0';
  return Number(n).toFixed(decimals).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

export function formatKcal(n: number): string {
  return `${Math.round(n).toLocaleString('zh-CN')}`;
}

/** Round grams for human-facing ingredient lists / shopping lists. */
export function roundGrams(n: number, step = 5): number {
  if (n <= 0) return 0;
  return Math.max(step, Math.round(n / step) * step);
}

export function formatMultiplier(x: number): string {
  const rounded = Math.round(x * 20) / 20;
  const nearestInt = Math.round(rounded);
  if (Math.abs(rounded - nearestInt) < 0.001) return `${nearestInt}`;
  return rounded.toFixed(2).replace(/0$/, '');
}

export function formatFoodAmount(_name: string, grams: number, unit?: { name: string; grams: number }): string {
  const g = Math.round(grams);
  if (unit && unit.grams > 0) {
    const count = grams / unit.grams;
    if (count >= 0.4 && count <= 8) {
      let countLabel: string;
      if (Math.abs(count - Math.round(count)) < 0.12) countLabel = `${Math.round(count)}`;
      else countLabel = `${Math.round(count * 2) / 2}`;
      if (countLabel !== '0') return `约 ${countLabel} ${unit.name} · ${g} g`;
    }
  }
  return `${g} g`;
}

export function describeGoal(goal: Goal): string {
  return { muscleGain: '增肌', fatLoss: '减脂', recomp: '塑形', maintain: '维持' }[goal];
}

export function describeTraining(sessions: TrainingSession[]): string {
  return sessions
    .map((s) => `${ACTIVITY_MAP[s.activityId]?.name ?? '运动'} ${s.minutes} 分钟`)
    .join(' + ');
}

export function productSignature(): string {
  return `${APP_NAME} 饮食规划辅助`;
}
