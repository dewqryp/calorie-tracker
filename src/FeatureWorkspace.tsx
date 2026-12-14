import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  getFoodCatalog,
  getNutritionHistory,
  type FoodCatalogItem,
  type NutritionHistoryDay,
  type RecipeInput,
} from "./api";
import {
  calculateCalorieSuggestion,
  formatDate,
  formatNumber,
  scaleNutrition,
  shiftDate,
  sumNutrition,
} from "./nutrition";
import type {
  NutritionFood,
  PersonalData,
  PersonalProfile,
  SavedRecipe,
  WeightMeasurement,
  MealId,
} from "./types";

export type WorkspacePage =
  | "dashboard"
  | "foods"
  | "recipes"
  | "progress"
  | "history"
  | "settings";

type FoodFields = Omit<FoodCatalogItem, "id" | "source" | "portion">;

export type FeatureWorkspaceProps = {
  page: Exclude<WorkspacePage, "dashboard">;
  personalData: PersonalData;
  entriesByDate: Record<string, import("./types").FoodEntry[]>;
  selectedDate: string;
  isAccount: boolean;
  onSaveProfile: (profile: PersonalProfile) => void | Promise<void>;
  onSaveWeight: (date: string, weightKg: number) => void | Promise<void>;
  onDeleteWeight: (date: string) => void | Promise<void>;
  onSaveFood: (id: string | null, food: FoodFields) => void | Promise<void>;
  onDeleteFood: (id: string) => void | Promise<void>;
  onToggleFavorite: (food: NutritionFood) => void | Promise<void>;
  onSaveRecipe: (
    id: string | null,
    recipe: RecipeInput,
    localRecipe: SavedRecipe,
  ) => void | Promise<void>;
  onDeleteRecipe: (id: string) => void | Promise<void>;
  onAddRecipe: (recipe: SavedRecipe, meal: MealId) => void | Promise<void>;
  onStartFood: (food: FoodCatalogItem, meal: MealId) => void;
  onSelectDate: (date: string) => void;
  onOpenDiary: () => void;
  onThemeChange: (theme: PersonalData["theme"]) => void;
};

const foodTabs = [
  { id: "catalog", label: "Каталог USDA" },
  { id: "mine", label: "Мои продукты" },
  { id: "favorites", label: "Избранное" },
] as const;

type FoodTab = (typeof foodTabs)[number]["id"];

