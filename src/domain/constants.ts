import type {
  ActivityLevel,
  Allergen,
  CookTime,
  CulturalRestriction,
  DietType,
  Experience,
  FlavorTag,
  Goal,
  MealSlot,
  NutrientKey,
  Sex,
  TrainingTiming,
} from './types';

export { MEAL_SLOTS } from './types';

export const APP_NAME = '食练';
export const APP_VERSION = '0.1.0';
export const SCHEMA_VERSION = 1 as const;
export const STORAGE_KEY = 'shilian-state-v1';

export const GOAL_LABEL: Record<Goal, string> = {
  muscleGain: '增肌',
  fatLoss: '减脂',
  recomp: '塑形',
  maintain: '维持',
};

export const GOAL_DESC: Record<Goal, string> = {
  muscleGain: '在维持训练表现的基础上，留出适量热量盈余',
  fatLoss: '温和、可持续的热量缺口，优先保住肌肉和训练状态',
  recomp: '围绕当前消耗进食，用训练和蛋白质支持体型重塑',
  maintain: '吃得和消耗大体相当，保持体重与训练状态',
};

export const SEX_LABEL: Record<Sex, string> = { male: '男', female: '女' };

export const ACTIVITY_LEVEL_LABEL: Record<ActivityLevel, string> = {
  sedentary: '久坐为主',
  light: '轻度活动',
  moderate: '中度活动',
  high: '高强度活动',
};

export const ACTIVITY_LEVEL_DESC: Record<ActivityLevel, string> = {
  sedentary: '办公室工作，日常步行少于 5,000 步，很少做家务',
  light: '日常步行 5,000–8,000 步，或每周 1–2 次轻松活动',
  moderate: '日常步行 8,000–12,000 步，或每周 3–4 次日常活动',
  high: '体力工作，或日常步行超过 12,000 步 / 每天都有活动',
};

export const ACTIVITY_LEVEL_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.3,
  moderate: 1.4,
  high: 1.5,
};

export const DIET_LABEL: Record<DietType, string> = {
  omnivore: '普通饮食',
  lactoOvo: '蛋奶素',
  vegan: '纯素',
};

export const DIET_OPTION_DESC: Record<DietType, string> = {
  omnivore: '肉、鱼、蛋、奶、豆制品都吃',
  lactoOvo: '吃蛋和奶，不吃肉、禽、鱼、海鲜',
  vegan: '不吃任何动物性食物，包括蛋、奶、蜂蜜',
};

export const DIET_SHORT: Record<DietType, string> = {
  omnivore: '普通饮食可食',
  lactoOvo: '蛋奶素可食',
  vegan: '纯素可食',
};

export const ALLERGEN_LABEL: Record<Allergen, string> = {
  dairy: '奶类',
  egg: '蛋类',
  peanut: '花生',
  treeNut: '坚果',
  soy: '大豆',
  wheat: '小麦 / 麸质',
  fish: '鱼类',
  shellfish: '甲壳类海鲜',
  sesame: '芝麻',
};

export const ALLERGEN_LIST: Allergen[] = ['dairy', 'egg', 'peanut', 'treeNut', 'soy', 'wheat', 'fish', 'shellfish', 'sesame'];

/** Words that count as mentioning an allergen in AI-generated text. */
export const ALLERGEN_TEXT_TERMS: Record<Allergen, string[]> = {
  dairy: ['牛奶', '牛奶', '酸奶', '奶酪', '芝士', '黄油', '奶油', '乳清', '奶类', '乳制品'],
  egg: ['鸡蛋', '蛋清', '蛋黄', '鸭蛋', '鹅蛋', '鹌鹑蛋', '蛋类'],
  peanut: ['花生', '花生酱', '花生油'],
  treeNut: ['杏仁', '核桃', '腰果', '开心果', '榛子', '碧根果', '夏威夷果', '松子', '巴旦木', '坚果'],
  soy: ['大豆', '黄豆', '黑豆', '豆浆', '豆腐', '豆干', '豆皮', '腐竹', '毛豆', '豆奶', '天贝', '纳豆', '味噌', '酱油', '豆豉'],
  wheat: ['小麦', '面粉', '面包', '吐司', '馒头', '面条', '意面', '意大利面', '饺子', '包子', '面筋', '麸质', '燕麦', '大麦'],
  fish: ['鱼', '三文鱼', '鳕鱼', '金枪鱼', '鲈鱼', '带鱼', '沙丁鱼', '鱼油', '鱼露'],
  shellfish: ['虾', '蟹', '螃蟹', '龙虾', '贝类', '扇贝', '蛤蜊', '生蚝', '牡蛎', '鱿鱼', '章鱼', '墨鱼'],
  sesame: ['芝麻', '香油', '麻油', '芝麻酱', '芝麻油'],
};

