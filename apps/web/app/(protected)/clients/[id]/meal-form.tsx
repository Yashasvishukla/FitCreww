'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

type Props = {
  tenantId: string;
  clientId: string;
  date: string;
  busy?: boolean;
  onSavingChange?: (saving: boolean) => void;
  onSaved?: (date: string) => Promise<void>;
};

export function MealForm({ tenantId, clientId, date, busy, onSavingChange, onSaved }: Props) {
  const [message, setMessage] = useState<{ text: string; kind: 'success' | 'error' } | null>(null);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const isToday = date === new Date().toISOString().slice(0, 10);

  useEffect(() => setMessage(null), [date]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || submitting.current) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const calories = optionalNumber(data.get('calories'));
    if (calories === undefined && ['proteinGrams', 'carbGrams', 'fatGrams'].some((key) => data.get(key))) {
      setMessage({ text: 'Enter calories to save the macros you added.', kind: 'error' });
      form.querySelector('details')?.setAttribute('open', '');
      form.querySelector<HTMLInputElement>('[name=calories]')?.focus();
      return;
    }

    const nutrition = calories === undefined ? undefined : {
      calories,
      proteinGrams: optionalNumber(data.get('proteinGrams')),
      carbGrams: optionalNumber(data.get('carbGrams')),
      fatGrams: optionalNumber(data.get('fatGrams')),
    };

    submitting.current = true;
    setSaving(true);
    onSavingChange?.(true);
    setMessage(null);
    let saved = false;
    try {
      const response = await fetch('/api/clients/nutrition', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          tenantId,
          clientId,
          foodName: data.get('foodName'),
          mealType: data.get('mealType'),
          inputSource: nutrition ? 'manual' : 'text',
          quantityText: data.get('quantityText'),
          servingGrams: optionalNumber(data.get('servingGrams')),
          loggedAt: date + 'T12:00:00.000Z',
          nutrition,
          notes: data.get('notes'),
        }),
      });
      if (!response.ok) {
        const result = (await response.json()) as { error?: string };
        setMessage({ text: result.error ?? 'Could not log food.', kind: 'error' });
        return;
      }

      saved = true;
      form.reset();
      const meal = form.elements.namedItem('mealType');
      if (meal instanceof HTMLSelectElement) meal.value = String(data.get('mealType'));
      await onSaved?.(date);
      setMessage({ text: isToday ? 'Food added to today’s log.' : 'Food added to this day’s log.', kind: 'success' });
    } catch {
      setMessage({
        text: saved
          ? 'Meal saved. Reload the journal to see your updated totals.'
          : 'Could not confirm the meal. Check your log before retrying.',
        kind: 'error',
      });
    } finally {
      submitting.current = false;
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  return (
    <form className="auth-form nutrition-form" onSubmit={submit} aria-busy={saving}>
      <fieldset disabled={busy || saving} className="meal-fields">
        <div className="form-grid">
          <label>
            <span>Food item</span>
            <input name="foodName" placeholder="e.g. 2 eggs and toast" maxLength={200} required />
          </label>
          <label>
            <span>Meal</span>
            <select name="mealType" defaultValue="lunch">
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="dinner">Dinner</option>
              <option value="snack">Snack</option>
            </select>
          </label>
          <label>
            <span>Portion</span>
            <input name="quantityText" placeholder="e.g. 1 bowl" maxLength={120} />
          </label>
        </div>
        <details>
          <summary>Weight, macros and notes</summary>
          <div className="form-grid">
            <label>
              <span>Weight (g)</span>
              <input name="servingGrams" type="number" inputMode="numeric" min="1" max="10000" step="1" />
            </label>
            <label>
              <span>Calories</span>
              <input name="calories" type="number" inputMode="decimal" min="0" max="20000" step="1" />
            </label>
            <label>
              <span>Protein (g)</span>
              <input name="proteinGrams" type="number" inputMode="decimal" min="0" step="0.1" />
            </label>
            <label>
              <span>Carbs (g)</span>
              <input name="carbGrams" type="number" inputMode="decimal" min="0" step="0.1" />
            </label>
            <label>
              <span>Fat (g)</span>
              <input name="fatGrams" type="number" inputMode="decimal" min="0" step="0.1" />
            </label>
            <label>
              <span>
                Note <em>optional</em>
              </span>
              <input name="notes" maxLength={1000} placeholder="Home cooked, restaurant, label checked" />
            </label>
          </div>
        </details>
      </fieldset>
      <div className="nutrition-form-action">
        <button className="primary-button" type="submit" disabled={busy || saving}>
          {saving ? 'Logging…' : `Add to ${isToday ? 'today' : 'this day'}’s log`}
        </button>
        <div className="meal-status" role="status">
          {message && <p className={message.kind === 'success' ? 'success-message' : 'form-error'}>{message.text}</p>}
        </div>
      </div>
    </form>
  );
}

function optionalNumber(value: FormDataEntryValue | null): number | undefined {
  if (value === null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}
