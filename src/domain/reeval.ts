import { fmt } from './nutrition';
import { daysBetweenKeys, toDateKey } from './dates';
import type {
  AppState, MetricRecord, ReevaluationRecord, ReevaluationState, UserProfile,
} from './types';

export const REEVAL_INTERVAL_DAYS = 21;
export const CHANGE_THRESHOLDS = { weightPct: 1.5, waistCm: 2, bodyFatPct: 1.5 };

export interface ReevalInput {
  weightKg: number;
  waistCm?: number | null;
  bodyFatPct?: number | null;
  sleep: 'good' | 'ok' | 'bad';
  fatigue: 'low' | 'mid' | 'high';
  performance: 'better' | 'same' | 'worse';
  note: string;
}

export interface ReevalPrompt {
  due: boolean;
  reason: 'interval' | 'change' | null;
  title: string;
  message: string;
  details: string[];
  signature: string;
  daysSinceTimer: number;
}

function fmtChange(value: number, decimals = 1): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${fmt(Math.abs(value), decimals)}`;
}

/**
 * Decide whether to proactively ask for a re-evaluation.
 * - Data change: weight vs last baseline ≥ 1.5%, waist ≥ 2 cm, or body fat ≥ 1.5 points.
 * - Otherwise a time-based prompt fires every 21 days, counted from the last prompt
 *   (or last re-evaluation when never prompted).
 * A dismissed change-prompt is not repeated for the same data signature.
 */
export function evaluateReevalPrompt(state: AppState, now: Date = new Date()): ReevalPrompt {
  const notDue: ReevalPrompt = {
    due: false, reason: null, title: '', message: '', details: [], signature: '',
    daysSinceTimer: 0,
  };
  const profile = state.profile;
  const baseline = state.reevaluation.baseline;
  if (!profile || !baseline) return notDue;

  const todayKey = toDateKey(now);
  const changed: string[] = [];

  const manualMetrics = state.metrics
    .filter((m) => !m.baseline && m.date >= baseline.date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  const latestWeightRec = [...manualMetrics].reverse().find((m) => typeof m.weightKg === 'number');
  const latestWaistRec = [...manualMetrics].reverse().find((m) => typeof m.waistCm === 'number');
  const latestBfRec = [...manualMetrics].reverse().find((m) => typeof m.bodyFatPct === 'number');

  const latestWeight = latestWeightRec?.weightKg ?? profile.weightKg;
  const latestWeightDate = latestWeightRec?.date ?? todayKey;
  const latestWaist = latestWaistRec?.waistCm ?? profile.waistCm ?? null;
  const latestWaistDate = latestWaistRec?.date ?? todayKey;
  const latestBf = latestBfRec?.bodyFatPct ?? profile.bodyFatPct ?? null;
  const latestBfDate = latestBfRec?.date ?? todayKey;

  const weightDelta = latestWeight - baseline.weightKg;
  const weightPct = baseline.weightKg > 0 ? (weightDelta / baseline.weightKg) * 100 : 0;
  if (Math.abs(weightPct) >= CHANGE_THRESHOLDS.weightPct) {
    changed.push(`体重 ${fmt(baseline.weightKg, 1)} → ${fmt(latestWeight, 1)} kg（${fmtChange(weightDelta)} kg，${fmtChange(weightPct)}%）`);
  }
  if (baseline.waistCm != null && latestWaist != null) {
    const d = latestWaist - baseline.waistCm;
    if (Math.abs(d) >= CHANGE_THRESHOLDS.waistCm) changed.push(`腰围 ${fmt(baseline.waistCm, 1)} → ${fmt(latestWaist, 1)} cm（${fmtChange(d)} cm）`);
  }
  if (baseline.bodyFatPct != null && latestBf != null) {
    const d = latestBf - baseline.bodyFatPct;
    if (Math.abs(d) >= CHANGE_THRESHOLDS.bodyFatPct) changed.push(`体脂率 ${fmt(baseline.bodyFatPct, 1)}% → ${fmt(latestBf, 1)}%（${fmtChange(d)} 个百分点）`);
  }

  const signature = [
    `w:${latestWeight.toFixed(1)}@${latestWeightDate}`,
    `wa:${latestWaist == null ? '-' : latestWaist.toFixed(1)}@${latestWaistDate}`,
    `bf:${latestBf == null ? '-' : latestBf.toFixed(1)}@${latestBfDate}`,
  ].join('|');

  const timerBaseKey = state.reevaluation.lastPromptAt
    ? toDateKey(new Date(state.reevaluation.lastPromptAt))
    : state.reevaluation.lastReevalAt
      ? toDateKey(new Date(state.reevaluation.lastReevalAt))
      : baseline.date;
  const daysSinceTimer = Math.max(0, daysBetweenKeys(timerBaseKey, todayKey));

  const changeDue = changed.length > 0 && signature !== state.reevaluation.lastPromptSignature;
  const intervalDue = daysSinceTimer >= REEVAL_INTERVAL_DAYS;

  if (!changeDue && !intervalDue) return { ...notDue, details: changed, signature, daysSinceTimer };

  const reason: 'interval' | 'change' = changeDue ? 'change' : 'interval';
  const title = changeDue ? '身体数据有新变化，要复评一下吗？' : '已经 3 周了，做一次复评吧';
  const details = changed.length > 0 ? changed : [`最近一次评估：${baseline.date}，体重 ${fmt(baseline.weightKg, 1)} kg`];
  const message = changeDue
    ? `你记录的数据和上次评估时不太一样：${changed.join('；')}。要不要花 1 分钟做个复评？我会重新核对你的热量和蛋白质目标。`
    : `距离上次复评或提醒已经 ${daysSinceTimer} 天（满 3 周会主动问一次）。${changed.length > 0 ? `数据也有变化：${changed.join('；')}。` : '即使体重没有变，也值得看看最近的睡眠、疲劳和训练表现。'}要不要现在花 1 分钟复评一下？`;

  return { due: true, reason, title, message, details, signature, daysSinceTimer };
}

export function markPromptShown(reeval: ReevaluationState, prompt: ReevalPrompt, nowIso: string): ReevaluationState {
  if (!prompt.due) return reeval;
  return { ...reeval, lastPromptAt: nowIso, lastPromptSignature: prompt.signature };
}

// ── Daily metric logging ────────────────────────────────────

export interface MetricInput {
  date: string;
  weightKg?: number | null;
  waistCm?: number | null;
  bodyFatPct?: number | null;
  note?: string;
}

function validateMetricValues(weightKg?: number | null, waistCm?: number | null, bodyFatPct?: number | null): void {
  if (weightKg != null && (!Number.isFinite(weightKg) || weightKg < 30 || weightKg > 300)) throw new Error('体重请输入 30–300 kg 之间的数值');
  if (waistCm != null && (!Number.isFinite(waistCm) || waistCm < 40 || waistCm > 200)) throw new Error('腰围请输入 40–200 cm 之间的数值');
  if (bodyFatPct != null && (!Number.isFinite(bodyFatPct) || bodyFatPct < 3 || bodyFatPct > 65)) throw new Error('体脂率请输入 3%–65% 之间的数值');
}

/** Insert or update a manual measurement for the given date. Baseline records are never modified. */
export function saveDailyMetric(metrics: MetricRecord[], input: MetricInput, nowIso: string): MetricRecord[] {
  validateMetricValues(input.weightKg, input.waistCm, input.bodyFatPct);
  if (input.weightKg == null && input.waistCm == null && input.bodyFatPct == null) throw new Error('至少填写体重、腰围、体脂率中的一项');
  const existing = metrics.find((m) => !m.baseline && m.date === input.date);
  let next: MetricRecord[];
  if (existing) {
    const updated: MetricRecord = {
      ...existing,
      ...(input.weightKg != null ? { weightKg: input.weightKg } : {}),
      ...(input.waistCm != null ? { waistCm: input.waistCm } : {}),
      ...(input.bodyFatPct != null ? { bodyFatPct: input.bodyFatPct } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
    };
    next = metrics.map((m) => (m === existing ? updated : m));
  } else {
    next = [...metrics, {
      id: `metric-${input.date}-${Math.random().toString(36).slice(2, 7)}`,
      date: input.date,
      weightKg: input.weightKg ?? undefined,
      waistCm: input.waistCm ?? undefined,
      bodyFatPct: input.bodyFatPct ?? undefined,
      note: input.note,
      createdAt: nowIso,
    }];
  }
  return next.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

export function makeBaselineMetric(profile: UserProfile, nowIso: string): MetricRecord {
  return {
    id: `metric-baseline-${profile.onboardedAt.slice(0, 10)}`,
    date: profile.onboardedAt.slice(0, 10),
    weightKg: profile.weightKg,
    waistCm: profile.waistCm ?? undefined,
    bodyFatPct: profile.bodyFatPct ?? undefined,
    baseline: true,
    createdAt: nowIso,
  };
}

// ── Apply re-evaluation ─────────────────────────────────────

export interface ReevalOutcome {
  state: AppState;
  record: ReevaluationRecord;
  warnings: string[];
}

export function applyReevaluation(state: AppState, input: ReevalInput, now: Date = new Date()): ReevalOutcome {
  const profile = state.profile;
  if (!profile) throw new Error('还没有个人档案，无法复评');
  validateMetricValues(input.weightKg, input.waistCm, input.bodyFatPct);
  const nowIso = now.toISOString();
  const todayKey = toDateKey(now);
  const baseline = state.reevaluation.baseline ?? {
    date: toDateKey(new Date(profile.onboardedAt)),
    weightKg: profile.weightKg,
    waistCm: profile.waistCm ?? null,
    bodyFatPct: profile.bodyFatPct ?? null,
  };

  const days = Math.max(0, daysBetweenKeys(baseline.date, todayKey));
  const weeks = days / 7;
  const rate = days >= 1 ? ((baseline.weightKg - input.weightKg) / baseline.weightKg) * 100 / weeks : 0;
  const warnings: string[] = [];

  if (days >= 7) {
    if (rate > 1) {
      warnings.push(`体重下降约 ${fmt(rate, 2)}%/周，超过常用的 1%/周 上限。不建议继续加大热量缺口或减少正餐；如伴有乏力、头晕、掉发或训练表现下降，请咨询医生或注册营养师。`);
    } else if (rate < -0.5) {
      warnings.push(`体重上升约 ${fmt(-rate, 2)}%/周，速度偏快。增肌期通常希望每周增加约 0.25%–0.5% 体重；可适当收紧热量盈余并观察腰围变化。`);
    }
  }
  if (profile.goal === 'fatLoss' && input.weightKg > baseline.weightKg * 1.015) {
    warnings.push(`这次体重比上次评估高了 ${fmt(((input.weightKg - baseline.weightKg) / baseline.weightKg) * 100, 1)}%，和减脂方向不同。先别自责——水分、盐分、生理期都可能让体重短期波动，建议连续 5–7 天晨起空腹称重看趋势。`);
  }
  if (input.sleep === 'bad' || input.fatigue === 'high') {
    warnings.push('你最近的睡眠或疲劳评分不理想：今天先不加大训练量或热量缺口，优先保证睡眠、正常吃饭和补水。如果疲劳持续超过 2 周或伴有其他不适，请咨询医生。');
  }

  const rateForRecord = days >= 1 ? Math.round(rate * 100) / 100 : 0;
  const record: ReevaluationRecord = {
    id: `reeval-${todayKey}-${Math.random().toString(36).slice(2, 7)}`,
    date: todayKey,
    createdAt: nowIso,
    weightKg: input.weightKg,
    waistCm: input.waistCm ?? null,
    bodyFatPct: input.bodyFatPct ?? null,
    sleep: input.sleep,
    fatigue: input.fatigue,
    performance: input.performance,
    note: input.note.trim(),
    previousWeightKg: baseline.weightKg,
    weeksSinceLast: Math.round(weeks * 100) / 100,
    weeklyRatePct: rateForRecord,
    ...(warnings.length > 0 ? { warning: warnings.join('\n') } : {}),
  };

  const nextProfile: UserProfile = {
    ...profile,
    weightKg: input.weightKg,
    waistCm: input.waistCm ?? null,
    bodyFatPct: input.bodyFatPct ?? null,
    updatedAt: nowIso,
  };

  const metrics = saveDailyMetric(state.metrics, {
    date: todayKey,
    weightKg: input.weightKg,
    waistCm: input.waistCm ?? null,
    bodyFatPct: input.bodyFatPct ?? null,
    note: input.note.trim() || undefined,
  }, nowIso);

  const nextState: AppState = {
    ...state,
    profile: nextProfile,
    metrics,
    reevaluation: {
      baseline: { date: todayKey, weightKg: input.weightKg, waistCm: input.waistCm ?? null, bodyFatPct: input.bodyFatPct ?? null },
      lastReevalAt: nowIso,
      lastPromptAt: nowIso,
      lastPromptSignature: undefined,
      history: [...state.reevaluation.history, record],
    },
    meta: { ...state.meta, updatedAt: nowIso },
  };

  return { state: nextState, record, warnings };
}

export interface MetricSummary {
  latestWeight?: { value: number; date: string };
  changeSinceBaselineKg?: number;
  changeSinceBaselinePct?: number;
  waistChangeCm?: number;
  bodyFatChangePct?: number;
  daysSinceBaseline: number;
}

export function summarizeMetrics(state: AppState, now: Date = new Date()): MetricSummary {
  const baseline = state.reevaluation.baseline;
  const out: MetricSummary = { daysSinceBaseline: 0 };
  if (!state.profile || !baseline) return out;
  out.daysSinceBaseline = Math.max(0, daysBetweenKeys(baseline.date, toDateKey(now)));
  const manual = state.metrics.filter((m) => !m.baseline && m.date >= baseline.date).sort((a, b) => a.date.localeCompare(b.date));
  const latestW = [...manual].reverse().find((m) => typeof m.weightKg === 'number');
  const weight = latestW?.weightKg ?? state.profile.weightKg;
  out.latestWeight = { value: weight, date: latestW?.date ?? baseline.date };
  out.changeSinceBaselineKg = Math.round((weight - baseline.weightKg) * 10) / 10;
  out.changeSinceBaselinePct = Math.round(((weight - baseline.weightKg) / baseline.weightKg) * 1000) / 10;
  const latestWaist = [...manual].reverse().find((m) => typeof m.waistCm === 'number');
  const waist = latestWaist?.waistCm ?? state.profile.waistCm ?? null;
  if (baseline.waistCm != null && waist != null) out.waistChangeCm = Math.round((waist - baseline.waistCm) * 10) / 10;
  const latestBf = [...manual].reverse().find((m) => typeof m.bodyFatPct === 'number');
  const bf = latestBf?.bodyFatPct ?? state.profile.bodyFatPct ?? null;
  if (baseline.bodyFatPct != null && bf != null) out.bodyFatChangePct = Math.round((bf - baseline.bodyFatPct) * 10) / 10;
  return out;
}
