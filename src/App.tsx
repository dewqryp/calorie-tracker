import {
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
  ChevronDown,
  CircleHelp,
  Flame,
  Leaf,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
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
  | { kind: "add"; meal: MealId }
  | { kind: "edit"; meal: MealId; entry: FoodEntry }
  | { kind: "goal" }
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
  const savedState = useRef(data);

  useEffect(() => {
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
  }, [data]);

  const entries = data.entriesByDate[selectedDate] ?? [];
  const totals = sumNutrition(entries);
  const remaining = data.goal - totals.calories;
  const isToday = selectedDate === today;

  function saveEntry(entry: FoodEntry) {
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

  function deleteEntry(entry: FoodEntry) {
    if (!window.confirm(`Удалить «${entry.name}» из дневника?`)) return;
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

  function saveGoal(goal: number) {
    setData((current) => ({ ...current, goal }));
    setModal(null);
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
          <span className="privacy-note">
            <span className="privacy-dot" />
            Всё хранится только у тебя
          </span>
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
          <span>Данные хранятся локально на этом устройстве</span>
        </footer>
      </main>

      {modal?.kind === "add" && (
        <FoodDialog
          meal={modal.meal}
          onClose={() => setModal(null)}
          onSave={saveEntry}
        />
      )}
      {modal?.kind === "edit" && (
        <FoodDialog
          entry={modal.entry}
          meal={modal.meal}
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

function FoodDialog({
  entry,
  meal,
  onClose,
  onSave,
}: {
  entry?: FoodEntry;
  meal: MealId;
  onClose: () => void;
  onSave: (entry: FoodEntry) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState(entry?.name ?? "");
  const [portion, setPortion] = useState(entry?.portion.toString() ?? "");
  const [calories, setCalories] = useState(entry?.calories.toString() ?? "");
  const [protein, setProtein] = useState(entry?.protein.toString() ?? "");
  const [carbs, setCarbs] = useState(entry?.carbs.toString() ?? "");
  const [fat, setFat] = useState(entry?.fat.toString() ?? "");
  const [selectedMeal, setSelectedMeal] = useState(entry?.meal ?? meal);
  const isEditing = Boolean(entry);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave({
      id: entry?.id ?? window.crypto.randomUUID(),
      name: name.trim(),
      portion: Number(portion),
      calories: Number(calories),
      protein: Number(protein || 0),
      carbs: Number(carbs || 0),
      fat: Number(fat || 0),
      meal: selectedMeal,
    });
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
  onSave: (goal: number) => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(goal.toString());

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
        onSubmit={(event) => {
          event.preventDefault();
          onSave(Number(value));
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

export default App;
