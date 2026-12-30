import { ACTIVITY_MAP } from './activities';
import {
  ACTIVITY_LEVEL_LABEL, ALLERGEN_LABEL, COOK_TIME_LABEL, DIET_LABEL, EXPERIENCE_LABEL, FLAVOR_LABEL, GOAL_LABEL,
  MEAL_SLOTS, MEAL_SLOT_LABEL, TIMING_LABEL,
} from './constants';
import { fmt } from './nutrition';
import { getPlanMicros, getPlanTotals } from './planning';
import type { DayPlan } from './types';

export interface Guidance {
  energyTitle: string;
  energyBody: string[];
  difference: string[];
  macroBody: string[];
  trainingTips: string[];
  hydration: string;
  goalLabel: string;
}

export function buildGuidance(plan: DayPlan): Guidance {
  const t = plan.targets;
  const p = plan.profileSnapshot;
  const totals = getPlanTotals(plan);
  const extraKcal = plan.extraIntakes.reduce((s, e) => s + e.nutrition.kcal, 0);
  const extraProtein = plan.extraIntakes.reduce((s, e) => s + e.nutrition.protein, 0);
  const ex = t.exerciseKcal;
  const sessions = plan.training.sessions;
  const goalLabel = GOAL_LABEL[p.goal];
  const balance = t.targetKcal - t.tdeeKcal;
  const diff = t.targetKcal - t.restTargetKcal;

  const energyBody: string[] = [];
  if (sessions.length > 0) {
    const sessionText = sessions.map((s) => {
      const a = ACTIVITY_MAP[s.activityId] ?? ACTIVITY_MAP.other;
      const intensity = s.intensity === 'easy' ? '轻松' : s.intensity === 'moderate' ? '中等' : '很累';
      return `${a.name} ${s.minutes} 分钟（${intensity}）`;
    }).join('、');
    energyBody.push(`今日训练：${sessionText}。按运动 MET 公式估算，训练本身额外消耗约 ${fmt(ex)} 千卡。`);
  } else {
    energyBody.push('今天没有安排训练，不算额外的运动消耗。');
  }
  energyBody.push(`日常总消耗 ≈ 基础代谢 ${fmt(t.bmr)} + 日常活动 ${fmt(t.neatKcal)}${ex > 0 ? ` + 训练 ${fmt(ex)}` : ''} = ${fmt(t.tdeeKcal)} 千卡。`);
  if (p.goal === 'muscleGain') {
    energyBody.push(`增肌日目标 ${fmt(t.targetKcal)} 千卡：在总消耗基础上留出约 ${fmt(balance)} 千卡的温和盈余。${ex > 0 ? '训练消耗已经计入，不需要再额外“补”一大顿。' : ''}`);
  } else if (p.goal === 'fatLoss') {
    energyBody.push(`减脂日目标 ${fmt(t.targetKcal)} 千卡：比总消耗少约 ${fmt(-balance)} 千卡（约 ${Math.round((-balance / t.tdeeKcal) * 100)}% 的温和缺口）。安全下限约 ${fmt(t.floorKcal)} 千卡，目标不会低于基础代谢与 1200/1500 千卡的较高者。`);
  } else if (p.goal === 'recomp') {
    energyBody.push(`塑形日目标 ${fmt(t.targetKcal)} 千卡：与今天的总消耗大致相当（${balance >= 0 ? '+' : '−'}${fmt(Math.abs(balance))} 千卡），靠训练刺激和充足蛋白质重塑体型。`);
  } else {
    energyBody.push(`维持日目标 ${fmt(t.targetKcal)} 千卡：与今天的总消耗大致相当（${balance >= 0 ? '+' : '−'}${fmt(Math.abs(balance))} 千卡）。`);
  }

  const difference: string[] = [];
  if (sessions.length > 0) {
    difference.push(`如果把今天当作休息日：目标约 ${fmt(t.restTargetKcal)} 千卡（蛋白质 ${fmt(t.restProteinG)} g · 碳水 ${fmt(t.restCarbsG)} g · 脂肪 ${fmt(t.restFatG)} g）。`);
    const parts: string[] = [];
    parts.push(`热量 ${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff))} 千卡`);
    const dP = t.proteinG - t.restProteinG;
    const dC = t.carbsG - t.restCarbsG;
    const dF = t.fatG - t.restFatG;
    if (dP !== 0) parts.push(`蛋白质 ${dP > 0 ? '+' : '−'}${fmt(Math.abs(dP))} g`);
    if (dC !== 0) parts.push(`碳水 ${dC > 0 ? '+' : '−'}${fmt(Math.abs(dC))} g`);
    if (dF !== 0) parts.push(`脂肪 ${dF > 0 ? '+' : '−'}${fmt(Math.abs(dF))} g`);
    difference.push(`和休息日相比，今天的目标变化是：${parts.join('，')}。${p.goal === 'fatLoss' ? '减脂日不会把训练消耗全部吃回来，只把其中一部分加到餐盘里。' : ''}`);
    difference.push('变化主要落在训练前后需要能量的碳水上；蛋白质保持稳定，用来帮助肌肉修复；脂肪不加码。');
  } else {
    difference.push('休息日不需要为了“补偿”而故意少吃，按目标把三餐和固定习惯吃齐即可。下一次训练日再按消耗加回一部分碳水和热量。');
  }
  if (plan.aiAdjustment) {
    difference.push(`AI 微调（已通过安全校验）：热量 ${plan.aiAdjustment.calorieDelta >= 0 ? '+' : '−'}${fmt(Math.abs(plan.aiAdjustment.calorieDelta))} 千卡，蛋白质 ${plan.aiAdjustment.proteinPerKg} g/kg，脂肪供能比 ${Math.round(plan.aiAdjustment.fatRatio * 100)}%。理由：${plan.aiAdjustment.reason}`);
  }

  const macroBody: string[] = [];
  const perKg = t.proteinG / p.weightKg;
  macroBody.push(`蛋白质 ${fmt(t.proteinG)} g ≈ ${perKg.toFixed(1)} g/kg 体重，${p.goal === 'fatLoss' ? '减脂期给高一些，帮助保住肌肉和饱腹感' : p.goal === 'maintain' ? '满足日常与训练修复所需' : '为训练后的肌肉修复提供充足原料'}。`);
  macroBody.push(`碳水 ${fmt(t.carbsG)} g（${Math.round((t.carbsG * 4 / t.targetKcal) * 100)}% 热量）：训练日的燃料和恢复来源，尽量分到早餐、午餐、晚餐和加餐里，不要一顿吃光。`);
  macroBody.push(`脂肪 ${fmt(t.fatG)} g（${Math.round((t.fatG * 9 / t.targetKcal) * 100)}% 热量，约 ${(t.fatG / p.weightKg).toFixed(1)} g/kg）：保证激素合成和脂溶性维生素吸收，不低于 0.8 g/kg 体重。`);
  macroBody.push(`这份清单的估算合计约 ${fmt(totals.kcal)} 千卡（蛋白质 ${fmt(totals.protein)} g · 碳水 ${fmt(totals.carbs)} g · 脂肪 ${fmt(totals.fat)} g）。食物成分是参考值，实际会有 ±10% 左右的波动。`);
  if (extraKcal > 0) {
    const offset = Math.min(extraKcal * 0.25, t.targetKcal * 0.08);
    macroBody.push(`额外记录 ${fmt(extraKcal)} 千卡已计入。剩余餐次只温和回调约 ${fmt(offset)} 千卡（额外摄入的 25%，且不超过目标的 8%），没有让你挨饿或跳餐。额外摄入里的蛋白质 ${fmt(extraProtein)} g 也照常计入，不用为它减掉正餐蛋白质。`);
  }
  macroBody.push('以上是规则引擎按 Mifflin–St Jeor 公式、活动系数和训练 MET 算出的结果；它是估算，不是对你身体的精确测量。');

  const trainingTips: string[] = [];
  const hasStrength = sessions.some((s) => ['strength', 'functional', 'combat'].includes(s.activityId) || (s.activityId === 'cardio' && s.intensity !== 'easy'));
  const totalMinutes = sessions.reduce((s, x) => s + x.minutes, 0);
  if (sessions.length === 0) {
    trainingTips.push('今天没有训练：把蛋白质和蔬菜均匀分到三餐，正常散步和日常活动就很好。');
    trainingTips.push('如果临时想加练：30 分钟中等强度运动大约多消耗 150–250 千卡；加练后可以按“调整今日安排”重新计算，不必硬扛。');
  } else {
    const timing = plan.training.timing;
    if (timing === 'morning') {
      trainingTips.push('早上训练：起床后先喝 200–300 ml 水。若空腹训练会头晕，练前吃半根香蕉或 1–2 片面包；练后 30–60 分钟内吃早餐，把碳水和蛋白质吃够。');
    } else if (timing === 'afternoon') {
      trainingTips.push('下午训练：午餐吃够主食和蛋白质。训练前 1–2 小时吃一份水果加餐；训练后 1–2 小时内吃晚餐，别用一顿大餐“犒劳”自己。');
    } else if (timing === 'evening') {
      trainingTips.push('晚上训练：下午加餐可以放在训练前 1–2 小时。练后晚餐安排在结束后 1 小时内，优先蛋白质 + 主食 + 蔬菜；太油或太辣可能影响睡眠。');
    } else {
      trainingTips.push('训练时段不固定：把下午加餐和晚餐围绕训练灵活移动。尽量在训练前 1–2 小时吃一点易消化的碳水，练后 1–2 小时内吃上蛋白质和主食。');
    }
    if (hasStrength) {
      trainingTips.push('力量 / 高强度训练日：把蛋白质均匀分到 3–4 餐，训练前后优先安排碳水和蛋白质。减脂日也不要把主食减到零，否则训练质量和恢复会先受影响。');
    } else {
      trainingTips.push('今天的训练整体强度不算高，正常吃好三餐、把蛋白质吃够就好，不需要额外加餐。');
    }
    if (totalMinutes >= 90) {
      trainingTips.push('今天训练时间较长或强度较高：练前别吃得太油太饱；练后尽快吃正餐补水。如果出现头晕、恶心、心慌或胸闷，请立即停止运动并寻求帮助。');
    }
    trainingTips.push('训练后 24 小时内肌肉修复都需要蛋白质，不必抢在所谓的“黄金 30 分钟”内硬塞一顿大餐。');
  }
  const hydration = sessions.length > 0
    ? '训练前 2 小时约 500 ml 水；训练中每 15–20 分钟 150–250 ml。出汗多、训练超过 60–90 分钟或天气炎热时，可考虑含钠的电解质饮料。日常以尿色淡黄为参考，不要等到很渴才喝。'
    : '今天没有额外训练，也记得分次喝水；以尿色淡黄为参考即可。天气炎热或步行较多时适当增加。';

  return {
    energyTitle: `${goalLabel}日 · 今日热量依据`,
    energyBody, difference, macroBody, trainingTips, hydration, goalLabel,
  };
}

