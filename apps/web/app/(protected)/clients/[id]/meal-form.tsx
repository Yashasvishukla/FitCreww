'use client';

import { normalizeFoodBarcode, nutritionForPortion, type PackagedFood } from '@fitcrew/domain';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { PendingButton } from '../../../loading-ui';
import { BarcodeScanner, readBarcodePhoto } from './barcode-scanner';

type Props = {
  tenantId: string;
  clientId: string;
  date: string;
  busy?: boolean;
  onSavingChange?: (saving: boolean) => void;
  onSaved?: (date: string) => Promise<void>;
};
type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack';
type Mode = 'start' | 'camera' | 'digits';
type Status = { text: string; kind: 'success' | 'error'; code?: string };

const endpoint = '/api/clients/nutrition';
const mealLabels: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
const numberFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const formatAmount = (amount: number) => numberFormat.format(amount);
const unitLabel = (unit: PackagedFood['reference']['unit']) => unit === 'ml' ? 'mL' : unit;

export function MealForm({ tenantId, clientId, date, busy, onSavingChange, onSaved }: Props) {
  const [mode, setMode] = useState<Mode>('start');
  const [digits, setDigits] = useState('');
  const [product, setProduct] = useState<PackagedFood | null>(null);
  const [amount, setAmount] = useState('');
  const [meal, setMeal] = useState<Meal>(() => defaultMeal());
  const [message, setMessage] = useState<Status | null>(null);
  const [loading, setLoading] = useState<'photo' | 'lookup' | false>(false);
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController>();
  const photoInput = useRef<HTMLInputElement>(null);
  const digitsInput = useRef<HTMLInputElement>(null);
  const submitInProgress = useRef(false);
  const submission = useRef<{ key: string; id: string }>();
  const amountInput = useRef<HTMLInputElement>(null);
  const productForm = useRef<HTMLFormElement>(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (product) {
      const form = productForm.current;
      if (form && !form.closest('dialog') && window.matchMedia('(max-width: 700px)').matches &&
          form.getBoundingClientRect().top > 160) form.scrollIntoView({ block: 'start' });
      amountInput.current?.focus({ preventScroll: true });
    } else if (mode === 'digits' && !loading) digitsInput.current?.focus({ preventScroll: true });
  }, [loading, mode, product]);

  const lookup = useCallback(async (barcode: string) => {
    request.current?.abort();
    const code = normalizeFoodBarcode(barcode);
    setMode('digits');
    setDigits(code ?? barcode);
    setProduct(null);
    if (!code) {
      setLoading(false);
      setMessage({ kind: 'error', text: 'Check the digits printed below the barcode and try again.' });
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setLoading('lookup');
    setMessage(null);
    const timer = window.setTimeout(() => {
      controller.abort();
      setLoading(false);
      setMessage({ kind: 'error', text: 'The food catalogue took too long to respond. Try again.' });
    }, 10_000);
    try {
      const parameters = new URLSearchParams({ tenantId, clientId, barcode: code });
      const response = await fetch(`${endpoint}?${parameters}`, {
        cache: 'no-store', signal: controller.signal,
      });
      const result = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !result?.reference) {
        setMessage({ kind: 'error', text: result?.error ?? 'Couldn’t look up the barcode. Try again.', code: result?.code });
        return;
      }
      setAmount('');
      setProduct(result as PackagedFood);
    } catch {
      if (!controller.signal.aborted) setMessage({ kind: 'error', text: 'Couldn’t look up the barcode. Try again.' });
    } finally {
      window.clearTimeout(timer);
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [clientId, tenantId]);

  function changeMode(next: Mode) {
    request.current?.abort();
    setLoading(false);
    setProduct(null);
    setMessage(null);
    setMode(next);
  }

  async function scanPhoto(file: File) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setMode('digits');
    setProduct(null);
    setMessage(null);
    setLoading('photo');
    try {
      const barcode = await readBarcodePhoto(file);
      if (!controller.signal.aborted) await lookup(barcode);
    } catch (error) {
      if (!controller.signal.aborted) {
        setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Couldn’t read the barcode photo.' });
        setLoading(false);
      }
    }
  }

  const portion = product ? nutritionForPortion(product, Number(amount)) : null;

  async function logFood(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product || !portion || busy || submitInProgress.current) return;
    const key = JSON.stringify([product.review, date, Number(amount), meal]);
    if (submission.current?.key !== key) submission.current = { key, id: crypto.randomUUID() };
    const entryId = submission.current.id;
    submitInProgress.current = true;
    setSaving(true);
    onSavingChange?.(true);
    setMessage(null);
    let added = false;
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({ tenantId, clientId, date, entryId, mealType: meal, barcode: product.barcode,
          review: product.review, amount: Number(amount), unit: product.reference.unit }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.id) {
        if (result?.code === 'changed') {
          setProduct(null);
          setMode('digits');
        }
        setMessage({ kind: 'error', text: result?.error ?? 'Couldn’t confirm the save. Retry to check without adding a duplicate.' });
        return;
      }

      added = true;
      submission.current = undefined;
      setProduct(null);
      setDigits('');
      setAmount('');
      setMode('start');
      await onSaved?.(date);
      setMessage({ kind: 'success', text: `${product.name} added · ${formatAmount(result.calories)} kcal` });
    } catch {
      setMessage({ kind: 'error', text: added
        ? 'Food saved. Reload the journal to see your updated totals.'
        : 'Couldn’t confirm the save. Retry to check without adding a duplicate.' });
    } finally {
      submitInProgress.current = false;
      setSaving(false);
      onSavingChange?.(false);
    }
  }

  return <div className="barcode-meal">
    {message && <p className="barcode-message" data-kind={message.kind} role={message.kind === 'error' ? 'alert' : 'status'}>
      {message.text}
      {message.code === 'incomplete' && normalizeFoodBarcode(digits) &&
        <> <a href={`https://world.openfoodfacts.org/product/${normalizeFoodBarcode(digits)}`} target="_blank" rel="noopener noreferrer">View product data</a></>}
    </p>}
    {product ? <form ref={productForm} className="barcode-product" onSubmit={logFood}>
      <div className="barcode-product-heading">
        <div>
          <h4>{product.name}</h4>
          {(product.brand || product.quantity) && <p className="muted">{[
            product.brand, product.packageSize
              ? `${formatAmount(product.packageSize.amount)} ${unitLabel(product.packageSize.unit)}` : product.quantity,
          ].filter(Boolean).join(' · ')}</p>}
        </div>
        <button className="secondary-button" type="button" disabled={busy || saving} onClick={() => changeMode('start')}>Scan another</button>
      </div>
      <p className="muted">Check the pack and enter the amount before preparation.</p>
      <fieldset className="barcode-fields" disabled={busy || saving}>
        <div className="barcode-portion-fields">
          <label>
            <span>How much did you have?</span>
            <span className="barcode-amount-field">
              <input ref={amountInput} name="consumedAmount" type="number" inputMode="decimal" min="0.01" max="10000" step="0.01"
                required aria-label={`Amount consumed in ${unitLabel(product.reference.unit)}`}
                value={amount} placeholder="0" onChange={(event) => setAmount(event.target.value)} />
              <span aria-hidden="true">{product.reference.unit === 'serving' ? 'servings' : unitLabel(product.reference.unit)}</span>
            </span>
          </label>
          <label>
            <span>Meal</span>
            <select name="mealType" value={meal} onChange={(event) => setMeal(event.target.value as Meal)}>
              {Object.entries(mealLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {(product.servingSize || product.packageSize) && <div className="barcode-actions" aria-label="Common portions">
          {product.servingSize && <button type="button" className="secondary-button" onClick={() => setAmount(String(product.servingSize!.amount))}>
            1 serving · {formatAmount(product.servingSize.amount)} {unitLabel(product.servingSize.unit)}
          </button>}
          {product.packageSize && product.packageSize.amount !== product.servingSize?.amount &&
            <button type="button" className="secondary-button" onClick={() => setAmount(String(product.packageSize!.amount))}>
              1 pack · {formatAmount(product.packageSize.amount)} {unitLabel(product.packageSize.unit)}
            </button>}
        </div>}
      </fieldset>
      <div className="barcode-preview">
        <p>{portion ? 'For your portion' : `Label values per ${formatAmount(product.reference.amount)} ${unitLabel(product.reference.unit)}`}</p>
        <dl>
          <Nutrient label="Calories" value={`${formatAmount((portion ?? product.nutrients).calories)} kcal`} />
          <Nutrient label="Protein" value={`${formatAmount((portion ?? product.nutrients).proteinGrams)} g`} />
          <Nutrient label="Carbs" value={`${formatAmount((portion ?? product.nutrients).carbGrams)} g`} />
          <Nutrient label="Fat" value={`${formatAmount((portion ?? product.nutrients).fatGrams)} g`} />
          {product.nutrients.fiberGrams !== null && <Nutrient label="Fibre" value={`${formatAmount((portion ?? product.nutrients).fiberGrams ?? 0)} g`} />}
        </dl>
      </div>
      {amount && !portion && <p className="muted">Enter a valid portion, up to two decimal places.</p>}
      <div className="barcode-actions barcode-product-footer">
        <PendingButton className="primary-button" type="submit" disabled={!portion || busy} pending={saving} pendingLabel="Adding food…">
          Add to log
        </PendingButton>
        <a className="barcode-credit" href={`https://world.openfoodfacts.org/product/${product.barcode}`} target="_blank" rel="noopener noreferrer">Data from Open Food Facts</a>
      </div>
    </form> : <>
      {mode === 'start' && <div className="barcode-start">
        <span className="barcode-mark" aria-hidden="true" />
        <div><h4>Scan packaged food</h4><p className="muted">Scan the barcode, then enter how much you had.</p></div>
      </div>}
      {mode === 'camera' && <BarcodeScanner onDetected={lookup} />}
      {mode === 'digits' && <form className="barcode-lookup" onSubmit={(event) => { event.preventDefault(); void lookup(digits); }}>
        <label>
          <span>Barcode digits</span>
          <input ref={digitsInput} name="barcode" value={digits} inputMode="numeric" autoComplete="off" maxLength={30} required
            placeholder="Digits below the bars" onChange={(event) => { setDigits(event.target.value); setMessage(null); }} disabled={Boolean(loading) || busy} />
        </label>
        <PendingButton className="primary-button" disabled={busy} pending={Boolean(loading)} pendingLabel={loading === 'photo' ? 'Reading photo…' : 'Finding product…'}>Find product</PendingButton>
      </form>}
      <div className="barcode-actions">
        {mode === 'camera' ?
          <button type="button" className="secondary-button" onClick={() => changeMode('start')}>Stop camera</button> :
          <button type="button" className={mode === 'start' ? 'primary-button' : 'secondary-button'}
            disabled={Boolean(loading) || busy} onClick={() => changeMode('camera')}>Scan barcode</button>}
        <button type="button" className="secondary-button" disabled={Boolean(loading) || busy} onClick={() => photoInput.current?.click()}>Scan a photo</button>
        {mode !== 'digits' && <button type="button" className="secondary-button" disabled={Boolean(loading) || busy} onClick={() => changeMode('digits')}>Enter barcode</button>}
        <input ref={photoInput} hidden type="file" accept="image/*" aria-label="Choose a barcode photo"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void scanPhoto(file);
          }} />
      </div>
    </>}
  </div>;
}

function defaultMeal(): Meal {
  const hour = Number(new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  return hour < 18 ? 'snack' : 'dinner';
}

function Nutrient({ label, value }: { label: string; value: string }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}
