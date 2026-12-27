export type NutritionPortion = { amount: number; unit: 'g' | 'ml' | 'serving' };
export type LabelNutrients = {
  calories: number;
  proteinGrams: number;
  carbGrams: number;
  fatGrams: number;
  fiberGrams: number | null;
};
export type PackagedFood = {
  barcode: string;
  name: string;
  brand: string | null;
  quantity: string | null;
  reference: NutritionPortion;
  nutrients: LabelNutrients;
  packageSize: NutritionPortion | null;
  servingSize: NutritionPortion | null;
  review: string;
};

export function normalizeFoodBarcode(value: string): string | null {
  const digits = value.trim().replace(/[\s-]/g, '');
  if (!/^(?:\d{8}|\d{12,14})$/.test(digits) || /^0+$/.test(digits)) return null;
  const checkDigit = Number(digits.at(-1));
  const sum = [...digits.slice(0, -1)].reverse().reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 1 : 3), 0);
  if ((10 - sum % 10) % 10 !== checkDigit) return null;
  return digits;
}

export function validConsumedAmount(amount: number) {
  return Number.isFinite(amount) && amount > 0 && amount <= 10_000 &&
    Math.abs(amount * 100 - Math.round(amount * 100)) < 0.000001;
}

export function nutritionForPortion(
  product: Pick<PackagedFood, 'reference' | 'nutrients'>,
  amount: number,
): LabelNutrients | null {
  if (!validConsumedAmount(amount) || !Number.isFinite(product.reference.amount) || product.reference.amount <= 0) return null;
  const scale = amount / product.reference.amount;
  const { calories, proteinGrams, carbGrams, fatGrams, fiberGrams } = product.nutrients;
  const values = [proteinGrams, carbGrams, fatGrams, ...(fiberGrams === null ? [] : [fiberGrams])];
  if (calories * scale > 20_000 || values.some((value) => value * scale > 5_000)) return null;
  const grams = (value: number) => {
    const scaled = value * scale * 100;
    return Math.round(scaled + scaled * Number.EPSILON) / 100;
  };
  return {
    calories: Math.round(calories * scale),
    proteinGrams: grams(proteinGrams),
    carbGrams: grams(carbGrams),
    fatGrams: grams(fatGrams),
    fiberGrams: fiberGrams === null ? null : grams(fiberGrams),
  };
}

const journalDateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function nutritionDayKey(date = new Date()) {
  const parts = journalDateFormat.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}