export const CULTURAL_LABEL: Record<CulturalRestriction, string> = {
  pork: '不吃猪肉',
  beef: '不吃牛肉',
};

export const CULTURAL_TERMS: Record<CulturalRestriction, RegExp> = {
  pork: /猪|五花|培根|火腿|香肠|腊肠|排骨|叉烧|肉松|午餐肉|猪油/,
  beef: /牛(?!奶|油果|油|磺)/,
};

export const FLAVOR_LABEL: Record<FlavorTag, string> = {
  light: '清淡',
  home: '家常',
  spicy: '香辣',
  sourSpicy: '酸辣',
  sweetSour: '酸甜',
  savory: '咸鲜',
  sweet: '甜口',
};

export const FLAVOR_LIST: FlavorTag[] = ['light', 'home', 'spicy', 'sourSpicy', 'sweetSour', 'savory', 'sweet'];

export const COOK_TIME_LABEL: Record<CookTime, string> = {
  '15': '15 分钟内',
  '30': '30 分钟内',
  '45': '45 分钟内',
  any: '不赶时间',
};

export const COOK_TIME_LIST: CookTime[] = ['15', '30', '45', 'any'];

export const EXPERIENCE_LABEL: Record<Experience, string> = {
  beginner: '新手（训练少于 6 个月）',
  intermediate: '有经验（6 个月–3 年）',
  advanced: '进阶（3 年以上）',
};

export const EXPERIENCE_LIST: Experience[] = ['beginner', 'intermediate', 'advanced'];

export const TIMING_LABEL: Record<TrainingTiming, string> = {
  morning: '早上',
  afternoon: '下午',
  evening: '晚上',
  flexible: '不固定',
};

export const TIMING_LIST: TrainingTiming[] = ['morning', 'afternoon', 'evening', 'flexible'];

export const TIMING_DESC: Record<TrainingTiming, string> = {
  morning: '起床后到中午前',
  afternoon: '中午到傍晚前',
  evening: '傍晚或晚饭后',
  flexible: '没有固定时段，看当天安排',
};

export const MEAL_SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: '早餐',
  morningSnack: '上午加餐',
  lunch: '午餐',
  afternoonSnack: '下午加餐',
  dinner: '晚餐',
};

export const MEAL_SLOT_EMOJI: Record<MealSlot, string> = {
  breakfast: '🌅',
  morningSnack: '🍎',
  lunch: '☀️',
  afternoonSnack: '🥤',
  dinner: '🌙',
};

/** Default energy distribution for a fresh day. */
export const MEAL_SHARE: Record<MealSlot, number> = {
  breakfast: 0.25,
  morningSnack: 0.08,
  lunch: 0.33,
  afternoonSnack: 0.1,
  dinner: 0.24,
};

export const INTENSITY_LABEL: Record<'easy' | 'moderate' | 'hard', string> = {
  easy: '轻松',
  moderate: '中等',
  hard: '很累',
};

export const INTENSITY_DESC: Record<'easy' | 'moderate' | 'hard', string> = {
  easy: '呼吸平稳，能轻松聊天',
  moderate: '微微出汗，能说话但不能唱歌',
  hard: '呼吸急促，说话费力',
};

export const NUTRIENT_LABEL: Record<NutrientKey, string> = {
  kcal: '热量',
  protein: '蛋白质',
  carbs: '碳水',
  fat: '脂肪',
  fiber: '膳食纤维',
  calcium: '钙',
  iron: '铁',
  zinc: '锌',
  vitC: '维生素 C',
  vitD: '维生素 D',
};