function PageHeading({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="feature-page-heading">
      <div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

function WorkspaceCard({
  title,
  description,
  children,
  action,
  className = "",
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`feature-card ${className}`}>
      <header className="feature-card-heading">
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function EmptyFeature({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="feature-empty">
      <span className="feature-empty-icon">
        <Activity size={19} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

function AlertText({ children }: { children: string }) {
  return (
    <p className="feature-alert" role="alert">
      {children}
    </p>
  );
}

export function FeatureWorkspace(props: FeatureWorkspaceProps) {
  switch (props.page) {
    case "foods":
      return <FoodDatabasePage {...props} />;
    case "recipes":
      return <RecipeBookPage {...props} />;
    case "progress":
      return <WeightProgressPage {...props} />;
    case "history":
      return <NutritionHistoryPage {...props} />;
    case "settings":
      return <ProfileSettingsPage {...props} />;
  }
}

function FoodDatabasePage({
  personalData,
  isAccount,
  onSaveFood,
  onDeleteFood,
  onToggleFavorite,
  onStartFood,
}: FeatureWorkspaceProps) {
  const [tab, setTab] = useState<FoodTab>("catalog");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [catalog, setCatalog] = useState<{
    foods: FoodCatalogItem[];
    categories: string[];
    total: number;
    page: number;
    totalPages: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingFood, setEditingFood] = useState<NutritionFood | null>(null);
  const [showFoodForm, setShowFoodForm] = useState(false);
  const [meal, setMeal] = useState<MealId>("breakfast");

  useEffect(() => {
    if (tab !== "catalog") {
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      getFoodCatalog(
        { q: query.trim(), category, page, pageSize: 24 },
        controller.signal,
      )
        .then((result) => setCatalog(result))
        .catch((requestError: unknown) => {
          if (controller.signal.aborted) return;
          setCatalog(null);
          setError(
            requestError instanceof Error
              ? `Каталог не загрузился: ${requestError.message}`
              : "Каталог не загрузился.",
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 140);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [category, page, query, tab]);

  const personalFoods =
    tab === "mine"
      ? personalData.foods
      : tab === "favorites"
        ? personalData.favorites
        : [];
  const visiblePersonalFoods = personalFoods.filter((food) =>
    food.name.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")),
  );
  const currentFoods = tab === "catalog" ? catalog?.foods ?? [] : visiblePersonalFoods;
  const total = tab === "catalog" ? catalog?.total ?? 0 : visiblePersonalFoods.length;
  const favoriteKeys = new Set(
    personalData.favorites.map((food) => `${food.source}:${food.id}`),
  );

  async function saveFood(id: string | null, food: FoodFields) {
    await onSaveFood(id, food);
    setShowFoodForm(false);
    setEditingFood(null);
  }

  return (
    <div className="feature-workspace grid gap-5">
      <PageHeading
        title="База продуктов"
        description="Проверяй пищевую ценность на 100 г, сохраняй свои продукты и добавляй точную порцию в дневник."
        action={
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setEditingFood(null);
              setShowFoodForm(true);
            }}
          >
            <Plus size={16} />
            Свой продукт
          </button>
        }
      />

      <div className="feature-toolbar">
        <div className="feature-tabs" role="tablist" aria-label="Разделы продуктов">
          {foodTabs.map((item) => (
            <button
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "is-active" : ""}
              key={item.id}
              onClick={() => {
                setTab(item.id);
                setPage(1);
              }}
            >
              {item.label}
              {item.id === "favorites" && personalData.favorites.length > 0 && (
                <span>{personalData.favorites.length}</span>
              )}
            </button>
          ))}
        </div>
        <label className="feature-search">
          <Search size={16} aria-hidden="true" />
          <input
            aria-label="Поиск продуктов"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Найди продукт по названию"
          />
        </label>
        {tab === "catalog" && (
          <label className="feature-select">
            <span className="visually-hidden">Фильтр по категории</span>
            <select
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(1);
              }}
            >
              <option value="">Все категории</option>
              {(catalog?.categories ?? []).map((item) => (
                <option value={item} key={item}>
                  {item}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
        )}
      </div>

      {tab === "catalog" && (
        <div className="feature-result-line" aria-live="polite">
          {loading && !catalog
            ? "Ищем в USDA FoodData Central…"
            : `${formatNumber(total)} продуктов`}
          {loading && catalog && <span>Обновляем список…</span>}
        </div>
      )}
      {error && <AlertText>{error}</AlertText>}

      {tab === "mine" && personalData.foods.length === 0 ? (
        <EmptyFeature
          title="Свои продукты — в одном месте"
          description="Добавь значения с упаковки на 100 г, чтобы быстро использовать их в дневнике и рецептах."
          action={
            <button
              type="button"
              className="secondary-button"
              onClick={() => setShowFoodForm(true)}
            >
              <Plus size={15} />
              Создать продукт
            </button>
          }
        />
      ) : tab === "favorites" && personalData.favorites.length === 0 ? (
        <EmptyFeature
          title="Пока нет избранных продуктов"
          description="Нажимай на звёздочку рядом с продуктом — он появится здесь."
        />
      ) : tab === "catalog" && error ? null : loading && !catalog && tab === "catalog" ? (
        <div className="feature-skeleton" aria-label="Загрузка продуктов">
          {Array.from({ length: 7 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      ) : currentFoods.length > 0 ? (
        <div className="food-database-list">
          {currentFoods.map((food) => {
            const key = `${food.source}:${food.id}`;
            const isCustom = food.source === "custom";
            return (
              <article className="database-food-row" key={key}>
                <div className="database-food-copy">
                  <strong>{food.name}</strong>
                  <span>
                    {food.category} · {isCustom ? "Мой продукт" : food.source.startsWith("USDA") ? "USDA" : "Ёмко"}
                  </span>
                </div>
                <div className="database-food-values" aria-label="Пищевая ценность на 100 граммов">
                  <strong>{formatNumber(food.calories)} ккал</strong>
                  <span>
                    Б {formatNumber(food.protein)} · Ж {formatNumber(food.fat)} · У{" "}
                    {formatNumber(food.carbs)} г
                  </span>
                </div>
                <div className="database-food-actions">
                  <button
                    type="button"
                    className={`icon-button favorite-button${favoriteKeys.has(key) ? " is-favorite" : ""}`}
                    aria-label={`${favoriteKeys.has(key) ? "Убрать из избранного" : "Добавить в избранное"}: ${food.name}`}
                    aria-pressed={favoriteKeys.has(key)}
                    onClick={() =>
                      void Promise.resolve(onToggleFavorite(food)).catch((requestError: unknown) =>
                        setError(
                          requestError instanceof Error
                            ? requestError.message
                            : "Не удалось обновить избранное.",
                        ),
                      )
                    }
                  >
                    <Star size={16} fill={favoriteKeys.has(key) ? "currentColor" : "none"} />
                  </button>
                  {isCustom && (
                    <>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Изменить ${food.name}`}
                        onClick={() => {
                          setEditingFood(food);
                          setShowFoodForm(true);
                        }}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-button delete-action"
                        aria-label={`Удалить ${food.name}`}
                        onClick={() =>
                          void Promise.resolve(onDeleteFood(food.id)).catch((requestError: unknown) =>
                            setError(
                              requestError instanceof Error
                                ? requestError.message
                                : "Не удалось удалить продукт.",
                            ),
                          )
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="secondary-button database-add"
                    onClick={() => onStartFood(food, meal)}
                  >
                    <Plus size={15} />
                    Добавить
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyFeature
          title="Ничего не нашлось"
          description="Измени запрос или выбери другую категорию."
        />
      )}

      {tab === "catalog" && catalog && catalog.totalPages > 1 && (
        <div className="feature-pagination">
          <span>
            Страница {catalog.page} из {catalog.totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="secondary-button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((value) => value - 1)}
            >
              <ArrowLeft size={14} />
              Назад
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={page >= catalog.totalPages || loading}
              onClick={() => setPage((value) => value + 1)}
            >
              Дальше
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      <div className="feature-inline-controls">
        <label>
          <span>Добавлять в</span>
          <select
            value={meal}
            onChange={(event) => setMeal(event.target.value as MealId)}
          >
            <option value="breakfast">Завтрак</option>
            <option value="lunch">Обед</option>
            <option value="dinner">Ужин</option>
            <option value="snack">Перекус</option>
          </select>
        </label>
        <p>Пищевая ценность каталога указана на 100 г; порцию можно изменить перед записью.</p>
      </div>

      {showFoodForm && (
        <FoodEditorDialog
          food={editingFood}
          onClose={() => {
            setShowFoodForm(false);
            setEditingFood(null);
          }}
          onSave={saveFood}
        />
      )}
      {isAccount && (
        <p className="feature-footnote">
          Личные продукты и избранное синхронизируются с аккаунтом.
        </p>
      )}
    </div>
  );
}

function FoodEditorDialog({
  food,
  onClose,
  onSave,
}: {
  food: NutritionFood | null;
  onClose: () => void;
  onSave: (id: string | null, fields: FoodFields) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(food?.name ?? "");
  const [category, setCategory] = useState(food?.category ?? "Мои продукты");
  const [calories, setCalories] = useState(food?.calories.toString() ?? "");
  const [protein, setProtein] = useState(food?.protein.toString() ?? "0");
  const [carbs, setCarbs] = useState(food?.carbs.toString() ?? "0");
  const [fat, setFat] = useState(food?.fat.toString() ?? "0");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
    return () => dialogRef.current?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSave(food?.id ?? null, {
        name: name.trim(),
        category: category.trim() || "Мои продукты",
        calories: Number(calories),
        protein: Number(protein || 0),
        carbs: Number(carbs || 0),
        fat: Number(fat || 0),
      });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Не удалось сохранить продукт.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      className="app-dialog feature-dialog"
      ref={dialogRef}
      aria-labelledby="personal-food-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id="personal-food-title">{food ? "Изменить продукт" : "Новый продукт"}</h2>
          <p>Пищевая ценность на 100 г с упаковки.</p>
        </div>
        <button type="button" className="dialog-close" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>
      <form className="food-form" onSubmit={(event) => void submit(event)}>
        <label className="form-field">
          <span>Название продукта</span>
          <input
            required
            maxLength={100}
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span>Категория</span>
          <input
            maxLength={100}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          />
        </label>
        <label className="form-field">
          <span>Калории, ккал</span>
          <input
            required
            type="number"
            min="0"
            max="10000"
            step="0.1"
            value={calories}
            onChange={(event) => setCalories(event.target.value)}
          />
        </label>
        <div className="form-grid three-columns">
          <label className="form-field">
            <span>Белки, г</span>
            <input type="number" min="0" max="1000" step="0.1" value={protein} onChange={(event) => setProtein(event.target.value)} />
          </label>
          <label className="form-field">
            <span>Жиры, г</span>
            <input type="number" min="0" max="1000" step="0.1" value={fat} onChange={(event) => setFat(event.target.value)} />
          </label>
          <label className="form-field">
            <span>Углеводы, г</span>
            <input type="number" min="0" max="1000" step="0.1" value={carbs} onChange={(event) => setCarbs(event.target.value)} />
          </label>
        </div>
        {error && <AlertText>{error}</AlertText>}
        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Отмена</button>
          <button type="submit" className="primary-button" disabled={saving}>
            <Check size={15} />
            {saving ? "Сохраняем…" : "Сохранить"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function getRecipeServing(recipe: SavedRecipe) {
  const total = recipe.ingredients.reduce(
    (sum, ingredient) => {
      const nutrition = scaleNutrition(ingredient.food, ingredient.portionGrams);
      return {
        calories: sum.calories + nutrition.calories,
        protein: sum.protein + nutrition.protein,
        carbs: sum.carbs + nutrition.carbs,
        fat: sum.fat + nutrition.fat,
        portion: sum.portion + ingredient.portionGrams,
      };
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0, portion: 0 },
  );
  return {
    calories: Math.round((total.calories / recipe.servings) * 10) / 10,
    protein: Math.round((total.protein / recipe.servings) * 10) / 10,
    carbs: Math.round((total.carbs / recipe.servings) * 10) / 10,
    fat: Math.round((total.fat / recipe.servings) * 10) / 10,
    portion: Math.round((total.portion / recipe.servings) * 10) / 10,
  };
}

function RecipeBookPage({
  personalData,
  onSaveRecipe,
  onDeleteRecipe,
  onAddRecipe,
}: FeatureWorkspaceProps) {
  const [editingRecipe, setEditingRecipe] = useState<SavedRecipe | null>(null);
  const [showEditor, setShowEditor] = useState(false);
  const [meal, setMeal] = useState<MealId>("breakfast");
  const [error, setError] = useState<string | null>(null);

  async function saveRecipe(
    id: string | null,
    recipe: RecipeInput,
    localRecipe: SavedRecipe,
  ) {
    await onSaveRecipe(id, recipe, localRecipe);
    setShowEditor(false);
    setEditingRecipe(null);
  }

  return (
    <div className="feature-workspace grid gap-5">
      <PageHeading
        title="Мои рецепты"
        description="Собирай блюдо из продуктов, указывай количество порций и добавляй готовую порцию в дневник."
        action={
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              setEditingRecipe(null);
              setShowEditor(true);
            }}
          >
            <Plus size={16} />
            Новый рецепт
          </button>
        }
      />

      <div className="feature-inline-controls">
        <label>
          <span>Добавлять порцию в</span>
          <select value={meal} onChange={(event) => setMeal(event.target.value as MealId)}>
            <option value="breakfast">Завтрак</option>
            <option value="lunch">Обед</option>
            <option value="dinner">Ужин</option>
            <option value="snack">Перекус</option>
          </select>
        </label>
        <p>Пищевая ценность рассчитывается из состава и распределяется на число порций.</p>
      </div>
      {error && <AlertText>{error}</AlertText>}

      {personalData.recipes.length === 0 ? (
        <EmptyFeature
          title="Сохрани блюдо, которое готовишь часто"
          description="Добавь ингредиенты из каталога или своих продуктов — расчёт на одну порцию появится автоматически."
          action={
            <button type="button" className="secondary-button" onClick={() => setShowEditor(true)}>
              <Plus size={15} />
              Создать рецепт
            </button>
          }
        />
      ) : (
        <div className="recipe-list">
          {personalData.recipes.map((recipe) => {
            const perServing = getRecipeServing(recipe);
            return (
              <article className="recipe-row" key={recipe.id}>
                <div className="recipe-main">
                  <h2>{recipe.name}</h2>
                  <p>
                    {recipe.ingredients.map((item) => item.food.name).join(" · ")}
                  </p>
                  <span>
                    {formatNumber(recipe.servings)} порц. · {formatNumber(perServing.portion)} г на порцию
                  </span>
                </div>
                <div className="recipe-nutrition">
                  <strong>{formatNumber(perServing.calories)} ккал</strong>
                  <span>
                    Б {formatNumber(perServing.protein)} · Ж {formatNumber(perServing.fat)} · У{" "}
                    {formatNumber(perServing.carbs)}
                  </span>
                </div>
                <div className="recipe-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() =>
                      void Promise.resolve(onAddRecipe(recipe, meal)).catch(
                        (requestError: unknown) =>
                          setError(
                            requestError instanceof Error
                              ? requestError.message
                              : "Не удалось добавить рецепт в дневник.",
                          ),
                      )
                    }
                  >
                    <Plus size={14} />
                    В дневник
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Изменить рецепт ${recipe.name}`}
                    onClick={() => {
                      setEditingRecipe(recipe);
                      setShowEditor(true);
                    }}
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-button delete-action"
                    aria-label={`Удалить рецепт ${recipe.name}`}
                    onClick={() =>
                      void Promise.resolve(onDeleteRecipe(recipe.id)).catch((requestError: unknown) =>
                        setError(
                          requestError instanceof Error
                            ? requestError.message
                            : "Не удалось удалить рецепт.",
                        ),
                      )
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showEditor && (
        <RecipeEditorDialog
          recipe={editingRecipe}
          personalFoods={personalData.foods}
          onClose={() => {
            setShowEditor(false);
            setEditingRecipe(null);
          }}
          onSave={saveRecipe}
        />
      )}
    </div>
  );
}

function RecipeEditorDialog({
  recipe,
  personalFoods,
  onClose,
  onSave,
}: {
  recipe: SavedRecipe | null;
  personalFoods: NutritionFood[];
  onClose: () => void;
  onSave: (
    id: string | null,
    recipe: RecipeInput,
    localRecipe: SavedRecipe,
  ) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(recipe?.name ?? "");
  const [servings, setServings] = useState(recipe?.servings.toString() ?? "1");
  const [ingredients, setIngredients] = useState(
    recipe?.ingredients.map((ingredient) => ({
      key: window.crypto.randomUUID(),
      food: ingredient.food,
      portionGrams: ingredient.portionGrams.toString(),
    })) ?? [],
  );
  const [query, setQuery] = useState("");
  const [catalogFoods, setCatalogFoods] = useState<FoodCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dialogRef.current?.showModal();
    return () => dialogRef.current?.close();
  }, []);

  useEffect(() => {
    const text = query.trim();
    if (text.length < 2) {
      setCatalogFoods([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      getFoodCatalog({ q: text, page: 1, pageSize: 8 }, controller.signal)
        .then((result) => setCatalogFoods(result.foods))
        .catch((requestError: unknown) => {
          if (!controller.signal.aborted) {
            setError(
              requestError instanceof Error
                ? `Не удалось найти продукты: ${requestError.message}`
                : "Не удалось найти продукты.",
            );
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const matchingPersonalFoods = personalFoods
    .filter((food) =>
      food.name.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru")),
    )
    .slice(0, 5);
  const suggestions = [
    ...matchingPersonalFoods,
    ...catalogFoods.filter((food) => !matchingPersonalFoods.some((item) => item.id === food.id)),
  ];

  function addIngredient(food: NutritionFood) {
    setIngredients((current) => [
      ...current,
      { key: window.crypto.randomUUID(), food, portionGrams: "100" },
    ]);
    setQuery("");
    setCatalogFoods([]);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (ingredients.length === 0) {
      setError("Добавь хотя бы один ингредиент.");
      return;
    }
    const validIngredients = ingredients.map((item) => ({
      food: item.food,
      portionGrams: Number(item.portionGrams),
    }));
    if (validIngredients.some((item) => !Number.isFinite(item.portionGrams) || item.portionGrams <= 0)) {
      setError("Укажи массу каждого ингредиента больше нуля.");
      return;
    }

    setSaving(true);
    try {
      const recipeInput: RecipeInput = {
        name: name.trim(),
        servings: Number(servings),
        ingredients: validIngredients.map((item) => ({
          ...(item.food.source === "custom"
            ? { userFoodId: item.food.id }
            : { catalogFoodId: item.food.id }),
          portionGrams: item.portionGrams,
        })),
      };
      await onSave(recipe?.id ?? null, recipeInput, {
        id: recipe?.id ?? window.crypto.randomUUID(),
        name: name.trim(),
        servings: Number(servings),
        ingredients: validIngredients,
      });
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Не удалось сохранить рецепт.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      className="app-dialog feature-dialog recipe-dialog"
      ref={dialogRef}
      aria-labelledby="recipe-editor-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id="recipe-editor-title">{recipe ? "Изменить рецепт" : "Новый рецепт"}</h2>
          <p>Количество ингредиентов указано в граммах.</p>
        </div>
        <button type="button" className="dialog-close" onClick={onClose} aria-label="Закрыть">
          <X size={18} />
        </button>
      </div>
      <form className="food-form" onSubmit={(event) => void submit(event)}>
        <label className="form-field">
          <span>Название блюда</span>
          <input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="form-field">
          <span>Количество порций</span>
          <input required type="number" min="0.1" max="100" step="0.1" value={servings} onChange={(event) => setServings(event.target.value)} />
        </label>
        <label className="form-field">
          <span>Найти продукт</span>
          <div className="recipe-search">
            <Search size={15} aria-hidden="true" />
            <input aria-label="Поиск ингредиента" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Например, рис, курица, овсянка" />
          </div>
        </label>
        {loading && <p className="catalog-message" role="status">Ищем в каталоге…</p>}
        {suggestions.length > 0 && query.trim().length >= 2 && (
          <div className="recipe-suggestions">
            {suggestions.map((food) => (
              <button type="button" key={`${food.source}:${food.id}`} onClick={() => addIngredient(food)}>
                <span>{food.name}<small>{food.source === "custom" ? "Мой продукт" : food.category}</small></span>
                <span>{formatNumber(food.calories)} ккал / 100 г</span>
                <Plus size={15} />
              </button>
            ))}
          </div>
        )}
        {ingredients.length > 0 && (
          <div className="recipe-ingredient-list">
            <h3>Состав · {ingredients.length}</h3>
            {ingredients.map((ingredient) => (
              <div className="recipe-ingredient" key={ingredient.key}>
                <span>{ingredient.food.name}</span>
                <label>
                  <span className="visually-hidden">Граммы: {ingredient.food.name}</span>
                  <input type="number" min="0.1" max="10000" step="1" value={ingredient.portionGrams} onChange={(event) => setIngredients((current) => current.map((item) => item.key === ingredient.key ? { ...item, portionGrams: event.target.value } : item))} />
                  <span>г</span>
                </label>
                <button type="button" className="icon-button delete-action" aria-label={`Убрать ${ingredient.food.name}`} onClick={() => setIngredients((current) => current.filter((item) => item.key !== ingredient.key))}>
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        {error && <AlertText>{error}</AlertText>}
        <div className="dialog-actions">
          <button type="button" className="secondary-button" onClick={onClose}>Отмена</button>
          <button type="submit" className="primary-button" disabled={saving}>
            <Check size={15} />
            {saving ? "Сохраняем…" : "Сохранить рецепт"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

          function getWeightDelta(
            measurements: WeightMeasurement[],
            days: number,
          ): number | null {
            const latest = measurements.at(-1);
            if (!latest) return null;
            const cutoff = shiftDate(latest.date, -days);
            const previous = [...measurements]
              .reverse()
              .find((measurement) => measurement.date <= cutoff);
            return previous ? Math.round((latest.weightKg - previous.weightKg) * 10) / 10 : null;
          }

          function WeightProgressPage({
            personalData,
            selectedDate,
            onSaveWeight,
            onDeleteWeight,
          }: FeatureWorkspaceProps) {
            const [date, setDate] = useState(selectedDate);
            const [weight, setWeight] = useState(
              personalData.profile.currentWeightKg?.toString() ?? "",
            );
            const [error, setError] = useState<string | null>(null);
            const [saving, setSaving] = useState(false);
            const latest = personalData.weights.at(-1);
            const weeklyChange = getWeightDelta(personalData.weights, 7);
            const monthlyChange = getWeightDelta(personalData.weights, 30);
            const chartData = personalData.weights.map((measurement) => ({
              date: measurement.date,
              label: new Intl.DateTimeFormat("ru-RU", {
                day: "numeric",
                month: "short",
              }).format(new Date(`${measurement.date}T12:00:00`)),
              weight: measurement.weightKg,
            }));
            const chartDomain =
              personalData.weights.length > 1
                ? [
                    Math.floor(Math.min(...personalData.weights.map((item) => item.weightKg)) - 1),
                    Math.ceil(Math.max(...personalData.weights.map((item) => item.weightKg)) + 1),
                  ]
                : ["auto", "auto"];

            async function submit(event: FormEvent<HTMLFormElement>) {
              event.preventDefault();
              setError(null);
              setSaving(true);
              try {
                await onSaveWeight(date, Number(weight));
              } catch (requestError) {
                setError(
                  requestError instanceof Error
                    ? requestError.message
                    : "Не удалось сохранить измерение.",
                );
              } finally {
                setSaving(false);
              }
            }

            async function remove(dateToRemove: string) {
              if (!window.confirm(`Удалить измерение за ${formatDate(dateToRemove)}?`)) return;
              setError(null);
              try {
                await onDeleteWeight(dateToRemove);
              } catch (requestError) {
                setError(
                  requestError instanceof Error
                    ? requestError.message
                    : "Не удалось удалить измерение.",
                );
              }
            }

            return (
              <div className="feature-workspace grid gap-5">
                <PageHeading
                  title="Прогресс веса"
                  description="Смотри на динамику измерений во времени — отдельное значение не определяет твой прогресс."
                  action={
                    latest && (
                      <div className="current-weight">
                        <span>Последнее измерение</span>
                        <strong>{formatNumber(latest.weightKg)} кг</strong>
                        <small>{formatDate(latest.date)}</small>
                      </div>
                    )
                  }
                />

                <div className="progress-summary-grid">
                  <ChangeSummary label="За неделю" value={weeklyChange} />
                  <ChangeSummary label="За месяц" value={monthlyChange} />
                  <div className="progress-summary">
                    <span>Измерений</span>
                    <strong>{personalData.weights.length}</strong>
                    <small>История сохраняется автоматически</small>
                  </div>
                </div>

                <div className="progress-layout">
                  <WorkspaceCard
                    title="История веса"
                    description="Каждая точка — измерение, внесённое тобой."
                    className="weight-chart-card"
                  >
                    {chartData.length >= 2 ? (
                      <div className="weight-chart">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={chartData} margin={{ top: 16, right: 12, left: -18, bottom: 0 }}>
                            <defs>
                              <linearGradient id="weight-fill" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="0%" stopColor="#63886d" stopOpacity={0.25} />
                                <stop offset="90%" stopColor="#63886d" stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid stroke="var(--line)" strokeDasharray="3 5" vertical={false} />
                            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} />
                            <YAxis domain={chartDomain} tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} unit=" кг" />
                            <Tooltip
                              contentStyle={{
                                background: "var(--paper)",
                                border: "1px solid var(--line)",
                                borderRadius: 10,
                                color: "var(--ink)",
                              }}
                              formatter={(value) => [`${formatNumber(Number(value))} кг`, "Вес"]}
                              labelFormatter={(_label, items) => items[0]?.payload.date ?? ""}
                            />
                            <Area type="monotone" dataKey="weight" stroke="#527c5c" strokeWidth={2.5} fill="url(#weight-fill)" activeDot={{ r: 5, strokeWidth: 0 }} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <EmptyFeature
                        title={chartData.length === 0 ? "Начни с первого измерения" : "Графику нужна ещё одна точка"}
                        description="Вноси вес в разные даты, чтобы увидеть его изменение. Ничего не подставляется автоматически."
                      />
                    )}
                  </WorkspaceCard>

                  <WorkspaceCard
                    title="Добавить вес"
                    description="Запиши измерение за выбранную дату."
                    className="weight-entry-card"
                  >
                    <form className="feature-form" onSubmit={(event) => void submit(event)}>
                      <label className="form-field">
                        <span>Дата</span>
                        <input type="date" required value={date} onChange={(event) => setDate(event.target.value)} />
                      </label>
                      <label className="form-field">
                        <span>Вес, кг</span>
                        <input type="number" required min="25" max="350" step="0.1" value={weight} onChange={(event) => setWeight(event.target.value)} placeholder="Например, 72.5" />
                      </label>
                      {error && <AlertText>{error}</AlertText>}
                      <button type="submit" className="primary-button" disabled={saving}>
                        <Check size={15} />
                        {saving ? "Сохраняем…" : "Сохранить измерение"}
                      </button>
                    </form>
                  </WorkspaceCard>
                </div>

                <WorkspaceCard title="Все измерения" description="Нажми на корзину, чтобы убрать запись из истории.">
                  {personalData.weights.length === 0 ? (
                    <p className="feature-muted">Здесь появятся твои измерения.</p>
                  ) : (
                    <div className="measurement-list">
                      {[...personalData.weights].reverse().map((measurement, index, list) => {
                        const previous = list[index + 1];
                        const difference = previous
                          ? Math.round((measurement.weightKg - previous.weightKg) * 10) / 10
                          : null;
                        return (
                          <div className="measurement-row" key={measurement.id}>
                            <span>{formatDate(measurement.date)}</span>
                            <strong>{formatNumber(measurement.weightKg)} кг</strong>
                            <small>
                              {difference === null
                                ? "первое измерение"
                                : `${difference > 0 ? "+" : ""}${formatNumber(difference)} кг`}
                            </small>
                            <button type="button" className="icon-button delete-action" aria-label={`Удалить измерение за ${formatDate(measurement.date)}`} onClick={() => void remove(measurement.date)}>
                              <Trash2 size={15} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </WorkspaceCard>

                <p className="feature-footnote">
                  Вес — чувствительная личная информация. В локальном режиме он хранится в этом браузере; в аккаунте — в твоей базе данных.
                </p>
              </div>
            );
          }

          function ChangeSummary({
            label,
            value,
          }: {
            label: string;
            value: number | null;
          }) {
            const Icon = value === null || value === 0 ? Activity : value < 0 ? TrendingDown : TrendingUp;
            return (
              <div className="progress-summary">
                <span>{label}</span>
                <strong className={value === null ? "" : value < 0 ? "weight-down" : value > 0 ? "weight-up" : ""}>
                  {value === null ? "—" : `${value > 0 ? "+" : ""}${formatNumber(value)} кг`}
                </strong>
                <small>
                  <Icon size={13} />
                  {value === null
                    ? "недостаточно данных"
                    : value === 0
                      ? "без изменения"
                      : value < 0
                        ? "от предыдущего замера"
                        : "от предыдущего замера"}
                </small>
              </div>
            );
          }

          function NutritionHistoryPage({
            personalData,
            entriesByDate,
            selectedDate,
            isAccount,
            onSelectDate,
            onOpenDiary,
          }: FeatureWorkspaceProps) {
            const [month, setMonth] = useState(selectedDate.slice(0, 7));
            const [remoteDays, setRemoteDays] = useState<NutritionHistoryDay[]>([]);
            const [loading, setLoading] = useState(false);
            const [error, setError] = useState<string | null>(null);
            const [yearText, monthText] = month.split("-").map(Number);
            const daysInMonth = new Date(yearText, monthText, 0).getDate();
            const firstWeekday = (new Date(yearText, monthText - 1, 1).getDay() + 6) % 7;

            useEffect(() => {
              setMonth(selectedDate.slice(0, 7));
            }, [selectedDate]);

            useEffect(() => {
              if (!isAccount) {
                setRemoteDays([]);
                setLoading(false);
                setError(null);
                return;
              }
              const from = `${month}-01`;
              const to = `${month}-${String(daysInMonth).padStart(2, "0")}`;
              const controller = new AbortController();
              setLoading(true);
              setError(null);
              getNutritionHistory(from, to, controller.signal)
                .then(setRemoteDays)
                .catch((requestError: unknown) => {
                  if (controller.signal.aborted) return;
                  setError(
                    requestError instanceof Error
                      ? `История не загрузилась: ${requestError.message}`
                      : "История не загрузилась.",
                  );
                })
                .finally(() => {
                  if (!controller.signal.aborted) setLoading(false);
                });
              return () => controller.abort();
            }, [daysInMonth, isAccount, month]);

            const daysByDate = new Map(remoteDays.map((day) => [day.date, day]));
            const selectedEntries = entriesByDate[selectedDate] ?? [];
            const selectedLocalTotals = sumNutrition(selectedEntries);
            const selectedRemote = daysByDate.get(selectedDate);
            const selectedTotals = selectedRemote ?? {
              calories: selectedLocalTotals.calories,
              protein: selectedLocalTotals.protein,
              carbs: selectedLocalTotals.carbs,
              fat: selectedLocalTotals.fat,
              goal: personalData.profile.calorieGoal,
              entryCount: selectedEntries.length,
              date: selectedDate,
            };
            const weekdays = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
            const cells: Array<{ date: string; day?: NutritionHistoryDay }> = [
              ...Array.from({ length: firstWeekday }, () => ({ date: "" })),
              ...Array.from({ length: daysInMonth }, (_, index) => {
                const date = `${month}-${String(index + 1).padStart(2, "0")}`;
                const remote = daysByDate.get(date);
                const entries = entriesByDate[date] ?? [];
                const totals = sumNutrition(entries);
                return {
                  date,
                  day:
                    remote ??
                    ({
                      date,
                      goal: personalData.profile.calorieGoal,
                      entryCount: entries.length,
                      ...totals,
                    } satisfies NutritionHistoryDay),
                };
              }),
            ];

            function moveMonth(amount: number) {
              const date = new Date(yearText, monthText - 1 + amount, 1);
              setMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
            }

            function chooseDate(date: string) {
              onSelectDate(date);
            }

            return (
              <div className="feature-workspace grid gap-5">
                <PageHeading
                  title="История питания"
                  description="Выбери день, чтобы сравнить калории и БЖУ с целями и открыть его дневник."
                />
                {error && <AlertText>{error}</AlertText>}
                <div className="history-layout">
                  <WorkspaceCard
                    title={new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(new Date(yearText, monthText - 1, 1))}
                    description={loading ? "Загружаем историю…" : "Дни с записями показывают калорийность."}
                    action={
                      <div className="flex items-center gap-2">
                        <button type="button" className="icon-button" aria-label="Предыдущий месяц" onClick={() => moveMonth(-1)}>
                          <ChevronLeft size={17} />
                        </button>
                        <button type="button" className="icon-button" aria-label="Следующий месяц" onClick={() => moveMonth(1)}>
                          <ChevronRight size={17} />
                        </button>
                      </div>
                    }
                    className="calendar-card"
                  >
                    <div className="nutrition-calendar" role="grid" aria-label="Календарь питания">
                      {weekdays.map((weekday) => (
                        <span className="calendar-weekday" role="columnheader" key={weekday}>{weekday}</span>
                      ))}
                      {cells.map((cell, index) =>
                        cell.date ? (
                          <button
                            type="button"
                            role="gridcell"
                            aria-selected={cell.date === selectedDate}
                            className={`calendar-day${cell.date === selectedDate ? " is-selected" : ""}${cell.day && cell.day.entryCount > 0 ? " has-entries" : ""}`}
                            key={cell.date}
                            onClick={() => chooseDate(cell.date)}
                            aria-label={`${formatDate(cell.date)}${cell.day && cell.day.entryCount > 0 ? `, ${formatNumber(cell.day.calories)} ккал` : ", нет записей"}`}
                          >
                            <span>{Number(cell.date.slice(-2))}</span>
                            {cell.day && cell.day.entryCount > 0 && (
                              <>
                                <small>{formatNumber(cell.day.calories)}</small>
                                <i style={{ transform: `scaleX(${Math.min(cell.day.calories / Math.max(cell.day.goal, 1), 1)})` }} />
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="calendar-day is-blank" key={`blank-${index}`} aria-hidden="true" />
                        ),
                      )}
                    </div>
                    <div className="calendar-legend">
                      <span><i className="calendar-legend-line" /> Записи в дневнике</span>
                      <span>Значения — ккал за день</span>
                    </div>
                  </WorkspaceCard>

                  <WorkspaceCard
                    title={formatDate(selectedDate)}
                    description={selectedTotals.entryCount > 0 ? `${selectedTotals.entryCount} записей за день` : "За этот день пока нет записей."}
                    className="history-day-card"
                  >
                    <div className="history-calories">
                      <strong>{formatNumber(selectedTotals.calories)}</strong>
                      <span>из {formatNumber(selectedTotals.goal)} ккал</span>
                    </div>
                    <div className="history-progress">
                      <span style={{ width: `${Math.min((selectedTotals.calories / Math.max(selectedTotals.goal, 1)) * 100, 100)}%` }} />
                    </div>
                    <div className="history-macros">
                      <HistoryMacro label="Белки" abbreviation="Б" value={selectedTotals.protein} target={personalData.profile.proteinGoal} />
                      <HistoryMacro label="Жиры" abbreviation="Ж" value={selectedTotals.fat} target={personalData.profile.fatGoal} />
                      <HistoryMacro label="Углеводы" abbreviation="У" value={selectedTotals.carbs} target={personalData.profile.carbsGoal} />
                    </div>
                    <button type="button" className="primary-button history-open-button" onClick={onOpenDiary}>
                      Открыть дневник дня
                      <ArrowRight size={15} />
                    </button>
                  </WorkspaceCard>
                </div>
                <p className="feature-footnote">
                  {isAccount ? "История рассчитана по записям аккаунта." : "История отображает данные, сохранённые в этом браузере."}
                </p>
              </div>
            );
          }

          function HistoryMacro({
            label,
            abbreviation,
            value,
            target,
          }: {
            label: string;
            abbreviation: string;
            value: number;
            target: number;
          }) {
            return (
              <div>
                <span><b>{abbreviation}</b>{label}</span>
                <strong>{formatNumber(value)} / {formatNumber(target)} г</strong>
              </div>
            );
          }

          function ProfileSettingsPage({
            personalData,
            onSaveProfile,
            onThemeChange,
          }: FeatureWorkspaceProps) {
            const [profile, setProfile] = useState<PersonalProfile>(personalData.profile);
            const [error, setError] = useState<string | null>(null);
            const [saving, setSaving] = useState(false);
            const suggestion = calculateCalorieSuggestion(profile);

            useEffect(() => {
              setProfile(personalData.profile);
            }, [personalData.profile]);

            function update<K extends keyof PersonalProfile>(
              key: K,
              value: PersonalProfile[K],
            ) {
              setProfile((current) => ({ ...current, [key]: value }));
            }

            async function submit(event: FormEvent<HTMLFormElement>) {
              event.preventDefault();
              setError(null);
              setSaving(true);
              try {
                await onSaveProfile(profile);
              } catch (requestError) {
                setError(
                  requestError instanceof Error
                    ? requestError.message
                    : "Не удалось сохранить настройки.",
                );
              } finally {
                setSaving(false);
              }
            }

            return (
              <div className="feature-workspace grid gap-5">
                <PageHeading
                  title="Профиль и цели"
                  description="Настрой дневные ориентиры под себя. Все поля необязательны, а значения можно менять вручную."
                />

                <form className="settings-layout" onSubmit={(event) => void submit(event)}>
                  <div className="settings-main">
                    <WorkspaceCard title="О тебе" description="Параметры используются только для ориентировочного расчёта.">
                      <div className="settings-fields">
                        <label className="form-field">
                          <span>Имя</span>
                          <input maxLength={80} value={profile.displayName} onChange={(event) => update("displayName", event.target.value)} placeholder="Как к тебе обращаться" />
                        </label>
                        <div className="form-grid two-columns">
                          <label className="form-field">
                            <span>Возраст</span>
                            <input type="number" min="13" max="120" value={profile.age ?? ""} onChange={(event) => update("age", event.target.value ? Number(event.target.value) : null)} placeholder="Лет" />
                          </label>
                          <label className="form-field">
                            <span>Рост, см</span>
                            <input type="number" min="80" max="250" step="0.1" value={profile.heightCm ?? ""} onChange={(event) => update("heightCm", event.target.value ? Number(event.target.value) : null)} placeholder="Например, 175" />
                          </label>
                        </div>
                        <div className="form-grid two-columns">
                          <label className="form-field">
                            <span>Текущий вес, кг</span>
                            <input type="number" min="25" max="350" step="0.1" value={profile.currentWeightKg ?? ""} onChange={(event) => update("currentWeightKg", event.target.value ? Number(event.target.value) : null)} placeholder="Например, 70" />
                          </label>
                          <label className="form-field">
                            <span>Пол для формулы</span>
                            <select value={profile.sex} onChange={(event) => update("sex", event.target.value as PersonalProfile["sex"])}>
                              <option value="unspecified">Не указывать</option>
                              <option value="female">Женский</option>
                              <option value="male">Мужской</option>
                            </select>
                          </label>
                        </div>
                        <label className="form-field">
                          <span>Физическая активность</span>
                          <select value={profile.activityLevel} onChange={(event) => update("activityLevel", event.target.value as PersonalProfile["activityLevel"])}>
                            <option value="sedentary">Низкая — в основном сижу</option>
                            <option value="light">Лёгкая — прогулки и тренировки 1–3 раза в неделю</option>
                            <option value="moderate">Умеренная — тренировки 3–5 раз в неделю</option>
                            <option value="high">Высокая — активность почти каждый день</option>
                            <option value="very_high">Очень высокая — интенсивная нагрузка</option>
                          </select>
                        </label>
                        <label className="form-field">
                          <span>Цель</span>
                          <select value={profile.weightGoal} onChange={(event) => update("weightGoal", event.target.value as PersonalProfile["weightGoal"])}>
                            <option value="maintain">Поддержание веса</option>
                            <option value="lose">Снижение веса</option>
                            <option value="gain">Набор массы</option>
                          </select>
                        </label>
                      </div>
                    </WorkspaceCard>

                    <WorkspaceCard title="Дневные цели" description="Потребление сравнивается с этими значениями в дневнике и истории.">
                      <div className="settings-fields">
                        <label className="form-field">
                          <span>Калории, ккал</span>
                          <input type="number" min="1" max="10000" step="1" required value={profile.calorieGoal} onChange={(event) => update("calorieGoal", Number(event.target.value))} />
                        </label>
                        <div className="form-grid three-columns">
                          <label className="form-field">
                            <span>Белки, г</span>
                            <input type="number" min="0" max="1000" step="0.1" value={profile.proteinGoal} onChange={(event) => update("proteinGoal", Number(event.target.value))} />
                          </label>
                          <label className="form-field">
                            <span>Жиры, г</span>
                            <input type="number" min="0" max="1000" step="0.1" value={profile.fatGoal} onChange={(event) => update("fatGoal", Number(event.target.value))} />
                          </label>
                          <label className="form-field">
                            <span>Углеводы, г</span>
                            <input type="number" min="0" max="1000" step="0.1" value={profile.carbsGoal} onChange={(event) => update("carbsGoal", Number(event.target.value))} />
                          </label>
                        </div>
                        <div className="suggested-calories">
                          <div>
                            <span>Ориентировочная цель</span>
                            <strong>{suggestion === null ? "Заполни профиль" : `${formatNumber(suggestion)} ккал`}</strong>
                          </div>
                          <button
                            type="button"
                            className="secondary-button"
                            disabled={suggestion === null}
                            onClick={() => suggestion !== null && update("calorieGoal", suggestion)}
                          >
                            Применить расчёт
                          </button>
                        </div>
                      </div>
                      <p className="feature-disclaimer">
                        Оценка использует формулу Mifflin–St Jeor и выбранную активность. Это не медицинская рекомендация; расчёт не используется, пока не заполнены возраст, рост, вес и пол.
                      </p>
                    </WorkspaceCard>
                    {error && <AlertText>{error}</AlertText>}
                    <div className="settings-save-row">
                      <button type="submit" className="primary-button" disabled={saving}>
                        <Check size={15} />
                        {saving ? "Сохраняем…" : "Сохранить профиль и цели"}
                      </button>
                    </div>
                  </div>

                  <aside className="settings-side">
                    <WorkspaceCard title="Оформление" description="Выбери комфортную тему интерфейса.">
                      <div className="theme-choice" role="group" aria-label="Тема оформления">
                        <button
                          type="button"
                          aria-pressed={personalData.theme === "light"}
                          className={personalData.theme === "light" ? "is-selected" : ""}
                          onClick={() => onThemeChange("light")}
                        >
                          <span className="theme-preview theme-preview-light" />
                          Светлая
                        </button>
                        <button
                          type="button"
                          aria-pressed={personalData.theme === "dark"}
                          className={personalData.theme === "dark" ? "is-selected" : ""}
                          onClick={() => onThemeChange("dark")}
                        >
                          <span className="theme-preview theme-preview-dark" />
                          Тёмная
                        </button>
                      </div>
                    </WorkspaceCard>
                    <div className="feature-safety-note">
                      <CircleHelp size={17} />
                      <p>Профиль и цели нужны для личного наблюдения. Дневник не заменяет консультацию специалиста.</p>
                    </div>
                  </aside>
                </form>
              </div>
            );
          }