/** Compact structured plan digest for LLM prompts. Avoids exposing nickname or raw API keys. */
export function buildPlanDigest(plan: DayPlan): Record<string, unknown> {
  const p = plan.profileSnapshot;
  const totals = getPlanTotals(plan);
  const micros = getPlanMicros(plan);
  return {
    date: plan.date,
    profile: {
      sex: p.sex === 'male' ? '男' : '女',
      age: p.age,
      heightCm: p.heightCm,
      weightKg: p.weightKg,
      goal: GOAL_LABEL[p.goal],
      activityLevel: ACTIVITY_LEVEL_LABEL[p.activityLevel],
      dietType: DIET_LABEL[p.dietType],
      allergens: p.allergens.map((a) => ALLERGEN_LABEL[a]),
      lactoseIntolerance: p.lactoseIntolerance,
      cultural: p.cultural,
      tastes: p.tastes.map((t) => FLAVOR_LABEL[t]),
      cookTime: COOK_TIME_LABEL[p.cookTime],
      experience: EXPERIENCE_LABEL[p.experience],
      weeklyFrequency: p.weeklyFrequency,
    },
    targets: {
      kcal: plan.targets.targetKcal, proteinG: plan.targets.proteinG, carbsG: plan.targets.carbsG, fatG: plan.targets.fatG,
      tdeeKcal: Math.round(plan.targets.tdeeKcal), exerciseKcal: Math.round(plan.targets.exerciseKcal),
      baseTargetKcal: plan.targets.baseTargetKcal, floorKcal: Math.round(plan.targets.floorKcal),
    },
    plannedTotals: {
      kcal: Math.round(totals.kcal), proteinG: Math.round(totals.protein), carbsG: Math.round(totals.carbs), fatG: Math.round(totals.fat),
    },
    training: {
      timing: TIMING_LABEL[plan.training.timing],
      sessions: plan.training.sessions.map((s) => ({
        activityId: s.activityId,
        activity: ACTIVITY_MAP[s.activityId]?.name ?? '运动',
        minutes: s.minutes,
        intensity: s.intensity === 'easy' ? '轻松' : s.intensity === 'moderate' ? '中等' : '很累',
      })),
    },
    meals: MEAL_SLOTS.map((slot) => ({
      slot,
      label: MEAL_SLOT_LABEL[slot],
      eaten: plan.meals[slot].eaten,
      entries: plan.meals[slot].entries.map((e) => ({
        name: e.name, amount: e.amountLabel, kcal: Math.round(e.nutrition.kcal),
        proteinG: Math.round(e.nutrition.protein * 10) / 10,
        carbsG: Math.round(e.nutrition.carbs * 10) / 10,
        fatG: Math.round(e.nutrition.fat * 10) / 10,
        ...(e.fixedHabitId ? { fixedHabit: true } : {}),
      })),
    })),
    extraIntakes: plan.extraIntakes.map((e) => ({ name: e.name, amount: e.amountLabel, kcal: Math.round(e.nutrition.kcal) })),
    microEstimates: micros.map((m) => ({ key: m.key, label: m.label, status: m.status === 'good' ? '充足' : m.status === 'near' ? '接近' : '偏低', actual: Number(m.actual.toFixed(1)), target: m.target, unit: m.unit })),
    aiAdjustment: plan.aiAdjustment ?? null,
    notes: plan.notices,
  };
}

export const GUIDANCE_FALLBACK_TEXT = '规则引擎会优先保证安全边界；AI 的补充解释只做科普，不替代医生或注册营养师。';
