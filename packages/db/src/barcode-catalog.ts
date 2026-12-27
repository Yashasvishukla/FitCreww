import { createHash } from 'node:crypto';
import { normalizeFoodBarcode, type LabelNutrients, type NutritionPortion, type PackagedFood } from '@fitcrew/domain';

const origin = 'https://world.openfoodfacts.org';
const fields = 'code,product_name,product_name_en,brands,quantity,serving_size,nutrition';
const cache = new Map<string, { product: PackagedFood; expires: number }>();
const inFlight = new Map<string, Promise<PackagedFood>>();

export class BarcodeNutritionError extends Error {
  constructor(readonly code: 'invalid' | 'missing' | 'incomplete' | 'unavailable' | 'changed' | 'portion' | 'conflict') {
    super({
      invalid: 'Check the digits on the pack and try again.',
      missing: 'This barcode isn’t in Open Food Facts yet.',
      incomplete: 'This product’s label data is incomplete. Try another barcode.',
      unavailable: 'The food catalogue is temporarily unavailable. Try again in a moment.',
      changed: 'This product’s nutrition data changed. Look it up again before logging.',
      portion: 'Enter a smaller amount using the unit on the product label.',
      conflict: 'This log request was already used for another entry. Start a new scan.',
    }[code]);
    this.name = 'BarcodeNutritionError';
  }
}

export async function fetchBarcodeFood(barcode: string): Promise<PackagedFood> {
  const code = normalizeFoodBarcode(barcode);
  if (!code) throw new BarcodeNutritionError('invalid');
  const key = code.padStart(14, '0');
  const now = Date.now();
  const prior = cache.get(key);
  if (prior && prior.expires > now) return prior.product;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const lookup = requestFood(code).then((product) => {
    if (cache.size >= 256) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    cache.set(key, { product, expires: Date.now() + 5 * 60_000 });
    return product;
  }).finally(() => inFlight.delete(key));
  inFlight.set(key, lookup);
  return lookup;
}

async function requestFood(code: string) {
  const url = new URL(`/api/v3.6/product/${code}.json`, origin);
  url.searchParams.set('fields', fields);
  const options = {
    cache: 'no-store' as const,
    signal: AbortSignal.timeout(6_000),
    headers: { 'User-Agent': `FitCrew/1.0 (${process.env.APP_BASE_URL?.trim() || 'nutrition journal'})`, Accept: 'application/json' },
  };
  const response = await fetch(url, options).catch(() => { throw new BarcodeNutritionError('unavailable'); });
  if (response.status === 404) throw new BarcodeNutritionError('missing');
  if (!response.ok) throw new BarcodeNutritionError('unavailable');
  const payload: unknown = await response.json().catch(() => null);
  return parseBarcodeFood(code, payload);
}

export function parseBarcodeFood(code: string, payload: unknown): PackagedFood {
  const result = objectOf(payload);
  if (objectOf(result?.result)?.id === 'product_not_found') throw new BarcodeNutritionError('missing');
  const product = objectOf(result?.product);
  const barcode = typeof product?.code === 'string' ? normalizeFoodBarcode(product.code) : null;
  if (result?.status !== 'success' || !product || !barcode || barcode.padStart(14, '0') !== code.padStart(14, '0')) {
    throw new BarcodeNutritionError('unavailable');
  }
  const name = textOf(product.product_name_en, 200) ?? textOf(product.product_name, 200);
  const brand = textOf(product.brands, 120);
  const quantity = textOf(product.quantity, 120);
  const packageSize = readSize(quantity);
  const servingSize = readSize(textOf(product.serving_size, 120));
  const inputSets = objectOf(product.nutrition)?.input_sets;
  if (!name || !Array.isArray(inputSets)) throw new BarcodeNutritionError('incomplete');

  const candidates = inputSets.flatMap((raw) => {
    const set = objectOf(raw);
    if (!set || set.preparation !== 'as_sold' || (set.source !== 'packaging' && set.source !== 'manufacturer')) return [];
    const reference = readReference(set, servingSize);
    const nutrients = readNutrients(objectOf(set.nutrients));
    if (!reference || !nutrients || !plausibleLabel(reference, nutrients)) return [];
    const score = (reference.unit === packageSize?.unit ? 8 : 0) +
      (reference.unit === 'serving' ? 0 : 4) + (set.source === 'manufacturer' ? 2 : 0) +
      (set.per === '100g' || set.per === '100ml' ? 1 : 0);
    return [{ reference, nutrients, score }];
  }).sort((a, b) => b.score - a.score);
  const selected = candidates[0];
  if (!selected) throw new BarcodeNutritionError('incomplete');

  const data = {
    barcode, name, brand, quantity, reference: selected.reference, nutrients: selected.nutrients,
    packageSize: packageSize?.unit === selected.reference.unit ? packageSize : null,
    servingSize: servingSize?.unit === selected.reference.unit ? servingSize : null,
  };
  return { ...data, review: createHash('sha256').update(JSON.stringify(data)).digest('hex') };
}

function objectOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function textOf(value: unknown, length: number) {
  return typeof value === 'string' ? value.trim().slice(0, length) || null : null;
}

function valueOf(value: unknown) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value))) return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function measure(value: unknown, unit: unknown): NutritionPortion | null {
  const amount = valueOf(value);
  if (!amount || typeof unit !== 'string') return null;
  switch (unit.toLowerCase()) {
    case 'g': return { amount, unit: 'g' };
    case 'gm':
    case 'gms':
    case 'gram':
    case 'grams': return { amount, unit: 'g' };
    case 'ml': return { amount, unit: 'ml' };
    case 'kg': return { amount: amount * 1000, unit: 'g' };
    case 'l': return { amount: amount * 1000, unit: 'ml' };
    default: return null;
  }
}

function readSize(label: string | null) {
  const size = label?.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|gms?|grams?|ml|l)$/i) ??
    label?.match(/\((\d+(?:[.,]\d+)?)\s*(kg|g|gms?|grams?|ml|l)\)$/i);
  return size ? measure(size[1]?.replace(',', '.'), size[2]) : null;
}

function readReference(input: Record<string, unknown>, servingSize: NutritionPortion | null): NutritionPortion | null {
  const explicit = measure(input.per_quantity, input.per_unit);
  if (explicit) return explicit;
  if (input.per === '100g') return { amount: 100, unit: 'g' };
  if (input.per === '100ml') return { amount: 100, unit: 'ml' };
  if (input.per === 'serving') return servingSize ?? { amount: 1, unit: 'serving' };
  return null;
}

function readNutrients(nutrients: Record<string, unknown> | null): LabelNutrients | null {
  const read = (key: string, unit: string) => {
    const value = objectOf(nutrients?.[key]);
    if (!value || (value.modifier && value.modifier !== '=')) return null;
    const amount = valueOf(value.value);
    if (amount === null) return null;
    if (value.unit === unit) return amount;
    if (unit === 'g' && value.unit === 'mg') return amount / 1_000;
    return null;
  };
  const kj = read('energy-kj', 'kJ');
  const kcal = read('energy-kcal', 'kcal');
  const converted = kj === null ? null : kj / 4.184;
  if (kcal !== null && converted !== null && Math.abs(kcal - converted) > Math.max(4, Math.max(kcal, converted) * 0.06)) {
    return null;
  }
  const calories = kcal ?? converted;
  const proteinGrams = read('proteins', 'g');
  const carbGrams = read('carbohydrates', 'g');
  const fatGrams = read('fat', 'g');
  if (calories === null || proteinGrams === null || carbGrams === null || fatGrams === null) return null;
  return { calories, proteinGrams, carbGrams, fatGrams, fiberGrams: read('fiber', 'g') };
}

function plausibleLabel(reference: NutritionPortion, nutrients: LabelNutrients) {
  const macroTotal = nutrients.proteinGrams + nutrients.carbGrams + nutrients.fatGrams;
  // Fat and protein alone can rule out mistyped energy without treating a macro estimate as label data.
  const fatAndProtein = nutrients.fatGrams * 8 + nutrients.proteinGrams * 3;
  if (nutrients.calories + 4 < fatAndProtein * 0.9) return false;
  if (reference.unit === 'serving') return nutrients.calories <= 20_000 && macroTotal <= 5_000;
  const densityAllowance = reference.unit === 'ml' ? 1.75 : 1.05;
  return reference.amount <= 10_000 && macroTotal <= reference.amount * densityAllowance &&
    (nutrients.fiberGrams ?? 0) <= reference.amount * densityAllowance &&
    nutrients.calories <= reference.amount * 9 * densityAllowance;
}
