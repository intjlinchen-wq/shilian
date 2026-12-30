import { useState } from 'react';
import {
  BookOpen, Check, ChefHat, Database, Leaf, Pencil, Plus, Search, Trash2,
} from 'lucide-react';
import { Modal, useToast } from '../components/common';
import {
  ALLERGEN_LABEL, ALLERGEN_LIST, DIET_LABEL, FLAVOR_LABEL, FLAVOR_LIST, MEAL_ROLE_EMOJI,
} from '../domain/constants';
import { fmt } from '../domain/nutrition';
import { foodEmoji, searchFoods } from '../domain/planning';
import type { Allergen, DietType, FlavorTag, Food, FoodCategory, Nutrients, Recipe, RecipeRole } from '../domain/types';
import { searchUsdaFoods } from '../services/usda';
import {
  CUSTOM_RECIPE_ROLES, allFoods, allRecipes, deleteCustomFood, deleteCustomRecipe, foodIndexFor, upsertCustomFood,
  upsertCustomRecipe, useAppState,
} from '../state/store';

const FOOD_CATEGORIES: { id: FoodCategory; label: string }[] = [
  { id: 'staple', label: '主食 / 谷物 / 薯类' },
  { id: 'protein', label: '肉禽鱼蛋 / 蛋白来源' },
  { id: 'dairy', label: '奶类' },
  { id: 'legume', label: '豆类 / 豆制品' },
  { id: 'vegetable', label: '蔬菜' },
  { id: 'fruit', label: '水果' },
  { id: 'nut', label: '坚果 / 种子' },
  { id: 'oil', label: '油脂' },
  { id: 'seasoning', label: '调味料' },
  { id: 'snack', label: '零食 / 甜点' },
  { id: 'beverage', label: '饮料' },
  { id: 'other', label: '其他' },
];
const CATEGORY_LABEL: Record<FoodCategory, string> = Object.fromEntries(FOOD_CATEGORIES.map((c) => [c.id, c.label])) as Record<FoodCategory, string>;
const ROLE_LABEL: Record<RecipeRole, string> = { breakfast: '早餐', protein: '蛋白主菜', veg: '蔬菜', staple: '主食', snack: '加餐', other: '其他' };
const SOURCE_LABEL: Record<Food['source'], string> = { builtin: '内置', custom: '自定义', usda: 'USDA' };
const MACRO_FIELDS: { key: keyof Nutrients; label: string; unit: string; step?: number }[] = [
  { key: 'kcal', label: '热量', unit: 'kcal' },
  { key: 'protein', label: '蛋白质', unit: 'g', step: 0.1 },
  { key: 'carbs', label: '碳水', unit: 'g', step: 0.1 },
  { key: 'fat', label: '脂肪', unit: 'g', step: 0.1 },
  { key: 'fiber', label: '膳食纤维', unit: 'g', step: 0.1 },
  { key: 'calcium', label: '钙', unit: 'mg' },
  { key: 'iron', label: '铁', unit: 'mg', step: 0.1 },
  { key: 'zinc', label: '锌', unit: 'mg', step: 0.1 },
  { key: 'vitC', label: '维生素 C', unit: 'mg', step: 0.1 },
  { key: 'vitD', label: '维生素 D', unit: 'μg', step: 0.1 },
];
const ZERO_NUTRIENTS: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, calcium: 0, iron: 0, zinc: 0, vitC: 0, vitD: 0 };

function emptyFood(): Food {
  return { id: '', name: '', category: 'protein', per100: { ...ZERO_NUTRIENTS }, allergens: [], diet: 'omnivore', source: 'custom', unit: undefined, prep: '', notes: '' };
}

function cloneFood(f: Food): Food {
  return { ...f, per100: { ...f.per100 }, allergens: [...f.allergens], unit: f.unit ? { ...f.unit } : undefined };
}

function emptyRecipe(): Recipe {
  return { id: '', name: '', role: 'protein', ingredients: [], steps: [], cookMinutes: 30, flavors: [], source: 'custom', description: '' };
}

function cloneRecipe(r: Recipe): Recipe {
  return { ...r, ingredients: r.ingredients.map((i) => ({ ...i })), steps: [...r.steps], flavors: [...r.flavors] };
}

