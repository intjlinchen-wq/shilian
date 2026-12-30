import type { Allergen, DietType, Food, FoodCategory, Nutrients } from './types';

type FoodOpts = Partial<Pick<Food, 'unit' | 'prep' | 'notes' | 'tags' | 'isTreat'>>;

/** All nutrient values are per 100 g edible portion. */
function food(
  id: string,
  name: string,
  category: FoodCategory,
  diet: DietType,
  allergens: Allergen[],
  values: [kcal: number, protein: number, carbs: number, fat: number, fiber: number, calcium: number, iron: number, zinc: number, vitC: number, vitD: number],
  opts: FoodOpts = {},
): Food {
  const [kcal, protein, carbs, fat, fiber, calcium, iron, zinc, vitC, vitD] = values;
  return {
    id,
    name,
    category,
    diet,
    allergens,
    source: 'builtin',
    per100: { kcal, protein, carbs, fat, fiber, calcium, iron, zinc, vitC, vitD },
    ...opts,
  };
}

const V: DietType = 'vegan';
const L: DietType = 'lactoOvo';
const O: DietType = 'omnivore';

/**
 * Built-in reference foods. Values are compiled and rounded from public food composition
 * references (China Food Composition Tables, USDA FoodData Central, manufacturer typical
 * values). They are estimates for planning, not laboratory measurements.
 */
