'use client';
import { useEffect, useMemo, useState } from 'react';
import { nutritionDayKey } from '@fitcrew/domain';
import { LoadingStatus } from '../../../loading-ui';
import { MealForm } from './meal-form';
import type { NutritionCalendarDay, NutritionDaySummary } from '@fitcrew/db';

type Props = { tenantId: string; clientId: string; initial: NutritionDaySummary; loadError?: boolean };

export function NutritionPanel({ tenantId, clientId, initial, loadError = false }: Props) {
  const [summary, setSummary] = useState(initial);
  const [history, setHistory] = useState<NutritionCalendarDay[]>([]);
  const [historyPending, setHistoryPending] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const [historyView, setHistoryView] = useState<'week' | 'calendar'>('week');
  const [calendarMonth, setCalendarMonth] = useState(initial.date.slice(0, 7));
  const [calendarDays, setCalendarDays] = useState<NutritionCalendarDay[]>([]);
  const [calendarPending, setCalendarPending] = useState(false);
  const [calendarError, setCalendarError] = useState(false);
  const [dayError, setDayError] = useState('');
  const [dayPending, setDayPending] = useState(false);
  const [mealSaving, setMealSaving] = useState(false);
  const pending = dayPending || mealSaving;
  const meals = useMemo(() => ['breakfast', 'lunch', 'dinner', 'snack'] as const, []);

  // History is a stable recent-week reference, not a moving window around an old day.
  const dates = useMemo(() => recentDates(nutritionDayKey()), []);

  // Next.js preserves this client component across search-param navigation.
  // Reset all client-scoped state before loading the newly selected client's data.
  useEffect(() => {
    setSummary(initial);
    setHistory([]);
    setCalendarDays([]);
    setCalendarMonth(initial.date.slice(0, 7));
    setDayError('');
  }, [clientId, initial]);

  async function loadDay(date: string) {
    if (pending || !date || date > nutritionDayKey()) return;
    setDayPending(true);
    setDayError('');
    try {
      const response = await fetch(`/api/clients/nutrition?tenantId=${tenantId}&clientId=${clientId}&date=${date}`, { signal: AbortSignal.timeout(12_000) });
      const next = (await response.json()) as NutritionDaySummary | { error?: string };
      if (!response.ok || !('entries' in next)) throw new Error();
      setSummary(next);
    } catch {
      setDayError('Could not load that day. Try again.');
    } finally {
      setDayPending(false);
    }
  }

  function syncDayAcrossHistory(next: NutritionDaySummary) {
    const day = { date: next.date, calories: next.totals.calories, count: next.entries.length };
    if (dates.includes(next.date)) {
      setHistory((current) => {
        const withoutDay = current.filter((item) => item.date !== day.date);
        return [...withoutDay, day].sort((a, b) => a.date.localeCompare(b.date));
      });
    }
    if (calendarMonth === next.date.slice(0, 7)) {
      setCalendarDays((current) => {
        const withoutDay = current.filter((item) => item.date !== day.date);
        return [...withoutDay, day].sort((a, b) => a.date.localeCompare(b.date));
      });
    }
  }

  useEffect(() => {
    let active = true;
    setHistoryPending(true);
    setHistoryError(false);
    fetch(`/api/clients/nutrition?tenantId=${tenantId}&clientId=${clientId}&from=${dates[dates.length - 1]}&to=${dates[0]}`, { signal: AbortSignal.timeout(12_000) })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return await response.json() as NutritionCalendarDay[];
      })
      .then((days) => {
        if (active) {
          setHistory(days);
          setHistoryPending(false);
        }
      })
      .catch(() => {
        if (active) {
          setHistory([]);
          setHistoryError(true);
          setHistoryPending(false);
        }
      });
    return () => {
      active = false;
    };
  }, [clientId, dates, tenantId]);

  useEffect(() => {
    if (historyView !== 'calendar') return;
    let active = true;
    setCalendarPending(true);
    setCalendarError(false);
    fetch(`/api/clients/nutrition?tenantId=${tenantId}&clientId=${clientId}&month=${calendarMonth}`, { signal: AbortSignal.timeout(12_000) })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        return await response.json() as NutritionCalendarDay[];
      })
      .then((days) => {
        if (active) {
          setCalendarDays(days);
          setCalendarPending(false);
        }
      })
      .catch(() => {
        if (active) {
          setCalendarDays([]);
          setCalendarError(true);
          setCalendarPending(false);
        }
      });
    return () => {
      active = false;
    };
  }, [calendarMonth, clientId, historyView, tenantId]);

  useEffect(() => {
    setCalendarMonth(summary.date.slice(0, 7));
  }, [summary.date]);

  async function refreshDay(date: string) {
    const response = await fetch(`/api/clients/nutrition?tenantId=${tenantId}&clientId=${clientId}&date=${date}`, { signal: AbortSignal.timeout(12_000) });
    const next = (await response.json()) as NutritionDaySummary | { error?: string };
    if (!response.ok || !('entries' in next)) throw new Error();
    setSummary(next);
    syncDayAcrossHistory(next);
  }

  const isToday = summary.date === nutritionDayKey();
  return (
    <div className="nutrition-panel">
      {loadError ? (
        <p className="nutrition-load-note" role="status">
          The journal opened, but existing entries could not be loaded yet. You can still start a new daily log.
        </p>
      ) : null}
      <section className="nutrition-day-card">
        <div className="nutrition-day-toolbar">
          <button
            className="date-step"
            type="button"
            aria-label="Previous day"
            disabled={pending}
            onClick={() => loadDay(shiftDate(summary.date, -1))}
          >
            ‹
          </button>
          <label className="nutrition-date-picker">
            <input
              aria-label="Choose date"
              type="date"
              value={summary.date}
              max={nutritionDayKey()}
              disabled={pending}
              onChange={(event) => loadDay(event.target.value)}
            />
          </label>
          <button
            className="date-step"
            type="button"
            aria-label="Next day"
            disabled={isToday || pending}
            onClick={() => loadDay(shiftDate(summary.date, 1))}
          >
            ›
          </button>
          {!isToday && (
            <button className="nutrition-today-button" type="button" disabled={pending} onClick={() => loadDay(nutritionDayKey())}>
              Today
            </button>
          )}
        </div>
        <LoadingStatus className="nutrition-history-hint">{dayPending ? 'Loading food log…' : null}</LoadingStatus>
        {dayError && <p className="form-error" role="status">{dayError}</p>}
        <div className="nutrition-summary" aria-busy={dayPending}>
          <div className="nutrition-calorie-total">
            <span>{isToday ? 'Today' : shortDate(summary.date)}</span>
            <strong>{summary.totals.calories}</strong>
            <small>kcal logged</small>
          </div>
          <div>
            <span>Protein</span>
            <strong>{summary.totals.proteinGrams}g</strong>
          </div>
          <div>
            <span>Carbs</span>
            <strong>{summary.totals.carbGrams}g</strong>
          </div>
          <div>
            <span>Fat</span>
            <strong>{summary.totals.fatGrams}g</strong>
          </div>
        </div>
      </section>
      <section className="nutrition-section">
        <div className="nutrition-section-heading">
          <div>
            <h3>Log food</h3>
          </div>
          <span className="nutrition-item-count">
            {summary.entries.length} {summary.entries.length === 1 ? 'item' : 'items'} logged
          </span>
        </div>
        <MealForm
          key={summary.date}
          tenantId={tenantId}
          clientId={clientId}
          date={summary.date}
          busy={pending}
          onSavingChange={setMealSaving}
          onSaved={refreshDay}
        />
      </section>
      <section className="nutrition-section">
        <div className="nutrition-section-heading">
          <div>
            <h3>{isToday ? 'Today’s log' : `${formatDate(summary.date)} log`}</h3>
          </div>
        </div>
        <div className="nutrition-meals">
          {meals.map((meal) => (
            <div key={meal}>
              <span>{meal}</span>
              <strong>{summary.byMeal[meal]?.calories ?? 0}</strong>
              <small>
                {summary.byMeal[meal]?.count ?? 0} {summary.byMeal[meal]?.count === 1 ? 'item' : 'items'}
              </small>
            </div>
          ))}
        </div>
        <div className="data-list nutrition-log">
          {summary.entries.length ? (
            summary.entries.map((entry) => (
              <article className="data-row nutrition-entry" key={entry.id}>
                <div>
                  <h3>{entry.foodName}</h3>
                  <p className="muted">
                    {entry.mealType} · {entry.source === 'open-food-facts' ? entry.quantityText : `${entry.servingGrams} g`}
                  </p>
                  <p className="muted">
                    P {entry.proteinGrams} g · C {entry.carbGrams} g · F {entry.fatGrams} g
                    {entry.source === 'open-food-facts' && entry.fiberGrams !== null ? ` · Fibre ${entry.fiberGrams} g` : ''}
                  </p>
                </div>
                <strong>
                  {entry.calories}
                  <small> kcal</small>
                </strong>
              </article>
            ))
          ) : (
            <p className="nutrition-empty">No meals logged for this day.</p>
          )}
        </div>
      </section>
      <section className="nutrition-section nutrition-history">
        <div className="nutrition-section-heading">
          <div>
            <h3>Calorie history</h3>
          </div>
          <div className="nutrition-history-actions">
            {!isToday ? (
              <button className="nutrition-today-button" type="button" onClick={() => loadDay(nutritionDayKey())}>
                Today
              </button>
            ) : null}
            <div className="nutrition-view-toggle" role="group" aria-label="History view">
              <button
                className={historyView === 'week' ? 'is-active' : ''}
                type="button"
                aria-pressed={historyView === 'week'}
                onClick={() => setHistoryView('week')}
              >
                7 days
              </button>
              <button
                className={historyView === 'calendar' ? 'is-active' : ''}
                type="button"
                aria-pressed={historyView === 'calendar'}
                onClick={() => setHistoryView('calendar')}
              >
                Calendar
              </button>
            </div>
          </div>
        </div>
        {historyView === 'week' ? (
          <>
            <LoadingStatus className="nutrition-history-hint">{historyPending ? 'Loading recent days…' : null}</LoadingStatus>
            {!historyPending && <p className="nutrition-history-hint" role="status">
              {historyError ? 'Couldn’t load recent totals. Select a day to view its log.' : 'Tap a day to review'}
            </p>}
            <div className="nutrition-history-list" aria-busy={historyPending}>
              {dates.map((date) => {
                const day = history.find((item) => item.date === date) ?? { date, calories: 0, count: 0 };
                return (
                  <button
                    className={`nutrition-history-day${day.date === summary.date ? ' is-selected' : ''}`}
                    key={day.date}
                    type="button"
                    disabled={pending}
                    aria-pressed={day.date === summary.date}
                    onClick={() => loadDay(day.date)}
                  >
                    <span>{day.date === nutritionDayKey() ? 'Today' : shortDate(day.date)}</span>
                    <strong>{historyPending || historyError ? '—' : day.calories}</strong>
                    <small>{historyPending || historyError ? 'kcal' : `kcal · ${day.count} ${day.count === 1 ? 'item' : 'items'}`}</small>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <NutritionCalendar
            month={calendarMonth}
            days={calendarDays}
            selectedDate={summary.date}
            pending={calendarPending}
            failed={calendarError}
            selectionBusy={pending}
            onMonthChange={setCalendarMonth}
            onSelect={loadDay}
          />
        )}
      </section>
    </div>
  );
}

function shiftDate(date: string, amount: number) {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + amount);
  return next.toISOString().slice(0, 10);
}
function recentDates(end: string) {
  return Array.from({ length: 7 }, (_, index) => shiftDate(end, -index));
}
function formatDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(`${date}T12:00:00`),
  );
}
function shortDate(date: string) {
  return new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(
    new Date(`${date}T12:00:00`),
  );
}

