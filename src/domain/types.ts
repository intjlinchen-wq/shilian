export type Sex = 'male' | 'female';
export type Goal = 'muscleGain' | 'fatLoss' | 'recomp' | 'maintain';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'high';
export type DietType = 'omnivore' | 'lactoOvo' | 'vegan';
export type Allergen = 'dairy' | 'egg' | 'peanut' | 'treeNut' | 'soy' | 'wheat' | 'fish' | 'shellfish' | 'sesame';
export type CulturalRestriction = 'pork' | 'beef';
export type FlavorTag = 'light' | 'home' | 'spicy' | 'sourSpicy' | 'sweetSour' | 'savory' | 'sweet';
export type CookTime = '15' | '30' | '45' | 'any';
export type Experience = 'beginner' | 'intermediate' | 'advanced';
export type TrainingTiming = 'morning' | 'afternoon' | 'evening' | 'flexible';
export type Intensity = 'easy' | 'moderate' | 'hard';
export type MealSlot = 'breakfast' | 'morningSnack' | 'lunch' | 'afternoonSnack' | 'dinner';
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'morningSnack', 'lunch', 'afternoonSnack', 'dinner'];

export interface Nutrients {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  calcium: number;
  iron: number;
  zinc: number;
  vitC: number;
  vitD: number;
}

export type NutrientKey = keyof Nutrients;

export interface FoodPortion {
  name: string;
  grams: number;
}

export type FoodCategory =
  | 'staple'
  | 'protein'
  | 'dairy'
  | 'legume'
  | 'vegetable'
  | 'fruit'
  | 'nut'
  | 'oil'
  | 'seasoning'
  | 'snack'
  | 'beverage'
  | 'other';

export type FoodSource = 'builtin' | 'custom' | 'usda';

export interface Food {
  id: string;
  name: string;
  category: FoodCategory;
  per100: Nutrients;
  /** Empty list means no declared allergen. */
  allergens: Allergen[];
  /** The strictest diet that can eat this food: vegan = everyone, lactoOvo = contains egg/dairy, omnivore = contains meat/fish. */
  diet: DietType;
  unit?: FoodPortion;
  prep?: string;
  source: FoodSource;
  notes?: string;
  tags?: string[];
  isTreat?: boolean;
}

export type RecipeRole = 'breakfast' | 'protein' | 'veg' | 'staple' | 'snack' | 'other';
export type RecipeSource = 'builtin' | 'custom';

export interface RecipeIngredient {
  foodId: string;
  grams: number;
}

export interface Recipe {
  id: string;
  name: string;
  role: RecipeRole;
  ingredients: RecipeIngredient[];
  steps: string[];
  cookMinutes: number;
  flavors: FlavorTag[];
  source: RecipeSource;
  description?: string;
}

export interface ActivityDef {
  id: string;
  name: string;
  emoji: string;
  hint?: string;
  mets: Record<Intensity, number>;
}

export interface TrainingSession {
  id: string;
  activityId: string;
  minutes: number;
  intensity: Intensity;
}

export interface TrainingDay {
  sessions: TrainingSession[];
  timing: TrainingTiming;
}

export interface Habit {
  id: string;
  foodId: string;
  grams: number;
  slot: MealSlot;
  createdAt: string;
}

export interface UserProfile {
  nickname: string;
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  waistCm?: number | null;
  bodyFatPct?: number | null;
  goal: Goal;
  experience: Experience;
  activityLevel: ActivityLevel;
  trainingTypes: string[];
  weeklyFrequency: number;
  trainingTiming: TrainingTiming;
  dietType: DietType;
  allergens: Allergen[];
  lactoseIntolerance: boolean;
  cultural: CulturalRestriction[];
  tastes: FlavorTag[];
  cookTime: CookTime;
  disliked: string[];
  habits: Habit[];
  healthScreenedAt: string;
  onboardedAt: string;
  updatedAt: string;
  /** Stable per-profile seed used for deterministic menu rotation. */
  seed: string;
}

export interface TargetSet {
  bmr: number;
  neatKcal: number;
  exerciseKcal: number;
  tdeeKcal: number;
  /** Before an AI micro-adjustment. */
  baseTargetKcal: number;
  baseProteinG: number;
  baseCarbsG: number;
  baseFatG: number;
  /** Final targets after a validated AI micro-adjustment (if any). */
  targetKcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  floorKcal: number;
  /** Positive = surplus, negative = deficit, relative to TDEE. */
  energyBalanceKcal: number;
  restTargetKcal: number;
  restProteinG: number;
  restCarbsG: number;
  restFatG: number;
}