export const BUILTIN_FOODS: Food[] = [
  // ── 主食谷薯 ─────────────────────────────────────────────
  food('riceCooked', '白米饭（熟）', 'staple', V, [], [116, 2.6, 25.9, 0.3, 0.3, 10, 0.3, 0.5, 0, 0], {
    unit: { name: '碗', grams: 150 }, prep: '熟重约 150 g 一碗；实际热量按熟重计。', notes: '熟米饭重量约是生米的 2.3 倍。',
  }),
  food('brownRiceCooked', '糙米饭（熟）', 'staple', V, [], [111, 2.6, 23.0, 0.9, 1.8, 10, 0.4, 0.6, 0, 0], { unit: { name: '碗', grams: 150 }, prep: '糙米提前浸泡 2 小时，按 1:1.3 加水煮熟。' }),
  food('quinoaCooked', '藜麦（熟）', 'staple', V, [], [120, 4.4, 21.3, 1.9, 2.8, 17, 1.5, 1.1, 0, 0], { prep: '藜麦冲洗后按 1:2 加水煮 15 分钟，沥干。' }),
  food('milletDry', '小米（生）', 'staple', V, [], [361, 9.0, 75.1, 3.1, 1.6, 12, 5.0, 2.0, 0, 0], { prep: '小米洗净，加约 8 倍水煮 20–25 分钟成粥。' }),
  food('oatsDry', '燕麦片（生）', 'staple', V, ['wheat'], [379, 13.2, 67.7, 6.5, 10.1, 52, 4.3, 3.6, 0, 0], {
    unit: { name: '勺', grams: 15 }, prep: '生燕麦片，可用牛奶或水煮 3–5 分钟。', notes: '燕麦本身不含小麦麸质，但常与小麦交叉污染；本工具按保守原则作麸质提示。严重过敏请选认证无麸质燕麦。',
  }),
  food('wholeWheatBread', '全麦面包', 'staple', V, ['wheat'], [247, 13.0, 41.0, 3.4, 6.8, 30, 2.5, 1.8, 0, 0], { unit: { name: '片', grams: 35 }, prep: '查看配料表，优先选全麦粉排第一位的产品。' }),
  food('mantou', '全麦馒头', 'staple', V, ['wheat'], [223, 7.0, 47.0, 1.1, 1.3, 18, 1.0, 0.7, 0, 0], { unit: { name: '个', grams: 100 }, prep: '蒸热即可。' }),
  food('sweetPotatoSteamed', '蒸红薯', 'staple', V, [], [86, 1.6, 20.1, 0.2, 3.0, 24, 0.7, 0.2, 8, 0], { unit: { name: '根', grams: 200 }, prep: '洗净带皮蒸 15–20 分钟，或切块微波 5–7 分钟。' }),
  food('cornBoiled', '玉米（煮）', 'staple', V, [], [112, 4.0, 22.8, 1.2, 2.9, 6, 0.6, 0.8, 5, 0], { unit: { name: '根', grams: 180 }, prep: '甜玉米或糯玉米，水开后煮 8–10 分钟。' }),
  food('potatoSteamed', '蒸土豆', 'staple', V, [], [81, 2.0, 17.8, 0.2, 1.2, 10, 0.6, 0.3, 12, 0], { unit: { name: '个', grams: 180 }, prep: '切块蒸 15 分钟；放凉一点吃升糖更慢。' }),
  food('lotusRoot', '莲藕', 'staple', V, [], [47, 1.9, 11.5, 0.2, 2.2, 39, 1.4, 0.23, 44, 0], { prep: '可清炒或炖汤。' }),
  food('yam', '山药', 'staple', V, [], [57, 1.9, 12.4, 0.2, 0.8, 16, 0.3, 0.27, 5, 0], { prep: '蒸 15–20 分钟或切片快炒。' }),

  // ── 肉、蛋、鱼、虾 ────────────────────────────────────────
  food('chickenBreastRaw', '鸡胸肉（生）', 'protein', O, [], [118, 24.6, 0.6, 1.9, 0, 5, 0.7, 0.9, 0, 0.1], { prep: '去皮鸡胸肉。切片抓少许淀粉更嫩，煎、炒、蒸均可。' }),
  food('chickenThighSkinlessRaw', '去皮鸡腿肉（生）', 'protein', O, [], [133, 19.2, 0, 5.5, 0, 9, 1.0, 1.7, 0, 0.2], { prep: '去皮去骨鸡腿肉，切块炒或蒸。' }),
  food('leanBeefRaw', '瘦牛肉（生）', 'protein', O, [], [106, 20.2, 1.2, 2.3, 0, 9, 2.8, 4.0, 0, 0.1], { prep: '牛里脊或牛腱，逆纹切片；快炒或炖煮。' }),
  food('porkTenderloinRaw', '猪里脊（生）', 'protein', O, [], [143, 20.3, 1.5, 6.2, 0, 6, 1.0, 2.0, 0, 0.3], { prep: '切丝或切片，少油快炒。' }),
  food('salmonRaw', '三文鱼（生）', 'protein', O, ['fish'], [208, 20.4, 0, 13.4, 0, 9, 0.3, 0.4, 0, 11.0], { prep: '去皮三文鱼柳，煎或烤 8–10 分钟。' }),
  food('codRaw', '鳕鱼（生）', 'protein', O, ['fish'], [88, 20.4, 0, 0.5, 0, 16, 0.2, 0.5, 0, 1.5], { prep: '解冻后擦干水分，清蒸 8–10 分钟。' }),
  food('shrimpRaw', '虾仁（生）', 'protein', O, ['shellfish'], [85, 18.6, 0.9, 0.8, 0, 60, 0.8, 1.3, 0, 0.2], { prep: '去虾线，沸水焯 1–2 分钟或快炒至变红。' }),
  food('tunaCanned', '金枪鱼罐头（水浸）', 'protein', O, ['fish'], [116, 25.5, 0, 0.8, 0, 10, 1.0, 0.8, 0, 1.0], { prep: '沥干水分，拌入蔬菜即可。' }),
  food('egg', '鸡蛋', 'protein', L, ['egg'], [143, 13.3, 2.8, 8.8, 0, 56, 1.8, 1.1, 0, 2.0], {
    unit: { name: '个', grams: 50 }, prep: '每个约 50 g 可食部。水开后煮 7–8 分钟成全熟蛋。',
  }),

  // ── 豆制品与豆类 ──────────────────────────────────────────
  food('tofuFirm', '北豆腐', 'legume', V, ['soy'], [116, 12.2, 1.5, 4.8, 0.5, 138, 1.9, 1.2, 0, 0], { prep: '切块煎或炖；北豆腐钙含量高于内酯豆腐。' }),
  food('tofuDried', '豆腐干', 'legume', V, ['soy'], [140, 16.2, 11.5, 3.6, 0.8, 308, 4.9, 1.8, 0, 0], { prep: '切片快炒或凉拌。' }),
  food('soyMilkUnsweetened', '无糖豆浆', 'legume', V, ['soy'], [31, 3.0, 1.2, 1.6, 0.6, 15, 0.6, 0.3, 0, 0], {
    unit: { name: '杯', grams: 300 }, prep: '选配料只有大豆和水的无糖豆浆；自制须彻底煮沸。',
  }),
  food('edamameCooked', '毛豆（煮）', 'legume', V, ['soy'], [131, 13.1, 10.5, 5.0, 4.0, 135, 3.5, 1.1, 6, 0], { prep: '水开后煮 5–6 分钟，捞出剥壳。' }),
  food('chickpeasCooked', '鹰嘴豆（熟）', 'legume', V, [], [164, 8.9, 27.4, 2.6, 7.6, 49, 2.9, 1.5, 1.3, 0], { prep: '干豆浸泡 8 小时后煮 45–60 分钟，或使用无添加的熟豆罐头。' }),
  food('kidneyBeansCooked', '红腰豆（熟）', 'legume', V, [], [127, 8.7, 22.8, 0.5, 6.4, 35, 2.2, 1.0, 0, 0], { prep: '干豆须浸泡后充分煮熟；罐头沥干冲洗。' }),
  food('lentilsCooked', '小扁豆（熟）', 'legume', V, [], [116, 9.0, 20.1, 0.4, 7.9, 19, 3.3, 1.3, 1.5, 0], { prep: '干扁豆煮 20–25 分钟至软。' }),
  food('tempeh', '天贝', 'legume', V, ['soy'], [192, 20.3, 7.6, 11.4, 3.0, 111, 2.7, 1.9, 0, 0], { prep: '切片煎至两面金黄或蒸后拌炒。' }),

  // ── 奶类与补充 ────────────────────────────────────────────
  food('milkWhole', '全脂牛奶', 'dairy', L, ['dairy'], [64, 3.3, 4.9, 3.6, 0, 107, 0.1, 0.4, 0, 1.1], {
    unit: { name: '杯', grams: 250 }, prep: '每杯约 250 ml。可直接喝或加热。', notes: '乳糖不耐受请避开普通牛奶；可选无乳糖奶。',
  }),
  food('milkSkim', '脱脂牛奶', 'dairy', L, ['dairy'], [35, 3.4, 5.0, 0.2, 0, 122, 0.1, 0.4, 0, 1.0], {
    unit: { name: '杯', grams: 250 }, prep: '每杯约 250 ml。', notes: '乳糖不耐受请避开普通牛奶。',
  }),
  food('greekYogurt', '无糖希腊酸奶', 'dairy', L, ['dairy'], [73, 9.5, 3.8, 2.0, 0, 100, 0.1, 0.6, 0, 0], { unit: { name: '杯', grams: 150 }, prep: '选配料为生牛乳和发酵菌的无糖产品。' }),
  food('yogurtUnsweetened', '无糖原味酸奶', 'dairy', L, ['dairy'], [62, 3.2, 4.5, 3.3, 0, 110, 0.1, 0.5, 0, 0], { unit: { name: '杯', grams: 150 }, prep: '避开"风味发酵乳"与添加糖产品。' }),
  food('cheeseCheddar', '切达奶酪', 'dairy', L, ['dairy'], [403, 25.0, 1.3, 33.1, 0, 721, 0.7, 3.1, 0, 0.6], { unit: { name: '片', grams: 20 }, prep: '少量用于调味，注意份量。' }),
  food('wheyProtein', '乳清蛋白粉', 'dairy', L, ['dairy'], [400, 80.0, 8.0, 6.0, 0, 100, 0.5, 1.0, 0, 0], {
    unit: { name: '勺', grams: 30 }, prep: '一份约 30 g，按产品说明冲调。', notes: '不是必需品；优先从食物获得蛋白质。',
  }),

  // ── 蔬菜 ──────────────────────────────────────────────────
  food('broccoli', '西兰花', 'vegetable', V, [], [36, 4.1, 4.3, 0.6, 1.6, 67, 1.0, 0.8, 51, 0], { prep: '切小朵，沸水焯 1–2 分钟或蒸 4–5 分钟。' }),
  food('spinach', '菠菜', 'vegetable', V, [], [28, 2.6, 4.5, 0.3, 1.7, 66, 2.9, 0.85, 32, 0], { prep: '沸水焯 30 秒去部分草酸，再快炒或凉拌。' }),
  food('lettuce', '生菜', 'vegetable', V, [], [16, 1.4, 2.1, 0.3, 1.3, 34, 0.9, 0.27, 13, 0], { prep: '洗净可生吃，或沸水烫 10 秒。' }),
  food('tomato', '番茄', 'vegetable', V, [], [20, 0.9, 4.0, 0.2, 1.2, 10, 0.3, 0.2, 19, 0], { prep: '切块快炒或煮汤。' }),
  food('cucumber', '黄瓜', 'vegetable', V, [], [16, 0.8, 3.2, 0.2, 0.5, 24, 0.5, 0.18, 9, 0], { prep: '洗净拍碎凉拌。' }),
  food('carrot', '胡萝卜', 'vegetable', V, [], [39, 1.0, 8.8, 0.2, 2.8, 32, 1.0, 0.23, 13, 0], { prep: '切丝快炒或切块炖煮。' }),
  food('bellPepper', '彩椒', 'vegetable', V, [], [26, 1.0, 5.5, 0.2, 1.4, 14, 0.8, 0.2, 128, 0], { prep: '切块快炒或生吃；维 C 丰富。' }),
  food('shiitakeFresh', '鲜香菇', 'vegetable', V, [], [26, 2.2, 5.2, 0.3, 3.3, 2, 0.3, 1.0, 1, 0], { prep: '切片炒或蒸。' }),
  food('enoki', '金针菇', 'vegetable', V, [], [32, 2.4, 6.0, 0.4, 2.7, 1, 0.4, 0.4, 2, 0], { prep: '去根洗净，煮或蒸 3–5 分钟至熟。' }),
  food('pumpkin', '南瓜', 'vegetable', V, [], [23, 0.7, 5.3, 0.1, 0.8, 16, 0.4, 0.14, 8, 0], { prep: '去皮切块蒸 10 分钟。' }),
  food('zucchini', '西葫芦', 'vegetable', V, [], [19, 0.8, 3.8, 0.2, 0.8, 15, 0.4, 0.2, 19, 0], { prep: '切片快炒。' }),
  food('eggplant', '茄子', 'vegetable', V, [], [23, 1.1, 4.9, 0.2, 1.3, 24, 0.5, 0.23, 5, 0], { prep: '切块蒸或喷少量油烤，避免油炸吸油。' }),
  food('cabbage', '圆白菜', 'vegetable', V, [], [24, 1.5, 4.6, 0.1, 1.0, 49, 0.6, 0.23, 40, 0], { prep: '手撕洗净，大火快炒。' }),
  food('napaCabbage', '大白菜', 'vegetable', V, [], [17, 1.5, 3.2, 0.1, 1.0, 50, 0.7, 0.38, 31, 0], { prep: '切段炒或炖。' }),
  food('greenBeans', '四季豆', 'vegetable', V, [], [31, 2.0, 6.0, 0.3, 3.4, 42, 1.0, 0.3, 16, 0], { prep: '必须彻底加热至熟透；先焯 2 分钟再炒。' }),
  food('asparagus', '芦笋', 'vegetable', V, [], [20, 2.2, 3.9, 0.1, 2.0, 23, 0.9, 0.6, 45, 0], { prep: '去老根，焯 1 分钟后快炒。' }),
  food('winterMelon', '冬瓜', 'vegetable', V, [], [12, 0.4, 2.6, 0.2, 0.7, 19, 0.2, 0.1, 18, 0], { prep: '去皮切片煮汤或清炒。' }),
  food('onion', '洋葱', 'vegetable', V, [], [40, 1.1, 9.0, 0.1, 1.7, 24, 0.3, 0.23, 8, 0], { prep: '切丝快炒。' }),
  food('celery', '芹菜', 'vegetable', V, [], [16, 0.7, 3.3, 0.2, 1.6, 80, 1.2, 0.24, 8, 0], { prep: '去叶切段，焯后快炒或凉拌。' }),
  food('kelp', '海带（水发）', 'vegetable', V, [], [16, 1.1, 3.0, 0.1, 0.9, 241, 1.5, 0.4, 0, 0], { prep: '泡发洗净，切丝煮汤或凉拌。' }),
  food('woodEar', '木耳（水发）', 'vegetable', V, [], [27, 1.5, 6.0, 0.2, 2.6, 34, 5.5, 0.5, 0, 0], { prep: '干木耳冷水泡发 2–4 小时，洗净；沸水焯 2 分钟后凉拌或快炒。不可长时间泡发。' }),

  // ── 水果 ──────────────────────────────────────────────────
  food('apple', '苹果', 'fruit', V, [], [52, 0.3, 13.8, 0.2, 2.4, 6, 0.1, 0.04, 4.6, 0], { unit: { name: '个', grams: 180 }, prep: '洗净带皮吃。' }),
  food('banana', '香蕉', 'fruit', V, [], [93, 1.4, 22.0, 0.2, 2.6, 6, 0.3, 0.2, 8.7, 0], { unit: { name: '根', grams: 100 }, prep: '去皮后一根约 100 g。' }),
  food('blueberry', '蓝莓', 'fruit', V, [], [57, 0.7, 14.5, 0.3, 2.4, 6, 0.3, 0.2, 9.7, 0], { unit: { name: '盒', grams: 125 }, prep: '洗净即食。' }),
  food('strawberry', '草莓', 'fruit', V, [], [32, 0.7, 7.7, 0.3, 2.0, 16, 0.4, 0.1, 58.8, 0], { unit: { name: '颗', grams: 15 }, prep: '洗净去蒂即食。' }),
  food('orange', '橙子', 'fruit', V, [], [47, 0.9, 11.8, 0.1, 2.4, 40, 0.1, 0.1, 53, 0], { unit: { name: '个', grams: 180 }, prep: '吃整果比喝果汁更好。' }),
  food('kiwi', '猕猴桃', 'fruit', V, [], [61, 1.1, 14.7, 0.5, 3.0, 34, 0.3, 0.1, 92.7, 0], { unit: { name: '个', grams: 80 }, prep: '对半切开用勺挖食。' }),
  food('pear', '梨', 'fruit', V, [], [51, 0.4, 13.1, 0.1, 2.6, 9, 0.2, 0.1, 4.0, 0], { unit: { name: '个', grams: 180 }, prep: '洗净即食。' }),
  food('grape', '葡萄', 'fruit', V, [], [69, 0.7, 18.1, 0.2, 0.9, 10, 0.4, 0.1, 3.2, 0], { prep: '洗净即食，注意份量。' }),
  food('cherryTomato', '圣女果', 'fruit', V, [], [22, 0.9, 4.4, 0.2, 1.2, 10, 0.3, 0.2, 25, 0], { prep: '洗净即食。' }),
  food('dragonFruit', '火龙果', 'fruit', V, [], [55, 1.1, 13.0, 0.2, 1.3, 8, 0.3, 0.2, 3, 0], { prep: '对半切开挖取果肉。' }),
  food('mango', '芒果', 'fruit', V, [], [60, 0.8, 15.0, 0.4, 1.6, 11, 0.2, 0.1, 36, 0], { prep: '去皮切丁。' }),
  food('avocado', '牛油果', 'fruit', V, [], [160, 2.0, 8.5, 14.7, 6.7, 12, 0.6, 0.6, 10, 0], { unit: { name: '个', grams: 140 }, prep: '对半去核，切片或压泥。' }),
  food('peach', '桃子', 'fruit', V, [], [39, 0.9, 9.5, 0.3, 1.5, 6, 0.3, 0.2, 6.6, 0], { prep: '洗净即食。' }),

  // ── 坚果、种子与烹调油 ─────────────────────────────────────
  food('almonds', '杏仁', 'nut', V, ['treeNut'], [579, 21.2, 21.6, 49.9, 12.5, 269, 3.7, 3.1, 0, 0], { unit: { name: '颗', grams: 1.2 }, prep: '原味无盐，一天一小把即可。' }),
  food('walnuts', '核桃', 'nut', V, ['treeNut'], [654, 15.2, 13.7, 65.2, 6.7, 98, 2.9, 3.0, 0, 0], { unit: { name: '个', grams: 5 }, prep: '原味核桃仁。' }),
  food('peanuts', '花生', 'nut', V, ['peanut'], [567, 25.8, 16.1, 49.2, 8.5, 92, 4.6, 3.3, 0, 0], { prep: '原味花生；避免油炸加盐。' }),
  food('peanutButter', '花生酱', 'nut', V, ['peanut'], [588, 25.1, 20.0, 50.4, 6.0, 43, 1.9, 2.5, 0, 0], { unit: { name: '勺', grams: 15 }, prep: '选配料只有花生的无糖款。' }),
  food('sesame', '芝麻', 'nut', V, ['sesame'], [573, 17.7, 23.4, 49.7, 11.8, 975, 14.6, 7.8, 0, 0], { prep: '炒香撒在菜或饭上。' }),
  food('sesameOil', '香油', 'oil', V, ['sesame'], [898, 0, 0, 99.7, 0, 1, 0.1, 0, 0, 0], { unit: { name: '茶匙', grams: 5 }, prep: '几滴提香。' }),
  food('chiaSeeds', '奇亚籽', 'nut', V, [], [486, 16.5, 42.0, 30.7, 34.4, 631, 7.7, 4.6, 1.6, 0], { prep: '泡水 10 分钟膨胀后加入酸奶或燕麦。' }),
  food('pumpkinSeeds', '南瓜籽', 'nut', V, [], [559, 30.2, 10.7, 49.1, 6.0, 46, 8.8, 7.6, 1.9, 0], { prep: '原味南瓜籽仁。' }),
  food('oliveOil', '橄榄油', 'oil', V, [], [884, 0, 0, 100, 0, 1, 0.1, 0, 0, 0], { unit: { name: '茶匙', grams: 5 }, prep: '适合凉拌或中低温烹调。' }),
  food('canolaOil', '菜籽油', 'oil', V, [], [899, 0, 0, 99.8, 0, 0, 0, 0, 0, 0], { unit: { name: '茶匙', grams: 5 }, prep: '适合日常炒菜。' }),

  // ── 零食、饮品（额外摄入记录用） ──────────────────────────
  food('darkChocolate70', '70% 黑巧克力', 'snack', L, ['soy', 'dairy'], [598, 7.8, 45.9, 42.6, 10.9, 73, 11.9, 3.3, 0, 0], { unit: { name: '块', grams: 10 }, isTreat: true, prep: '注意份量；可能含乳制品与大豆成分。' }),
  food('potatoChips', '薯片', 'snack', L, ['dairy'], [536, 7.0, 53.0, 34.6, 4.8, 24, 1.3, 1.0, 6, 0], { isTreat: true, notes: '多数风味薯片含乳制品；原味也可能交叉污染。' }),
  food('cookies', '曲奇饼干', 'snack', L, ['wheat', 'egg', 'dairy'], [502, 5.6, 63.5, 24.5, 1.8, 30, 2.3, 0.5, 0, 0], { unit: { name: '块', grams: 20 }, isTreat: true }),
  food('cola', '可乐', 'beverage', V, [], [42, 0, 10.6, 0, 0, 2, 0.1, 0, 0, 0], { unit: { name: '罐', grams: 330 }, isTreat: true }),
  food('bubbleTea', '珍珠奶茶（全糖）', 'beverage', L, ['dairy', 'wheat'], [95, 1.0, 15.0, 3.5, 0.2, 30, 0.1, 0.2, 0, 0], { unit: { name: '杯', grams: 500 }, isTreat: true, notes: '按全糖、含珍珠与奶的常见配方估算。' }),
  food('honey', '蜂蜜', 'seasoning', V, [], [304, 0.3, 82.4, 0, 0, 6, 0.4, 0.2, 0.5, 0], { unit: { name: '茶匙', grams: 7 }, isTreat: false, notes: '纯素饮食通常不食用蜂蜜。' }),
];

