import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Cloud,
  ChevronDown,
  CircleHelp,
  Flame,
  Leaf,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  addEntry,
  getFoodCatalog,
  getCurrentAccount,
  getDay,
  importLocalTracker,
  loginAccount,
  logoutAccount,
  registerAccount,
  removeEntry,
  searchFoods,
  setDailyGoal,
  updateEntry,
  type Account,
  type AuthResult,
  type FoodCatalogItem,
  type FoodCatalogPage,
} from "./api";
import { createDemoState } from "./sampleData";
import {
  dateKey,
  formatDate,
  formatNumber,
  NUTRIENT_GOALS,
  progressPercent,
  shiftDate,
  sumNutrition,
} from "./nutrition";
import { loadTrackerState, saveTrackerState } from "./storage";
import { MEALS, type FoodEntry, type MealId, type TrackerState } from "./types";

type ModalState =
  | { kind: "add"; meal: MealId; initialFood?: FoodCatalogItem }
  | { kind: "edit"; meal: MealId; entry: FoodEntry }
  | { kind: "goal" }
  | { kind: "auth" }
  | { kind: "catalog" }
  | null;

const today = dateKey(new Date());

function getInitialState(): { state: TrackerState; error: string | null } {
  try {
    return { state: loadTrackerState(window.localStorage, today), error: null };
  } catch {
    return {
      state: createDemoState(today),
      error:
        "Не удалось прочитать сохранённый дневник. Показаны примерные данные; сохранение заработает после первого изменения.",
    };
  }
}

