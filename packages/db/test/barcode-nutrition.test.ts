import { describe, expect, it } from 'vitest';
import { normalizeFoodBarcode, nutritionDayKey, nutritionForPortion } from '@fitcrew/domain';
import { parseBarcodeFood } from '../src/barcode-catalog.js';

const code = '8901719134845';
const nutrients = {
  'energy-kcal': { value: 448, unit: 'kcal' },
  proteins: { value: 7, unit: 'g' },
  carbohydrates: { value: 78.4, unit: 'g' },
  fat: { value: 11.8, unit: 'g' },
  fiber: { value: 0.7, unit: 'g' },
};
const label = { source: 'packaging', preparation: 'as_sold', per: '100g', nutrients };
const food = (inputSets: object[], product: object = {}) => ({
  status: 'success', product: {
    code, product_name: 'Parle-G Biscuit', quantity: '45gm', serving_size: '15 g', nutrition: { input_sets: inputSets },
    ...product,
  },
});

describe('packaged food labels', () => {
  it('validates GTIN check digits and preserves leading zeros', () => {
    expect(normalizeFoodBarcode(' 8901 7191 34845 ')).toBe(code);
    expect(normalizeFoodBarcode('036000291452')).toBe('036000291452');
    expect(normalizeFoodBarcode('96385074')).toBe('96385074');
    expect(normalizeFoodBarcode('00036000291452')).toBe('00036000291452');
    expect(normalizeFoodBarcode('8901719134846')).toBeNull();
    expect(normalizeFoodBarcode('0000000000000')).toBeNull();
  });

  it('scales a fractional portion using declared values and rounds once', () => {
    const product = parseBarcodeFood(code, food([label]));
    expect(product.packageSize).toEqual({ amount: 45, unit: 'g' });
    expect(product.servingSize).toEqual({ amount: 15, unit: 'g' });
    expect(nutritionForPortion(product, 15)).toEqual({ calories: 67, proteinGrams: 1.05, carbGrams: 11.76, fatGrams: 1.77, fiberGrams: 0.11 });
    expect(nutritionForPortion(product, 7.5)?.carbGrams).toBe(5.88);
    expect(nutritionForPortion(product, 0)).toBeNull();
    expect(nutritionForPortion(product, 0.123)).toBeNull();
  });

  it('keeps drink volumes separate from weights and converts declared kJ to kcal', () => {
    const product = parseBarcodeFood(code, food([label, {
      ...label, per: '100ml', per_unit: 'ml', per_quantity: 100,
      nutrients: { 'energy-kj': { value: 120, unit: 'kJ' }, proteins: { value: 0, unit: 'g' },
        carbohydrates: { value: 7, unit: 'g' }, fat: { value: 0, unit: 'g' } },
    }], { quantity: '250 ml', serving_size: '60g' }));
    expect(product.reference).toEqual({ amount: 100, unit: 'ml' });
    expect(product.packageSize).toEqual({ amount: 250, unit: 'ml' });
    expect(product.servingSize).toBeNull();
    expect(nutritionForPortion(product, 250)).toEqual({ calories: 72, proteinGrams: 0, carbGrams: 17.5, fatGrams: 0, fiberGrams: null });
  });

  it('uses servings only when a measurable reference is unavailable', () => {
    const product = parseBarcodeFood(code, food([{
      ...label, per: 'serving', nutrients: { ...nutrients, 'energy-kcal': { value: 80, unit: 'kcal' },
        proteins: { value: 500, unit: 'mg' }, fat: { value: 2, unit: 'g' }, carbohydrates: { value: 15, unit: 'g' } },
    }], { serving_size: '1 biscuit' }));
    expect(product.reference).toEqual({ amount: 1, unit: 'serving' });
    expect(product.packageSize).toBeNull();
    expect(nutritionForPortion(product, 0.5)).toMatchObject({ calories: 40, proteinGrams: 0.25, carbGrams: 7.5 });
  });

  it('rejects missing, mismatched, estimated, prepared and contradictory values', () => {
    expect(() => parseBarcodeFood(code, { status: 'failure', result: { id: 'product_not_found' } })).toThrow(/isn’t in/);
    expect(() => parseBarcodeFood(code, food([label], { code: '8901719134852' }))).toThrow(/temporarily unavailable/);
    expect(() => parseBarcodeFood(code, food([{ ...label, source: 'estimate' }, { ...label, preparation: 'prepared' }]))).toThrow(/incomplete/);
    expect(() => parseBarcodeFood(code, food([{ ...label, nutrients: { ...nutrients, proteins: undefined } }]))).toThrow(/incomplete/);
    expect(() => parseBarcodeFood(code, food([{ ...label, nutrients: {
      ...nutrients, 'energy-kcal': { value: 3.4, unit: 'kcal' }, 'energy-kj': { value: 454, unit: 'kJ' },
    } }]))).toThrow(/incomplete/);
  });

  it('selects the Indian journal day at the local midnight boundary', () => {
    expect(nutritionDayKey(new Date('2026-12-26T18:29:59Z'))).toBe('2026-12-26');
    expect(nutritionDayKey(new Date('2026-12-26T18:30:00Z'))).toBe('2026-12-27');
  });
});