export const FOOD_MAP: Record<string, Food> = Object.fromEntries(BUILTIN_FOODS.map((f) => [f.id, f]));

export const FOOD_CATEGORY_LABEL: Record<FoodCategory, string> = {
  staple: '主食谷薯',
  protein: '肉蛋鱼虾',
  dairy: '奶类',
  legume: '豆制品与豆类',
  vegetable: '蔬菜',
  fruit: '水果',
  nut: '坚果种子',
  oil: '烹调油',
  seasoning: '调味与甜味',
  snack: '零食甜点',
  beverage: '饮品',
  other: '其他',
};

export type ShoppingGroup = '蔬菜水果' | '肉蛋奶豆' | '主食谷薯' | '坚果油脂' | '其他';

export const SHOPPING_GROUP_ORDER: ShoppingGroup[] = ['蔬菜水果', '肉蛋奶豆', '主食谷薯', '坚果油脂', '其他'];

export function shoppingGroupFor(category: FoodCategory): ShoppingGroup {
  if (category === 'vegetable' || category === 'fruit') return '蔬菜水果';
  if (category === 'protein' || category === 'dairy' || category === 'legume') return '肉蛋奶豆';
  if (category === 'staple') return '主食谷薯';
  if (category === 'nut' || category === 'oil') return '坚果油脂';
  return '其他';
}

