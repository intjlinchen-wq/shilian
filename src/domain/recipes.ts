import { MICRO_META } from './constants';
import { nutrientsForGrams, roundGrams, zeroNutrients } from './nutrition';
import type { Allergen, DietType, FlavorTag, Food, Nutrients, Recipe, RecipeRole, RecipeSource } from './types';

type IngredientTuple = [foodId: string, grams: number];

function recipe(
  id: string,
  name: string,
  role: RecipeRole,
  cookMinutes: number,
  flavors: FlavorTag[],
  ingredients: IngredientTuple[],
  steps: string[],
  description: string,
): Recipe {
  return {
    id, name, role, cookMinutes, flavors, description, steps,
    ingredients: ingredients.map(([foodId, grams]) => ({ foodId, grams })),
    source: 'builtin' as RecipeSource,
  };
}

/**
 * Built-in home-style dishes. Each recipe is one "份"; the planner scales that serving
 * and lists the resulting ingredient grams. Ingredient weights are raw/as-prepared edible
 * weights (cooked weight for grains that are normally cooked).
 */
export const BUILTIN_RECIPES: Recipe[] = [
  // ── 早餐 ──────────────────────────────────────────────────
  recipe('bf-oats-milk', '牛奶燕麦香蕉碗', 'breakfast', 8, ['light', 'sweet', 'home'],
    [['oatsDry', 50], ['milkSkim', 250], ['banana', 80], ['blueberry', 30]],
    ['燕麦片加牛奶小火煮 3–5 分钟，或微波 2 分钟，搅拌至浓稠。', '香蕉切片，和洗净的蓝莓一起铺在燕麦上即可。'],
    '奶香燕麦配香蕉蓝莓，碳水和钙都照顾到。'),
  recipe('bf-egg-sandwich', '鸡蛋全麦三明治', 'breakfast', 12, ['home', 'light', 'savory'],
    [['wholeWheatBread', 70], ['egg', 100], ['lettuce', 40], ['tomato', 80], ['oliveOil', 3]],
    ['鸡蛋冷水下锅，水开后煮 8 分钟，捞出过凉水去壳切片。', '生菜洗净甩干，番茄切片；面包稍微烤热。', '面包中夹入生菜、番茄和鸡蛋片，可撒少许黑胡椒。'],
    '全麦面包 + 鸡蛋 + 蔬菜，一份就能带走的早餐。'),
  recipe('bf-millet-egg', '小米南瓜粥配水煮蛋', 'breakfast', 25, ['light', 'home', 'sweet'],
    [['milletDry', 50], ['pumpkin', 150], ['egg', 100]],
    ['小米淘洗，南瓜去皮切小块。', '小米加约 500 ml 水煮开，加入南瓜转小火煮 20 分钟至软糯。', '鸡蛋另起锅水开后煮 8 分钟，配粥一起吃。'],
    '暖胃的小米南瓜粥，配一颗全熟蛋补足蛋白质。'),
  recipe('bf-sweetpotato-soymilk', '红薯豆浆早餐盘', 'breakfast', 15, ['light', 'home', 'sweet'],
    [['sweetPotatoSteamed', 200], ['soyMilkUnsweetened', 300], ['edamameCooked', 80], ['cherryTomato', 100]],
    ['红薯洗净，上锅蒸 15 分钟（赶时间可切块微波 5 分钟）。', '毛豆洗净，水开后煮 5–6 分钟捞出剥壳。', '无糖豆浆加热到温热，和红薯、毛豆、圣女果一起上桌。'],
    '红薯 + 豆浆 + 毛豆，植物蛋白和膳食纤维都不少。'),
  recipe('bf-quinoa-bowl', '藜麦红薯早餐碗', 'breakfast', 12, ['light', 'home', 'sweet'],
    [['quinoaCooked', 140], ['sweetPotatoSteamed', 180], ['kiwi', 80], ['pumpkinSeeds', 10]],
    ['藜麦可提前一次煮好冷藏 2 天；红薯蒸热或微波加热。', '碗里放藜麦和切块红薯，铺上切片的猕猴桃。', '撒上南瓜籽即可；不加奶、不加蛋，口感也很丰富。'],
    '不含奶、蛋、大豆和麸质的植物早餐，过敏人群也能安心吃。'),
  recipe('bf-yogurt-cup', '无糖酸奶莓果杯', 'breakfast', 5, ['light', 'sweet'],
    [['yogurtUnsweetened', 200], ['blueberry', 60], ['strawberry', 80], ['walnuts', 10]],
    ['莓果洗净，草莓去蒂切片。', '酸奶倒入碗中，铺上莓果，撒上掰碎的核桃仁即可。'],
    '五分钟搞定的清爽早餐，蛋白质来自无糖酸奶。'),
  recipe('bf-soy-oats', '豆浆燕麦奇亚籽杯', 'breakfast', 8, ['light', 'sweet', 'home'],
    [['oatsDry', 45], ['soyMilkUnsweetened', 300], ['banana', 80], ['chiaSeeds', 8]],
    ['燕麦片放入碗中，倒入无糖豆浆，微波 2 分钟或小火煮 3 分钟。', '加入香蕉片和奇亚籽，拌匀静置 2 分钟。'],
    '无奶的燕麦杯，用豆浆和奇亚籽补足口感与营养。'),
  recipe('bf-corn-egg-milk', '玉米鸡蛋牛奶早餐', 'breakfast', 15, ['light', 'home'],
    [['cornBoiled', 180], ['egg', 100], ['milkWhole', 200], ['cherryTomato', 100]],
    ['甜玉米洗净，水开后煮 8–10 分钟（或用电饭煲蒸）。', '鸡蛋冷水下锅，水开后煮 8 分钟。', '牛奶温热，配洗净的圣女果一起吃。'],
    '最省心的中式早餐组合，不含小麦和大豆。'),

  // ── 蛋白质主菜 ────────────────────────────────────────────
  recipe('p-pepper-chicken', '黑椒香煎鸡胸', 'protein', 15, ['savory', 'home', 'light'],
    [['chickenBreastRaw', 150], ['oliveOil', 5]],
    ['鸡胸肉逆纹片成约 1 cm 厚的片，用少许盐、黑胡椒和料酒抓匀，腌 5 分钟。', '不粘锅刷一层橄榄油，中火每面煎 3–4 分钟至全熟。', '关火后再撒一点现磨黑胡椒，静置 2 分钟切片。'],
    '高蛋白、低脂肪的看家菜，煎到刚好全熟就不柴。'),
  recipe('p-tomato-chicken', '番茄炖鸡胸', 'protein', 25, ['home', 'savory', 'sweetSour'],
    [['chickenBreastRaw', 150], ['tomato', 150], ['oliveOil', 5]],
    ['鸡胸肉切块，用少许盐抓匀；番茄切块。', '锅中放橄榄油，鸡块煎至表面变白，加入番茄翻炒出汁。', '加小半碗热水，小火炖 12 分钟至鸡肉熟透、汤汁浓稠，用盐调味。'],
    '番茄的酸甜让鸡胸不单调，汤汁拌饭也很好吃。'),
  recipe('p-salmon', '香煎三文鱼', 'protein', 10, ['light', 'savory'],
    [['salmonRaw', 140], ['oliveOil', 2]],
    ['三文鱼用厨房纸吸干，两面抹少许盐和黑胡椒。', '锅热后放橄榄油，中火带皮面朝下煎 3–4 分钟，翻面再煎 2–3 分钟。', '出锅挤少许柠檬汁；中心不再透明即熟透。'],
    '富含 Omega-3 和维生素 D 的一餐，煎好后外焦里嫩。'),
  recipe('p-cod', '清蒸鳕鱼', 'protein', 15, ['light', 'home'],
    [['codRaw', 160], ['oliveOil', 4]],
    ['鳕鱼解冻后吸干，鱼身抹少许盐，铺上姜片。', '水开后上锅大火蒸 8 分钟，倒掉盘中多余汤水。', '淋上橄榄油和少许生抽，撒葱花即可。'],
    '低脂高蛋白的清蒸做法，口感细嫩不油腻。'),
  recipe('p-shrimp', '白灼虾仁', 'protein', 10, ['light', 'savory'],
    [['shrimpRaw', 160], ['oliveOil', 3]],
    ['虾仁去虾线洗净；锅中水烧开，加姜片。', '下虾仁焯 1–2 分钟至全部变色卷曲，捞出沥干。', '淋少许橄榄油和生抽，撒葱花拌匀。'],
    '几分钟就能完成的清爽蛋白质，锌含量也不错。'),
  recipe('p-pepper-beef', '黑椒彩椒牛柳', 'protein', 15, ['home', 'savory', 'spicy'],
    [['leanBeefRaw', 150], ['bellPepper', 80], ['oliveOil', 5]],
    ['牛肉逆纹切条，用少许生抽和淀粉抓匀腌 5 分钟；彩椒切条。', '锅热放橄榄油，大火快炒牛柳至变色，盛出。', '原锅下彩椒炒断生，倒回牛柳，加黑胡椒和少许盐翻匀即可。'],
    '血红素铁 + 维生素 C 的黄金组合，补铁更高效。'),
  recipe('p-tomato-beef', '番茄炖牛肉', 'protein', 35, ['home', 'savory', 'sweetSour'],
    [['leanBeefRaw', 150], ['tomato', 200], ['oliveOil', 4]],
    ['牛肉切块，冷水下锅焯去血沫，捞出洗净；番茄切块。', '锅中放橄榄油，下番茄炒软出汁，加入牛肉翻炒。', '加足量热水没过食材，小火炖 25 分钟至牛肉软烂，最后用盐调味。'],
    '酸甜开胃的炖菜，适合周末一次做两顿。'),
  recipe('p-garlic-pork', '蒜香彩椒猪里脊', 'protein', 15, ['home', 'savory'],
    [['porkTenderloinRaw', 150], ['bellPepper', 80], ['oliveOil', 5]],
    ['里脊切薄片，加少许生抽、淀粉抓匀；彩椒切块，蒜切末。', '锅中放橄榄油，下蒜末炒香，再下肉片滑炒至变色。', '加入彩椒大火翻炒 2 分钟，用少许盐调味出锅。'],
    '猪里脊是相对瘦的猪肉部位，快炒嫩滑不柴。'),
  recipe('p-shiitake-chicken', '香菇蒸鸡腿', 'protein', 20, ['light', 'home', 'savory'],
    [['chickenThighSkinlessRaw', 150], ['shiitakeFresh', 80], ['oliveOil', 2]],
    ['去皮鸡腿肉切块，用少许生抽、姜丝和淀粉抓匀；香菇切片铺在盘底。', '鸡肉铺在香菇上，腌 10 分钟。', '上锅水开后大火蒸 15 分钟至熟透，取出拌匀即可。'],
    '蒸出来的鸡腿肉多汁，油脂比煎炒更少。'),
  recipe('p-chili-chicken', '香辣彩椒鸡丁', 'protein', 15, ['spicy', 'home', 'savory'],
    [['chickenBreastRaw', 150], ['bellPepper', 80], ['oliveOil', 6]],
    ['鸡胸肉切丁，用少许生抽和淀粉抓匀；彩椒切丁，干辣椒剪段。', '热锅放橄榄油，下干辣椒和蒜末炒香，加入鸡丁大火炒至变色。', '放彩椒丁翻炒 2 分钟，用少许盐调味即可。'],
    '想吃辣的时候的解馋菜，用新鲜辣椒和少量干辣椒提香。'),
  recipe('p-home-tofu', '家常彩椒烧豆腐', 'protein', 20, ['home', 'savory'],
    [['tofuFirm', 220], ['bellPepper', 60], ['oliveOil', 6]],
    ['北豆腐切厚片，用厨房纸吸干水分；彩椒切块。', '不粘锅放橄榄油，豆腐两面煎至金黄。', '加彩椒、少许生抽和小半碗水，小火焖 5 分钟收汁即可。'],
    '植物蛋白 + 钙的实惠来源，煎过的豆腐特别香。'),
  recipe('p-chili-tofu', '香辣香菇豆腐', 'protein', 18, ['spicy', 'home'],
    [['tofuFirm', 220], ['shiitakeFresh', 60], ['oliveOil', 6]],
    ['北豆腐切块，香菇切片；备好蒜末和干辣椒。', '锅中放橄榄油，下蒜末、干辣椒炒香，加入香菇炒软。', '放入豆腐轻轻翻炒，加少许生抽和小半碗水，焖 5 分钟即可。'],
    '香辣下饭的素主菜，不吃肉也能补足蛋白质。'),
  recipe('p-edamame-tofudried', '毛豆炒豆干', 'protein', 15, ['home', 'savory'],
    [['tofuDried', 100], ['edamameCooked', 100], ['bellPepper', 60], ['oliveOil', 5]],
    ['豆腐干切丁，彩椒切丁；毛豆提前煮熟。', '锅中放橄榄油，下豆腐干煎香，再加入毛豆和彩椒。', '大火翻炒 3 分钟，加少许生抽调味即可。'],
    '两种豆制品搭配，蛋白质密度很高的素菜。'),
  recipe('p-chickpea-spinach', '鹰嘴豆菠菜咖喱', 'protein', 20, ['home', 'savory'],
    [['chickpeasCooked', 160], ['spinach', 120], ['oliveOil', 6]],
    ['菠菜洗净焯水挤干切段；鹰嘴豆沥干。', '锅中放橄榄油，加入咖喱粉和蒜末小火炒香。', '放入鹰嘴豆和半碗水煮 5 分钟，再加入菠菜翻匀，用少许盐调味。'],
    '不加奶的咖喱，用鹰嘴豆和菠菜撑起一顿饭的蛋白质。'),
  recipe('p-tempeh', '香煎天贝', 'protein', 12, ['light', 'savory', 'home'],
    [['tempeh', 150], ['oliveOil', 4]],
    ['天贝切约 0.8 cm 厚的片，用少许盐和生抽抓匀。', '不粘锅放橄榄油，中火每面煎 2–3 分钟至金黄。', '可撒少许黑胡椒或辣椒粉，配蔬菜一起吃。'],
    '发酵豆制品，蛋白质和锌都不错，煎香后带坚果香。'),
  recipe('p-chickpea-tomato', '茄汁鹰嘴豆', 'protein', 20, ['sweetSour', 'home', 'savory'],
    [['chickpeasCooked', 160], ['tomato', 200], ['oliveOil', 5]],
    ['番茄切块，鹰嘴豆沥干。', '锅中放橄榄油，下番茄炒出汁，加入鹰嘴豆。', '加小半碗水小火焖 10 分钟至浓稠，用少许盐和黑胡椒调味。'],
    '酸甜浓稠的一锅出，适合拌饭或配面包。'),
  recipe('p-tuna-salad', '金枪鱼番茄沙拉', 'protein', 5, ['light', 'savory'],
    [['tunaCanned', 120], ['tomato', 150], ['oliveOil', 4]],
    ['金枪鱼罐头沥干水分，用叉子稍微拨散。', '番茄切块，与金枪鱼混合。', '淋上橄榄油，撒黑胡椒和少许盐，拌匀即可。'],
    '不开火的快手高蛋白菜，五分钟上桌。'),
  recipe('p-shrimp-egg', '滑蛋虾仁', 'protein', 10, ['light', 'savory', 'home'],
    [['shrimpRaw', 120], ['egg', 100], ['oliveOil', 5]],
    ['虾仁去虾线，用少许盐和料酒抓匀；鸡蛋打散。', '锅中放一半橄榄油，虾仁炒至变色盛出。', '鸡蛋液中加入虾仁，重新热锅放余下油，倒入蛋液，用铲子推炒至刚凝固即可。'],
    '虾仁的鲜甜配嫩滑鸡蛋，蛋白质含量很可观。'),
  recipe('p-chicken-spinach', '菠菜拌鸡丝', 'protein', 20, ['light', 'home', 'savory'],
    [['chickenBreastRaw', 140], ['spinach', 150], ['oliveOil', 4]],
    ['鸡胸肉冷水下锅，加姜片煮熟（约 12 分钟），捞出放凉撕成丝。', '菠菜洗净，沸水焯 30 秒，过凉水挤干切段。', '鸡丝和菠菜混合，加橄榄油、少许生抽和醋拌匀即可。'],
    '低油清爽的凉拌菜，适合训练后没什么胃口的时候。'),
  recipe('p-tomato-egg', '番茄炒蛋（少油版）', 'protein', 10, ['home', 'savory', 'sweetSour'],
    [['egg', 120], ['tomato', 180], ['oliveOil', 5]],
    ['鸡蛋打散，番茄切块。', '锅中放一半橄榄油，倒入蛋液炒至刚凝固盛出。', '原锅放余下油，下番茄炒软出汁，倒回鸡蛋，加少许盐翻匀即可。'],
    '经典家常菜，少放一点油、不加糖也很好吃。'),
  recipe('p-lentil-tomato', '茄汁扁豆', 'protein', 20, ['home', 'savory', 'sweetSour'],
    [['lentilsCooked', 180], ['tomato', 180], ['oliveOil', 5]],
    ['小扁豆提前煮熟沥干；番茄切块。', '锅中放橄榄油，下番茄炒软，加入扁豆翻匀。', '加小半碗水煮 8 分钟，用少许盐、黑胡椒调味即可。'],
    '不含大豆的植物蛋白选择，扁豆绵软、番茄酸甜。'),
  recipe('p-chili-kidneybeans', '香辣红腰豆', 'protein', 20, ['spicy', 'home', 'savory'],
    [['kidneyBeansCooked', 180], ['bellPepper', 100], ['oliveOil', 5]],
    ['红腰豆沥干冲洗；彩椒切丁，干辣椒剪段。', '锅中放橄榄油，下干辣椒和蒜末炒香，加入腰豆和彩椒。', '翻炒 4–5 分钟，加少许生抽和孜然粉调味即可。'],
    '不含大豆的香辣植物蛋白，配糙米饭很合适。'),

  // ── 蔬菜配菜 ──────────────────────────────────────────────
  recipe('v-garlic-broccoli', '蒜蓉西兰花', 'veg', 10, ['light', 'home'],
    [['broccoli', 200], ['oliveOil', 4]],
    ['西兰花切小朵，沸水焯 1 分钟后捞出沥干。', '锅中放橄榄油，下蒜末炒香，倒入西兰花大火翻炒 2 分钟。', '加少许盐翻匀即可出锅。'],
    '十字花科蔬菜，维生素 C 和膳食纤维都不少。'),
  recipe('v-spinach', '清炒菠菜', 'veg', 8, ['light', 'home'],
    [['spinach', 200], ['oliveOil', 4]],
    ['菠菜洗净，沸水焯 30 秒后捞出挤干。', '锅中放橄榄油，下蒜末炒香，加入菠菜大火快炒 1 分钟。', '加少许盐调味即可。'],
    '先焯水能去掉一部分草酸，记得不要煮太久。'),
  recipe('v-cabbage', '酸辣手撕包菜', 'veg', 10, ['sourSpicy', 'home', 'spicy'],
    [['cabbage', 220], ['oliveOil', 4]],
    ['圆白菜去硬梗，手撕成小片洗净沥干。', '锅中放橄榄油，下干辣椒和蒜末炒香，大火下包菜翻炒 2 分钟。', '沿锅边淋少许醋，加盐翻匀出锅。'],
    '脆爽微辣，用醋的酸香代替重油。'),
  recipe('v-tomato-zucchini', '番茄炒西葫芦', 'veg', 12, ['light', 'home'],
    [['tomato', 120], ['zucchini', 160], ['oliveOil', 4]],
    ['番茄切块，西葫芦切片。', '锅中放橄榄油，下番茄炒软出汁，加入西葫芦翻炒 2–3 分钟。', '加少许盐调味即可。'],
    '水分充足的清淡小炒，口感软嫩好入口。'),
  recipe('v-cucumber', '蒜香凉拌黄瓜', 'veg', 5, ['light', 'home'],
    [['cucumber', 220], ['oliveOil', 3]],
    ['黄瓜洗净拍碎切段，蒜切末。', '加少许盐腌 5 分钟，倒掉渗出的水。', '加入蒜末、少许醋和橄榄油拌匀即可。'],
    '几乎不用开火的清爽配菜，适合训练后的晚餐。'),
  recipe('v-lettuce', '白灼生菜', 'veg', 5, ['light', 'home'],
    [['lettuce', 220], ['oliveOil', 4]],
    ['生菜洗净掰开；锅中水烧开，滴几滴油。', '下生菜烫 10–15 秒，捞出摆盘。', '淋上橄榄油和少许生抽，撒蒜末即可。'],
    '保持脆嫩的小技巧是：烫的时间要短，出锅再淋油。'),
  recipe('v-roasted', '蒜香烤时蔬', 'veg', 20, ['home', 'savory'],
    [['bellPepper', 100], ['zucchini', 100], ['eggplant', 100], ['oliveOil', 5]],
    ['彩椒、西葫芦、茄子洗净切块，放蒜末、黑胡椒和少许盐。', '加入橄榄油拌匀，平铺在烤盘上。', '200 ℃ 烤 15–18 分钟至表面微焦（空气炸锅 190 ℃ 约 12 分钟）。'],
    '一盘多种颜色的蔬菜，用烤箱或空气炸锅少油完成。'),
  recipe('v-woodear', '酸辣凉拌木耳', 'veg', 10, ['sourSpicy', 'light', 'home'],
    [['woodEar', 160], ['bellPepper', 60], ['oliveOil', 4]],
    ['泡发好的木耳洗净撕小朵，沸水焯 2 分钟，捞出过凉水沥干。', '彩椒切丝，和木耳一起放入碗中。', '加蒜末、少许醋、生抽和橄榄油拌匀即可。'],
    '注意：干木耳用冷水泡发 2–4 小时即可，不要长时间泡发。'),
  recipe('v-greenbeans', '清炒四季豆', 'veg', 12, ['home', 'savory'],
    [['greenBeans', 200], ['oliveOil', 4]],
    ['四季豆去筋掰段，洗净；先沸水焯 2 分钟捞出。', '锅中放橄榄油，下蒜末炒香，加入四季豆翻炒。', '加小半碗水焖 4–5 分钟至完全熟透，收汁后加盐调味。'],
    '四季豆一定要彻底煮熟，避免生豆中的皂苷引起不适。'),

  // ── 主食 ──────────────────────────────────────────────────
  recipe('s-rice', '白米饭', 'staple', 2, ['light', 'home'],
    [['riceCooked', 150]],
    ['盛一碗米饭，微波或蒸热即可。'],
    '最熟悉的主食，熟重 150 g 一份。'),
  recipe('s-brown-rice', '糙米饭', 'staple', 2, ['light', 'home'],
    [['brownRiceCooked', 150]],
    ['糙米提前浸泡后煮好，盛出加热即可。'],
    '保留了米糠层的糙米，纤维比白米更多。'),
  recipe('s-sweetpotato', '蒸红薯', 'staple', 15, ['light', 'sweet'],
    [['sweetPotatoSteamed', 200]],
    ['红薯洗净带皮，上锅蒸 15–20 分钟至筷子能轻松扎透。'],
    '自带甜味的薯类主食，饱腹感强。'),
  recipe('s-corn', '煮玉米', 'staple', 10, ['light', 'sweet'],
    [['cornBoiled', 180]],
    ['甜玉米剥去外皮留两层，水开后煮 8–10 分钟。'],
    '可以一次多煮几根，冷藏保存 2 天。'),
  recipe('s-potato', '蒸土豆', 'staple', 15, ['light', 'home'],
    [['potatoSteamed', 200]],
    ['土豆去皮切块，上锅蒸 15 分钟至软。', '可撒少许黑胡椒和盐直接吃。'],
    '水分充足、饱腹感高的薯类主食。'),
  recipe('s-quinoa', '藜麦饭', 'staple', 2, ['light', 'home'],
    [['quinoaCooked', 150]],
    ['藜麦煮熟后盛出加热即可。'],
    '全谷物主食，含植物优质蛋白和镁。'),
  recipe('s-mantou', '全麦馒头', 'staple', 5, ['home', 'light'],
    [['mantou', 100]],
    ['馒头蒸热即可；可配一碗蔬菜汤。'],
    '一个约 100 g 的全麦馒头。'),
  recipe('s-mixed-grain', '糙米藜麦杂粮饭', 'staple', 2, ['light', 'home'],
    [['brownRiceCooked', 80], ['quinoaCooked', 70]],
    ['把提前煮好的糙米饭和藜麦饭混合，盛出加热即可。'],
    '两种全谷物混着吃，口感比纯糙米更容易接受。'),

  // ── 加餐 ──────────────────────────────────────────────────
  recipe('sn-yogurt-nuts', '无糖酸奶坚果杯', 'snack', 5, ['light', 'sweet'],
    [['yogurtUnsweetened', 150], ['blueberry', 50], ['almonds', 10]],
    ['酸奶倒入杯中，加入洗净的蓝莓。', '杏仁掰碎撒在上面即可。'],
    '奶香 + 果香 + 坚果脆，是一份很稳的加餐。'),
  recipe('sn-apple-peanut', '苹果蘸花生酱', 'snack', 5, ['light', 'sweet'],
    [['apple', 150], ['peanutButter', 15]],
    ['苹果洗净切瓣。', '拌入一小勺无糖花生酱，或用苹果瓣蘸着吃。'],
    '甜脆苹果配浓香花生酱，满足想吃甜食的念头。'),
  recipe('sn-banana-milk', '香蕉牛奶', 'snack', 2, ['light', 'sweet'],
    [['banana', 100], ['milkWhole', 200]],
    ['香蕉掰小段，和牛奶一起放入料理机打匀。', '也可以直接用叉子把香蕉压成泥，与牛奶搅匀。'],
    '两分钟就能喝上的甜香加餐，训练前后都合适。'),
  recipe('sn-soy-chia', '豆浆奇亚籽香蕉杯', 'snack', 3, ['light', 'sweet', 'home'],
    [['soyMilkUnsweetened', 250], ['banana', 100], ['chiaSeeds', 8]],
    ['香蕉切片放入杯中。', '倒入无糖豆浆和奇亚籽，搅匀静置 3 分钟。'],
    '不含乳糖和奶类，用豆浆补充植物蛋白。'),
  recipe('sn-egg-tomato', '水煮蛋配圣女果', 'snack', 10, ['light', 'savory'],
    [['egg', 100], ['cherryTomato', 150]],
    ['鸡蛋冷水下锅，水开后煮 8 分钟。', '过凉水去壳切半，配洗净的圣女果一起吃。'],
    '咸口加餐也能很好吃，蛋白质很扎实。'),
  recipe('sn-avocado-toast', '牛油果全麦吐司', 'snack', 5, ['light', 'savory', 'home'],
    [['wholeWheatBread', 35], ['avocado', 80]],
    ['全麦面包烤到微脆。', '牛油果压成泥，抹在吐司上，撒少许黑胡椒和盐。'],
    '好脂肪 + 复合碳水的植物加餐。'),
  recipe('sn-roasted-chickpeas', '香烤鹰嘴豆', 'snack', 15, ['home', 'savory'],
    [['chickpeasCooked', 100], ['oliveOil', 3]],
    ['熟鹰嘴豆沥干，用厨房纸吸干水分。', '拌入橄榄油、孜然粉和少许盐。', '空气炸锅 180 ℃ 烤 12–15 分钟，中途翻动一次。'],
    '代替薯片的香脆零食，膳食纤维和植物蛋白都高。'),
  recipe('sn-yogurt-oats', '酸奶草莓燕麦杯', 'snack', 5, ['light', 'sweet'],
    [['yogurtUnsweetened', 120], ['oatsDry', 20], ['strawberry', 60]],
    ['草莓洗净去蒂切块。', '酸奶与燕麦片拌匀，铺上草莓即可。'],
    '酸奶 + 燕麦 + 草莓，酸甜又有嚼劲。'),
];

