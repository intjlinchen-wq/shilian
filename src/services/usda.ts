import type { Food, FoodCategory, Nutrients } from '../domain/types';

const round = (n: number, d = 0): number => {
  const f = 10 ** d;
  return Math.round(n * f) / f;
};

export class UsdaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsdaError';
  }
}

interface UsdaNutrient {
  nutrientId?: number;
  nutrientName?: string;
  unitName?: string;
  value?: number;
}

export interface UsdaFoodRaw {
  fdcId: number;
  description: string;
  dataType?: string;
  foodNutrients?: UsdaNutrient[];
  servingSize?: number;
  servingSizeUnit?: string;
}

export interface UsdaSearchResponse {
  totalHits?: number;
  foods?: UsdaFoodRaw[];
}

const CATEGORY_RULES: [RegExp, FoodCategory][] = [
  [/oil|butter|margarine|lard|shortening/i, 'oil'],
  [/milk|yogurt|yoghurt|cheese|cream/i, 'dairy'],
  [/bread|rice|pasta|noodle|cereal|oat|corn|potato|quinoa|flour|tortilla|bagel|bun|cracker/i, 'staple'],
  [/chicken|beef|pork|fish|salmon|tuna|shrimp|egg|turkey|lamb|meat|bacon|sausage|tofu|bean|lentil|chickpea|soy/i, 'protein'],
  [/apple|banana|orange|berry|berries|grape|peach|pear|melon|mango|pineapple|fruit|avocado/i, 'fruit'],
  [/broccoli|spinach|carrot|tomato|lettuce|cabbage|pepper|onion|mushroom|vegetable|kale|cucumber|zucchini|asparagus|bean sprout/i, 'vegetable'],
  [/almond|walnut|peanut|cashew|pistachio|nut|seed|sesame/i, 'nut'],
  [/juice|water|tea|coffee|soda|beverage|drink/i, 'beverage'],
  [/cake|cookie|candy|chocolate|sugar|syrup|jam|honey|dessert|pie|pastry|ice cream|chips/i, 'snack'],
];

export function guessFoodCategory(description: string): FoodCategory {
  for (const [re, cat] of CATEGORY_RULES) if (re.test(description)) return cat;
  return 'other';
}

function valueById(nutrients: UsdaNutrient[], ...ids: number[]): number | undefined {
  for (const id of ids) {
    const hit = nutrients.find((n) => n.nutrientId === id && typeof n.value === 'number' && Number.isFinite(n.value));
    if (hit && typeof hit.value === 'number') return hit.value;
  }
  return undefined;
}

/** Convert a USDA search hit (nutrients per 100 g) into our Food model. All missing values become 0. */
export function mapUsdaFood(raw: UsdaFoodRaw): Food {
  const ns = raw.foodNutrients ?? [];
  const kj = valueById(ns, 1062);
  const kcalRaw = valueById(ns, 1008) ?? (kj !== undefined ? kj / 4.184 : 0);
  const per100: Nutrients = {
    kcal: round(Math.max(0, kcalRaw), 1),
    protein: round(valueById(ns, 1003) ?? 0, 1),
    carbs: round(valueById(ns, 1005) ?? 0, 1),
    fat: round(valueById(ns, 1004) ?? 0, 1),
    fiber: round(valueById(ns, 1079) ?? 0, 1),
    calcium: round(valueById(ns, 1087) ?? 0, 1),
    iron: round(valueById(ns, 1089) ?? 0, 1),
    zinc: round(valueById(ns, 1095) ?? 0, 1),
    vitC: round(valueById(ns, 1162) ?? 0, 1),
    vitD: round(valueById(ns, 1114, 1112) ?? 0, 1),
  };
  const name = raw.description.trim();
  return {
    id: `usda-${raw.fdcId}`,
    name: name.charAt(0).toUpperCase() + name.slice(1),
    category: guessFoodCategory(name),
    per100,
    // USDA does not tell us the user's allergens and diet; default to the most permissive values
    // and ask the user to confirm them in the edit form before saving.
    allergens: [],
    diet: 'omnivore',
    source: 'usda',
    prep: '营养数据来自 USDA FoodData Central（每 100 g 可食部）。',
    notes: `USDA FDC ID ${raw.fdcId}${raw.dataType ? ` · ${raw.dataType}` : ''} · 导入时请核对过敏原、饮食分类与份量单位。`,
  };
}

export interface UsdaSearchOptions {
  pageSize?: number;
  apiKey?: string;
  signal?: AbortSignal;
}

/**
 * Search USDA FoodData Central. This endpoint sends permissive CORS headers, so the browser
 * can call it directly. DEMO_KEY is heavily rate-limited; users can add their own free key in Settings.
 */
export async function searchUsdaFoods(query: string, opts: UsdaSearchOptions = {}): Promise<{ foods: Food[]; totalHits: number; usedDemoKey: boolean }> {
  const q = query.trim();
  if (!q) return { foods: [], totalHits: 0, usedDemoKey: false };
  const customKey = opts.apiKey?.trim() ?? '';
  const key = customKey || 'DEMO_KEY';
  const params = new URLSearchParams({
    api_key: key,
    query: q,
    pageSize: String(Math.min(25, Math.max(1, opts.pageSize ?? 12))),
    dataType: 'Foundation,SR Legacy',
  });
  let res: Response;
  try {
    res = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?${params.toString()}`, { signal: opts.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new UsdaError('无法连接 USDA 数据库（需要能访问 api.nal.usda.gov 的网络）。国内网络可能不稳定，可稍后重试或直接手动填写食物营养。');
  }
  if (!res.ok) {
    if (res.status === 429) {
      throw new UsdaError(customKey
        ? 'USDA 接口提示请求过于频繁（429），请稍后再试。'
        : 'USDA 公共演示 Key 的额度暂时用完了（429）。可以稍后再试，或到「设置 → 营养数据」填写一个免费的 USDA API Key。');
    }
    if (res.status === 403) throw new UsdaError('USDA 拒绝了请求（403）。请检查设置里的 USDA API Key 是否正确。');
    throw new UsdaError(`USDA 搜索失败（HTTP ${res.status}），请稍后再试或手动添加食物。`);
  }
  const data = (await res.json()) as UsdaSearchResponse;
  const foods = (data.foods ?? []).map(mapUsdaFood).filter((f) => f.name && Number.isFinite(f.per100.kcal));
  return { foods, totalHits: data.totalHits ?? foods.length, usedDemoKey: !customKey };
}