export function zeroMicros(): Pick<Nutrients, 'fiber' | 'calcium' | 'iron' | 'zinc' | 'vitC' | 'vitD'> {
  return { fiber: 0, calcium: 0, iron: 0, zinc: 0, vitC: 0, vitD: 0 };
}

/** Foods explicitly excluded by diet, allergy, lactose intolerance or cultural restrictions. */
export function foodAllowedForProfile(
  food: Pick<Food, 'allergens' | 'diet' | 'name'>,
  p: { dietType: DietType; allergens: Allergen[]; lactoseIntolerance: boolean; cultural: string[] },
): boolean {
  if (p.allergens.some((a) => food.allergens.includes(a))) return false;
  if (p.lactoseIntolerance && food.allergens.includes('dairy')) return false;
  if (p.dietType === 'vegan' && food.diet !== 'vegan') return false;
  if (p.dietType === 'lactoOvo' && food.diet === 'omnivore') return false;
  for (const c of p.cultural) {
    if (c === 'pork' && /猪|五花|培根|火腿|香肠|腊肠|排骨|叉烧|肉松|午餐肉|猪油/.test(food.name)) return false;
    if (c === 'beef' && /牛(?!奶|油果|油|磺)/.test(food.name)) return false;
  }
  return true;
}

export function findFood(id: string, allFoods: Food[]): Food | undefined {
  return allFoods.find((f) => f.id === id);
}

export function allFoodsWith(customFoods: Food[]): Food[] {
  return [...BUILTIN_FOODS, ...customFoods];
}

/** Split a free-text "不喜欢" field into short tokens. */
export function parseDisliked(raw: string): string[] {
  return raw
    .split(/[,，、;；\s]+/)
    .map((t) => t.trim().replace(/^(不吃|不喜欢吃|不喜欢|讨厌|不要吃|不要)/, '').trim())
    .filter((t) => t.length >= 1)
    .slice(0, 20);
}

export function nameMatchesAny(name: string, tokens: string[]): boolean {
  return tokens.some((t) => t && name.includes(t));
}