export const MICRO_META: { key: 'fiber' | 'calcium' | 'iron' | 'zinc' | 'vitC' | 'vitD'; factor: number; unit: string; decimals: number }[] = [
  { key: 'fiber', factor: 0.95, unit: 'g', decimals: 1 },
  { key: 'calcium', factor: 0.9, unit: 'mg', decimals: 0 },
  { key: 'iron', factor: 0.9, unit: 'mg', decimals: 1 },
  { key: 'zinc', factor: 0.9, unit: 'mg', decimals: 1 },
  { key: 'vitC', factor: 0.8, unit: 'mg', decimals: 0 },
  { key: 'vitD', factor: 0.9, unit: 'μg', decimals: 1 },
];

export type MicroKey = 'fiber' | 'calcium' | 'iron' | 'zinc' | 'vitC' | 'vitD';

export const MICRO_TIPS: Record<MicroKey, string> = {
  fiber: '把一部分白米换成糙米、燕麦或薯类，每天多安排一份深色蔬菜和一份水果。',
  calcium: '每天安排奶类或无糖酸奶；纯素 / 乳糖不耐可用强化钙的豆奶、北豆腐和深绿色蔬菜。',
  iron: '瘦牛肉、贝类、动物血含血红素铁；素食者请把豆类、深绿叶菜与富含维 C 的水果同餐吃，有助吸收。',
  zinc: '牛肉、虾、坚果、豆类和全谷物都是锌的好来源；长期素食者更要注意。',
  vitC: '彩椒、猕猴桃、草莓、橙子是维 C 大户，生吃或快炒能减少损失。',
  vitD: '三文鱼、蛋黄和强化食品能提供一些维 D；每周 2–3 次、每次 15–20 分钟温和日晒也有帮助。',
};

export const MICRO_FOODS: Record<MicroKey, string> = {
  fiber: '燕麦、糙米、红薯、蔬菜、水果、豆类',
  calcium: '牛奶、无糖酸奶、北豆腐、小白菜、芝麻',
  iron: '瘦牛肉、虾、鸡腿肉、菠菜、鹰嘴豆',
  zinc: '牛肉、虾、鸡胸肉、南瓜籽、鹰嘴豆',
  vitC: '彩椒、西兰花、猕猴桃、草莓、橙子',
  vitD: '三文鱼、蛋黄、强化牛奶',
};

export const MEAL_ROLE_EMOJI = {
  breakfast: '🥣',
  protein: '🍗',
  veg: '🥦',
  staple: '🍚',
  snack: '🥜',
  fruit: '🍏',
  other: '🍽️',
};

export const DISCLAIMER_TEXT = [
  '食练是面向 18–65 岁健康成年人的饮食规划辅助工具，不是医疗器械，也不能替代医生、注册营养师或运动教练的专业意见。',
  '所有热量、营养素与微量元素数值均为估算值：食物成分受品种、产地、加工方式和烹调影响，数据来源（内置参考值 / USDA FoodData Central / 用户自建）会随食物标注。估算结果不应用于诊断或治疗任何疾病。',
  '如果你有糖尿病、肾病、肝病、心血管疾病、进食障碍、痛风、妊娠或哺乳、正在服用处方药，或医生要求你进行医学饮食管理，请不要用本工具替代专业方案，先咨询医生或注册营养师。',
  '减脂期目标热量不低于安全下限；不推荐跳餐、催吐、滥用泻药或极端节食。补剂提示仅作一般性信息，不代表推荐购买；维生素 D、维生素 B12 等可在医生或药师指导下按推荐量补充，不要超过可耐受最高摄入量。铁剂请在检查后遵医嘱使用。',
  'AI 功能（如启用）只用于解释方案、理解你的自由描述和提出安全范围内的微调建议。所有建议都要经过规则校验并得到你的确认才会应用；AI 可能出错，请不要把它当成医疗建议。API Key 只保存在当前浏览器并直接发送给你选择的服务商。',
  '开始使用即表示你已了解以上边界，并同意在身体不适、指标异常或健康情况变化时及时寻求专业帮助。',
].join('\n');