function NutritionCalendar({
  month,
  days,
  selectedDate,
  pending,
  failed,
  selectionBusy,
  onMonthChange,
  onSelect,
}: {
  month: string;
  days: NutritionCalendarDay[];
  selectedDate: string;
  pending: boolean;
  failed: boolean;
  selectionBusy: boolean;
  onMonthChange: (month: string) => void;
  onSelect: (date: string) => void;
}) {
  const first = new Date(`${month}-01T12:00:00`);
  const firstOffset = (first.getDay() + 6) % 7;
  const monthDays = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const byDate = new Map(days.map((day) => [day.date, day]));
  return (
    <div className="nutrition-calendar">
      <div className="nutrition-calendar-toolbar">
        <button
          className="date-step"
          type="button"
          aria-label="Previous month"
          onClick={() => onMonthChange(shiftMonth(month, -1))}
        >
          ‹
        </button>
        <strong>{new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(first)}</strong>
        <button
          className="date-step"
          type="button"
          aria-label="Next month"
          disabled={month >= nutritionDayKey().slice(0, 7)}
          onClick={() => onMonthChange(shiftMonth(month, 1))}
        >
          ›
        </button>
        <button className="nutrition-today-button" type="button" onClick={() => onMonthChange(nutritionDayKey().slice(0, 7))}>
          This month
        </button>
      </div>
      <div className="nutrition-calendar-weekdays">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="nutrition-calendar-grid" aria-busy={pending}>
        {Array.from({ length: firstOffset }, (_, index) => (
          <span className="nutrition-calendar-blank" key={`blank-${index}`} />
        ))}
        {Array.from({ length: monthDays }, (_, index) => {
          const day = index + 1;
          const date = `${month}-${String(day).padStart(2, '0')}`;
          const record = byDate.get(date);
          const isToday = date === nutritionDayKey();
          return (
            <button
              className={`nutrition-calendar-day${date === selectedDate ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
              key={date}
              type="button"
              disabled={selectionBusy || date > nutritionDayKey()}
              aria-pressed={date === selectedDate}
              onClick={() => onSelect(date)}
            >
              <span>{day}</span>
              {record ? (
                <strong>
                  {record.calories}
                  <small> kcal</small>
                </strong>
              ) : (
                <small>—</small>
              )}
            </button>
          );
        })}
      </div>
      <LoadingStatus className="nutrition-history-hint">{pending ? 'Loading calendar…' : null}</LoadingStatus>
      {!pending && <p className="nutrition-history-hint" role="status">
        {failed ? 'Couldn’t load calendar totals. Select a day to view its log.' : 'Tap a day to review its food log.'}
      </p>}
    </div>
  );
}

function shiftMonth(month: string, amount: number) {
  const date = new Date(`${month}-01T12:00:00`);
  date.setMonth(date.getMonth() + amount);
  return date.toISOString().slice(0, 7);
}