export interface AiTargetOverride {
  calorieDelta: number;
  proteinPerKg: number;
  fatRatio: number;
  reason: string;
  appliedAt: string;
  model?: string;
}

export interface PlanIngredient {
  name: string;
  grams: number;
}

export interface PlanEntry {
  id: string;
  kind: 'recipe' | 'food';
  refId: string;
  name: string;
  emoji: string;
  /** Human-readable amount such as "约 1.15 份" or "约 2 个 · 100 g". */
  amountLabel: string;
  grams?: number;
  multiplier?: number;
  nutrition: Nutrients;
  ingredients?: PlanIngredient[];
  steps?: string[];
  prep?: string;
  fixedHabitId?: string;
  /** Safety audit snapshot: allergens of all underlying ingredients. */
  allergens: Allergen[];
  /** Safety audit snapshot: strictest diet that can eat this entry. */
  diet: DietType;
}

export interface MealPlan {
  slot: MealSlot;
  entries: PlanEntry[];
  eaten: boolean;
}

export type ExtraIntakeKind = 'food' | 'recipe';

export interface ExtraIntake {
  id: string;
  name: string;
  kind: ExtraIntakeKind;
  refId?: string;
  grams?: number;
  amountLabel: string;
  nutrition: Nutrients;
  addedAt: string;
}

export interface ShoppingItem {
  id: string;
  name: string;
  grams: number;
  amountText: string;
  category: FoodCategory;
  checked: boolean;
}

export interface PlanAdjustmentLog {
  id: string;
  at: string;
  title: string;
  detail: string;
}

export interface AiExplanation {
  title: string;
  summary: string;
  points: { heading: string; text: string }[];
  createdAt: string;
  model: string;
}

export interface DayPlan {
  id: string;
  date: string;
  variant: number;
  generatedAt: string;
  updatedAt: string;
  profileSnapshot: UserProfile;
  targets: TargetSet;
  training: TrainingDay;
  meals: Record<MealSlot, MealPlan>;
  habitIds: string[];
  extraIntakes: ExtraIntake[];
  shoppingList: ShoppingItem[];
  adjustments: PlanAdjustmentLog[];
  aiAdjustment?: AiTargetOverride | null;
  aiExplanation?: AiExplanation;
  notices: string[];
}

export interface MetricRecord {
  id: string;
  date: string;
  weightKg?: number;
  waistCm?: number;
  bodyFatPct?: number;
  sleep?: 'good' | 'ok' | 'bad';
  fatigue?: 'low' | 'mid' | 'high';
  performance?: 'better' | 'same' | 'worse';
  note?: string;
  /** created from onboarding baseline rather than a manual measurement */
  baseline?: boolean;
  createdAt: string;
}

export interface ReevaluationRecord {
  id: string;
  date: string;
  createdAt: string;
  weightKg: number;
  waistCm?: number | null;
  bodyFatPct?: number | null;
  sleep: 'good' | 'ok' | 'bad';
  fatigue: 'low' | 'mid' | 'high';
  performance: 'better' | 'same' | 'worse';
  note: string;
  previousWeightKg: number;
  weeksSinceLast: number;
  weeklyRatePct: number;
  warning?: string;
}

export interface ReevaluationState {
  baseline: MetricBaseline | null;
  lastReevalAt?: string;
  lastPromptAt?: string;
  lastPromptSignature?: string;
  history: ReevaluationRecord[];
}

export interface MetricBaseline {
  date: string;
  weightKg: number;
  waistCm?: number | null;
  bodyFatPct?: number | null;
}

export interface AiSettings {
  provider: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  useProxy: boolean;
}

export interface AppSettings {
  ai: AiSettings;
  usdaKey: string;
}

export interface AppState {
  schemaVersion: 1;
  profile: UserProfile | null;
  plans: Record<string, DayPlan>;
  metrics: MetricRecord[];
  reevaluation: ReevaluationState;
  settings: AppSettings;
  customFoods: Food[];
  customRecipes: Recipe[];
  meta: { createdAt: string; updatedAt: string };
}

export type PlanBuildLog = { title: string; detail: string };
