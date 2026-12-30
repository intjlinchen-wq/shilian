import { makeLocalId, newSession } from './activities';
import { toDateKey } from './dates';
import type { Intensity, TrainingDay, UserProfile } from './types';

/** Profile form data before server-generated fields (timestamps, stable seed). */
export type ProfileDraft = Omit<UserProfile, 'seed' | 'onboardedAt' | 'healthScreenedAt' | 'updatedAt'>;

export function defaultProfileDraft(): ProfileDraft {
  return {
    nickname: '',
    sex: 'male',
    age: 28,
    heightCm: 172,
    weightKg: 65,
    waistCm: null,
    bodyFatPct: null,
    goal: 'maintain',
    experience: 'beginner',
    activityLevel: 'light',
    trainingTypes: ['strength'],
    weeklyFrequency: 3,
    trainingTiming: 'flexible',
    dietType: 'omnivore',
    allergens: [],
    lactoseIntolerance: false,
    cultural: [],
    tastes: ['home'],
    cookTime: '30',
    disliked: [],
    habits: [],
  };
}

/** Sensible starting point for "today's training" derived from preferences; the user can edit it freely. */
export function defaultTrainingFor(profile: Pick<UserProfile, 'trainingTypes' | 'weeklyFrequency' | 'trainingTiming' | 'experience'>): TrainingDay {
  const types = profile.trainingTypes.filter(Boolean);
  if (types.length === 0 || profile.weeklyFrequency <= 0) return { sessions: [], timing: profile.trainingTiming };
  const intensity: Intensity = profile.experience === 'beginner' ? 'easy' : 'moderate';
  return {
    sessions: [newSession(types[0], 45, intensity)],
    timing: profile.trainingTiming,
  };
}

/** Convert a completed onboarding/edit draft into a full profile. Existing seed/onboardedAt are preserved when passed. */
export function createProfileFromDraft(draft: ProfileDraft, now: Date, existing?: Pick<UserProfile, 'seed' | 'onboardedAt' | 'healthScreenedAt'>): UserProfile {
  const nowIso = now.toISOString();
  const nickname = draft.nickname.trim();
  return {
    ...draft,
    nickname,
    disliked: Array.from(new Set(draft.disliked.map((d) => d.trim()).filter(Boolean))),
    trainingTypes: Array.from(new Set(draft.trainingTypes)),
    tastes: Array.from(new Set(draft.tastes)),
    allergens: Array.from(new Set(draft.allergens)),
    cultural: Array.from(new Set(draft.cultural)),
    seed: existing?.seed ?? `seed-${makeLocalId('u')}`,
    onboardedAt: existing?.onboardedAt ?? nowIso,
    healthScreenedAt: existing?.healthScreenedAt ?? nowIso,
    updatedAt: nowIso,
  };
}

/** Basic cross-field validation for profile drafts. Returns a Chinese error message or null. */
export function validateProfileDraft(draft: ProfileDraft): string | null {
  if (!Number.isFinite(draft.age) || draft.age < 18 || draft.age > 90) return '年龄请填写 18–90 岁之间的整数（本工具仅面向成年人）。';
  if (!Number.isFinite(draft.heightCm) || draft.heightCm < 120 || draft.heightCm > 230) return '身高请填写 120–230 cm 之间的数值。';
  if (!Number.isFinite(draft.weightKg) || draft.weightKg < 35 || draft.weightKg > 250) return '体重请填写 35–250 kg 之间的数值。';
  if (draft.waistCm != null && (!Number.isFinite(draft.waistCm) || draft.waistCm < 40 || draft.waistCm > 200)) return '腰围请填写 40–200 cm 之间的数值，或留空。';
  if (draft.bodyFatPct != null && (!Number.isFinite(draft.bodyFatPct) || draft.bodyFatPct < 3 || draft.bodyFatPct > 65)) return '体脂率请填写 3%–65% 之间的数值，或留空。';
  if (!Number.isFinite(draft.weeklyFrequency) || draft.weeklyFrequency < 0 || draft.weeklyFrequency > 7) return '每周训练次数请填写 0–7 次。';
  if (draft.weeklyFrequency > 0 && draft.trainingTypes.length === 0) return '每周有训练的话，请至少选择一种常做的运动。';
  if (draft.goal === 'fatLoss' && draft.sex === 'female' && draft.age < 18) return '本工具仅面向成年人。';
  if (draft.habits.some((h) => h.foodId === '') || draft.habits.some((h) => !Number.isFinite(h.grams) || h.grams < 1)) return '固定习惯需要选择食物并填写有效的克数。';
  return null;
}

export function profileAgeDays(profile: Pick<UserProfile, 'onboardedAt'>, now: Date = new Date()): number {
  return Math.max(0, Math.round((now.getTime() - new Date(profile.onboardedAt).getTime()) / 86400000));
}

export function todayKeyFor(now: Date = new Date()): string {
  return toDateKey(now);
}