export function FoodsPage() {
  const state = useAppState();
  const toast = useToast();
  const foods = allFoods(state);
  const recipes = allRecipes(state);
  const foodIndex = foodIndexFor(state);

  const [tab, setTab] = useState<'foods' | 'recipes'>('foods');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | FoodCategory>('all');
  const [roleFilter, setRoleFilter] = useState<'all' | RecipeRole>('all');
  const [foodLimit, setFoodLimit] = useState(12);
  const [recipeLimit, setRecipeLimit] = useState(8);

  const [foodDraft, setFoodDraft] = useState<Food | null>(null);
  const [foodError, setFoodError] = useState('');
  const [recipeDraft, setRecipeDraft] = useState<Recipe | null>(null);
  const [recipeError, setRecipeError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ kind: 'food' | 'recipe'; id: string; name: string } | null>(null);

  const [usdaOpen, setUsdaOpen] = useState(false);
  const [usdaQuery, setUsdaQuery] = useState('');
  const [usdaBusy, setUsdaBusy] = useState(false);
  const [usdaError, setUsdaError] = useState('');
  const [usdaResults, setUsdaResults] = useState<Food[]>([]);
  const [usdaSearched, setUsdaSearched] = useState(false);
  const [usdaMeta, setUsdaMeta] = useState<{ total: number; usedDemo: boolean } | null>(null);

  const switchTab = (next: 'foods' | 'recipes') => { setTab(next); setQuery(''); setFoodLimit(12); setRecipeLimit(8); };

  // ── foods filtering ──
  const searchedFoods = query.trim() ? searchFoods(foods, query, 400) : foods;
  const filteredFoods = category === 'all' ? searchedFoods : searchedFoods.filter((f) => f.category === category);
  const visibleFoods = filteredFoods.slice(0, foodLimit);
  const customFoodCount = state.customFoods.length;

  // ── recipe filtering ──
  const q = query.trim().toLowerCase();
  const filteredRecipes = recipes.filter((r) => {
    if (roleFilter !== 'all' && r.role !== roleFilter) return false;
    if (!q) return true;
    return r.name.toLowerCase().includes(q) || (r.description ?? '').toLowerCase().includes(q)
      || r.flavors.some((t) => FLAVOR_LABEL[t].includes(q))
      || r.ingredients.some((i) => (foodIndex[i.foodId]?.name ?? '').toLowerCase().includes(q));
  });
  const visibleRecipes = filteredRecipes.slice(0, recipeLimit);

  // ── food editor helpers ──
  const openNewFood = () => { setFoodError(''); setFoodDraft(emptyFood()); };
  const openEditFood = (f: Food) => { setFoodError(''); setFoodDraft(cloneFood(f)); };
  const patchFood = (patch: Partial<Food>) => setFoodDraft((d) => (d ? { ...d, ...patch } : d));
  const patchFoodNutrient = (key: keyof Nutrients, value: number) => setFoodDraft((d) => (d ? { ...d, per100: { ...d.per100, [key]: value } } : d));
  const toggleFoodAllergen = (a: Allergen) => setFoodDraft((d) => (d ? { ...d, allergens: d.allergens.includes(a) ? d.allergens.filter((x) => x !== a) : [...d.allergens, a] } : d));
  const saveFood = () => {
    if (!foodDraft) return;
    const res = upsertCustomFood(foodDraft);
    if (!res.ok) { setFoodError(res.error ?? '保存失败。'); return; }
    toast(foodDraft.id ? `已更新食物「${foodDraft.name.trim()}」。` : `已添加自定义食物「${foodDraft.name.trim()}」。`, 'success');
    setFoodDraft(null); setFoodError('');
  };

  // ── recipe editor helpers ──
  const openNewRecipe = () => { setRecipeError(''); setRecipeDraft(emptyRecipe()); };
  const openEditRecipe = (r: Recipe) => { setRecipeError(''); setRecipeDraft(cloneRecipe(r)); };
  const patchRecipe = (patch: Partial<Recipe>) => setRecipeDraft((d) => (d ? { ...d, ...patch } : d));
  const toggleRecipeFlavor = (t: FlavorTag) => setRecipeDraft((d) => (d ? { ...d, flavors: d.flavors.includes(t) ? d.flavors.filter((x) => x !== t) : [...d.flavors, t] } : d));
  const updateIngredient = (index: number, patch: Partial<{ foodId: string; grams: number }>) => setRecipeDraft((d) => (d ? { ...d, ingredients: d.ingredients.map((i, idx) => (idx === index ? { ...i, ...patch } : i)) } : d));
  const addIngredient = () => setRecipeDraft((d) => (d ? { ...d, ingredients: [...d.ingredients, { foodId: foods[0]?.id ?? '', grams: 100 }] } : d));
  const removeIngredient = (index: number) => setRecipeDraft((d) => (d ? { ...d, ingredients: d.ingredients.filter((_, idx) => idx !== index) } : d));
  const saveRecipe = () => {
    if (!recipeDraft) return;
    const res = upsertCustomRecipe(recipeDraft);
    if (!res.ok) { setRecipeError(res.error ?? '保存失败。'); return; }
    toast(recipeDraft.id ? `已更新菜谱「${recipeDraft.name.trim()}」。` : `已添加自定义菜谱「${recipeDraft.name.trim()}」。`, 'success');
    setRecipeDraft(null); setRecipeError('');
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    const res = deleteTarget.kind === 'food' ? deleteCustomFood(deleteTarget.id) : deleteCustomRecipe(deleteTarget.id);
    if (!res.ok) { toast(res.error ?? '删除失败。', 'error'); setDeleteTarget(null); return; }
    toast(`已删除${deleteTarget.kind === 'food' ? '食物' : '菜谱'}「${deleteTarget.name}」。`, 'success');
    setDeleteTarget(null);
  };

  const runUsda = async () => {
    setUsdaError('');
    if (!usdaQuery.trim()) { setUsdaError('请输入英文食物名，例如 chicken breast、rice、egg。'); return; }
    setUsdaBusy(true); setUsdaSearched(false);
    try {
      const out = await searchUsdaFoods(usdaQuery, { pageSize: 10, apiKey: state.settings.usdaKey || undefined });
      setUsdaResults(out.foods); setUsdaMeta({ total: out.totalHits, usedDemo: out.usedDemoKey }); setUsdaSearched(true);
      if (out.foods.length === 0) setUsdaError('没有找到匹配的食物，换个英文关键词试试。');
    } catch (err) {
      setUsdaError(err instanceof Error ? err.message : 'USDA 搜索失败，请稍后重试或手动添加食物。');
      setUsdaResults([]);
    } finally { setUsdaBusy(false); }
  };

  const importUsda = (f: Food) => {
    setUsdaOpen(false);
    setFoodError('');
    setFoodDraft({ ...cloneFood(f), id: '', name: f.name, source: 'usda', unit: { name: '100 g 可食部', grams: 100 } });
    toast('已带入 USDA 的营养数据，请核对名称、份量单位、过敏原和饮食分类后再保存。', 'info');
  };

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow"><BookOpen size={14} aria-hidden="true" />食物与菜谱</p>
          <h1>你的食物库，<br className="hide-desktop" />可以越用越顺手</h1>
          <p className="page-lead">这里可以查看内置的常见食物与做法，也可以添加自己的常吃食物和拿手菜。自定义内容会参与之后的方案搭配；内置内容不会被错误地修改。</p>
        </div>
        <div className="page-actions">
          {tab === 'foods' ? (
            <>
              <button type="button" className="btn btn-soft" onClick={() => { setUsdaOpen(true); setUsdaError(''); setUsdaSearched(false); setUsdaResults([]); }}><Database size={16} />从 USDA 查询</button>
              <button type="button" className="btn btn-primary" onClick={openNewFood}><Plus size={16} />添加自定义食物</button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={openNewRecipe}><Plus size={16} />添加自定义菜谱</button>
          )}
        </div>
      </header>

      <div className="library-toolbar panel">
        <div className="seg-tabs library-tabs" role="tablist" aria-label="食物库类型">
          <button type="button" role="tab" aria-selected={tab === 'foods'} className={tab === 'foods' ? 'active' : ''} onClick={() => switchTab('foods')}><Leaf size={16} aria-hidden="true" />食物库 <span className="tab-count">{foods.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === 'recipes'} className={tab === 'recipes' ? 'active' : ''} onClick={() => switchTab('recipes')}><ChefHat size={16} aria-hidden="true" />菜谱库 <span className="tab-count">{recipes.length}</span></button>
        </div>
        <div className="search-box library-search"><Search size={16} aria-hidden="true" /><input className="input" aria-label={tab === 'foods' ? '搜索食物' : '搜索菜谱'} placeholder={tab === 'foods' ? '搜索食物名称，例如：鸡胸、豆腐、苹果…' : '搜索菜名、食材或口味，例如：番茄、清淡…'} value={query} onChange={(e) => { setQuery(e.target.value); setFoodLimit(12); setRecipeLimit(8); }} /></div>
        {tab === 'foods' ? (
          <select className="input library-filter" aria-label="按类别筛选食物" value={category} onChange={(e) => { setCategory(e.target.value as 'all' | FoodCategory); setFoodLimit(12); }}>
            <option value="all">全部类别</option>
            {FOOD_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        ) : null}
        {tab === 'recipes' ? (
          <select className="input library-filter" aria-label="按类型筛选菜谱" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value as 'all' | RecipeRole); setRecipeLimit(8); }}>
            <option value="all">全部类型</option>
            {Object.entries(ROLE_LABEL).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        ) : null}
      </div>

      {tab === 'foods' ? (
        <>
          <div className="library-meta">
            <span>找到 <strong>{filteredFoods.length}</strong> 种食物{query.trim() ? ` · 关键词「${query.trim()}」` : ''}{category !== 'all' ? ` · ${CATEGORY_LABEL[category]}` : ''}</span>
            <span>其中自定义 {customFoodCount} 种 · 营养值为每 100 g 可食部估算</span>
          </div>
          {visibleFoods.length > 0 ? (
            <div className="food-grid">
              {visibleFoods.map((f) => (
                <article key={f.id} className="food-card">
                  <header className="food-card-head">
                    <span className="food-emoji" aria-hidden="true">{foodEmoji(f)}</span>
                    <div className="food-card-title"><h3>{f.name}</h3><div className="food-badges"><span className={`badge ${f.source === 'custom' ? 'badge-green' : f.source === 'usda' ? 'badge-blue' : 'badge-neutral'}`}>{SOURCE_LABEL[f.source]}</span><span className="badge badge-neutral">{CATEGORY_LABEL[f.category]}</span></div></div>
                    {f.source !== 'builtin' ? (
                      <div className="food-card-actions">
                        <button type="button" className="icon-btn" aria-label={`编辑食物 ${f.name}`} onClick={() => openEditFood(f)}><Pencil size={15} /></button>
                        <button type="button" className="icon-btn" aria-label={`删除食物 ${f.name}`} onClick={() => setDeleteTarget({ kind: 'food', id: f.id, name: f.name })}><Trash2 size={15} /></button>
                      </div>
                    ) : null}
                  </header>
                  <div className="food-macros">
                    <div><strong>{fmt(f.per100.kcal, 0)}</strong><small>kcal</small></div>
                    <div><strong>{fmt(f.per100.protein, 1)}</strong><small>蛋白质 g</small></div>
                    <div><strong>{fmt(f.per100.carbs, 1)}</strong><small>碳水 g</small></div>
                    <div><strong>{fmt(f.per100.fat, 1)}</strong><small>脂肪 g</small></div>
                  </div>
                  <p className="food-per">每 100 g · 膳食纤维 {fmt(f.per100.fiber, 1)} g</p>
                  {f.unit ? <p className="food-serving">常用份量：1 {f.unit.name} ≈ {f.unit.grams} g</p> : null}
                  <div className="food-tags">
                    <span className="badge badge-cream">{DIET_LABEL[f.diet]}</span>
                    {f.allergens.length > 0 ? f.allergens.map((a) => <span key={a} className="badge badge-red">含{ALLERGEN_LABEL[a]}</span>) : <span className="badge badge-green">未声明过敏原</span>}
                  </div>
                  {f.prep ? <p className="food-note">处理：{f.prep}</p> : null}
                  {f.notes ? <p className="food-note">{f.notes}</p> : null}
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state"><span className="empty-emoji" aria-hidden="true">🔎</span><h2>没有找到匹配的食物</h2><p>换个关键词或类别试试；如果是你自己的常吃食物，可以点击右上角「添加自定义食物」。</p></div>
          )}
          {filteredFoods.length > foodLimit ? (
            <div className="load-more-row"><button type="button" className="btn btn-soft" onClick={() => setFoodLimit((n) => n + 12)}>再显示 12 种（还有 {filteredFoods.length - foodLimit} 种）</button></div>
          ) : null}
          <p className="hint library-footnote">内置食物的营养数据为常见食物成分参考值，会因品种、产地和烹调方式而波动。若你有包装食品的营养成分表，自行添加会更贴近你实际吃到的。</p>
        </>
      ) : (
        <>
          <div className="library-meta">
            <span>找到 <strong>{filteredRecipes.length}</strong> 道菜谱{query.trim() ? ` · 关键词「${query.trim()}」` : ''}{roleFilter !== 'all' ? ` · ${ROLE_LABEL[roleFilter]}` : ''}</span>
            <span>自定义菜谱 {state.customRecipes.length} 道 · 点开「食材与做法」查看详情</span>
          </div>
          {visibleRecipes.length > 0 ? (
            <div className="recipe-grid">
              {visibleRecipes.map((r) => (
                <article key={r.id} className="recipe-card">
                  <header className="recipe-card-head">
                    <span className="food-emoji" aria-hidden="true">{MEAL_ROLE_EMOJI[r.role] ?? '🍽️'}</span>
                    <div className="food-card-title"><h3>{r.name}</h3><div className="food-badges"><span className={`badge ${r.source === 'custom' ? 'badge-green' : 'badge-neutral'}`}>{r.source === 'custom' ? '自定义' : '内置'}</span><span className="badge badge-cream">{ROLE_LABEL[r.role]}</span></div></div>
                    {r.source === 'custom' ? (
                      <div className="food-card-actions">
                        <button type="button" className="icon-btn" aria-label={`编辑菜谱 ${r.name}`} onClick={() => openEditRecipe(r)}><Pencil size={15} /></button>
                        <button type="button" className="icon-btn" aria-label={`删除菜谱 ${r.name}`} onClick={() => setDeleteTarget({ kind: 'recipe', id: r.id, name: r.name })}><Trash2 size={15} /></button>
                      </div>
                    ) : null}
                  </header>
                  {r.description ? <p className="recipe-desc">{r.description}</p> : null}
                  <div className="recipe-meta-row">
                    <span><strong>{r.cookMinutes}</strong> 分钟</span>
                    <span><strong>{r.ingredients.length}</strong> 种食材</span>
                    <span><strong>{r.steps.length}</strong> 步做法</span>
                  </div>
                  <div className="food-tags">
                    {r.flavors.length > 0 ? r.flavors.map((t) => <span key={t} className="badge badge-green">{FLAVOR_LABEL[t]}</span>) : <span className="badge badge-neutral">口味不限</span>}
                  </div>
                  <details className="recipe-details">
                    <summary>食材与做法</summary>
                    <div className="recipe-details-body">
                      <h4>食材</h4>
                      <ul className="ingredient-list">
                        {r.ingredients.map((ing, i) => <li key={`${ing.foodId}-${i}`}><span>{foodIndex[ing.foodId]?.name ?? ing.foodId}</span><strong>{ing.grams} g</strong></li>)}
                      </ul>
                      <h4>做法</h4>
                      <ol className="step-list">{r.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                    </div>
                  </details>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state"><span className="empty-emoji" aria-hidden="true">🍳</span><h2>没有找到匹配的菜谱</h2><p>换个关键词或类型试试；如果这是你的拿手菜，可以点击右上角「添加自定义菜谱」。</p></div>
          )}
          {filteredRecipes.length > recipeLimit ? (
            <div className="load-more-row"><button type="button" className="btn btn-soft" onClick={() => setRecipeLimit((n) => n + 8)}>再显示 8 道（还有 {filteredRecipes.length - recipeLimit} 道）</button></div>
          ) : null}
          <p className="hint library-footnote">菜谱的食材克数是原始配方的参考份量；生成今日清单时，系统会按你的目标和餐次比例调整份量。你自己添加的菜谱同样需要列出完整食材，系统才能正确计算营养与排查过敏原。</p>
        </>
      )}

      {foodDraft ? (
        <Modal title={foodDraft.id ? '编辑自定义食物' : '添加自定义食物'} subtitle="营养值请按每 100 g 可食部填写；如果包装上写的是每份，可以先换算，或只填写基本项。" size="lg" onClose={() => setFoodDraft(null)}
          footer={<><button type="button" className="btn btn-ghost" onClick={() => setFoodDraft(null)}>取消</button><button type="button" className="btn btn-primary" onClick={saveFood}><Check size={16} />保存食物</button></>}>
          {foodError ? <p className="form-error" role="alert">{foodError}</p> : null}
          <div className="form-grid">
            <div className="field span-2"><label htmlFor="food-name">食物名称</label><input id="food-name" className="input" maxLength={80} placeholder="例如：妈妈做的牛肉酱" value={foodDraft.name} onChange={(e) => patchFood({ name: e.target.value })} /></div>
            <div className="field"><label htmlFor="food-category">类别</label><select id="food-category" className="input" value={foodDraft.category} onChange={(e) => patchFood({ category: e.target.value as FoodCategory })}>{FOOD_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
            <div className="field"><label htmlFor="food-diet">饮食分类（最严格的可食人群）</label><select id="food-diet" className="input" value={foodDraft.diet} onChange={(e) => patchFood({ diet: e.target.value as DietType })}><option value="omnivore">普通饮食（含肉/鱼等）</option><option value="lactoOvo">蛋奶素可食</option><option value="vegan">纯素可食</option></select></div>
            <div className="field"><label htmlFor="food-unit-name">常用份量单位 <span className="optional">选填</span></label><input id="food-unit-name" className="input" maxLength={12} placeholder="个 / 杯 / 碗 / 片" value={foodDraft.unit?.name ?? ''} onChange={(e) => patchFood({ unit: e.target.value.trim() ? { name: e.target.value, grams: foodDraft.unit?.grams ?? 100 } : undefined })} /></div>
            <div className="field"><label htmlFor="food-unit-grams">1 份约多少克</label><input id="food-unit-grams" className="input" type="number" min={1} max={5000} placeholder="例如：1 个鸡蛋约 50 g" value={foodDraft.unit?.grams ?? ''} onChange={(e) => { const grams = Number(e.target.value) || 0; patchFood({ unit: foodDraft.unit || e.target.value ? { name: foodDraft.unit?.name || '份', grams } : undefined }); }} /></div>
          </div>
          <div className="divider-head"><span className="eyebrow">每 100 g 可食部</span><h3>营养信息</h3><p>热量与宏量营养素建议填准确，微量营养素可以留空（按 0 处理）。</p></div>
          <div className="nutrient-edit-grid">
            {MACRO_FIELDS.map((m) => (
              <div key={m.key} className="field"><label htmlFor={`food-n-${m.key}`}>{m.label}<span className="optional"> {m.unit}</span></label><input id={`food-n-${m.key}`} className="input" type="number" inputMode="decimal" min={0} step={m.step ?? 'any'} value={Number.isFinite(foodDraft.per100[m.key]) ? foodDraft.per100[m.key] : 0} onChange={(e) => patchFoodNutrient(m.key, Number(e.target.value) || 0)} /></div>
            ))}
          </div>
          <div className="divider-head"><span className="eyebrow">安全信息</span><h3>过敏原与处理方式</h3></div>
          <div className="field"><span className="label">含有以下过敏原（可多选；没有就都不选）</span><div className="chip-wrap">{ALLERGEN_LIST.map((a) => <button key={a} type="button" className={`chip chip-sm ${foodDraft.allergens.includes(a) ? 'active' : ''}`} aria-pressed={foodDraft.allergens.includes(a)} onClick={() => toggleFoodAllergen(a)}>{ALLERGEN_LABEL[a]}</button>)}</div></div>
          <div className="form-grid">
            <div className="field"><label htmlFor="food-prep">默认处理方式 <span className="optional">选填</span></label><input id="food-prep" className="input" maxLength={120} placeholder="例如：去皮去骨、熟重、沥干水分" value={foodDraft.prep ?? ''} onChange={(e) => patchFood({ prep: e.target.value })} /></div>
            <div className="field span-2"><label htmlFor="food-notes">备注 <span className="optional">选填</span></label><input id="food-notes" className="input" maxLength={200} placeholder="例如：品牌、数据来源、你的食用习惯" value={foodDraft.notes ?? ''} onChange={(e) => patchFood({ notes: e.target.value })} /></div>
          </div>
          <p className="hint">保存时会检查：蛋白质 + 碳水 + 脂肪合计不超过 100 g，名称不能与已有食物重复。</p>
        </Modal>
      ) : null}

      {recipeDraft ? (
        <Modal title={recipeDraft.id ? '编辑自定义菜谱' : '添加自定义菜谱'} subtitle="写出完整食材和做法，系统才能计算营养与排查过敏原。" size="lg" onClose={() => setRecipeDraft(null)}
          footer={<><button type="button" className="btn btn-ghost" onClick={() => setRecipeDraft(null)}>取消</button><button type="button" className="btn btn-primary" onClick={saveRecipe}><Check size={16} />保存菜谱</button></>}>
          {recipeError ? <p className="form-error" role="alert">{recipeError}</p> : null}
          <div className="form-grid">
            <div className="field span-2"><label htmlFor="recipe-name">菜名</label><input id="recipe-name" className="input" maxLength={60} placeholder="例如：香菇滑鸡饭" value={recipeDraft.name} onChange={(e) => patchRecipe({ name: e.target.value })} /></div>
            <div className="field"><label htmlFor="recipe-role">在餐盘里的类型</label><select id="recipe-role" className="input" value={recipeDraft.role} onChange={(e) => patchRecipe({ role: e.target.value as RecipeRole })}>{CUSTOM_RECIPE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></div>
            <div className="field"><label htmlFor="recipe-minutes">烹饪时间（分钟）</label><input id="recipe-minutes" className="input" type="number" inputMode="numeric" min={0} max={300} value={recipeDraft.cookMinutes} onChange={(e) => patchRecipe({ cookMinutes: Number(e.target.value) || 0 })} /></div>
            <div className="field span-2"><label htmlFor="recipe-desc">简介 <span className="optional">选填</span></label><input id="recipe-desc" className="input" maxLength={120} placeholder="一句话介绍这道菜" value={recipeDraft.description ?? ''} onChange={(e) => patchRecipe({ description: e.target.value })} /></div>
          </div>
          <div className="field"><span className="label">口味标签（可多选）</span><div className="chip-wrap">{FLAVOR_LIST.map((t) => <button key={t} type="button" className={`chip chip-sm ${recipeDraft.flavors.includes(t) ? 'active' : ''}`} aria-pressed={recipeDraft.flavors.includes(t)} onClick={() => toggleRecipeFlavor(t)}>{FLAVOR_LABEL[t]}</button>)}</div></div>
          <div className="divider-head"><span className="eyebrow">食材清单</span><h3>这道菜用到的所有食物</h3><p>克数按生重或包装标示填写，并尽量与食物库中的营养基准一致。</p></div>
          {recipeDraft.ingredients.length > 0 ? (
            <ul className="ingredient-edit-list">
              {recipeDraft.ingredients.map((ing, idx) => (
                <li key={idx} className="ingredient-edit-row">
                  <select className="input" aria-label={`第 ${idx + 1} 种食材`} value={ing.foodId} onChange={(e) => updateIngredient(idx, { foodId: e.target.value })}><option value="">选择一种食物…</option>{foods.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
                  <div className="input-unit"><input className="input" type="number" min={1} max={3000} aria-label={`第 ${idx + 1} 种食材克数`} value={ing.grams} onChange={(e) => updateIngredient(idx, { grams: Number(e.target.value) || 0 })} /><span>g</span></div>
                  <button type="button" className="icon-btn" aria-label={`移除第 ${idx + 1} 种食材`} onClick={() => removeIngredient(idx)}><Trash2 size={15} /></button>
                </li>
              ))}
            </ul>
          ) : <p className="soft-empty">还没有食材，点击下方「添加食材」。</p>}
          <button type="button" className="btn btn-soft btn-sm" onClick={addIngredient}><Plus size={15} />添加食材</button>
          <div className="field recipe-steps-field"><label htmlFor="recipe-steps">做法（每行一步）</label><textarea id="recipe-steps" className="input textarea" rows={4} placeholder="例如：鸡腿肉切块，加生抽和姜片腌 10 分钟&#10;香菇泡软切片&#10;少油翻炒后加少量水焖熟" value={recipeDraft.steps.join('\n')} onChange={(e) => patchRecipe({ steps: e.target.value.split('\n') })} /></div>
        </Modal>
      ) : null}

      {deleteTarget ? (
        <Modal title={`删除${deleteTarget.kind === 'food' ? '食物' : '菜谱'}？`} size="sm" onClose={() => setDeleteTarget(null)}
          footer={<><button type="button" className="btn btn-ghost" onClick={() => setDeleteTarget(null)}>先不删</button><button type="button" className="btn btn-danger" onClick={confirmDelete}><Trash2 size={16} />确认删除</button></>}>
          <p>确定要删除{deleteTarget.kind === 'food' ? '食物' : '菜谱'}「{deleteTarget.name}」吗？</p>
          <p className="hint">{deleteTarget.kind === 'food' ? '如果它已被自定义菜谱或固定习惯引用，系统会阻止删除并告诉你原因。' : '这不会改动今天已经生成好的清单，但之后换菜或生成新方案时不会再出现它。'}</p>
        </Modal>
      ) : null}

      {usdaOpen ? (
        <Modal title="从 USDA FoodData Central 查询" subtitle="美国农业部食物成分数据库 · 数据为每 100 g · 英文关键词效果更好" size="lg" onClose={() => setUsdaOpen(false)}
          footer={<button type="button" className="btn btn-ghost" onClick={() => setUsdaOpen(false)}>关闭</button>}>
          <p className="hint">查询结果不会直接进入你的食物库：点击「带入编辑」后，还需要你核对名称、份量单位、过敏原和饮食分类再保存。公共演示 Key 额度有限，可在「设置 → 营养数据」填写免费的个人 API Key。</p>
          <div className="usda-search-row">
            <div className="search-box"><Search size={16} aria-hidden="true" /><input className="input" aria-label="USDA 英文关键词" placeholder="例如：chicken breast / rice / egg / milk" value={usdaQuery} onChange={(e) => setUsdaQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void runUsda(); }} /></div>
            <button type="button" className="btn btn-primary" onClick={() => void runUsda()} disabled={usdaBusy}><Database size={16} />{usdaBusy ? '查询中…' : '搜索 USDA'}</button>
          </div>
          {usdaError ? <p className="form-error" role="alert">{usdaError}</p> : null}
          {usdaMeta && usdaSearched ? <p className="hint">共 {usdaMeta.total} 条匹配{usdaMeta.usedDemo ? '（正在使用公共演示 Key）' : '（正在使用你的 USDA Key）'}，显示前 {usdaResults.length} 条。</p> : null}
          {usdaResults.length > 0 ? (
            <ul className="usda-results">
              {usdaResults.map((f) => (
                <li key={f.id}>
                  <div className="usda-result-main"><strong>{f.name}</strong><small>{f.notes}</small><span>{fmt(f.per100.kcal, 0)} kcal · 蛋白质 {fmt(f.per100.protein, 1)} g · 碳水 {fmt(f.per100.carbs, 1)} g · 脂肪 {fmt(f.per100.fat, 1)} g</span></div>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => importUsda(f)}>带入编辑</button>
                </li>
              ))}
            </ul>
          ) : (!usdaBusy && usdaSearched && !usdaError ? <p className="soft-empty">没有结果。</p> : null)}
          {!usdaSearched && !usdaBusy ? <p className="soft-empty">输入英文食物名后按回车或点「搜索 USDA」。</p> : null}
        </Modal>
      ) : null}
    </div>
  );
}