export interface RecipeComputation {
  perServing: Nutrients;
  allergens: Allergen[];
  diet: DietType;
  totalGrams: number;
  cookMinutes: number;
}

const DIET_RANK: Record<DietType, number> = { vegan: 0, lactoOvo: 1, omnivore: 2 };

/** Determine the strictest diet under which an ingredient set is acceptable. */
export function combineDiet(foods: Pick<Food, 'diet'>[]): DietType {
  let worst: DietType = 'vegan';
  for (const f of foods) if (DIET_RANK[f.diet] > DIET_RANK[worst]) worst = f.diet;
  return worst;
}

/**
 * Compute a recipe's nutrition, allergens and diet from its current ingredient foods.
 * Returns null if an ingredient is missing or not allowed by the optional filter.
 */
export function computeRecipe(recipe: Recipe, foodIndex: Record<string, Food>, flags?: { includeTreat?: boolean }): RecipeComputation | null {
  if (!flags?.includeTreat && recipe.source === 'custom' && recipe.ingredients.length === 0) return null;
  const perServing: Nutrients = { ...zeroNutrients() };
  const allergens = new Set<Allergen>();
  const ingredientFoods: Food[] = [];
  let totalGrams = 0;
  for (const ing of recipe.ingredients) {
    const f = foodIndex[ing.foodId];
    if (!f || !Number.isFinite(ing.grams) || ing.grams <= 0) return null;
    const n = nutrientsForGrams(f.per100, ing.grams);
    for (const key of MICRO_META.map((m) => m.key)) {
      perServing[key] += n[key];
    }
    perServing.kcal += n.kcal;
    perServing.protein += n.protein;
    perServing.carbs += n.carbs;
    perServing.fat += n.fat;
    f.allergens.forEach((a) => allergens.add(a));
    ingredientFoods.push(f);
    totalGrams += ing.grams;
  }
  return {
    perServing,
    allergens: [...allergens],
    diet: combineDiet(ingredientFoods),
    totalGrams,
    cookMinutes: recipe.cookMinutes,
  };
}

export function buildFoodIndex(foods: Food[]): Record<string, Food> {
  return Object.fromEntries(foods.map((f) => [f.id, f]));
}

/** Human readable ingredient list for one serving. */
export function recipeIngredientList(recipe: Recipe, foodIndex: Record<string, Food>): string {
  return recipe.ingredients
    .map((ing) => `${foodIndex[ing.foodId]?.name ?? '未知食材'} ${roundGrams(ing.grams)} g`)
    .join('、');
}

export const RECIPE_ROLE_LABEL: Record<RecipeRole, string> = {
  breakfast: '早餐',
  protein: '蛋白质主菜',
  veg: '蔬菜配菜',
  staple: '主食',
  snack: '加餐',
  other: '其他',
};

export const RECIPE_ROLE_LIST: RecipeRole[] = ['breakfast', 'protein', 'veg', 'staple', 'snack', 'other'];