function App() {
  const [initial] = useState(getInitialState);
  const [data, setData] = useState(initial.state);
  const [selectedDate, setSelectedDate] = useState(today);
  const [modal, setModal] = useState<ModalState>(null);
  const [storageError, setStorageError] = useState(initial.error);
  const [user, setUser] = useState<Account | null>(null);
  const [serverLoading, setServerLoading] = useState(false);
  const savedState = useRef(data);

  useEffect(() => {
    let active = true;
    getCurrentAccount()
      .then((account) => {
        if (!active || !account) return;
        const emptyState: TrackerState = {
          version: 1,
          goal: 2000,
          entriesByDate: {},
          demoDate: null,
        };
        savedState.current = emptyState;
        setData(emptyState);
        setUser(account);
      })
      .catch((error: unknown) => {
        if (active) {
          setStorageError(
            error instanceof Error
              ? `Серверный аккаунт недоступен. Пока открыт локальный дневник: ${error.message}`
              : "Серверный аккаунт недоступен. Пока открыт локальный дневник.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const refreshDay = useCallback(async (date: string) => {
    const snapshot = await getDay(date);
    setData((current) => ({
      ...current,
      goal: snapshot.goal,
      entriesByDate: {
        ...current.entriesByDate,
        [date]: snapshot.entries,
      },
      demoDate: null,
    }));
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setServerLoading(true);
    getDay(selectedDate)
      .then((snapshot) => {
        if (!active) return;
        setData((current) => ({
          ...current,
          goal: snapshot.goal,
          entriesByDate: {
            ...current.entriesByDate,
            [selectedDate]: snapshot.entries,
          },
          demoDate: null,
        }));
      })
      .catch((error: unknown) => {
        if (active) {
          setStorageError(
            error instanceof Error
              ? `Не удалось загрузить дневник из базы данных: ${error.message}`
              : "Не удалось загрузить дневник из базы данных.",
          );
        }
      })
      .finally(() => {
        if (active) setServerLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDate, user]);

  useEffect(() => {
    if (user) return;
    if (savedState.current === data) return;
    savedState.current = data;
    try {
      saveTrackerState(window.localStorage, data);
      setStorageError(null);
    } catch {
      setStorageError(
        "Не получилось сохранить изменения в этом браузере. Проверь, что хранилище доступно.",
      );
    }
  }, [data, user]);

  const entries = data.entriesByDate[selectedDate] ?? [];
  const totals = sumNutrition(entries);
  const remaining = data.goal - totals.calories;
  const isToday = selectedDate === today;

  async function saveEntry(entry: FoodEntry) {
    if (user) {
      const editing = modal?.kind === "edit";
      if (editing) {
        await updateEntry(selectedDate, entry);
      } else {
        await addEntry(selectedDate, entry);
      }
      await refreshDay(selectedDate);
      setStorageError(null);
      setModal(null);
      return;
    }

    setData((current) => {
      const currentEntries = current.entriesByDate[selectedDate] ?? [];
      const existingIndex = currentEntries.findIndex(
        (item) => item.id === entry.id,
      );
      const nextEntries =
        existingIndex === -1
          ? [...currentEntries, entry]
          : currentEntries.map((item) =>
              item.id === entry.id ? entry : item,
            );

      return {
        ...current,
        entriesByDate: {
          ...current.entriesByDate,
          [selectedDate]: nextEntries,
        },
        demoDate:
          current.demoDate === selectedDate ? null : current.demoDate,
      };
    });
    setModal(null);
  }

  async function deleteEntry(entry: FoodEntry) {
    if (!window.confirm(`Удалить «${entry.name}» из дневника?`)) return;
    if (user) {
      try {
        await removeEntry(entry.id);
        await refreshDay(selectedDate);
        setStorageError(null);
      } catch (error) {
        setStorageError(
          error instanceof Error
            ? `Не удалось удалить запись: ${error.message}`
            : "Не удалось удалить запись.",
        );
      }
      return;
    }

    setData((current) => ({
      ...current,
      entriesByDate: {
        ...current.entriesByDate,
        [selectedDate]: (current.entriesByDate[selectedDate] ?? []).filter(
          (item) => item.id !== entry.id,
        ),
      },
      demoDate: current.demoDate === selectedDate ? null : current.demoDate,
    }));
  }

  async function saveGoal(goal: number) {
    if (user) {
      await setDailyGoal(selectedDate, goal);
      await refreshDay(selectedDate);
      setStorageError(null);
      setModal(null);
      return;
    }

    setData((current) => ({ ...current, goal }));
    setModal(null);
  }

  async function handleAuthenticated(result: AuthResult) {
    if (result.created) {
      try {
        await importLocalTracker(data);
      } catch {
        setStorageError(
          "Аккаунт создан, но локальный дневник не удалось импортировать. Данные в этом браузере сохранены.",
        );
      }
    }

    setSelectedDate(today);
    const emptyState: TrackerState = {
      version: 1,
      goal: 2000,
      entriesByDate: {},
      demoDate: null,
    };
    savedState.current = emptyState;
    setData(emptyState);
    setUser(result.user);
    setModal(null);
  }

  async function handleLogout() {
    try {
      await logoutAccount();
      const localState = loadTrackerState(window.localStorage, today);
      savedState.current = localState;
      setData(localState);
      setSelectedDate(today);
      setUser(null);
      setStorageError(null);
    } catch (error) {
      setStorageError(
        error instanceof Error
          ? `Не удалось выйти из облачного аккаунта: ${error.message}`
          : "Не удалось выйти из облачного аккаунта.",
      );
    }
  }

  function changeDate(days: number) {
    setSelectedDate((current) => shiftDate(current, days));
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Емко — на главную">
          <span className="brand-mark">
            <Leaf size={19} strokeWidth={2.2} />
          </span>
          <span className="brand-name">ёмко</span>
          <span className="brand-divider" aria-hidden="true" />
          <span className="brand-caption">дневник питания</span>
        </a>
        <div className="topbar-right">
          {user ? (
            <>
              <span className="privacy-note cloud-note">
                <Cloud size={15} />
                Сохранено на сервере
              </span>
              <span className="account-email">{user.email}</span>
              <button
                type="button"
                className="account-button"
                onClick={handleLogout}
              >
                <LogOut size={15} />
                Выйти
              </button>
            </>
          ) : (
            <>
              <span className="privacy-note">
                <span className="privacy-dot" />
                Локальный дневник
              </span>
              <button
                type="button"
                className="account-button"
                onClick={() => setModal({ kind: "auth" })}
              >
                <LogIn size={15} />
                Аккаунт
              </button>
            </>
          )}
          <button
            type="button"
            className="account-button catalog-open-button"
            aria-label="Открыть каталог продуктов"
            onClick={() => setModal({ kind: "catalog" })}
          >
            <Search size={15} />
            <span>Каталог</span>
          </button>
          <button
            className="help-button"
            type="button"
            onClick={() =>
              window.alert(
                "Ёмко помогает вести дневник питания. Значения калорий и макронутриентов ориентировочные и не заменяют медицинскую консультацию.",
              )
            }
            aria-label="О приложении"
          >
            <CircleHelp size={18} />
          </button>
        </div>
      </header>

      <main className="page">
        <section className="page-heading" aria-labelledby="page-title">
          <div>
            <div className="eyebrow">
              <span className="eyebrow-line" />
              ТВОЙ ПРОСТОЙ ДНЕВНИК
            </div>
            <h1 id="page-title">Ешь с удовольствием.</h1>
            <p className="page-subtitle">
              Записывай, что ел, и наблюдай за балансом дня.
            </p>
          </div>
          <div className="date-picker">
            <button
              className="icon-button date-arrow"
              type="button"
              onClick={() => changeDate(-1)}
              aria-label="Предыдущий день"
            >
              <ArrowLeft size={17} />
            </button>
            <label className="date-control">
              <CalendarDays size={17} aria-hidden="true" />
              <span className="date-label">{formatDate(selectedDate)}</span>
              <ChevronDown size={14} className="date-chevron" aria-hidden="true" />
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => {
                  if (event.target.value) setSelectedDate(event.target.value);
                }}
                aria-label="Выбрать дату дневника"
              />
            </label>
            <button
              className="icon-button date-arrow"
              type="button"
              onClick={() => changeDate(1)}
              aria-label="Следующий день"
            >
              <ArrowRight size={17} />
            </button>
            {!isToday && (
              <button
                className="today-button"
                type="button"
                onClick={() => setSelectedDate(today)}
              >
                Сегодня
              </button>
            )}
          </div>
        </section>

        {storageError && (
          <div className="storage-alert" role="alert">
            <span>{storageError}</span>
            <button
              type="button"
              onClick={() => setStorageError(null)}
              aria-label="Закрыть сообщение"
            >
              <X size={17} />
            </button>
          </div>
        )}
        {serverLoading && (
          <div className="sync-status" role="status">
            <Cloud size={14} />
            Загружаем дневник с сервера…
          </div>
        )}

        <div className="dashboard-grid">
          <div className="main-column">
            <section className="calorie-card" aria-labelledby="calorie-title">
              <div className="calorie-card-top">
                <div className="calorie-card-kicker">
                  <span className="calorie-icon">
                    <Flame size={16} />
                  </span>
                  КАЛОРИИ ЗА ДЕНЬ
                </div>
                {data.demoDate === selectedDate && (
                  <span className="demo-badge">
                    <Sparkles size={13} />
                    Пример
                  </span>
                )}
              </div>
              <div className="calorie-card-content">
                <div
                  className="calorie-ring"
                  style={
                    {
                      "--progress": `${progressPercent(totals.calories, data.goal)}%`,
                    } as CSSProperties
                  }
                  role="img"
                  aria-label={`Съедено ${formatNumber(totals.calories)} из ${formatNumber(data.goal)} килокалорий`}
                >
                  <div className="calorie-ring-inner">
                    <span className="ring-caption">ОСТАЛОСЬ</span>
                    <strong className="ring-value">
                      {formatNumber(Math.max(remaining, 0))}
                    </strong>
                    <span className="ring-unit">ккал</span>
                  </div>
                </div>
                <div className="calorie-summary">
                  <h2 id="calorie-title">
                    {remaining > 0
                      ? "Хороший ритм"
                      : remaining === 0
                        ? "Цель достигнута"
                        : "План на день"}
                  </h2>
                  <p className="calorie-summary-copy">
                    {remaining > 0
                      ? "Ты уже записал"
                      : remaining === 0
                        ? "Сегодня ты записал"
                        : "Записано за день"}
                  </p>
                  <div className="calorie-total">
                    <strong>{formatNumber(totals.calories)}</strong>
                    <span>ккал</span>
                  </div>
                  <div
                    className="calorie-progress"
                    role="progressbar"
                    aria-label="Прогресс по калориям"
                    aria-valuemin={0}
                    aria-valuemax={data.goal}
                    aria-valuenow={Math.min(totals.calories, data.goal)}
                  >
                    <span
                      style={{
                        transform: `scaleX(${progressPercent(totals.calories, data.goal) / 100})`,
                      }}
                    />
                  </div>
                  <div className="goal-row">
                    <span>Цель: {formatNumber(data.goal)} ккал</span>
                    <button
                      type="button"
                      className="text-button goal-edit"
                      onClick={() => setModal({ kind: "goal" })}
                    >
                      <Pencil size={13} />
                      Изменить
                    </button>
                  </div>
                </div>
              </div>
              <div className="calorie-card-bottom">
                <span>Без гонки за цифрами — просто наблюдай.</span>
                <span className="bottom-sparkle" aria-hidden="true">
                  ✳
                </span>
              </div>
            </section>

            <section className="diary-section" aria-labelledby="diary-title">
              <div className="section-heading">
                <div>
                  <div className="eyebrow section-eyebrow">
                    <span className="eyebrow-line" />
                    ЗАПИСИ ЗА ДЕНЬ
                  </div>
                  <h2 id="diary-title">Дневник</h2>
                </div>
                <button
                  type="button"
                  className="primary-button add-food-button"
                  onClick={() => setModal({ kind: "add", meal: "breakfast" })}
                >
                  <Plus size={17} strokeWidth={2.4} />
                  Добавить еду
                </button>
              </div>

              {entries.length === 0 && (
                <div className="empty-state">
                  <span className="empty-icon">
                    <Leaf size={20} />
                  </span>
                  <div>
                    <h3>Пока пусто — и это нормально</h3>
                    <p>
                      Добавь первый продукт, когда захочешь. Начать можно с
                      любого приёма пищи.
                    </p>
                  </div>
                </div>
              )}

              <div className="meal-list">
                {MEALS.map((meal) => {
                  const mealEntries = entries.filter(
                    (entry) => entry.meal === meal.id,
                  );
                  const mealCalories = mealEntries.reduce(
                    (total, entry) => total + entry.calories,
                    0,
                  );

                  return (
                    <section
                      className={`meal-card${mealEntries.length === 0 ? " meal-card-empty" : ""}`}
                      key={meal.id}
                      aria-labelledby={`meal-${meal.id}`}
                    >
                      <div className="meal-header">
                        <div className="meal-title-wrap">
                          <span className={`meal-dot meal-dot-${meal.id}`} />
                          <div>
                            <h3 id={`meal-${meal.id}`}>{meal.label}</h3>
                            <span className="meal-time">{meal.time}</span>
                          </div>
                          {mealEntries.length > 0 && (
                            <span className="meal-count">
                              {mealEntries.length}
                            </span>
                          )}
                        </div>
                        <div className="meal-header-right">
                          {mealEntries.length > 0 && (
                            <span className="meal-calories">
                              {formatNumber(mealCalories)}{" "}
                              <small>ккал</small>
                            </span>
                          )}
                          <button
                            type="button"
                            className="meal-add"
                            onClick={() =>
                              setModal({ kind: "add", meal: meal.id })
                            }
                            aria-label={`Добавить еду: ${meal.label.toLowerCase()}`}
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>
                      {mealEntries.length > 0 ? (
                        <ul className="food-list">
                          {mealEntries.map((entry) => (
                            <li className="food-row" key={entry.id}>
                              <div className="food-copy">
                                <span className="food-name">{entry.name}</span>
                                <span className="food-details">
                                  {formatNumber(entry.portion)} г
                                  <span aria-hidden="true"> · </span>
                                  Б {formatNumber(entry.protein)}
                                  <span aria-hidden="true"> · </span>
                                  Ж {formatNumber(entry.fat)}
                                  <span aria-hidden="true"> · </span>
                                  У {formatNumber(entry.carbs)} г
                                </span>
                              </div>
                              <div className="food-row-actions">
                                <span className="food-calories">
                                  {formatNumber(entry.calories)}{" "}
                                  <small>ккал</small>
                                </span>
                                <button
                                  type="button"
                                  className="row-action"
                                  onClick={() =>
                                    setModal({
                                      kind: "edit",
                                      meal: entry.meal,
                                      entry,
                                    })
                                  }
                                  aria-label={`Изменить ${entry.name}`}
                                >
                                  <Pencil size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="row-action delete-action"
                                  onClick={() => deleteEntry(entry)}
                                  aria-label={`Удалить ${entry.name}`}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <button
                          type="button"
                          className="meal-empty-link"
                          onClick={() =>
                            setModal({ kind: "add", meal: meal.id })
                          }
                        >
                          Добавить запись
                          <Plus size={14} />
                        </button>
                      )}
                    </section>
                  );
                })}
              </div>
            </section>
          </div>

          <aside className="side-column" aria-label="Баланс питания">
            <section className="nutrition-card" aria-labelledby="nutrition-title">
              <div className="side-card-heading">
                <div>
                  <div className="eyebrow section-eyebrow">
                    <span className="eyebrow-line" />
                    БАЛАНС ДНЯ
                  </div>
                  <h2 id="nutrition-title">Макронутриенты</h2>
                </div>
                <span className="balance-icon">
                  <Sparkles size={16} />
                </span>
              </div>
              <p className="nutrition-intro">
                Ориентировочно, чтобы видеть общую картину.
              </p>
              <div className="nutrient-list">
                <NutrientProgress
                  label="Белки"
                  abbreviation="Б"
                  value={totals.protein}
                  goal={NUTRIENT_GOALS.protein}
                  color="mint"
                />
                <NutrientProgress
                  label="Углеводы"
                  abbreviation="У"
                  value={totals.carbs}
                  goal={NUTRIENT_GOALS.carbs}
                  color="yellow"
                />
                <NutrientProgress
                  label="Жиры"
                  abbreviation="Ж"
                  value={totals.fat}
                  goal={NUTRIENT_GOALS.fat}
                  color="coral"
                />
              </div>
              <div className="nutrition-note">
                <CircleHelp size={15} />
                <span>
                  Значения примерные и могут отличаться от упаковки и способа
                  приготовления.
                </span>
              </div>
            </section>

            <section className="nudge-card">
              <div className="nudge-sun" aria-hidden="true">
                ✳
              </div>
              <div className="nudge-label">МАЛЕНЬКОЕ НАПОМИНАНИЕ</div>
              <h2>Питание — это не только цифры.</h2>
              <p>
                Этот дневник для наблюдений, не для строгих правил. Заполняй
                его в своём темпе.
              </p>
              <span className="nudge-decoration" aria-hidden="true">
                :)
              </span>
            </section>

            <div className="side-footer">
              <span className="footer-leaf">
                <Leaf size={15} />
              </span>
              <p>
                Не медицинский инструмент.
                <br />
                Береги себя и свой баланс.
              </p>
            </div>
          </aside>
        </div>

        <footer className="page-footer">
          <span>Ёмко · личный дневник питания</span>
          <span>
            {user
              ? "Дневник хранится в серверном аккаунте"
              : "Данные хранятся локально на этом устройстве"}
          </span>
        </footer>
      </main>

      {modal?.kind === "add" && (
        <FoodDialog
          meal={modal.meal}
          initialFood={modal.initialFood}
          showCatalog={Boolean(user)}
          onClose={() => setModal(null)}
          onSave={saveEntry}
        />
      )}
      {modal?.kind === "edit" && (
        <FoodDialog
          entry={modal.entry}
          meal={modal.meal}
          showCatalog={Boolean(user)}
          onClose={() => setModal(null)}
          onSave={saveEntry}
        />
      )}
      {modal?.kind === "goal" && (
        <GoalDialog
          goal={data.goal}
          onClose={() => setModal(null)}
          onSave={saveGoal}
        />
      )}
      {modal?.kind === "auth" && (
        <AuthDialog
          onClose={() => setModal(null)}
          onAuthenticated={handleAuthenticated}
        />
      )}
      {modal?.kind === "catalog" && (
        <FoodCatalogDialog
          onClose={() => setModal(null)}
          onSelectFood={(food) =>
            setModal({ kind: "add", meal: "breakfast", initialFood: food })
          }
        />
      )}
    </div>
  );
}

function NutrientProgress({
  label,
  abbreviation,
  value,
  goal,
  color,
}: {
  label: string;
  abbreviation: string;
  value: number;
  goal: number;
  color: string;
}) {
  return (
    <div className={`nutrient nutrient-${color}`}>
      <div className="nutrient-heading">
        <span className="nutrient-name-wrap">
          <span className="nutrient-letter">{abbreviation}</span>
          <span className="nutrient-name">{label}</span>
        </span>
        <span className="nutrient-amount">
          <strong>{formatNumber(value)}</strong>
          <span> / {goal} г</span>
        </span>
      </div>
      <div
        className="nutrient-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(value, goal)}
      >
        <span
          style={{ transform: `scaleX(${progressPercent(value, goal) / 100})` }}
        />
      </div>
    </div>
  );
}

function FoodCatalogDialog({
  onClose,
  onSelectFood,
}: {
  onClose: () => void;
  onSelectFood: (food: FoodCatalogItem) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [catalog, setCatalog] = useState<FoodCatalogPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    const timer = window.setTimeout(() => {
      getFoodCatalog(
        { q: query.trim(), category, page, pageSize: 24 },
        controller.signal,
      )
        .then(setCatalog)
        .catch((requestError: unknown) => {
          if (controller.signal.aborted) return;
          setCatalog(null);
          setError(
            requestError instanceof Error
              ? `Не удалось загрузить каталог: ${requestError.message}`
              : "Не удалось загрузить каталог.",
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 160);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [category, page, query]);

  return (
    <dialog
      className="app-dialog catalog-dialog"
      ref={dialogRef}
      aria-labelledby="catalog-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <h2 id="catalog-dialog-title">Каталог продуктов</h2>
          <p className="catalog-dialog-copy">
            USDA FoodData Central · пищевые значения на 100 г
          </p>
        </div>
        <button
          type="button"
          className="dialog-close"
          onClick={onClose}
          aria-label="Закрыть каталог"
        >
          <X size={19} />
        </button>
      </div>

      <div className="catalog-toolbar">
        <label className="catalog-search">
          <Search size={16} aria-hidden="true" />
          <input
            autoFocus
            aria-label="Поиск по названию"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Например, apple, chicken, rice"
          />
        </label>
        <label className="catalog-category">
          <span>Категория</span>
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
        </label>
      </div>

      <div className="catalog-results-summary" aria-live="polite">
        <span>
          {catalog
            ? `${formatNumber(catalog.total)} позиций`
            : "Загружаем базу продуктов…"}
        </span>
        {loading && <span className="catalog-loading">Обновляем список…</span>}
      </div>

      {error ? (
        <p className="catalog-state catalog-state-error" role="alert">
          {error}
        </p>
      ) : loading && !catalog ? (
        <div className="catalog-skeleton" aria-label="Загрузка каталога">
          {Array.from({ length: 5 }, (_, index) => (
            <span key={index} />
          ))}
        </div>
      ) : catalog && catalog.foods.length > 0 ? (
        <div className="catalog-list">
          {catalog.foods.map((food) => (
            <button
              type="button"
              className="catalog-browser-item"
              key={food.id}
              onClick={() => onSelectFood(food)}
            >
              <span className="catalog-product-main">
                <strong>{food.name}</strong>
                <small>
                  {food.category} · {food.source.startsWith("USDA") ? "USDA" : "Ёмко"}
                </small>
              </span>
              <span className="catalog-nutrition">
                <strong>{formatNumber(food.calories)} ккал</strong>
                <small>
                  Б {formatNumber(food.protein)} · У {formatNumber(food.carbs)} · Ж{" "}
                  {formatNumber(food.fat)}
                </small>
              </span>
              <span className="catalog-add-label">
                <Plus size={14} />
                Добавить
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="catalog-state">
          {loading
            ? "Обновляем список продуктов…"
            : "Ничего не найдено. Измени запрос или выбери другую категорию."}
        </p>
      )}

      {catalog && catalog.totalPages > 1 && (
        <div className="catalog-pagination">
          <span>
            Страница {catalog.page} из {catalog.totalPages}
          </span>
          <div>
            <button
              type="button"
              className="secondary-button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => current - 1)}
            >
              Назад
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={page >= catalog.totalPages || loading}
              onClick={() => setPage((current) => current + 1)}
            >
              Дальше
            </button>
          </div>
        </div>
      )}

      <p className="catalog-source-note">
        Названия сохранены на языке источника. Значения справочные — сверяй их с
        упаковкой продукта.
      </p>
    </dialog>
  );
}

function FoodDialog({
  entry,
  initialFood,
  meal,
  showCatalog,
  onClose,
  onSave,
}: {
  entry?: FoodEntry;
  initialFood?: FoodCatalogItem;
  meal: MealId;
  showCatalog: boolean;
  onClose: () => void;
  onSave: (entry: FoodEntry) => void | Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(entry?.name ?? initialFood?.name ?? "");
  const [portion, setPortion] = useState(
    entry?.portion.toString() ?? initialFood?.portion.toString() ?? "",
  );
  const [calories, setCalories] = useState(
    entry?.calories.toString() ?? initialFood?.calories.toString() ?? "",
  );
  const [protein, setProtein] = useState(
    entry?.protein.toString() ?? initialFood?.protein.toString() ?? "",
  );
  const [carbs, setCarbs] = useState(
    entry?.carbs.toString() ?? initialFood?.carbs.toString() ?? "",
  );
  const [fat, setFat] = useState(
    entry?.fat.toString() ?? initialFood?.fat.toString() ?? "",
  );
  const [selectedMeal, setSelectedMeal] = useState(entry?.meal ?? meal);
  const [catalogFoods, setCatalogFoods] = useState<
    FoodCatalogItem[]
  >([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const isEditing = Boolean(entry);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const query = name.trim();
    if (!showCatalog || query.length < 2) {
      setCatalogFoods([]);
      setCatalogLoading(false);
      setCatalogError(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setCatalogLoading(true);
      searchFoods(query, controller.signal)
        .then((result) => {
          setCatalogFoods(result.foods);
          setCatalogError(null);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setCatalogFoods([]);
          setCatalogError(
            error instanceof Error
              ? `Каталог недоступен: ${error.message}`
              : "Каталог недоступен.",
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setCatalogLoading(false);
        });
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [name, showCatalog]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    try {
      await onSave({
        id: entry?.id ?? window.crypto.randomUUID(),
        name: name.trim(),
        portion: Number(portion),
        calories: Number(calories),
        protein: Number(protein || 0),
        carbs: Number(carbs || 0),
        fat: Number(fat || 0),
        meal: selectedMeal,
      });
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Не удалось сохранить запись.",
      );
    }
  }

  function selectFood(food: FoodCatalogItem) {
    setName(food.name);
    setPortion(food.portion.toString());
    setCalories(food.calories.toString());
    setProtein(food.protein.toString());
    setCarbs(food.carbs.toString());
    setFat(food.fat.toString());
    setCatalogFoods([]);
  }

  return (
    <dialog
      className="app-dialog"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <span className="dialog-eyebrow">
            {isEditing ? "ИЗМЕНИ ЗАПИСЬ" : "ДОБАВЬ В ДНЕВНИК"}
          </span>
          <h2>{isEditing ? "Редактировать еду" : "Новая запись"}</h2>
        </div>
        <button
          type="button"
          className="dialog-close"
          onClick={onClose}
          aria-label="Закрыть"
        >
          <X size={19} />
        </button>
      </div>
      <form className="food-form" onSubmit={submit}>
        <label className="form-field">
          <span>Что ты ел?</span>
          <input
            autoFocus
            required
            maxLength={70}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Например, гречка с овощами"
          />
        </label>
        {showCatalog && name.trim().length >= 2 && (
          <div className="catalog-results" aria-label="Результаты поиска продуктов">
            <div className="catalog-results-label">
              <Search size={13} />
              Подсказки из каталога
            </div>
            {catalogError ? (
              <p className="catalog-message" role="status">
                {catalogError}
              </p>
            ) : catalogLoading ? (
              <p className="catalog-message" role="status">
                Ищем в каталоге…
              </p>
            ) : catalogFoods.length > 0 ? (
              catalogFoods.map((food) => (
                <button
                  type="button"
                  className="catalog-result"
                  key={food.id}
                  onClick={() => selectFood(food)}
                >
                  <span>
                    <strong>{food.name}</strong>
                    <small>{food.category} · на 100 г</small>
                  </span>
                  <span className="catalog-kcal">
                    {formatNumber(food.calories)} ккал
                  </span>
                </button>
              ))
            ) : (
              <p className="catalog-message">
                Совпадений нет — продолжай вводить продукт вручную.
              </p>
            )}
          </div>
        )}
        <div className="form-grid two-columns">
          <label className="form-field">
            <span>Порция, г</span>
            <input
              required
              type="number"
              min="1"
              max="10000"
              step="1"
              value={portion}
              onChange={(event) => setPortion(event.target.value)}
              placeholder="150"
            />
          </label>
          <label className="form-field">
            <span>Калории, ккал</span>
            <input
              required
              type="number"
              min="0"
              max="10000"
              step="1"
              value={calories}
              onChange={(event) => setCalories(event.target.value)}
              placeholder="240"
            />
          </label>
        </div>
        <fieldset className="macro-fieldset">
          <legend>Макронутриенты <span>необязательно</span></legend>
          <div className="form-grid three-columns">
            <label className="form-field">
              <span>Белки, г</span>
              <input
                type="number"
                min="0"
                max="1000"
                step="0.1"
                value={protein}
                onChange={(event) => setProtein(event.target.value)}
                placeholder="0"
              />
            </label>
            <label className="form-field">
              <span>Углеводы, г</span>
              <input
                type="number"
                min="0"
                max="1000"
                step="0.1"
                value={carbs}
                onChange={(event) => setCarbs(event.target.value)}
                placeholder="0"
              />
            </label>
            <label className="form-field">
              <span>Жиры, г</span>
              <input
                type="number"
                min="0"
                max="1000"
                step="0.1"
                value={fat}
                onChange={(event) => setFat(event.target.value)}
                placeholder="0"
              />
            </label>
          </div>
        </fieldset>
        <label className="form-field">
          <span>Приём пищи</span>
          <select
            value={selectedMeal}
            onChange={(event) => setSelectedMeal(event.target.value as MealId)}
          >
            {MEALS.map((option) => (
              <option value={option.id} key={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {formError && (
          <p className="dialog-error" role="alert">
            {formError}
          </p>
        )}
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose}>
            Отмена
          </button>
          <button className="primary-button" type="submit">
            <Check size={16} />
            {isEditing ? "Сохранить" : "Добавить запись"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function GoalDialog({
  goal,
  onClose,
  onSave,
}: {
  goal: number;
  onClose: () => void;
  onSave: (goal: number) => void | Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(goal.toString());
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      className="app-dialog goal-dialog"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <span className="dialog-eyebrow">ТВОЙ ОРИЕНТИР</span>
          <h2>Цель на день</h2>
        </div>
        <button
          type="button"
          className="dialog-close"
          onClick={onClose}
          aria-label="Закрыть"
        >
          <X size={19} />
        </button>
      </div>
      <form
        className="food-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setFormError(null);
          try {
            await onSave(Number(value));
          } catch (error) {
            setFormError(
              error instanceof Error
                ? error.message
                : "Не удалось сохранить цель.",
            );
          }
        }}
      >
        <p className="goal-dialog-copy">
          Укажи свою цель в калориях. Её можно поменять в любой момент.
        </p>
        <label className="form-field">
          <span>Калории в день</span>
          <input
            autoFocus
            required
            type="number"
            min="1"
            max="10000"
            step="1"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
        {formError && (
          <p className="dialog-error" role="alert">
            {formError}
          </p>
        )}
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose}>
            Отмена
          </button>
          <button className="primary-button" type="submit">
            <Check size={16} />
            Сохранить цель
          </button>
        </div>
      </form>
    </dialog>
  );
}

function AuthDialog({
  onClose,
  onAuthenticated,
}: {
  onClose: () => void;
  onAuthenticated: (result: AuthResult) => Promise<void>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result =
        mode === "register"
          ? await registerAccount(email, password)
          : await loginAccount(email, password);
      await onAuthenticated(result);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Не удалось войти. Попробуй ещё раз.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      className="app-dialog auth-dialog"
      ref={dialogRef}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="dialog-heading">
        <div>
          <span className="dialog-eyebrow">ДНЕВНИК ВСЕГДА С ТОБОЙ</span>
          <h2>{mode === "register" ? "Создать аккаунт" : "С возвращением"}</h2>
        </div>
        <button
          type="button"
          className="dialog-close"
          onClick={onClose}
          aria-label="Закрыть"
        >
          <X size={19} />
        </button>
      </div>
      <div className="auth-tabs" role="group" aria-label="Действие с аккаунтом">
        <button
          type="button"
          className={mode === "register" ? "auth-tab active" : "auth-tab"}
          aria-pressed={mode === "register"}
          onClick={() => {
            setMode("register");
            setError(null);
          }}
        >
          Регистрация
        </button>
        <button
          type="button"
          className={mode === "login" ? "auth-tab active" : "auth-tab"}
          aria-pressed={mode === "login"}
          onClick={() => {
            setMode("login");
            setError(null);
          }}
        >
          Войти
        </button>
      </div>
      <form className="food-form" onSubmit={submit}>
        <label className="form-field">
          <span>Электронная почта</span>
          <input
            autoFocus
            required
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
          />
        </label>
        <label className="form-field">
          <span>Пароль</span>
          <input
            required
            type="password"
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            minLength={mode === "register" ? 10 : 1}
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder={
              mode === "register" ? "Не менее 10 символов" : "Твой пароль"
            }
          />
        </label>
        {error && (
          <p className="dialog-error" role="alert">
            {error}
          </p>
        )}
        <p className="auth-note">
          Записи привязаны к аккаунту на этом сервере. Пароль хранится только
          в виде криптографического хеша.
        </p>
        <div className="dialog-actions">
          <button className="secondary-button" type="button" onClick={onClose}>
            Пока не сейчас
          </button>
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? (
              "Подключаем…"
            ) : (
              <>
                <Cloud size={16} />
                {mode === "register" ? "Создать аккаунт" : "Войти"}
              </>
            )}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default App;
